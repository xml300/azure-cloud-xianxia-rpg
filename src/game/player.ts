import * as THREE from 'three';
import {
  CULTIVATION_STAGES,
  CultivationStage,
  DAO_DEFS,
  DaoDefinition,
  DaoId,
  HerbId,
  SWORD_GRADES,
  SwordGrade,
} from './types';
import { createToonMaterial } from './toon';
import {
  SECRET_REALM_CENTER,
  SECRET_REALM_RADIUS,
  getTerrainHeight,
} from './world';
import { VfxSystem } from './vfx';

export interface PlayerInput {
  forward: boolean;
  backward: boolean;
  left: boolean;
  right: boolean;
  jump: boolean;
  descend: boolean;
  dodge: boolean;
  analogX: number;
  analogY: number;
}

export interface SavedCultivatorState {
  stageIndex: number;
  cultivation: number;
  daoId: DaoId;
  swordLevel: number;
  spiritStones: number;
  inventory: Record<HerbId, number>;
  enemiesDefeated: number;
  herbsCollected: number;
  bossDefeated: boolean;
  demonLordDefeated: boolean;
}

export class CultivatorPlayer {
  public group = new THREE.Group();
  public bodyGroup = new THREE.Group();
  public swordGroup = new THREE.Group();
  public auraRing: THREE.Mesh;
  public daoHalo: THREE.Mesh;
  public shieldSphere: THREE.Mesh;
  private bladeMesh: THREE.Mesh;
  private bladeMat: THREE.MeshToonMaterial;
  private ribbonMesh: THREE.Mesh;
  private flightTrail: THREE.Mesh;
  private flightTrailMat: THREE.MeshBasicMaterial;
  private daoHaloMat: THREE.MeshBasicMaterial;

  // Spatial state
  public position = new THREE.Vector3(0, 7, 16);
  public velocity = new THREE.Vector3();
  public facingYaw = Math.PI;
  public grounded = true;
  public jumpsLeft = 2;
  public inSecretRealm = false;

  // Stances & flight 2.0 physics
  public isFlying = false;
  public isBoosting = false;
  public flightRoll = 0;
  public flightPitch = 0;
  public boostCooldown = 0;
  public boostTimer = 0;
  public isMeditating = false;
  public dodgeTimer = 0;
  public dodgeCooldown = 0;
  public iframeTimer = 0;
  public swingAnimTimer = 0;
  public swingComboStep = 0;
  public atkBuffTimer = 0;
  public tribResistTimer = 0;
  public reincarnationCooldown = 0;

  // Camera orbit state
  public cameraYaw = 0;
  public cameraPitch = 0.28;
  public cameraDistance = 11.5;

  // Cultivation, Dao & Equipment
  public stageIndex = 0;
  public daoId: DaoId = 'space';
  public swordLevel = 0;
  public spiritStones = 25;
  public hp = 120;
  public qi = 100;
  public shield = 0;
  public shieldTimer = 0;
  public cultivation = 0;

  // Inventory & counters
  public inventory: Record<HerbId, number> = {
    jade_dew: 2,
    azure_lotus: 0,
    crimson_flame: 0,
    starlight_core: 0,
    foundation_pill: 0,
    nine_turn_pill: 0,
  };
  public enemiesDefeated = 0;
  public herbsCollected = 0;
  public bossDefeated = false;
  public demonLordDefeated = false;

  private dodgeDir = new THREE.Vector3();
  private _fwd = new THREE.Vector3();
  private _right = new THREE.Vector3();
  private _move = new THREE.Vector3();
  private _camTarget = new THREE.Vector3();
  private _camDesired = new THREE.Vector3();
  private trailAccum = 0;

  constructor(scene: THREE.Scene) {
    this.group.position.copy(this.position);
    this.group.add(this.bodyGroup);

    const robeMat = createToonMaterial(0xeaf0ec);
    const jadeTrimMat = createToonMaterial(0x3aa68e);
    const sashMat = createToonMaterial(0x286b66);
    const goldMat = createToonMaterial(0xdca84a);
    const skinMat = createToonMaterial(0xf3d8bd);
    const hairMat = createToonMaterial(0x1b2226);

    const lowerRobe = new THREE.Mesh(new THREE.ConeGeometry(0.56, 1.15, 8), robeMat);
    lowerRobe.position.y = 0.58;
    lowerRobe.castShadow = true;
    this.bodyGroup.add(lowerRobe);

    const torso = new THREE.Mesh(new THREE.CylinderGeometry(0.28, 0.36, 0.72, 8), robeMat);
    torso.position.y = 1.24;
    torso.castShadow = true;
    this.bodyGroup.add(torso);

    // Flowing wide Xianxia sleeves
    for (const sx of [-0.46, 0.46]) {
      const sleeve = new THREE.Mesh(new THREE.ConeGeometry(0.18, 0.65, 6), robeMat);
      sleeve.position.set(sx, 1.16, 0);
      sleeve.rotation.z = sx < 0 ? 0.28 : -0.28;
      this.bodyGroup.add(sleeve);
    }

    const belt = new THREE.Mesh(new THREE.CylinderGeometry(0.36, 0.38, 0.16, 8), sashMat);
    belt.position.y = 0.98;
    this.bodyGroup.add(belt);

    const shoulders = new THREE.Mesh(new THREE.BoxGeometry(0.88, 0.2, 0.34), jadeTrimMat);
    shoulders.position.y = 1.52;
    shoulders.castShadow = true;
    this.bodyGroup.add(shoulders);

    const head = new THREE.Mesh(new THREE.SphereGeometry(0.27, 10, 10), skinMat);
    head.position.y = 1.86;
    head.castShadow = true;
    this.bodyGroup.add(head);

    const hair = new THREE.Mesh(
      new THREE.SphereGeometry(0.285, 10, 10, 0, Math.PI * 2, 0, Math.PI * 0.62),
      hairMat
    );
    hair.position.y = 1.9;
    this.bodyGroup.add(hair);

    const topknot = new THREE.Mesh(new THREE.CylinderGeometry(0.09, 0.11, 0.22, 8), hairMat);
    topknot.position.y = 2.22;
    this.bodyGroup.add(topknot);

    const hairpin = new THREE.Mesh(new THREE.CylinderGeometry(0.02, 0.02, 0.44, 6), goldMat);
    hairpin.rotation.z = Math.PI / 2;
    hairpin.position.y = 2.24;
    this.bodyGroup.add(hairpin);

    this.ribbonMesh = new THREE.Mesh(new THREE.BoxGeometry(0.12, 0.72, 0.04), jadeTrimMat);
    this.ribbonMesh.position.set(0, 1.75, -0.32);
    this.ribbonMesh.rotation.x = 0.32;
    this.bodyGroup.add(this.ribbonMesh);

    // Sacred Dao Halo behind the cultivator's shoulders
    this.daoHaloMat = new THREE.MeshBasicMaterial({
      color: 0x7ae8ff,
      transparent: true,
      opacity: 0.65,
      side: THREE.DoubleSide,
    });
    this.daoHalo = new THREE.Mesh(new THREE.TorusGeometry(0.68, 0.032, 6, 24), this.daoHaloMat);
    this.daoHalo.position.set(0, 1.58, -0.45);
    this.bodyGroup.add(this.daoHalo);

    // Spirit Sword
    this.bladeMat = createToonMaterial(0x7af0d6, {
      emissive: 0x35b89e,
      emissiveIntensity: 0.7,
      unique: true,
    });
    this.bladeMesh = new THREE.Mesh(new THREE.BoxGeometry(0.12, 1.65, 0.04), this.bladeMat);
    this.bladeMesh.position.y = 0.88;
    this.swordGroup.add(this.bladeMesh);

    const guard = new THREE.Mesh(new THREE.BoxGeometry(0.42, 0.09, 0.12), goldMat);
    guard.position.y = 0.06;
    this.swordGroup.add(guard);

    const hilt = new THREE.Mesh(new THREE.CylinderGeometry(0.04, 0.045, 0.34, 6), sashMat);
    hilt.position.y = -0.15;
    this.swordGroup.add(hilt);
    this.group.add(this.swordGroup);

    this.flightTrailMat = new THREE.MeshBasicMaterial({
      color: 0x6ef0d2,
      transparent: true,
      opacity: 0.45,
    });
    this.flightTrail = new THREE.Mesh(new THREE.ConeGeometry(0.36, 3.2, 8), this.flightTrailMat);
    this.flightTrail.rotation.x = -Math.PI / 2;
    this.flightTrail.position.set(0, 0.08, -1.8);
    this.flightTrail.visible = false;
    this.group.add(this.flightTrail);

    const auraGeo = new THREE.RingGeometry(1.15, 1.5, 24);
    auraGeo.rotateX(-Math.PI / 2);
    this.auraRing = new THREE.Mesh(
      auraGeo,
      new THREE.MeshBasicMaterial({
        color: 0x62ebd0,
        side: THREE.DoubleSide,
        transparent: true,
        opacity: 0,
      })
    );
    this.auraRing.position.y = 0.12;
    this.group.add(this.auraRing);

    this.shieldSphere = new THREE.Mesh(
      new THREE.IcosahedronGeometry(1.45, 1),
      new THREE.MeshBasicMaterial({
        color: 0x6cf2d5,
        wireframe: true,
        transparent: true,
        opacity: 0.36,
      })
    );
    this.shieldSphere.position.y = 1.15;
    this.shieldSphere.visible = false;
    this.group.add(this.shieldSphere);

    this.position.y = getTerrainHeight(this.position.x, this.position.z, false);
    this.group.position.copy(this.position);
    scene.add(this.group);
    this.applyDaoVisuals();
  }

  public get stage(): CultivationStage {
    return CULTIVATION_STAGES[this.stageIndex];
  }

  public get dao(): DaoDefinition {
    return DAO_DEFS[this.daoId];
  }

  public get swordGrade(): SwordGrade {
    return SWORD_GRADES[this.swordLevel];
  }

  public get maxHp(): number {
    return this.stage.maxHp;
  }

  public get maxQi(): number {
    return this.stage.maxQi;
  }

  public get attackPower(): number {
    const base = (this.stage.attack + this.swordGrade.bonusAttack) * this.dao.attackMult;
    return Math.round(this.atkBuffTimer > 0 ? base * 1.35 : base);
  }

  public get effectiveFlightSpeed(): number {
    return Math.round(this.stage.flightSpeed * this.dao.flightMult);
  }

  public get canBreakthrough(): boolean {
    return this.stageIndex < CULTIVATION_STAGES.length - 1 && this.cultivation >= this.stage.qiRequired;
  }

  public setDao(daoId: DaoId): void {
    this.daoId = daoId;
    this.applyDaoVisuals();
  }

  public applyDaoVisuals(): void {
    const d = this.dao;
    this.bladeMat.color.setHex(d.bladeColor);
    this.bladeMat.emissive.setHex(d.emissiveColor);
    this.flightTrailMat.color.setHex(d.accentColor);
    this.daoHaloMat.color.setHex(d.accentColor);
    this.bladeMesh.scale.y = this.swordGrade.lengthScale;
    this.bladeMesh.position.y = 0.88 * this.swordGrade.lengthScale;
  }

  public upgradeSword(): boolean {
    if (this.swordLevel >= SWORD_GRADES.length - 1) return false;
    const next = SWORD_GRADES[this.swordLevel + 1];
    if (this.spiritStones < next.stoneCost) return false;
    this.spiritStones -= next.stoneCost;
    this.swordLevel++;
    this.applyDaoVisuals();
    return true;
  }

  public serialize(): SavedCultivatorState {
    return {
      stageIndex: this.stageIndex,
      cultivation: Math.floor(this.cultivation),
      daoId: this.daoId,
      swordLevel: this.swordLevel,
      spiritStones: this.spiritStones,
      inventory: { ...this.inventory },
      enemiesDefeated: this.enemiesDefeated,
      herbsCollected: this.herbsCollected,
      bossDefeated: this.bossDefeated,
      demonLordDefeated: this.demonLordDefeated,
    };
  }

  public deserialize(data: Partial<SavedCultivatorState>): void {
    if (typeof data.stageIndex === 'number') {
      this.stageIndex = THREE.MathUtils.clamp(data.stageIndex, 0, CULTIVATION_STAGES.length - 1);
    }
    if (typeof data.cultivation === 'number') this.cultivation = Math.max(0, data.cultivation);
    if (data.daoId && DAO_DEFS[data.daoId]) this.daoId = data.daoId;
    if (typeof data.swordLevel === 'number') {
      this.swordLevel = THREE.MathUtils.clamp(data.swordLevel, 0, SWORD_GRADES.length - 1);
    }
    if (typeof data.spiritStones === 'number') this.spiritStones = Math.max(0, data.spiritStones);
    if (data.inventory) {
      this.inventory = { ...this.inventory, ...data.inventory };
    }
    if (typeof data.enemiesDefeated === 'number') this.enemiesDefeated = data.enemiesDefeated;
    if (typeof data.herbsCollected === 'number') this.herbsCollected = data.herbsCollected;
    if (typeof data.bossDefeated === 'boolean') this.bossDefeated = data.bossDefeated;
    if (typeof data.demonLordDefeated === 'boolean') this.demonLordDefeated = data.demonLordDefeated;

    this.hp = this.maxHp;
    this.qi = this.maxQi;
    this.applyDaoVisuals();
  }

  public getForwardVector(out = new THREE.Vector3()): THREE.Vector3 {
    return out.set(-Math.sin(this.cameraYaw), 0, -Math.cos(this.cameraYaw)).normalize();
  }

  public toggleFlight(vfx?: VfxSystem): boolean {
    if (this.isFlying) {
      this.isFlying = false;
      this.isBoosting = false;
      return false;
    }
    if (this.qi < 5) return false;
    this.isMeditating = false;
    this.isFlying = true;
    this.velocity.y = Math.max(this.velocity.y, 7.5);
    this.grounded = false;
    if (vfx) {
      vfx.spawnShockRing(this.position.clone().add(new THREE.Vector3(0, 0.3, 0)), this.dao.accentColor, 0.5, 4.2, 0.35);
      vfx.spawnBurst(this.position.clone().add(new THREE.Vector3(0, 0.5, 0)), this.dao.accentColor, 12, 6);
    }
    return true;
  }

  public triggerFlightBoost(vfx?: VfxSystem): boolean {
    if (!this.isFlying || this.boostCooldown > 0 || this.qi < 12) return false;
    this.qi -= 12;
    this.boostCooldown = 1.8;
    this.boostTimer = 0.75;
    this.isBoosting = true;
    const fwd = this.getForwardVector();
    if (vfx) {
      vfx.addShake(0.28);
      vfx.spawnShockRing(
        this.position.clone().add(new THREE.Vector3(0, 1.0, 0)),
        this.dao.accentColor,
        0.7,
        5.4,
        0.4,
        fwd
      );
      vfx.spawnBurst(this.position.clone().add(new THREE.Vector3(0, 1.0, 0)), this.dao.bladeColor, 18, 9, 1.1, 0);
    }
    return true;
  }

  public toggleMeditate(): boolean {
    if (this.isMeditating) {
      this.isMeditating = false;
      return false;
    }
    if (this.isFlying) this.isFlying = false;
    this.isMeditating = true;
    this.velocity.set(0, 0, 0);
    return true;
  }

  public triggerJump(): void {
    if (this.isMeditating) this.isMeditating = false;
    if (this.isFlying) return;
    if (this.jumpsLeft > 0) {
      this.velocity.y = this.jumpsLeft === 2 ? 12.8 : 11.5;
      this.grounded = false;
      this.jumpsLeft--;
    }
  }

  public triggerDodge(input: PlayerInput, vfx?: VfxSystem): boolean {
    if (this.isFlying) {
      return this.triggerFlightBoost(vfx);
    }
    if (this.dodgeCooldown > 0 || this.qi < 8) return false;
    this.isMeditating = false;
    this.qi -= 8;
    this.dodgeCooldown = 0.78 * this.dao.cooldownMult;
    this.iframeTimer = 0.38;

    const move = this.computeMoveVector(input);
    if (move.lengthSq() > 0.01) {
      this.dodgeDir.copy(move).normalize();
    } else {
      this.dodgeDir.set(Math.sin(this.facingYaw), 0, Math.cos(this.facingYaw)).normalize();
    }

    // Space Dao: Instant Spatial Blink!
    if (this.daoId === 'space') {
      if (vfx) {
        vfx.spawnShockRing(this.position.clone().add(new THREE.Vector3(0, 1.2, 0)), 0x7ae8ff, 0.5, 4.0, 0.35);
        vfx.spawnBurst(this.position.clone().add(new THREE.Vector3(0, 1.2, 0)), 0xc2f6ff, 14, 7, 1.0, 0);
      }
      this.position.addScaledVector(this.dodgeDir, 10.5);
      this.position.y = getTerrainHeight(this.position.x, this.position.z, this.inSecretRealm);
      if (vfx) {
        vfx.spawnShockRing(this.position.clone().add(new THREE.Vector3(0, 1.2, 0)), 0x7ae8ff, 3.2, 0.5, 0.3);
      }
      return true;
    }

    this.dodgeTimer = 0.24;
    if (vfx) {
      vfx.spawnBurst(this.position.clone().add(new THREE.Vector3(0, 1.0, 0)), this.dao.accentColor, 10, 6, 0.9, 0);
    }
    return true;
  }

  public triggerSwingAnim(comboStep: number): void {
    this.isMeditating = false;
    this.swingAnimTimer = 0.32;
    this.swingComboStep = comboStep;
    const fwd = this.getForwardVector(this._fwd);
    this.facingYaw = Math.atan2(fwd.x, fwd.z);
  }

  public grantShield(amount: number, duration: number): void {
    const scaled = Math.round(amount * this.dao.shieldMult);
    this.shield = Math.max(this.shield, scaled);
    this.shieldTimer = Math.max(this.shieldTimer, duration);
  }

  public takeDamage(
    amount: number,
    isTribulation = false,
    vfx?: VfxSystem
  ): { dealt: number; illusion?: boolean; reincarnated?: boolean } {
    if (this.iframeTimer > 0) return { dealt: 0 };

    // True & False Dao: 25% Illusion Evade!
    if (this.daoId === 'truth_illusion' && Math.random() < 0.25) {
      if (vfx) {
        vfx.spawnBurst(this.position.clone().add(new THREE.Vector3(0, 1.4, 0)), 0x9ce3d5, 16, 8, 1.1, 0);
      }
      return { dealt: 0, illusion: true };
    }

    let remaining = isTribulation && this.tribResistTimer > 0 ? amount * 0.55 : amount;
    if (this.shield > 0) {
      const absorbed = Math.min(this.shield, remaining);
      this.shield -= absorbed;
      remaining -= absorbed;
    }
    this.hp = Math.max(0, this.hp - remaining);

    // Reincarnation Dao: Six-Paths Revival once every 45s!
    if (this.hp <= 0 && this.daoId === 'reincarnation' && this.reincarnationCooldown <= 0) {
      this.reincarnationCooldown = 45;
      this.hp = Math.round(this.maxHp * 0.65);
      this.iframeTimer = 1.6;
      if (vfx) {
        vfx.addShake(0.5);
        vfx.spawnShockRing(this.position.clone().add(new THREE.Vector3(0, 1.0, 0)), 0xf5cc62, 1.0, 11.0, 0.6);
        vfx.spawnBurst(this.position.clone().add(new THREE.Vector3(0, 1.5, 0)), 0xffe2a3, 28, 11, 1.3, 0);
      }
      return { dealt: Math.round(remaining), reincarnated: true };
    }

    return { dealt: Math.round(remaining) };
  }

  public addCultivation(amount: number): void {
    this.cultivation = Math.min(this.stage.qiRequired, this.cultivation + amount);
  }

  public completeBreakthrough(): CultivationStage {
    if (this.stageIndex < CULTIVATION_STAGES.length - 1) {
      this.stageIndex++;
      this.cultivation = 0;
      this.hp = this.maxHp;
      this.qi = this.maxQi;
    }
    return this.stage;
  }

  public computeMoveVector(input: PlayerInput): THREE.Vector3 {
    this._fwd.set(-Math.sin(this.cameraYaw), 0, -Math.cos(this.cameraYaw));
    this._right.set(Math.cos(this.cameraYaw), 0, -Math.sin(this.cameraYaw));
    this._move.set(0, 0, 0);
    if (input.forward) this._move.add(this._fwd);
    if (input.backward) this._move.sub(this._fwd);
    if (input.right) this._move.add(this._right);
    if (input.left) this._move.sub(this._right);
    if (Math.abs(input.analogX) > 0.08 || Math.abs(input.analogY) > 0.08) {
      this._move.addScaledVector(this._right, input.analogX);
      this._move.addScaledVector(this._fwd, -input.analogY);
    }
    if (this._move.lengthSq() > 1) this._move.normalize();
    return this._move;
  }

  public update(dt: number, elapsed: number, input: PlayerInput, qiMultiplier: number, vfx: VfxSystem): void {
    if (this.dodgeCooldown > 0) this.dodgeCooldown = Math.max(0, this.dodgeCooldown - dt);
    if (this.boostCooldown > 0) this.boostCooldown = Math.max(0, this.boostCooldown - dt);
    if (this.boostTimer > 0) {
      this.boostTimer = Math.max(0, this.boostTimer - dt);
      this.isBoosting = this.boostTimer > 0;
    } else {
      this.isBoosting = false;
    }
    if (this.iframeTimer > 0) this.iframeTimer = Math.max(0, this.iframeTimer - dt);
    if (this.swingAnimTimer > 0) this.swingAnimTimer = Math.max(0, this.swingAnimTimer - dt);
    if (this.atkBuffTimer > 0) this.atkBuffTimer = Math.max(0, this.atkBuffTimer - dt);
    if (this.tribResistTimer > 0) this.tribResistTimer = Math.max(0, this.tribResistTimer - dt);
    if (this.reincarnationCooldown > 0) this.reincarnationCooldown = Math.max(0, this.reincarnationCooldown - dt);

    if (this.shieldTimer > 0) {
      this.shieldTimer -= dt;
      if (this.shieldTimer <= 0) this.shield = 0;
    }
    this.shieldSphere.visible = this.shield > 0;
    if (this.shieldSphere.visible) {
      this.shieldSphere.rotation.y = elapsed * 1.4;
    }

    // Life & Death Dao passive regeneration
    if (this.daoId === 'life' && this.hp > 0 && this.hp < this.maxHp) {
      this.hp = Math.min(this.maxHp, this.hp + dt * (this.maxHp * 0.018));
    }

    const moveDir = this.computeMoveVector(input);
    if (this.isMeditating && moveDir.lengthSq() > 0.01) {
      this.isMeditating = false;
    }

    const medMult = qiMultiplier * this.dao.meditateMult;
    if (this.isMeditating) {
      this.qi = Math.min(this.maxQi, this.qi + dt * 18 * medMult);
      this.hp = Math.min(this.maxHp, this.hp + dt * 10 * medMult);
      this.addCultivation(dt * 11 * medMult);
      this.trailAccum += dt;
      if (this.trailAccum > 0.08) {
        this.trailAccum = 0;
        vfx.spawnInwardQi(this.position, this.dao.accentColor);
      }
    } else if (this.isFlying) {
      this.qi = Math.max(0, this.qi - dt * (this.isBoosting ? 2.4 : 1.1));
      if (this.qi <= 0.5) {
        this.isFlying = false;
        this.isBoosting = false;
      }
    } else {
      this.qi = Math.min(this.maxQi, this.qi + dt * 6.0 * qiMultiplier);
    }

    // Locomotion & Sword Flight 3.0 (Exponential Frame-Rate-Independent Smoothing)
    if (this.dodgeTimer > 0) {
      this.dodgeTimer -= dt;
      this.position.addScaledVector(this.dodgeDir, 30 * dt);
    } else if (this.isFlying) {
      const boostMult = this.isBoosting ? 1.85 : 1.0;
      const flySpeed = this.effectiveFlightSpeed * boostMult;
      const hasInput = moveDir.lengthSq() > 0.01;
      const steerDir = hasInput ? moveDir : this.isBoosting ? this.getForwardVector(this._fwd) : moveDir;

      const targetVx = steerDir.x * flySpeed;
      const targetVz = steerDir.z * flySpeed;
      this.velocity.x = damp(this.velocity.x, targetVx, 5.5, dt);
      this.velocity.z = damp(this.velocity.z, targetVz, 5.5, dt);

      // Neutral smooth level hover by default; Space ascends, Ctrl/Alt descends
      let targetVy = 0;
      if (input.jump) targetVy = 18.0;
      else if (input.descend) targetVy = -16.0;

      // Gentle terrain-skimming cushion (prevents harsh ground snapping over hills)
      const groundAhead = getTerrainHeight(
        this.position.x + this.velocity.x * 0.18,
        this.position.z + this.velocity.z * 0.18,
        this.inSecretRealm
      );
      const desiredMinAlt = groundAhead + 3.4;
      if (this.position.y < desiredMinAlt && !input.descend) {
        const cushionPush = (desiredMinAlt - this.position.y) * 6.5;
        targetVy = Math.max(targetVy, Math.min(20, cushionPush));
      }

      this.velocity.y = damp(this.velocity.y, targetVy, 6.2, dt);
      this.position.addScaledVector(this.velocity, dt);

      if (hasInput || this.isBoosting) {
        const targetYaw = Math.atan2(steerDir.x, steerDir.z);
        const yawDiff = normalizeAngle(targetYaw - this.facingYaw);
        this.facingYaw = dampAngle(this.facingYaw, targetYaw, 8.5, dt);
        this.flightRoll = damp(this.flightRoll, THREE.MathUtils.clamp(-yawDiff * 0.65, -0.42, 0.42), 6.5, dt);
        this.flightPitch = damp(this.flightPitch, THREE.MathUtils.clamp(-this.velocity.y * 0.016, -0.26, 0.28), 6.0, dt);
      } else {
        this.flightRoll = damp(this.flightRoll, 0, 6.0, dt);
        this.flightPitch = damp(this.flightPitch, 0, 6.0, dt);
      }

      this.trailAccum += dt;
      const emitInterval = this.isBoosting ? 0.022 : 0.06;
      if (this.trailAccum >= emitInterval) {
        this.trailAccum = 0;
        vfx.spawnTrailSpark(
          this.position.clone().add(new THREE.Vector3(0, 0.35, 0)),
          this.velocity,
          this.isBoosting ? 0xfff0b3 : this.dao.accentColor,
          this.isBoosting ? 1.1 : 0.72
        );
      }
    } else if (!this.isMeditating) {
      this.flightRoll = damp(this.flightRoll, 0, 8.0, dt);
      this.flightPitch = damp(this.flightPitch, 0, 8.0, dt);

      const walkSpeed = 12.2;
      this.velocity.x = damp(this.velocity.x, moveDir.x * walkSpeed, 11.0, dt);
      this.velocity.z = damp(this.velocity.z, moveDir.z * walkSpeed, 11.0, dt);
      this.velocity.y -= 28 * dt;
      this.position.addScaledVector(this.velocity, dt);

      if (moveDir.lengthSq() > 0.01) {
        this.facingYaw = dampAngle(this.facingYaw, Math.atan2(moveDir.x, moveDir.z), 12.0, dt);
      }
    }

    // Only clamp inside the Secret Realm arena; overworld is truly infinite!
    if (this.inSecretRealm) {
      const dx = this.position.x - SECRET_REALM_CENTER.x;
      const dz = this.position.z - SECRET_REALM_CENTER.z;
      const dist = Math.hypot(dx, dz);
      const maxR = SECRET_REALM_RADIUS - 1.5;
      if (dist > maxR) {
        const scale = maxR / dist;
        this.position.x = SECRET_REALM_CENTER.x + dx * scale;
        this.position.z = SECRET_REALM_CENTER.z + dz * scale;
      }
    }

    const groundY = getTerrainHeight(this.position.x, this.position.z, this.inSecretRealm);
    const minY = this.isFlying ? groundY + 1.4 : groundY;
    if (this.position.y < minY) {
      this.position.y = this.isFlying ? damp(this.position.y, minY, 16, dt) : minY;
      this.velocity.y = Math.max(0, this.velocity.y);
      if (!this.isFlying) {
        this.grounded = true;
        this.jumpsLeft = 2;
      }
    } else {
      this.grounded = false;
    }

    const maxY = this.inSecretRealm ? SECRET_REALM_CENTER.y + 46 : 160;
    if (this.position.y > maxY) {
      this.position.y = maxY;
      this.velocity.y = Math.min(0, this.velocity.y);
    }

    this.group.position.copy(this.position);
    this.group.rotation.set(this.flightPitch, this.facingYaw, this.flightRoll, 'YXZ');

    this.daoHalo.rotation.z = elapsed * 1.2;
    this.daoHalo.scale.setScalar(0.95 + Math.sin(elapsed * 3) * 0.06);

    const horizSpeed = Math.hypot(this.velocity.x, this.velocity.z);
    if (this.isMeditating) {
      this.bodyGroup.position.y = 0.28 + Math.sin(elapsed * 2.5) * 0.12;
      this.bodyGroup.rotation.x = 0;
    } else if (this.isFlying) {
      this.bodyGroup.position.y = 0.36 + Math.sin(elapsed * 3.0) * 0.06;
      this.bodyGroup.rotation.x = Math.min(0.24, horizSpeed * 0.007);
    } else {
      this.bodyGroup.position.y = this.grounded && horizSpeed > 1 ? Math.abs(Math.sin(elapsed * 11)) * 0.1 : 0;
      this.bodyGroup.rotation.x = 0;
    }

    this.ribbonMesh.rotation.x = 0.25 + Math.min(0.85, horizSpeed * 0.035) + Math.sin(elapsed * 8) * 0.08;

    this.flightTrail.visible = this.isFlying;
    if (this.isFlying) {
      this.flightTrail.scale.set(this.isBoosting ? 1.45 : 1.0, this.isBoosting ? 1.7 : 1.0, 1.0);
      this.swordGroup.position.set(0, 0.16, 0.35);
      this.swordGroup.rotation.set(Math.PI / 2, 0, 0);
      this.swordGroup.scale.setScalar(1.38);
    } else if (this.swingAnimTimer > 0) {
      const t = 1 - this.swingAnimTimer / 0.32;
      const sweep = (this.swingComboStep % 2 === 0 ? 1 : -1) * (-1.3 + t * 2.6);
      this.swordGroup.position.set(Math.sin(sweep) * 1.15, 1.15, Math.cos(sweep) * 0.95 + 0.3);
      this.swordGroup.rotation.set(Math.PI / 2, sweep, 0.4);
      this.swordGroup.scale.setScalar(1.15);
    } else {
      this.swordGroup.position.set(0.32, 1.35 + Math.sin(elapsed * 3) * 0.08, -0.48);
      this.swordGroup.rotation.set(0.15, 0, -0.45);
      this.swordGroup.scale.setScalar(1.0);
    }

    const auraMat = this.auraRing.material as THREE.MeshBasicMaterial;
    if (this.isMeditating) {
      auraMat.opacity = 0.55 + Math.sin(elapsed * 4) * 0.18;
      auraMat.color.setHex(this.dao.accentColor);
      this.auraRing.rotation.z = elapsed * 1.4;
      this.auraRing.scale.setScalar(1.15 + Math.sin(elapsed * 3) * 0.08);
    } else if (this.stageIndex >= 3) {
      auraMat.opacity = 0.24;
      auraMat.color.setHex(this.stageIndex >= 7 ? 0xf5cc62 : this.dao.accentColor);
      this.auraRing.rotation.z = elapsed * 0.6;
      this.auraRing.scale.setScalar(0.95);
    } else {
      auraMat.opacity = 0;
    }
  }

  public updateCamera(camera: THREE.PerspectiveCamera, dt: number, shakeIntensity = 0): void {
    const targetFov = this.isBoosting ? 67 : this.isFlying ? 61 : 58;
    if (Math.abs(camera.fov - targetFov) > 0.08) {
      camera.fov = damp(camera.fov, targetFov, 5.5, dt);
      camera.updateProjectionMatrix();
    }

    // Smoothly track target with exponential damping (eliminates flight micro-stutter)
    const desiredTargetX = this.position.x;
    const desiredTargetY = this.position.y + 1.85;
    const desiredTargetZ = this.position.z;
    if (this._camTarget.lengthSq() === 0) {
      this._camTarget.set(desiredTargetX, desiredTargetY, desiredTargetZ);
    } else {
      const k = 1 - Math.exp(-18 * dt);
      this._camTarget.x += (desiredTargetX - this._camTarget.x) * k;
      this._camTarget.y += (desiredTargetY - this._camTarget.y) * k;
      this._camTarget.z += (desiredTargetZ - this._camTarget.z) * k;
    }

    const speedPull = this.isBoosting ? 2.4 : this.isFlying ? 1.1 : 0;
    const dist = this.cameraDistance + speedPull;
    const horizDist = Math.cos(this.cameraPitch) * dist;
    const vertDist = Math.sin(this.cameraPitch) * dist;

    this._camDesired.set(
      this._camTarget.x + Math.sin(this.cameraYaw) * horizDist,
      this._camTarget.y + vertDist,
      this._camTarget.z + Math.cos(this.cameraYaw) * horizDist
    );

    const camGround = getTerrainHeight(this._camDesired.x, this._camDesired.z, this.inSecretRealm) + 1.4;
    if (this._camDesired.y < camGround) this._camDesired.y = camGround;

    const camAlpha = 1 - Math.exp(-15 * dt);
    camera.position.lerp(this._camDesired, camAlpha);
    if (shakeIntensity > 0.01) {
      camera.position.x += (Math.random() - 0.5) * shakeIntensity;
      camera.position.y += (Math.random() - 0.5) * shakeIntensity;
    }
    camera.lookAt(this._camTarget);
  }
}

function damp(a: number, b: number, lambda: number, dt: number): number {
  return THREE.MathUtils.lerp(a, b, 1 - Math.exp(-lambda * dt));
}

function normalizeAngle(a: number): number {
  let r = ((a + Math.PI) % (Math.PI * 2)) - Math.PI;
  if (r < -Math.PI) r += Math.PI * 2;
  return r;
}

function dampAngle(a: number, b: number, lambda: number, dt: number): number {
  return a + normalizeAngle(b - a) * (1 - Math.exp(-lambda * dt));
}
