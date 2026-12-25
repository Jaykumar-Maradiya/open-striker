import {
  WEAPONS,
  type CameraMode,
  type KillFeedEntry,
  type MapConfig,
  type ScoreboardEntry,
  type Team,
  type Vec3,
  type WeaponId
} from '@operation-strike/shared';

export interface MinimapActor {
  position: Vec3;
  team: Team;
  isLocal: boolean;
  alive: boolean;
}

export class HUDManager {
  private root: HTMLElement;
  private minimapCtx: CanvasRenderingContext2D | null = null;
  private cachedMapCanvas: HTMLCanvasElement | null = null;
  private cachedMapId = '';
  private killFeed: KillFeedEntry[] = [];
  private hitmarkerTimeout: number | null = null;
  private damageTimeout: number | null = null;

  // Cached DOM refs & last-rendered values to avoid 60fps DOM thrashing
  private elHpVal: HTMLElement | null = null;
  private elHpFill: HTMLElement | null = null;
  private elWeaponName: HTMLElement | null = null;
  private elAmmoMag: HTMLElement | null = null;
  private elAmmoRes: HTMLElement | null = null;
  private elReloadLabel: HTMLElement | null = null;
  private elSlots: HTMLElement | null = null;
  private elCamMode: HTMLElement | null = null;
  private elKd: HTMLElement | null = null;
  private elAlpha: HTMLElement | null = null;
  private elBravo: HTMLElement | null = null;
  private elTimer: HTMLElement | null = null;
  private elFps: HTMLElement | null = null;
  private elMapName: HTMLElement | null = null;
  private elScope: HTMLElement | null = null;
  private elCrosshair: HTMLElement | null = null;

  private lastHp = -1;
  private lastWeaponId = '';
  private lastAmmoMag = -1;
  private lastAmmoRes = -1;
  private lastReloading: boolean | null = null;
  private lastSlotsKey = '';
  private lastCamMode = '';
  private lastKd = '';
  private lastAlpha = -1;
  private lastBravo = -1;
  private lastTimerSec = -1;
  private lastFpsText = '';
  private lastMapName = '';
  private lastShowScope: boolean | null = null;

  constructor(container: HTMLElement) {
    this.root = container;
    this.root.innerHTML = `
      <div id="hud-perf-monitor" class="perf-monitor hidden">
        <div class="perf-row"><strong>FPS</strong> <span id="pm-fps">60</span></div>
        <div class="perf-row"><span>AVG / MIN</span> <span id="pm-avgmin">60 / 60</span></div>
        <div class="perf-row"><span>FRAME</span> <span id="pm-ms">16.7 ms</span></div>
        <div class="perf-row"><span>PROFILE</span> <span id="pm-prof">AUTO (MED)</span></div>
        <div class="perf-row"><span>RES</span> <span id="pm-res">100%</span></div>
      </div>
      <div id="hud-adaptive-toast" class="adaptive-toast hidden"></div>
      <div id="hud-container" class="hidden">
        <div id="hud-damage" class="damage-vignette"></div>
        <div id="hud-scope" class="sniper-scope hidden"></div>

        <div class="hud-top-bar">
          <span id="hud-alpha" class="hud-score-alpha">0</span>
          <span id="hud-timer" class="hud-timer">05:00</span>
          <span id="hud-bravo" class="hud-score-bravo">0</span>
        </div>

        <div class="hud-minimap-wrap">
          <div class="hud-minimap-label">
            <span id="hud-map-name">RADAR</span>
            <span id="hud-fps">60 FPS</span>
          </div>
          <canvas id="minimap-canvas" width="148" height="148"></canvas>
        </div>

        <div id="hud-killfeed" class="hud-killfeed"></div>

        <div id="hud-crosshair" class="crosshair">
          <div class="ch-line ch-top"></div>
          <div class="ch-line ch-bot"></div>
          <div class="ch-line ch-left"></div>
          <div class="ch-line ch-right"></div>
          <div class="ch-line ch-dot"></div>
        </div>
        <div id="hud-hitmarker" class="hitmarker"></div>

        <div id="hud-banner" class="hud-center-banner hidden"></div>
        <div id="hud-click-prompt" class="hud-click-prompt hidden">
          CLICK GAME VIEW TO LOCK AIM • [V] FPS/TPS • [R] RELOAD • [TAB] SCOREBOARD • [ESC] PAUSE
        </div>

        <div class="hud-bottom-left">
          <div class="hud-hp-row">
            <span style="font-size:12px;letter-spacing:1.5px;color:#9aa396">ARMOR / HP</span>
            <span id="hud-hp-val" class="hud-hp-val">100</span>
          </div>
          <div class="hud-hp-track">
            <div id="hud-hp-fill" class="hud-hp-fill" style="width:100%"></div>
          </div>
          <div class="hud-meta-row">
            <span id="hud-cam-mode">CAM: FPS [V]</span>
            <span id="hud-kd">K 0 / D 0</span>
          </div>
        </div>

        <div class="hud-bottom-right">
          <div id="hud-weapon-name" class="hud-weapon-name">M4A1 TACTICAL</div>
          <div class="hud-ammo-row">
            <span id="hud-ammo-mag">30</span>
            <span class="hud-ammo-reserve">/ <span id="hud-ammo-res">150</span></span>
          </div>
          <div id="hud-reload-label" style="font-size:11px;color:#e09c3b;min-height:14px;"></div>
          <div id="hud-slots" class="hud-slots"></div>
        </div>

        <div id="hud-scoreboard" class="scoreboard-overlay hidden">
          <div style="display:flex;justify-content:space-between;align-items:center;margin-bottom:10px;">
            <strong style="letter-spacing:2px;font-size:16px;">TACTICAL SCOREBOARD</strong>
            <span id="hud-sb-meta" style="color:#c8b07a;font-size:12px;"></span>
          </div>
          <div class="table-scroll"><table class="table">
            <thead>
              <tr>
                <th>Operator</th>
                <th>Team</th>
                <th>Kills</th>
                <th>Deaths</th>
                <th>Score</th>
              </tr>
            </thead>
            <tbody id="hud-sb-body"></tbody>
          </table></div>
        </div>
      </div>
    `;

    const canvas = this.root.querySelector('#minimap-canvas') as CanvasRenderingContext2D | HTMLCanvasElement | null;
    if (canvas && 'getContext' in canvas) this.minimapCtx = canvas.getContext('2d');
    this.elHpVal = this.root.querySelector('#hud-hp-val');
    this.elHpFill = this.root.querySelector('#hud-hp-fill');
    this.elWeaponName = this.root.querySelector('#hud-weapon-name');
    this.elAmmoMag = this.root.querySelector('#hud-ammo-mag');
    this.elAmmoRes = this.root.querySelector('#hud-ammo-res');
    this.elReloadLabel = this.root.querySelector('#hud-reload-label');
    this.elSlots = this.root.querySelector('#hud-slots');
    this.elCamMode = this.root.querySelector('#hud-cam-mode');
    this.elKd = this.root.querySelector('#hud-kd');
    this.elAlpha = this.root.querySelector('#hud-alpha');
    this.elBravo = this.root.querySelector('#hud-bravo');
    this.elTimer = this.root.querySelector('#hud-timer');
    this.elFps = this.root.querySelector('#hud-fps');
    this.elMapName = this.root.querySelector('#hud-map-name');
    this.elScope = this.root.querySelector('#hud-scope');
    this.elCrosshair = this.root.querySelector('#hud-crosshair');
  }

  private adaptiveToastTimer: number | null = null;

  updatePerformanceMonitor(params: {
    visible: boolean;
    currentFps: number;
    averageFps: number;
    minFps: number;
    frameTimeMs: number;
    profileLabel: string;
    resolutionPct: number;
  }): void {
    const el = this.root.querySelector('#hud-perf-monitor') as HTMLElement | null;
    if (!el) return;
    el.classList.toggle('hidden', !params.visible);
    if (!params.visible) return;
    const set = (id: string, val: string) => {
      const node = el.querySelector(id);
      if (node) node.textContent = val;
    };
    set('#pm-fps', String(params.currentFps));
    set('#pm-avgmin', `${params.averageFps} / ${params.minFps}`);
    set('#pm-ms', `${params.frameTimeMs.toFixed(1)} ms`);
    set('#pm-prof', params.profileLabel);
    set('#pm-res', `${params.resolutionPct}%`);
  }

  showAdaptiveNotice(message: string): void {
    const el = this.root.querySelector('#hud-adaptive-toast') as HTMLElement | null;
    if (!el) return;
    el.textContent = message;
    el.classList.remove('hidden');
    if (this.adaptiveToastTimer) clearTimeout(this.adaptiveToastTimer);
    this.adaptiveToastTimer = window.setTimeout(() => {
      el.classList.add('hidden');
    }, 4000);
  }

  applyAccessibility(highContrast: boolean, hudScale: number): void {
    const el = this.root.querySelector('#hud-container') as HTMLElement | null;
    if (!el) return;
    el.classList.toggle('high-contrast', highContrast);
    el.style.setProperty('--hud-scale', String(hudScale));
  }

  setVisible(visible: boolean): void {
    this.root.querySelector('#hud-container')?.classList.toggle('hidden', !visible);
  }

  setClickPromptVisible(visible: boolean): void {
    this.root.querySelector('#hud-click-prompt')?.classList.toggle('hidden', !visible);
  }

  setBanner(text: string | null): void {
    const el = this.root.querySelector('#hud-banner') as HTMLElement | null;
    if (!el) return;
    if (!text) {
      el.classList.add('hidden');
    } else {
      el.textContent = text;
      el.classList.remove('hidden');
    }
  }

  updateStats(params: {
    health: number;
    maxHealth: number;
    ammoMag: number;
    ammoReserve: number;
    reloading: boolean;
    weaponId: WeaponId;
    slots: [WeaponId, WeaponId, WeaponId];
    activeSlot: 0 | 1 | 2;
    cameraMode: CameraMode;
    aiming: boolean;
    kills: number;
    deaths: number;
    alphaScore: number;
    bravoScore: number;
    timeRemaining: number;
    fps: number;
    showFps: boolean;
    mapName: string;
  }): void {
    const hpValNum = Math.ceil(params.health);
    if (hpValNum !== this.lastHp) {
      this.lastHp = hpValNum;
      const hpPct = Math.max(0, Math.min(100, (params.health / params.maxHealth) * 100));
      if (this.elHpVal) this.elHpVal.textContent = String(hpValNum);
      if (this.elHpFill) {
        this.elHpFill.style.width = `${hpPct}%`;
        this.elHpFill.classList.toggle('low', hpPct <= 30);
      }
    }

    if (params.weaponId !== this.lastWeaponId) {
      this.lastWeaponId = params.weaponId;
      if (this.elWeaponName) this.elWeaponName.textContent = WEAPONS[params.weaponId].name;
    }

    if (params.ammoMag !== this.lastAmmoMag) {
      this.lastAmmoMag = params.ammoMag;
      if (this.elAmmoMag) this.elAmmoMag.textContent = String(params.ammoMag);
    }
    if (params.ammoReserve !== this.lastAmmoRes) {
      this.lastAmmoRes = params.ammoReserve;
      if (this.elAmmoRes) this.elAmmoRes.textContent = String(params.ammoReserve);
    }
    if (params.reloading !== this.lastReloading) {
      this.lastReloading = params.reloading;
      if (this.elReloadLabel) this.elReloadLabel.textContent = params.reloading ? 'RELOADING...' : '';
    }

    const slotsKey = `${params.slots[0]},${params.slots[1]},${params.slots[2]}:${params.activeSlot}`;
    if (slotsKey !== this.lastSlotsKey) {
      this.lastSlotsKey = slotsKey;
      if (this.elSlots) {
        this.elSlots.innerHTML = params.slots
          .map(
            (id, idx) =>
              `<span class="hud-slot-pill ${idx === params.activeSlot ? 'active' : ''}">[${idx + 1}] ${WEAPONS[id].shortName}</span>`
          )
          .join('');
      }
    }

    if (params.cameraMode !== this.lastCamMode) {
      this.lastCamMode = params.cameraMode;
      if (this.elCamMode) this.elCamMode.textContent = `CAM: ${params.cameraMode.toUpperCase()} [V]`;
    }

    const kdText = `K ${params.kills} / D ${params.deaths}`;
    if (kdText !== this.lastKd) {
      this.lastKd = kdText;
      if (this.elKd) this.elKd.textContent = kdText;
    }

    if (params.alphaScore !== this.lastAlpha) {
      this.lastAlpha = params.alphaScore;
      if (this.elAlpha) this.elAlpha.textContent = String(params.alphaScore);
    }
    if (params.bravoScore !== this.lastBravo) {
      this.lastBravo = params.bravoScore;
      if (this.elBravo) this.elBravo.textContent = String(params.bravoScore);
    }

    const totalSec = Math.max(0, Math.floor(params.timeRemaining));
    if (totalSec !== this.lastTimerSec) {
      this.lastTimerSec = totalSec;
      if (this.elTimer) {
        const m = Math.floor(totalSec / 60);
        const s = totalSec % 60;
        this.elTimer.textContent = `${String(m).padStart(2, '0')}:${String(s).padStart(2, '0')}`;
      }
    }

    const fpsText = params.showFps ? `${Math.round(params.fps)} FPS` : '';
    if (fpsText !== this.lastFpsText) {
      this.lastFpsText = fpsText;
      if (this.elFps) this.elFps.textContent = fpsText;
    }

    if (params.mapName !== this.lastMapName) {
      this.lastMapName = params.mapName;
      if (this.elMapName) this.elMapName.textContent = params.mapName.toUpperCase();
    }

    const showScope = params.aiming && params.weaponId === 'sniper_rifle' && params.cameraMode === 'fps';
    if (showScope !== this.lastShowScope) {
      this.lastShowScope = showScope;
      this.elScope?.classList.toggle('hidden', !showScope);
      this.elCrosshair?.classList.toggle('hidden', showScope);
    }
  }

  flashHitmarker(headshot: boolean): void {
    const el = this.root.querySelector('#hud-hitmarker');
    if (!el) return;
    el.classList.add('show');
    el.classList.toggle('headshot', headshot);
    if (this.hitmarkerTimeout) clearTimeout(this.hitmarkerTimeout);
    this.hitmarkerTimeout = window.setTimeout(() => {
      el.classList.remove('show');
    }, 150);
  }

  flashDamage(): void {
    const el = this.root.querySelector('#hud-damage');
    if (!el) return;
    el.classList.add('active');
    if (this.damageTimeout) clearTimeout(this.damageTimeout);
    this.damageTimeout = window.setTimeout(() => {
      el.classList.remove('active');
    }, 240);
  }

  pushKillFeed(entry: KillFeedEntry): void {
    this.killFeed.unshift(entry);
    if (this.killFeed.length > 5) this.killFeed.pop();
    this.renderKillFeed();
  }

  clearKillFeed(): void {
    this.killFeed = [];
    this.renderKillFeed();
  }

  private renderKillFeed(): void {
    const el = this.root.querySelector('#hud-killfeed');
    if (!el) return;
    el.innerHTML = this.killFeed
      .map((k) => {
        const w = WEAPONS[k.weaponId as WeaponId]?.shortName || k.weaponId;
        const kCol = k.killerTeam === 'alpha' ? '#4fa8f5' : k.killerTeam === 'bravo' ? '#e85848' : '#e0c678';
        const vCol = k.victimTeam === 'alpha' ? '#4fa8f5' : k.victimTeam === 'bravo' ? '#e85848' : '#e0c678';
        return `<div class="killfeed-item">
          <span style="color:${kCol};font-weight:700">${k.killerName}</span>
          <span style="color:#9aa396;margin:0 6px">[${w}${k.headshot ? ' HS' : ''}]</span>
          <span style="color:${vCol};font-weight:700">${k.victimName}</span>
        </div>`;
      })
      .join('');
  }

  updateScoreboard(visible: boolean, entries: ScoreboardEntry[], meta: string): void {
    const sb = this.root.querySelector('#hud-scoreboard');
    if (!sb) return;
    sb.classList.toggle('hidden', !visible);
    if (!visible) return;

    const metaEl = this.root.querySelector('#hud-sb-meta');
    if (metaEl) metaEl.textContent = meta;

    const body = this.root.querySelector('#hud-sb-body');
    if (!body) return;
    body.innerHTML = entries
      .map(
        (e) => `<tr>
          <td>${e.name} ${e.isBot ? '<span class="badge">AI</span>' : ''}</td>
          <td style="color:${e.team === 'alpha' ? '#4fa8f5' : e.team === 'bravo' ? '#e85848' : '#c8b07a'}">${e.team.toUpperCase()}</td>
          <td>${e.kills}</td>
          <td>${e.deaths}</td>
          <td><strong>${e.score}</strong></td>
        </tr>`
      )
      .join('');
  }

  renderMinimap(map: MapConfig, localYaw: number, localTeam: Team, actors: MinimapActor[]): void {
    const ctx = this.minimapCtx;
    if (!ctx) return;
    const w = 148;
    const h = 148;
    const scale = w / (map.arenaHalfSize * 2);

    if (!this.cachedMapCanvas || this.cachedMapId !== map.id) {
      this.cachedMapId = map.id;
      const off = document.createElement('canvas');
      off.width = w;
      off.height = h;
      const octx = off.getContext('2d');
      if (octx) {
        octx.fillStyle = '#141a16';
        octx.fillRect(0, 0, w, h);
        octx.fillStyle = 'rgba(130, 145, 125, 0.38)';
        for (const box of map.boxes) {
          if (box.id.startsWith('wall-')) continue;
          const bx = (box.x - box.w / 2 + map.arenaHalfSize) * scale;
          const bz = (box.z - box.d / 2 + map.arenaHalfSize) * scale;
          octx.fillRect(bx, bz, Math.max(2, box.w * scale), Math.max(2, box.d * scale));
        }
      }
      this.cachedMapCanvas = off;
    }

    ctx.drawImage(this.cachedMapCanvas, 0, 0);

    // Draw actors
    for (const a of actors) {
      if (!a.alive) continue;
      const ax = (a.position.x + map.arenaHalfSize) * scale;
      const az = (a.position.z + map.arenaHalfSize) * scale;

      if (a.isLocal) {
        ctx.save();
        ctx.translate(ax, az);
        ctx.rotate(-localYaw);
        ctx.fillStyle = '#f5c75d';
        ctx.beginPath();
        ctx.moveTo(0, -6);
        ctx.lineTo(4, 5);
        ctx.lineTo(-4, 5);
        ctx.closePath();
        ctx.fill();
        ctx.restore();
      } else {
        const friendly = localTeam !== 'none' && a.team === localTeam;
        ctx.fillStyle = friendly ? '#4fa8f5' : '#e85848';
        ctx.beginPath();
        ctx.arc(ax, az, 3.2, 0, Math.PI * 2);
        ctx.fill();
      }
    }
  }
}
