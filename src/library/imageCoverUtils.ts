/**
 * Crops center to 2:3 book cover aspect ratio and downscales cleanly inside browser
 * so IndexedDB blobs and WebGL cover textures stay crisp yet lightweight.
 */
export async function processCustomCoverFile(file: File | Blob): Promise<Blob> {
  if (file.type && !file.type.startsWith('image/')) {
    throw new Error('Vyber prosím obrázok (PNG, JPG alebo WebP).');
  }

  const targetW = 512;
  const targetH = 768;

  const objectUrl = URL.createObjectURL(file);
  try {
    const img = await new Promise<HTMLImageElement>((resolve, reject) => {
      const el = new Image();
      el.onload = () => resolve(el);
      el.onerror = () => reject(new Error('Obrázok sa nepodarilo načítať.'));
      el.src = objectUrl;
    });

    const canvas = document.createElement('canvas');
    canvas.width = targetW;
    canvas.height = targetH;
    const ctx = canvas.getContext('2d');
    if (!ctx) throw new Error('Plátno prehliadača nie je dostupné.');

    // Warm dark leather backdrop under transparent PNGs
    ctx.fillStyle = '#1b130e';
    ctx.fillRect(0, 0, targetW, targetH);

    const srcW = Math.max(1, img.naturalWidth || img.width);
    const srcH = Math.max(1, img.naturalHeight || img.height);
    const targetAspect = targetW / targetH;
    const srcAspect = srcW / srcH;

    let sx = 0;
    let sy = 0;
    let sw = srcW;
    let sh = srcH;
    if (srcAspect > targetAspect) {
      sw = srcH * targetAspect;
      sx = (srcW - sw) / 2;
    } else if (srcAspect < targetAspect) {
      sh = srcW / targetAspect;
      sy = (srcH - sh) / 2;
    }

    ctx.imageSmoothingEnabled = true;
    ctx.imageSmoothingQuality = 'high';
    ctx.drawImage(img, sx, sy, sw, sh, 0, 0, targetW, targetH);

    const blob = await new Promise<Blob | null>((resolve) => {
      canvas.toBlob((res) => resolve(res), 'image/webp', 0.88);
    });
    if (blob) return blob;

    const fallback = await new Promise<Blob | null>((resolve) => {
      canvas.toBlob((res) => resolve(res), 'image/jpeg', 0.88);
    });
    if (!fallback) throw new Error('Nepodarilo sa spracovať obrázok obálky.');
    return fallback;
  } finally {
    URL.revokeObjectURL(objectUrl);
  }
}

export function extractImageFromClipboard(data: DataTransfer | null): File | null {
  if (!data) return null;
  for (let i = 0; i < data.items.length; i++) {
    const item = data.items[i];
    if (item.kind === 'file' && item.type.startsWith('image/')) {
      const f = item.getAsFile();
      if (f) return f;
    }
  }
  return null;
}

export async function loadImageElementFromBlob(blob: Blob): Promise<HTMLImageElement> {
  const url = URL.createObjectURL(blob);
  try {
    return await new Promise<HTMLImageElement>((resolve, reject) => {
      const img = new Image();
      img.onload = () => resolve(img);
      img.onerror = () => reject(new Error('Chyba načítania obálky'));
      img.src = url;
    });
  } finally {
    URL.revokeObjectURL(url);
  }
}
