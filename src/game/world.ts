import * as THREE from 'three';
import { BiomeId, HERB_DEFS, HerbId } from './types';
import { createToonMaterial } from './toon';

export interface HerbNode {
  id: number;
  herbId: HerbId;
  position: THREE.Vector3;
  mesh: THREE.Group;
  budMesh: THREE.Mesh;
  collected: boolean;
  respawnTimer: number;
}

export interface InteractablePoint {
  id: string;
  label: string;
  position: THREE.Vector3;
  radius: number;
  kind: 'elder' | 'stele' | 'cauldron' | 'portal_enter' | 'portal_exit';
}

export const WORLD_HALF_SIZE = 150;
export const SECRET_REALM_CENTER = new THREE.Vector3(0, 125, -260);
export const SECRET_REALM_RADIUS = 29;
export const SECT_ARRAY_CENTER = new THREE.Vector3(0, 0, 12);
export const SECT_PORTAL_POS = new THREE.Vector3(74, 0, -68);

export function getBiomeAt(x: number, z: number, inSecretRealm = false): BiomeId {
  if (inSecretRealm) return 'secret_realm';
  const distFromCenter = Math.hypot(x, z);
  if (distFromCenter < 36) return 'sect';
  if (x < -16 && z < 15) return 'rift';
  if (x >= 16 && z < -22) return 'ruins';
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
  const sectWeight = Math.max(0, 1 - Math.max(0, dCenter - 22) / 26);

  let h =
    Math.sin(x * 0.032) * Math.cos(z * 0.032) * 5.2 +
    Math.sin(x * 0.075 + 1.1) * Math.sin(z * 0.068 - 0.5) * 2.1 +
    Math.cos((x + z) * 0.022) * 3.0;

  // Emerald Lotus Pond depression
  const dPond = Math.hypot(x - 52, z - 44);
  if (dPond < 26) {
    const pondT = Math.cos((dPond / 26) * Math.PI * 0.5);
    h -= pondT * pondT * 7.5;
  }

  // Crimson Demon Rift rugged volcanic rim (NW)
  if (x < -20 && z < 15) {
    const riftFactor = Math.min(1, (-x - 20) / 45) * Math.min(1, (15 - z) / 45);
    h += Math.abs(Math.sin(x * 0.09) * Math.cos(z * 0.09)) * 7.5 * riftFactor - 1.5 * riftFactor;
  }

  // Ancient Sword Ruins flat plateau around Secret Realm Portal (NE)
  const dRuins = Math.hypot(x - SECT_PORTAL_POS.x, z - SECT_PORTAL_POS.z);
  const ruinsWeight = Math.max(0, 1 - Math.max(0, dRuins - 14) / 18);

  // Outer mountain ring near world border
  const edgeDist = Math.max(Math.abs(x), Math.abs(z));
  if (edgeDist > WORLD_HALF_SIZE - 28) {
    const t = (edgeDist - (WORLD_HALF_SIZE - 28)) / 28;
    h += t * t * 26;
  }

  h = h * (1 - sectWeight) + 6.5 * sectWeight;
  h = h * (1 - ruinsWeight) + 4.5 * ruinsWeight;
  return h;
}

export class XianxiaWorld {
  public group = new THREE.Group();
  public herbs: HerbNode[] = [];
  public interactables: InteractablePoint[] = [];

  private arrayRing!: THREE.Mesh;
  private cauldronFlame!: THREE.Mesh;
  private portalRings: THREE.Mesh[] = [];
  private floatingIslands: { mesh: THREE.Group; baseY: number; phase: number }[] = [];
  private qiMotes!: THREE.Points;
  private clouds: THREE.Group[] = [];
  private nextHerbId = 1;

  // Shared geometries for herb nodes (minimizes memory & draw overhead)
  private herbStemGeo = new THREE.CylinderGeometry(0.08, 0.12, 0.85, 6);
  private herbBudGeo = new THREE.OctahedronGeometry(0.42);
  private herbRingGeo = new THREE.RingGeometry(0.55, 0.72, 16);

  constructor(scene: THREE.Scene) {
    this.herbRingGeo.rotateX(-Math.PI / 2);
    scene.add(this.group);
    this.buildTerrain();
    this.buildWater();
    this.buildSectSanctuary();
    this.buildBambooValleyInstanced();
    this.buildCrimsonRift();
    this.buildAncientRuins();
    this.buildFloatingIslands();
    this.buildSecretRealmArena();
    this.buildClouds();
    this.buildQiMotes();
    this.spawnInitialHerbs();
  }

  private buildTerrain(): void {
    const size = WORLD_HALF_SIZE * 2;
    const segments = 120;
    const geo = new THREE.PlaneGeometry(size, size, segments, segments);
    geo.rotateX(-Math.PI / 2);

    const pos = geo.attributes.position;
    const colors = new Float32Array(pos.count * 3);
    const color = new THREE.Color();

    for (let i = 0; i < pos.count; i++) {
      const x = pos.getX(i);
      const z = pos.getZ(i);
      const y = getTerrainHeight(x, z, false);
      pos.setY(i, y);

      const biome = getBiomeAt(x, z, false);
      if (biome === 'sect') {
        color.setHex(y > 5.8 ? 0x6f9e86 : 0x56856e);
      } else if (biome === 'rift') {
        color.setHex(y < 1.2 ? 0x472826 : y > 6.5 ? 0x5c3631 : 0x3b2626);
      } else if (biome === 'ruins') {
        color.setHex(y > 4.8 ? 0x6a7d8a : 0x556873);
      } else {
        if (y < -1.5) color.setHex(0x8a9c82);
        else if (y > 9.0) color.setHex(0x6d7f7a);
        else color.setHex(0x4c8c69);
      }

      const shade = 0.94 + 0.1 * Math.sin(x * 0.14 + z * 0.11);
      colors[i * 3] = Math.min(1, color.r * shade);
      colors[i * 3 + 1] = Math.min(1, color.g * shade);
      colors[i * 3 + 2] = Math.min(1, color.b * shade);
    }

    geo.setAttribute('color', new THREE.BufferAttribute(colors, 3));
    geo.computeVertexNormals();

    const mat = createToonMaterial(0xffffff, { vertexColors: true });
    const terrain = new THREE.Mesh(geo, mat);
    terrain.receiveShadow = true;
    this.group.add(terrain);
  }

  private buildWater(): void {
    const waterGeo = new THREE.CircleGeometry(24, 32);
    waterGeo.rotateX(-Math.PI / 2);
    const waterMat = createToonMaterial(0x3ba3ad, {
      transparent: true,
      opacity: 0.78,
      emissive: 0x164c54,
      emissiveIntensity: 0.25,
    });
    const water = new THREE.Mesh(waterGeo, waterMat);
    water.position.set(52, -1.3, 44);
    this.group.add(water);

    // Instanced lotus pads & blossoms (2 draw calls total instead of 24)
    const padCount = 18;
    const padInst = new THREE.InstancedMesh(
      new THREE.CylinderGeometry(1.1, 1.1, 0.12, 8),
      createToonMaterial(0x357d52),
      padCount
    );
    const blossomInst = new THREE.InstancedMesh(
      new THREE.ConeGeometry(0.42, 0.48, 6),
      createToonMaterial(0xf09db5, { emissive: 0x5c2235, emissiveIntensity: 0.2 }),
      padCount / 2
    );
    const dummy = new THREE.Object3D();
    let bIdx = 0;
    for (let i = 0; i < padCount; i++) {
      const ang = (i / padCount) * Math.PI * 2 + (i % 3) * 0.4;
      const rad = 4 + ((i * 3.7) % 14);
      const lx = 52 + Math.cos(ang) * rad;
      const lz = 44 + Math.sin(ang) * rad;
      dummy.position.set(lx, -1.22, lz);
      dummy.rotation.set(0, ang, 0);
      dummy.scale.setScalar(1);
      dummy.updateMatrix();
      padInst.setMatrixAt(i, dummy.matrix);
      if (i % 2 === 0 && bIdx < padCount / 2) {
        dummy.position.set(lx, -0.95, lz);
        dummy.updateMatrix();
        blossomInst.setMatrixAt(bIdx++, dummy.matrix);
      }
    }
    padInst.instanceMatrix.needsUpdate = true;
    blossomInst.instanceMatrix.needsUpdate = true;
    this.group.add(padInst, blossomInst);
  }

  private buildSectSanctuary(): void {
    const baseY = getTerrainHeight(0, 0, false);

    const plaza = new THREE.Mesh(
      new THREE.CylinderGeometry(21, 22.5, 0.8, 24),
      createToonMaterial(0xd5d8cc)
    );
    plaza.position.set(0, baseY - 0.15, 0);
    plaza.receiveShadow = true;
    this.group.add(plaza);

    // Azure Cloud Sect 3-tier Pagoda
    const pagoda = new THREE.Group();
    pagoda.position.set(0, baseY + 0.25, -11);

    const stoneMat = createToonMaterial(0xc8ccc0);
    const pillarMat = createToonMaterial(0x8f332c);
    const wallMat = createToonMaterial(0xe8e2d2);
    const roofMat = createToonMaterial(0x285e61);
    const goldMat = createToonMaterial(0xdca84a, { emissive: 0x5c3e0c, emissiveIntensity: 0.25 });

    const dais = new THREE.Mesh(new THREE.BoxGeometry(13, 1.4, 10), stoneMat);
    dais.position.y = 0.7;
    dais.castShadow = true;
    dais.receiveShadow = true;
    pagoda.add(dais);

    const tiers = [
      { y: 1.4, w: 9.2, h: 4.0, roofR: 8.4 },
      { y: 5.4, w: 6.8, h: 3.3, roofR: 6.6 },
      { y: 8.7, w: 4.6, h: 2.6, roofR: 4.8 },
    ];
    for (const t of tiers) {
      const body = new THREE.Mesh(new THREE.BoxGeometry(t.w, t.h, t.w * 0.82), wallMat);
      body.position.y = t.y + t.h / 2;
      body.castShadow = true;
      body.receiveShadow = true;
      pagoda.add(body);

      for (const sx of [-1, 1]) {
        for (const sz of [-1, 1]) {
          const p = new THREE.Mesh(new THREE.CylinderGeometry(0.24, 0.26, t.h, 8), pillarMat);
          p.position.set(sx * (t.w / 2 + 0.15), t.y + t.h / 2, sz * (t.w * 0.41 + 0.15));
          pagoda.add(p);
        }
      }

      const roof = new THREE.Mesh(new THREE.ConeGeometry(t.roofR, 2.0, 4), roofMat);
      roof.rotation.y = Math.PI / 4;
      roof.position.y = t.y + t.h + 0.85;
      roof.castShadow = true;
      pagoda.add(roof);
    }

    const spire = new THREE.Mesh(new THREE.ConeGeometry(0.38, 2.8, 8), goldMat);
    spire.position.y = 14.3;
    pagoda.add(spire);
    this.group.add(pagoda);

    // Spirit Gathering Meditation Array (Bagua glowing ring)
    SECT_ARRAY_CENTER.set(0, baseY + 0.28, 12);
    const arrayBase = new THREE.Mesh(
      new THREE.CylinderGeometry(5.6, 6.0, 0.25, 16),
      createToonMaterial(0xbac4bc)
    );
    arrayBase.position.set(SECT_ARRAY_CENTER.x, baseY + 0.15, SECT_ARRAY_CENTER.z);
    this.group.add(arrayBase);

    const ringGeo = new THREE.RingGeometry(4.1, 4.9, 32);
    ringGeo.rotateX(-Math.PI / 2);
    this.arrayRing = new THREE.Mesh(
      ringGeo,
      new THREE.MeshBasicMaterial({
        color: 0x5fe6c4,
        side: THREE.DoubleSide,
        transparent: true,
        opacity: 0.72,
      })
    );
    this.arrayRing.position.set(SECT_ARRAY_CENTER.x, baseY + 0.34, SECT_ARRAY_CENTER.z);
    this.group.add(this.arrayRing);

    const pillarGeo = new THREE.CylinderGeometry(0.32, 0.42, 3.2, 6);
    const orbGeo = new THREE.OctahedronGeometry(0.45);
    const arrayPillarMat = createToonMaterial(0x9fb5ae);
    const orbMat = createToonMaterial(0x63ebd0, { emissive: 0x2ba88e, emissiveIntensity: 0.7 });

    for (let i = 0; i < 4; i++) {
      const ang = (i / 4) * Math.PI * 2 + Math.PI / 4;
      const px = SECT_ARRAY_CENTER.x + Math.cos(ang) * 5.8;
      const pz = SECT_ARRAY_CENTER.z + Math.sin(ang) * 5.8;
      const pillar = new THREE.Mesh(pillarGeo, arrayPillarMat);
      pillar.position.set(px, baseY + 1.6, pz);
      pillar.castShadow = true;
      this.group.add(pillar);

      const orb = new THREE.Mesh(orbGeo, orbMat);
      orb.position.set(px, baseY + 3.6, pz);
      this.group.add(orb);
    }

    // Bronze Alchemy Pill Cauldron & Sword Forge at (-7.8, baseY, -1.5)
    const cauldronPos = new THREE.Vector3(-7.8, baseY + 0.25, -1.5);
    const cauldron = new THREE.Group();
    cauldron.position.copy(cauldronPos);
    const bronzeMat = createToonMaterial(0x7c5c34);
    const bowl = new THREE.Mesh(new THREE.CylinderGeometry(1.15, 0.85, 1.35, 10), bronzeMat);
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
      label: 'Open Alchemy Cauldron & Sword Forge',
      position: cauldronPos,
      radius: 4.0,
      kind: 'cauldron',
    });

    // Sect Elder Qingfeng NPC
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

    // Stylized pine trees around Jade Mist Peak perimeter
    const pinePositions = [
      [-19, -14], [19, -15], [-21, 8], [22, 6], [-14, 21], [15, 22], [-25, -4], [25, -3],
    ];
    for (const [px, pz] of pinePositions) {
      this.addPineTree(px, pz);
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

  private addPineTree(x: number, z: number): void {
    const y = getTerrainHeight(x, z, false);
    const tree = new THREE.Group();
    tree.position.set(x, y, z);

    const trunk = new THREE.Mesh(new THREE.CylinderGeometry(0.28, 0.48, 4.6, 7), createToonMaterial(0x5c4232));
    trunk.position.y = 2.3;
    trunk.castShadow = true;
    tree.add(trunk);

    const foliageMat = createToonMaterial(0x2d6952);
    const layers = [
      { y: 4.5, r: 2.6, h: 2.1 },
      { y: 6.1, r: 2.1, h: 1.9 },
      { y: 7.4, r: 1.4, h: 1.6 },
    ];
    for (const l of layers) {
      const cone = new THREE.Mesh(new THREE.ConeGeometry(l.r, l.h, 7), foliageMat);
      cone.position.y = l.y;
      cone.castShadow = true;
      tree.add(cone);
    }
    this.group.add(tree);
  }

  // GPU Instanced bamboo forest: ~115 stalks rendered in just 2 draw calls!
  private buildBambooValleyInstanced(): void {
    const stalkGeo = new THREE.CylinderGeometry(0.14, 0.2, 1.0, 6);
    const canopyGeo = new THREE.ConeGeometry(1.2, 2.3, 6);
    const stalkMat = createToonMaterial(0x4b9e5f);
    const leafMat = createToonMaterial(0x63bd74);

    let seed = 42;
    const rand = () => {
      seed = (seed * 16807) % 2147483647;
      return (seed - 1) / 2147483646;
    };

    const transforms: { x: number; y: number; z: number; h: number; tilt: number; cs: number }[] = [];
    for (let i = 0; i < 125; i++) {
      const x = -58 + rand() * 180;
      const z = 18 + rand() * 102;
      if (Math.hypot(x, z) < 34) continue;
      if (Math.hypot(x - 52, z - 44) < 25) continue;
      const y = getTerrainHeight(x, z, false);
      transforms.push({
        x,
        y,
        z,
        h: 6.5 + rand() * 7.8,
        tilt: (rand() - 0.5) * 0.14,
        cs: 0.85 + rand() * 0.65,
      });
    }

    const stalkInst = new THREE.InstancedMesh(stalkGeo, stalkMat, transforms.length);
    const canopyInst = new THREE.InstancedMesh(canopyGeo, leafMat, transforms.length);
    stalkInst.castShadow = true;

    const dummy = new THREE.Object3D();
    transforms.forEach((t, i) => {
      dummy.position.set(t.x, t.y + t.h / 2, t.z);
      dummy.rotation.set(0, 0, t.tilt);
      dummy.scale.set(1, t.h, 1);
      dummy.updateMatrix();
      stalkInst.setMatrixAt(i, dummy.matrix);

      dummy.position.set(t.x, t.y + t.h, t.z);
      dummy.rotation.set(0, i * 0.7, 0);
      dummy.scale.set(t.cs, 1, t.cs);
      dummy.updateMatrix();
      canopyInst.setMatrixAt(i, dummy.matrix);
    });

    stalkInst.instanceMatrix.needsUpdate = true;
    canopyInst.instanceMatrix.needsUpdate = true;
    this.group.add(stalkInst, canopyInst);
  }

  private buildCrimsonRift(): void {
    const rockMat = createToonMaterial(0x362426);
    const magmaMat = createToonMaterial(0xe85a35, {
      emissive: 0xd93818,
      emissiveIntensity: 0.75,
    });

    const spikes = [
      [-52, -35, 11], [-68, -58, 15], [-44, -66, 10], [-82, -28, 14],
      [-60, -18, 9], [-92, -62, 17], [-38, -48, 8], [-76, -80, 16],
      [-102, -88, 19], [-88, -98, 15],
    ];
    for (const [sx, sz, sh] of spikes) {
      const y = getTerrainHeight(sx, sz, false);
      const spire = new THREE.Mesh(new THREE.ConeGeometry(2.8, sh, 5), rockMat);
      spire.position.set(sx, y + sh / 2 - 1, sz);
      spire.rotation.z = (sx % 3) * 0.08;
      spire.castShadow = true;
      this.group.add(spire);
    }

    const pools = [
      [-58, -44, 7.5], [-74, -36, 5.5], [-48, -74, 6.2], [-86, -74, 8.2],
    ];
    for (const [px, pz, pr] of pools) {
      const y = getTerrainHeight(px, pz, false);
      const pool = new THREE.Mesh(new THREE.CylinderGeometry(pr, pr * 1.1, 0.4, 12), magmaMat);
      pool.position.set(px, y + 0.1, pz);
      this.group.add(pool);
    }
  }

  private buildAncientRuins(): void {
    const swordStoneMat = createToonMaterial(0x6d7e8a);
    const runeMat = createToonMaterial(0x68d4f0, {
      emissive: 0x2c8bb3,
      emissiveIntensity: 0.65,
    });

    const giantSwords = [
      [54, -52, 16, 0.25, 0.12],
      [88, -56, 20, -0.22, -0.15],
      [66, -92, 18, 0.14, -0.24],
      [96, -84, 14, -0.3, 0.18],
      [44, -76, 13, 0.18, 0.2],
    ];
    for (const [x, z, h, rx, rz] of giantSwords) {
      const y = getTerrainHeight(x, z, false);
      const sword = new THREE.Group();
      sword.position.set(x, y, z);
      sword.rotation.set(rx, x * 0.1, rz);

      const blade = new THREE.Mesh(new THREE.BoxGeometry(1.8, h, 0.45), swordStoneMat);
      blade.position.y = h * 0.42;
      blade.castShadow = true;
      sword.add(blade);

      const guard = new THREE.Mesh(new THREE.BoxGeometry(4.6, 0.8, 1.0), swordStoneMat);
      guard.position.y = h * 0.82;
      sword.add(guard);

      const hilt = new THREE.Mesh(new THREE.CylinderGeometry(0.32, 0.36, 3.2, 6), swordStoneMat);
      hilt.position.y = h * 0.94;
      sword.add(hilt);

      const runeStrip = new THREE.Mesh(new THREE.BoxGeometry(0.28, h * 0.6, 0.52), runeMat);
      runeStrip.position.y = h * 0.45;
      sword.add(runeStrip);
      this.group.add(sword);
    }

    const py = getTerrainHeight(SECT_PORTAL_POS.x, SECT_PORTAL_POS.z, false);
    SECT_PORTAL_POS.y = py;

    const portalGroup = this.createPortalMesh(0x52d6f0);
    portalGroup.position.set(SECT_PORTAL_POS.x, py, SECT_PORTAL_POS.z);
    this.group.add(portalGroup);

    this.interactables.push({
      id: 'secret_realm_enter',
      label: 'Enter Celestial Sword Secret Realm',
      position: new THREE.Vector3(SECT_PORTAL_POS.x, py + 1.5, SECT_PORTAL_POS.z),
      radius: 5.0,
      kind: 'portal_enter',
    });
  }

  private createPortalMesh(color: number): THREE.Group {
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
    this.portalRings.push(innerRing);

    const vortex = new THREE.Mesh(
      new THREE.CircleGeometry(2.45, 24),
      new THREE.MeshBasicMaterial({ color, transparent: true, opacity: 0.42, side: THREE.DoubleSide })
    );
    vortex.position.y = 4.0;
    g.add(vortex);
    return g;
  }

  private buildFloatingIslands(): void {
    const islandSpecs = [
      { x: -42, y: 34, z: 38, r: 9.5 },
      { x: 48, y: 38, z: -18, r: 11.0 },
      { x: 10, y: 46, z: -62, r: 10.0 },
      { x: -34, y: 42, z: -8, r: 8.5 },
    ];
    const rockMat = createToonMaterial(0x6c7c7d);
    const grassMat = createToonMaterial(0x5ba37d);

    islandSpecs.forEach((spec, idx) => {
      const g = new THREE.Group();
      g.position.set(spec.x, spec.y, spec.z);

      const bottom = new THREE.Mesh(new THREE.ConeGeometry(spec.r, spec.r * 1.4, 7), rockMat);
      bottom.rotation.x = Math.PI;
      bottom.position.y = -spec.r * 0.7;
      g.add(bottom);

      const top = new THREE.Mesh(new THREE.CylinderGeometry(spec.r, spec.r * 0.94, 1.4, 7), grassMat);
      top.position.y = 0.6;
      g.add(top);

      const lantern = new THREE.Mesh(
        new THREE.OctahedronGeometry(0.9),
        createToonMaterial(0xf0c966, { emissive: 0xb8801d, emissiveIntensity: 0.7 })
      );
      lantern.position.y = 3.2;
      g.add(lantern);

      this.group.add(g);
      this.floatingIslands.push({ mesh: g, baseY: spec.y, phase: idx * 1.6 });

      // Rare Spirit Herb atop each floating sky island to reward Sword Flight!
      this.createHerbNode(
        idx % 2 === 0 ? 'azure_lotus' : 'starlight_core',
        new THREE.Vector3(spec.x + 2.5, spec.y + 1.35, spec.z)
      );
    });
  }

  private buildSecretRealmArena(): void {
    const arena = new THREE.Group();
    arena.position.copy(SECRET_REALM_CENTER);

    const floor = new THREE.Mesh(
      new THREE.CylinderGeometry(SECRET_REALM_RADIUS, SECRET_REALM_RADIUS * 0.85, 3.2, 24),
      createToonMaterial(0x475e70)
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

  private buildClouds(): void {
    const cloudMat = createToonMaterial(0xf7f5ef, { transparent: true, opacity: 0.85 });
    const puffGeo = new THREE.DodecahedronGeometry(3.8, 0);
    const totalPuffs = 14 * 3;
    const inst = new THREE.InstancedMesh(puffGeo, cloudMat, totalPuffs);
    const dummy = new THREE.Object3D();
    let idx = 0;
    for (let i = 0; i < 14; i++) {
      const cx = ((i * 53) % 260) - 130;
      const cy = 54 + (i % 5) * 6;
      const cz = ((i * 79) % 260) - 130;
      for (let p = 0; p < 3; p++) {
        const s = 0.85 + ((i + p) % 3) * 0.35;
        dummy.position.set(cx + (p - 1) * 3.8, cy + (p % 2) * 1.1, cz + (((p * 2) % 3) - 1) * 1.6);
        dummy.rotation.set(0, i * 0.5 + p, 0);
        dummy.scale.set(1.4 * s, 0.55 * s, s);
        dummy.updateMatrix();
        inst.setMatrixAt(idx++, dummy.matrix);
      }
    }
    inst.instanceMatrix.needsUpdate = true;
    this.group.add(inst);
  }

  private buildQiMotes(): void {
    const count = 220;
    const positions = new Float32Array(count * 3);
    for (let i = 0; i < count; i++) {
      positions[i * 3] = (Math.random() - 0.5) * 240;
      positions[i * 3 + 1] = 4 + Math.random() * 42;
      positions[i * 3 + 2] = (Math.random() - 0.5) * 240;
    }
    const geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.BufferAttribute(positions, 3));
    const mat = new THREE.PointsMaterial({
      color: 0xa6f5df,
      size: 0.48,
      transparent: true,
      opacity: 0.7,
    });
    this.qiMotes = new THREE.Points(geo, mat);
    this.group.add(this.qiMotes);
  }

  private spawnInitialHerbs(): void {
    const placements: [number, number, HerbId][] = [
      [18, 28, 'jade_dew'], [32, 18, 'jade_dew'], [24, 52, 'jade_dew'],
      [-18, 34, 'jade_dew'], [68, 22, 'jade_dew'], [12, 74, 'jade_dew'],
      [78, 56, 'jade_dew'], [-28, 62, 'jade_dew'],
      [42, 34, 'azure_lotus'], [62, 54, 'azure_lotus'], [48, 64, 'azure_lotus'],
      [46, -42, 'azure_lotus'], [84, -46, 'azure_lotus'], [60, -82, 'azure_lotus'],
      [-46, -28, 'crimson_flame'], [-66, -46, 'crimson_flame'],
      [-52, -68, 'crimson_flame'], [-84, -48, 'crimson_flame'], [-92, -82, 'crimson_flame'],
    ];

    for (const [x, z, herbId] of placements) {
      const y = getTerrainHeight(x, z, false);
      this.createHerbNode(herbId, new THREE.Vector3(x, y, z));
    }
  }

  public createHerbNode(herbId: HerbId, pos: THREE.Vector3): HerbNode {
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

    this.group.add(g);
    const node: HerbNode = {
      id: this.nextHerbId++,
      herbId,
      position: pos.clone(),
      mesh: g,
      budMesh: bud,
      collected: false,
      respawnTimer: 0,
    };
    this.herbs.push(node);
    return node;
  }

  public update(dt: number, elapsed: number): void {
    if (this.arrayRing) this.arrayRing.rotation.z = elapsed * 0.45;
    if (this.cauldronFlame) {
      this.cauldronFlame.rotation.y = elapsed * 2.1;
      this.cauldronFlame.position.y = 2.15 + Math.sin(elapsed * 4) * 0.12;
    }

    for (const ring of this.portalRings) {
      ring.rotation.z = elapsed * 1.1;
    }

    for (const isl of this.floatingIslands) {
      isl.mesh.position.y = isl.baseY + Math.sin(elapsed * 0.55 + isl.phase) * 1.4;
    }

    for (const c of this.clouds) {
      c.position.x += dt * 0.85;
      if (c.position.x > 145) c.position.x = -145;
    }

    if (this.qiMotes) {
      this.qiMotes.rotation.y = elapsed * 0.015;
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
