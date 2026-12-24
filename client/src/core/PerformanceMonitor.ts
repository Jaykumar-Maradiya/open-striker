import type { AdvancedGraphicsSettings, ResolvedGraphicsTier } from '@operation-strike/shared';

export interface PerformanceSnapshot {
  currentFps: number;
  averageFps: number;
  minFps: number;
  frameTimeMs: number;
  spikeCount: number;
  estimatedGpuLoadPct: number;
}

export interface AdaptiveAdjustment {
  nextTier?: ResolvedGraphicsTier;
  advancedPatch: Partial<AdvancedGraphicsSettings>;
  reason: string;
}

interface FrameSample {
  t: number;
  dtMs: number;
}

export class PerformanceMonitor {
  private samples: FrameSample[] = [];
  private currentFps = 60;
  private averageFps = 60;
  private minFps = 60;
  private lastFrameMs = 16.67;
  private spikeCount = 0;
  private lowStreakMs = 0;
  private lastAdaptAt = -Infinity;
  private readonly cooldownMs = 10_000;
  private readonly windowMs = 3_000;

  recordFrame(nowMs: number, dtMs: number): PerformanceSnapshot {
    const clampedDt = Math.max(1, Math.min(250, dtMs));
    this.lastFrameMs = clampedDt;
    const instFps = 1000 / clampedDt;
    this.currentFps = this.currentFps * 0.8 + instFps * 0.2;

    if (clampedDt > 42) {
      this.spikeCount += 1;
    }

    this.samples.push({ t: nowMs, dtMs: clampedDt });
    const cutoff = nowMs - this.windowMs;
    while (this.samples.length > 0 && this.samples[0].t < cutoff) {
      this.samples.shift();
    }

    let sumDt = 0;
    let maxDt = 0;
    for (const s of this.samples) {
      sumDt += s.dtMs;
      if (s.dtMs > maxDt) maxDt = s.dtMs;
    }
    const avgDt = this.samples.length > 0 ? sumDt / this.samples.length : 16.67;
    this.averageFps = 1000 / Math.max(1, avgDt);
    this.minFps = 1000 / Math.max(1, maxDt);

    return this.getSnapshot();
  }

  getSnapshot(): PerformanceSnapshot {
    const estimatedGpuLoadPct = Math.max(
      12,
      Math.min(100, Math.round((this.lastFrameMs / 16.67) * 65))
    );
    return {
      currentFps: Math.round(this.currentFps),
      averageFps: Math.round(this.averageFps),
      minFps: Math.round(this.minFps),
      frameTimeMs: Number(this.lastFrameMs.toFixed(1)),
      spikeCount: this.spikeCount,
      estimatedGpuLoadPct
    };
  }

  /**
   * Evaluates whether Adaptive Graphics should gently step down expensive options.
   * Respects cooldowns, sustained thresholds, and avoids interrupting active firefights
   * unless performance is critically low (< 22 FPS).
   */
  evaluateAdaptive(params: {
    nowMs: number;
    dtMs: number;
    enabled: boolean;
    inActiveCombatMoment: boolean;
    currentTier: ResolvedGraphicsTier;
    advanced: AdvancedGraphicsSettings;
  }): AdaptiveAdjustment | null {
    if (!params.enabled) {
      this.lowStreakMs = 0;
      return null;
    }
    if (this.samples.length < 30) return null;
    if (params.nowMs - this.lastAdaptAt < this.cooldownMs) return null;

    const targetFps = params.advanced.fpsLimit > 0 ? Math.min(48, params.advanced.fpsLimit * 0.8) : 42;
    const severe = this.averageFps < 22;

    if (this.averageFps < targetFps) {
      this.lowStreakMs += params.dtMs;
    } else {
      this.lowStreakMs = Math.max(0, this.lowStreakMs - params.dtMs * 1.5);
      return null;
    }

    // Require 4 seconds of sustained low performance (2.5s if severe)
    if (this.lowStreakMs < (severe ? 2500 : 4000)) return null;
    if (params.inActiveCombatMoment && !severe) return null;

    this.lastAdaptAt = params.nowMs;
    this.lowStreakMs = 0;

    const adv = params.advanced;
    // Gradual step-down order: bloom/post -> shadows -> resolution -> particles/vegetation -> tier
    if (adv.bloom || adv.postProcessing === 'high') {
      return {
        advancedPatch: { bloom: false, postProcessing: 'low' },
        reason: `Adaptive Graphics reduced Post-Processing (${Math.round(this.averageFps)} FPS)`
      };
    }
    if (adv.shadowQuality === 'high' || adv.shadowQuality === 'medium') {
      const nextShadow = adv.shadowQuality === 'high' ? 'medium' : 'low';
      return {
        advancedPatch: { shadowQuality: nextShadow },
        reason: `Adaptive Graphics lowered Shadows to ${nextShadow.toUpperCase()} (${Math.round(this.averageFps)} FPS)`
      };
    }
    if (adv.renderResolution > 70) {
      const nextRes = Math.max(60, adv.renderResolution - 15);
      return {
        advancedPatch: { renderResolution: nextRes },
        reason: `Adaptive Graphics scaled Render Resolution to ${nextRes}% (${Math.round(this.averageFps)} FPS)`
      };
    }
    if (adv.particleQuality !== 'low' || adv.vegetationDensity !== 'low') {
      return {
        advancedPatch: { particleQuality: 'low', effectsQuality: 'low', vegetationDensity: 'low' },
        reason: `Adaptive Graphics lowered Particles & Foliage (${Math.round(this.averageFps)} FPS)`
      };
    }
    if (params.currentTier !== 'low') {
      const nextTier: ResolvedGraphicsTier = params.currentTier === 'high' ? 'medium' : 'low';
      return {
        nextTier,
        advancedPatch: { shadowQuality: 'off', renderResolution: 70 },
        reason: `Adaptive Graphics switched to ${nextTier.toUpperCase()} profile (${Math.round(this.averageFps)} FPS)`
      };
    }
    return null;
  }

  reset(): void {
    this.samples = [];
    this.lowStreakMs = 0;
    this.spikeCount = 0;
  }
}
