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
  private radarPings: Array<{ x: number; z: number; expiresAt: number }> = [];
  private tacticalPings: Array<{ x: number; z: number; label: string; expiresAt: number }> = [];
  private killFeed: KillFeedEntry[] = [];
  private hitmarkerTimeout: number | null = null;
  private damageTimeout: number | null = null;
  private subtitleTimeout: number | null = null;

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
        <div id="hud-scope" class="sniper-scope hidden">
          <div class="scope-lens">
            <svg viewBox="0 0 200 200" class="scope-reticle" aria-hidden="true">
              <circle cx="100" cy="100" r="92" fill="none" stroke="rgba(200,225,210,0.4)" stroke-width="0.9"/>
              <line x1="8" y1="100" x2="88" y2="100" stroke="rgba(220,240,225,0.75)" stroke-width="0.7"/>
              <line x1="112" y1="100" x2="192" y2="100" stroke="rgba(220,240,225,0.75)" stroke-width="0.7"/>
              <line x1="100" y1="8" x2="100" y2="88" stroke="rgba(220,240,225,0.75)" stroke-width="0.7"/>
              <line x1="100" y1="112" x2="100" y2="192" stroke="rgba(220,240,225,0.75)" stroke-width="0.7"/>
              <line x1="88" y1="100" x2="112" y2="100" stroke="rgba(220,240,225,0.45)" stroke-width="0.45"/>
              <line x1="100" y1="88" x2="100" y2="112" stroke="rgba(220,240,225,0.45)" stroke-width="0.45"/>
              <circle cx="100" cy="100" r="1.4" fill="#ff5e3a"/>
              <circle cx="80" cy="100" r="1.1" fill="rgba(220,240,225,0.85)"/>
              <circle cx="60" cy="100" r="1.1" fill="rgba(220,240,225,0.85)"/>
              <circle cx="120" cy="100" r="1.1" fill="rgba(220,240,225,0.85)"/>
              <circle cx="140" cy="100" r="1.1" fill="rgba(220,240,225,0.85)"/>
              <circle cx="100" cy="80" r="1.1" fill="rgba(220,240,225,0.85)"/>
              <circle cx="100" cy="60" r="1.1" fill="rgba(220,240,225,0.85)"/>
              <circle cx="100" cy="120" r="1.1" fill="rgba(220,240,225,0.85)"/>
              <circle cx="100" cy="140" r="1.1" fill="rgba(220,240,225,0.85)"/>
              <circle cx="100" cy="160" r="1.1" fill="rgba(220,240,225,0.85)"/>
            </svg>
          </div>
        </div>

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
        <div id="hud-subtitle" class="hud-subtitle hidden"></div>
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

  showSubtitle(text: string, durationMs = 1500): void {
    const el = this.root.querySelector('#hud-subtitle') as HTMLElement | null;
    if (!el) return;
    el.textContent = text;
    el.classList.remove('hidden');
    if (this.subtitleTimeout) clearTimeout(this.subtitleTimeout);
    this.subtitleTimeout = window.setTimeout(() => {
      el.classList.add('hidden');
    }, durationMs);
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

    const showScope =
      params.aiming &&
      (params.weaponId === 'sniper_rifle' || params.weaponId === 'special_railgun') &&
      params.cameraMode === 'fps';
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

  pushRadarPing(x: number, z: number): void {
    this.radarPings.push({ x, z, expiresAt: performance.now() + 1400 });
    if (this.radarPings.length > 16) this.radarPings.shift();
  }

  pushTacticalPing(x: number, z: number, label = 'PING'): void {
    this.tacticalPings.push({ x, z, label, expiresAt: performance.now() + 4500 });
    if (this.tacticalPings.length > 8) this.tacticalPings.shift();
  }

  renderMinimap(
    map: MapConfig,
    localYaw: number,
    localTeam: Team,
    actors: MinimapActor[],
    rotateWithPlayer = true,
    objectives: Array<{ label: string; position: Vec3; color: string }> = []
  ): void {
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

    const localActor = actors.find((a) => a.isLocal);
    const centerX = w / 2;
    const centerY = h / 2;

    const toRadarXY = (wx: number, wz: number): { x: number; y: number } => {
      if (!rotateWithPlayer || !localActor) {
        return {
          x: (wx + map.arenaHalfSize) * scale,
          y: (wz + map.arenaHalfSize) * scale
        };
      }
      const dx = (wx - localActor.position.x) * scale * 1.35;
      const dz = (wz - localActor.position.z) * scale * 1.35;
      const cos = Math.cos(localYaw);
      const sin = Math.sin(localYaw);
      return {
        x: centerX + (dx * cos - dz * sin),
        y: centerY + (dx * sin + dz * cos)
      };
    };

    ctx.fillStyle = '#0e1310';
    ctx.fillRect(0, 0, w, h);

    if (rotateWithPlayer && localActor) {
      ctx.save();
      ctx.translate(centerX, centerY);
      ctx.rotate(localYaw);
      ctx.scale(1.35, 1.35);
      const lx = (localActor.position.x + map.arenaHalfSize) * scale;
      const lz = (localActor.position.z + map.arenaHalfSize) * scale;
      ctx.drawImage(this.cachedMapCanvas, -lx, -lz);
      ctx.restore();
    } else {
      ctx.drawImage(this.cachedMapCanvas, 0, 0);
    }

    // Subtle rotating radar sweep beam
    const now = performance.now();
    const sweepAngle = (now * 0.0018) % (Math.PI * 2);
    ctx.save();
    ctx.translate(centerX, centerY);
    ctx.strokeStyle = 'rgba(121, 235, 143, 0.22)';
    ctx.lineWidth = 1.4;
    ctx.beginPath();
    ctx.moveTo(0, 0);
    ctx.lineTo(Math.sin(sweepAngle) * 70, -Math.cos(sweepAngle) * 70);
    ctx.stroke();
    ctx.restore();

    // Objective / waypoint markers
    for (const obj of objectives) {
      const p = toRadarXY(obj.position.x, obj.position.z);
      const cx = Math.max(8, Math.min(w - 8, p.x));
      const cy = Math.max(8, Math.min(h - 8, p.y));
      ctx.save();
      ctx.translate(cx, cy);
      ctx.fillStyle = obj.color;
      ctx.strokeStyle = '#0c100d';
      ctx.lineWidth = 1.5;
      ctx.beginPath();
      ctx.moveTo(0, -6);
      ctx.lineTo(6, 0);
      ctx.lineTo(0, 6);
      ctx.lineTo(-6, 0);
      ctx.closePath();
      ctx.fill();
      ctx.stroke();
      ctx.fillStyle = '#0b0e0c';
      ctx.font = 'bold 8px sans-serif';
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.fillText(obj.label, 0, 0.5);
      ctx.restore();
    }

    // Draw actors
    for (const a of actors) {
      if (!a.alive) continue;
      const pos = toRadarXY(a.position.x, a.position.z);

      if (a.isLocal) {
        ctx.save();
        ctx.translate(pos.x, pos.y);
        ctx.rotate(rotateWithPlayer ? 0 : -localYaw);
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
        ctx.arc(pos.x, pos.y, 3.2, 0, Math.PI * 2);
        ctx.fill();
      }
    }

    // Gunfire radar ping rings
    for (let i = this.radarPings.length - 1; i >= 0; i--) {
      const p = this.radarPings[i];
      if (now >= p.expiresAt) {
        this.radarPings.splice(i, 1);
        continue;
      }
      const t = 1 - (p.expiresAt - now) / 1400;
      const pt = toRadarXY(p.x, p.z);
      ctx.strokeStyle = `rgba(232, 88, 72, ${(1 - t) * 0.85})`;
      ctx.lineWidth = 1.5;
      ctx.beginPath();
      ctx.arc(pt.x, pt.y, 3 + t * 9, 0, Math.PI * 2);
      ctx.stroke();
    }

    // Tactical teammate pings
    for (let i = this.tacticalPings.length - 1; i >= 0; i--) {
      const tp = this.tacticalPings[i];
      if (now >= tp.expiresAt) {
        this.tacticalPings.splice(i, 1);
        continue;
      }
      const pt = toRadarXY(tp.x, tp.z);
      const pulse = 0.6 + 0.4 * Math.sin(now * 0.01);
      ctx.save();
      ctx.translate(Math.max(8, Math.min(w - 8, pt.x)), Math.max(8, Math.min(h - 8, pt.y)));
      ctx.strokeStyle = `rgba(56, 189, 248, ${pulse})`;
      ctx.lineWidth = 2;
      ctx.beginPath();
      ctx.arc(0, 0, 5.5, 0, Math.PI * 2);
      ctx.stroke();
      ctx.restore();
    }

    // North compass indicator
    const northAngle = rotateWithPlayer ? localYaw : 0;
    const nx = centerX + Math.sin(northAngle) * 63;
    const ny = centerY - Math.cos(northAngle) * 63;
    ctx.fillStyle = '#d4a853';
    ctx.font = 'bold 9px sans-serif';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText('N', nx, ny);
  }
}
