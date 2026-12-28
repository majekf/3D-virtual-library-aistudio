#!/usr/bin/env node
/**
 * Offline preparation script: downloads verified CC0 1k PBR textures and 1k GLTF
 * models from Poly Haven (https://polyhaven.com/license) into public/assets/polyhaven/.
 *
 * After running this script once, the application works 100% offline with zero
 * runtime requests to Poly Haven.
 */
import fs from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const OUT_ROOT = path.resolve(__dirname, '../public/assets/polyhaven');

const TEXTURES = [
  'black_walnut_veneer_01',
  'smoked_walnut_veneer',
  'old_wooden_floor_01',
  'velour_velvet',
  'knitted_fleece',
  'wool_boucle',
  'rough_linen',
  'brown_leather',
  'leather_red_03',
  'fabric_leather_01',
  'byzantine_stone_wall',
  'castle_wall_varriation',
];

const MODELS = [
  'sofa_03',
  'sofa_02',
  'throw_pillows_01',
  'fancy_picture_frame_02',
  'mantel_clock_01',
  'brass_vase_01',
  'antique_ceramic_vase_01',
  'book_encyclopedia_set_01',
  'vintage_oil_lamp',
];

// Keep only Diffuse, nor_gl, and arm (R=AO, G=Roughness, B=Metalness) at 1k JPG
const WANTED_MAPS = ['Diffuse', 'nor_gl', 'arm'];

async function existsNonEmpty(filePath) {
  try {
    const st = await fs.stat(filePath);
    return st.size > 0;
  } catch {
    return false;
  }
}

async function downloadFile(url, destPath) {
  if (await existsNonEmpty(destPath)) {
    const st = await fs.stat(destPath);
    return { skipped: true, bytes: st.size };
  }
  await fs.mkdir(path.dirname(destPath), { recursive: true });
  const res = await fetch(url);
  if (!res.ok) {
    throw new Error(`HTTP ${res.status} downloading ${url}`);
  }
  const buf = Buffer.from(await res.arrayBuffer());
  await fs.writeFile(destPath, buf);
  return { skipped: false, bytes: buf.length };
}

async function fetchJson(url) {
  const res = await fetch(url);
  if (!res.ok) throw new Error(`HTTP ${res.status} fetching ${url}`);
  return res.json();
}

async function downloadTexture(id, manifest) {
  const data = await fetchJson(`https://api.polyhaven.com/files/${id}`);
  const outDir = path.join(OUT_ROOT, 'textures', id);
  const files = {};
  let totalBytes = 0;

  for (const mapKey of WANTED_MAPS) {
    const entry = data[mapKey]?.['1k']?.jpg || data[mapKey]?.['1k']?.png;
    if (!entry?.url) continue;
    const ext = entry.url.toLowerCase().endsWith('.png') ? 'png' : 'jpg';
    const localName = `${mapKey.toLowerCase()}.${ext}`;
    const dest = path.join(outDir, localName);
    const { bytes, skipped } = await downloadFile(entry.url, dest);
    totalBytes += bytes;
    files[mapKey] = `/assets/polyhaven/textures/${id}/${localName}`;
    console.log(`  [tex] ${id}/${localName} (${Math.round(bytes / 1024)} KB${skipped ? ', cached' : ''})`);
  }

  manifest.textures[id] = {
    source: `https://polyhaven.com/a/${id}`,
    license: 'CC0 1.0',
    resolution: '1k',
    files,
    bytes: totalBytes,
  };
}

async function downloadModel(id, manifest) {
  const data = await fetchJson(`https://api.polyhaven.com/files/${id}`);
  const gltfEntry = data.gltf?.['1k']?.gltf;
  if (!gltfEntry?.url) {
    console.warn(`  [warn] ${id} has no 1k gltf entry, skipping`);
    return;
  }

  const outDir = path.join(OUT_ROOT, 'models', id);
  const gltfFileName = `${id}_1k.gltf`;
  const gltfDest = path.join(outDir, gltfFileName);
  let totalBytes = 0;

  const { bytes: gBytes, skipped: gSkipped } = await downloadFile(gltfEntry.url, gltfDest);
  totalBytes += gBytes;

  const include = gltfEntry.include || {};
  for (const [relPath, meta] of Object.entries(include)) {
    if (!meta?.url) continue;
    // Preserve exact relative paths referenced inside the .gltf file
    const safeRel = relPath.replace(/^[/\\]+/, '');
    const dest = path.join(outDir, safeRel);
    const { bytes } = await downloadFile(meta.url, dest);
    totalBytes += bytes;
  }

  console.log(
    `  [mod] ${id}/${gltfFileName} (+${Object.keys(include).length} deps, ${Math.round(totalBytes / 1024)} KB${gSkipped ? ', cached' : ''})`,
  );

  manifest.models[id] = {
    source: `https://polyhaven.com/a/${id}`,
    license: 'CC0 1.0',
    resolution: '1k',
    entry: `/assets/polyhaven/models/${id}/${gltfFileName}`,
    bytes: totalBytes,
  };
}

async function main() {
  await fs.mkdir(OUT_ROOT, { recursive: true });
  const manifest = {
    generatedAt: new Date().toISOString(),
    license: 'CC0 1.0 Universal (Poly Haven)',
    textures: {},
    models: {},
  };

  console.log('Downloading Poly Haven CC0 textures (1k)...');
  for (const id of TEXTURES) {
    await downloadTexture(id, manifest);
  }

  console.log('Downloading Poly Haven CC0 GLTF models (1k)...');
  for (const id of MODELS) {
    await downloadModel(id, manifest);
  }

  const manifestPath = path.join(OUT_ROOT, 'manifest.json');
  await fs.writeFile(manifestPath, JSON.stringify(manifest, null, 2), 'utf8');

  const texBytes = Object.values(manifest.textures).reduce((s, t) => s + t.bytes, 0);
  const modBytes = Object.values(manifest.models).reduce((s, m) => s + m.bytes, 0);
  console.log(
    `Done. Textures: ${(texBytes / 1024 / 1024).toFixed(2)} MB, Models: ${(modBytes / 1024 / 1024).toFixed(2)} MB`,
  );
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
