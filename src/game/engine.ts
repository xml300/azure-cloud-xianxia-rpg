import * as THREE from 'three';
import {
  ALCHEMY_RECIPES,
  BIOMES,
  BiomeId,
  DAO_DEFS,
  DaoId,
  HERB_DEFS,
  HerbId,
  Milestone,
} from './types';
import { SoundEngine } from './audio';
import {
  XianxiaWorld,
  getBiomeAt,
  getTerrainHeight,
  SECT_ARRAY_CENTER,
  SECT_PORTAL_POS,
  SECRET_REALM_CENTER,
  SECRET_REALM_RADIUS,
} from './world';
import { CultivatorPlayer, PlayerInput } from './player';
import { CombatSystem } from './combat';
import { TribulationSystem } from './tribulation';
import { GameUI } from './ui';

const SAVE_KEY = 'azure_cloud_xianxia_save_v2';

export class GameEngine {
  private renderer: THREE.WebGLRenderer;
  private scene: THREE.Scene;
  private camera: THREE.PerspectiveCamera;
  private sunLight: THREE.DirectionalLight;
  private hemiLight: THREE.HemisphereLight;
  private fog: THREE.FogExp2;

  private sound: SoundEngine;
  private world: XianxiaWorld;
  private player: CultivatorPlayer;
  private combat: CombatSystem;
  private tribulation: TribulationSystem;
  private ui: GameUI;

  private started = false;
  private clock = new THREE.Clock();
  private elapsed = 0;
  private autoSaveTimer = 0;
  private lastFlightToggle = 0;
  private lastMeditateToggle = 0;

  // FPS tracking
  private frameCounter = 0;
  private fpsAccum = 0;
  private currentFps = 60;

  private input: PlayerInput = {
    forward: false,
    backward: false,
    left: false,
    right: false,
    jump: false,
    dodge: false,
  };

  private isDraggingCamera = false;
  private pointerDownPos = { x: 0, y: 0 };
  private pointerMovedDist = 0;
  private pointerDownButton = 0;

  private currentSkyColor = new THREE.Color(BIOMES.sect.skyColor);
  private currentFogColor = new THREE.Color(BIOMES.sect.fogColor);
  private _targetSky = new THREE.Color();
  private _targetFog = new THREE.Color();

  constructor() {
    const canvas = document.getElementById('game-canvas') as HTMLCanvasElement;
    this.renderer = new THREE.WebGLRenderer({ canvas, antialias: true, powerPreference: 'high-performance' });
    this.renderer.setPixelRatio(Math.min(window.devicePixelRatio, 1.75));
    this.renderer.setSize(window.innerWidth, window.innerHeight);
    this.renderer.shadowMap.enabled = true;
    this.renderer.shadowMap.type = THREE.PCFSoftShadowMap;
    this.renderer.toneMapping = THREE.ACESFilmicToneMapping;
    this.renderer.toneMappingExposure = 1.08;

    this.scene = new THREE.Scene();
    this.scene.background = this.currentSkyColor;
    this.fog = new THREE.FogExp2(BIOMES.sect.fogColor, BIOMES.sect.fogDensity);
    this.scene.fog = this.fog;

    this.camera = new THREE.PerspectiveCamera(58, window.innerWidth / window.innerHeight, 0.25, 380);

    this.hemiLight = new THREE.HemisphereLight(0xdff5f0, 0x3b4f45, 0.92);
    this.scene.add(this.hemiLight);

    // Optimized 1024x1024 directional shadow map
    this.sunLight = new THREE.DirectionalLight(0xfff4d6, 1.45);
    this.sunLight.position.set(55, 85, 42);
    this.sunLight.castShadow = true;
    this.sunLight.shadow.mapSize.set(1024, 1024);
    this.sunLight.shadow.camera.near = 10;
    this.sunLight.shadow.camera.far = 250;
    const d = 80;
    this.sunLight.shadow.camera.left = -d;
    this.sunLight.shadow.camera.right = d;
    this.sunLight.shadow.camera.top = d;
    this.sunLight.shadow.camera.bottom = -d;
    this.scene.add(this.sunLight);

    this.sound = new SoundEngine();
    this.world = new XianxiaWorld(this.scene);
    this.player = new CultivatorPlayer(this.scene);
    this.loadSavedProgress();

    this.combat = new CombatSystem(this.scene, this.sound, {
      onFloatingText: (pos, text, kind) => this.ui.spawnFloatingText(pos, this.camera, text, kind),
      onLog: (msg, tone) => this.ui.log(msg, tone),
      onEnemyDefeated: (enemy) => {
        const dropText = enemy.herbDrop ? ` + ${HERB_DEFS[enemy.herbDrop].name}` : '';
        this.ui.log(
          `Vanquished ${enemy.name}! +${enemy.cultivationReward} Qi, +${enemy.stoneReward} Stones${dropText}.`,
          enemy.isBoss ? 'gold' : 'normal'
        );
        if (enemy.isBoss) {
          this.sound.playBreakthrough();
          this.saveProgress();
        }
      },
    });

    this.tribulation = new TribulationSystem(this.scene, this.combat, this.sound, {
      onComplete: () => {
        const nextStage = this.player.completeBreakthrough();
        this.sound.playBreakthrough();
        this.saveProgress();
        this.ui.log(`Tribulation Survived! You ascended to ${nextStage.realm} (${nextStage.stage})!`, 'gold');
        this.ui.spawnFloatingText(
          this.player.position.clone().add(new THREE.Vector3(0, 3.2, 0)),
          this.camera,
          `${nextStage.realm}!`,
          'crit'
        );
      },
      onFail: () => {
        this.ui.log('The Heavenly Tribulation overwhelmed your meridians. Rest at the Sect and try again.', 'warn');
        this.respawnAtSect();
      },
      onLog: (msg, tone) => this.ui.log(msg, tone),
      onHurtText: (pos, msg, kind) => this.ui.spawnFloatingText(pos, this.camera, msg, kind),
    });

    this.ui = new GameUI({
      onStart: () => {
        this.started = true;
        this.sound.unlock();
        this.sound.playChime(0);
        this.ui.showBiomeBanner('sect');
        this.ui.log(
          'Welcome to Jade Mist Peak. Press F to fly, C to meditate, B for Daos & Alchemy, or E to interact.',
          'gold'
        );
      },
      onSkill: (skill) => this.triggerSkillByName(skill),
      onBreakthrough: () => this.attemptBreakthrough(),
      onConsumeHerb: (herbId) => this.consumeHerb(herbId),
      onSelectDao: (daoId) => this.selectDao(daoId),
      onUpgradeSword: () => this.upgradeSword(),
      onCraftRecipe: (recipeId) => this.craftRecipe(recipeId),
      onToggleAudio: () => this.sound.toggleMute(),
      onCloseDialogue: () => this.ui.hideDialogue(),
      onOpenPouch: () => this.ui.renderPouch(this.player, this.getMilestones()),
    });

    this.bindEvents();
    this.animate();
  }

  private saveProgress(): void {
    try {
      localStorage.setItem(SAVE_KEY, JSON.stringify(this.player.serialize()));
    } catch {
      // Ignore storage quota / private mode errors
    }
  }

  private loadSavedProgress(): void {
    try {
      const raw = localStorage.getItem(SAVE_KEY);
      if (raw) {
        this.player.deserialize(JSON.parse(raw));
      }
    } catch {
      // Ignore corrupted save
    }
  }

  private selectDao(daoId: DaoId): void {
    this.player.setDao(daoId);
    this.sound.playChime(4);
    this.saveProgress();
    const def = DAO_DEFS[daoId];
    this.ui.log(`Attuned to the ${def.name} (${def.cnName})!`, 'gold');
    this.ui.renderPouch(this.player, this.getMilestones());
  }

  private upgradeSword(): void {
    if (this.player.upgradeSword()) {
      this.sound.playBreakthrough();
      this.saveProgress();
      this.ui.log(
        `Tempered your sword into a ${this.player.swordGrade.name} (+${this.player.swordGrade.bonusAttack} Attack)!`,
        'gold'
      );
      this.ui.renderPouch(this.player, this.getMilestones());
    }
  }

  private craftRecipe(recipeId: string): void {
    const rec = ALCHEMY_RECIPES.find((r) => r.id === recipeId);
    if (!rec) return;
    if (this.player.spiritStones < rec.stoneCost) return;
    for (const [hid, need] of Object.entries(rec.ingredients) as [HerbId, number][]) {
      if ((this.player.inventory[hid] ?? 0) < need) return;
    }
    this.player.spiritStones -= rec.stoneCost;
    for (const [hid, need] of Object.entries(rec.ingredients) as [HerbId, number][]) {
      this.player.inventory[hid] -= need;
    }
    this.player.inventory[rec.result] = (this.player.inventory[rec.result] ?? 0) + 1;
    this.sound.playBreakthrough();
    this.saveProgress();
    const res = HERB_DEFS[rec.result];
    this.ui.log(`Concocted 1× ${res.name} (${res.cnName}) in the Pill Furnace!`, 'gold');
    this.ui.renderPouch(this.player, this.getMilestones());
  }

  private bindEvents(): void {
    window.addEventListener('resize', () => {
      this.camera.aspect = window.innerWidth / window.innerHeight;
      this.camera.updateProjectionMatrix();
      this.renderer.setSize(window.innerWidth, window.innerHeight);
    });

    const canvas = this.renderer.domElement;
    canvas.addEventListener('contextmenu', (e) => e.preventDefault());

    canvas.addEventListener('pointerdown', (e) => {
      if (!this.started || this.ui.isModalOpen()) return;
      this.sound.unlock();
      this.isDraggingCamera = true;
      this.pointerDownButton = e.button;
      this.pointerDownPos = { x: e.clientX, y: e.clientY };
      this.pointerMovedDist = 0;
    });

    window.addEventListener('pointermove', (e) => {
      if (!this.isDraggingCamera || !this.started) return;
      this.pointerMovedDist +=
        Math.hypot(e.clientX - this.pointerDownPos.x, e.clientY - this.pointerDownPos.y) * 0.05;
      this.player.cameraYaw -= e.movementX * 0.0055;
      this.player.cameraPitch = THREE.MathUtils.clamp(this.player.cameraPitch + e.movementY * 0.0045, 0.06, 1.15);
    });

    window.addEventListener('pointerup', () => {
      if (this.isDraggingCamera && this.pointerDownButton === 0 && this.pointerMovedDist < 3.5 && !this.ui.isModalOpen()) {
        this.combat.performBasicAttack(this.player);
      }
      this.isDraggingCamera = false;
    });

    canvas.addEventListener(
      'wheel',
      (e) => {
        if (!this.started) return;
        this.player.cameraDistance = THREE.MathUtils.clamp(
          this.player.cameraDistance + e.deltaY * 0.008,
          6.0,
          24.0
        );
      },
      { passive: true }
    );

    window.addEventListener('keydown', (e) => {
      if (!this.started) return;
      const code = e.code;

      if (code === 'Escape') {
        this.ui.togglePouch(false);
        this.ui.toggleHelp(false);
        this.ui.hideDialogue();
        return;
      }
      if (e.repeat) return;
      if (code === 'KeyB' || code === 'Tab') {
        e.preventDefault();
        const opened = this.ui.togglePouch();
        if (opened) this.ui.renderPouch(this.player, this.getMilestones());
        return;
      }
      if (code === 'KeyH') {
        this.ui.toggleHelp();
        return;
      }
      if (code === 'KeyM') {
        this.sound.toggleMute();
        return;
      }
      if (this.ui.isDialogueOpen()) {
        if (code === 'KeyE' || code === 'Space') this.ui.hideDialogue();
        return;
      }
      if (this.ui.isModalOpen()) return;

      switch (code) {
        case 'KeyW': case 'ArrowUp': this.input.forward = true; break;
        case 'KeyS': case 'ArrowDown': this.input.backward = true; break;
        case 'KeyA': case 'ArrowLeft': this.input.left = true; break;
        case 'KeyD': case 'ArrowRight': this.input.right = true; break;
        case 'Space':
          e.preventDefault();
          if (!this.input.jump) this.player.triggerJump();
          this.input.jump = true;
          break;
        case 'ShiftLeft': case 'ShiftRight':
          if (!this.input.dodge && !this.player.isFlying) {
            if (this.player.triggerDodge(this.input)) {
              this.sound.playSwordSwing(1);
            }
          }
          this.input.dodge = true;
          break;
        case 'KeyF': this.triggerSkillByName('flight'); break;
        case 'KeyC': this.triggerSkillByName('meditate'); break;
        case 'KeyQ': this.triggerSkillByName('herb'); break;
        case 'KeyE': this.handleInteract(); break;
        case 'KeyT': this.attemptBreakthrough(); break;
        case 'Digit1': this.triggerSkillByName('slash'); break;
        case 'Digit2': this.triggerSkillByName('myriad'); break;
        case 'Digit3': this.triggerSkillByName('lotus'); break;
        case 'Digit4': this.triggerSkillByName('thunder'); break;
        case 'Digit5': this.triggerSkillByName('phoenix'); break;
        case 'Digit6': this.triggerSkillByName('domain'); break;
      }
    });

    window.addEventListener('keyup', (e) => {
      switch (e.code) {
        case 'KeyW': case 'ArrowUp': this.input.forward = false; break;
        case 'KeyS': case 'ArrowDown': this.input.backward = false; break;
        case 'KeyA': case 'ArrowLeft': this.input.left = false; break;
        case 'KeyD': case 'ArrowRight': this.input.right = false; break;
        case 'Space': this.input.jump = false; break;
        case 'ShiftLeft': case 'ShiftRight': this.input.dodge = false; break;
      }
    });
  }

  private triggerSkillByName(skill: string): void {
    if (!this.started) return;
    switch (skill) {
      case 'basic': this.combat.performBasicAttack(this.player); break;
      case 'slash': this.combat.castSwordQiSlash(this.player); break;
      case 'myriad': this.combat.castMyriadSwords(this.player); break;
      case 'lotus': this.combat.castLotusBarrier(this.player); break;
      case 'thunder': this.combat.castThunderPalm(this.player); break;
      case 'phoenix': this.combat.castPhoenixWave(this.player); break;
      case 'domain': this.combat.castSwordDomain(this.player); break;
      case 'flight': {
        const now = performance.now();
        if (now - this.lastFlightToggle < 280) break;
        this.lastFlightToggle = now;
        const active = this.player.toggleFlight();
        this.sound.playChime(active ? 4 : 1);
        this.ui.log(active ? 'Mounted your Spirit Sword! Space ascends, Shift boosts/descends.' : 'Dismounted Spirit Sword.');
        break;
      }
      case 'meditate': {
        const now = performance.now();
        if (now - this.lastMeditateToggle < 280) break;
        this.lastMeditateToggle = now;
        const active = this.player.toggleMeditate();
        if (active) {
          this.sound.playChime(2);
          this.ui.log('Entered lotus meditation, drawing Heaven-Earth Spirit Qi.');
        }
        break;
      }
      case 'herb': {
        const order: HerbId[] = [
          'nine_turn_pill',
          'foundation_pill',
          'starlight_core',
          'crimson_flame',
          'azure_lotus',
          'jade_dew',
        ];
        const found = order.find((id) => (this.player.inventory[id] ?? 0) > 0);
        if (found) this.consumeHerb(found);
        else this.ui.log('No spirit herbs or pills in your pouch.', 'warn');
        break;
      }
    }
  }

  private consumeHerb(herbId: HerbId): void {
    const count = this.player.inventory[herbId] ?? 0;
    if (count <= 0) return;
    const def = HERB_DEFS[herbId];
    const potency = this.player.daoId === 'lotus' ? 1.3 : 1.0;

    this.player.inventory[herbId] = count - 1;
    const hpGain = Math.round(def.hpRestore * potency);
    const qiGain = Math.round(def.qiRestore * potency);
    const cultGain = Math.round(def.cultivationGain * potency);

    this.player.hp = Math.min(this.player.maxHp, this.player.hp + hpGain);
    this.player.qi = Math.min(this.player.maxQi, this.player.qi + qiGain);
    this.player.addCultivation(cultGain);

    if (def.tribResistDuration) this.player.tribResistTimer = Math.max(this.player.tribResistTimer, def.tribResistDuration);
    if (def.atkBuffDuration) this.player.atkBuffTimer = Math.max(this.player.atkBuffTimer, def.atkBuffDuration);

    this.sound.playChime(5);
    this.saveProgress();
    this.ui.spawnFloatingText(
      this.player.position.clone().add(new THREE.Vector3(0, 2.4, 0)),
      this.camera,
      `+${cultGain} Qi`,
      'heal'
    );
    this.ui.log(`Refined ${def.name}: +${hpGain} HP, +${qiGain} Qi, +${cultGain} Cultivation.`, 'gold');
    this.ui.renderPouch(this.player, this.getMilestones());
  }

  private attemptBreakthrough(): void {
    if (this.tribulation.active) return;
    if (!this.player.canBreakthrough) {
      this.ui.log('Your dantian Qi is not yet full for a breakthrough.', 'warn');
      return;
    }

    const stage = this.player.stage;
    if (stage.isMajorBreakthrough) {
      this.player.isMeditating = false;
      this.tribulation.start(this.player, stage.tribulationStrikes);
    } else {
      const next = this.player.completeBreakthrough();
      this.tribulation.spawnAscensionPillar(this.player.position);
      this.sound.playBreakthrough();
      this.saveProgress();
      this.ui.log(`Breakthrough succeeded! You reached ${next.realm} (${next.stage}).`, 'gold');
      this.ui.spawnFloatingText(
        this.player.position.clone().add(new THREE.Vector3(0, 3.0, 0)),
        this.camera,
        `${next.realm} ${next.stage}!`,
        'crit'
      );
    }
  }

  private findNearestInteraction(): { label: string; action: () => void } | null {
    const p = this.player.position;

    if (!this.player.inSecretRealm) {
      for (const herb of this.world.herbs) {
        if (herb.collected) continue;
        if (herb.position.distanceTo(p) < 3.4) {
          const def = HERB_DEFS[herb.herbId];
          return {
            label: `Harvest ${def.name} (${def.cnName})`,
            action: () => {
              herb.collected = true;
              herb.mesh.visible = false;
              herb.respawnTimer = 35;
              this.player.inventory[herb.herbId] = (this.player.inventory[herb.herbId] ?? 0) + 1;
              this.player.herbsCollected++;
              this.sound.playChime(3);
              this.ui.log(`Harvested ${def.name} (${def.cnName}). Press Q to refine or B for Alchemy.`, 'gold');
              this.ui.spawnFloatingText(herb.position.clone().add(new THREE.Vector3(0, 1.5, 0)), this.camera, `+1 ${def.name}`, 'qi');
            },
          };
        }
      }
    }

    for (const pt of this.world.interactables) {
      if (pt.position.distanceTo(p) < pt.radius) {
        return {
          label: pt.label,
          action: () => this.runInteractable(pt.kind),
        };
      }
    }
    return null;
  }

  private handleInteract(): void {
    const nearest = this.findNearestInteraction();
    if (nearest) nearest.action();
  }

  private runInteractable(kind: 'elder' | 'stele' | 'cauldron' | 'portal_enter' | 'portal_exit'): void {
    this.sound.playChime(1);
    if (kind === 'cauldron') {
      const opened = this.ui.togglePouch(true);
      if (opened) this.ui.renderPouch(this.player, this.getMilestones());
      return;
    }
    if (kind === 'elder') {
      const stage = this.player.stage;
      let msg = '';
      if (this.player.bossDefeated && this.player.demonLordDefeated) {
        msg = `Immortal legends will sing of your name! Both the Ancient Sword Remnant and the Heavenly Demon Lord have fallen to your ${this.player.dao.name}. Ascend through Void Refinement toward Mahayana Immortality!`;
      } else if (this.player.stageIndex < 3) {
        msg = `Greetings, disciple of the ${this.player.dao.name}. Meditate [C] within our Spirit Gathering Array for 3× Qi, use the Bronze Cauldron [E] to concoct Foundation Pills and temper your Spirit Sword, or fly [F] to the floating sky islands for rare relics!`;
      } else {
        msg = `Your ${stage.realm} aura shakes the clouds! Enter the Secret Realm portal in the northeast Sword Ruins to challenge the Ancient Sword Remnant, or confront the Heavenly Demon Lord deep within the northwest Crimson Demon Rift.`;
      }
      const totalHerbs = Object.values(this.player.inventory).reduce((a, b) => a + b, 0);
      if (totalHerbs === 0) {
        this.player.inventory.jade_dew += 1;
        msg += ' Take this Jade Dew Grass from the sect treasury.';
      }
      this.ui.showDialogue('Elder Qingfeng · Azure Cloud Sect', msg);
    } else if (kind === 'stele') {
      this.ui.showDialogue(
        'Azure Cloud Dao Stele',
        '“Seven Great Realms climb toward Immortality: Qi Condensation, Foundation Establishment, Golden Core, Nascent Soul, Soul Formation, Void Refinement, and Mahayana Immortal. Concoct Foundation Pills [B] to soften Heavenly Tribulations, and master Vermilion Phoenix [5] & Spatial Sword Domain [6].”'
      );
    } else if (kind === 'portal_enter') {
      this.player.inSecretRealm = true;
      this.player.isFlying = false;
      this.player.position.set(
        SECRET_REALM_CENTER.x,
        SECRET_REALM_CENTER.y + 0.5,
        SECRET_REALM_CENTER.z + SECRET_REALM_RADIUS - 8
      );
      this.player.velocity.set(0, 0, 0);
      this.ui.showBiomeBanner('secret_realm');
      this.ui.log('Stepped into the Celestial Sword Secret Realm! The Ancient Sword Remnant awaits.', 'gold');
    } else if (kind === 'portal_exit') {
      this.player.inSecretRealm = false;
      this.player.isFlying = false;
      this.player.position.set(
        SECT_PORTAL_POS.x - 5,
        getTerrainHeight(SECT_PORTAL_POS.x - 5, SECT_PORTAL_POS.z + 5, false) + 0.5,
        SECT_PORTAL_POS.z + 5
      );
      this.player.velocity.set(0, 0, 0);
      this.ui.showBiomeBanner('ruins');
      this.ui.log('Returned to the Ancient Sword Ruins.');
    }
  }

  private respawnAtSect(): void {
    this.player.inSecretRealm = false;
    this.player.isFlying = false;
    this.player.isMeditating = false;
    this.player.hp = this.player.maxHp;
    this.player.qi = this.player.maxQi;
    this.player.position.set(
      SECT_ARRAY_CENTER.x,
      getTerrainHeight(SECT_ARRAY_CENTER.x, SECT_ARRAY_CENTER.z, false) + 0.5,
      SECT_ARRAY_CENTER.z
    );
    this.player.velocity.set(0, 0, 0);
    this.ui.log('Your spirit returned safely to the Azure Cloud Sect Sanctuary.', 'gold');
  }

  private getMilestones(): Milestone[] {
    return [
      { id: 'herb', label: 'Harvest a Spirit Herb in the wild', done: this.player.herbsCollected > 0 },
      { id: 'combat', label: 'Defeat 5 Spirit Beasts or Rogues', done: this.player.enemiesDefeated >= 5 },
      { id: 'sword', label: 'Temper your Spirit Sword to Spirit-Grade+', done: this.player.swordLevel >= 1 },
      { id: 'foundation', label: 'Ascend to Foundation Establishment', done: this.player.stageIndex >= 3 },
      { id: 'core', label: 'Condense a Golden Core', done: this.player.stageIndex >= 5 },
      { id: 'boss', label: 'Vanquish the Ancient Sword Remnant', done: this.player.bossDefeated },
      { id: 'demon', label: 'Slay the Heavenly Demon Lord (Rift Boss)', done: this.player.demonLordDefeated },
    ];
  }

  private animate = (): void => {
    requestAnimationFrame(this.animate);
    const dt = Math.min(0.05, this.clock.getDelta());
    this.elapsed += dt;

    // FPS counter update every 0.5s
    this.frameCounter++;
    this.fpsAccum += dt;
    if (this.fpsAccum >= 0.5) {
      this.currentFps = Math.round(this.frameCounter / this.fpsAccum);
      this.frameCounter = 0;
      this.fpsAccum = 0;
    }

    this.world.update(dt, this.elapsed);

    if (!this.started) {
      const ang = this.elapsed * 0.14;
      this.camera.position.set(Math.sin(ang) * 34, 21 + Math.sin(ang * 1.5) * 2.5, Math.cos(ang) * 34);
      this.camera.lookAt(0, 10, -4);
      this.renderer.render(this.scene, this.camera);
      return;
    }

    this.autoSaveTimer += dt;
    if (this.autoSaveTimer >= 12) {
      this.autoSaveTimer = 0;
      this.saveProgress();
    }

    const biomeId: BiomeId = getBiomeAt(this.player.position.x, this.player.position.z, this.player.inSecretRealm);
    this.ui.showBiomeBanner(biomeId);

    const distToArray = Math.hypot(
      this.player.position.x - SECT_ARRAY_CENTER.x,
      this.player.position.z - SECT_ARRAY_CENTER.z
    );
    const inSectArray = !this.player.inSecretRealm && distToArray < 6.2;
    const qiMultiplier = inSectArray ? 3.0 : BIOMES[biomeId].qiMultiplier;

    if (!this.ui.isModalOpen()) {
      this.player.update(dt, this.elapsed, this.input, qiMultiplier);
    }
    this.combat.update(dt, this.elapsed, this.player, this.camera);
    this.tribulation.update(dt, this.elapsed, this.player);

    if (this.player.hp <= 0 && !this.tribulation.active) {
      this.ui.log('Your vitality was depleted! Returning to Jade Mist Peak to recover.', 'warn');
      this.respawnAtSect();
    }

    this.player.updateCamera(this.camera, dt);

    this._targetSky.setHex(this.tribulation.active ? 0x1c2836 : BIOMES[biomeId].skyColor);
    this._targetFog.setHex(this.tribulation.active ? 0x263547 : BIOMES[biomeId].fogColor);
    this.currentSkyColor.lerp(this._targetSky, dt * 1.8);
    this.currentFogColor.lerp(this._targetFog, dt * 1.8);
    this.scene.background = this.currentSkyColor;
    this.fog.color.copy(this.currentFogColor);
    this.fog.density = THREE.MathUtils.lerp(
      this.fog.density,
      this.tribulation.active ? 0.0082 : BIOMES[biomeId].fogDensity,
      dt * 1.8
    );

    const nearestInteract = this.findNearestInteraction();
    const activeBoss = this.combat.getActiveBoss(this.player);
    this.ui.updateHud(
      this.player,
      this.combat,
      this.tribulation,
      this.world,
      biomeId,
      qiMultiplier,
      nearestInteract ? nearestInteract.label : null,
      activeBoss,
      this.currentFps,
      this.renderer.info.render.calls
    );

    this.renderer.render(this.scene, this.camera);
  };
}
