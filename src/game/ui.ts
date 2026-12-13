import * as THREE from 'three';
import {
  ALCHEMY_RECIPES,
  BIOMES,
  BiomeId,
  DAO_CATEGORIES,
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
  SECRET_REALM_CENTER,
  SECRET_REALM_RADIUS,
  getBiomeAt,
} from './world';

export class GameUI {
  private hudEl = document.getElementById('hud')!;
  private titleOverlay = document.getElementById('title-overlay')!;
  private floatingLayer = document.getElementById('floating-text-layer')!;
  private eventLog = document.getElementById('event-log')!;

  private realmSeal = document.getElementById('realm-seal')!;
  private realmName = document.getElementById('realm-name')!;
  private realmStage = document.getElementById('realm-stage')!;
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
  private gamepadBadge = document.getElementById('gamepad-badge')!;
  private audioGlyph = document.getElementById('audio-glyph')!;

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
    onInteract: () => void;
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

    document.getElementById('btn-audio')!.addEventListener('click', () => {
      const muted = callbacks.onToggleAudio();
      this.audioGlyph.textContent = muted ? '✕' : '♪';
    });

    this.btBtn.addEventListener('click', () => callbacks.onBreakthrough());
    this.interactPrompt.addEventListener('click', () => callbacks.onInteract());
    document.getElementById('dialogue-close')!.addEventListener('click', () => callbacks.onCloseDialogue());

    document.querySelectorAll<HTMLButtonElement>('.rad-btn').forEach((btn) => {
      btn.addEventListener('pointerdown', (e) => {
        e.stopPropagation();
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

  public setGamepadConnected(connected: boolean): void {
    this.gamepadBadge.classList.toggle('hidden', !connected);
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
    while (this.eventLog.children.length > 3) {
      this.eventLog.firstChild?.remove();
    }
    window.setTimeout(() => el.remove(), 4800);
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
    window.setTimeout(() => el.remove(), 920);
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
    }, 2800);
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

    this.daoList.innerHTML = DAO_CATEGORIES.map((cat) => {
      const daos = (Object.keys(DAO_DEFS) as DaoId[])
        .map((id) => DAO_DEFS[id])
        .filter((d) => d.category === cat.id);
      const cards = daos
        .map((d) => {
          const active = player.daoId === d.id;
          return `
            <div class="dao-card ${active ? 'active-dao' : ''}">
              <div>
                <div class="dao-card-title">${d.name} · ${d.cnName}</div>
                <div class="dao-card-desc">${d.summary}</div>
                <div class="dao-card-desc" style="color: var(--gold-400); margin-top: 3px;"><strong>[7] ${d.signatureName} (${d.signatureCn})</strong>: ${d.signatureDesc}</div>
              </div>
              <button class="${active ? 'btn-secondary' : 'btn-primary'} btn-small" type="button" data-select-dao="${d.id}">
                ${active ? 'Attuned' : 'Attune Dao'}
              </button>
            </div>`;
        })
        .join('');
      return `<div class="dao-cat-header" style="grid-column: 1 / -1;">${cat.title} · ${cat.cn}</div>${cards}`;
    }).join('');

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

    this.milestoneList.innerHTML = milestones
      .map(
        (m) =>
          `<li class="milestone-item ${m.done ? 'done' : ''}"><span>${m.label}</span><span>${m.done ? 'Completed' : 'In Progress'}</span></li>`
      )
      .join('');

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
    activeBoss: EnemyEntity | null
  ): void {
    const s = player.stage;
    this.setText(this.realmSeal, s.seal);
    this.setText(this.realmName, s.realm);
    this.setText(this.realmStage, s.stage);

    this.setText(
      this.hpText,
      `${Math.ceil(player.hp)}/${player.maxHp}${player.shield > 0 ? `+${Math.ceil(player.shield)}` : ''}`
    );
    this.hpBar.style.width = `${(player.hp / player.maxHp) * 100}%`;
    this.shieldBar.style.width = `${Math.min(100, (player.shield / player.maxHp) * 100)}%`;

    this.setText(this.qiText, `${Math.floor(player.qi)}/${player.maxQi}`);
    this.qiBar.style.width = `${(player.qi / player.maxQi) * 100}%`;

    this.setText(this.cultText, `${Math.floor(player.cultivation)}/${s.qiRequired}`);
    this.cultBar.style.width = `${Math.min(100, (player.cultivation / s.qiRequired) * 100)}%`;

    this.btBtn.classList.toggle('hidden', !player.canBreakthrough || tribulation.active);

    // Compact status pills
    this.chipFlight.classList.toggle('hidden', !player.isFlying);
    this.slotFlight.classList.toggle('active-toggle', player.isFlying);

    this.setText(this.chipDao, player.dao.name.replace(' Dao', ''));
    this.setText(this.chipStones, `${player.spiritStones} 灵`);

    this.chipMeditate.classList.toggle('hidden', !player.isMeditating);
    this.setText(this.chipMeditate, `Meditating ×${(qiMultiplier * player.dao.meditateMult).toFixed(1)}`);
    this.slotMeditate.classList.toggle('active-toggle', player.isMeditating);

    const hasBuff = player.atkBuffTimer > 0 || player.tribResistTimer > 0;
    this.chipBuff.classList.toggle('hidden', !hasBuff);
    if (hasBuff) {
      const parts: string[] = [];
      if (player.atkBuffTimer > 0) parts.push(`Atk ${Math.ceil(player.atkBuffTimer)}s`);
      if (player.tribResistTimer > 0) parts.push(`Resist ${Math.ceil(player.tribResistTimer)}s`);
      this.setText(this.chipBuff, parts.join(' · '));
    }

    this.chipTrib.classList.toggle('hidden', !tribulation.active);

    this.setText(this.biomeLabel, BIOMES[biomeId].name);
    this.setText(this.qiDensityLabel, `×${qiMultiplier.toFixed(1)}`);

    if (activeBoss) {
      this.bossHud.classList.remove('hidden');
      this.setText(this.bossName, activeBoss.name);
      this.setText(this.bossRealm, activeBoss.realmLabel);
      this.bossHpBar.style.width = `${(activeBoss.hp / activeBoss.maxHp) * 100}%`;
    } else {
      this.bossHud.classList.add('hidden');
    }

    if (tribulation.active) {
      this.tribHud.classList.remove('hidden');
      this.setText(this.tribSub, `${tribulation.completedStrikes} / ${tribulation.totalStrikes}`);
      this.tribBar.style.width = `${(tribulation.completedStrikes / Math.max(1, tribulation.totalStrikes)) * 100}%`;
    } else {
      this.tribHud.classList.add('hidden');
    }

    if (interactLabel && !this.isDialogueOpen()) {
      this.interactPrompt.classList.remove('hidden');
      this.setText(this.interactText, interactLabel);
    } else {
      this.interactPrompt.classList.add('hidden');
    }

    const totalHerbs = Object.values(player.inventory).reduce((a, b) => a + b, 0);
    this.setText(this.herbCountEl, String(totalHerbs));

    this.updateCooldownEl('cd-basic', combat.skillCooldowns.basic);
    this.updateCooldownEl('cd-1', combat.skillCooldowns.slash);
    this.updateCooldownEl('cd-2', combat.skillCooldowns.myriad);
    this.updateCooldownEl('cd-3', combat.skillCooldowns.lotus);
    this.updateCooldownEl('cd-4', combat.skillCooldowns.thunder);
    this.updateCooldownEl('cd-5', combat.skillCooldowns.phoenix);
    this.updateCooldownEl('cd-6', combat.skillCooldowns.domain);
    this.updateCooldownEl('cd-dao', combat.skillCooldowns.dao_art);

    const daoKanjiEl = document.getElementById('dao-art-kanji');
    if (daoKanjiEl) this.setText(daoKanjiEl, player.dao.signatureKanji);
    const daoBtn = document.getElementById('slot-dao-art');
    if (daoBtn) {
      daoBtn.title = `${player.dao.signatureName} (${player.dao.signatureCn}) — [7 / LB+A] (${player.dao.signatureCost} Qi)`;
    }

    const now = performance.now();
    if (now - this.lastMinimapDraw > 75) {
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
    const w = 128;
    const h = 128;
    ctx.clearRect(0, 0, w, h);

    if (player.inSecretRealm) {
      ctx.fillStyle = '#182836';
      ctx.fillRect(0, 0, w, h);
      ctx.strokeStyle = '#68d4f0';
      ctx.lineWidth = 2;
      ctx.beginPath();
      ctx.arc(w / 2, h / 2, 50, 0, Math.PI * 2);
      ctx.stroke();

      const mapSr = (pos: THREE.Vector3) => ({
        x: w / 2 + ((pos.x - SECRET_REALM_CENTER.x) / SECRET_REALM_RADIUS) * 48,
        y: h / 2 + ((pos.z - SECRET_REALM_CENTER.z) / SECRET_REALM_RADIUS) * 48,
      });

      const exitP = mapSr(new THREE.Vector3(SECRET_REALM_CENTER.x, 0, SECRET_REALM_CENTER.z + SECRET_REALM_RADIUS - 5));
      ctx.fillStyle = '#f0c75e';
      ctx.beginPath();
      ctx.arc(exitP.x, exitP.y, 3.5, 0, Math.PI * 2);
      ctx.fill();

      for (const e of combat.enemies) {
        if (!e.alive || !e.inSecretRealm) continue;
        const p = mapSr(e.position);
        ctx.fillStyle = '#e85f4b';
        ctx.beginPath();
        ctx.arc(p.x, p.y, 4.5, 0, Math.PI * 2);
        ctx.fill();
      }

      const pp = mapSr(player.position);
      this.drawPlayerArrow(ctx, pp.x, pp.y, player.facingYaw);
      return;
    }

    // Player-centered infinite biome radar (±115m radius)
    const radarRange = 115;
    const grid = 16;
    const cell = w / grid;
    const biomeColors: Record<BiomeId, string> = {
      sect: '#2d5c4d',
      bamboo: '#1e3a2f',
      rift: '#422322',
      ruins: '#263846',
      karst: '#274a4d',
      frost: '#4b6b80',
      secret_realm: '#182836',
    };

    for (let gx = 0; gx < grid; gx++) {
      for (let gz = 0; gz < grid; gz++) {
        const wx = player.position.x + ((gx + 0.5) / grid - 0.5) * radarRange * 2;
        const wz = player.position.z + ((gz + 0.5) / grid - 0.5) * radarRange * 2;
        ctx.fillStyle = biomeColors[getBiomeAt(wx, wz, false)];
        ctx.fillRect(gx * cell, gz * cell, cell + 0.6, cell + 0.6);
      }
    }

    const toRadar = (x: number, z: number) => ({
      x: w / 2 + ((x - player.position.x) / radarRange) * (w / 2),
      y: h / 2 + ((z - player.position.z) / radarRange) * (h / 2),
    });

    // Sect home marker (clamped to radar rim as compass pip if far away)
    const dxSect = -player.position.x;
    const dzSect = -player.position.z;
    const distSect = Math.hypot(dxSect, dzSect);
    const sectR = Math.min(w * 0.44, (distSect / radarRange) * (w / 2));
    const sectAng = Math.atan2(dzSect, dxSect);
    ctx.fillStyle = '#f0c96b';
    ctx.beginPath();
    ctx.arc(w / 2 + Math.cos(sectAng) * sectR, h / 2 + Math.sin(sectAng) * sectR, 3.8, 0, Math.PI * 2);
    ctx.fill();

    // Nearby Portals
    ctx.fillStyle = '#69b5de';
    for (const pt of world.interactables) {
      if (pt.kind !== 'portal_enter') continue;
      const p = toRadar(pt.position.x, pt.position.z);
      if (p.x >= 0 && p.x <= w && p.y >= 0 && p.y <= h) {
        ctx.beginPath();
        ctx.arc(p.x, p.y, 3.6, 0, Math.PI * 2);
        ctx.fill();
      }
    }

    // Nearby Herbs
    ctx.fillStyle = '#59c4ac';
    for (const herb of world.herbs) {
      if (herb.collected) continue;
      const p = toRadar(herb.position.x, herb.position.z);
      if (p.x >= 2 && p.x <= w - 2 && p.y >= 2 && p.y <= h - 2) {
        ctx.fillRect(p.x - 1.3, p.y - 1.3, 2.6, 2.6);
      }
    }

    // Nearby Enemies
    for (const enemy of combat.enemies) {
      if (!enemy.alive || enemy.inSecretRealm) continue;
      const p = toRadar(enemy.position.x, enemy.position.z);
      if (p.x >= 2 && p.x <= w - 2 && p.y >= 2 && p.y <= h - 2) {
        ctx.fillStyle = enemy.isBoss ? '#ff9d47' : '#e36a5b';
        ctx.beginPath();
        ctx.arc(p.x, p.y, enemy.isBoss ? 3.8 : 2.3, 0, Math.PI * 2);
        ctx.fill();
      }
    }

    // Player always centered on infinite radar
    this.drawPlayerArrow(ctx, w / 2, h / 2, player.facingYaw);
  }

  private drawPlayerArrow(ctx: CanvasRenderingContext2D, x: number, y: number, yaw: number): void {
    ctx.save();
    ctx.translate(x, y);
    ctx.rotate(-yaw + Math.PI);
    ctx.fillStyle = '#ffffff';
    ctx.beginPath();
    ctx.moveTo(0, -4.5);
    ctx.lineTo(3.2, 3.8);
    ctx.lineTo(0, 1.8);
    ctx.lineTo(-3.2, 3.8);
    ctx.closePath();
    ctx.fill();
    ctx.restore();
  }
}
