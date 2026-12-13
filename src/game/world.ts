import * as THREE from 'three';
import { BiomeId, HERB_DEFS, HerbId } from './types';
import {
  createToonMaterial,
  getPlazaTileTexture,
  getRoofTileTexture,
  getTerrainTexture,
} from './toon';
import { fbm2D, ridgedNoise2D, seededRng, valueNoise2D } from './noise';

export interface HerbNode {
  id: number;
  herbId: HerbId;
  position: THREE.Vector3;
  mesh: THREE.Group;
  budMesh: THREE.Mesh;
  collected: boolean;
  respawnTimer: number;
  chunkKey?: string;
}

export interface InteractablePoint {
  id: string;
  label: string;
  position: THREE.Vector3;
  radius: number;
  kind: 'elder' | 'stele' | 'cauldron' | 'portal_enter' | 'portal_exit';
  chunkKey?: string;
}

interface WorldChunk {
  key: string;
  cx: number;
  cz: number;
  group: THREE.Group;
  terrainGeo: THREE.BufferGeometry;
  floatingIslands: { mesh: THREE.Group; baseY: number; phase: number }[];
  portalRings: THREE.Mesh[];
}

export const CHUNK_SIZE = 72;
export const VIEW_RADIUS = 3;
export const SECRET_REALM_CENTER = new THREE.Vector3(0, 180, -320);
export const SECRET_REALM_RADIUS = 29;
export const SECT_ARRAY_CENTER = new THREE.Vector3(0, 6.8, 11.5);
export const SECT_PORTAL_POS = new THREE.Vector3(74, 0, -68);

export function getBiomeAt(x: number, z: number, inSecretRealm = false): BiomeId {
  if (inSecretRealm) return 'secret_realm';
  const distFromCenter = Math.hypot(x, z);
  if (distFromCenter < 38) return 'sect';

  // Smooth infinite multi-biome climate noise
  const temp = valueNoise2D(x * 0.0042 + 11.3, z * 0.0042 - 7.1, 101);
  const magic = valueNoise2D(x * 0.0045 - 23.7, z * 0.0045 + 19.4, 202);

  if (temp > 0.66) return 'rift';
  if (temp < 0.27) return 'frost';
  if (magic > 0.64) return 'ruins';
  if (magic < 0.34) return 'karst';
  return 'bamboo';
}

export function getTerrainHeight(x: number, z: number, inSecretRealm = false): number {
  if (inSecretRealm) {
    const dx = x - SECRET_REALM_CENTER.x;
    const dz = z - SECRET_REALM_CENTER.z;
    if (Math.hypot(dx, dz) <= SECRET_REALM_RADIUS + 1.5) {
      return SECRET_REALM_CENTER.y;
    }
    return SECRET_REALM_CENTER.y - 45;
  }

  const dCenter = Math.hypot(x, z);
  const sectWeight = Math.max(0, 1 - Math.max(0, dCenter - 23) / 28);

  // Smooth large-scale rolling mountains + medium hills + subtle detail
  const base = fbm2D(x * 0.0065, z * 0.0065, 3, 13) * 22.0;
  const ridge = ridgedNoise2D(x * 0.011, z * 0.011, 47);

  // Climate modulation for biome-specific elevation character
  const temp = valueNoise2D(x * 0.0042 + 11.3, z * 0.0042 - 7.1, 101);
  const magic = valueNoise2D(x * 0.0045 - 23.7, z * 0.0045 + 19.4, 202);

  let h = base + 4.5;

  // Cloud-Sea Karst dramatic peaks
  if (magic < 0.36 && temp >= 0.27 && temp <= 0.66) {
    const kFactor = Math.min(1, (0.36 - magic) / 0.16);
    h += Math.pow(ridge, 2.2) * 26 * kFactor;
  }

  // Frost Spirit Peaks alpine ridges
  if (temp < 0.3) {
    const fFactor = Math.min(1, (0.3 - temp) / 0.14);
    h += (10 + ridge * 18) * fFactor;
  }

  // Crimson Demon Rift rugged crags
  if (temp > 0.64) {
    const rFactor = Math.min(1, (temp - 0.64) / 0.14);
    h += (ridge * 12 - 3.5) * rFactor;
  }

  // Blend central Jade Mist Peak sanctuary smoothly to y = 6.5
  h = h * (1 - sectWeight) + 6.5 * sectWeight;
  return h;
}

export class XianxiaWorld {
  public group = new THREE.Group();
  public herbs: HerbNode[] = [];
  public interactables: InteractablePoint[] = [];

  private followGroup = new THREE.Group();
  private chunks = new Map<string, WorldChunk>();
  private lastPlayerChunkX = Number.NaN;
  private lastPlayerChunkZ = Number.NaN;

  private arrayRing!: THREE.Mesh;
  private cauldronFlame!: THREE.Mesh;
  private portalRings: THREE.Mesh[] = [];
  private qiMotes!: THREE.Points;
  private petalPoints!: THREE.Points;
  private skyLanterns: { mesh: THREE.Mesh; baseX: number; baseZ: number; speed: number; phase: number }[] = [];
  private nextHerbId = 1;

  // Shared GPU geometries for zero-leak infinite chunk streaming
  private terrainMat: THREE.MeshToonMaterial;
  private geoBambooStalk = new THREE.CylinderGeometry(0.14, 0.2, 1.0, 6);
  private geoBambooCanopy = new THREE.ConeGeometry(1.25, 2.4, 6);
  private geoGrass = new THREE.ConeGeometry(0.28, 0.9, 4);
  private geoBoulder = new THREE.DodecahedronGeometry(1.4, 0);
  private geoSpire = new THREE.ConeGeometry(2.6, 1.0, 5);
  private geoKarstPillar = new THREE.CylinderGeometry(2.6, 3.8, 1.0, 7);
  private geoKarstCap = new THREE.ConeGeometry(4.2, 5.5, 7);
  private geoIceCrystal = new THREE.OctahedronGeometry(2.2, 0);
  private geoPineTrunk = new THREE.CylinderGeometry(0.26, 0.44, 4.4, 6);
  private geoPineTop = new THREE.ConeGeometry(2.2, 4.2, 6);
  private herbStemGeo = new THREE.CylinderGeometry(0.08, 0.12, 0.85, 6);
  private herbBudGeo = new THREE.OctahedronGeometry(0.42);
  private herbRingGeo = new THREE.RingGeometry(0.55, 0.72, 16);

  constructor(scene: THREE.Scene) {
    this.herbRingGeo.rotateX(-Math.PI / 2);
    this.terrainMat = createToonMaterial(0xffffff, {
      vertexColors: true,
      map: getTerrainTexture(),
    });

    scene.add(this.group);
    scene.add(this.followGroup);

    this.buildSkyAndHorizon();
    this.buildSectSanctuary();
    this.buildSecretRealmArena();
    this.buildCloudsAndAtmosphere();

    // Preload initial chunks around (0, 0) synchronously so start screen is lush immediately
    this.ensureChunksAround(new THREE.Vector3(0, 7, 0), 64);
  }

  private buildSkyAndHorizon(): void {
    const skyGeo = new THREE.SphereGeometry(340, 24, 16);
    const pos = skyGeo.attributes.position;
    const colors = new Float32Array(pos.count * 3);
    const zenith = new THREE.Color(0x4b7fa3);
    const mid = new THREE.Color(0x93c4c9);
    const horizon = new THREE.Color(0xe3dec8);
    const c = new THREE.Color();

    for (let i = 0; i < pos.count; i++) {
      const y = pos.getY(i);
      const t = THREE.MathUtils.clamp((y + 40) / 310, 0, 1);
      if (t < 0.35) c.lerpColors(horizon, mid, t / 0.35);
      else c.lerpColors(mid, zenith, (t - 0.35) / 0.65);
      colors[i * 3] = c.r;
      colors[i * 3 + 1] = c.g;
      colors[i * 3 + 2] = c.b;
    }
    skyGeo.setAttribute('color', new THREE.BufferAttribute(colors, 3));
    const skyDome = new THREE.Mesh(
      skyGeo,
      new THREE.MeshBasicMaterial({ vertexColors: true, side: THREE.BackSide, fog: false })
    );
    this.followGroup.add(skyDome);

    const sunDisc = new THREE.Mesh(
      new THREE.CircleGeometry(18, 24),
      new THREE.MeshBasicMaterial({ color: 0xfff3cf, fog: false })
    );
    sunDisc.position.set(145, 138, -170);
    sunDisc.lookAt(0, 20, 0);
    this.followGroup.add(sunDisc);

    const sunHalo = new THREE.Mesh(
      new THREE.RingGeometry(18, 36, 24),
      new THREE.MeshBasicMaterial({
        color: 0xffe6a6,
        transparent: true,
        opacity: 0.24,
        side: THREE.DoubleSide,
        fog: false,
      })
    );
    sunHalo.position.copy(sunDisc.position);
    sunHalo.lookAt(0, 20, 0);
    this.followGroup.add(sunHalo);

    // Distant Guilin karst silhouette ring that follows the horizon infinitely
    const peakCount = 26;
    const peakGeo = new THREE.ConeGeometry(24, 92, 6);
    const peakMat = createToonMaterial(0x5d828c, { transparent: true, opacity: 0.78 });
    const peakInst = new THREE.InstancedMesh(peakGeo, peakMat, peakCount);
    const dummy = new THREE.Object3D();
    for (let i = 0; i < peakCount; i++) {
      const ang = (i / peakCount) * Math.PI * 2 + (i % 2) * 0.11;
      const dist = 230 + (i % 3) * 26;
      const hScale = 0.72 + ((i * 19) % 10) * 0.12;
      const rScale = 0.65 + ((i * 13) % 7) * 0.14;
      dummy.position.set(Math.cos(ang) * dist, 18 * hScale, Math.sin(ang) * dist);
      dummy.rotation.set(0, i * 0.8, 0);
      dummy.scale.set(rScale, hScale, rScale);
      dummy.updateMatrix();
      peakInst.setMatrixAt(i, dummy.matrix);
    }
    peakInst.instanceMatrix.needsUpdate = true;
    this.followGroup.add(peakInst);
  }

  private buildCloudsAndAtmosphere(): void {
    // High-altitude drifting clouds following the player infinitely
    const cloudMat = createToonMaterial(0xf7f5ef, { transparent: true, opacity: 0.82 });
    const puffGeo = new THREE.DodecahedronGeometry(4.2, 0);
    const inst = new THREE.InstancedMesh(puffGeo, cloudMat, 16 * 3);
    const dummy = new THREE.Object3D();
    let idx = 0;
    for (let i = 0; i < 16; i++) {
      const cx = ((i * 67) % 340) - 170;
      const cy = 68 + (i % 5) * 9;
      const cz = ((i * 97) % 340) - 170;
      for (let p = 0; p < 3; p++) {
        const s = 0.85 + ((i + p) % 3) * 0.35;
        dummy.position.set(cx + (p - 1) * 4.2, cy + (p % 2) * 1.2, cz + (((p * 2) % 3) - 1) * 1.8);
        dummy.rotation.set(0, i * 0.5 + p, 0);
        dummy.scale.set(1.5 * s, 0.52 * s, s);
        dummy.updateMatrix();
        inst.setMatrixAt(idx++, dummy.matrix);
      }
    }
    inst.instanceMatrix.needsUpdate = true;
    this.followGroup.add(inst);

    // Floating Qi motes following player
    const count = 200;
    const positions = new Float32Array(count * 3);
    for (let i = 0; i < count; i++) {
      positions[i * 3] = (Math.random() - 0.5) * 180;
      positions[i * 3 + 1] = -8 + Math.random() * 52;
      positions[i * 3 + 2] = (Math.random() - 0.5) * 180;
    }
    const geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.BufferAttribute(positions, 3));
    this.qiMotes = new THREE.Points(
      geo,
      new THREE.PointsMaterial({ color: 0xa6f5df, size: 0.45, transparent: true, opacity: 0.68 })
    );
    this.followGroup.add(this.qiMotes);

    // Soft peach blossom petals around player
    const petalCount = 120;
    const petalPos = new Float32Array(petalCount * 3);
    for (let i = 0; i < petalCount; i++) {
      petalPos[i * 3] = (Math.random() - 0.5) * 120;
      petalPos[i * 3 + 1] = -4 + Math.random() * 32;
      petalPos[i * 3 + 2] = (Math.random() - 0.5) * 120;
    }
    const petalGeo = new THREE.BufferGeometry();
    petalGeo.setAttribute('position', new THREE.BufferAttribute(petalPos, 3));
    this.petalPoints = new THREE.Points(
      petalGeo,
      new THREE.PointsMaterial({ color: 0xffc0d0, size: 0.38, transparent: true, opacity: 0.72 })
    );
    this.followGroup.add(this.petalPoints);

    // Rising sky lanterns anchored around Jade Mist Peak
    const lanternGeo = new THREE.CylinderGeometry(0.32, 0.24, 0.55, 6);
    const lanternMat = new THREE.MeshBasicMaterial({ color: 0xffc46b, transparent: true, opacity: 0.88 });
    for (let i = 0; i < 12; i++) {
      const ang = (i / 12) * Math.PI * 2;
      const rad = 18 + (i % 3) * 10;
      const lx = Math.cos(ang) * rad;
      const lz = Math.sin(ang) * rad;
      const mesh = new THREE.Mesh(lanternGeo, lanternMat);
      mesh.position.set(lx, 12 + ((i * 4.7) % 34), lz);
      this.group.add(mesh);
      this.skyLanterns.push({ mesh, baseX: lx, baseZ: lz, speed: 0.7 + (i % 3) * 0.25, phase: i * 1.1 });
    }
  }

  private buildSectSanctuary(): void {
    const baseY = getTerrainHeight(0, 0, false);

    const plaza = new THREE.Mesh(
      new THREE.CylinderGeometry(21.5, 23, 0.8, 32),
      createToonMaterial(0xe0e2d6, { map: getPlazaTileTexture() })
    );
    plaza.position.set(0, baseY - 0.15, 0);
    plaza.receiveShadow = true;
    this.group.add(plaza);

    const sectLight = new THREE.PointLight(0xffd28a, 1.4, 34);
    sectLight.position.set(0, baseY + 7.5, -2);
    this.group.add(sectLight);

    const pagoda = new THREE.Group();
    pagoda.position.set(0, baseY + 0.25, -11);

    const stoneMat = createToonMaterial(0xc8ccc0);
    const pillarMat = createToonMaterial(0x94322b);
    const wallMat = createToonMaterial(0xede7d8);
    const roofMat = createToonMaterial(0x255f63, { map: getRoofTileTexture() });
    const goldMat = createToonMaterial(0xe0ad4c, { emissive: 0x5c3e0c, emissiveIntensity: 0.28 });
    const lanternMat = createToonMaterial(0xff9c4a, { emissive: 0xe66220, emissiveIntensity: 0.85 });

    const dais = new THREE.Mesh(new THREE.BoxGeometry(14, 1.5, 11), stoneMat);
    dais.position.y = 0.75;
    dais.castShadow = true;
    dais.receiveShadow = true;
    pagoda.add(dais);

    for (let s = 0; s < 3; s++) {
      const step = new THREE.Mesh(new THREE.BoxGeometry(5.2, 0.45, 1.1), stoneMat);
      step.position.set(0, 0.22 + s * 0.44, 6.6 - s * 0.55);
      pagoda.add(step);
    }

    const tiers = [
      { y: 1.5, w: 9.6, h: 4.1, roofR: 8.8 },
      { y: 5.6, w: 7.0, h: 3.4, roofR: 6.9 },
      { y: 9.0, w: 4.8, h: 2.7, roofR: 5.1 },
    ];
    for (const t of tiers) {
      const body = new THREE.Mesh(new THREE.BoxGeometry(t.w, t.h, t.w * 0.84), wallMat);
      body.position.y = t.y + t.h / 2;
      body.castShadow = true;
      body.receiveShadow = true;
      pagoda.add(body);

      const rail = new THREE.Mesh(new THREE.BoxGeometry(t.w + 1.0, 0.45, t.w * 0.84 + 1.0), pillarMat);
      rail.position.y = t.y + 0.35;
      pagoda.add(rail);

      for (const sx of [-1, 1]) {
        for (const sz of [-1, 1]) {
          const p = new THREE.Mesh(new THREE.CylinderGeometry(0.24, 0.27, t.h, 8), pillarMat);
          p.position.set(sx * (t.w / 2 + 0.18), t.y + t.h / 2, sz * (t.w * 0.42 + 0.18));
          pagoda.add(p);
        }
      }

      const underEave = new THREE.Mesh(new THREE.BoxGeometry(t.roofR * 1.38, 0.28, t.roofR * 1.18), goldMat);
      underEave.position.y = t.y + t.h + 0.05;
      pagoda.add(underEave);

      const roof = new THREE.Mesh(new THREE.ConeGeometry(t.roofR, 2.2, 4), roofMat);
      roof.rotation.y = Math.PI / 4;
      roof.position.y = t.y + t.h + 1.05;
      roof.castShadow = true;
      pagoda.add(roof);
    }

    for (const sx of [-4.2, 4.2]) {
      const lantern = new THREE.Mesh(new THREE.SphereGeometry(0.36, 8, 8), lanternMat);
      lantern.position.set(sx, 5.1, 4.6);
      pagoda.add(lantern);
    }

    const spire = new THREE.Mesh(new THREE.ConeGeometry(0.4, 3.0, 8), goldMat);
    spire.position.y = 14.9;
    pagoda.add(spire);
    this.group.add(pagoda);

    // Ceremonial Paifang Gate
    const gate = new THREE.Group();
    gate.position.set(0, baseY + 0.2, 20.5);
    for (const gx of [-4.5, -2.2, 2.2, 4.5]) {
      const col = new THREE.Mesh(new THREE.CylinderGeometry(0.26, 0.34, 6.2, 8), pillarMat);
      col.position.set(gx, 3.1, 0);
      col.castShadow = true;
      gate.add(col);
    }
    const lintel = new THREE.Mesh(new THREE.BoxGeometry(10.6, 0.75, 0.9), pillarMat);
    lintel.position.y = 5.9;
    gate.add(lintel);

    const gateRoof = new THREE.Mesh(new THREE.ConeGeometry(6.8, 1.5, 4), roofMat);
    gateRoof.rotation.y = Math.PI / 4;
    gateRoof.scale.set(1.3, 1, 0.38);
    gateRoof.position.y = 6.9;
    gate.add(gateRoof);

    const plaque = new THREE.Mesh(new THREE.BoxGeometry(3.2, 1.05, 0.22), goldMat);
    plaque.position.set(0, 5.2, 0.48);
    gate.add(plaque);
    this.group.add(gate);

    // Stone lanterns
    for (const [lx, lz] of [[-5.8, 16.5], [5.8, 16.5], [-11, 0], [11, 0]]) {
      const post = new THREE.Mesh(new THREE.CylinderGeometry(0.22, 0.32, 2.2, 6), stoneMat);
      post.position.set(lx, baseY + 1.2, lz);
      this.group.add(post);
      const core = new THREE.Mesh(new THREE.OctahedronGeometry(0.32), lanternMat);
      core.position.set(lx, baseY + 2.55, lz);
      this.group.add(core);
      const cap = new THREE.Mesh(new THREE.ConeGeometry(0.65, 0.5, 6), stoneMat);
      cap.position.set(lx, baseY + 3.0, lz);
      this.group.add(cap);
    }

    // Spirit Gathering Array
    SECT_ARRAY_CENTER.set(0, baseY + 0.28, 11.5);
    const arrayBase = new THREE.Mesh(new THREE.CylinderGeometry(5.6, 6.0, 0.25, 20), createToonMaterial(0xbac4bc));
    arrayBase.position.set(SECT_ARRAY_CENTER.x, baseY + 0.15, SECT_ARRAY_CENTER.z);
    this.group.add(arrayBase);

    const ringGeo = new THREE.RingGeometry(4.1, 4.9, 32);
    ringGeo.rotateX(-Math.PI / 2);
    this.arrayRing = new THREE.Mesh(
      ringGeo,
      new THREE.MeshBasicMaterial({ color: 0x5fe6c4, side: THREE.DoubleSide, transparent: true, opacity: 0.72 })
    );
    this.arrayRing.position.set(SECT_ARRAY_CENTER.x, baseY + 0.34, SECT_ARRAY_CENTER.z);
    this.group.add(this.arrayRing);

    const pGeo = new THREE.CylinderGeometry(0.32, 0.42, 3.2, 6);
    const oGeo = new THREE.OctahedronGeometry(0.45);
    const pMat = createToonMaterial(0x9fb5ae);
    const oMat = createToonMaterial(0x63ebd0, { emissive: 0x2ba88e, emissiveIntensity: 0.7 });
    for (let i = 0; i < 4; i++) {
      const ang = (i / 4) * Math.PI * 2 + Math.PI / 4;
      const px = SECT_ARRAY_CENTER.x + Math.cos(ang) * 5.8;
      const pz = SECT_ARRAY_CENTER.z + Math.sin(ang) * 5.8;
      const pillar = new THREE.Mesh(pGeo, pMat);
      pillar.position.set(px, baseY + 1.6, pz);
      pillar.castShadow = true;
      this.group.add(pillar);
      const orb = new THREE.Mesh(oGeo, oMat);
      orb.position.set(px, baseY + 3.6, pz);
      this.group.add(orb);
    }

    // Bronze Alchemy Cauldron
    const cauldronPos = new THREE.Vector3(-7.8, baseY + 0.25, -1.5);
    const cauldron = new THREE.Group();
    cauldron.position.copy(cauldronPos);
    const bowl = new THREE.Mesh(new THREE.CylinderGeometry(1.15, 0.85, 1.35, 10), createToonMaterial(0x7c5c34));
    bowl.position.y = 1.05;
    bowl.castShadow = true;
    cauldron.add(bowl);
    const rim = new THREE.Mesh(new THREE.TorusGeometry(1.12, 0.14, 8, 16), goldMat);
    rim.rotation.x = Math.PI / 2;
    rim.position.y = 1.72;
    cauldron.add(rim);
    this.cauldronFlame = new THREE.Mesh(
      new THREE.OctahedronGeometry(0.55),
      createToonMaterial(0x5ff5cf, { emissive: 0x28b594, emissiveIntensity: 0.9 })
    );
    this.cauldronFlame.position.y = 2.15;
    cauldron.add(this.cauldronFlame);
    this.group.add(cauldron);

    this.interactables.push({
      id: 'alchemy_cauldron',
      label: 'Alchemy Cauldron & Sword Forge',
      position: cauldronPos,
      radius: 4.0,
      kind: 'cauldron',
    });

    // Sect Elder Qingfeng
    const elderGroup = this.createElderMesh();
    const elderPos = new THREE.Vector3(6.8, baseY + 0.26, 2.2);
    elderGroup.position.copy(elderPos);
    elderGroup.rotation.y = -0.6;
    this.group.add(elderGroup);
    this.interactables.push({
      id: 'sect_elder',
      label: 'Speak with Elder Qingfeng',
      position: elderPos,
      radius: 4.0,
      kind: 'elder',
    });

    // Ancient Dao Stele
    const stelePos = new THREE.Vector3(-9.5, baseY + 0.25, 5.5);
    const stele = new THREE.Mesh(
      new THREE.BoxGeometry(1.4, 3.8, 0.55),
      createToonMaterial(0x3a4a4e, { emissive: 0x163834, emissiveIntensity: 0.35 })
    );
    stele.position.set(stelePos.x, stelePos.y + 1.9, stelePos.z);
    stele.castShadow = true;
    this.group.add(stele);
    this.interactables.push({
      id: 'dao_stele',
      label: 'Read Azure Cloud Dao Stele',
      position: stelePos,
      radius: 3.6,
      kind: 'stele',
    });

    // Classic Secret Realm Portal near NE of Sect
    const py = getTerrainHeight(SECT_PORTAL_POS.x, SECT_PORTAL_POS.z, false);
    SECT_PORTAL_POS.y = py;
    const portal = this.createPortalMesh(0x52d6f0);
    portal.position.set(SECT_PORTAL_POS.x, py, SECT_PORTAL_POS.z);
    this.group.add(portal);
    this.interactables.push({
      id: 'secret_realm_enter',
      label: 'Enter Celestial Sword Realm',
      position: new THREE.Vector3(SECT_PORTAL_POS.x, py + 1.5, SECT_PORTAL_POS.z),
      radius: 5.0,
      kind: 'portal_enter',
    });

    // Blossoming Peach Trees framing the Sanctuary
    for (const [px, pz] of [[-16, 18], [16, 18], [-19, -14], [19, -15]]) {
      this.addPeachTree(px, pz);
    }
  }

  private createElderMesh(): THREE.Group {
    const g = new THREE.Group();
    const robe = new THREE.Mesh(new THREE.ConeGeometry(0.68, 1.85, 8), createToonMaterial(0x2d5e66));
    robe.position.y = 0.92;
    robe.castShadow = true;
    g.add(robe);
    const trim = new THREE.Mesh(new THREE.CylinderGeometry(0.36, 0.44, 0.65, 8), createToonMaterial(0xdca84a));
    trim.position.y = 1.45;
    g.add(trim);
    const head = new THREE.Mesh(new THREE.SphereGeometry(0.32, 10, 10), createToonMaterial(0xf0d5b8));
    head.position.y = 2.02;
    g.add(head);
    const beard = new THREE.Mesh(new THREE.ConeGeometry(0.14, 0.55, 6), createToonMaterial(0xf0f2f0));
    beard.rotation.x = Math.PI;
    beard.position.set(0, 1.72, 0.25);
    g.add(beard);
    const crown = new THREE.Mesh(new THREE.CylinderGeometry(0.14, 0.16, 0.26, 8), createToonMaterial(0xe6e8e6));
    crown.position.y = 2.38;
    g.add(crown);
    const halo = new THREE.Mesh(
      new THREE.TorusGeometry(0.35, 0.04, 8, 20),
      new THREE.MeshBasicMaterial({ color: 0xf2c96b })
    );
    halo.rotation.x = Math.PI / 2;
    halo.position.y = 2.95;
    g.add(halo);
    return g;
  }

  private addPeachTree(x: number, z: number): void {
    const y = getTerrainHeight(x, z, false);
    const tree = new THREE.Group();
    tree.position.set(x, y, z);
    const trunk = new THREE.Mesh(new THREE.CylinderGeometry(0.24, 0.42, 4.0, 7), createToonMaterial(0x593d33));
    trunk.position.y = 2.0;
    trunk.rotation.z = 0.08;
    trunk.castShadow = true;
    tree.add(trunk);
    const blossomMat = createToonMaterial(0xf2a7ba, { emissive: 0x5c2435, emissiveIntensity: 0.14 });
    for (const [px, py, pz, r] of [[0, 4.6, 0, 2.2], [-1.3, 4.1, 0.7, 1.5], [1.3, 4.3, -0.5, 1.6]]) {
      const puff = new THREE.Mesh(new THREE.DodecahedronGeometry(r, 0), blossomMat);
      puff.position.set(px, py, pz);
      tree.add(puff);
    }
    this.group.add(tree);
  }

  private createPortalMesh(color: number, ringTarget?: THREE.Mesh[]): THREE.Group {
    const g = new THREE.Group();
    const base = new THREE.Mesh(new THREE.CylinderGeometry(4.2, 4.8, 0.7, 12), createToonMaterial(0x556873));
    base.position.y = 0.35;
    g.add(base);
    const outerRing = new THREE.Mesh(new THREE.TorusGeometry(3.2, 0.28, 10, 28), createToonMaterial(0x8fa8b5));
    outerRing.position.y = 4.0;
    g.add(outerRing);
    const innerRing = new THREE.Mesh(new THREE.TorusGeometry(2.55, 0.12, 8, 28), new THREE.MeshBasicMaterial({ color }));
    innerRing.position.y = 4.0;
    g.add(innerRing);
    (ringTarget ?? this.portalRings).push(innerRing);
    const vortex = new THREE.Mesh(
      new THREE.CircleGeometry(2.45, 24),
      new THREE.MeshBasicMaterial({ color, transparent: true, opacity: 0.42, side: THREE.DoubleSide })
    );
    vortex.position.y = 4.0;
    g.add(vortex);
    return g;
  }

  private buildSecretRealmArena(): void {
    const arena = new THREE.Group();
    arena.position.copy(SECRET_REALM_CENTER);

    const floor = new THREE.Mesh(
      new THREE.CylinderGeometry(SECRET_REALM_RADIUS, SECRET_REALM_RADIUS * 0.85, 3.2, 28),
      createToonMaterial(0x475e70, { map: getPlazaTileTexture() })
    );
    floor.position.y = -1.6;
    floor.receiveShadow = true;
    arena.add(floor);

    const innerCircle = new THREE.Mesh(
      new THREE.RingGeometry(10, 11.2, 32),
      new THREE.MeshBasicMaterial({ color: 0x76e0ff, side: THREE.DoubleSide })
    );
    innerCircle.rotation.x = -Math.PI / 2;
    innerCircle.position.y = 0.08;
    arena.add(innerCircle);

    const pillarMat = createToonMaterial(0x7d97ab);
    const glowMat = createToonMaterial(0x88e6ff, { emissive: 0x3ba8cc, emissiveIntensity: 0.7 });
    const pGeo = new THREE.CylinderGeometry(0.8, 1.0, 12, 8);
    const cGeo = new THREE.OctahedronGeometry(1.1);

    for (let i = 0; i < 8; i++) {
      const ang = (i / 8) * Math.PI * 2;
      const px = Math.cos(ang) * (SECRET_REALM_RADIUS - 2.5);
      const pz = Math.sin(ang) * (SECRET_REALM_RADIUS - 2.5);
      const p = new THREE.Mesh(pGeo, pillarMat);
      p.position.set(px, 6, pz);
      arena.add(p);
      const crystal = new THREE.Mesh(cGeo, glowMat);
      crystal.position.set(px, 13.5, pz);
      arena.add(crystal);
    }

    const exitPos = new THREE.Vector3(0, 0, SECRET_REALM_RADIUS - 5);
    const exitPortal = this.createPortalMesh(0xf0c75e);
    exitPortal.position.copy(exitPos);
    arena.add(exitPortal);

    this.interactables.push({
      id: 'secret_realm_exit',
      label: 'Return to Mortal World',
      position: new THREE.Vector3(
        SECRET_REALM_CENTER.x + exitPos.x,
        SECRET_REALM_CENTER.y + 1.5,
        SECRET_REALM_CENTER.z + exitPos.z
      ),
      radius: 5.0,
      kind: 'portal_exit',
    });

    this.group.add(arena);
  }

  // Infinite Streaming Chunk Manager (budgeted per-frame generation + clean disposal)
  private ensureChunksAround(playerPos: THREE.Vector3, maxNewPerFrame = 3): void {
    const curCx = Math.floor(playerPos.x / CHUNK_SIZE);
    const curCz = Math.floor(playerPos.z / CHUNK_SIZE);

    // Unload distant chunks when player crosses a chunk boundary
    if (curCx !== this.lastPlayerChunkX || curCz !== this.lastPlayerChunkZ) {
      this.lastPlayerChunkX = curCx;
      this.lastPlayerChunkZ = curCz;

      for (const [key, chunk] of this.chunks.entries()) {
        if (
          Math.abs(chunk.cx - curCx) > VIEW_RADIUS + 1 ||
          Math.abs(chunk.cz - curCz) > VIEW_RADIUS + 1
        ) {
          this.disposeChunk(chunk);
          this.chunks.delete(key);
        }
      }
    }

    // Queue missing chunks sorted closest-first
    const missing: { cx: number; cz: number; d2: number }[] = [];
    for (let dx = -VIEW_RADIUS; dx <= VIEW_RADIUS; dx++) {
      for (let dz = -VIEW_RADIUS; dz <= VIEW_RADIUS; dz++) {
        const cx = curCx + dx;
        const cz = curCz + dz;
        const key = `${cx},${cz}`;
        if (!this.chunks.has(key)) {
          missing.push({ cx, cz, d2: dx * dx + dz * dz });
        }
      }
    }

    if (missing.length === 0) return;
    missing.sort((a, b) => a.d2 - b.d2);

    const count = Math.min(maxNewPerFrame, missing.length);
    for (let i = 0; i < count; i++) {
      const { cx, cz } = missing[i];
      const chunk = this.buildChunk(cx, cz);
      this.chunks.set(chunk.key, chunk);
      this.group.add(chunk.group);
    }
  }

  private buildChunk(cx: number, cz: number): WorldChunk {
    const key = `${cx},${cz}`;
    const group = new THREE.Group();
    const floatingIslands: { mesh: THREE.Group; baseY: number; phase: number }[] = [];
    const portalRings: THREE.Mesh[] = [];

    const originX = cx * CHUNK_SIZE;
    const originZ = cz * CHUNK_SIZE;
    const segs = 16;

    // 1. Procedural vertex-colored terrain patch for this chunk
    const geo = new THREE.PlaneGeometry(CHUNK_SIZE, CHUNK_SIZE, segs, segs);
    geo.rotateX(-Math.PI / 2);
    const pos = geo.attributes.position;
    const colors = new Float32Array(pos.count * 3);
    const color = new THREE.Color();

    for (let i = 0; i < pos.count; i++) {
      const wx = pos.getX(i) + originX + CHUNK_SIZE * 0.5;
      const wz = pos.getZ(i) + originZ + CHUNK_SIZE * 0.5;
      const wy = getTerrainHeight(wx, wz, false);
      pos.setY(i, wy);

      const biome = getBiomeAt(wx, wz, false);
      if (biome === 'sect') {
        color.setHex(wy > 5.8 ? 0x6ba186 : 0x52826a);
      } else if (biome === 'rift') {
        color.setHex(wy < 1.0 ? 0x452524 : wy > 9.0 ? 0x663832 : 0x3b2424);
      } else if (biome === 'ruins') {
        color.setHex(wy > 6.0 ? 0x6c808d : 0x536673);
      } else if (biome === 'karst') {
        color.setHex(wy > 16.0 ? 0x768c8e : 0x4a8a73);
      } else if (biome === 'frost') {
        color.setHex(wy > 12.0 ? 0xd9e8f2 : 0x9bbbd1);
      } else {
        color.setHex(wy > 11.0 ? 0x667d75 : 0x4a8e67);
      }

      const shade = 0.93 + 0.1 * Math.sin(wx * 0.14 + wz * 0.11);
      colors[i * 3] = Math.min(1, color.r * shade);
      colors[i * 3 + 1] = Math.min(1, color.g * shade);
      colors[i * 3 + 2] = Math.min(1, color.b * shade);
    }
    geo.setAttribute('color', new THREE.BufferAttribute(colors, 3));
    geo.computeVertexNormals();

    const terrainMesh = new THREE.Mesh(geo, this.terrainMat);
    terrainMesh.position.set(originX + CHUNK_SIZE * 0.5, 0, originZ + CHUNK_SIZE * 0.5);
    terrainMesh.receiveShadow = true;
    group.add(terrainMesh);

    // 2. Deterministic Biome Flora, Landmarks, Sky Islands & Herbs
    const rng = seededRng(cx, cz, 77);
    const centerWx = originX + CHUNK_SIZE * 0.5;
    const centerWz = originZ + CHUNK_SIZE * 0.5;
    const chunkBiome = getBiomeAt(centerWx, centerWz, false);
    const dummy = new THREE.Object3D();

    if (chunkBiome === 'bamboo' || chunkBiome === 'sect') {
      // GPU-instanced bamboo + grass tufts
      const bambooList: { x: number; y: number; z: number; h: number; tilt: number }[] = [];
      for (let i = 0; i < 16; i++) {
        const wx = originX + rng() * CHUNK_SIZE;
        const wz = originZ + rng() * CHUNK_SIZE;
        if (Math.hypot(wx, wz) < 30) continue;
        bambooList.push({
          x: wx,
          y: getTerrainHeight(wx, wz, false),
          z: wz,
          h: 6.5 + rng() * 8.0,
          tilt: (rng() - 0.5) * 0.14,
        });
      }
      if (bambooList.length > 0) {
        const stalks = new THREE.InstancedMesh(this.geoBambooStalk, createToonMaterial(0x4b9e5f), bambooList.length);
        const canopies = new THREE.InstancedMesh(this.geoBambooCanopy, createToonMaterial(0x63bd74), bambooList.length);
        bambooList.forEach((b, i) => {
          dummy.position.set(b.x, b.y + b.h * 0.5, b.z);
          dummy.rotation.set(0, 0, b.tilt);
          dummy.scale.set(1, b.h, 1);
          dummy.updateMatrix();
          stalks.setMatrixAt(i, dummy.matrix);

          dummy.position.set(b.x, b.y + b.h, b.z);
          dummy.rotation.set(0, i, 0);
          dummy.scale.set(1.0, 1, 1.0);
          dummy.updateMatrix();
          canopies.setMatrixAt(i, dummy.matrix);
        });
        stalks.instanceMatrix.needsUpdate = true;
        canopies.instanceMatrix.needsUpdate = true;
        group.add(stalks, canopies);
      }

      // Grass tufts
      const grassInst = new THREE.InstancedMesh(this.geoGrass, createToonMaterial(0x55a874), 26);
      let gCount = 0;
      for (let i = 0; i < 26; i++) {
        const wx = originX + rng() * CHUNK_SIZE;
        const wz = originZ + rng() * CHUNK_SIZE;
        if (Math.hypot(wx, wz) < 25) continue;
        const wy = getTerrainHeight(wx, wz, false);
        const s = 0.75 + rng() * 0.7;
        dummy.position.set(wx, wy + 0.35 * s, wz);
        dummy.rotation.set(0, rng() * Math.PI, 0);
        dummy.scale.setScalar(s);
        dummy.updateMatrix();
        grassInst.setMatrixAt(gCount++, dummy.matrix);
      }
      grassInst.count = gCount;
      grassInst.instanceMatrix.needsUpdate = true;
      group.add(grassInst);
    } else if (chunkBiome === 'rift') {
      // Obsidian spires + glowing magma pools
      const spires = new THREE.InstancedMesh(this.geoSpire, createToonMaterial(0x362426), 5);
      for (let i = 0; i < 5; i++) {
        const wx = originX + rng() * CHUNK_SIZE;
        const wz = originZ + rng() * CHUNK_SIZE;
        const wy = getTerrainHeight(wx, wz, false);
        const h = 9 + rng() * 11;
        dummy.position.set(wx, wy + h * 0.45, wz);
        dummy.rotation.set(0, rng() * Math.PI, (rng() - 0.5) * 0.18);
        dummy.scale.set(1, h, 1);
        dummy.updateMatrix();
        spires.setMatrixAt(i, dummy.matrix);
      }
      spires.instanceMatrix.needsUpdate = true;
      group.add(spires);

      if (rng() < 0.75) {
        const px = originX + 16 + rng() * (CHUNK_SIZE - 32);
        const pz = originZ + 16 + rng() * (CHUNK_SIZE - 32);
        const py = getTerrainHeight(px, pz, false);
        const pool = new THREE.Mesh(
          new THREE.CylinderGeometry(5.5, 6.2, 0.35, 12),
          createToonMaterial(0xe85a35, { emissive: 0xd93818, emissiveIntensity: 0.78 })
        );
        pool.position.set(px, py + 0.12, pz);
        group.add(pool);
      }
    } else if (chunkBiome === 'karst') {
      // Towering Zhangjiajie Xianxia stone pillars + cliff pines
      const pillars = new THREE.InstancedMesh(this.geoKarstPillar, createToonMaterial(0x637a7c), 4);
      const caps = new THREE.InstancedMesh(this.geoKarstCap, createToonMaterial(0x3f8262), 4);
      for (let i = 0; i < 4; i++) {
        const wx = originX + 12 + rng() * (CHUNK_SIZE - 24);
        const wz = originZ + 12 + rng() * (CHUNK_SIZE - 24);
        const wy = getTerrainHeight(wx, wz, false);
        const h = 16 + rng() * 20;
        dummy.position.set(wx, wy + h * 0.45, wz);
        dummy.rotation.set(0, rng() * Math.PI, 0);
        dummy.scale.set(1, h, 1);
        dummy.updateMatrix();
        pillars.setMatrixAt(i, dummy.matrix);

        dummy.position.set(wx, wy + h * 0.95 + 2.0, wz);
        dummy.scale.set(1, 1, 1);
        dummy.updateMatrix();
        caps.setMatrixAt(i, dummy.matrix);
      }
      pillars.instanceMatrix.needsUpdate = true;
      caps.instanceMatrix.needsUpdate = true;
      group.add(pillars, caps);
    } else if (chunkBiome === 'frost') {
      // Crystalline ice spires + snow pines
      const crystals = new THREE.InstancedMesh(
        this.geoIceCrystal,
        createToonMaterial(0xa8e0ff, { emissive: 0x3b86b5, emissiveIntensity: 0.38 }),
        5
      );
      for (let i = 0; i < 5; i++) {
        const wx = originX + rng() * CHUNK_SIZE;
        const wz = originZ + rng() * CHUNK_SIZE;
        const wy = getTerrainHeight(wx, wz, false);
        const s = 0.8 + rng() * 1.4;
        dummy.position.set(wx, wy + s * 1.8, wz);
        dummy.rotation.set((rng() - 0.5) * 0.2, rng() * Math.PI, (rng() - 0.5) * 0.2);
        dummy.scale.set(s * 0.75, s * 2.1, s * 0.75);
        dummy.updateMatrix();
        crystals.setMatrixAt(i, dummy.matrix);
      }
      crystals.instanceMatrix.needsUpdate = true;
      group.add(crystals);

      const trunks = new THREE.InstancedMesh(this.geoPineTrunk, createToonMaterial(0x524542), 6);
      const tops = new THREE.InstancedMesh(this.geoPineTop, createToonMaterial(0xdbeaf2), 6);
      for (let i = 0; i < 6; i++) {
        const wx = originX + rng() * CHUNK_SIZE;
        const wz = originZ + rng() * CHUNK_SIZE;
        const wy = getTerrainHeight(wx, wz, false);
        dummy.position.set(wx, wy + 2.2, wz);
        dummy.rotation.set(0, 0, 0);
        dummy.scale.setScalar(1);
        dummy.updateMatrix();
        trunks.setMatrixAt(i, dummy.matrix);
        dummy.position.set(wx, wy + 5.2, wz);
        dummy.updateMatrix();
        tops.setMatrixAt(i, dummy.matrix);
      }
      trunks.instanceMatrix.needsUpdate = true;
      tops.instanceMatrix.needsUpdate = true;
      group.add(trunks, tops);
    } else if (chunkBiome === 'ruins') {
      // Colossal tilted stone rune swords
      const stoneMat = createToonMaterial(0x6d7e8a);
      const runeMat = createToonMaterial(0x68d4f0, { emissive: 0x2c8bb3, emissiveIntensity: 0.65 });
      for (let i = 0; i < 2; i++) {
        const wx = originX + 14 + rng() * (CHUNK_SIZE - 28);
        const wz = originZ + 14 + rng() * (CHUNK_SIZE - 28);
        const wy = getTerrainHeight(wx, wz, false);
        const h = 13 + rng() * 9;
        const sword = new THREE.Group();
        sword.position.set(wx, wy, wz);
        sword.rotation.set((rng() - 0.5) * 0.45, rng() * Math.PI, (rng() - 0.5) * 0.45);
        const blade = new THREE.Mesh(new THREE.BoxGeometry(1.6, h, 0.42), stoneMat);
        blade.position.y = h * 0.42;
        sword.add(blade);
        const guard = new THREE.Mesh(new THREE.BoxGeometry(4.2, 0.72, 0.9), stoneMat);
        guard.position.y = h * 0.82;
        sword.add(guard);
        const rune = new THREE.Mesh(new THREE.BoxGeometry(0.26, h * 0.58, 0.48), runeMat);
        rune.position.y = h * 0.45;
        sword.add(rune);
        group.add(sword);
      }

      // Rare procedural Secret Realm Portal in far ruins chunks
      if (Math.hypot(centerWx, centerWz) > 130 && rng() < 0.14) {
        const px = centerWx;
        const pz = centerWz;
        const py = getTerrainHeight(px, pz, false);
        const portal = this.createPortalMesh(0x52d6f0, portalRings);
        portal.position.set(px, py, pz);
        group.add(portal);
        this.interactables.push({
          id: `portal_${key}`,
          label: 'Enter Celestial Sword Realm',
          position: new THREE.Vector3(px, py + 1.5, pz),
          radius: 5.0,
          kind: 'portal_enter',
          chunkKey: key,
        });
      }
    }

    // Sculpted boulders (2 per chunk)
    const boulders = new THREE.InstancedMesh(this.geoBoulder, createToonMaterial(0x6e7d7b), 2);
    for (let i = 0; i < 2; i++) {
      const wx = originX + rng() * CHUNK_SIZE;
      const wz = originZ + rng() * CHUNK_SIZE;
      if (Math.hypot(wx, wz) < 26) continue;
      const wy = getTerrainHeight(wx, wz, false);
      dummy.position.set(wx, wy + 0.5, wz);
      dummy.rotation.set(rng(), rng() * Math.PI, rng());
      dummy.scale.set(0.8 + rng() * 1.1, 0.6 + rng() * 0.7, 0.8 + rng() * 1.1);
      dummy.updateMatrix();
      boulders.setMatrixAt(i, dummy.matrix);
    }
    boulders.instanceMatrix.needsUpdate = true;
    group.add(boulders);

    // 3. Procedural Floating Sky Island (~18% of chunks outside center)
    if (Math.hypot(centerWx, centerWz) > 55 && rng() < 0.18) {
      const ix = originX + 20 + rng() * (CHUNK_SIZE - 40);
      const iz = originZ + 20 + rng() * (CHUNK_SIZE - 40);
      const iy = 38 + rng() * 24;
      const rad = 8.0 + rng() * 4.0;

      const isl = new THREE.Group();
      isl.position.set(ix, iy, iz);
      const bottom = new THREE.Mesh(new THREE.ConeGeometry(rad, rad * 1.35, 7), createToonMaterial(0x6c7c7d));
      bottom.rotation.x = Math.PI;
      bottom.position.y = -rad * 0.68;
      isl.add(bottom);
      const top = new THREE.Mesh(new THREE.CylinderGeometry(rad, rad * 0.94, 1.4, 7), createToonMaterial(0x5ba37d));
      top.position.y = 0.6;
      isl.add(top);
      const lantern = new THREE.Mesh(
        new THREE.OctahedronGeometry(0.9),
        createToonMaterial(0xf0c966, { emissive: 0xb8801d, emissiveIntensity: 0.7 })
      );
      lantern.position.y = 3.1;
      isl.add(lantern);

      group.add(isl);
      floatingIslands.push({ mesh: isl, baseY: iy, phase: (cx + cz) * 1.3 });

      // Rare relic herb atop the floating sky island!
      this.createHerbNode('starlight_core', new THREE.Vector3(ix + 2.2, iy + 1.35, iz), key, group);
    }

    // 4. Procedural Spirit Herbs (1–2 per chunk, matching biome!)
    const herbCount = Math.hypot(centerWx, centerWz) < 28 ? 0 : 1 + (rng() > 0.45 ? 1 : 0);
    for (let i = 0; i < herbCount; i++) {
      const hx = originX + 10 + rng() * (CHUNK_SIZE - 20);
      const hz = originZ + 10 + rng() * (CHUNK_SIZE - 20);
      if (Math.hypot(hx, hz) < 26) continue;
      const hy = getTerrainHeight(hx, hz, false);
      const hb = getBiomeAt(hx, hz, false);
      let herbId: HerbId = 'jade_dew';
      if (hb === 'rift') herbId = 'crimson_flame';
      else if (hb === 'ruins' || hb === 'frost' || hb === 'karst') herbId = 'azure_lotus';
      else if (rng() < 0.25) herbId = 'azure_lotus';
      this.createHerbNode(herbId, new THREE.Vector3(hx, hy, hz), key, group);
    }

    return { key, cx, cz, group, terrainGeo: geo, floatingIslands, portalRings };
  }

  private disposeChunk(chunk: WorldChunk): void {
    this.group.remove(chunk.group);
    chunk.terrainGeo.dispose();
    // Remove herbs & interactables owned by this chunk
    for (let i = this.herbs.length - 1; i >= 0; i--) {
      if (this.herbs[i].chunkKey === chunk.key) {
        this.herbs.splice(i, 1);
      }
    }
    for (let i = this.interactables.length - 1; i >= 0; i--) {
      if (this.interactables[i].chunkKey === chunk.key) {
        this.interactables.splice(i, 1);
      }
    }
  }

  public createHerbNode(
    herbId: HerbId,
    pos: THREE.Vector3,
    chunkKey?: string,
    parent: THREE.Object3D = this.group
  ): HerbNode {
    const def = HERB_DEFS[herbId];
    const g = new THREE.Group();
    g.position.copy(pos);

    const stem = new THREE.Mesh(this.herbStemGeo, createToonMaterial(0x3a8a5d));
    stem.position.y = 0.42;
    g.add(stem);

    const bud = new THREE.Mesh(
      this.herbBudGeo,
      createToonMaterial(def.color, { emissive: def.glowColor, emissiveIntensity: 0.55 })
    );
    bud.position.y = 1.05;
    g.add(bud);

    const ring = new THREE.Mesh(
      this.herbRingGeo,
      new THREE.MeshBasicMaterial({
        color: def.glowColor,
        side: THREE.DoubleSide,
        transparent: true,
        opacity: 0.55,
      })
    );
    ring.position.y = 0.08;
    g.add(ring);

    parent.add(g);
    const node: HerbNode = {
      id: this.nextHerbId++,
      herbId,
      position: pos.clone(),
      mesh: g,
      budMesh: bud,
      collected: false,
      respawnTimer: 0,
      chunkKey,
    };
    this.herbs.push(node);
    return node;
  }

  public update(dt: number, elapsed: number, playerPos?: THREE.Vector3, inSecretRealm = false): void {
    if (playerPos) {
      // Keep sky dome, sun, horizon karst peaks, clouds & ambient motes centered on player
      this.followGroup.position.set(playerPos.x, 0, playerPos.z);
      if (!inSecretRealm) {
        this.ensureChunksAround(playerPos, 3);
      }
    }

    if (this.arrayRing) this.arrayRing.rotation.z = elapsed * 0.45;
    if (this.cauldronFlame) {
      this.cauldronFlame.rotation.y = elapsed * 2.1;
      this.cauldronFlame.position.y = 2.15 + Math.sin(elapsed * 4) * 0.12;
    }

    for (const ring of this.portalRings) {
      ring.rotation.z = elapsed * 1.1;
    }

    for (const chunk of this.chunks.values()) {
      for (const ring of chunk.portalRings) {
        ring.rotation.z = elapsed * 1.1;
      }
      for (const isl of chunk.floatingIslands) {
        isl.mesh.position.y = isl.baseY + Math.sin(elapsed * 0.55 + isl.phase) * 1.3;
      }
    }

    if (this.qiMotes) this.qiMotes.rotation.y = elapsed * 0.015;
    if (this.petalPoints) {
      this.petalPoints.rotation.y = -elapsed * 0.025;
      this.petalPoints.position.y = Math.sin(elapsed * 0.4) * 1.2;
    }

    for (const l of this.skyLanterns) {
      l.mesh.position.y += dt * l.speed;
      l.mesh.position.x = l.baseX + Math.sin(elapsed * 0.6 + l.phase) * 1.6;
      if (l.mesh.position.y > 52) l.mesh.position.y = 10;
    }

    for (const herb of this.herbs) {
      if (herb.collected) {
        herb.respawnTimer -= dt;
        if (herb.respawnTimer <= 0) {
          herb.collected = false;
          herb.mesh.visible = true;
        }
      } else {
        herb.budMesh.rotation.y = elapsed * 1.6 + herb.id;
        herb.budMesh.position.y = 1.05 + Math.sin(elapsed * 2.4 + herb.id) * 0.14;
      }
    }
  }
}
