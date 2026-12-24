import type { WeaponId } from '@operation-strike/shared';

export class AudioManager {
  private ctx: AudioContext | null = null;
  private noiseBuffer: AudioBuffer | null = null;
  private masterVolume = 0.75;
  private sfxVolume = 0.85;
  private ambientVolume = 0.45;
  private ambientGain: GainNode | null = null;
  private ambientSource: AudioBufferSourceNode | null = null;

  setVolumes(master: number, sfx: number, ambient: number): void {
    this.masterVolume = master;
    this.sfxVolume = sfx;
    this.ambientVolume = ambient;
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

  playGunshot(weaponId: WeaponId, distanceScale = 1): void {
    const ctx = this.ensureContext();
    if (!ctx || !this.noiseBuffer) return;

    const now = ctx.currentTime;
    const vol = this.masterVolume * this.sfxVolume * Math.max(0.08, Math.min(1, distanceScale));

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
    gain.connect(ctx.destination);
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
    oscGain.connect(ctx.destination);
    osc.start(now);
    osc.stop(now + 0.11);
  }

  playReload(): void {
    const ctx = this.ensureContext();
    if (!ctx) return;
    const now = ctx.currentTime;
    const vol = this.masterVolume * this.sfxVolume * 0.28;

    const clicks = [0, 0.25, 0.65];
    clicks.forEach((offset, idx) => {
      const osc = ctx.createOscillator();
      const g = ctx.createGain();
      osc.type = 'square';
      osc.frequency.setValueAtTime(idx === 2 ? 780 : 480 + idx * 90, now + offset);
      g.gain.setValueAtTime(vol, now + offset);
      g.gain.exponentialRampToValueAtTime(0.001, now + offset + 0.05);
      osc.connect(g);
      g.connect(ctx.destination);
      osc.start(now + offset);
      osc.stop(now + offset + 0.055);
    });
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
}
