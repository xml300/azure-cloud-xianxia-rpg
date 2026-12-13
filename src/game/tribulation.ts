import * as THREE from 'three';
import { CultivatorPlayer } from './player';
import { CombatSystem } from './combat';
import { SoundEngine } from './audio';
import { getTerrainHeight } from './world';

export class TribulationSystem {
  public active = false;
  public totalStrikes = 0;
  public completedStrikes = 0;

  private scene: THREE.Scene;
  private combat: CombatSystem;
  private sound: SoundEngine;

  private stormGroup = new THREE.Group();
  private warningRing: THREE.Mesh;
  private strikePos = new THREE.Vector3();
  private strikePhase: 'idle' | 'telegraph' | 'pause' = 'idle';
  private phaseTimer = 0;

  private onComplete: () => void;
  private onFail: () => void;
  private onLog: (msg: string, tone?: 'normal' | 'gold' | 'warn') => void;
  private onHurtText: (pos: THREE.Vector3, msg: string, kind: 'hurt' | 'qi') => void;

  constructor(
    scene: THREE.Scene,
    combat: CombatSystem,
    sound: SoundEngine,
    callbacks: {
      onComplete: () => void;
      onFail: () => void;
      onLog: (msg: string, tone?: 'normal' | 'gold' | 'warn') => void;
      onHurtText: (pos: THREE.Vector3, msg: string, kind: 'hurt' | 'qi') => void;
    }
  ) {
    this.scene = scene;
    this.combat = combat;
    this.sound = sound;
    this.onComplete = callbacks.onComplete;
    this.onFail = callbacks.onFail;
    this.onLog = callbacks.onLog;
    this.onHurtText = callbacks.onHurtText;

    // Dark swirling tribulation clouds overhead
    const cloudMat = new THREE.MeshBasicMaterial({
      color: 0x1a2630,
      transparent: true,
      opacity: 0.85,
    });
    for (let i = 0; i < 10; i++) {
      const ang = (i / 10) * Math.PI * 2;
      const puff = new THREE.Mesh(new THREE.DodecahedronGeometry(4.6, 0), cloudMat);
      puff.position.set(Math.cos(ang) * 11, 0, Math.sin(ang) * 11);
      puff.scale.set(1.5, 0.55, 1.3);
      this.stormGroup.add(puff);
    }
    this.stormGroup.visible = false;
    scene.add(this.stormGroup);

    // Ground telegraph ring
    const ringGeo = new THREE.RingGeometry(0.4, 4.4, 28);
    ringGeo.rotateX(-Math.PI / 2);
    this.warningRing = new THREE.Mesh(
      ringGeo,
      new THREE.MeshBasicMaterial({
        color: 0xff7059,
        side: THREE.DoubleSide,
        transparent: true,
        opacity: 0.72,
      })
    );
    this.warningRing.visible = false;
    scene.add(this.warningRing);
  }

  public start(player: CultivatorPlayer, strikes: number): void {
    this.active = true;
    this.totalStrikes = strikes;
    this.completedStrikes = 0;
    this.stormGroup.visible = true;
    this.strikePhase = 'pause';
    this.phaseTimer = 1.4;
    this.onLog(`Heavenly Tribulation descends! Endure ${strikes} lightning bolts to ascend!`, 'warn');
    this.sound.playThunder();
    this.stormGroup.position.set(player.position.x, player.position.y + 26, player.position.z);
  }

  public spawnAscensionPillar(pos: THREE.Vector3): void {
    const mat = new THREE.MeshBasicMaterial({
      color: 0xf5d06e,
      transparent: true,
      opacity: 0.78,
      side: THREE.DoubleSide,
    });
    const pillar = new THREE.Mesh(new THREE.CylinderGeometry(2.4, 3.2, 42, 16, 1, true), mat);
    pillar.position.set(pos.x, pos.y + 21, pos.z);
    this.scene.add(pillar);

    let life = 1.6;
    const tick = () => {
      life -= 0.03;
      if (life <= 0) {
        this.scene.remove(pillar);
        return;
      }
      pillar.rotation.y += 0.08;
      pillar.scale.x = 1 + (1.6 - life) * 0.4;
      pillar.scale.z = pillar.scale.x;
      mat.opacity = Math.max(0, (life / 1.6) * 0.78);
      requestAnimationFrame(tick);
    };
    requestAnimationFrame(tick);
  }

  public update(dt: number, elapsed: number, player: CultivatorPlayer): void {
    if (!this.active) return;

    this.stormGroup.position.lerp(
      new THREE.Vector3(player.position.x, player.position.y + 25, player.position.z),
      dt * 3
    );
    this.stormGroup.rotation.y = elapsed * 0.85;

    if (player.hp <= 0) {
      this.stop();
      this.onFail();
      return;
    }

    this.phaseTimer -= dt;
    if (this.strikePhase === 'pause') {
      if (this.phaseTimer <= 0) {
        // Lock onto player's current position and telegraph
        this.strikePos.copy(player.position);
        this.strikePos.y = getTerrainHeight(this.strikePos.x, this.strikePos.z, player.inSecretRealm);
        this.warningRing.position.set(this.strikePos.x, this.strikePos.y + 0.18, this.strikePos.z);
        this.warningRing.visible = true;
        this.strikePhase = 'telegraph';
        this.phaseTimer = 1.35;
      }
    } else if (this.strikePhase === 'telegraph') {
      const pulse = 0.75 + Math.sin(elapsed * 22) * 0.25;
      (this.warningRing.material as THREE.MeshBasicMaterial).opacity = 0.55 * pulse + 0.25;
      if (this.phaseTimer <= 0) {
        // Strike!
        this.warningRing.visible = false;
        this.combat.spawnLightningVfx(this.strikePos, 0xb8eeff);
        this.sound.playThunder();

        const dist = Math.hypot(
          player.position.x - this.strikePos.x,
          player.position.z - this.strikePos.z
        );
        const baseDmg = Math.round(player.maxHp * 0.34);
        if (dist < 4.5) {
          const res = player.takeDamage(baseDmg, true);
          if (res.illusion) {
            this.onHurtText(player.position.clone().add(new THREE.Vector3(0, 2.5, 0)), 'Illusion!', 'qi');
          } else if (res.reincarnated) {
            this.onHurtText(player.position.clone().add(new THREE.Vector3(0, 2.5, 0)), 'Reincarnated!', 'qi');
          } else if (res.dealt > 0) {
            this.onHurtText(player.position.clone().add(new THREE.Vector3(0, 2.5, 0)), `-${res.dealt}`, 'hurt');
          } else {
            this.onHurtText(player.position.clone().add(new THREE.Vector3(0, 2.5, 0)), 'Dodged!', 'qi');
          }
        } else {
          this.onHurtText(player.position.clone().add(new THREE.Vector3(0, 2.5, 0)), 'Evaded!', 'qi');
        }

        this.completedStrikes++;
        if (player.hp <= 0) {
          this.stop();
          this.onFail();
          return;
        }

        if (this.completedStrikes >= this.totalStrikes) {
          this.stop();
          this.spawnAscensionPillar(player.position);
          this.onComplete();
        } else {
          this.strikePhase = 'pause';
          this.phaseTimer = 1.45;
        }
      }
    }
  }

  public stop(): void {
    this.active = false;
    this.stormGroup.visible = false;
    this.warningRing.visible = false;
    this.strikePhase = 'idle';
  }
}
