import type { ResolvedGraphicsTier } from '@operation-strike/shared';

export type DeviceCategory =
  | 'older_mobile'
  | 'budget_mobile'
  | 'mid_mobile'
  | 'flagship_mobile'
  | 'older_laptop'
  | 'standard_laptop'
  | 'gaming_laptop'
  | 'desktop_integrated'
  | 'desktop_gaming';

export interface SupportedGraphicsFeatures {
  webglVersion: 1 | 2;
  supportsShadows: boolean;
  supportsMSAA: boolean;
  supportsFXAA: boolean;
  supportsPostProcessing: boolean;
  supportsBloom: boolean;
  supportsAmbientOcclusion: boolean;
  supportsReflections: boolean;
  supportsVSyncToggle: boolean; // Browser rAF is V-Sync locked; explicit toggle is informational
  maxTextureSize: number;
  maxAnisotropy: number;
}

export interface InputCapabilities {
  hasTouch: boolean;
  hasFinePointer: boolean;
  hasCoarsePointer: boolean;
  hasGamepadApi: boolean;
  isCompactViewport: boolean;
  isTabletViewport: boolean;
  defaultInputProfile: 'desktop' | 'mobile' | 'tablet';
}

export interface DeviceCapabilityProfile {
  category: DeviceCategory;
  categoryLabel: string;
  score: number; // 0..100
  recommendedPreset: ResolvedGraphicsTier;
  gpuTier: 'software' | 'low' | 'mid' | 'high' | 'unknown';
  rendererSummary: string;
  cpuCores: number | null;
  memoryGb: number | null;
  pixelRatio: number;
  screenWidth: number;
  screenHeight: number;
  features: SupportedGraphicsFeatures;
  input: InputCapabilities;
}

export interface RawHardwareProbe {
  webglVersion: 1 | 2;
  maxTextureSize: number;
  maxRenderbufferSize: number;
  maxSamples: number;
  maxAnisotropy: number;
  hasFloatTextures: boolean;
  rendererString: string | null;
  cpuCores: number | null;
  memoryGb: number | null;
  hasCoarsePointer: boolean;
  hasFinePointer: boolean;
  maxTouchPoints: number;
  screenWidth: number;
  screenHeight: number;
  pixelRatio: number;
}

function classifyGpuRenderer(renderer: string | null): 'software' | 'low' | 'mid' | 'high' | 'unknown' {
  if (!renderer) return 'unknown';
  const r = renderer.toLowerCase();
  if (r.includes('swiftshader') || r.includes('llvmpipe') || r.includes('software') || r.includes('basic render')) {
    return 'software';
  }
  if (
    /rtx\s*[2-5]\d{3}|gtx\s*1[6-9]\d{2}|rx\s*[6-9]\d{3}|radeon\s*pro|apple\s*m[1-9]|adreno\s*(7[3-9]\d|8\d\d)|apple\s*gpu/i.test(
      renderer
    )
  ) {
    return 'high';
  }
  if (
    /gtx\s*(9\d\d|10\d\d)|rx\s*5\d\d|intel(?:\(r\))?\s*(iris|arc)|vega|adreno\s*6[4-9]\d|mali-g7[6-9]|mali-g[8-9]\d|immortalis/i.test(
      renderer
    )
  ) {
    return 'mid';
  }
  if (/intel(?:\(r\))?\s*(hd|uhd)|adreno\s*[3-5]\d\d|adreno\s*6[0-3]\d|mali-g[3-6]\d|powervr|geforce\s*(mx|[4-8]\d\d)/i.test(renderer)) {
    return 'low';
  }
  return 'unknown';
}

export function scoreDeviceCapabilities(probe: RawHardwareProbe): DeviceCapabilityProfile {
  const isTouchPrimary = probe.hasCoarsePointer && !probe.hasFinePointer;
  const minDim = Math.min(probe.screenWidth, probe.screenHeight);
  const maxDim = Math.max(probe.screenWidth, probe.screenHeight);
  const isCompactViewport = isTouchPrimary && minDim < 600;
  const isTabletViewport = isTouchPrimary && minDim >= 600 && maxDim <= 1400;

  let score = 42;

  // WebGL capabilities
  if (probe.webglVersion === 2) score += 12;
  else score -= 18;

  if (probe.maxTextureSize >= 16384) score += 10;
  else if (probe.maxTextureSize >= 8192) score += 6;
  else if (probe.maxTextureSize <= 2048) score -= 14;

  if (probe.maxSamples >= 4) score += 5;
  if (probe.hasFloatTextures) score += 5;

  // CPU & Memory (optional, safely ignored when unavailable)
  if (probe.cpuCores !== null) {
    if (probe.cpuCores >= 12) score += 12;
    else if (probe.cpuCores >= 8) score += 8;
    else if (probe.cpuCores >= 4) score += 3;
    else score -= 12;
  }

  if (probe.memoryGb !== null) {
    if (probe.memoryGb >= 8) score += 8;
    else if (probe.memoryGb >= 4) score += 2;
    else score -= 14;
  }

  // GPU renderer classification (when exposed by browser)
  const gpuTier = classifyGpuRenderer(probe.rendererString);
  if (gpuTier === 'software') score -= 35;
  else if (gpuTier === 'low') score -= 14;
  else if (gpuTier === 'mid') score += 6;
  else if (gpuTier === 'high') score += 22;

  // Mobile thermal/power headroom adjustment (high DPR on phone does not imply desktop GPU)
  if (isTouchPrimary) {
    score -= 10;
    if (probe.pixelRatio >= 3 && gpuTier !== 'high') {
      score -= 4;
    }
  }

  score = Math.max(5, Math.min(100, Math.round(score)));

  let recommendedPreset: ResolvedGraphicsTier = 'medium';
  if (score < 42 || gpuTier === 'software' || probe.webglVersion === 1) {
    recommendedPreset = 'low';
  } else if (score >= 72) {
    recommendedPreset = 'high';
  }

  let category: DeviceCategory;
  let categoryLabel: string;
  if (isTouchPrimary) {
    if (score < 32) {
      category = 'older_mobile';
      categoryLabel = 'Older / Entry Mobile Device';
    } else if (score < 46) {
      category = 'budget_mobile';
      categoryLabel = 'Budget Mobile / Tablet';
    } else if (score < 70) {
      category = 'mid_mobile';
      categoryLabel = 'Mid-Range Mobile / Tablet';
    } else {
      category = 'flagship_mobile';
      categoryLabel = 'Flagship Mobile / Tablet';
    }
  } else if (gpuTier === 'high' && score >= 74) {
    category = maxDim <= 1600 ? 'gaming_laptop' : 'desktop_gaming';
    categoryLabel = category === 'gaming_laptop' ? 'Gaming Laptop' : 'Desktop Gaming GPU';
  } else if (gpuTier === 'low' || gpuTier === 'software') {
    category = score < 42 ? 'older_laptop' : 'desktop_integrated';
    categoryLabel = category === 'older_laptop' ? 'Older Laptop / Low-Power PC' : 'Desktop / Integrated GPU';
  } else {
    category = 'standard_laptop';
    categoryLabel = 'Standard PC / Laptop';
  }

  const features: SupportedGraphicsFeatures = {
    webglVersion: probe.webglVersion,
    supportsShadows: probe.maxTextureSize >= 2048 && gpuTier !== 'software',
    supportsMSAA: probe.webglVersion === 2 && probe.maxSamples >= 2,
    supportsFXAA: true,
    supportsPostProcessing: probe.webglVersion === 2 || probe.maxTextureSize >= 4096,
    supportsBloom: probe.webglVersion === 2 && probe.hasFloatTextures,
    supportsAmbientOcclusion: probe.webglVersion === 2,
    supportsReflections: probe.maxTextureSize >= 2048,
    supportsVSyncToggle: false, // Browsers synchronize requestAnimationFrame to compositor V-Sync
    maxTextureSize: probe.maxTextureSize,
    maxAnisotropy: probe.maxAnisotropy
  };

  const defaultInputProfile: 'desktop' | 'mobile' | 'tablet' = !isTouchPrimary
    ? 'desktop'
    : isTabletViewport
      ? 'tablet'
      : 'mobile';

  return {
    category,
    categoryLabel,
    score,
    recommendedPreset,
    gpuTier,
    rendererSummary: probe.rendererString
      ? probe.rendererString.slice(0, 48)
      : `WebGL ${probe.webglVersion} (${probe.maxTextureSize}px max tex)`,
    cpuCores: probe.cpuCores,
    memoryGb: probe.memoryGb,
    pixelRatio: probe.pixelRatio,
    screenWidth: probe.screenWidth,
    screenHeight: probe.screenHeight,
    features,
    input: {
      hasTouch: probe.maxTouchPoints > 0 || probe.hasCoarsePointer,
      hasFinePointer: probe.hasFinePointer,
      hasCoarsePointer: probe.hasCoarsePointer,
      hasGamepadApi: typeof navigator !== 'undefined' && typeof navigator.getGamepads === 'function',
      isCompactViewport,
      isTabletViewport,
      defaultInputProfile
    }
  };
}

export function detectDeviceCapabilities(existingGl?: WebGLRenderingContext | WebGL2RenderingContext | null): DeviceCapabilityProfile {
  let gl: WebGLRenderingContext | WebGL2RenderingContext | null = existingGl ?? null;
  let tempCanvas: HTMLCanvasElement | null = null;

  if (!gl && typeof document !== 'undefined') {
    tempCanvas = document.createElement('canvas');
    gl =
      (tempCanvas.getContext('webgl2') as WebGL2RenderingContext | null) ||
      (tempCanvas.getContext('webgl') as WebGLRenderingContext | null);
  }

  let webglVersion: 1 | 2 = 1;
  let maxTextureSize = 2048;
  let maxRenderbufferSize = 2048;
  let maxSamples = 0;
  let maxAnisotropy = 1;
  let hasFloatTextures = false;
  let rendererString: string | null = null;

  if (gl) {
    const isGl2 = typeof WebGL2RenderingContext !== 'undefined' && gl instanceof WebGL2RenderingContext;
    webglVersion = isGl2 ? 2 : 1;
    try {
      maxTextureSize = Number(gl.getParameter(gl.MAX_TEXTURE_SIZE)) || 2048;
      maxRenderbufferSize = Number(gl.getParameter(gl.MAX_RENDERBUFFER_SIZE)) || 2048;
      if (isGl2) {
        maxSamples = Number(gl.getParameter((gl as WebGL2RenderingContext).MAX_SAMPLES)) || 0;
        hasFloatTextures = Boolean(gl.getExtension('EXT_color_buffer_float'));
      } else {
        hasFloatTextures = Boolean(gl.getExtension('OES_texture_float'));
      }
      const anisoExt =
        gl.getExtension('EXT_texture_filter_anisotropic') ||
        gl.getExtension('WEBKIT_EXT_texture_filter_anisotropic');
      if (anisoExt) {
        maxAnisotropy = Number(gl.getParameter(anisoExt.MAX_TEXTURE_MAX_ANISOTROPY_EXT)) || 1;
      }
      const dbg = gl.getExtension('WEBGL_debug_renderer_info');
      if (dbg) {
        const raw = gl.getParameter(dbg.UNMASKED_RENDERER_WEBGL);
        if (typeof raw === 'string' && raw.length > 0) {
          rendererString = raw;
        }
      }
    } catch {
      // Safe fallback when browser restricts WebGL queries
    }
  }

  const nav = typeof navigator !== 'undefined' ? (navigator as Navigator & { deviceMemory?: number }) : null;
  const cpuCores = nav && typeof nav.hardwareConcurrency === 'number' ? nav.hardwareConcurrency : null;
  const memoryGb = nav && typeof nav.deviceMemory === 'number' ? nav.deviceMemory : null;
  const maxTouchPoints = nav && typeof nav.maxTouchPoints === 'number' ? nav.maxTouchPoints : 0;

  const mq = (q: string) =>
    typeof window !== 'undefined' && typeof window.matchMedia === 'function'
      ? window.matchMedia(q).matches
      : false;

  const hasCoarsePointer = mq('(pointer: coarse)') || mq('(any-pointer: coarse)');
  const hasFinePointer = mq('(pointer: fine)') || mq('(any-pointer: fine)');

  const screenWidth = typeof window !== 'undefined' ? window.innerWidth || window.screen?.width || 1280 : 1280;
  const screenHeight = typeof window !== 'undefined' ? window.innerHeight || window.screen?.height || 720 : 720;
  const pixelRatio = typeof window !== 'undefined' ? window.devicePixelRatio || 1 : 1;

  if (tempCanvas) {
    tempCanvas.width = 0;
    tempCanvas.height = 0;
  }

  return scoreDeviceCapabilities({
    webglVersion,
    maxTextureSize,
    maxRenderbufferSize,
    maxSamples,
    maxAnisotropy,
    hasFloatTextures,
    rendererString,
    cpuCores,
    memoryGb,
    hasCoarsePointer,
    hasFinePointer,
    maxTouchPoints,
    screenWidth,
    screenHeight,
    pixelRatio
  });
}
