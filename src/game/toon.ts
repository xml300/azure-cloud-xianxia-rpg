import * as THREE from 'three';

let sharedToonGradient: THREE.DataTexture | null = null;
const materialCache = new Map<string, THREE.MeshToonMaterial>();
const textureCache = new Map<string, THREE.CanvasTexture>();

export function getToonGradient(): THREE.DataTexture {
  if (sharedToonGradient) return sharedToonGradient;
  // Smooth 5-step painterly cel-shading ramp (rich shadows, crisp midtones, bright highlights)
  const colors = new Uint8Array([
    68, 74, 82, 255,
    118, 124, 130, 255,
    172, 176, 178, 255,
    224, 226, 224, 255,
    255, 255, 252, 255,
  ]);
  const tex = new THREE.DataTexture(colors, 5, 1, THREE.RGBAFormat);
  tex.minFilter = THREE.NearestFilter;
  tex.magFilter = THREE.NearestFilter;
  tex.generateMipmaps = false;
  tex.needsUpdate = true;
  sharedToonGradient = tex;
  return tex;
}

export function getTerrainTexture(): THREE.CanvasTexture {
  const existing = textureCache.get('terrain');
  if (existing) return existing;

  const canvas = document.createElement('canvas');
  canvas.width = 256;
  canvas.height = 256;
  const ctx = canvas.getContext('2d')!;
  ctx.fillStyle = '#efefef';
  ctx.fillRect(0, 0, 256, 256);

  // Painterly ink-wash / grass-stroke grain
  for (let i = 0; i < 900; i++) {
    const x = (i * 73) % 256;
    const y = (i * 137) % 256;
    const bright = 226 + ((i * 29) % 28);
    ctx.fillStyle = `rgb(${bright},${bright + 2},${bright - 2})`;
    ctx.fillRect(x, y, 6 + (i % 8), 2 + (i % 3));
  }
  const tex = new THREE.CanvasTexture(canvas);
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.RepeatWrapping;
  tex.repeat.set(28, 28);
  tex.needsUpdate = true;
  textureCache.set('terrain', tex);
  return tex;
}

export function getPlazaTileTexture(): THREE.CanvasTexture {
  const existing = textureCache.get('plaza');
  if (existing) return existing;

  const canvas = document.createElement('canvas');
  canvas.width = 512;
  canvas.height = 512;
  const ctx = canvas.getContext('2d')!;
  ctx.fillStyle = '#dcdcd0';
  ctx.fillRect(0, 0, 512, 512);

  // Subtle carved concentric stone rings + radial grout lines
  ctx.strokeStyle = 'rgba(72, 86, 82, 0.28)';
  ctx.lineWidth = 3;
  for (const r of [64, 128, 192, 240]) {
    ctx.beginPath();
    ctx.arc(256, 256, r, 0, Math.PI * 2);
    ctx.stroke();
  }
  for (let i = 0; i < 16; i++) {
    const a = (i / 16) * Math.PI * 2;
    ctx.beginPath();
    ctx.moveTo(256 + Math.cos(a) * 64, 256 + Math.sin(a) * 64);
    ctx.lineTo(256 + Math.cos(a) * 252, 256 + Math.sin(a) * 252);
    ctx.stroke();
  }
  // Subtle mineral speckles
  for (let i = 0; i < 600; i++) {
    const x = (i * 97) % 512;
    const y = (i * 193) % 512;
    ctx.fillStyle = i % 2 === 0 ? 'rgba(255,255,255,0.18)' : 'rgba(60,74,70,0.1)';
    ctx.fillRect(x, y, 4, 4);
  }
  const tex = new THREE.CanvasTexture(canvas);
  tex.needsUpdate = true;
  textureCache.set('plaza', tex);
  return tex;
}

export function getRoofTileTexture(): THREE.CanvasTexture {
  const existing = textureCache.get('roof');
  if (existing) return existing;

  const canvas = document.createElement('canvas');
  canvas.width = 128;
  canvas.height = 128;
  const ctx = canvas.getContext('2d')!;
  ctx.fillStyle = '#ffffff';
  ctx.fillRect(0, 0, 128, 128);
  ctx.fillStyle = 'rgba(18, 36, 38, 0.28)';
  for (let y = 0; y < 128; y += 16) {
    ctx.fillRect(0, y, 128, 4);
  }
  for (let x = 0; x < 128; x += 16) {
    ctx.fillRect(x, 0, 2, 128);
  }
  const tex = new THREE.CanvasTexture(canvas);
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.RepeatWrapping;
  tex.repeat.set(4, 3);
  tex.needsUpdate = true;
  textureCache.set('roof', tex);
  return tex;
}

export function createToonMaterial(
  color: THREE.ColorRepresentation,
  options?: {
    emissive?: THREE.ColorRepresentation;
    emissiveIntensity?: number;
    transparent?: boolean;
    opacity?: number;
    side?: THREE.Side;
    vertexColors?: boolean;
    map?: THREE.Texture;
    unique?: boolean;
  }
): THREE.MeshToonMaterial {
  if (!options?.unique && !options?.map) {
    const key = `${color}|${options?.emissive ?? 0}|${options?.emissiveIntensity ?? 0}|${options?.transparent ?? false}|${options?.opacity ?? 1}|${options?.side ?? THREE.FrontSide}|${options?.vertexColors ?? false}`;
    const cached = materialCache.get(key);
    if (cached) return cached;
    const mat = new THREE.MeshToonMaterial({
      color,
      gradientMap: getToonGradient(),
      emissive: options?.emissive ?? 0x000000,
      emissiveIntensity: options?.emissiveIntensity ?? 0,
      transparent: options?.transparent ?? false,
      opacity: options?.opacity ?? 1,
      side: options?.side ?? THREE.FrontSide,
      vertexColors: options?.vertexColors ?? false,
    });
    materialCache.set(key, mat);
    return mat;
  }

  return new THREE.MeshToonMaterial({
    color,
    gradientMap: getToonGradient(),
    emissive: options?.emissive ?? 0x000000,
    emissiveIntensity: options?.emissiveIntensity ?? 0,
    transparent: options?.transparent ?? false,
    opacity: options?.opacity ?? 1,
    side: options?.side ?? THREE.FrontSide,
    vertexColors: options?.vertexColors ?? false,
    map: options?.map ?? null,
  });
}
