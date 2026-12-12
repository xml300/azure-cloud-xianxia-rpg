import * as THREE from 'three';

let sharedToonGradient: THREE.DataTexture | null = null;
const materialCache = new Map<string, THREE.MeshToonMaterial>();

export function getToonGradient(): THREE.DataTexture {
  if (sharedToonGradient) return sharedToonGradient;
  // 4-step crisp cel-shading ramp
  const colors = new Uint8Array([
    82, 82, 82, 255,
    145, 145, 145, 255,
    208, 208, 208, 255,
    255, 255, 255, 255,
  ]);
  const tex = new THREE.DataTexture(colors, 4, 1, THREE.RGBAFormat);
  tex.minFilter = THREE.NearestFilter;
  tex.magFilter = THREE.NearestFilter;
  tex.generateMipmaps = false;
  tex.needsUpdate = true;
  sharedToonGradient = tex;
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
    unique?: boolean;
  }
): THREE.MeshToonMaterial {
  if (!options?.unique) {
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
  });
}
