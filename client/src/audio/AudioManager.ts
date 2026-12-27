import type { Vec3, WeaponId } from '@operation-strike/shared';

export class AudioManager {
  private ctx: AudioContext | null = null;
  private noiseBuffer: AudioBuffer | null = null;
  private masterVolume = 0.75;
  private sfxVolume = 0.85;
  private ambientVolume = 0.45;
  private musicVolume = 0.35;
  private ambientGain: GainNode | null = null;
  private ambientSource: AudioBufferSourceNode | null = null;
  private musicTimer: number | null = null;

  setVolumes(master: number, sfx: number, ambient: number, music = this.musicVolume): void {
    this.masterVolume = master;
    this.sfxVolume = sfx;
    this.ambientVolume = ambient;
    this.musicVolume = music;
    if (this.ambientGain && this.ctx) {
      this.ambientGain.gain.setTargetAtTime(
        this.masterVolume * this.ambientVolume * 0.08,
        this.ctx.currentTime,
        0.1
      );
    }
  }

  private ensureContext(): AudioContext | null {
    if (!this.ctx) {
      const AudioCtx = window.AudioContext || (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
      if (!AudioCtx) return null;
      this.ctx = new AudioCtx();
      this.noiseBuffer = this.createNoiseBuffer(this.ctx);
    }
    if (this.ctx.state === 'suspended') {
      this.ctx.resume().catch(() => {});
    }
    return this.ctx;
  }

  private createNoiseBuffer(ctx: AudioContext): AudioBuffer {
    const length = ctx.sampleRate * 2;
    const buffer = ctx.createBuffer(1, length, ctx.sampleRate);
    const data = buffer.getChannelData(0);
    for (let i = 0; i < length; i++) {
      data[i] = Math.random() * 2 - 1;
    }
    return buffer;
  }

  startAmbience(): void {
    const ctx = this.ensureContext();
    if (!ctx || !this.noiseBuffer || this.ambientSource) return;

    const src = ctx.createBufferSource();
    src.buffer = this.noiseBuffer;
    src.loop = true;

    const filter = ctx.createBiquadFilter();
    filter.type = 'lowpass';
    filter.frequency.value = 260;

    const gain = ctx.createGain();
    gain.gain.value = this.masterVolume * this.ambientVolume * 0.08;

    src.connect(filter);
    filter.connect(gain);
    gain.connect(ctx.destination);
    src.start();

    this.ambientSource = src;
    this.ambientGain = gain;
  }

  stopAmbience(): void {
    if (this.ambientSource) {
      try {
        this.ambientSource.stop();
      } catch {
        // ignore
      }
      this.ambientSource = null;
      this.ambientGain = null;
    }
  }

  updateListener(pos: Vec3, forward: Vec3): void {
    const ctx = this.ctx;
    if (!ctx || ctx.state !== 'running') return;
    const l = ctx.listener;
    if (l.positionX) {
      const now = ctx.currentTime;
      l.positionX.setValueAtTime(pos.x, now);
      l.positionY.setValueAtTime(pos.y + 1.5, now);
      l.positionZ.setValueAtTime(pos.z, now);
      l.forwardX.setValueAtTime(forward.x, now);
      l.forwardY.setValueAtTime(forward.y, now);
      l.forwardZ.setValueAtTime(forward.z, now);
      l.upX.setValueAtTime(0, now);
      l.upY.setValueAtTime(1, now);
      l.upZ.setValueAtTime(0, now);
    }
  }

  private createSpatialDestination(ctx: AudioContext, pan: number, worldPos?: Vec3): AudioNode {
    const now = ctx.currentTime;
    if (worldPos && typeof ctx.createPanner === 'function') {
      const panner = ctx.createPanner();
      panner.panningModel = 'HRTF';
      panner.distanceModel = 'inverse';
      panner.refDistance = 4;
      panner.maxDistance = 85;
      panner.rolloffFactor = 1.1;
      panner.positionX.setValueAtTime(worldPos.x, now);
      panner.positionY.setValueAtTime(worldPos.y, now);
      panner.positionZ.setValueAtTime(worldPos.z, now);
      panner.connect(ctx.destination);
      return panner;
    }
    if (typeof ctx.createStereoPanner === 'function') {
      const sp = ctx.createStereoPanner();
      sp.pan.setValueAtTime(Math.max(-1, Math.min(1, pan)), now);
      sp.connect(ctx.destination);
      return sp;
    }
    return ctx.destination;
  }

  playGunshot(weaponId: WeaponId, distanceScale = 1, pan = 0, worldPos?: Vec3): void {
    const ctx = this.ensureContext();
    if (!ctx || !this.noiseBuffer) return;

    const now = ctx.currentTime;
    const vol = this.masterVolume * this.sfxVolume * Math.max(0.08, Math.min(1, distanceScale));
    const dest = this.createSpatialDestination(ctx, pan, worldPos);

    // Noise burst
    const src = ctx.createBufferSource();
    src.buffer = this.noiseBuffer;

    const filter = ctx.createBiquadFilter();
    filter.type = 'bandpass';

    const gain = ctx.createGain();
    let duration = 0.14;
    let baseFreq = 900;
    let punchFreq = 130;

    if (weaponId === 'sniper_rifle' || weaponId === 'special_railgun') {
      duration = 0.34;
      baseFreq = weaponId === 'special_railgun' ? 1600 : 520;
      punchFreq = 85;
    } else if (weaponId === 'shotgun' || weaponId === 'grenade_launcher' || weaponId === 'rocket_launcher') {
      duration = weaponId === 'rocket_launcher' ? 0.44 : 0.28;
      baseFreq = 360;
      punchFreq = 62;
    } else if (weaponId === 'smg') {
      duration = 0.09;
      baseFreq = 1350;
      punchFreq = 175;
    } else if (weaponId === 'energy_rifle') {
      duration = 0.14;
      baseFreq = 1850;
      punchFreq = 260;
    } else if (weaponId === 'pistol' || weaponId === 'revolver') {
      duration = weaponId === 'revolver' ? 0.2 : 0.11;
      baseFreq = weaponId === 'revolver' ? 760 : 1150;
      punchFreq = weaponId === 'revolver' ? 110 : 160;
    }

    filter.frequency.setValueAtTime(baseFreq, now);
    filter.frequency.exponentialRampToValueAtTime(180, now + duration);

    gain.gain.setValueAtTime(vol * 0.5, now);
    gain.gain.exponentialRampToValueAtTime(0.001, now + duration);

    src.connect(filter);
    filter.connect(gain);
    gain.connect(dest);
    src.start(now);
    src.stop(now + duration);

    // Low-end mechanical punch
    const osc = ctx.createOscillator();
    const oscGain = ctx.createGain();
    osc.type = 'triangle';
    osc.frequency.setValueAtTime(punchFreq, now);
    osc.frequency.exponentialRampToValueAtTime(36, now + 0.09);
    oscGain.gain.setValueAtTime(vol * 0.42, now);
    oscGain.gain.exponentialRampToValueAtTime(0.001, now + 0.1);
    osc.connect(oscGain);
    oscGain.connect(dest);
    osc.start(now);
    osc.stop(now + 0.11);
  }

  playReloadStage(stage: 'mag_out' | 'mag_in' | 'bolt_rack'): void {
    const ctx = this.ensureContext();
    if (!ctx || !this.noiseBuffer) return;
    const now = ctx.currentTime;
    const vol = this.masterVolume * this.sfxVolume * 0.28;

    const triggerTone = (freqStart: number, freqEnd: number, dur: number, offset = 0, type: OscillatorType = 'triangle') => {
      const osc = ctx.createOscillator();
      const g = ctx.createGain();
      osc.type = type;
      osc.frequency.setValueAtTime(freqStart, now + offset);
      osc.frequency.exponentialRampToValueAtTime(freqEnd, now + offset + dur);
      g.gain.setValueAtTime(vol, now + offset);
      g.gain.exponentialRampToValueAtTime(0.001, now + offset + dur);
      osc.connect(g);
      g.connect(ctx.destination);
      osc.start(now + offset);
      osc.stop(now + offset + dur + 0.01);
    };

    const triggerNoise = (hpFreq: number, dur: number, offset = 0, gainScale = 0.6) => {
      const src = ctx.createBufferSource();
      src.buffer = this.noiseBuffer!;
      const filter = ctx.createBiquadFilter();
      filter.type = 'bandpass';
      filter.frequency.value = hpFreq;
      const g = ctx.createGain();
      g.gain.setValueAtTime(vol * gainScale, now + offset);
      g.gain.exponentialRampToValueAtTime(0.001, now + offset + dur);
      src.connect(filter);
      filter.connect(g);
      g.connect(ctx.destination);
      src.start(now + offset);
      src.stop(now + offset + dur + 0.01);
    };

    if (stage === 'mag_out') {
      triggerTone(620, 290, 0.045, 0, 'square');
      triggerNoise(1400, 0.07, 0.015, 0.55);
    } else if (stage === 'mag_in') {
      triggerTone(340, 540, 0.055, 0, 'triangle');
      triggerNoise(950, 0.06, 0.01, 0.7);
    } else {
      triggerTone(780, 1120, 0.04, 0, 'square');
      triggerTone(980, 620, 0.055, 0.06, 'square');
      triggerNoise(2200, 0.08, 0.01, 0.5);
    }
  }

  playReload(): void {
    this.playReloadStage('mag_out');
    window.setTimeout(() => this.playReloadStage('mag_in'), 260);
    window.setTimeout(() => this.playReloadStage('bolt_rack'), 620);
  }

  playFootstep(sprinting: boolean): void {
    const ctx = this.ensureContext();
    if (!ctx || !this.noiseBuffer) return;
    const now = ctx.currentTime;
    const vol = this.masterVolume * this.sfxVolume * (sprinting ? 0.16 : 0.1);

    const src = ctx.createBufferSource();
    src.buffer = this.noiseBuffer;
    const filter = ctx.createBiquadFilter();
    filter.type = 'lowpass';
    filter.frequency.value = sprinting ? 320 : 220;
    const g = ctx.createGain();
    g.gain.setValueAtTime(vol, now);
    g.gain.exponentialRampToValueAtTime(0.001, now + 0.075);
    src.connect(filter);
    filter.connect(g);
    g.connect(ctx.destination);
    src.start(now);
    src.stop(now + 0.08);
  }

  playHitmarker(headshot: boolean): void {
    const ctx = this.ensureContext();
    if (!ctx) return;
    const now = ctx.currentTime;
    const vol = this.masterVolume * this.sfxVolume * 0.3;

    const osc = ctx.createOscillator();
    const g = ctx.createGain();
    osc.type = 'sine';
    osc.frequency.setValueAtTime(headshot ? 1650 : 980, now);
    osc.frequency.exponentialRampToValueAtTime(headshot ? 2200 : 620, now + 0.06);
    g.gain.setValueAtTime(vol, now);
    g.gain.exponentialRampToValueAtTime(0.001, now + 0.07);
    osc.connect(g);
    g.connect(ctx.destination);
    osc.start(now);
    osc.stop(now + 0.075);
  }

  playUiClick(): void {
    const ctx = this.ensureContext();
    if (!ctx) return;
    const now = ctx.currentTime;
    const osc = ctx.createOscillator();
    const g = ctx.createGain();
    osc.type = 'triangle';
    osc.frequency.setValueAtTime(620, now);
    osc.frequency.exponentialRampToValueAtTime(340, now + 0.04);
    g.gain.setValueAtTime(this.masterVolume * this.sfxVolume * 0.15, now);
    g.gain.exponentialRampToValueAtTime(0.001, now + 0.045);
    osc.connect(g);
    g.connect(ctx.destination);
    osc.start(now);
    osc.stop(now + 0.05);
  }

  playExplosion(distanceScale = 1, pan = 0, worldPos?: Vec3): void {
    const ctx = this.ensureContext();
    if (!ctx || !this.noiseBuffer) return;
    const now = ctx.currentTime;
    const vol = this.masterVolume * this.sfxVolume * Math.max(0.1, Math.min(1, distanceScale));
    const dest = this.createSpatialDestination(ctx, pan, worldPos);

    const src = ctx.createBufferSource();
    src.buffer = this.noiseBuffer;
    const lp = ctx.createBiquadFilter();
    lp.type = 'lowpass';
    lp.frequency.setValueAtTime(520, now);
    lp.frequency.exponentialRampToValueAtTime(85, now + 0.65);
    const g = ctx.createGain();
    g.gain.setValueAtTime(vol * 0.72, now);
    g.gain.exponentialRampToValueAtTime(0.001, now + 0.7);
    src.connect(lp);
    lp.connect(g);
    g.connect(dest);
    src.start(now);
    src.stop(now + 0.72);

    const sub = ctx.createOscillator();
    const subG = ctx.createGain();
    sub.type = 'sine';
    sub.frequency.setValueAtTime(110, now);
    sub.frequency.exponentialRampToValueAtTime(28, now + 0.45);
    subG.gain.setValueAtTime(vol * 0.58, now);
    subG.gain.exponentialRampToValueAtTime(0.001, now + 0.48);
    sub.connect(subG);
    subG.connect(dest);
    sub.start(now);
    sub.stop(now + 0.5);
  }

  playDamage(): void {
    const ctx = this.ensureContext();
    if (!ctx) return;
    const now = ctx.currentTime;
    const osc = ctx.createOscillator();
    const g = ctx.createGain();
    osc.type = 'sawtooth';
    osc.frequency.setValueAtTime(160, now);
    osc.frequency.exponentialRampToValueAtTime(65, now + 0.14);
    g.gain.setValueAtTime(this.masterVolume * this.sfxVolume * 0.24, now);
    g.gain.exponentialRampToValueAtTime(0.001, now + 0.15);
    osc.connect(g);
    g.connect(ctx.destination);
    osc.start(now);
    osc.stop(now + 0.16);
  }

  playJumpLand(isLanding: boolean): void {
    const ctx = this.ensureContext();
    if (!ctx || !this.noiseBuffer) return;
    const now = ctx.currentTime;
    const src = ctx.createBufferSource();
    src.buffer = this.noiseBuffer;
    const filter = ctx.createBiquadFilter();
    filter.type = 'lowpass';
    filter.frequency.value = isLanding ? 190 : 380;
    const g = ctx.createGain();
    g.gain.setValueAtTime(this.masterVolume * this.sfxVolume * (isLanding ? 0.2 : 0.09), now);
    g.gain.exponentialRampToValueAtTime(0.001, now + (isLanding ? 0.12 : 0.08));
    src.connect(filter);
    filter.connect(g);
    g.connect(ctx.destination);
    src.start(now);
    src.stop(now + 0.13);
  }

  playEmptyClick(): void {
    const ctx = this.ensureContext();
    if (!ctx) return;
    const now = ctx.currentTime;
    const osc = ctx.createOscillator();
    const g = ctx.createGain();
    osc.type = 'square';
    osc.frequency.setValueAtTime(1450, now);
    osc.frequency.exponentialRampToValueAtTime(820, now + 0.025);
    g.gain.setValueAtTime(this.masterVolume * this.sfxVolume * 0.18, now);
    g.gain.exponentialRampToValueAtTime(0.001, now + 0.03);
    osc.connect(g);
    g.connect(ctx.destination);
    osc.start(now);
    osc.stop(now + 0.035);
  }

  playMelee(): void {
    const ctx = this.ensureContext();
    if (!ctx || !this.noiseBuffer) return;
    const now = ctx.currentTime;
    const src = ctx.createBufferSource();
    src.buffer = this.noiseBuffer;
    const bp = ctx.createBiquadFilter();
    bp.type = 'bandpass';
    bp.frequency.setValueAtTime(950, now);
    bp.frequency.exponentialRampToValueAtTime(320, now + 0.14);
    const g = ctx.createGain();
    g.gain.setValueAtTime(this.masterVolume * this.sfxVolume * 0.3, now);
    g.gain.exponentialRampToValueAtTime(0.001, now + 0.15);
    src.connect(bp);
    bp.connect(g);
    g.connect(ctx.destination);
    src.start(now);
    src.stop(now + 0.16);
  }

  startMenuMusic(): void {
    if (this.musicTimer !== null) return;
    const notes = [110, 130.81, 146.83, 164.81, 130.81, 98];
    let idx = 0;
    this.musicTimer = window.setInterval(() => {
      if (!this.ctx || this.ctx.state !== 'running') return;
      const vol = this.masterVolume * this.musicVolume * 0.055;
      if (vol <= 0.001) return;
      const now = this.ctx.currentTime;
      const osc = this.ctx.createOscillator();
      const g = this.ctx.createGain();
      osc.type = 'sine';
      osc.frequency.setValueAtTime(notes[idx % notes.length], now);
      g.gain.setValueAtTime(0.001, now);
      g.gain.linearRampToValueAtTime(vol, now + 0.4);
      g.gain.exponentialRampToValueAtTime(0.001, now + 2.2);
      osc.connect(g);
      g.connect(this.ctx.destination);
      osc.start(now);
      osc.stop(now + 2.25);
      idx++;
    }, 2400);
  }

  stopMenuMusic(): void {
    if (this.musicTimer !== null) {
      clearInterval(this.musicTimer);
      this.musicTimer = null;
    }
  }

  playVictoryFanfare(): void {
    const ctx = this.ensureContext();
    if (!ctx) return;
    const now = ctx.currentTime;
    const vol = this.masterVolume * Math.max(0.15, this.musicVolume) * 0.25;
    const notes = [261.63, 329.63, 392.0, 523.25];
    notes.forEach((freq, idx) => {
      const osc = ctx.createOscillator();
      const g = ctx.createGain();
      osc.type = 'triangle';
      const t = now + idx * 0.11;
      osc.frequency.setValueAtTime(freq, t);
      g.gain.setValueAtTime(0.001, t);
      g.gain.linearRampToValueAtTime(vol, t + 0.04);
      g.gain.exponentialRampToValueAtTime(0.001, t + 0.55);
      osc.connect(g);
      g.connect(ctx.destination);
      osc.start(t);
      osc.stop(t + 0.58);
    });
  }
}
