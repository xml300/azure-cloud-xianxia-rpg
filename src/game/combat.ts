import * as THREE from 'three';
import { createToonMaterial } from './toon';
import { CultivatorPlayer } from './player';
import { SoundEngine } from './audio';
import { VfxSystem } from './vfx';
import {
  getTerrainHeight,
  SECRET_REALM_CENTER,
  SECRET_REALM_RADIUS,
} from './world';
import { HerbId } from './types';

export type EnemyKind = 'wolf' | 'serpent' | 'cultivator' | 'golem' | 'fiend' | 'boss' | 'demon_lord';

export interface EnemyEntity {
  id: number;
  kind: EnemyKind;
  name: string;
  realmLabel: string;
  mesh: THREE.Group;
  hpBarBg: THREE.Mesh;
  hpBarFill: THREE.Mesh;
  position: THREE.Vector3;
  homePos: THREE.Vector3;
  velocity: THREE.Vector3;
  hp: number;
  maxHp: number;
  attack: number;
  speed: number;
  aggroRadius: number;
  attackRange: number;
  attackCooldown: number;
  hitFlashTimer: number;
  stunTimer: number;
  slowTimer: number;
  burnTimer: number;
  burnTickTimer: number;
  burnDps: number;
  cultivationReward: number;
  stoneReward: number;
  herbDrop: HerbId | null;
  inSecretRealm: boolean;
  isBoss: boolean;
  alive: boolean;
  respawnTimer: number;
}

interface Projectile {
  mesh: THREE.Object3D;
  position: THREE.Vector3;
  velocity: THREE.Vector3;
  fromPlayer: boolean;
  damage: number;
  radius: number;
  life: number;
  pierce: boolean;
  applyBurn?: boolean;
  homingTarget: EnemyEntity | null;
  hitIds: Set<number>;
}

interface ActiveDomain {
  center: THREE.Vector3;
  radius: number;
  life: number;
  tickTimer: number;
  mesh: THREE.Group;
}

interface SpatialRift {
  center: THREE.Vector3;
  radius: number;
  life: number;
  tickTimer: number;
  mesh: THREE.Group;
}

interface SamsaraWheel {
  life: number;
  tickTimer: number;
  mesh: THREE.Group;
}

interface MirageClone {
  angleOffset: number;
  life: number;
  fireTimer: number;
  mesh: THREE.Group;
}

interface VfxItem {
  mesh: THREE.Object3D;
  life: number;
  maxLife: number;
  disposeOnEnd?: boolean;
  update: (t: number, dt: number) => void;
}

export interface CombatCallbacks {
  onFloatingText: (worldPos: THREE.Vector3, text: string, kind: 'dmg' | 'crit' | 'qi' | 'heal' | 'hurt') => void;
  onLog: (msg: string, tone?: 'normal' | 'gold' | 'warn') => void;
  onEnemyDefeated: (enemy: EnemyEntity) => void;
}

export class CombatSystem {
  public enemies: EnemyEntity[] = [];
  public timeStopTimer = 0;
  public skillCooldowns: Record<string, number> = {
    basic: 0,
    slash: 0,
    myriad: 0,
    lotus: 0,
    thunder: 0,
    phoenix: 0,
    domain: 0,
    dao_art: 0,
  };
  public readonly maxCooldowns: Record<string, number> = {
    basic: 0.32,
    slash: 2.0,
    myriad: 6.0,
    lotus: 8.0,
    thunder: 8.5,
    phoenix: 7.5,
    domain: 14.0,
    dao_art: 10.0,
  };

  private scene: THREE.Scene;
  private sound: SoundEngine;
  private vfxSys: VfxSystem;
  private callbacks: CombatCallbacks;
  private projectiles: Projectile[] = [];
  private domains: ActiveDomain[] = [];
  private rifts: SpatialRift[] = [];
  private wheels: SamsaraWheel[] = [];
  private clones: MirageClone[] = [];
  private chronoMesh: THREE.Group | null = null;
  private vfx: VfxItem[] = [];
  private comboStep = 0;
  private comboResetTimer = 0;
  private nextEnemyId = 1;

  // Shared GPU geometries & materials
  private geoCrescent = new THREE.TorusGeometry(1.35, 0.16, 6, 16, Math.PI * 0.85);
  private geoGiantCrescent = new THREE.TorusGeometry(3.2, 0.28, 6, 20, Math.PI * 0.9);
  private geoBlade = new THREE.ConeGeometry(0.14, 1.5, 5);
  private geoFeather = new THREE.ConeGeometry(0.28, 1.7, 5);
  private geoOrb = new THREE.SphereGeometry(0.32, 8, 8);
  private geoBeam = new THREE.ConeGeometry(0.24, 1.8, 6);
  private geoBoltSeg = new THREE.CylinderGeometry(0.26, 0.34, 6.2, 6);
  private geoBlastRing = new THREE.RingGeometry(0.5, 4.5, 22);
  private geoLotusRing = new THREE.RingGeometry(0.6, 1.3, 26);

  private matCyan = new THREE.MeshBasicMaterial({ color: 0x73f7da });
  private matGold = new THREE.MeshBasicMaterial({ color: 0xf2cd6d });
  private matFlame = new THREE.MeshBasicMaterial({ color: 0xff7b42 });
  private matCrimson = new THREE.MeshBasicMaterial({ color: 0xf05a4f });
  private matVenom = new THREE.MeshBasicMaterial({ color: 0x62db6e });
  private matBossBeam = new THREE.MeshBasicMaterial({ color: 0xff9366 });

  constructor(scene: THREE.Scene, sound: SoundEngine, vfxSys: VfxSystem, callbacks: CombatCallbacks) {
    this.scene = scene;
    this.sound = sound;
    this.vfxSys = vfxSys;
    this.callbacks = callbacks;
    this.geoBlastRing.rotateX(-Math.PI / 2);
    this.geoLotusRing.rotateX(-Math.PI / 2);
    this.spawnWorldEnemies();
  }

  private spawnWorldEnemies(): void {
    const wolves: [number, number][] = [
      [34, 34], [46, 22], [18, 56], [-14, 48], [72, 36], [28, 82],
    ];
    for (const [x, z] of wolves) {
      this.spawnEnemy('wolf', new THREE.Vector3(x, getTerrainHeight(x, z, false), z), false);
    }

    const serpents: [number, number][] = [
      [36, 54], [64, 62], [44, 72], [-22, 74],
    ];
    for (const [x, z] of serpents) {
      this.spawnEnemy('serpent', new THREE.Vector3(x, getTerrainHeight(x, z, false), z), false);
    }

    const rogues: [number, number][] = [
      [48, -36], [78, -42], [58, -82], [-28, 28], [88, -68],
    ];
    for (const [x, z] of rogues) {
      this.spawnEnemy('cultivator', new THREE.Vector3(x, getTerrainHeight(x, z, false), z), false);
    }

    const golems: [number, number][] = [
      [-48, -34], [-68, -52], [-46, -64], [-80, -38],
    ];
    for (const [x, z] of golems) {
      this.spawnEnemy('golem', new THREE.Vector3(x, getTerrainHeight(x, z, false), z), false);
    }

    const fiends: [number, number][] = [
      [-58, -78], [-82, -56], [-64, -26],
    ];
    for (const [x, z] of fiends) {
      this.spawnEnemy('fiend', new THREE.Vector3(x, getTerrainHeight(x, z, false), z), false);
    }

    this.spawnEnemy(
      'demon_lord',
      new THREE.Vector3(-88, getTerrainHeight(-88, -76, false), -76),
      false
    );

    this.spawnEnemy(
      'boss',
      new THREE.Vector3(SECRET_REALM_CENTER.x, SECRET_REALM_CENTER.y, SECRET_REALM_CENTER.z - 10),
      true
    );
  }

  private spawnEnemy(kind: EnemyKind, pos: THREE.Vector3, inSecretRealm: boolean): EnemyEntity {
    const group = new THREE.Group();
    group.position.copy(pos);

    let name = 'Spirit Wolf';
    let realmLabel = 'Qi Condensation Beast';
    let maxHp = 75;
    let attack = 12;
    let speed = 7.4;
    let aggroRadius = 22;
    let attackRange = 2.6;
    let cultivationReward = 28;
    let stoneReward = 8;
    let herbDrop: HerbId | null = 'jade_dew';
    let barY = 2.3;
    let isBoss = false;

    if (kind === 'wolf') {
      const body = new THREE.Mesh(new THREE.BoxGeometry(0.95, 0.72, 1.7), createToonMaterial(0x4c7c78));
      body.position.y = 0.78;
      body.castShadow = true;
      group.add(body);
      const head = new THREE.Mesh(new THREE.ConeGeometry(0.42, 0.85, 6), createToonMaterial(0x639e98));
      head.rotation.x = Math.PI / 2;
      head.position.set(0, 1.05, 0.98);
      group.add(head);
      const tail = new THREE.Mesh(
        new THREE.ConeGeometry(0.22, 0.9, 5),
        createToonMaterial(0x88e6d1, { emissive: 0x2e8c78, emissiveIntensity: 0.45 })
      );
      tail.rotation.x = -0.8;
      tail.position.set(0, 1.0, -1.05);
      group.add(tail);
    } else if (kind === 'serpent') {
      name = 'Bamboo Venom Serpent';
      realmLabel = 'Qi Condensation Spirit Beast';
      maxHp = 105;
      attack = 16;
      speed = 6.8;
      aggroRadius = 24;
      attackRange = 12.0;
      cultivationReward = 40;
      stoneReward = 13;
      herbDrop = 'azure_lotus';
      barY = 2.4;

      const coil = new THREE.Mesh(new THREE.TorusGeometry(0.75, 0.24, 7, 14), createToonMaterial(0x3a8f5c));
      coil.rotation.x = Math.PI / 2;
      coil.position.y = 0.35;
      group.add(coil);
      const neck = new THREE.Mesh(new THREE.CylinderGeometry(0.18, 0.28, 1.4, 7), createToonMaterial(0x4cb873));
      neck.position.set(0, 1.0, 0.2);
      neck.rotation.x = 0.25;
      group.add(neck);
      const hood = new THREE.Mesh(
        new THREE.ConeGeometry(0.45, 0.65, 6),
        createToonMaterial(0x74eb88, { emissive: 0x247838, emissiveIntensity: 0.4 })
      );
      hood.rotation.x = Math.PI / 2;
      hood.position.set(0, 1.55, 0.55);
      group.add(hood);
    } else if (kind === 'cultivator') {
      name = 'Corrupted Cultivator';
      realmLabel = 'Foundation Rogue';
      maxHp = 145;
      attack = 20;
      speed = 6.2;
      aggroRadius = 26;
      attackRange = 14.0;
      cultivationReward = 55;
      stoneReward = 18;
      herbDrop = 'azure_lotus';
      barY = 2.8;

      const robe = new THREE.Mesh(new THREE.ConeGeometry(0.6, 1.85, 8), createToonMaterial(0x3a242c));
      robe.position.y = 0.92;
      robe.castShadow = true;
      group.add(robe);
      const mantle = new THREE.Mesh(new THREE.BoxGeometry(0.95, 0.25, 0.4), createToonMaterial(0xa83636));
      mantle.position.y = 1.55;
      group.add(mantle);
      const head = new THREE.Mesh(new THREE.SphereGeometry(0.28, 8, 8), createToonMaterial(0xdfd0c5));
      head.position.y = 1.92;
      group.add(head);
      const hat = new THREE.Mesh(new THREE.ConeGeometry(0.68, 0.3, 10), createToonMaterial(0x1f191d));
      hat.position.y = 2.18;
      group.add(hat);
    } else if (kind === 'golem') {
      name = 'Crimson Magma Golem';
      realmLabel = 'Golden Core Construct';
      maxHp = 250;
      attack = 29;
      speed = 4.6;
      aggroRadius = 22;
      attackRange = 3.6;
      cultivationReward = 92;
      stoneReward = 28;
      herbDrop = 'crimson_flame';
      barY = 3.8;

      const torso = new THREE.Mesh(new THREE.DodecahedronGeometry(1.35, 0), createToonMaterial(0x3b2626));
      torso.position.y = 1.9;
      torso.castShadow = true;
      group.add(torso);
      const core = new THREE.Mesh(
        new THREE.OctahedronGeometry(0.62),
        createToonMaterial(0xff6b3d, { emissive: 0xd93818, emissiveIntensity: 0.9 })
      );
      core.position.set(0, 1.95, 0.9);
      group.add(core);
      const head = new THREE.Mesh(new THREE.BoxGeometry(0.85, 0.65, 0.85), createToonMaterial(0x4d2f2e));
      head.position.y = 3.15;
      group.add(head);
    } else if (kind === 'fiend') {
      name = 'Abyssal Flame Fiend';
      realmLabel = 'Golden Core Demon';
      maxHp = 290;
      attack = 32;
      speed = 7.2;
      aggroRadius = 28;
      attackRange = 16.0;
      cultivationReward = 115;
      stoneReward = 35;
      herbDrop = 'crimson_flame';
      barY = 3.6;

      const body = new THREE.Mesh(new THREE.OctahedronGeometry(0.95), createToonMaterial(0x521d20));
      body.position.y = 2.2;
      body.castShadow = true;
      group.add(body);
      const wingMat = createToonMaterial(0xe05834, { emissive: 0xa82a10, emissiveIntensity: 0.6 });
      const leftWing = new THREE.Mesh(new THREE.ConeGeometry(0.55, 1.9, 4), wingMat);
      leftWing.rotation.z = 1.1;
      leftWing.position.set(-1.15, 2.35, -0.2);
      group.add(leftWing);
      const rightWing = new THREE.Mesh(new THREE.ConeGeometry(0.55, 1.9, 4), wingMat);
      rightWing.rotation.z = -1.1;
      rightWing.position.set(1.15, 2.35, -0.2);
      group.add(rightWing);
    } else if (kind === 'demon_lord') {
      name = 'Heavenly Demon Lord';
      realmLabel = 'Nascent Soul World Boss';
      maxHp = 1150;
      attack = 46;
      speed = 6.4;
      aggroRadius = 36;
      attackRange = 18.0;
      cultivationReward = 440;
      stoneReward = 120;
      herbDrop = 'starlight_core';
      barY = 5.6;
      isBoss = true;

      const cloak = new THREE.Mesh(new THREE.ConeGeometry(1.45, 3.6, 8), createToonMaterial(0x2a1418));
      cloak.position.y = 1.85;
      cloak.castShadow = true;
      group.add(cloak);
      const chest = new THREE.Mesh(
        new THREE.OctahedronGeometry(1.0),
        createToonMaterial(0xff5e36, { emissive: 0xc92a0e, emissiveIntensity: 0.85 })
      );
      chest.position.y = 2.8;
      group.add(chest);
      const hornMat = createToonMaterial(0xebc067);
      for (const s of [-1, 1]) {
        const horn = new THREE.Mesh(new THREE.ConeGeometry(0.24, 1.35, 6), hornMat);
        horn.position.set(s * 0.65, 4.2, 0);
        horn.rotation.z = -s * 0.45;
        group.add(horn);
      }
      const ring = new THREE.Mesh(
        new THREE.TorusGeometry(2.1, 0.14, 8, 20),
        new THREE.MeshBasicMaterial({ color: 0xff6e3b })
      );
      ring.position.y = 3.0;
      group.add(ring);
    } else {
      name = 'Ancient Sword Remnant';
      realmLabel = 'Golden Core Sovereign';
      maxHp = 760;
      attack = 36;
      speed = 7.8;
      aggroRadius = 36;
      attackRange = 16.0;
      cultivationReward = 310;
      stoneReward = 85;
      herbDrop = 'starlight_core';
      barY = 4.8;
      isBoss = true;

      const armor = new THREE.Mesh(new THREE.ConeGeometry(1.15, 3.0, 8), createToonMaterial(0x2d4354));
      armor.position.y = 1.8;
      armor.castShadow = true;
      group.add(armor);
      const chest = new THREE.Mesh(
        new THREE.OctahedronGeometry(0.85),
        createToonMaterial(0x7be8ff, { emissive: 0x32a6cc, emissiveIntensity: 0.8 })
      );
      chest.position.y = 2.6;
      group.add(chest);
      const crown = new THREE.Mesh(
        new THREE.TorusGeometry(0.65, 0.1, 8, 18),
        createToonMaterial(0xf0c75e, { emissive: 0x996d1a, emissiveIntensity: 0.5 })
      );
      crown.rotation.x = Math.PI / 2;
      crown.position.y = 3.8;
      group.add(crown);
      const bladeMat = createToonMaterial(0x88f0ff, { emissive: 0x38b6d9, emissiveIntensity: 0.75 });
      for (let i = 0; i < 4; i++) {
        const ang = (i / 4) * Math.PI * 2;
        const blade = new THREE.Mesh(new THREE.BoxGeometry(0.18, 2.2, 0.06), bladeMat);
        blade.position.set(Math.cos(ang) * 2.1, 2.4, Math.sin(ang) * 2.1);
        group.add(blade);
      }
    }

    const hpBarBg = new THREE.Mesh(
      new THREE.PlaneGeometry(1.7, 0.18),
      new THREE.MeshBasicMaterial({ color: 0x111618, side: THREE.DoubleSide })
    );
    hpBarBg.position.y = barY;
    hpBarBg.visible = !isBoss;
    group.add(hpBarBg);

    const hpBarFill = new THREE.Mesh(
      new THREE.PlaneGeometry(1.62, 0.11),
      new THREE.MeshBasicMaterial({ color: 0xe36a5b, side: THREE.DoubleSide })
    );
    hpBarFill.position.set(0, barY, 0.02);
    hpBarFill.visible = !isBoss;
    group.add(hpBarFill);

    this.scene.add(group);

    const enemy: EnemyEntity = {
      id: this.nextEnemyId++,
      kind,
      name,
      realmLabel,
      mesh: group,
      hpBarBg,
      hpBarFill,
      position: pos.clone(),
      homePos: pos.clone(),
      velocity: new THREE.Vector3(),
      hp: maxHp,
      maxHp,
      attack,
      speed,
      aggroRadius,
      attackRange,
      attackCooldown: 1.2 + Math.random() * 0.8,
      hitFlashTimer: 0,
      stunTimer: 0,
      slowTimer: 0,
      burnTimer: 0,
      burnTickTimer: 0,
      burnDps: 0,
      cultivationReward,
      stoneReward,
      herbDrop,
      inSecretRealm,
      isBoss,
      alive: true,
      respawnTimer: 0,
    };
    this.enemies.push(enemy);
    return enemy;
  }

  public getActiveBoss(player: CultivatorPlayer): EnemyEntity | null {
    for (const e of this.enemies) {
      if (!e.alive || !e.isBoss || e.inSecretRealm !== player.inSecretRealm) continue;
      if (e.inSecretRealm || e.position.distanceTo(player.position) < 42) {
        return e;
      }
    }
    return null;
  }

  public performBasicAttack(player: CultivatorPlayer): void {
    if (this.skillCooldowns.basic > 0) return;

    this.comboStep = this.comboResetTimer > 0 ? (this.comboStep + 1) % 3 : 0;
    this.comboResetTimer = 1.15;
    this.skillCooldowns.basic = (this.comboStep === 2 ? 0.44 : this.maxCooldowns.basic) * player.dao.cooldownMult;

    player.triggerSwingAnim(this.comboStep);
    this.sound.playSwordSwing(this.comboStep);

    const fwd = player.getForwardVector();
    const origin = player.position.clone().add(new THREE.Vector3(0, 1.2, 0));

    const arcColor = this.comboStep === 2 ? 0xf2c96b : player.dao.accentColor;
    const arcRadius = (this.comboStep === 2 ? 3.8 : 2.8) * (player.daoId === 'space' ? 1.18 : 1.0);
    const arcGeo = new THREE.RingGeometry(arcRadius * 0.55, arcRadius, 18, 1, -Math.PI * 0.45, Math.PI * 0.9);
    arcGeo.rotateX(-Math.PI / 2);
    const arcMat = new THREE.MeshBasicMaterial({
      color: arcColor,
      side: THREE.DoubleSide,
      transparent: true,
      opacity: 0.88,
    });
    const arcMesh = new THREE.Mesh(arcGeo, arcMat);
    arcMesh.position.copy(origin).addScaledVector(fwd, 1.0);
    arcMesh.rotation.y = Math.atan2(fwd.x, fwd.z) - Math.PI / 2;
    if (this.comboStep === 1) arcMesh.rotation.z = 0.38;
    this.scene.add(arcMesh);

    if (this.comboStep === 2) {
      this.vfxSys.addShake(0.18);
      this.vfxSys.spawnShockRing(origin, arcColor, 0.8, 4.8, 0.28);
    }

    this.vfx.push({
      mesh: arcMesh,
      life: 0.24,
      maxLife: 0.24,
      disposeOnEnd: true,
      update: (t) => {
        arcMesh.scale.setScalar(0.85 + t * 0.5);
        arcMat.opacity = 0.88 * (1 - t);
      },
    });

    const dmgMult = this.comboStep === 2 ? 1.55 : this.comboStep === 1 ? 1.15 : 1.0;
    const reach = (this.comboStep === 2 ? 5.4 : 4.4) * (player.daoId === 'space' ? 1.18 : 1.0);

    for (const enemy of this.enemies) {
      if (!enemy.alive || enemy.inSecretRealm !== player.inSecretRealm) continue;
      const toEnemy = enemy.position.clone().sub(player.position);
      if (toEnemy.length() > reach) continue;

      if (this.comboStep < 2) {
        const horiz = new THREE.Vector3(toEnemy.x, 0, toEnemy.z).normalize();
        if (horiz.dot(fwd) < 0.08) continue;
      }

      const dmg = Math.round(player.attackPower * dmgMult * (0.92 + Math.random() * 0.16));
      this.damageEnemy(
        enemy,
        dmg,
        player,
        this.comboStep === 2,
        toEnemy.normalize().multiplyScalar(this.comboStep === 2 ? 9 : 4)
      );
      player.qi = Math.min(player.maxQi, player.qi + 6);

      // Dao passive procs on sword hit
      if (player.daoId === 'life') {
        const heal = Math.max(2, Math.round(dmg * 0.1));
        player.hp = Math.min(player.maxHp, player.hp + heal);
      } else if (player.daoId === 'time') {
        enemy.slowTimer = Math.max(enemy.slowTimer, 3.0);
      } else if (player.daoId === 'thunder' && Math.random() < 0.25) {
        this.spawnLightningVfx(enemy.position.clone(), 0xa8e8ff);
        this.damageEnemy(enemy, Math.round(player.attackPower * 0.65), player, true);
      }
    }
  }

  // Dynamic Signature Dao Art (Slot 7 / LB+A)
  public castDaoSignature(player: CultivatorPlayer): boolean {
    const dao = player.dao;
    if (this.skillCooldowns.dao_art > 0 || player.qi < dao.signatureCost) return false;
    player.qi -= dao.signatureCost;
    this.skillCooldowns.dao_art = dao.signatureCooldown * dao.cooldownMult;
    player.triggerSwingAnim(2);
    this.vfxSys.addShake(0.32);

    const fwd = player.getForwardVector();
    const origin = player.position.clone().add(new THREE.Vector3(0, 1.4, 0));

    switch (player.daoId) {
      case 'space': {
        // Dimensional Sever (空间裂斩) — Spatial Rift that pulls foes inward & implodes!
        this.sound.playQiSkill(820);
        const center = player.position.clone().addScaledVector(fwd, 9.5);
        center.y = getTerrainHeight(center.x, center.z, player.inSecretRealm) + 2.2;

        const g = new THREE.Group();
        g.position.copy(center);
        const outer = new THREE.Mesh(
          new THREE.TorusGeometry(2.6, 0.18, 8, 28),
          new THREE.MeshBasicMaterial({ color: 0x7ae8ff })
        );
        g.add(outer);
        const core = new THREE.Mesh(
          new THREE.OctahedronGeometry(1.15),
          new THREE.MeshBasicMaterial({ color: 0x102030, wireframe: true })
        );
        g.add(core);
        const inner = new THREE.Mesh(
          new THREE.CircleGeometry(2.3, 24),
          new THREE.MeshBasicMaterial({ color: 0x3a9ec9, transparent: true, opacity: 0.45, side: THREE.DoubleSide })
        );
        g.add(inner);
        this.scene.add(g);

        this.vfxSys.spawnShockRing(center, 0x7ae8ff, 0.8, 9.0, 0.45);
        this.vfxSys.spawnBurst(center, 0xc2f6ff, 22, 10, 1.1, 0);
        this.rifts.push({ center, radius: 11.5, life: 3.4, tickTimer: 0.15, mesh: g });
        this.callbacks.onLog('Tore open a Spatial Rift (空间裂斩)! Foes are dragged into the void.', 'gold');
        break;
      }

      case 'time': {
        // River of Time (时间长河) — Freezes enemies & projectiles for 4.5s + Rewinds HP!
        this.sound.playBreakthrough();
        this.timeStopTimer = 4.5;

        const missingHp = player.maxHp - player.hp;
        const heal = Math.round(missingHp * 0.45 + player.maxHp * 0.15);
        player.hp = Math.min(player.maxHp, player.hp + heal);
        this.callbacks.onFloatingText(origin.clone().add(new THREE.Vector3(0, 1.4, 0)), `Rewind +${heal}`, 'heal');

        if (this.chronoMesh) this.scene.remove(this.chronoMesh);
        const cg = new THREE.Group();
        const r1 = new THREE.Mesh(
          new THREE.RingGeometry(11.5, 12.2, 36),
          new THREE.MeshBasicMaterial({ color: 0xf5d678, side: THREE.DoubleSide, transparent: true, opacity: 0.72 })
        );
        r1.rotation.x = -Math.PI / 2;
        cg.add(r1);
        const r2 = new THREE.Mesh(
          new THREE.RingGeometry(6.0, 6.4, 24),
          new THREE.MeshBasicMaterial({ color: 0xfff0b3, side: THREE.DoubleSide, transparent: true, opacity: 0.65 })
        );
        r2.rotation.x = -Math.PI / 2;
        cg.add(r2);
        // Clock hand
        const hand = new THREE.Mesh(
          new THREE.BoxGeometry(0.28, 0.08, 11.5),
          new THREE.MeshBasicMaterial({ color: 0xf5d678 })
        );
        hand.position.y = 0.08;
        cg.add(hand);
        cg.position.set(player.position.x, player.position.y + 0.25, player.position.z);
        this.scene.add(cg);
        this.chronoMesh = cg;

        this.vfxSys.spawnShockRing(player.position.clone().add(new THREE.Vector3(0, 0.5, 0)), 0xf5d678, 1.0, 15.0, 0.55);
        this.vfxSys.spawnBurst(origin, 0xfff0b3, 24, 9, 1.1, 0);
        this.callbacks.onLog('River of Time (时间长河)! All foes & projectiles frozen in Chrono Stasis.', 'gold');
        break;
      }

      case 'reincarnation': {
        // Wheel of Six Paths (六道轮回) — Golden 6-spoked wheel hovering overhead
        this.sound.playBreakthrough();
        const wg = new THREE.Group();
        const rim = new THREE.Mesh(
          new THREE.TorusGeometry(3.2, 0.16, 8, 30),
          new THREE.MeshBasicMaterial({ color: 0xf5cc62 })
        );
        rim.rotation.x = Math.PI / 2;
        wg.add(rim);
        for (let i = 0; i < 6; i++) {
          const ang = (i / 6) * Math.PI * 2;
          const spoke = new THREE.Mesh(
            new THREE.BoxGeometry(0.14, 0.14, 6.2),
            new THREE.MeshBasicMaterial({ color: 0xffe2a3 })
          );
          spoke.rotation.y = ang;
          wg.add(spoke);
        }
        wg.position.set(player.position.x, player.position.y + 5.2, player.position.z);
        this.scene.add(wg);
        this.wheels.push({ life: 6.0, tickTimer: 0.2, mesh: wg });
        this.vfxSys.spawnShockRing(origin, 0xf5cc62, 0.8, 9.0, 0.45);
        this.callbacks.onLog('Manifested the Wheel of Six Paths (六道轮回)!', 'gold');
        break;
      }

      case 'life': {
        // Samsara Bloom (生死轮转) — Life drain AoE -> massive heal & shield
        this.sound.playChime(4);
        this.vfxSys.spawnShockRing(player.position.clone().add(new THREE.Vector3(0, 0.5, 0)), 0x7ae69e, 0.8, 13.0, 0.5);
        this.vfxSys.spawnBurst(origin, 0xb8f7cc, 24, 9, 1.1, 0);
        let totalDrained = 0;
        for (const enemy of this.enemies) {
          if (!enemy.alive || enemy.inSecretRealm !== player.inSecretRealm) continue;
          if (enemy.position.distanceTo(player.position) < 13.5) {
            const dmg = Math.round(player.attackPower * 2.1 * dao.skillMult);
            this.damageEnemy(enemy, dmg, player, true);
            totalDrained += dmg;
          }
        }
        const healAmt = Math.round(player.maxHp * 0.28 + totalDrained * 0.25);
        player.hp = Math.min(player.maxHp, player.hp + healAmt);
        player.grantShield(Math.round(player.maxHp * 0.35), 8.0);
        this.callbacks.onFloatingText(origin.clone().add(new THREE.Vector3(0, 1.3, 0)), `+${healAmt} Life`, 'heal');
        this.callbacks.onLog('Samsara Bloom (生死轮转) siphoned vitality into your meridians!', 'gold');
        break;
      }

      case 'truth_illusion': {
        // False Becomes True (以假乱真) — Summons 2 orbiting Sword Clones!
        this.sound.playQiSkill(680);
        for (let c = 0; c < 2; c++) {
          const cg = new THREE.Group();
          const ghostMat = new THREE.MeshBasicMaterial({
            color: 0x9ce3d5,
            transparent: true,
            opacity: 0.62,
          });
          const body = new THREE.Mesh(new THREE.ConeGeometry(0.5, 1.75, 8), ghostMat);
          body.position.y = 0.9;
          cg.add(body);
          const head = new THREE.Mesh(new THREE.SphereGeometry(0.25, 8, 8), ghostMat);
          head.position.y = 1.9;
          cg.add(head);
          const blade = new THREE.Mesh(this.geoBlade, this.matCyan);
          blade.position.set(0.45, 1.3, 0.4);
          cg.add(blade);
          this.scene.add(cg);
          this.clones.push({ angleOffset: c * Math.PI, life: 8.0, fireTimer: 0.35 + c * 0.35, mesh: cg });
        }
        this.vfxSys.spawnBurst(origin, 0x9ce3d5, 22, 8, 1.0, 0);
        this.callbacks.onLog('False Becomes True (以假乱真)! 2 Celestial Sword Clones manifested.', 'gold');
        break;
      }

      case 'sword': {
        // Heaven-Splitting Slash (斩天一剑)
        this.sound.playQiSkill(620);
        const giant = new THREE.Mesh(this.geoGiantCrescent, this.matGold);
        giant.rotation.x = Math.PI / 2;
        giant.rotation.z = Math.atan2(fwd.x, fwd.z) - Math.PI * 0.9;
        giant.position.copy(origin).addScaledVector(fwd, 2.0);
        this.scene.add(giant);
        this.projectiles.push({
          mesh: giant,
          position: giant.position.clone(),
          velocity: fwd.clone().multiplyScalar(36),
          fromPlayer: true,
          damage: Math.round(player.attackPower * 3.4 * dao.skillMult),
          radius: 4.2,
          life: 1.6,
          pierce: true,
          homingTarget: null,
          hitIds: new Set(),
        });
        this.vfxSys.spawnBurst(origin, 0xf2cd6d, 20, 10, 1.1, 0);
        break;
      }

      case 'thunder': {
        // Heavenly Wrath Storm (九霄神雷) — 5 lightning strikes!
        this.sound.playThunder();
        const targets = this.enemies
          .filter((e) => e.alive && e.inSecretRealm === player.inSecretRealm && e.position.distanceTo(player.position) < 30)
          .slice(0, 5);
        for (let i = 0; i < 5; i++) {
          const target = targets[i % (targets.length || 1)];
          const pos = target
            ? target.position.clone()
            : player.position.clone().add(new THREE.Vector3(Math.cos(i * 1.25) * 9, 0, Math.sin(i * 1.25) * 9));
          pos.y = getTerrainHeight(pos.x, pos.z, player.inSecretRealm);
          this.spawnLightningVfx(pos, 0xa8e8ff);
          for (const e of this.enemies) {
            if (!e.alive || e.inSecretRealm !== player.inSecretRealm) continue;
            if (e.position.distanceTo(pos) < 5.5) {
              e.stunTimer = 1.6;
              this.damageEnemy(e, Math.round(player.attackPower * 1.85 * dao.skillMult), player, true);
            }
          }
        }
        break;
      }

      case 'flame': {
        // Solar Nirvana (焚天烈阳)
        this.sound.playThunder();
        this.vfxSys.spawnShockRing(player.position.clone().add(new THREE.Vector3(0, 0.7, 0)), 0xff7b42, 0.9, 14.5, 0.5);
        this.vfxSys.spawnBurst(origin, 0xffa066, 32, 12, 1.35, -3);
        for (const e of this.enemies) {
          if (!e.alive || e.inSecretRealm !== player.inSecretRealm) continue;
          const delta = e.position.clone().sub(player.position);
          if (delta.length() < 13.5) {
            this.damageEnemy(
              e,
              Math.round(player.attackPower * 3.1 * dao.skillMult),
              player,
              true,
              delta.normalize().multiplyScalar(15),
              true
            );
          }
        }
        break;
      }
    }
    return true;
  }

  public castSwordQiSlash(player: CultivatorPlayer): boolean {
    if (this.skillCooldowns.slash > 0 || player.qi < 14) return false;
    player.qi -= 14;
    this.skillCooldowns.slash = this.maxCooldowns.slash * player.dao.cooldownMult;
    player.triggerSwingAnim(2);
    this.sound.playQiSkill(580);

    const fwd = player.getForwardVector();
    const crescent = new THREE.Mesh(this.geoCrescent, this.matCyan);
    crescent.rotation.x = Math.PI / 2;
    crescent.rotation.z = Math.atan2(fwd.x, fwd.z) - Math.PI * 0.9;
    const startPos = player.position.clone().add(new THREE.Vector3(0, 1.35, 0)).addScaledVector(fwd, 1.4);
    crescent.position.copy(startPos);
    this.scene.add(crescent);

    this.projectiles.push({
      mesh: crescent,
      position: startPos,
      velocity: fwd.clone().multiplyScalar(34),
      fromPlayer: true,
      damage: Math.round(player.attackPower * 2.0 * player.dao.skillMult),
      radius: 2.2,
      life: 1.45,
      pierce: true,
      homingTarget: null,
      hitIds: new Set(),
    });
    return true;
  }

  public castMyriadSwords(player: CultivatorPlayer): boolean {
    if (this.skillCooldowns.myriad > 0 || player.qi < 28) return false;
    player.qi -= 28;
    this.skillCooldowns.myriad = this.maxCooldowns.myriad * player.dao.cooldownMult;
    this.sound.playQiSkill(740);

    const count = player.stage.myriadCount;
    const fwd = player.getForwardVector();
    const candidates = this.enemies
      .filter((e) => e.alive && e.inSecretRealm === player.inSecretRealm && e.position.distanceTo(player.position) < 36)
      .sort((a, b) => a.position.distanceTo(player.position) - b.position.distanceTo(player.position));

    for (let i = 0; i < count; i++) {
      const ang = (i / (count - 1 || 1) - 0.5) * Math.PI * 0.95;
      const offset = new THREE.Vector3(
        Math.sin(player.facingYaw + ang) * 2.3,
        2.2 + Math.sin(i * 1.3) * 0.65,
        Math.cos(player.facingYaw + ang) * 2.3
      );
      const startPos = player.position.clone().add(offset);

      const blade = new THREE.Mesh(this.geoBlade, i % 2 === 0 ? this.matCyan : this.matGold);
      blade.rotation.x = Math.PI / 2;
      blade.position.copy(startPos);
      this.scene.add(blade);

      const target = candidates.length > 0 ? candidates[i % candidates.length] : null;
      const initDir = target
        ? target.position.clone().add(new THREE.Vector3(0, 1.2, 0)).sub(startPos).normalize()
        : fwd.clone();

      this.projectiles.push({
        mesh: blade,
        position: startPos,
        velocity: initDir.multiplyScalar(28 + (i % 3) * 2),
        fromPlayer: true,
        damage: Math.round(player.attackPower * 0.72 * player.dao.skillMult),
        radius: 1.25,
        life: 1.9,
        pierce: false,
        homingTarget: target,
        hitIds: new Set(),
      });
    }
    return true;
  }

  public castLotusBarrier(player: CultivatorPlayer): boolean {
    if (this.skillCooldowns.lotus > 0 || player.qi < 22) return false;
    player.qi -= 22;
    this.skillCooldowns.lotus = this.maxCooldowns.lotus * player.dao.cooldownMult;
    this.sound.playChime(3);

    const shieldAmt = Math.round(player.maxHp * 0.45);
    player.grantShield(shieldAmt, 8.0);
    this.callbacks.onFloatingText(
      player.position.clone().add(new THREE.Vector3(0, 2.5, 0)),
      `+${Math.round(shieldAmt * player.dao.shieldMult)} Shield`,
      'qi'
    );

    this.vfxSys.spawnShockRing(player.position.clone().add(new THREE.Vector3(0, 0.6, 0)), 0x62f2d1, 0.8, 10.0, 0.45);

    for (const enemy of this.enemies) {
      if (!enemy.alive || enemy.inSecretRealm !== player.inSecretRealm) continue;
      const delta = enemy.position.clone().sub(player.position);
      if (delta.length() < 9.5) {
        this.damageEnemy(
          enemy,
          Math.round(player.attackPower * 1.15 * player.dao.skillMult),
          player,
          false,
          delta.normalize().multiplyScalar(14)
        );
      }
    }
    for (const proj of this.projectiles) {
      if (!proj.fromPlayer && proj.position.distanceTo(player.position) < 10.5) {
        proj.life = 0;
      }
    }
    return true;
  }

  public castThunderPalm(player: CultivatorPlayer): boolean {
    if (this.skillCooldowns.thunder > 0 || player.qi < 36) return false;
    player.qi -= 36;
    this.skillCooldowns.thunder = this.maxCooldowns.thunder * player.dao.cooldownMult;
    this.sound.playThunder();
    this.vfxSys.addShake(0.3);

    const nearest = this.enemies
      .filter((e) => e.alive && e.inSecretRealm === player.inSecretRealm && e.position.distanceTo(player.position) < 30)
      .sort((a, b) => a.position.distanceTo(player.position) - b.position.distanceTo(player.position))[0];

    const strikePos = nearest
      ? nearest.position.clone()
      : player.position.clone().addScaledVector(player.getForwardVector(), 10);
    strikePos.y = getTerrainHeight(strikePos.x, strikePos.z, player.inSecretRealm);

    this.spawnLightningVfx(strikePos, 0x9ce8ff);

    for (const enemy of this.enemies) {
      if (!enemy.alive || enemy.inSecretRealm !== player.inSecretRealm) continue;
      if (enemy.position.distanceTo(strikePos) < 7.2) {
        enemy.stunTimer = 1.8;
        this.damageEnemy(enemy, Math.round(player.attackPower * 2.9 * player.dao.skillMult), player, true);
      }
    }
    return true;
  }

  public castPhoenixWave(player: CultivatorPlayer): boolean {
    if (this.skillCooldowns.phoenix > 0 || player.qi < 32) return false;
    player.qi -= 32;
    this.skillCooldowns.phoenix = this.maxCooldowns.phoenix * player.dao.cooldownMult;
    player.triggerSwingAnim(2);
    this.sound.playQiSkill(460);

    const fwd = player.getForwardVector();
    const baseYaw = Math.atan2(fwd.x, fwd.z);
    const startBase = player.position.clone().add(new THREE.Vector3(0, 1.4, 0));

    for (let i = -2; i <= 2; i++) {
      const ang = baseYaw + i * 0.2;
      const dir = new THREE.Vector3(Math.sin(ang), 0, Math.cos(ang)).normalize();
      const feather = new THREE.Mesh(this.geoFeather, this.matFlame);
      feather.position.copy(startBase).addScaledVector(dir, 1.2);
      feather.lookAt(feather.position.clone().add(dir));
      feather.rotateX(Math.PI / 2);
      this.scene.add(feather);

      this.projectiles.push({
        mesh: feather,
        position: feather.position.clone(),
        velocity: dir.multiplyScalar(27),
        fromPlayer: true,
        damage: Math.round(player.attackPower * 1.45 * player.dao.skillMult),
        radius: 1.75,
        life: 1.35,
        pierce: true,
        applyBurn: true,
        homingTarget: null,
        hitIds: new Set(),
      });
    }
    return true;
  }

  public castSwordDomain(player: CultivatorPlayer): boolean {
    if (this.skillCooldowns.domain > 0 || player.qi < 48) return false;
    player.qi -= 48;
    this.skillCooldowns.domain = this.maxCooldowns.domain * player.dao.cooldownMult;
    this.sound.playBreakthrough();
    this.vfxSys.addShake(0.26);

    const center = player.position.clone();
    center.y = getTerrainHeight(center.x, center.z, player.inSecretRealm) + 0.22;

    const g = new THREE.Group();
    g.position.copy(center);

    const outer = new THREE.Mesh(
      new THREE.RingGeometry(11.8, 12.8, 36),
      new THREE.MeshBasicMaterial({ color: player.dao.accentColor, side: THREE.DoubleSide, transparent: true, opacity: 0.75 })
    );
    outer.rotation.x = -Math.PI / 2;
    g.add(outer);

    const inner = new THREE.Mesh(
      new THREE.RingGeometry(5.2, 5.8, 24),
      new THREE.MeshBasicMaterial({ color: 0xf2c96b, side: THREE.DoubleSide, transparent: true, opacity: 0.6 })
    );
    inner.rotation.x = -Math.PI / 2;
    g.add(inner);

    for (let i = 0; i < 6; i++) {
      const a = (i / 6) * Math.PI * 2;
      const blade = new THREE.Mesh(this.geoBlade, this.matCyan);
      blade.position.set(Math.cos(a) * 11.5, 4.5, Math.sin(a) * 11.5);
      blade.rotation.x = Math.PI;
      blade.scale.setScalar(1.8);
      g.add(blade);
    }

    this.scene.add(g);
    this.domains.push({ center, radius: 12.8, life: 6.2, tickTimer: 0.2, mesh: g });
    this.callbacks.onLog('Unfolded Spatial Sword Domain (太虚剑域)!', 'gold');
    return true;
  }

  public spawnLightningVfx(pos: THREE.Vector3, color = 0x9ce8ff): void {
    const group = new THREE.Group();
    const boltMat = new THREE.MeshBasicMaterial({ color, transparent: true, opacity: 0.95 });

    let curY = pos.y + 34;
    let curX = pos.x;
    let curZ = pos.z;
    for (let i = 0; i < 6; i++) {
      const nextY = curY - 34 / 6;
      const nextX = i === 5 ? pos.x : pos.x + (Math.random() - 0.5) * 3.2;
      const nextZ = i === 5 ? pos.z : pos.z + (Math.random() - 0.5) * 3.2;
      const seg = new THREE.Mesh(this.geoBoltSeg, boltMat);
      seg.position.set((curX + nextX) / 2, (curY + nextY) / 2, (curZ + nextZ) / 2);
      seg.lookAt(nextX, nextY, nextZ);
      seg.rotateX(Math.PI / 2);
      group.add(seg);
      curX = nextX;
      curY = nextY;
      curZ = nextZ;
    }

    const blastMat = new THREE.MeshBasicMaterial({ color, side: THREE.DoubleSide, transparent: true, opacity: 0.85 });
    const blast = new THREE.Mesh(this.geoBlastRing, blastMat);
    blast.position.set(pos.x, pos.y + 0.2, pos.z);
    group.add(blast);

    this.scene.add(group);
    this.vfxSys.spawnBurst(pos.clone().add(new THREE.Vector3(0, 0.8, 0)), color, 16, 10, 1.0, -8);

    this.vfx.push({
      mesh: group,
      life: 0.42,
      maxLife: 0.42,
      update: (t) => {
        boltMat.opacity = 0.95 * (1 - t);
        blastMat.opacity = 0.85 * (1 - t);
        blast.scale.setScalar(1 + t * 0.6);
      },
    });
  }

  private damageEnemy(
    enemy: EnemyEntity,
    amount: number,
    player: CultivatorPlayer,
    isCrit: boolean,
    knockback?: THREE.Vector3,
    forceBurn = false
  ): void {
    if (!enemy.alive) return;
    enemy.hp = Math.max(0, enemy.hp - amount);
    enemy.hitFlashTimer = 0.14;
    if (knockback && !enemy.isBoss) {
      enemy.velocity.add(knockback);
    }

    if (forceBurn || player.daoId === 'flame') {
      enemy.burnTimer = 4.0;
      enemy.burnDps = Math.max(enemy.burnDps, Math.round(player.attackPower * 0.35));
    }

    this.sound.playHit(isCrit);
    this.vfxSys.spawnBurst(
      enemy.position.clone().add(new THREE.Vector3(0, 1.4, 0)),
      isCrit ? 0xf5d678 : player.dao.accentColor,
      isCrit ? 12 : 7,
      7.5,
      isCrit ? 1.05 : 0.78
    );

    this.callbacks.onFloatingText(
      enemy.position.clone().add(new THREE.Vector3(0, 2.2, 0)),
      isCrit ? `${amount}!` : `${amount}`,
      isCrit ? 'crit' : 'dmg'
    );

    if (enemy.hp <= 0) {
      enemy.alive = false;
      enemy.mesh.visible = false;
      enemy.respawnTimer = enemy.isBoss ? 50 : 22;

      player.enemiesDefeated++;
      player.spiritStones += enemy.stoneReward;
      player.addCultivation(enemy.cultivationReward);
      if (enemy.herbDrop) {
        player.inventory[enemy.herbDrop] = (player.inventory[enemy.herbDrop] ?? 0) + 1;
      }
      if (enemy.kind === 'boss') player.bossDefeated = true;
      if (enemy.kind === 'demon_lord') player.demonLordDefeated = true;
      this.vfxSys.spawnBurst(enemy.position.clone().add(new THREE.Vector3(0, 1.5, 0)), 0xf2c96b, 20, 9, 1.2);
      this.callbacks.onEnemyDefeated(enemy);
    }
  }

  public update(dt: number, elapsed: number, player: CultivatorPlayer, camera: THREE.Camera): void {
    for (const key of Object.keys(this.skillCooldowns)) {
      if (this.skillCooldowns[key] > 0) {
        this.skillCooldowns[key] = Math.max(0, this.skillCooldowns[key] - dt);
      }
    }
    if (this.comboResetTimer > 0) this.comboResetTimer = Math.max(0, this.comboResetTimer - dt);

    // River of Time (Chrono Stasis) timer & echo shatter
    const timeFrozen = this.timeStopTimer > 0;
    if (this.timeStopTimer > 0) {
      this.timeStopTimer -= dt;
      if (this.chronoMesh) {
        this.chronoMesh.position.set(player.position.x, player.position.y + 0.25, player.position.z);
        this.chronoMesh.rotation.y = elapsed * 0.65;
      }
      if (this.timeStopTimer <= 0) {
        if (this.chronoMesh) {
          this.scene.remove(this.chronoMesh);
          this.chronoMesh = null;
        }
        // Temporal Shatter burst on nearby enemies when Time resumes!
        this.vfxSys.spawnShockRing(player.position.clone().add(new THREE.Vector3(0, 0.8, 0)), 0xf5d678, 1.0, 15.0, 0.45);
        for (const e of this.enemies) {
          if (!e.alive || e.inSecretRealm !== player.inSecretRealm) continue;
          if (e.position.distanceTo(player.position) < 22) {
            this.damageEnemy(e, Math.round(player.attackPower * 2.1), player, true);
          }
        }
      }
    }

    // Update Spatial Rifts (Space Dao)
    for (let i = this.rifts.length - 1; i >= 0; i--) {
      const rift = this.rifts[i];
      rift.life -= dt;
      rift.mesh.rotation.z += dt * 3.5;
      rift.mesh.rotation.y += dt * 1.4;
      if (rift.life <= 0) {
        // Implosion burst
        this.vfxSys.spawnShockRing(rift.center, 0x7ae8ff, 0.8, 11.5, 0.45);
        this.vfxSys.spawnBurst(rift.center, 0xc2f6ff, 24, 12, 1.2, 0);
        this.vfxSys.addShake(0.28);
        for (const e of this.enemies) {
          if (!e.alive || e.inSecretRealm !== player.inSecretRealm) continue;
          if (e.position.distanceTo(rift.center) < rift.radius) {
            this.damageEnemy(e, Math.round(player.attackPower * 2.4 * player.dao.skillMult), player, true);
          }
        }
        this.scene.remove(rift.mesh);
        this.rifts.splice(i, 1);
        continue;
      }
      // Pull enemies inward + slice periodically
      rift.tickTimer -= dt;
      for (const e of this.enemies) {
        if (!e.alive || e.inSecretRealm !== player.inSecretRealm) continue;
        const toRift = rift.center.clone().sub(e.position);
        const dist = toRift.length();
        if (dist < rift.radius && dist > 1.5 && !e.isBoss) {
          e.position.addScaledVector(toRift.normalize(), dt * 7.5);
        }
        if (rift.tickTimer <= 0 && dist < rift.radius) {
          this.damageEnemy(e, Math.round(player.attackPower * 0.72), player, false);
        }
      }
      if (rift.tickTimer <= 0) rift.tickTimer = 0.55;
    }

    // Update Six-Paths Samsara Wheels (Reincarnation Dao)
    for (let i = this.wheels.length - 1; i >= 0; i--) {
      const w = this.wheels[i];
      w.life -= dt;
      w.mesh.position.set(player.position.x, player.position.y + 5.2, player.position.z);
      w.mesh.rotation.y += dt * 1.8;
      if (w.life <= 0) {
        this.scene.remove(w.mesh);
        this.wheels.splice(i, 1);
        continue;
      }
      w.tickTimer -= dt;
      if (w.tickTimer <= 0) {
        w.tickTimer = 0.75;
        const target = this.enemies
          .filter((e) => e.alive && e.inSecretRealm === player.inSecretRealm && e.position.distanceTo(player.position) < 22)
          .sort((a, b) => a.position.distanceTo(player.position) - b.position.distanceTo(player.position))[0];
        if (target) {
          this.spawnLightningVfx(target.position.clone(), 0xf5cc62);
          this.damageEnemy(target, Math.round(player.attackPower * 1.25 * player.dao.skillMult), player, true);
        }
      }
    }

    // Update Mirage Clones (True & False Dao)
    for (let i = this.clones.length - 1; i >= 0; i--) {
      const cl = this.clones[i];
      cl.life -= dt;
      if (cl.life <= 0) {
        this.scene.remove(cl.mesh);
        this.clones.splice(i, 1);
        continue;
      }
      const ang = elapsed * 1.9 + cl.angleOffset;
      cl.mesh.position.set(
        player.position.x + Math.cos(ang) * 3.0,
        player.position.y + 0.25,
        player.position.z + Math.sin(ang) * 3.0
      );
      cl.mesh.rotation.y = player.facingYaw;

      cl.fireTimer -= dt;
      if (cl.fireTimer <= 0) {
        cl.fireTimer = 0.7;
        const target = this.enemies
          .filter((e) => e.alive && e.inSecretRealm === player.inSecretRealm && e.position.distanceTo(player.position) < 26)
          .sort((a, b) => a.position.distanceTo(player.position) - b.position.distanceTo(player.position))[0];
        if (target) {
          const start = cl.mesh.position.clone().add(new THREE.Vector3(0, 1.3, 0));
          const dir = target.position.clone().add(new THREE.Vector3(0, 1.2, 0)).sub(start).normalize();
          const blade = new THREE.Mesh(this.geoBlade, this.matCyan);
          blade.position.copy(start);
          blade.lookAt(start.clone().add(dir));
          blade.rotateX(Math.PI / 2);
          this.scene.add(blade);
          this.projectiles.push({
            mesh: blade,
            position: start,
            velocity: dir.multiplyScalar(28),
            fromPlayer: true,
            damage: Math.round(player.attackPower * 0.9),
            radius: 1.25,
            life: 1.5,
            pierce: false,
            homingTarget: target,
            hitIds: new Set(),
          });
        }
      }
    }

    // Update Spatial Sword Domains
    for (let i = this.domains.length - 1; i >= 0; i--) {
      const dom = this.domains[i];
      dom.life -= dt;
      dom.mesh.rotation.y += dt * 1.1;
      if (dom.life <= 0) {
        this.scene.remove(dom.mesh);
        this.domains.splice(i, 1);
        continue;
      }
      if (player.position.distanceTo(dom.center) < dom.radius) {
        player.qi = Math.min(player.maxQi, player.qi + dt * 8);
      }
      dom.tickTimer -= dt;
      if (dom.tickTimer <= 0) {
        dom.tickTimer = 0.55;
        for (const enemy of this.enemies) {
          if (!enemy.alive || enemy.inSecretRealm !== player.inSecretRealm) continue;
          if (enemy.position.distanceTo(dom.center) < dom.radius) {
            this.damageEnemy(enemy, Math.round(player.attackPower * 0.85 * player.dao.skillMult), player, false);
          }
        }
      }
    }

    // Update enemies (frozen during River of Time!)
    for (const enemy of this.enemies) {
      if (!enemy.alive) {
        enemy.respawnTimer -= dt;
        if (enemy.respawnTimer <= 0) {
          enemy.alive = true;
          enemy.hp = enemy.maxHp;
          enemy.burnTimer = 0;
          enemy.slowTimer = 0;
          enemy.position.copy(enemy.homePos);
          enemy.velocity.set(0, 0, 0);
          enemy.mesh.visible = true;
        }
        continue;
      }

      if (enemy.inSecretRealm !== player.inSecretRealm) continue;

      // Infinite world dynamic enemy streaming: relocate far-behind overworld foes ahead of player
      if (!player.inSecretRealm && !enemy.isBoss) {
        const distToPlayer = Math.hypot(
          enemy.position.x - player.position.x,
          enemy.position.z - player.position.z
        );
        if (distToPlayer > 140) {
          const ang = player.cameraYaw + Math.PI + (Math.random() - 0.5) * 1.9;
          const dist = 55 + Math.random() * 55;
          const nx = player.position.x + Math.sin(ang) * dist;
          const nz = player.position.z + Math.cos(ang) * dist;
          if (Math.hypot(nx, nz) > 40) {
            const ny = getTerrainHeight(nx, nz, false);
            enemy.position.set(nx, ny, nz);
            enemy.homePos.set(nx, ny, nz);
            enemy.hp = enemy.maxHp;
            enemy.velocity.set(0, 0, 0);
            enemy.mesh.position.copy(enemy.position);
          }
        }
      }

      if (enemy.hitFlashTimer > 0) {
        enemy.hitFlashTimer -= dt;
        enemy.mesh.scale.setScalar(1.06);
      } else {
        enemy.mesh.scale.setScalar(1.0);
      }

      if (enemy.hpBarBg.visible) {
        enemy.hpBarBg.lookAt(camera.position);
        enemy.hpBarFill.lookAt(camera.position);
        enemy.hpBarFill.scale.x = Math.max(0.001, enemy.hp / enemy.maxHp);
      }

      // Skip AI & movement while Time Stop is active!
      if (timeFrozen) continue;

      if (enemy.burnTimer > 0) {
        enemy.burnTimer -= dt;
        enemy.burnTickTimer -= dt;
        if (enemy.burnTickTimer <= 0) {
          enemy.burnTickTimer = 0.8;
          this.damageEnemy(enemy, enemy.burnDps, player, false);
          if (!enemy.alive) continue;
        }
      }

      let speedMult = 1.0;
      if (enemy.slowTimer > 0) {
        enemy.slowTimer -= dt;
        speedMult *= 0.6;
      }
      for (const dom of this.domains) {
        if (enemy.position.distanceTo(dom.center) < dom.radius) {
          speedMult *= 0.55;
          break;
        }
      }

      if (enemy.stunTimer > 0) {
        enemy.stunTimer -= dt;
      } else {
        const toPlayer = player.position.clone().sub(enemy.position);
        const horizDist = Math.hypot(toPlayer.x, toPlayer.z);

        if (horizDist < enemy.aggroRadius) {
          enemy.mesh.rotation.y = Math.atan2(toPlayer.x, toPlayer.z);
          const isRanged = enemy.kind === 'cultivator' || enemy.kind === 'serpent' || enemy.kind === 'fiend';
          const desiredDist = isRanged ? 10.5 : enemy.isBoss ? 9.0 : 2.1;
          if (horizDist > desiredDist) {
            const dir = new THREE.Vector3(toPlayer.x, 0, toPlayer.z).normalize();
            enemy.position.addScaledVector(dir, enemy.speed * speedMult * dt);
          }

          enemy.attackCooldown -= dt;
          if (enemy.attackCooldown <= 0 && horizDist <= enemy.attackRange + 1.2) {
            this.enemyPerformAttack(enemy, player);
          }
        } else {
          const toHome = enemy.homePos.clone().sub(enemy.position);
          if (toHome.length() > 3) {
            toHome.y = 0;
            toHome.normalize();
            enemy.position.addScaledVector(toHome, enemy.speed * 0.45 * dt);
            enemy.mesh.rotation.y = Math.atan2(toHome.x, toHome.z);
          }
        }
      }

      enemy.position.addScaledVector(enemy.velocity, dt);
      enemy.velocity.multiplyScalar(Math.max(0, 1 - dt * 8));

      if (enemy.inSecretRealm) {
        const dx = enemy.position.x - SECRET_REALM_CENTER.x;
        const dz = enemy.position.z - SECRET_REALM_CENTER.z;
        const d = Math.hypot(dx, dz);
        if (d > SECRET_REALM_RADIUS - 3) {
          enemy.position.x = SECRET_REALM_CENTER.x + (dx / d) * (SECRET_REALM_RADIUS - 3);
          enemy.position.z = SECRET_REALM_CENTER.z + (dz / d) * (SECRET_REALM_RADIUS - 3);
        }
      }

      enemy.position.y = getTerrainHeight(enemy.position.x, enemy.position.z, enemy.inSecretRealm);
      enemy.mesh.position.copy(enemy.position);

      if (enemy.kind === 'boss' || enemy.kind === 'fiend' || enemy.kind === 'demon_lord') {
        enemy.mesh.position.y += Math.sin(elapsed * 2.5 + enemy.id) * 0.35;
      }
    }

    // Update projectiles (enemy projectiles freeze mid-air during River of Time!)
    for (let i = this.projectiles.length - 1; i >= 0; i--) {
      const p = this.projectiles[i];
      if (!p.fromPlayer && timeFrozen) continue;

      p.life -= dt;
      if (p.life <= 0) {
        this.scene.remove(p.mesh);
        this.projectiles.splice(i, 1);
        continue;
      }

      if (p.homingTarget && p.homingTarget.alive) {
        const desired = p.homingTarget.position.clone().add(new THREE.Vector3(0, 1.2, 0)).sub(p.position).normalize();
        const speed = p.velocity.length();
        p.velocity.lerp(desired.multiplyScalar(speed), dt * 7);
        p.mesh.lookAt(p.position.clone().add(p.velocity));
      }

      p.position.addScaledVector(p.velocity, dt);
      p.mesh.position.copy(p.position);

      if (p.fromPlayer) {
        for (const enemy of this.enemies) {
          if (!enemy.alive || enemy.inSecretRealm !== player.inSecretRealm) continue;
          if (p.hitIds.has(enemy.id)) continue;
          const dist = enemy.position.clone().add(new THREE.Vector3(0, 1.2, 0)).distanceTo(p.position);
          if (dist < p.radius + 1.0) {
            p.hitIds.add(enemy.id);
            this.damageEnemy(enemy, p.damage, player, false, undefined, p.applyBurn);
            if (!p.pierce) {
              p.life = 0;
              break;
            }
          }
        }
      } else {
        const playerCenter = player.position.clone().add(new THREE.Vector3(0, 1.2, 0));
        if (playerCenter.distanceTo(p.position) < p.radius + 0.85) {
          this.applyDamageToPlayer(player, p.damage);
          p.life = 0;
        }
      }
    }

    // Update VFX
    for (let i = this.vfx.length - 1; i >= 0; i--) {
      const fx = this.vfx[i];
      fx.life -= dt;
      if (fx.life <= 0) {
        this.scene.remove(fx.mesh);
        if (fx.disposeOnEnd && fx.mesh instanceof THREE.Mesh) {
          fx.mesh.geometry.dispose();
          if (Array.isArray(fx.mesh.material)) fx.mesh.material.forEach((m) => m.dispose());
          else fx.mesh.material.dispose();
        }
        this.vfx.splice(i, 1);
        continue;
      }
      fx.update(1 - fx.life / fx.maxLife, dt);
    }
  }

  private applyDamageToPlayer(player: CultivatorPlayer, rawDamage: number): void {
    const res = player.takeDamage(rawDamage, false, this.vfxSys);
    const labelPos = player.position.clone().add(new THREE.Vector3(0, 2.3, 0));
    if (res.illusion) {
      this.sound.playChime(5);
      this.callbacks.onFloatingText(labelPos, 'Illusion!', 'qi');
    } else if (res.reincarnated) {
      this.sound.playBreakthrough();
      this.callbacks.onFloatingText(labelPos, 'Reincarnated!', 'crit');
      this.callbacks.onLog('Six-Paths Reincarnation defied death and restored your vitality!', 'gold');
    } else if (res.dealt > 0) {
      this.sound.playHit(false);
      this.callbacks.onFloatingText(labelPos, `-${res.dealt}`, 'hurt');
    }
  }

  private enemyPerformAttack(enemy: EnemyEntity, player: CultivatorPlayer): void {
    if (enemy.kind === 'cultivator' || enemy.kind === 'serpent') {
      enemy.attackCooldown = enemy.kind === 'serpent' ? 2.0 : 2.4;
      const start = enemy.position.clone().add(new THREE.Vector3(0, 1.5, 0));
      const dir = player.position.clone().add(new THREE.Vector3(0, 1.2, 0)).sub(start).normalize();
      const orb = new THREE.Mesh(this.geoOrb, enemy.kind === 'serpent' ? this.matVenom : this.matCrimson);
      orb.position.copy(start);
      this.scene.add(orb);
      this.projectiles.push({
        mesh: orb,
        position: start,
        velocity: dir.multiplyScalar(17.5),
        fromPlayer: false,
        damage: enemy.attack,
        radius: 0.72,
        life: 2.5,
        pierce: false,
        homingTarget: null,
        hitIds: new Set(),
      });
    } else if (enemy.kind === 'fiend') {
      enemy.attackCooldown = 2.6;
      const start = enemy.position.clone().add(new THREE.Vector3(0, 2.1, 0));
      const baseDir = player.position.clone().add(new THREE.Vector3(0, 1.1, 0)).sub(start).normalize();
      const baseYaw = Math.atan2(baseDir.x, baseDir.z);
      for (let i = -1; i <= 1; i++) {
        const ang = baseYaw + i * 0.22;
        const dir = new THREE.Vector3(Math.sin(ang), baseDir.y * 0.4, Math.cos(ang)).normalize();
        const orb = new THREE.Mesh(this.geoOrb, this.matFlame);
        orb.position.copy(start);
        this.scene.add(orb);
        this.projectiles.push({
          mesh: orb,
          position: start.clone(),
          velocity: dir.multiplyScalar(19),
          fromPlayer: false,
          damage: enemy.attack,
          radius: 0.8,
          life: 2.4,
          pierce: false,
          homingTarget: null,
          hitIds: new Set(),
        });
      }
    } else if (enemy.kind === 'boss' || enemy.kind === 'demon_lord') {
      enemy.attackCooldown = enemy.kind === 'demon_lord' ? 2.4 : 2.1;
      const start = enemy.position.clone().add(new THREE.Vector3(0, 2.5, 0));
      const baseDir = player.position.clone().add(new THREE.Vector3(0, 1.1, 0)).sub(start).normalize();
      const baseYaw = Math.atan2(baseDir.x, baseDir.z);
      const spread = enemy.kind === 'demon_lord' ? 3 : 2;

      for (let i = -spread; i <= spread; i++) {
        const ang = baseYaw + i * 0.2;
        const dir = new THREE.Vector3(Math.sin(ang), baseDir.y * 0.35, Math.cos(ang)).normalize();
        const beam = new THREE.Mesh(this.geoBeam, enemy.kind === 'demon_lord' ? this.matFlame : this.matBossBeam);
        beam.position.copy(start);
        beam.lookAt(start.clone().add(dir));
        beam.rotateX(Math.PI / 2);
        this.scene.add(beam);

        this.projectiles.push({
          mesh: beam,
          position: start.clone(),
          velocity: dir.multiplyScalar(21),
          fromPlayer: false,
          damage: enemy.attack,
          radius: 0.95,
          life: 2.5,
          pierce: false,
          homingTarget: null,
          hitIds: new Set(),
        });
      }
    } else {
      enemy.attackCooldown = enemy.kind === 'golem' ? 2.1 : 1.5;
      if (enemy.position.distanceTo(player.position) <= enemy.attackRange + 1.2) {
        this.applyDamageToPlayer(player, enemy.attack);
      }
    }
  }
}
