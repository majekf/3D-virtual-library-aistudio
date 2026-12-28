import * as THREE from 'three';
import type { OrbitControls } from 'three/addons/controls/OrbitControls.js';
import type { BookcaseHandle } from './geometryBuilders';
import type { LibraryAudio } from './audio';
import {
  BOOKCASE_CONFIGS,
  canFitBookOnShelf,
  computeNeighborShifts,
  computeShelfLayout,
  findNearestInsertSlot,
  getAdjacentBookId,
  getAdjacentShelfTarget,
  getBookcaseLabel,
  moveBookToSlot,
  type ArrowDirection,
  type BookRecord,
  type BookcaseId,
  type ComputedBookSlot,
  type ShelfKey,
} from './bookModel';
import {
  createBookPageTexture,
  createDetailedCoverTexture,
  createDetailedSpineTexture,
} from './bookTextures';
import { buildBookPages } from './bookPages';
import { loadImageElementFromBlob } from './imageCoverUtils';

export type BookInteractionMode = 'idle' | 'picked' | 'open' | 'dragging' | 'move-key';

export interface BookHoverTooltip {
  bookId: string;
  title: string;
  author: string;
  x: number;
  y: number;
}

export interface ActiveBookInfo {
  id: string;
  title: string;
  author: string;
  mode: BookInteractionMode;
  spreadIndex: number;
  totalSpreads: number;
  moveTarget?: ShelfKey;
}

export interface BookInteractionCallbacks {
  onHoverChanged?: (tooltip: BookHoverTooltip | null) => void;
  onActiveChanged?: (info: ActiveBookInfo | null) => void;
  onToast?: (message: string, tone?: 'info' | 'warning') => void;
  onCatalogChanged?: (books: BookRecord[]) => void;
  getCoverBlob?: (bookId: string) => Blob | undefined;
}

interface DynamicMeshEntry {
  bookId: string;
  bookcaseId: BookcaseId;
  group: THREE.Group;
  materials: THREE.Material[];
  textures: THREE.Texture[];
  geometries: THREE.BufferGeometry[];
  basePos: THREE.Vector3;
  baseQuat: THREE.Quaternion;
  curPos: THREE.Vector3;
  curQuat: THREE.Quaternion;
  targetPos: THREE.Vector3;
  targetQuat: THREE.Quaternion;
  spineMat?: THREE.MeshStandardMaterial;
  coverMat?: THREE.MeshStandardMaterial;
}

interface InspectBookRig {
  book: BookRecord;
  root: THREE.Group;
  spinGroup: THREE.Group;
  backBoard: THREE.Mesh;
  spineMesh: THREE.Mesh;
  coverPivot: THREE.Group;
  frontBoard: THREE.Mesh;
  leftPage: THREE.Mesh;
  rightPage: THREE.Mesh;
  flipPivot: THREE.Group;
  flipLeaf: THREE.Mesh;
  paperBlock: THREE.Mesh;
  scrim: THREE.Mesh;
  textures: THREE.Texture[];
  materials: THREE.Material[];
  geometries: THREE.BufferGeometry[];
  spreadIndex: number;
  totalSpreads: number;
  frontMat: THREE.MeshStandardMaterial;
  pageMatLeft: THREE.MeshStandardMaterial;
  pageMatRight: THREE.MeshStandardMaterial;
  flipMat: THREE.MeshStandardMaterial;
  customCoverImg: HTMLImageElement | null;
  coverAngle: number;
  targetCoverAngle: number;
  flipProgress: number;
  flippingDir: 0 | 1 | -1;
  userRotX: number;
  userRotY: number;
  targetUserRotX: number;
  targetUserRotY: number;
  worldPos: THREE.Vector3;
  worldQuat: THREE.Quaternion;
}

const _raycaster = new THREE.Raycaster();
const _ndc = new THREE.Vector2();
const _invMat = new THREE.Matrix4();
const _localOrigin = new THREE.Vector3();
const _localDir = new THREE.Vector3();
const _worldPos = new THREE.Vector3();
const _boxMin = new THREE.Vector3();
const _boxMax = new THREE.Vector3();
const _ray = new THREE.Ray();
const _hitPt = new THREE.Vector3();
const _camDir = new THREE.Vector3();
const _camUp = new THREE.Vector3();
const _planeNormal = new THREE.Vector3();
const _planePt = new THREE.Vector3();
const _plane = new THREE.Plane();
const _tmpVec = new THREE.Vector3();
const _tmpQuat = new THREE.Quaternion();
const _tmpEuler = new THREE.Euler();

export class BookInteractionController {
  private scene: THREE.Scene;
  private camera: THREE.PerspectiveCamera;
  private controls: OrbitControls;
  private domElement: HTMLElement;
  private bookcases: Map<BookcaseId, BookcaseHandle>;
  private activeBookcases: BookcaseId[] = ['left', 'right'];
  private audio: LibraryAudio | null;
  private callbacks: BookInteractionCallbacks;
  private reducedMotion: boolean;
  private maxAniso: number;

  private books: BookRecord[];
  private baselineSlots: Map<string, ComputedBookSlot>;
  private currentSlots: Map<string, ComputedBookSlot> = new Map();
  private modifiedShelves: Set<string> = new Set();

  private mode: BookInteractionMode = 'idle';
  private hoveredBookId: string | null = null;
  private selectedBookId: string | null = null;
  private activeBookId: string | null = null;

  // Pointer & drag state
  private pointerDown = false;
  private activePointerId: number | null = null;
  private pointerStartX = 0;
  private pointerStartY = 0;
  private pointerLastX = 0;
  private pointerLastY = 0;
  private downHitBookId: string | null = null;
  private downOnInspectBook = false;
  private isRotatingPicked = false;
  private dragTargetShelf: ShelfKey | null = null;
  private dragTargetOrder = 0;
  private dragTargetGapX = 0;
  private dragTargetFits = true;
  private dragWorldPos = new THREE.Vector3();
  private springBackTimer = 0;

  // Dynamic shelf book meshes (ONLY active book & shifted neighbors!)
  private dynamicGroup = new THREE.Group();
  private dynamicEntries: Map<string, DynamicMeshEntry> = new Map();
  private excludedBookIds: Set<string> = new Set();
  private dirtyBookcases: Set<BookcaseId> = new Set();

  // Subtle brass vertical gap marker shown when dragging/moving a book
  private slotMarker: THREE.Mesh;
  private slotMarkerMat: THREE.MeshStandardMaterial;

  // Inspectable / openable 3D hero book rig
  private inspectRig: InspectBookRig | null = null;

  private disposed = false;

  constructor(
    scene: THREE.Scene,
    camera: THREE.PerspectiveCamera,
    controls: OrbitControls,
    domElement: HTMLElement,
    bookcases: Map<BookcaseId, BookcaseHandle>,
    initialCatalog: { books: BookRecord[]; initialSlots: Map<string, ComputedBookSlot> },
    audio: LibraryAudio | null,
    reducedMotion: boolean,
    maxAniso = 8,
    callbacks: BookInteractionCallbacks = {},
  ) {
    this.scene = scene;
    this.camera = camera;
    this.controls = controls;
    this.domElement = domElement;
    this.bookcases = bookcases;
    this.audio = audio;
    this.reducedMotion = reducedMotion;
    this.maxAniso = maxAniso;
    this.callbacks = callbacks;

    this.books = initialCatalog.books.map((b) => ({ ...b, placement: { ...b.placement } }));
    this.baselineSlots = new Map(initialCatalog.initialSlots);
    this.recomputeAllSlots();

    this.dynamicGroup.name = 'dynamicInteractiveBooks';
    this.scene.add(this.dynamicGroup);

    this.slotMarkerMat = new THREE.MeshStandardMaterial({
      color: 0xe3b864,
      emissive: 0x9c6e26,
      emissiveIntensity: 0.45,
      roughness: 0.35,
      metalness: 0.85,
      transparent: true,
      opacity: 0.85,
    });
    this.slotMarker = new THREE.Mesh(new THREE.BoxGeometry(0.008, 0.28, 0.025), this.slotMarkerMat);
    this.slotMarker.visible = false;
    this.scene.add(this.slotMarker);

    this.domElement.addEventListener('pointermove', this.onPointerMove);
    this.domElement.addEventListener('pointerdown', this.onPointerDown);
    this.domElement.addEventListener('pointercancel', this.onPointerCancel);
    this.domElement.addEventListener('pointerleave', this.onPointerLeave);
    window.addEventListener('pointerup', this.onPointerUp);
    window.addEventListener('blur', this.onWindowBlur);
    document.addEventListener('visibilitychange', this.onVisibilityChange);
  }

  public setAudio(audio: LibraryAudio | null): void {
    this.audio = audio;
  }

  public getMode(): BookInteractionMode {
    return this.mode;
  }

  public getBooks(): BookRecord[] {
    return this.books.map((b) => ({ ...b, placement: { ...b.placement }, binding: { ...b.binding }, dimensions: { ...b.dimensions } }));
  }

  public getBookCount(): number {
    return this.books.length;
  }

  public getBookById(id: string): BookRecord | undefined {
    return this.books.find((b) => b.id === id);
  }

  public getBookScreenPosition(bookId: string): { x: number; y: number } | null {
    const slot = this.currentSlots.get(bookId);
    if (!slot) return null;
    const bc = this.bookcases.get(slot.bookcaseId);
    if (!bc) return null;
    const local = bc.getBookLocalPose(slot);
    _worldPos.copy(local.pos).applyMatrix4(bc.group.matrixWorld);
    _worldPos.project(this.camera);
    const rect = this.domElement.getBoundingClientRect();
    return {
      x: rect.left + (_worldPos.x * 0.5 + 0.5) * rect.width,
      y: rect.top + (-_worldPos.y * 0.5 + 0.5) * rect.height,
    };
  }

  public getSampleClassicId(): string | null {
    const featured = this.books.find(
      (b) => b.isFeaturedClassic && b.placement.bookcaseId === 'left' && b.placement.shelfIndex === 2 && b.placement.mode === 'standing',
    );
    return featured?.id ?? this.books[0]?.id ?? null;
  }

  /**
   * Synchronizes updated catalog (add/edit/delete/sort/import/extra bookcases) into 3D shelves.
   */
  public setCatalog(
    nextBooks: readonly BookRecord[],
    activeBookcases: readonly BookcaseId[],
    forceDynamicLayout = true,
  ): void {
    if (this.mode !== 'idle') {
      this.returnActiveBook();
    }
    for (const entry of this.dynamicEntries.values()) {
      this.disposeDynamicEntry(entry);
    }
    this.dynamicEntries.clear();
    this.excludedBookIds.clear();
    this.hoveredBookId = null;
    this.selectedBookId = null;

    this.activeBookcases = [...activeBookcases];
    this.books = nextBooks.map((b) => ({
      ...b,
      placement: { ...b.placement },
      binding: { ...b.binding },
      dimensions: { ...b.dimensions },
    }));

    if (forceDynamicLayout) {
      for (const bcId of this.activeBookcases) {
        const cfg = BOOKCASE_CONFIGS[bcId];
        for (let bay = 0; bay < cfg.dims.bayCount; bay++) {
          for (let shelf = 0; shelf < cfg.dims.shelfBottomYs.length; shelf++) {
            const sk = this.shelfKeyString({ bookcaseId: bcId, bayIndex: bay, shelfIndex: shelf });
            // Only mark shelves modified if they differ from baseline or aren't baseline left/right untouched
            const onShelf = this.books.filter(
              (b) => b.placement.bookcaseId === bcId && b.placement.bayIndex === bay && b.placement.shelfIndex === shelf,
            );
            const allMatchBaseline = onShelf.every((b) => {
              const base = this.baselineSlots.get(b.id);
              return (
                base &&
                base.bookcaseId === bcId &&
                base.bayIndex === bay &&
                base.shelfIndex === shelf &&
                base.order === b.placement.order
              );
            });
            const baseCountOnShelf = Array.from(this.baselineSlots.values()).filter(
              (s) => s.bookcaseId === bcId && s.bayIndex === bay && s.shelfIndex === shelf,
            ).length;
            if (!allMatchBaseline || onShelf.length !== baseCountOnShelf) {
              this.modifiedShelves.add(sk);
            } else {
              this.modifiedShelves.delete(sk);
            }
          }
        }
      }
    }

    this.recomputeAllSlots();
    const firstHandle = this.bookcases.values().next().value;
    if (firstHandle) {
      firstHandle.rebuildBooks(this.books, this.currentSlots, this.excludedBookIds);
    }
  }

  public pullForwardBook(bookId: string): boolean {
    const book = this.getBookById(bookId);
    if (!book) return false;
    if (this.mode !== 'idle') this.returnActiveBook();
    this.selectedBookId = bookId;
    this.hoveredBookId = bookId;
    this.updateShelfDynamicVisuals(bookId, 0.045, true);
    const pos = this.getBookScreenPosition(bookId);
    if (pos) {
      this.callbacks.onHoverChanged?.({
        bookId: book.id,
        title: book.title,
        author: book.author,
        x: pos.x,
        y: pos.y,
      });
    }
    this.audio?.playBookSlide();
    return true;
  }

  private shelfKeyString(k: ShelfKey): string {
    return `${k.bookcaseId}:${k.bayIndex}:${k.shelfIndex}`;
  }

  private recomputeAllSlots(): void {
    this.currentSlots.clear();
    for (const bcId of this.activeBookcases) {
      const cfg = BOOKCASE_CONFIGS[bcId];
      for (let bay = 0; bay < cfg.dims.bayCount; bay++) {
        for (let shelf = 0; shelf < cfg.dims.shelfBottomYs.length; shelf++) {
          const sk: ShelfKey = { bookcaseId: bcId, bayIndex: bay, shelfIndex: shelf };
          const useBaseline = !this.modifiedShelves.has(this.shelfKeyString(sk));
          const slots = computeShelfLayout(this.books, sk, {
            baselineSlots: useBaseline ? this.baselineSlots : undefined,
          });
          for (const s of slots) {
            this.currentSlots.set(s.bookId, s);
          }
        }
      }
    }
  }

  private rebuildShelfSlots(sk: ShelfKey, gapAtOrder?: number, gapWidth?: number): ComputedBookSlot[] {
    const useBaseline = !this.modifiedShelves.has(this.shelfKeyString(sk));
    const slots = computeShelfLayout(this.books, sk, {
      baselineSlots: useBaseline ? this.baselineSlots : undefined,
      gapAtOrder,
      gapWidth,
    });
    for (const s of slots) {
      this.currentSlots.set(s.bookId, s);
    }
    return slots;
  }

  private pickBookAtClient(clientX: number, clientY: number): { bookId: string; point: THREE.Vector3 } | null {
    const rect = this.domElement.getBoundingClientRect();
    _ndc.x = ((clientX - rect.left) / Math.max(1, rect.width)) * 2 - 1;
    _ndc.y = -((clientY - rect.top) / Math.max(1, rect.height)) * 2 + 1;
    _raycaster.setFromCamera(_ndc, this.camera);

    let bestDist = Infinity;
    let bestId: string | null = null;
    const bestPt = new THREE.Vector3();

    for (const bcId of this.activeBookcases) {
      const bc = this.bookcases.get(bcId);
      if (!bc) continue;
      bc.group.updateMatrixWorld();
      _invMat.copy(bc.group.matrixWorld).invert();
      _localOrigin.copy(_raycaster.ray.origin).applyMatrix4(_invMat);
      _localDir.copy(_raycaster.ray.direction).transformDirection(_invMat).normalize();
      _ray.set(_localOrigin, _localDir);

      for (const slot of this.currentSlots.values()) {
        if (slot.bookcaseId !== bcId) continue;
        if (slot.bookId === this.activeBookId && (this.mode === 'picked' || this.mode === 'open' || this.mode === 'dragging')) continue;

        const bayCenterX = slot.bayIndex === 0 ? -bc.bayOffsetX : bc.bayOffsetX;
        const cx = bayCenterX + slot.x;
        const cy = slot.y + slot.height / 2;
        const cz = slot.z;

        const pad = 0.004;
        _boxMin.set(cx - slot.width / 2 - pad, cy - slot.height / 2 - pad, cz - slot.depth / 2 - pad);
        _boxMax.set(cx + slot.width / 2 + pad, cy + slot.height / 2 + pad, cz + slot.depth / 2 + pad);

        const hit = _ray.intersectBox({ min: _boxMin, max: _boxMax } as THREE.Box3, _hitPt);
        if (hit) {
          const dist = hit.distanceTo(_localOrigin);
          if (dist < bestDist) {
            bestDist = dist;
            bestId = slot.bookId;
            bestPt.copy(hit).applyMatrix4(bc.group.matrixWorld);
          }
        }
      }
    }

    return bestId ? { bookId: bestId, point: bestPt } : null;
  }

  private resolveShelfTargetAtClient(clientX: number, clientY: number): {
    shelf: ShelfKey;
    order: number;
    gapX: number;
    fits: boolean;
    worldPos: THREE.Vector3;
  } | null {
    const rect = this.domElement.getBoundingClientRect();
    _ndc.x = ((clientX - rect.left) / Math.max(1, rect.width)) * 2 - 1;
    _ndc.y = -((clientY - rect.top) / Math.max(1, rect.height)) * 2 + 1;
    _raycaster.setFromCamera(_ndc, this.camera);

    const activeBook = this.activeBookId ? this.getBookById(this.activeBookId) : null;
    if (!activeBook) return null;

    let bestDist = Infinity;
    let bestResult: {
      shelf: ShelfKey;
      order: number;
      gapX: number;
      fits: boolean;
      worldPos: THREE.Vector3;
    } | null = null;

    for (const bcId of this.activeBookcases) {
      const bc = this.bookcases.get(bcId);
      if (!bc) continue;
      bc.group.updateMatrixWorld();

      _planeNormal.set(0, 0, 1).transformDirection(bc.group.matrixWorld).normalize();
      _planePt.set(0, 1.5, 0.14).applyMatrix4(bc.group.matrixWorld);
      _plane.setFromNormalAndCoplanarPoint(_planeNormal, _planePt);

      const hit = _raycaster.ray.intersectPlane(_plane, _hitPt);
      if (!hit) continue;
      const dist = hit.distanceTo(_raycaster.ray.origin);
      if (dist >= bestDist) continue;

      _invMat.copy(bc.group.matrixWorld).invert();
      const local = _tmpVec.copy(hit).applyMatrix4(_invMat);

      const halfTotalW = bc.bayOffsetX + bc.dims.bayInnerWidth / 2 + 0.08;
      if (local.x < -halfTotalW || local.x > halfTotalW) continue;
      const minY = bc.dims.shelfBottomYs[0] - 0.08;
      const maxY = bc.dims.shelfBottomYs[bc.dims.shelfBottomYs.length - 1] + bc.dims.shelfClearHeight + 0.06;
      if (local.y < minY || local.y > maxY) continue;

      const bayIndex = local.x < 0 ? 0 : 1;
      const bayCenterX = bayIndex === 0 ? -bc.bayOffsetX : bc.bayOffsetX;
      const bayLocalX = local.x - bayCenterX;

      let bestShelf = 0;
      let bestShelfDist = Infinity;
      for (let s = 0; s < bc.dims.shelfBottomYs.length; s++) {
        const midY = bc.dims.shelfBottomYs[s] + bc.dims.shelfClearHeight * 0.45;
        const dy = Math.abs(local.y - midY);
        if (dy < bestShelfDist) {
          bestShelfDist = dy;
          bestShelf = s;
        }
      }

      const sk: ShelfKey = { bookcaseId: bcId, bayIndex, shelfIndex: bestShelf };
      const shelfSlots = Array.from(this.currentSlots.values()).filter(
        (s) =>
          s.bookcaseId === sk.bookcaseId &&
          s.bayIndex === sk.bayIndex &&
          s.shelfIndex === sk.shelfIndex &&
          s.bookId !== activeBook.id,
      );
      const insert = findNearestInsertSlot(shelfSlots, bayLocalX);
      const sameShelf =
        activeBook.placement.bookcaseId === sk.bookcaseId &&
        activeBook.placement.bayIndex === sk.bayIndex &&
        activeBook.placement.shelfIndex === sk.shelfIndex;
      const fits = sameShelf ? true : canFitBookOnShelf(this.books, activeBook, sk, this.baselineSlots).fits;

      bestDist = dist;
      bestResult = {
        shelf: sk,
        order: insert.order,
        gapX: insert.gapX,
        fits,
        worldPos: hit.clone(),
      };
    }

    return bestResult;
  }

  private disposeDynamicEntry(entry: DynamicMeshEntry): void {
    this.dynamicGroup.remove(entry.group);
    entry.geometries.forEach((g) => g.dispose());
    entry.materials.forEach((m) => m.dispose());
    entry.textures.forEach((t) => t.dispose());
  }

  private createDynamicBookEntry(book: BookRecord, slot: ComputedBookSlot, highDetail: boolean): DynamicMeshEntry {
    const bc = this.bookcases.get(slot.bookcaseId)!;
    bc.group.updateMatrixWorld();
    const localPose = bc.getBookLocalPose(slot);
    const wPos = localPose.pos.clone().applyMatrix4(bc.group.matrixWorld);
    const wQuat = bc.group.quaternion.clone().multiply(localPose.quat);

    const group = new THREE.Group();
    const geometries: THREE.BufferGeometry[] = [];
    const materials: THREE.Material[] = [];
    const textures: THREE.Texture[] = [];

    const w = slot.width;
    const h = slot.height;
    const d = slot.depth;

    const spineTex = highDetail ? createDetailedSpineTexture(book, this.maxAniso) : null;
    const coverTex = highDetail ? createDetailedCoverTexture(book, false, this.maxAniso) : null;
    if (spineTex) textures.push(spineTex);
    if (coverTex) textures.push(coverTex);

    const spineMat = new THREE.MeshStandardMaterial({
      color: spineTex ? 0xffffff : new THREE.Color(book.binding.color),
      ...(spineTex ? { map: spineTex } : {}),
      roughness: book.binding.material === 'leather' ? 0.68 : 0.84,
      metalness: 0.14,
      emissive: new THREE.Color(0x3a240e),
      emissiveIntensity: 0,
    });
    const coverMat = new THREE.MeshStandardMaterial({
      color: coverTex ? 0xffffff : new THREE.Color(book.binding.color),
      ...(coverTex ? { map: coverTex } : {}),
      roughness: book.binding.material === 'leather' ? 0.72 : 0.86,
      metalness: 0.10,
      emissive: new THREE.Color(0x3a240e),
      emissiveIntensity: 0,
    });
    const paperMat = new THREE.MeshStandardMaterial({
      color: 0xe6d8b9,
      roughness: 0.92,
      metalness: 0,
    });
    materials.push(spineMat, coverMat, paperMat);

    const pbGeo = new THREE.BoxGeometry(Math.max(0.008, w - 0.006), h - 0.008, d - 0.008);
    geometries.push(pbGeo);
    const pb = new THREE.Mesh(pbGeo, paperMat);
    pb.position.z = -0.002;
    group.add(pb);

    const bGeo = new THREE.BoxGeometry(0.004, h, d);
    geometries.push(bGeo);
    const leftBoard = new THREE.Mesh(bGeo, coverMat);
    leftBoard.position.x = -w / 2 + 0.002;
    const rightBoard = new THREE.Mesh(bGeo, coverMat);
    rightBoard.position.x = w / 2 - 0.002;
    group.add(leftBoard, rightBoard);

    const sGeo = new THREE.PlaneGeometry(w, h);
    geometries.push(sGeo);
    const spinePlane = new THREE.Mesh(sGeo, spineMat);
    spinePlane.position.z = d / 2 + 0.001;
    group.add(spinePlane);

    group.position.copy(wPos);
    group.quaternion.copy(wQuat);
    this.dynamicGroup.add(group);

    return {
      bookId: book.id,
      bookcaseId: slot.bookcaseId,
      group,
      materials,
      textures,
      geometries,
      basePos: wPos.clone(),
      baseQuat: wQuat.clone(),
      curPos: wPos.clone(),
      curQuat: wQuat.clone(),
      targetPos: wPos.clone(),
      targetQuat: wQuat.clone(),
      spineMat,
      coverMat,
    };
  }

  private syncExcludedBooks(nextExcluded: Set<string>): void {
    const affectedBookcases = new Set<BookcaseId>();
    for (const id of this.excludedBookIds) {
      if (!nextExcluded.has(id)) {
        const b = this.getBookById(id);
        if (b) affectedBookcases.add(b.placement.bookcaseId);
        const entry = this.dynamicEntries.get(id);
        if (entry) {
          affectedBookcases.add(entry.bookcaseId);
          this.disposeDynamicEntry(entry);
          this.dynamicEntries.delete(id);
        }
      }
    }
    for (const id of nextExcluded) {
      if (!this.excludedBookIds.has(id)) {
        const b = this.getBookById(id);
        if (b) affectedBookcases.add(b.placement.bookcaseId);
      }
    }
    for (const bcId of this.dirtyBookcases) affectedBookcases.add(bcId);
    this.dirtyBookcases.clear();

    this.excludedBookIds = nextExcluded;

    if (affectedBookcases.size > 0) {
      const handle = this.bookcases.values().next().value;
      if (handle) {
        handle.rebuildBooks(this.books, this.currentSlots, this.excludedBookIds);
      }
    }
  }

  private updateShelfDynamicVisuals(focusBookId: string | null, hoverAmount: number, shiftNeighbors: boolean): void {
    const nextExcluded = new Set<string>();
    const activeEntries: Array<{ book: BookRecord; slot: ComputedBookSlot; shiftX: number; tiltZDelta: number; pullZ: number; highlight: boolean }> = [];

    if (focusBookId) {
      const book = this.getBookById(focusBookId);
      const slot = this.currentSlots.get(focusBookId);
      if (book && slot) {
        const hideOnShelf = this.mode === 'picked' || this.mode === 'open';
        nextExcluded.add(book.id);
        if (!hideOnShelf) {
          activeEntries.push({
            book,
            slot,
            shiftX: 0,
            tiltZDelta: 0,
            pullZ: hoverAmount,
            highlight: true,
          });
        }

        if (shiftNeighbors && slot.mode !== 'stacked') {
          const sameShelf = Array.from(this.currentSlots.values()).filter(
            (s) => s.bookcaseId === slot.bookcaseId && s.bayIndex === slot.bayIndex && s.shelfIndex === slot.shelfIndex,
          );
          const shifts = computeNeighborShifts(sameShelf, book.id, this.mode === 'idle' ? 0.004 : 0.011);
          for (const [nid, delta] of shifts) {
            const nb = this.getBookById(nid);
            const ns = this.currentSlots.get(nid);
            if (nb && ns) {
              nextExcluded.add(nid);
              activeEntries.push({
                book: nb,
                slot: ns,
                shiftX: delta.shiftX,
                tiltZDelta: delta.tiltZDelta,
                pullZ: 0,
                highlight: false,
              });
            }
          }
        }
      }
    }

    if ((this.mode === 'dragging' || this.mode === 'move-key') && this.dragTargetShelf && this.dragTargetFits && this.activeBookId) {
      const activeBook = this.getBookById(this.activeBookId);
      if (activeBook) {
        const previewSlots = computeShelfLayout(this.books, this.dragTargetShelf, {
          excludeBookId: activeBook.id,
          gapAtOrder: this.dragTargetOrder,
          gapWidth: activeBook.dimensions.thickness + 0.016,
          baselineSlots: this.modifiedShelves.has(this.shelfKeyString(this.dragTargetShelf))
            ? undefined
            : this.baselineSlots,
        });
        for (const ps of previewSlots) {
          if (ps.mode === 'stacked') continue;
          const orig = this.currentSlots.get(ps.bookId);
          if (!orig || Math.abs(ps.x - orig.x) < 0.003) continue;
          const nb = this.getBookById(ps.bookId);
          if (!nb) continue;
          nextExcluded.add(nb.id);
          activeEntries.push({
            book: nb,
            slot: orig,
            shiftX: ps.x - orig.x,
            tiltZDelta: 0,
            pullZ: 0,
            highlight: false,
          });
        }
      }
    }

    this.syncExcludedBooks(nextExcluded);

    for (const item of activeEntries) {
      let entry = this.dynamicEntries.get(item.book.id);
      const needsHighDetail = item.highlight;
      if (!entry) {
        entry = this.createDynamicBookEntry(item.book, item.slot, needsHighDetail);
        this.dynamicEntries.set(item.book.id, entry);
      }
      const bc = this.bookcases.get(item.slot.bookcaseId);
      if (!bc) continue;
      const adjustedSlot: ComputedBookSlot = {
        ...item.slot,
        x: item.slot.x + item.shiftX,
        z: item.slot.z + item.pullZ,
        tiltZ: item.slot.tiltZ + item.tiltZDelta,
      };
      const localPose = bc.getBookLocalPose(adjustedSlot);
      entry.targetPos.copy(localPose.pos).applyMatrix4(bc.group.matrixWorld);
      entry.targetQuat.copy(bc.group.quaternion).multiply(localPose.quat);

      if (this.mode === 'dragging' && item.book.id === this.activeBookId) {
        entry.targetPos.copy(this.dragWorldPos);
        entry.targetQuat.copy(this.camera.quaternion);
      }

      if (entry.spineMat) {
        entry.spineMat.emissiveIntensity = item.highlight ? 0.38 : 0;
      }
      if (entry.coverMat) {
        entry.coverMat.emissiveIntensity = item.highlight ? 0.25 : 0;
      }

      if (this.reducedMotion) {
        entry.curPos.copy(entry.targetPos);
        entry.curQuat.copy(entry.targetQuat);
        entry.group.position.copy(entry.curPos);
        entry.group.quaternion.copy(entry.curQuat);
      }
    }
  }

  private buildInspectRig(book: BookRecord): InspectBookRig {
    const root = new THREE.Group();
    const spinGroup = new THREE.Group();
    root.add(spinGroup);

    const geometries: THREE.BufferGeometry[] = [];
    const materials: THREE.Material[] = [];
    const textures: THREE.Texture[] = [];

    const coverW = 0.22;
    const coverH = 0.31;
    const thick = Math.max(0.026, Math.min(0.052, book.dimensions.thickness * 1.15));
    const boardT = 0.0045;

    const frontTex = createDetailedCoverTexture(book, false, this.maxAniso, null);
    const backTex = createDetailedCoverTexture(book, true, this.maxAniso, null);
    const spineTex = createDetailedSpineTexture(book, this.maxAniso);
    const leftTex = createBookPageTexture(book, 'left', 0, this.maxAniso, null);
    const rightTex = createBookPageTexture(book, 'right', 0, this.maxAniso, null);
    textures.push(frontTex, backTex, spineTex, leftTex, rightTex);

    const frontMat = new THREE.MeshStandardMaterial({
      color: 0xffffff,
      map: frontTex,
      emissive: new THREE.Color(0xffdfa6),
      emissiveMap: frontTex,
      emissiveIntensity: 0.14,
      roughness: 0.62,
      metalness: 0.14,
    });
    const backMat = new THREE.MeshStandardMaterial({
      color: 0xffffff,
      map: backTex,
      emissive: new THREE.Color(0xffdfa6),
      emissiveMap: backTex,
      emissiveIntensity: 0.12,
      roughness: 0.66,
      metalness: 0.12,
    });
    const spineMat = new THREE.MeshStandardMaterial({
      color: 0xffffff,
      map: spineTex,
      emissive: new THREE.Color(0xffdfa6),
      emissiveMap: spineTex,
      emissiveIntensity: 0.14,
      roughness: 0.62,
      metalness: 0.16,
    });
    const innerBoardMat = new THREE.MeshStandardMaterial({
      color: 0xcab897,
      roughness: 0.90,
      metalness: 0,
    });
    const paperEdgeMat = new THREE.MeshStandardMaterial({
      color: 0xe3d5b6,
      roughness: 0.92,
      metalness: 0,
    });
    const pageMatLeft = new THREE.MeshStandardMaterial({
      color: 0xffffff,
      map: leftTex,
      emissive: new THREE.Color(0xfff4da),
      emissiveMap: leftTex,
      emissiveIntensity: 0.48,
      roughness: 0.90,
      side: THREE.FrontSide,
    });
    const pageMatRight = new THREE.MeshStandardMaterial({
      color: 0xffffff,
      map: rightTex,
      emissive: new THREE.Color(0xfff4da),
      emissiveMap: rightTex,
      emissiveIntensity: 0.48,
      roughness: 0.90,
      side: THREE.FrontSide,
    });
    const flipMat = new THREE.MeshStandardMaterial({
      color: 0xffffff,
      map: rightTex,
      emissive: new THREE.Color(0xfff4da),
      emissiveMap: rightTex,
      emissiveIntensity: 0.48,
      roughness: 0.90,
      side: THREE.DoubleSide,
    });
    materials.push(frontMat, backMat, spineMat, innerBoardMat, paperEdgeMat, pageMatLeft, pageMatRight, flipMat);

    const backGeo = new THREE.BoxGeometry(coverW, coverH, boardT);
    geometries.push(backGeo);
    const backBoard = new THREE.Mesh(backGeo, [innerBoardMat, innerBoardMat, innerBoardMat, innerBoardMat, innerBoardMat, backMat]);
    backBoard.position.set(coverW / 2, 0, -thick / 2);
    spinGroup.add(backBoard);

    const pbGeo = new THREE.BoxGeometry(coverW - 0.01, coverH - 0.014, thick - boardT * 2);
    geometries.push(pbGeo);
    const paperBlock = new THREE.Mesh(pbGeo, paperEdgeMat);
    paperBlock.position.set(coverW / 2, 0, 0);
    spinGroup.add(paperBlock);

    const spGeo = new THREE.BoxGeometry(boardT * 1.4, coverH, thick + boardT);
    geometries.push(spGeo);
    const spineMesh = new THREE.Mesh(spGeo, [spineMat, spineMat, innerBoardMat, innerBoardMat, spineMat, spineMat]);
    spineMesh.position.set(0, 0, 0);
    spinGroup.add(spineMesh);

    const coverPivot = new THREE.Group();
    coverPivot.position.set(0, 0, thick / 2);
    spinGroup.add(coverPivot);

    const fGeo = new THREE.BoxGeometry(coverW, coverH, boardT);
    geometries.push(fGeo);
    const frontBoard = new THREE.Mesh(fGeo, [innerBoardMat, innerBoardMat, innerBoardMat, innerBoardMat, frontMat, innerBoardMat]);
    frontBoard.position.set(coverW / 2, 0, 0);
    coverPivot.add(frontBoard);

    const lpGeo = new THREE.PlaneGeometry(coverW - 0.012, coverH - 0.016, 12, 1);
    const lpAttr = lpGeo.attributes.position;
    for (let i = 0; i < lpAttr.count; i++) {
      const px = lpAttr.getX(i);
      const norm = (px + (coverW - 0.012) / 2) / (coverW - 0.012);
      // Positive local Z becomes -Z in coverPivot after rotation.y = PI (bowing away from frontBoard toward the reader)
      lpAttr.setZ(i, Math.sin(norm * Math.PI) * 0.007);
    }
    lpGeo.computeVertexNormals();
    geometries.push(lpGeo);
    const leftPage = new THREE.Mesh(lpGeo, pageMatLeft);
    leftPage.rotation.y = Math.PI;
    leftPage.position.set(coverW / 2, 0, -boardT / 2 - 0.003);
    leftPage.visible = false;
    coverPivot.add(leftPage);

    const rpGeo = new THREE.PlaneGeometry(coverW - 0.012, coverH - 0.016, 12, 1);
    const rpAttr = rpGeo.attributes.position;
    for (let i = 0; i < rpAttr.count; i++) {
      const px = rpAttr.getX(i);
      const norm = (px + (coverW - 0.012) / 2) / (coverW - 0.012);
      rpAttr.setZ(i, Math.sin(norm * Math.PI) * 0.007);
    }
    rpGeo.computeVertexNormals();
    geometries.push(rpGeo);
    const rightPage = new THREE.Mesh(rpGeo, pageMatRight);
    rightPage.position.set(coverW / 2, 0, thick / 2 - boardT + 0.0025);
    rightPage.visible = false;
    spinGroup.add(rightPage);

    const flipPivot = new THREE.Group();
    flipPivot.position.set(0.004, 0, thick / 2 - boardT + 0.0035);
    flipPivot.visible = false;
    spinGroup.add(flipPivot);

    const flGeo = new THREE.PlaneGeometry(coverW - 0.014, coverH - 0.018, 16, 1);
    flGeo.translate((coverW - 0.014) / 2, 0, 0);
    geometries.push(flGeo);
    const flipLeaf = new THREE.Mesh(flGeo, flipMat);
    flipPivot.add(flipLeaf);

    const scrimMat = new THREE.MeshBasicMaterial({
      color: 0x0b0806,
      transparent: true,
      opacity: 0,
      depthWrite: false,
      side: THREE.DoubleSide,
    });
    const scrimGeo = new THREE.PlaneGeometry(3.5, 2.4);
    geometries.push(scrimGeo);
    materials.push(scrimMat);
    const scrim = new THREE.Mesh(scrimGeo, scrimMat);
    scrim.position.set(0, 0, -0.34);
    scrim.renderOrder = 8;
    root.add(scrim);

    spinGroup.position.x = -coverW / 2;

    const slot = this.currentSlots.get(book.id);
    const startPos = new THREE.Vector3();
    const startQuat = new THREE.Quaternion();
    if (slot) {
      const bc = this.bookcases.get(slot.bookcaseId);
      if (bc) {
        const lp = bc.getBookLocalPose(slot);
        startPos.copy(lp.pos).applyMatrix4(bc.group.matrixWorld);
        startQuat.copy(bc.group.quaternion).multiply(lp.quat);
      }
    }
    root.position.copy(startPos);
    root.quaternion.copy(startQuat);
    this.scene.add(root);

    const totalSpreads = Math.max(1, buildBookPages(book).spreads.length);

    const rig: InspectBookRig = {
      book,
      root,
      spinGroup,
      backBoard,
      spineMesh,
      coverPivot,
      frontBoard,
      leftPage,
      rightPage,
      flipPivot,
      flipLeaf,
      paperBlock,
      scrim,
      textures,
      materials,
      geometries,
      spreadIndex: 0,
      totalSpreads,
      frontMat,
      pageMatLeft,
      pageMatRight,
      flipMat,
      customCoverImg: null,
      coverAngle: 0,
      targetCoverAngle: 0,
      flipProgress: 0,
      flippingDir: 0,
      userRotX: 0,
      userRotY: 0,
      targetUserRotX: 0,
      targetUserRotY: 0,
      worldPos: startPos,
      worldQuat: startQuat,
    };

    // Asynchronously apply custom cover Blob if attached
    const coverBlob = this.callbacks.getCoverBlob?.(book.id);
    if (coverBlob) {
      void loadImageElementFromBlob(coverBlob)
        .then((img) => {
          if (this.disposed || this.inspectRig !== rig) return;
          rig.customCoverImg = img;
          const nextFront = createDetailedCoverTexture(book, false, this.maxAniso, img);
          rig.textures.push(nextFront);
          rig.frontMat.map = nextFront;
          rig.frontMat.emissiveMap = nextFront;
          rig.frontMat.needsUpdate = true;

          if (rig.spreadIndex === 0) {
            const nextRight = createBookPageTexture(book, 'right', 0, this.maxAniso, img);
            rig.textures.push(nextRight);
            rig.pageMatRight.map = nextRight;
            rig.pageMatRight.emissiveMap = nextRight;
            rig.pageMatRight.needsUpdate = true;
          }
        })
        .catch(() => {
          // Non-fatal fallback to standard leather cover
        });
    }

    return rig;
  }

  private disposeInspectRig(): void {
    if (!this.inspectRig) return;
    const r = this.inspectRig;
    this.scene.remove(r.root);
    r.geometries.forEach((g) => g.dispose());
    r.materials.forEach((m) => m.dispose());
    r.textures.forEach((t) => t.dispose());
    this.inspectRig = null;
  }

  private emitActiveChanged(): void {
    if (!this.activeBookId) {
      this.callbacks.onActiveChanged?.(null);
      return;
    }
    const book = this.getBookById(this.activeBookId);
    if (!book) {
      this.callbacks.onActiveChanged?.(null);
      return;
    }
    this.callbacks.onActiveChanged?.({
      id: book.id,
      title: book.title,
      author: book.authors?.length ? book.authors.join(', ') : book.author,
      mode: this.mode,
      spreadIndex: this.inspectRig?.spreadIndex ?? 0,
      totalSpreads: this.inspectRig?.totalSpreads ?? 1,
      moveTarget: this.mode === 'move-key' && this.dragTargetShelf ? { ...this.dragTargetShelf } : undefined,
    });
  }

  public pickBook(bookId: string): boolean {
    const book = this.getBookById(bookId);
    if (!book) return false;
    this.disposeInspectRig();

    this.activeBookId = bookId;
    this.selectedBookId = bookId;
    this.mode = 'picked';
    this.controls.enabled = false;
    this.slotMarker.visible = false;
    this.callbacks.onHoverChanged?.(null);

    this.inspectRig = this.buildInspectRig(book);
    this.updateShelfDynamicVisuals(bookId, 0, true);
    this.audio?.playBookSlide();
    this.emitActiveChanged();
    return true;
  }

  public openBookDirectly(bookId: string): boolean {
    if (!this.pickBook(bookId)) return false;
    this.openPickedBook();
    return true;
  }

  public openPickedBook(): void {
    if (!this.inspectRig) return;
    if (this.mode === 'picked') {
      this.mode = 'open';
      this.inspectRig.targetCoverAngle = -Math.PI * 0.90;
      this.inspectRig.targetUserRotX = -0.04;
      this.inspectRig.targetUserRotY = 0;
      this.inspectRig.leftPage.visible = true;
      this.inspectRig.rightPage.visible = true;
      this.audio?.playPageFlip();
      this.emitActiveChanged();
    }
  }

  public flipPage(dir: 1 | -1): void {
    if (!this.inspectRig || this.mode !== 'open') return;
    if (this.inspectRig.flippingDir !== 0) {
      this.inspectRig.flippingDir = 0;
      this.inspectRig.flipProgress = 0;
      this.inspectRig.flipPivot.visible = false;
    }
    const nextSpread = this.inspectRig.spreadIndex + dir;
    if (nextSpread < 0 || nextSpread >= this.inspectRig.totalSpreads) return;

    this.inspectRig.flippingDir = dir;
    this.inspectRig.flipProgress = 0;
    this.inspectRig.flipPivot.visible = true;

    const turningTex = createBookPageTexture(
      this.inspectRig.book,
      dir === 1 ? 'right' : 'left',
      this.inspectRig.spreadIndex,
      this.maxAniso,
      this.inspectRig.customCoverImg,
    );
    this.inspectRig.textures.push(turningTex);
    this.inspectRig.flipMat.map = turningTex;
    this.inspectRig.flipMat.emissiveMap = turningTex;
    this.inspectRig.flipMat.needsUpdate = true;

    const newLeft = createBookPageTexture(
      this.inspectRig.book,
      'left',
      nextSpread,
      this.maxAniso,
      this.inspectRig.customCoverImg,
    );
    const newRight = createBookPageTexture(
      this.inspectRig.book,
      'right',
      nextSpread,
      this.maxAniso,
      this.inspectRig.customCoverImg,
    );
    this.inspectRig.textures.push(newLeft, newRight);
    this.inspectRig.pageMatLeft.map = newLeft;
    this.inspectRig.pageMatLeft.emissiveMap = newLeft;
    this.inspectRig.pageMatRight.map = newRight;
    this.inspectRig.pageMatRight.emissiveMap = newRight;
    this.inspectRig.pageMatLeft.needsUpdate = true;
    this.inspectRig.pageMatRight.needsUpdate = true;

    this.inspectRig.spreadIndex = nextSpread;
    this.audio?.playPageFlip();
    this.emitActiveChanged();
  }

  public returnActiveBook(): void {
    if (this.mode === 'idle') return;
    this.disposeInspectRig();
    this.slotMarker.visible = false;
    this.controls.enabled = true;
    this.isRotatingPicked = false;
    this.dragTargetShelf = null;

    this.mode = 'idle';
    const returningId = this.activeBookId;
    this.activeBookId = null;

    this.updateShelfDynamicVisuals(null, 0, false);
    if (returningId) this.audio?.playBookPlace();
    this.emitActiveChanged();
  }

  public startKeyboardMoveMode(): void {
    let targetId = this.activeBookId ?? this.selectedBookId ?? this.hoveredBookId;
    if (!targetId) {
      targetId = getAdjacentBookId(this.books, this.currentSlots, null, 'right');
    }
    if (!targetId) return;
    const book = this.getBookById(targetId);
    if (!book) return;

    this.disposeInspectRig();
    this.activeBookId = book.id;
    this.selectedBookId = book.id;
    this.mode = 'move-key';
    this.controls.enabled = false;
    this.callbacks.onHoverChanged?.(null);

    this.dragTargetShelf = {
      bookcaseId: book.placement.bookcaseId,
      bayIndex: book.placement.bayIndex,
      shelfIndex: book.placement.shelfIndex,
    };
    this.dragTargetOrder = book.placement.order;
    this.updateKeyboardMovePreview();
    this.audio?.playBookSlide();
    this.callbacks.onToast?.('Vyber miesto šípkami · Enter potvrdí · Esc zruší', 'info');
    this.emitActiveChanged();
  }

  private updateKeyboardMovePreview(): void {
    if (!this.activeBookId || !this.dragTargetShelf) return;
    const book = this.getBookById(this.activeBookId);
    if (!book) return;
    const sk = this.dragTargetShelf;
    const sameShelf =
      book.placement.bookcaseId === sk.bookcaseId &&
      book.placement.bayIndex === sk.bayIndex &&
      book.placement.shelfIndex === sk.shelfIndex;
    const shelfSlots = Array.from(this.currentSlots.values()).filter(
      (s) => s.bookcaseId === sk.bookcaseId && s.bayIndex === sk.bayIndex && s.shelfIndex === sk.shelfIndex && s.bookId !== book.id,
    );
    const fits = sameShelf ? true : canFitBookOnShelf(this.books, book, sk, this.baselineSlots).fits;
    this.dragTargetFits = fits;
    this.dragTargetOrder = shelfSlots.length;
    const insert = findNearestInsertSlot(shelfSlots, 0.35);
    this.dragTargetGapX = insert.gapX;

    this.updateSlotMarker(sk, this.dragTargetGapX, fits);
    this.updateShelfDynamicVisuals(book.id, 0.04, true);
  }

  private updateSlotMarker(sk: ShelfKey, bayLocalX: number, fits: boolean): void {
    const bc = this.bookcases.get(sk.bookcaseId);
    if (!bc) return;
    bc.group.updateMatrixWorld();
    const bayCenterX = sk.bayIndex === 0 ? -bc.bayOffsetX : bc.bayOffsetX;
    const y = bc.dims.shelfBottomYs[sk.shelfIndex] + 0.14;
    const localPos = _tmpVec.set(bayCenterX + bayLocalX, y, bc.dims.shelfDepth / 2 + 0.01);
    this.slotMarker.position.copy(localPos).applyMatrix4(bc.group.matrixWorld);
    this.slotMarker.quaternion.copy(bc.group.quaternion);
    this.slotMarkerMat.color.setHex(fits ? 0xe3b864 : 0xb85242);
    this.slotMarkerMat.emissive.setHex(fits ? 0x9c6e26 : 0x5c1f16);
    this.slotMarker.visible = true;
  }

  private commitMove(bookId: string, targetShelf: ShelfKey, targetOrder: number): boolean {
    const book = this.getBookById(bookId);
    if (!book) return false;
    const oldShelfKey = this.shelfKeyString({
      bookcaseId: book.placement.bookcaseId,
      bayIndex: book.placement.bayIndex,
      shelfIndex: book.placement.shelfIndex,
    });
    const oldBc = book.placement.bookcaseId;

    const result = moveBookToSlot(this.books, bookId, targetShelf, targetOrder, this.baselineSlots);
    if (!result.ok) {
      this.callbacks.onToast?.('Na tejto polici už nie je miesto — kniha sa vrátila na pôvodné miesto.', 'warning');
      this.audio?.playBookPlace();
      return false;
    }

    this.books = result.books;
    this.modifiedShelves.add(oldShelfKey);
    this.modifiedShelves.add(this.shelfKeyString(targetShelf));
    this.dirtyBookcases.add(oldBc);
    this.dirtyBookcases.add(targetShelf.bookcaseId);

    this.rebuildShelfSlots(
      { bookcaseId: book.placement.bookcaseId, bayIndex: book.placement.bayIndex, shelfIndex: book.placement.shelfIndex },
    );
    this.rebuildShelfSlots(targetShelf);

    this.audio?.playBookPlace();
    this.callbacks.onToast?.(
      `„${book.title}“ preložená (${getBookcaseLabel(targetShelf.bookcaseId)}, polica ${targetShelf.shelfIndex + 1}).`,
      'info',
    );
    this.callbacks.onCatalogChanged?.(this.getBooks());
    return true;
  }

  public handleKeyDown(key: string): boolean {
    const k = key.toLowerCase();

    if (k === 'escape') {
      if (this.mode !== 'idle') {
        this.returnActiveBook();
        return true;
      }
      if (this.selectedBookId) {
        this.selectedBookId = null;
        this.hoveredBookId = null;
        this.updateShelfDynamicVisuals(null, 0, false);
        this.callbacks.onHoverChanged?.(null);
        return true;
      }
      return false;
    }

    if (k === 'p') {
      if (this.mode === 'move-key') {
        this.returnActiveBook();
      } else {
        this.startKeyboardMoveMode();
      }
      return true;
    }

    const isArrow = key === 'ArrowLeft' || key === 'ArrowRight' || key === 'ArrowUp' || key === 'ArrowDown';
    if (isArrow) {
      const dir: ArrowDirection =
        key === 'ArrowLeft' ? 'left' : key === 'ArrowRight' ? 'right' : key === 'ArrowUp' ? 'up' : 'down';

      if (this.mode === 'open') {
        if (dir === 'right') this.flipPage(1);
        else if (dir === 'left') this.flipPage(-1);
        return true;
      }
      if (this.mode === 'picked' && this.inspectRig) {
        if (dir === 'left') this.inspectRig.targetUserRotY -= 0.4;
        if (dir === 'right') this.inspectRig.targetUserRotY += 0.4;
        if (dir === 'up') this.inspectRig.targetUserRotX -= 0.25;
        if (dir === 'down') this.inspectRig.targetUserRotX += 0.25;
        return true;
      }
      if (this.mode === 'move-key' && this.dragTargetShelf) {
        this.dragTargetShelf = getAdjacentShelfTarget(this.dragTargetShelf, dir, this.activeBookcases);
        this.updateKeyboardMovePreview();
        this.emitActiveChanged();
        return true;
      }

      const nextId = getAdjacentBookId(this.books, this.currentSlots, this.selectedBookId ?? this.hoveredBookId, dir);
      if (nextId) {
        this.selectedBookId = nextId;
        this.hoveredBookId = nextId;
        this.updateShelfDynamicVisuals(nextId, 0.018, true);
        const book = this.getBookById(nextId);
        const pos = this.getBookScreenPosition(nextId);
        if (book && pos) {
          this.callbacks.onHoverChanged?.({
            bookId: book.id,
            title: book.title,
            author: book.author,
            x: pos.x,
            y: pos.y,
          });
        }
        this.audio?.playBookSlide();
      }
      return true;
    }

    if (k === 'enter') {
      if (this.mode === 'move-key' && this.activeBookId && this.dragTargetShelf) {
        this.commitMove(this.activeBookId, this.dragTargetShelf, this.dragTargetOrder);
        this.returnActiveBook();
        return true;
      }
      if (this.mode === 'picked') {
        this.openPickedBook();
        return true;
      }
      if (this.mode === 'open') {
        const total = this.inspectRig?.totalSpreads ?? 1;
        this.flipPage(this.inspectRig && this.inspectRig.spreadIndex + 1 < total ? 1 : -1);
        return true;
      }
      if (this.mode === 'idle' && (this.selectedBookId || this.hoveredBookId)) {
        this.pickBook((this.selectedBookId ?? this.hoveredBookId)!);
        return true;
      }
    }

    return false;
  }

  private releaseCapture(): void {
    if (this.activePointerId !== null) {
      try {
        if (this.domElement.hasPointerCapture(this.activePointerId)) {
          this.domElement.releasePointerCapture(this.activePointerId);
        }
      } catch {
        // Ignore capture release error
      }
      this.activePointerId = null;
    }
  }

  private cancelActivePointer(): void {
    this.releaseCapture();
    if (this.mode === 'dragging') {
      this.returnActiveBook();
    } else if (this.mode === 'idle') {
      this.controls.enabled = true;
    }
    this.pointerDown = false;
    this.isRotatingPicked = false;
    this.downHitBookId = null;
    this.downOnInspectBook = false;
  }

  private onWindowBlur = (): void => {
    this.cancelActivePointer();
  };

  private onVisibilityChange = (): void => {
    if (document.hidden) {
      this.cancelActivePointer();
    }
  };

  private onPointerCancel = (): void => {
    this.cancelActivePointer();
  };

  private onPointerMove = (e: PointerEvent): void => {
    if (this.disposed) return;

    const dx = e.clientX - this.pointerLastX;
    const dy = e.clientY - this.pointerLastY;
    this.pointerLastX = e.clientX;
    this.pointerLastY = e.clientY;

    if (this.isRotatingPicked && this.inspectRig && (this.mode === 'picked' || this.mode === 'open')) {
      this.inspectRig.targetUserRotY += dx * 0.009;
      this.inspectRig.targetUserRotX = Math.max(-0.9, Math.min(0.9, this.inspectRig.targetUserRotX + dy * 0.009));
      return;
    }

    if (this.pointerDown && this.mode === 'idle' && this.downHitBookId) {
      const dist = Math.hypot(e.clientX - this.pointerStartX, e.clientY - this.pointerStartY);
      if (dist > 8) {
        this.mode = 'dragging';
        this.activeBookId = this.downHitBookId;
        this.selectedBookId = this.downHitBookId;
        this.controls.enabled = false;
        this.callbacks.onHoverChanged?.(null);
        this.audio?.playBookSlide();
        this.emitActiveChanged();
      }
    }

    if (this.mode === 'dragging' && this.activeBookId) {
      const res = this.resolveShelfTargetAtClient(e.clientX, e.clientY);
      if (res) {
        this.dragTargetShelf = res.shelf;
        this.dragTargetOrder = res.order;
        this.dragTargetGapX = res.gapX;
        this.dragTargetFits = res.fits;
        this.dragWorldPos.copy(res.worldPos).addScaledVector(_planeNormal, 0.14);
        this.updateSlotMarker(res.shelf, res.gapX, res.fits);
      } else {
        this.slotMarker.visible = false;
        this.dragTargetShelf = null;
        const rect = this.domElement.getBoundingClientRect();
        _ndc.x = ((e.clientX - rect.left) / Math.max(1, rect.width)) * 2 - 1;
        _ndc.y = -((e.clientY - rect.top) / Math.max(1, rect.height)) * 2 + 1;
        _raycaster.setFromCamera(_ndc, this.camera);
        this.dragWorldPos.copy(_raycaster.ray.origin).addScaledVector(_raycaster.ray.direction, 1.8);
      }
      this.updateShelfDynamicVisuals(this.activeBookId, 0, true);
      return;
    }

    // Hover detection ONLY when pointer is directly over the canvas (ignore UI dock/buttons!)
    if (this.mode === 'idle' && !this.pointerDown) {
      if (e.target !== this.domElement) {
        if (this.hoveredBookId) {
          this.hoveredBookId = null;
          this.updateShelfDynamicVisuals(null, 0, false);
          this.callbacks.onHoverChanged?.(null);
        }
        return;
      }
      const hit = this.pickBookAtClient(e.clientX, e.clientY);
      const nextHover = hit?.bookId ?? null;
      if (nextHover !== this.hoveredBookId) {
        this.hoveredBookId = nextHover;
        this.updateShelfDynamicVisuals(nextHover, nextHover ? 0.016 : 0, false);
        this.domElement.style.cursor = nextHover ? 'pointer' : '';
      }
      if (nextHover) {
        const book = this.getBookById(nextHover);
        if (book) {
          this.callbacks.onHoverChanged?.({
            bookId: book.id,
            title: book.title,
            author: book.author,
            x: e.clientX,
            y: e.clientY,
          });
        }
      } else {
        this.callbacks.onHoverChanged?.(null);
      }
    }
  };

  private onPointerDown = (e: PointerEvent): void => {
    if (this.disposed || e.button !== 0) return;
    // CRITICAL: Ignore pointer events originating on HUD overlays or modals
    if (e.target !== this.domElement) return;

    this.pointerDown = true;
    this.pointerStartX = e.clientX;
    this.pointerStartY = e.clientY;
    this.pointerLastX = e.clientX;
    this.pointerLastY = e.clientY;
    this.downHitBookId = null;
    this.downOnInspectBook = false;

    if ((this.mode === 'picked' || this.mode === 'open') && this.inspectRig) {
      const rect = this.domElement.getBoundingClientRect();
      _ndc.x = ((e.clientX - rect.left) / Math.max(1, rect.width)) * 2 - 1;
      _ndc.y = -((e.clientY - rect.top) / Math.max(1, rect.height)) * 2 + 1;
      _raycaster.setFromCamera(_ndc, this.camera);

      const hits = _raycaster.intersectObjects(
        [this.inspectRig.frontBoard, this.inspectRig.backBoard, this.inspectRig.paperBlock, this.inspectRig.leftPage, this.inspectRig.rightPage],
        false,
      );
      if (hits.length > 0) {
        this.downOnInspectBook = true;
        this.isRotatingPicked = true;
      }
      try {
        this.domElement.setPointerCapture(e.pointerId);
        this.activePointerId = e.pointerId;
      } catch {
        // Ignore capture failure
      }
      return;
    }

    if (this.mode === 'idle') {
      const hit = this.pickBookAtClient(e.clientX, e.clientY);
      if (hit) {
        this.downHitBookId = hit.bookId;
        this.controls.enabled = false;
        try {
          this.domElement.setPointerCapture(e.pointerId);
          this.activePointerId = e.pointerId;
        } catch {
          // Ignore capture failure
        }
      }
    }
  };

  private onPointerUp = (e: PointerEvent): void => {
    if (this.disposed) return;
    this.releaseCapture();

    // Ignore clicks/pointerups that didn't originate on canvas interactions
    if (!this.pointerDown && this.mode !== 'dragging' && !this.isRotatingPicked) {
      return;
    }

    const moveDist = Math.hypot(e.clientX - this.pointerStartX, e.clientY - this.pointerStartY);
    const wasClick = moveDist <= 8;

    if (this.mode === 'dragging' && this.activeBookId) {
      if (this.dragTargetShelf) {
        const ok = this.commitMove(this.activeBookId, this.dragTargetShelf, this.dragTargetOrder);
        if (!ok) {
          this.springBackTimer = 0.25;
        }
      }
      this.returnActiveBook();
    } else if ((this.mode === 'picked' || this.mode === 'open') && wasClick) {
      if (this.downOnInspectBook && this.inspectRig) {
        if (this.mode === 'picked') {
          this.openPickedBook();
        } else {
          const rect = this.domElement.getBoundingClientRect();
          const relX = (e.clientX - rect.left) / Math.max(1, rect.width);
          this.flipPage(relX >= 0.5 ? 1 : -1);
        }
      } else {
        this.returnActiveBook();
      }
    } else if (this.mode === 'idle' && wasClick && this.downHitBookId) {
      this.pickBook(this.downHitBookId);
    } else if (this.mode === 'idle') {
      this.controls.enabled = true;
    }

    this.pointerDown = false;
    this.isRotatingPicked = false;
    this.downHitBookId = null;
    this.downOnInspectBook = false;
  };

  private onPointerLeave = (): void => {
    if (this.mode === 'idle') {
      this.hoveredBookId = null;
      this.updateShelfDynamicVisuals(null, 0, false);
      this.callbacks.onHoverChanged?.(null);
      this.domElement.style.cursor = '';
    }
  };

  public update(dt: number): void {
    const totalDt = Math.min(0.45, Math.max(0.001, dt));
    const substeps = Math.max(1, Math.ceil(totalDt / 0.04));
    const safeDt = totalDt / substeps;

    for (let step = 0; step < substeps; step++) {
      const lerpSpeed = this.reducedMotion ? 1.0 : 1 - Math.exp(-12 * safeDt);

      if (this.springBackTimer > 0) {
        this.springBackTimer = Math.max(0, this.springBackTimer - safeDt);
      }

      for (const entry of this.dynamicEntries.values()) {
        entry.curPos.lerp(entry.targetPos, lerpSpeed);
        entry.curQuat.slerp(entry.targetQuat, lerpSpeed);
        entry.group.position.copy(entry.curPos);
        entry.group.quaternion.copy(entry.curQuat);
      }

      if (this.inspectRig) {
        const r = this.inspectRig;
        this.camera.getWorldDirection(_camDir);
        _camUp.copy(this.camera.up).normalize();

        // Responsive close-up framing so both pages are large & razor sharp at 900px and fit cleanly at 390px
        const fovRad = THREE.MathUtils.degToRad(this.camera.fov);
        const tanHalfFov = Math.tan(fovRad / 2);
        const aspect = Math.max(0.42, this.camera.aspect || 1.6);
        const halfSpreadW = this.mode === 'open' ? 0.25 : 0.135;
        const distByWidth = halfSpreadW / (tanHalfFov * aspect);
        const baseDist = this.mode === 'open' ? 0.50 : 0.48;
        const dist = Math.max(baseDist, distByWidth);

        const targetWorldPos = _tmpVec.copy(this.camera.position).addScaledVector(_camDir, dist);

        const baseLookMat = _invMat.lookAt(this.camera.position, targetWorldPos, _camUp);
        const camFaceQuat = _tmpQuat.setFromRotationMatrix(baseLookMat);
        const rotEuler = _tmpEuler.set(r.userRotX, r.userRotY, 0, 'YXZ');
        const userQuat = new THREE.Quaternion().setFromEuler(rotEuler);
        const targetWorldQuat = camFaceQuat.clone().multiply(userQuat);

        r.userRotX += (r.targetUserRotX - r.userRotX) * lerpSpeed;
        r.userRotY += (r.targetUserRotY - r.userRotY) * lerpSpeed;

        const flyLerp = this.reducedMotion ? 1 : 1 - Math.exp(-11.5 * safeDt);
        r.worldPos.lerp(targetWorldPos, flyLerp);
        r.worldQuat.slerp(targetWorldQuat, flyLerp);
        r.root.position.copy(r.worldPos);
        r.root.quaternion.copy(r.worldQuat);

        const targetSpinX = this.mode === 'open' ? 0.0 : -0.11;
        r.spinGroup.position.x += (targetSpinX - r.spinGroup.position.x) * lerpSpeed;

        const scrimMat = r.scrim.material as THREE.MeshBasicMaterial;
        const targetScrim = this.mode === 'open' ? 0.65 : 0.40;
        scrimMat.opacity += (targetScrim - scrimMat.opacity) * lerpSpeed;

        r.coverAngle += (r.targetCoverAngle - r.coverAngle) * (this.reducedMotion ? 1 : 1 - Math.exp(-10.5 * safeDt));
        r.coverPivot.rotation.y = r.coverAngle;

        if (r.flippingDir !== 0) {
          r.flipProgress += safeDt * (this.reducedMotion ? 5.0 : 2.1);
          if (r.flipProgress >= 1) {
            r.flippingDir = 0;
            r.flipProgress = 0;
            r.flipPivot.visible = false;
          } else {
            const p = r.flipProgress;
            const eased = p * p * (3 - 2 * p);
            const ang = r.flippingDir === 1 ? -eased * Math.PI * 0.90 : -(1 - eased) * Math.PI * 0.90;
            r.flipPivot.rotation.y = ang;

            const posAttr = r.flipLeaf.geometry.attributes.position as THREE.BufferAttribute;
            const bendAmp = Math.sin(p * Math.PI) * 0.028;
            for (let i = 0; i < posAttr.count; i++) {
              const x = posAttr.getX(i);
              const norm = Math.max(0, Math.min(1, x / 0.206));
              posAttr.setZ(i, Math.sin(norm * Math.PI) * bendAmp);
            }
            posAttr.needsUpdate = true;
          }
        }
      }
    }
  }

  public dispose(): void {
    this.disposed = true;
    this.releaseCapture();
    this.domElement.removeEventListener('pointermove', this.onPointerMove);
    this.domElement.removeEventListener('pointerdown', this.onPointerDown);
    this.domElement.removeEventListener('pointercancel', this.onPointerCancel);
    this.domElement.removeEventListener('pointerleave', this.onPointerLeave);
    window.removeEventListener('pointerup', this.onPointerUp);
    window.removeEventListener('blur', this.onWindowBlur);
    document.removeEventListener('visibilitychange', this.onVisibilityChange);

    for (const entry of this.dynamicEntries.values()) {
      this.disposeDynamicEntry(entry);
    }
    this.dynamicEntries.clear();
    this.disposeInspectRig();

    this.scene.remove(this.dynamicGroup);
    this.scene.remove(this.slotMarker);
    this.slotMarker.geometry.dispose();
    this.slotMarkerMat.dispose();
  }
}
