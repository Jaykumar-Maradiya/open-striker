import * as THREE from 'three';

export type CharacterSurfaceKind = 'ripstop' | 'cordura' | 'leather' | 'composite';

export interface CharacterTextureSet {
  map: THREE.CanvasTexture;
  normalMap: THREE.CanvasTexture;
  roughnessMap: THREE.CanvasTexture;
  aoMap: THREE.CanvasTexture;
  metalnessMap: THREE.CanvasTexture;
}

const cache = new Map<string, CharacterTextureSet>();

function hash2D(x: number, y: number, seed: number): number {
  const n = Math.sin(x * 127.1 + y * 311.7 + seed * 74.7) * 43758.5453123;
  return n - Math.floor(n);
}

function hexToRgb(hex: string): [number, number, number] {
  const clean = hex.replace('#', '');
  const num = parseInt(clean.length === 3 ? clean.replace(/(.)/g, '$1$1') : clean, 16);
  return [(num >> 16) & 255, (num >> 8) & 255, num & 255];
}

function clampByte(v: number): number {
  return v < 0 ? 0 : v > 255 ? 255 : v | 0;
}

export function getCharacterTextureSet(
  kind: CharacterSurfaceKind,
  baseHex: string,
  size = 256
): CharacterTextureSet {
  const key = `${kind}:${baseHex}:${size}`;
  const existing = cache.get(key);
  if (existing) return existing;

  const [br, bg, bb] = hexToRgb(baseHex);
  const aCan = document.createElement('canvas');
  const rCan = document.createElement('canvas');
  const nCan = document.createElement('canvas');
  const aoCan = document.createElement('canvas');
  const mCan = document.createElement('canvas');
  aCan.width = rCan.width = nCan.width = aoCan.width = mCan.width = size;
  aCan.height = rCan.height = nCan.height = aoCan.height = mCan.height = size;

  const aCtx = aCan.getContext('2d')!;
  const rCtx = rCan.getContext('2d')!;
  const nCtx = nCan.getContext('2d')!;
  const aoCtx = aoCan.getContext('2d')!;
  const mCtx = mCan.getContext('2d')!;
  const aImg = aCtx.createImageData(size, size);
  const rImg = rCtx.createImageData(size, size);
  const nImg = nCtx.createImageData(size, size);
  const aoImg = aoCtx.createImageData(size, size);
  const mImg = mCtx.createImageData(size, size);
  const heights = new Float32Array(size * size);

  const seed = kind === 'ripstop' ? 17 : kind === 'cordura' ? 43 : kind === 'leather' ? 79 : 103;

  for (let y = 0; y < size; y++) {
    for (let x = 0; x < size; x++) {
      const idx = y * size + x;
      const p = idx * 4;
      const nx = x / size;
      const ny = y / size;

      let h = 0.5;
      let shade = 0;
      let rough = 205;

      if (kind === 'ripstop') {
        // Crosshatch military ripstop weave + subtle cloth fold shading
        const grid = x % 6 === 0 || y % 6 === 0 ? 0.16 : 0;
        const weave = ((x + y) % 2 === 0 ? 0.05 : -0.05);
        const fold = Math.sin(nx * Math.PI * 4 + Math.cos(ny * Math.PI * 2) * 1.2) * 0.22;
        const wear = hash2D(x, y, seed) * 0.12;
        h = 0.5 + grid + weave + fold + wear;
        shade = grid * 24 + fold * 28 + (wear - 0.06) * 18;
        rough = 212 + (wear - 0.06) * 35;
      } else if (kind === 'cordura') {
        // Heavy ballistic nylon / MOLLE webbing
        const molle = Math.abs(((ny * 5) % 1) - 0.5) > 0.4 ? 0.22 : 0;
        const grain = hash2D(Math.floor(x * 0.5), Math.floor(y * 0.5), seed) * 0.24;
        h = 0.45 + molle + grain;
        shade = (molle - 0.05) * 30 + (grain - 0.12) * 26;
        rough = 195 + (grain - 0.12) * 35;
      } else if (kind === 'leather') {
        // Matte tactical leather & rubber grain
        const cell = hash2D(Math.floor(x * 0.5), Math.floor(y * 0.5), seed);
        const crease = Math.sin(ny * Math.PI * 6 + cell * 0.6) * 0.14;
        h = 0.5 + (cell - 0.5) * 0.28 + crease;
        shade = (cell - 0.5) * 22 + crease * 24;
        rough = 175 + (cell - 0.5) * 32;
      } else {
        // Matte composite helmet shell
        const speckle = hash2D(x, y, seed) * 0.22;
        h = 0.5 + speckle;
        shade = (speckle - 0.11) * 22;
        rough = 158 + (speckle - 0.11) * 36;
      }

      heights[idx] = h;
      aImg.data[p] = clampByte(br + shade);
      aImg.data[p + 1] = clampByte(bg + shade);
      aImg.data[p + 2] = clampByte(bb + shade);
      aImg.data[p + 3] = 255;

      const rb = clampByte(rough);
      rImg.data[p] = rImg.data[p + 1] = rImg.data[p + 2] = rb;
      rImg.data[p + 3] = 255;

      const aoVal = clampByte(150 + h * 105);
      aoImg.data[p] = aoImg.data[p + 1] = aoImg.data[p + 2] = aoVal;
      aoImg.data[p + 3] = 255;

      const mVal = kind === 'composite' ? clampByte(70 + h * 65) : kind === 'cordura' ? 28 : 10;
      mImg.data[p] = mImg.data[p + 1] = mImg.data[p + 2] = mVal;
      mImg.data[p + 3] = 255;
    }
  }

  const strength = kind === 'cordura' ? 2.6 : 1.9;
  for (let y = 0; y < size; y++) {
    const ym = (y - 1 + size) % size;
    const yp = (y + 1) % size;
    for (let x = 0; x < size; x++) {
      const xm = (x - 1 + size) % size;
      const xp = (x + 1) % size;
      const dX = heights[y * size + xp] - heights[y * size + xm];
      const dY = heights[yp * size + x] - heights[ym * size + x];
      let nx = -dX * strength;
      let ny = -dY * strength;
      let nz = 1;
      const inv = 1 / Math.hypot(nx, ny, nz);
      nx *= inv;
      ny *= inv;
      nz *= inv;
      const p = (y * size + x) * 4;
      nImg.data[p] = clampByte((nx * 0.5 + 0.5) * 255);
      nImg.data[p + 1] = clampByte((ny * 0.5 + 0.5) * 255);
      nImg.data[p + 2] = clampByte((nz * 0.5 + 0.5) * 255);
      nImg.data[p + 3] = 255;
    }
  }

  aCtx.putImageData(aImg, 0, 0);
  rCtx.putImageData(rImg, 0, 0);
  nCtx.putImageData(nImg, 0, 0);
  aoCtx.putImageData(aoImg, 0, 0);
  mCtx.putImageData(mImg, 0, 0);

  const makeTex = (c: HTMLCanvasElement, srgb: boolean) => {
    const t = new THREE.CanvasTexture(c);
    t.wrapS = THREE.RepeatWrapping;
    t.wrapT = THREE.RepeatWrapping;
    t.repeat.set(2, 2);
    t.colorSpace = srgb ? THREE.SRGBColorSpace : THREE.NoColorSpace;
    t.channel = 0;
    return t;
  };

  const set: CharacterTextureSet = {
    map: makeTex(aCan, true),
    normalMap: makeTex(nCan, false),
    roughnessMap: makeTex(rCan, false),
    aoMap: makeTex(aoCan, false),
    metalnessMap: makeTex(mCan, false)
  };
  cache.set(key, set);
  return set;
}

let cachedContactShadowTex: THREE.CanvasTexture | null = null;
export function getContactShadowTexture(): THREE.CanvasTexture {
  if (cachedContactShadowTex) return cachedContactShadowTex;
  const c = document.createElement('canvas');
  c.width = 64;
  c.height = 64;
  const ctx = c.getContext('2d')!;
  const grad = ctx.createRadialGradient(32, 32, 4, 32, 32, 30);
  grad.addColorStop(0, 'rgba(0, 0, 0, 0.55)');
  grad.addColorStop(0.6, 'rgba(0, 0, 0, 0.22)');
  grad.addColorStop(1, 'rgba(0, 0, 0, 0)');
  ctx.fillStyle = grad;
  ctx.fillRect(0, 0, 64, 64);
  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  cachedContactShadowTex = tex;
  return tex;
}
