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
  SWORD_GRADES,
} from './types';
import { CultivatorPlayer } from './player';
import { CombatSystem, EnemyEntity } from './combat';
import { TribulationSystem } from './tribulation';
import {
  XianxiaWorld,
  SECT_PORTAL_POS,
  WORLD_HALF_SIZE,
  SECRET_REALM_CENTER,
  SECRET_REALM_RADIUS,
} from './world';

export class GameUI {
  private hudEl = document.getElementById('hud')!;
  private titleOverlay = document.getElementById('title-overlay')!;
  private floatingLayer = document.getElementById('floating-text-layer')!;
  private eventLog = document.getElementById('event-log')!;

  private realmSeal = document.getElementById('realm-seal')!;
  private realmName = document.getElementById('realm-name')!;
  private realmStage = document.getElementById('realm-stage')!;
  private realmSub = document.getElementById('realm-sub')!;
  private hpText = document.getElementById('hp-text')!;
  private hpBar = document.getElementById('hp-bar')!;
  private shieldBar = document.getElementById('shield-bar')!;
  private qiText = document.getElementById('qi-text')!;
  private qiBar = document.getElementById('qi-bar')!;
  private cultText = document.getElementById('cult-text')!;
  private cultBar = document.getElementById('cult-bar')!;
  private btBtn = document.getElementById('breakthrough-btn')!;

  private chipFlight = document.getElementById('chip-flight')!;
  private chipDao = document.getElementById('chip-dao')!;
  private chipStones = document.getElementById('chip-stones')!;
  private chipMeditate = document.getElementById('chip-meditate')!;
  private chipBuff = document.getElementById('chip-buff')!;
  private chipTrib = document.getElementById('chip-tribulation')!;
  private perfReadout = document.getElementById('perf-readout')!;

  private biomeLabel = document.getElementById('biome-label')!;
  private qiDensityLabel = document.getElementById('qi-density-label')!;
  private worldBanner = document.getElementById('world-banner')!;
  private bannerCn = document.getElementById('banner-cn')!;
  private bannerEn = document.getElementById('banner-en')!;

  private bossHud = document.getElementById('boss-hud')!;
  private bossName = document.getElementById('boss-name')!;
  private bossRealm = document.getElementById('boss-realm')!;
  private bossHpBar = document.getElementById('boss-hp-bar')!;

  private tribHud = document.getElementById('tribulation-hud')!;
  private tribSub = document.getElementById('trib-sub')!;
  private tribBar = document.getElementById('trib-bar')!;

  private interactPrompt = document.getElementById('interact-prompt')!;
  private interactText = document.getElementById('interact-text')!;
  private herbCountEl = document.getElementById('herb-count')!;

  private slotFlight = document.getElementById('slot-flight')!;
  private slotMeditate = document.getElementById('slot-meditate')!;

  private dialogueBox = document.getElementById('dialogue-box')!;
  private dialogueSpeaker = document.getElementById('dialogue-speaker')!;
  private dialogueText = document.getElementById('dialogue-text')!;

  private pouchModal = document.getElementById('pouch-modal')!;
  private daoStats = document.getElementById('dao-stats')!;
  private daoList = document.getElementById('dao-list')!;
  private swordForgeBox = document.getElementById('sword-forge-box')!;
  private alchemyList = document.getElementById('alchemy-list')!;
  private milestoneList = document.getElementById('milestone-list')!;
  private inventoryList = document.getElementById('inventory-list')!;

  private helpModal = document.getElementById('help-modal')!;
  private minimapCtx: CanvasRenderingContext2D;

  private bannerTimeout: number | null = null;
  private lastBiome: BiomeId | null = null;
  private lastMinimapDraw = 0;
  private textCache = new Map<HTMLElement, string>();

  constructor(callbacks: {
    onStart: () => void;
    onSkill: (skill: string) => void;
    onBreakthrough: () => void;
    onConsumeHerb: (herbId: HerbId) => void;
    onSelectDao: (daoId: DaoId) => void;
    onUpgradeSword: () => void;
    onCraftRecipe: (recipeId: string) => void;
    onToggleAudio: () => boolean;
    onCloseDialogue: () => void;
    onOpenPouch: () => void;
  }) {
    const minimapCanvas = document.getElementById('minimap-canvas') as HTMLCanvasElement;
    this.minimapCtx = minimapCanvas.getContext('2d')!;

    document.getElementById('btn-start-game')!.addEventListener('click', () => {
      this.titleOverlay.classList.add('hidden');
      this.hudEl.classList.remove('hidden');
      callbacks.onStart();
    });

    document.getElementById('btn-title-help')!.addEventListener('click', () => this.toggleHelp(true));
    document.getElementById('btn-help')!.addEventListener('click', () => this.toggleHelp());
    document.getElementById('close-help')!.addEventListener('click', () => this.toggleHelp(false));

    document.getElementById('btn-pouch')!.addEventListener('click', () => {
      const opened = this.togglePouch();
      if (opened) callbacks.onOpenPouch();
    });
    document.getElementById('close-pouch')!.addEventListener('click', () => this.togglePouch(false));

    document.getElementById('btn-audio')!.addEventListener('click', (e) => {
      const muted = callbacks.onToggleAudio();
      (e.currentTarget as HTMLButtonElement).textContent = muted ? 'Muted' : 'Sound';
    });

    this.btBtn.addEventListener('click', () => callbacks.onBreakthrough());
    document.getElementById('dialogue-close')!.addEventListener('click', () => callbacks.onCloseDialogue());

    document.querySelectorAll<HTMLButtonElement>('.skill-slot').forEach((btn) => {
      btn.addEventListener('click', () => {
        const skill = btn.dataset.skill;
        if (skill) callbacks.onSkill(skill);
      });
    });

    this.pouchModal.addEventListener('click', (e) => {
      const target = e.target as HTMLElement;
      const consumeBtn = target.closest<HTMLButtonElement>('[data-consume-herb]');
      if (consumeBtn) {
        callbacks.onConsumeHerb(consumeBtn.dataset.consumeHerb as HerbId);
        return;
      }
      const daoBtn = target.closest<HTMLButtonElement>('[data-select-dao]');
      if (daoBtn) {
        callbacks.onSelectDao(daoBtn.dataset.selectDao as DaoId);
        return;
      }
      const forgeBtn = target.closest<HTMLButtonElement>('[data-upgrade-sword]');
      if (forgeBtn) {
        callbacks.onUpgradeSword();
        return;
      }
      const craftBtn = target.closest<HTMLButtonElement>('[data-craft-recipe]');
      if (craftBtn) {
        callbacks.onCraftRecipe(craftBtn.dataset.craftRecipe!);
      }
    });
  }

  private setText(el: HTMLElement, value: string): void {
    if (this.textCache.get(el) === value) return;
    this.textCache.set(el, value);
    el.textContent = value;
  }

  public isModalOpen(): boolean {
    return (
      !this.titleOverlay.classList.contains('hidden') ||
      !this.pouchModal.classList.contains('hidden') ||
      !this.helpModal.classList.contains('hidden') ||
      !this.dialogueBox.classList.contains('hidden')
    );
  }

  public togglePouch(force?: boolean): boolean {
    const show = force !== undefined ? force : this.pouchModal.classList.contains('hidden');
    this.pouchModal.classList.toggle('hidden', !show);
    if (show) this.helpModal.classList.add('hidden');
    return show;
  }

  public toggleHelp(force?: boolean): boolean {
    const show = force !== undefined ? force : this.helpModal.classList.contains('hidden');
    this.helpModal.classList.toggle('hidden', !show);
    if (show) this.pouchModal.classList.add('hidden');
    return show;
  }

  public showDialogue(speaker: string, text: string): void {
    this.dialogueSpeaker.textContent = speaker;
    this.dialogueText.textContent = text;
    this.dialogueBox.classList.remove('hidden');
  }

  public hideDialogue(): void {
    this.dialogueBox.classList.add('hidden');
  }

  public isDialogueOpen(): boolean {
    return !this.dialogueBox.classList.contains('hidden');
  }

  public log(message: string, tone: 'normal' | 'gold' | 'warn' = 'normal'): void {
    const el = document.createElement('div');
    el.className = `log-entry ${tone === 'normal' ? '' : tone}`;
    el.textContent = message;
    this.eventLog.appendChild(el);
    while (this.eventLog.children.length > 4) {
      this.eventLog.firstChild?.remove();
    }
    window.setTimeout(() => el.remove(), 6500);
  }

  public spawnFloatingText(
    worldPos: THREE.Vector3,
    camera: THREE.Camera,
    text: string,
    kind: 'dmg' | 'crit' | 'qi' | 'heal' | 'hurt'
  ): void {
    const projected = worldPos.clone().project(camera);
    if (projected.z > 1) return;
    const x = (projected.x * 0.5 + 0.5) * window.innerWidth;
    const y = (-projected.y * 0.5 + 0.5) * window.innerHeight;

    const el = document.createElement('div');
    el.className = `float-text ${kind}`;
    el.textContent = text;
    el.style.left = `${x}px`;
    el.style.top = `${y}px`;
    this.floatingLayer.appendChild(el);
    window.setTimeout(() => el.remove(), 960);
  }

  public showBiomeBanner(biomeId: BiomeId): void {
    if (this.lastBiome === biomeId) return;
    this.lastBiome = biomeId;
    const info = BIOMES[biomeId];
    this.bannerCn.textContent = info.cnName;
    this.bannerEn.textContent = info.name;
    this.worldBanner.classList.remove('hidden');
    if (this.bannerTimeout) window.clearTimeout(this.bannerTimeout);
    this.bannerTimeout = window.setTimeout(() => {
      this.worldBanner.classList.add('hidden');
    }, 3200);
  }

  public renderPouch(player: CultivatorPlayer, milestones: Milestone[]): void {
    const s = player.stage;
    this.daoStats.innerHTML = `
      <div class="stat-row"><span>Realm</span><strong>${s.realm} (${s.stage})</strong></div>
      <div class="stat-row"><span>Attuned Dao</span><strong>${player.dao.name}</strong></div>
      <div class="stat-row"><span>Effective Attack</span><strong>${player.attackPower}</strong></div>
      <div class="stat-row"><span>Spirit Stones (灵石)</span><strong>${player.spiritStones}</strong></div>
      <div class="stat-row"><span>Myriad Blades / Flight</span><strong>${s.myriadCount} Blades · ${player.effectiveFlightSpeed} m/s</strong></div>
    `;

    // 4 Selectable Daos
    this.daoList.innerHTML = (Object.keys(DAO_DEFS) as DaoId[])
      .map((id) => {
        const d = DAO_DEFS[id];
        const active = player.daoId === id;
        return `
          <div class="dao-card ${active ? 'active-dao' : ''}">
            <div>
              <div class="dao-card-title">${d.name} · ${d.cnName}</div>
              <div class="dao-card-desc">${d.summary}</div>
            </div>
            <button class="${active ? 'btn-secondary' : 'btn-primary'} btn-small" type="button" data-select-dao="${id}">
              ${active ? 'Attuned' : 'Attune Dao'}
            </button>
          </div>`;
      })
      .join('');

    // Sword Tempering Forge
    const curSword = player.swordGrade;
    const nextSword = SWORD_GRADES[player.swordLevel + 1];
    if (nextSword) {
      const canAfford = player.spiritStones >= nextSword.stoneCost;
      this.swordForgeBox.innerHTML = `
        <div class="inv-item">
          <div>
            <div class="inv-title">${curSword.name} (${curSword.cnName})</div>
            <div class="inv-desc">Next: ${nextSword.name} (+${nextSword.bonusAttack} Attack) · Cost: ${nextSword.stoneCost} Spirit Stones</div>
          </div>
          <button class="${canAfford ? 'btn-primary' : 'btn-secondary'} btn-small" type="button" data-upgrade-sword="1" ${canAfford ? '' : 'disabled'}>
            Temper
          </button>
        </div>`;
    } else {
      this.swordForgeBox.innerHTML = `
        <div class="inv-item">
          <div>
            <div class="inv-title">${curSword.name} (${curSword.cnName})</div>
            <div class="inv-desc">Peak Immortal Sword Grade achieved (+${curSword.bonusAttack} Attack).</div>
          </div>
        </div>`;
    }

    // Pill Alchemy Furnace
    this.alchemyList.innerHTML = ALCHEMY_RECIPES.map((rec) => {
      const resDef = HERB_DEFS[rec.result];
      const ingParts = (Object.keys(rec.ingredients) as HerbId[]).map((hid) => {
        const need = rec.ingredients[hid] ?? 0;
        const have = player.inventory[hid] ?? 0;
        return `${HERB_DEFS[hid].name} ${have}/${need}`;
      });
      const hasIngredients = (Object.keys(rec.ingredients) as HerbId[]).every(
        (hid) => (player.inventory[hid] ?? 0) >= (rec.ingredients[hid] ?? 0)
      );
      const canCraft = hasIngredients && player.spiritStones >= rec.stoneCost;
      return `
        <div class="inv-item">
          <div>
            <div class="inv-title">${resDef.name} · ${resDef.cnName}</div>
            <div class="inv-desc">${ingParts.join(' + ')} + ${rec.stoneCost} Stones</div>
          </div>
          <button class="${canCraft ? 'btn-primary' : 'btn-secondary'} btn-small" type="button" data-craft-recipe="${rec.id}" ${canCraft ? '' : 'disabled'}>
            Concoct
          </button>
        </div>`;
    }).join('');

    // Milestones
    this.milestoneList.innerHTML = milestones
      .map(
        (m) =>
          `<li class="milestone-item ${m.done ? 'done' : ''}"><span>${m.label}</span><span>${m.done ? 'Completed' : 'In Progress'}</span></li>`
      )
      .join('');

    // Spirit Herbs & Pills Inventory
    const herbEntries = (Object.keys(HERB_DEFS) as HerbId[])
      .map((id) => ({ def: HERB_DEFS[id], count: player.inventory[id] ?? 0 }))
      .filter((x) => x.count > 0);

    if (herbEntries.length === 0) {
      this.inventoryList.innerHTML = `<div class="inv-item"><div class="inv-desc">No spirit herbs or pills in pouch. Explore Emerald Bamboo Valley, Floating Sky Islands, or Crimson Demon Rift.</div></div>`;
    } else {
      this.inventoryList.innerHTML = herbEntries
        .map(
          ({ def, count }) => `
          <div class="inv-item">
            <div>
              <div class="inv-title">${def.name} · ${def.cnName} (×${count})</div>
              <div class="inv-desc">${def.description}</div>
            </div>
            <button class="btn-primary btn-small" type="button" data-consume-herb="${def.id}">Refine</button>
          </div>`
        )
        .join('');
    }
  }

  public updateHud(
    player: CultivatorPlayer,
    combat: CombatSystem,
    tribulation: TribulationSystem,
    world: XianxiaWorld,
    biomeId: BiomeId,
    qiMultiplier: number,
    interactLabel: string | null,
    activeBoss: EnemyEntity | null,
    fps: number,
    drawCalls: number
  ): void {
    const s = player.stage;
    this.setText(this.realmSeal, s.seal);
    this.setText(this.realmName, s.realm);
    this.setText(this.realmStage, s.stage);
    this.setText(this.realmSub, s.subtitle);

    this.setText(
      this.hpText,
      `${Math.ceil(player.hp)} / ${player.maxHp}${player.shield > 0 ? ` (+${Math.ceil(player.shield)})` : ''}`
    );
    this.hpBar.style.width = `${(player.hp / player.maxHp) * 100}%`;
    this.shieldBar.style.width = `${Math.min(100, (player.shield / player.maxHp) * 100)}%`;

    this.setText(this.qiText, `${Math.floor(player.qi)} / ${player.maxQi}`);
    this.qiBar.style.width = `${(player.qi / player.maxQi) * 100}%`;

    this.setText(this.cultText, `${Math.floor(player.cultivation)} / ${s.qiRequired}`);
    this.cultBar.style.width = `${Math.min(100, (player.cultivation / s.qiRequired) * 100)}%`;

    this.btBtn.classList.toggle('hidden', !player.canBreakthrough || tribulation.active);

    // Stance & Dao chips
    this.setText(this.chipFlight, player.isFlying ? 'Sword Flight: Active' : 'Sword Flight: Grounded');
    this.chipFlight.classList.toggle('active', player.isFlying);
    this.slotFlight.classList.toggle('active-toggle', player.isFlying);

    this.setText(this.chipDao, player.dao.name);
    this.setText(this.chipStones, `${player.spiritStones} Stones`);

    this.chipMeditate.classList.toggle('hidden', !player.isMeditating);
    this.chipMeditate.classList.toggle('active', player.isMeditating);
    this.setText(this.chipMeditate, `Meditating · Qi ×${(qiMultiplier * player.dao.meditateMult).toFixed(1)}`);
    this.slotMeditate.classList.toggle('active-toggle', player.isMeditating);

    const hasBuff = player.atkBuffTimer > 0 || player.tribResistTimer > 0;
    this.chipBuff.classList.toggle('hidden', !hasBuff);
    if (hasBuff) {
      const parts: string[] = [];
      if (player.atkBuffTimer > 0) parts.push(`+35% Atk ${Math.ceil(player.atkBuffTimer)}s`);
      if (player.tribResistTimer > 0) parts.push(`Trib Resist ${Math.ceil(player.tribResistTimer)}s`);
      this.setText(this.chipBuff, parts.join(' · '));
      this.chipBuff.classList.add('active');
    }

    this.chipTrib.classList.toggle('hidden', !tribulation.active);
    this.chipTrib.classList.add('danger');

    this.setText(this.biomeLabel, BIOMES[biomeId].name);
    this.setText(this.qiDensityLabel, `Qi ×${qiMultiplier.toFixed(1)}`);
    this.setText(this.perfReadout, `${fps} FPS · ${drawCalls} draws`);

    // Boss bar
    if (activeBoss) {
      this.bossHud.classList.remove('hidden');
      this.setText(this.bossName, activeBoss.name);
      this.setText(this.bossRealm, activeBoss.realmLabel);
      this.bossHpBar.style.width = `${(activeBoss.hp / activeBoss.maxHp) * 100}%`;
    } else {
      this.bossHud.classList.add('hidden');
    }

    // Tribulation bar
    if (tribulation.active) {
      this.tribHud.classList.remove('hidden');
      this.setText(
        this.tribSub,
        `Endure heavenly lightning (${tribulation.completedStrikes} / ${tribulation.totalStrikes} survived)`
      );
      this.tribBar.style.width = `${(tribulation.completedStrikes / Math.max(1, tribulation.totalStrikes)) * 100}%`;
    } else {
      this.tribHud.classList.add('hidden');
    }

    // Interact prompt
    if (interactLabel && !this.isDialogueOpen()) {
      this.interactPrompt.classList.remove('hidden');
      this.setText(this.interactText, interactLabel);
    } else {
      this.interactPrompt.classList.add('hidden');
    }

    const totalHerbs = Object.values(player.inventory).reduce((a, b) => a + b, 0);
    this.setText(this.herbCountEl, String(totalHerbs));

    // Cooldown overlays
    this.updateCooldownEl('cd-basic', combat.skillCooldowns.basic);
    this.updateCooldownEl('cd-1', combat.skillCooldowns.slash);
    this.updateCooldownEl('cd-2', combat.skillCooldowns.myriad);
    this.updateCooldownEl('cd-3', combat.skillCooldowns.lotus);
    this.updateCooldownEl('cd-4', combat.skillCooldowns.thunder);
    this.updateCooldownEl('cd-5', combat.skillCooldowns.phoenix);
    this.updateCooldownEl('cd-6', combat.skillCooldowns.domain);

    // Throttle minimap redraw to ~14 FPS for smooth performance
    const now = performance.now();
    if (now - this.lastMinimapDraw > 70) {
      this.lastMinimapDraw = now;
      this.drawMinimap(player, combat, world);
    }
  }

  private updateCooldownEl(id: string, remaining: number): void {
    const el = document.getElementById(id);
    if (!el) return;
    if (remaining > 0.05) {
      el.classList.add('cooling');
      this.setText(el, remaining >= 1 ? remaining.toFixed(0) : remaining.toFixed(1));
    } else {
      el.classList.remove('cooling');
      this.setText(el, '');
    }
  }

  private drawMinimap(player: CultivatorPlayer, combat: CombatSystem, world: XianxiaWorld): void {
    const ctx = this.minimapCtx;
    const w = 164;
    const h = 164;
    ctx.clearRect(0, 0, w, h);

    if (player.inSecretRealm) {
      ctx.fillStyle = '#182836';
      ctx.fillRect(0, 0, w, h);
      ctx.strokeStyle = '#68d4f0';
      ctx.lineWidth = 2;
      ctx.beginPath();
      ctx.arc(w / 2, h / 2, 64, 0, Math.PI * 2);
      ctx.stroke();

      const mapSr = (pos: THREE.Vector3) => ({
        x: w / 2 + ((pos.x - SECRET_REALM_CENTER.x) / SECRET_REALM_RADIUS) * 62,
        y: h / 2 + ((pos.z - SECRET_REALM_CENTER.z) / SECRET_REALM_RADIUS) * 62,
      });

      const exitP = mapSr(new THREE.Vector3(SECRET_REALM_CENTER.x, 0, SECRET_REALM_CENTER.z + SECRET_REALM_RADIUS - 5));
      ctx.fillStyle = '#f0c75e';
      ctx.beginPath();
      ctx.arc(exitP.x, exitP.y, 4, 0, Math.PI * 2);
      ctx.fill();

      for (const e of combat.enemies) {
        if (!e.alive || !e.inSecretRealm) continue;
        const p = mapSr(e.position);
        ctx.fillStyle = '#e85f4b';
        ctx.beginPath();
        ctx.arc(p.x, p.y, 5, 0, Math.PI * 2);
        ctx.fill();
      }

      const pp = mapSr(player.position);
      this.drawPlayerArrow(ctx, pp.x, pp.y, player.facingYaw);
      return;
    }

    ctx.fillStyle = '#1d362d';
    ctx.fillRect(0, 0, w, h);
    ctx.fillStyle = '#3d2424';
    ctx.fillRect(0, 0, w * 0.45, h * 0.55);
    ctx.fillStyle = '#243542';
    ctx.fillRect(w * 0.55, 0, w * 0.45, h * 0.44);

    ctx.fillStyle = '#2d574a';
    ctx.beginPath();
    ctx.arc(w / 2, h / 2, 22, 0, Math.PI * 2);
    ctx.fill();

    const toMap = (x: number, z: number) => ({
      x: ((x + WORLD_HALF_SIZE) / (WORLD_HALF_SIZE * 2)) * w,
      y: ((z + WORLD_HALF_SIZE) / (WORLD_HALF_SIZE * 2)) * h,
    });

    const sectP = toMap(0, 0);
    ctx.fillStyle = '#e5bc69';
    ctx.beginPath();
    ctx.arc(sectP.x, sectP.y, 4, 0, Math.PI * 2);
    ctx.fill();

    const portalP = toMap(SECT_PORTAL_POS.x, SECT_PORTAL_POS.z);
    ctx.fillStyle = '#69b5de';
    ctx.beginPath();
    ctx.arc(portalP.x, portalP.y, 4.5, 0, Math.PI * 2);
    ctx.fill();

    ctx.fillStyle = '#59c4ac';
    for (const herb of world.herbs) {
      if (herb.collected) continue;
      const p = toMap(herb.position.x, herb.position.z);
      ctx.fillRect(p.x - 1.5, p.y - 1.5, 3, 3);
    }

    for (const enemy of combat.enemies) {
      if (!enemy.alive || enemy.inSecretRealm) continue;
      const p = toMap(enemy.position.x, enemy.position.z);
      ctx.fillStyle = enemy.isBoss ? '#ff9d47' : '#e36a5b';
      ctx.beginPath();
      ctx.arc(p.x, p.y, enemy.isBoss ? 4.2 : 2.5, 0, Math.PI * 2);
      ctx.fill();
    }

    const pp = toMap(player.position.x, player.position.z);
    this.drawPlayerArrow(ctx, pp.x, pp.y, player.facingYaw);
  }

  private drawPlayerArrow(ctx: CanvasRenderingContext2D, x: number, y: number, yaw: number): void {
    ctx.save();
    ctx.translate(x, y);
    ctx.rotate(-yaw + Math.PI);
    ctx.fillStyle = '#ffffff';
    ctx.beginPath();
    ctx.moveTo(0, -5);
    ctx.lineTo(3.8, 4.5);
    ctx.lineTo(0, 2.2);
    ctx.lineTo(-3.8, 4.5);
    ctx.closePath();
    ctx.fill();
    ctx.restore();
  }
}
