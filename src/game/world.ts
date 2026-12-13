import * as THREE from 'three';
import { BiomeId, HERB_DEFS, HerbId } from './types';
import {
  createToonMaterial,
  getPlazaTileTexture,
  getRoofTileTexture,
  getTerrainTexture,
} from './toon';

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

  private skyDome!: THREE.Mesh;
  private arrayRing!: THREE.Mesh;
  private cauldronFlame!: THREE.Mesh;
  private waterfallMesh!: THREE.Mesh;
  private portalRings: THREE.Mesh[] = [];
  private floatingIslands: { mesh: THREE.Group; baseY: number; phase: number }[] = [];
  private qiMotes!: THREE.Points;
  private petalPoints!: THREE.Points;
  private skyLanterns: { mesh: THREE.Mesh; baseX: number; baseZ: number; speed: number; phase: number }[] = [];
  private nextHerbId = 1;

  private herbStemGeo = new THREE.CylinderGeometry(0.08, 0.12, 0.85, 6);
  private herbBudGeo = new THREE.OctahedronGeometry(0.42);
  private herbRingGeo = new THREE.RingGeometry(0.55, 0.72, 16);

  constructor(scene: THREE.Scene) {
    this.herbRingGeo.rotateX(-Math.PI / 2);
    scene.add(this.group);
    this.buildSkyAndMountains();
    this.buildTerrain();
    this.buildWater();
    this.buildSectSanctuary();
    this.buildBambooValleyInstanced();
    this.buildLushGrassAndRocks();
    this.buildCrimsonRift();
    this.buildAncientRuins();
    this.buildFloatingIslands();
    this.buildSecretRealmArena();
    this.buildClouds();
    this.buildQiMotes();
    this.buildAtmosphericEffects();
    this.spawnInitialHerbs();
  }

  private buildSkyAndMountains(): void {
    // Vertical gradient Celestial Sky Dome
    const skyGeo = new THREE.SphereGeometry(320, 24, 16);
    const pos = skyGeo.attributes.position;
    const colors = new Float32Array(pos.count * 3);
    const zenith = new THREE.Color(0x4b7fa3);
    const mid = new THREE.Color(0x93c4c9);
    const horizon = new THREE.Color(0xe3dec8);
    const c = new THREE.Color();

    for (let i = 0; i < pos.count; i++) {
      const y = pos.getY(i);
      const t = THREE.MathUtils.clamp((y + 40) / 300, 0, 1);
      if (t < 0.35) {
        c.lerpColors(horizon, mid, t / 0.35);
      } else {
        c.lerpColors(mid, zenith, (t - 0.35) / 0.65);
      }
      colors[i * 3] = c.r;
      colors[i * 3 + 1] = c.g;
      colors[i * 3 + 2] = c.b;
    }
    skyGeo.setAttribute('color', new THREE.BufferAttribute(colors, 3));
    this.skyDome = new THREE.Mesh(
      skyGeo,
      new THREE.MeshBasicMaterial({ vertexColors: true, side: THREE.BackSide, fog: false })
    );
    this.group.add(this.skyDome);

    // Radiant Sun Disc & Soft Halo
    const sunDisc = new THREE.Mesh(
      new THREE.CircleGeometry(18, 24),
      new THREE.MeshBasicMaterial({ color: 0xfff3cf, fog: false })
    );
    sunDisc.position.set(135, 130, -160);
    sunDisc.lookAt(0, 20, 0);
    this.group.add(sunDisc);

    const sunHalo = new THREE.Mesh(
      new THREE.RingGeometry(18, 34, 24),
      new THREE.MeshBasicMaterial({
        color: 0xffe6a6,
        transparent: true,
        opacity: 0.25,
        side: THREE.DoubleSide,
        fog: false,
      })
    );
    sunHalo.position.copy(sunDisc.position);
    sunHalo.lookAt(0, 20, 0);
    this.group.add(sunHalo);

    // Distant Guilin / Zhangjiajie Xianxia Karst Mountain Ring (Instanced, 1 draw call)
    const peakCount = 26;
    const peakGeo = new THREE.ConeGeometry(22, 85, 6);
    const peakMat = createToonMaterial(0x5d828c, { transparent: true, opacity: 0.92 });
    const peakInst = new THREE.InstancedMesh(peakGeo, peakMat, peakCount);
    const dummy = new THREE.Object3D();

    for (let i = 0; i < peakCount; i++) {
      const ang = (i / peakCount) * Math.PI * 2 + (i % 2) * 0.11;
      const dist = 178 + (i % 3) * 24;
      const hScale = 0.7 + ((i * 19) % 10) * 0.12;
      const rScale = 0.65 + ((i * 13) % 7) * 0.14;
      dummy.position.set(Math.cos(ang) * dist, 22 * hScale, Math.sin(ang) * dist);
      dummy.rotation.set(0, i * 0.8, 0);
      dummy.scale.set(rScale, hScale, rScale);
      dummy.updateMatrix();
      peakInst.setMatrixAt(i, dummy.matrix);
    }
    peakInst.instanceMatrix.needsUpdate = true;
    this.group.add(peakInst);
  }

  private buildTerrain(): void {
    const size = WORLD_HALF_SIZE * 2;
    const segments = 124;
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
        color.setHex(y > 5.8 ? 0x6ba186 : 0x52826a);
      } else if (biome === 'rift') {
        color.setHex(y < 1.2 ? 0x452524 : y > 6.5 ? 0x633832 : 0x3b2424);
      } else if (biome === 'ruins') {
        color.setHex(y > 4.8 ? 0x6a7f8c : 0x536673);
      } else {
        if (y < -1.5) color.setHex(0x88997f);
        else if (y > 9.0) color.setHex(0x697d78);
        else color.setHex(0x4a8e67);
      }

      const shade = 0.93 + 0.11 * Math.sin(x * 0.14 + z * 0.11);
      colors[i * 3] = Math.min(1, color.r * shade);
      colors[i * 3 + 1] = Math.min(1, color.g * shade);
      colors[i * 3 + 2] = Math.min(1, color.b * shade);
    }

    geo.setAttribute('color', new THREE.BufferAttribute(colors, 3));
    geo.computeVertexNormals();

    const mat = createToonMaterial(0xffffff, {
      vertexColors: true,
      map: getTerrainTexture(),
    });
    const terrain = new THREE.Mesh(geo, mat);
    terrain.receiveShadow = true;
    this.group.add(terrain);
  }

  private buildWater(): void {
    const waterGeo = new THREE.CircleGeometry(24, 36);
    waterGeo.rotateX(-Math.PI / 2);
    const waterMat = createToonMaterial(0x3ba8b5, {
      transparent: true,
      opacity: 0.8,
      emissive: 0x164e57,
      emissiveIntensity: 0.28,
    });
    const water = new THREE.Mesh(waterGeo, waterMat);
    water.position.set(52, -1.3, 44);
    this.group.add(water);

    const padCount = 20;
    const padInst = new THREE.InstancedMesh(
      new THREE.CylinderGeometry(1.1, 1.1, 0.12, 8),
      createToonMaterial(0x358054),
      padCount
    );
    const blossomInst = new THREE.InstancedMesh(
      new THREE.ConeGeometry(0.42, 0.48, 6),
      createToonMaterial(0xf5a6bd, { emissive: 0x5c2235, emissiveIntensity: 0.22 }),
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
      dummy.scale.setScalar(0.9 + (i % 3) * 0.18);
      dummy.updateMatrix();
      padInst.setMatrixAt(i, dummy.matrix);
      if (i % 2 === 0 && bIdx < padCount / 2) {
        dummy.position.set(lx, -0.95, lz);
        dummy.scale.setScalar(1);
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

    // Carved Jade-Stone Circular Plaza with procedural tile texture
    const plaza = new THREE.Mesh(
      new THREE.CylinderGeometry(21.5, 23, 0.8, 32),
      createToonMaterial(0xe0e2d6, { map: getPlazaTileTexture() })
    );
    plaza.position.set(0, baseY - 0.15, 0);
    plaza.receiveShadow = true;
    this.group.add(plaza);

    // Warm courtyard point light
    const sectLight = new THREE.PointLight(0xffd28a, 1.4, 34);
    sectLight.position.set(0, baseY + 7.5, -2);
    this.group.add(sectLight);

    // Upgraded Azure Cloud Sect 3-tier Pagoda with tiled eaves, balconies & lanterns
    const pagoda = new THREE.Group();
    pagoda.position.set(0, baseY + 0.25, -11);

    const stoneMat = createToonMaterial(0xc8ccc0);
    const pillarMat = createToonMaterial(0x94322b);
    const wallMat = createToonMaterial(0xede7d8);
    const roofMat = createToonMaterial(0x255f63, { map: getRoofTileTexture() });
    const goldMat = createToonMaterial(0xe0ad4c, { emissive: 0x5c3e0c, emissiveIntensity: 0.28 });
    const lanternMat = createToonMaterial(0xff9c4a, { emissive: 0xe66220, emissiveIntensity: 0.85 });

    // Layered stone dais & front steps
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

      // Balcony railing band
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

      // Sweeping double-eave roof
      const underEave = new THREE.Mesh(new THREE.BoxGeometry(t.roofR * 1.38, 0.28, t.roofR * 1.18), goldMat);
      underEave.position.y = t.y + t.h + 0.05;
      pagoda.add(underEave);

      const roof = new THREE.Mesh(new THREE.ConeGeometry(t.roofR, 2.2, 4), roofMat);
      roof.rotation.y = Math.PI / 4;
      roof.position.y = t.y + t.h + 1.05;
      roof.castShadow = true;
      pagoda.add(roof);
    }

    // Hanging lanterns on front eaves
    for (const sx of [-4.2, 4.2]) {
      const lantern = new THREE.Mesh(new THREE.SphereGeometry(0.36, 8, 8), lanternMat);
      lantern.position.set(sx, 5.1, 4.6);
      pagoda.add(lantern);
    }

    // Golden finial spire
    const spire = new THREE.Mesh(new THREE.ConeGeometry(0.4, 3.0, 8), goldMat);
    spire.position.y = 14.9;
    pagoda.add(spire);
    this.group.add(pagoda);

    // Ceremonial Mountain Archway Gate (Paifang / 山门) at South plaza entrance (0, baseY, 20.5)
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

    // Carved Stone Lanterns lining the courtyard
    const lanternPositions = [[-5.8, 16.5], [5.8, 16.5], [-11, 0], [11, 0]];
    for (const [lx, lz] of lanternPositions) {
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

    // Spirit Gathering Meditation Array
    SECT_ARRAY_CENTER.set(0, baseY + 0.28, 11.5);
    const arrayBase = new THREE.Mesh(
      new THREE.CylinderGeometry(5.6, 6.0, 0.25, 20),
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

    // Bronze Alchemy Pill Cauldron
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
      label: 'Alchemy Cauldron & Sword Forge',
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

    // Stylized Pine & Blossoming Peach Spirit Trees framing Jade Mist Peak
    const pinePositions = [
      [-19, -14], [19, -15], [-21, 8], [22, 6], [-25, -4], [25, -3],
    ];
    for (const [px, pz] of pinePositions) {
      this.addPineTree(px, pz);
    }

    const peachPositions = [
      [-15, 19], [16, 19], [31, 32], [68, 34], [38, 56],
    ];
    for (const [px, pz] of peachPositions) {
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
    const puffs = [
      [0, 4.6, 0, 2.2],
      [-1.3, 4.1, 0.7, 1.5],
      [1.3, 4.3, -0.5, 1.6],
      [0.3, 5.6, 0.4, 1.35],
    ];
    for (const [px, py, pz, r] of puffs) {
      const puff = new THREE.Mesh(new THREE.DodecahedronGeometry(r, 0), blossomMat);
      puff.position.set(px, py, pz);
      puff.castShadow = true;
      tree.add(puff);
    }
    this.group.add(tree);
  }

  private buildBambooValleyInstanced(): void {
    const stalkGeo = new THREE.CylinderGeometry(0.14, 0.2, 1.0, 6);
    const canopyGeo = new THREE.ConeGeometry(1.25, 2.4, 6);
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

  // GPU-instanced lush grass blades (520 tufts = 1 draw call) + mossy boulders (48 rocks = 1 draw call)
  private buildLushGrassAndRocks(): void {
    let seed = 1337;
    const rand = () => {
      seed = (seed * 16807) % 2147483647;
      return (seed - 1) / 2147483646;
    };

    const grassCount = 520;
    const grassGeo = new THREE.ConeGeometry(0.28, 0.9, 4);
    const grassMat = createToonMaterial(0x55a874);
    const grassInst = new THREE.InstancedMesh(grassGeo, grassMat, grassCount);
    const dummy = new THREE.Object3D();

    let gIdx = 0;
    for (let i = 0; i < grassCount * 2 && gIdx < grassCount; i++) {
      const x = (rand() - 0.5) * 230;
      const z = (rand() - 0.5) * 230;
      if (Math.hypot(x, z) < 23) continue; // Keep stone plaza clear
      if (x < -20 && z < 10) continue; // Skip volcanic rift
      if (Math.hypot(x - 52, z - 44) < 23) continue; // Skip pond
      const y = getTerrainHeight(x, z, false);
      const s = 0.7 + rand() * 0.8;
      dummy.position.set(x, y + 0.4 * s, z);
      dummy.rotation.set((rand() - 0.5) * 0.25, rand() * Math.PI, (rand() - 0.5) * 0.25);
      dummy.scale.set(s, s, s);
      dummy.updateMatrix();
      grassInst.setMatrixAt(gIdx++, dummy.matrix);
    }
    grassInst.count = gIdx;
    grassInst.instanceMatrix.needsUpdate = true;
    this.group.add(grassInst);

    // Sculpted mossy boulders
    const rockCount = 48;
    const rockGeo = new THREE.DodecahedronGeometry(1.4, 0);
    const rockMat = createToonMaterial(0x6e7d7b);
    const rockInst = new THREE.InstancedMesh(rockGeo, rockMat, rockCount);
    let rIdx = 0;
    for (let i = 0; i < rockCount * 2 && rIdx < rockCount; i++) {
      const x = (rand() - 0.5) * 220;
      const z = (rand() - 0.5) * 220;
      if (Math.hypot(x, z) < 25) continue;
      const y = getTerrainHeight(x, z, false);
      const sx = 0.8 + rand() * 1.4;
      const sy = 0.55 + rand() * 0.9;
      const sz = 0.8 + rand() * 1.3;
      dummy.position.set(x, y + sy * 0.55, z);
      dummy.rotation.set(rand(), rand() * Math.PI, rand());
      dummy.scale.set(sx, sy, sz);
      dummy.updateMatrix();
      rockInst.setMatrixAt(rIdx++, dummy.matrix);
    }
    rockInst.count = rIdx;
    rockInst.instanceMatrix.needsUpdate = true;
    this.group.add(rockInst);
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
      label: 'Enter Celestial Sword Realm',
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
      { x: -42, y: 34, z: 38, r: 9.5, hasWaterfall: false },
      { x: 48, y: 38, z: -18, r: 11.0, hasWaterfall: true },
      { x: 10, y: 46, z: -62, r: 10.0, hasWaterfall: false },
      { x: -34, y: 42, z: -8, r: 8.5, hasWaterfall: false },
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

      // Shimmering Celestial Waterfall pouring from the island
      if (spec.hasWaterfall) {
        this.waterfallMesh = new THREE.Mesh(
          new THREE.CylinderGeometry(1.1, 1.8, 38, 8, 1, true),
          new THREE.MeshBasicMaterial({
            color: 0x8ef0f7,
            transparent: true,
            opacity: 0.55,
            side: THREE.DoubleSide,
          })
        );
        this.waterfallMesh.position.set(spec.r * 0.85, -18.5, 0);
        g.add(this.waterfallMesh);
      }

      this.group.add(g);
      this.floatingIslands.push({ mesh: g, baseY: spec.y, phase: idx * 1.6 });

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

  private buildClouds(): void {
    const cloudMat = createToonMaterial(0xf7f5ef, { transparent: true, opacity: 0.84 });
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

  private buildAtmosphericEffects(): void {
    // Soft drifting peach blossom petals around Jade Mist Peak & Bamboo Valley
    const petalCount = 160;
    const petalPos = new Float32Array(petalCount * 3);
    for (let i = 0; i < petalCount; i++) {
      petalPos[i * 3] = (Math.random() - 0.5) * 150;
      petalPos[i * 3 + 1] = 6 + Math.random() * 28;
      petalPos[i * 3 + 2] = (Math.random() - 0.5) * 150;
    }
    const petalGeo = new THREE.BufferGeometry();
    petalGeo.setAttribute('position', new THREE.BufferAttribute(petalPos, 3));
    const petalMat = new THREE.PointsMaterial({
      color: 0xffc0d0,
      size: 0.42,
      transparent: true,
      opacity: 0.78,
    });
    this.petalPoints = new THREE.Points(petalGeo, petalMat);
    this.group.add(this.petalPoints);

    // Rising warm Xianxia Sky Lanterns (孔明灯) drifting near Jade Mist Peak
    const lanternGeo = new THREE.CylinderGeometry(0.32, 0.24, 0.55, 6);
    const lanternMat = new THREE.MeshBasicMaterial({
      color: 0xffc46b,
      transparent: true,
      opacity: 0.88,
    });
    for (let i = 0; i < 12; i++) {
      const ang = (i / 12) * Math.PI * 2;
      const rad = 18 + (i % 3) * 10;
      const lx = Math.cos(ang) * rad;
      const lz = Math.sin(ang) * rad;
      const mesh = new THREE.Mesh(lanternGeo, lanternMat);
      mesh.position.set(lx, 12 + (i * 4.7) % 34, lz);
      this.group.add(mesh);
      this.skyLanterns.push({
        mesh,
        baseX: lx,
        baseZ: lz,
        speed: 0.7 + (i % 3) * 0.25,
        phase: i * 1.1,
      });
    }
  }

  public update(dt: number, elapsed: number, playerPos?: THREE.Vector3): void {
    if (this.skyDome && playerPos) {
      this.skyDome.position.copy(playerPos);
    }
    if (this.arrayRing) this.arrayRing.rotation.z = elapsed * 0.45;
    if (this.cauldronFlame) {
      this.cauldronFlame.rotation.y = elapsed * 2.1;
      this.cauldronFlame.position.y = 2.15 + Math.sin(elapsed * 4) * 0.12;
    }
    if (this.waterfallMesh) {
      (this.waterfallMesh.material as THREE.MeshBasicMaterial).opacity = 0.45 + Math.sin(elapsed * 5) * 0.1;
    }

    for (const ring of this.portalRings) {
      ring.rotation.z = elapsed * 1.1;
    }

    for (const isl of this.floatingIslands) {
      isl.mesh.position.y = isl.baseY + Math.sin(elapsed * 0.55 + isl.phase) * 1.4;
    }

    if (this.qiMotes) {
      this.qiMotes.rotation.y = elapsed * 0.015;
    }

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
