import * as THREE from 'three';
import { EffectComposer } from 'three/examples/jsm/postprocessing/EffectComposer.js';
import { RenderPass } from 'three/examples/jsm/postprocessing/RenderPass.js';
import { UnrealBloomPass } from 'three/examples/jsm/postprocessing/UnrealBloomPass.js';
import { ShaderPass } from 'three/examples/jsm/postprocessing/ShaderPass.js';
import { OutputPass } from 'three/examples/jsm/postprocessing/OutputPass.js';
import type { AdvancedGraphicsSettings, GraphicsQuality, MapId } from '@operation-strike/shared';
import { GRAPHICS_PRESETS } from '@operation-strike/shared';

const ColorGradingShader = {
  uniforms: {
    tDiffuse: { value: null },
    uContrast: { value: 1.04 },
    uSaturation: { value: 1.04 },
    uWarmth: { value: 0.02 }
  },
  vertexShader: `
    varying vec2 vUv;
    void main() {
      vUv = uv;
      gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
    }
  `,
  fragmentShader: `
    uniform sampler2D tDiffuse;
    uniform float uContrast;
    uniform float uSaturation;
    uniform float uWarmth;
    varying vec2 vUv;
    void main() {
      vec4 tex = texture2D(tDiffuse, vUv);
      vec3 col = (tex.rgb - 0.5) * uContrast + 0.5;
      float luma = dot(col, vec3(0.2126, 0.7152, 0.0722));
      col = mix(vec3(luma), col, uSaturation);
      col.r += uWarmth * 0.6;
      col.b -= uWarmth * 0.6;
      gl_FragColor = vec4(clamp(col, 0.0, 1.0), tex.a);
    }
  `
};

export class RendererManager {
  readonly renderer: THREE.WebGLRenderer;
  private canvas: HTMLCanvasElement;
  private quality: GraphicsQuality = 'medium';
  private advanced: AdvancedGraphicsSettings;
  private colorblindFilter = '';
  private composer: EffectComposer | null = null;
  private renderPass: RenderPass | null = null;
  private bloomPass: UnrealBloomPass | null = null;
  private gradingPass: ShaderPass | null = null;
  private gradingPreset = { contrast: 1.04, saturation: 1.03, warmth: 0.02 };

  constructor(canvas: HTMLCanvasElement, quality: GraphicsQuality, advanced?: AdvancedGraphicsSettings) {
    this.canvas = canvas;
    this.quality = quality;
    this.advanced = advanced ? { ...advanced } : { ...GRAPHICS_PRESETS[quality] };
    this.renderer = new THREE.WebGLRenderer({
      canvas,
      antialias: this.advanced.antiAliasing !== 'off',
      powerPreference: 'high-performance'
    });
    this.renderer.toneMapping = THREE.ACESFilmicToneMapping;
    this.renderer.toneMappingExposure = 1.08;
    this.renderer.outputColorSpace = THREE.SRGBColorSpace;
    this.applyAdvanced(quality, this.advanced);
    this.resize();
    window.addEventListener('resize', this.resize);
    window.addEventListener('orientationchange', this.resize);
    document.addEventListener('fullscreenchange', this.resize);
    window.visualViewport?.addEventListener('resize', this.resize);
  }

  getWebGLContext(): WebGLRenderingContext | WebGL2RenderingContext {
    return this.renderer.getContext();
  }

  applyQuality(quality: GraphicsQuality): void {
    this.applyAdvanced(quality, GRAPHICS_PRESETS[quality]);
  }

  applyAdvanced(quality: GraphicsQuality, adv: AdvancedGraphicsSettings): void {
    this.quality = quality;
    this.advanced = { ...adv };

    // Real render resolution scaling (50% - 100%) combined with DPR cap
    const baseDpr = Math.min(window.devicePixelRatio || 1, quality === 'high' ? 2 : quality === 'medium' ? 1.5 : 1);
    const scale = Math.max(0.5, Math.min(1.0, adv.renderResolution / 100));
    this.renderer.setPixelRatio(Math.max(0.5, baseDpr * scale));

    // Real shadow map toggles & filtering
    if (adv.shadowQuality === 'off') {
      this.renderer.shadowMap.enabled = false;
    } else {
      this.renderer.shadowMap.enabled = true;
      this.renderer.shadowMap.type =
        adv.shadowQuality === 'high'
          ? THREE.PCFSoftShadowMap
          : adv.shadowQuality === 'medium'
            ? THREE.PCFShadowMap
            : THREE.BasicShadowMap;
    }
    this.renderer.shadowMap.needsUpdate = true;

    // Tone mapping & post-processing exposure
    if (adv.postProcessing === 'off') {
      this.renderer.toneMapping = THREE.NoToneMapping;
      this.renderer.toneMappingExposure = 1.0;
    } else {
      this.renderer.toneMapping = THREE.ACESFilmicToneMapping;
      this.renderer.toneMappingExposure = adv.bloom ? 1.1 : adv.postProcessing === 'high' ? 1.08 : 1.04;
    }

    if (this.bloomPass) {
      this.bloomPass.strength = adv.postProcessing === 'high' ? 0.34 : 0.22;
      this.bloomPass.radius = 0.35;
      this.bloomPass.threshold = 0.88;
    }

    this.applyCanvasPostFilters();
  }

  setMapColorGrading(mapId: MapId): void {
    const presets: Record<MapId, { contrast: number; saturation: number; warmth: number }> = {
      military_base: { contrast: 1.04, saturation: 1.03, warmth: 0.02 },
      desert_battlefield: { contrast: 1.06, saturation: 1.08, warmth: 0.055 },
      forest_outpost: { contrast: 1.03, saturation: 1.06, warmth: -0.015 },
      urban_combat: { contrast: 1.07, saturation: 0.96, warmth: -0.035 }
    };
    this.gradingPreset = presets[mapId] ?? presets.military_base;
    if (this.gradingPass) {
      this.gradingPass.uniforms.uContrast.value = this.gradingPreset.contrast;
      this.gradingPass.uniforms.uSaturation.value = this.gradingPreset.saturation;
      this.gradingPass.uniforms.uWarmth.value = this.gradingPreset.warmth;
    }
  }

  setAccessibilityFilter(colorblindMode: string): void {
    if (colorblindMode === 'protanopia') {
      this.colorblindFilter = 'sepia(0.22) hue-rotate(-14deg) saturate(1.15)';
    } else if (colorblindMode === 'deuteranopia') {
      this.colorblindFilter = 'sepia(0.18) hue-rotate(18deg) saturate(1.15)';
    } else if (colorblindMode === 'tritanopia') {
      this.colorblindFilter = 'hue-rotate(120deg) saturate(0.92)';
    } else {
      this.colorblindFilter = '';
    }
    this.applyCanvasPostFilters();
  }

  private applyCanvasPostFilters(): void {
    this.canvas.style.filter = this.colorblindFilter;
  }

  getQuality(): GraphicsQuality {
    return this.quality;
  }

  getEffectiveResolutionPercent(): number {
    return this.advanced.renderResolution;
  }

  resize = (): void => {
    const w = Math.max(1, window.innerWidth);
    const h = Math.max(1, window.innerHeight);
    this.renderer.setSize(w, h, false);
    this.composer?.setSize(w, h);
  };

  render(scene: THREE.Scene, camera: THREE.Camera): void {
    const useWebGlBloom = this.advanced.postProcessing !== 'off' && this.advanced.bloom;
    if (useWebGlBloom) {
      if (!this.composer) {
        const w = Math.max(1, window.innerWidth);
        const h = Math.max(1, window.innerHeight);
        this.composer = new EffectComposer(this.renderer);
        this.renderPass = new RenderPass(scene, camera);
        this.bloomPass = new UnrealBloomPass(
          new THREE.Vector2(w, h),
          this.advanced.postProcessing === 'high' ? 0.34 : 0.22,
          0.35,
          0.88
        );
        this.composer.addPass(this.renderPass);
        this.composer.addPass(this.bloomPass);
        this.gradingPass = new ShaderPass(ColorGradingShader);
        this.gradingPass.uniforms.uContrast.value = this.gradingPreset.contrast;
        this.gradingPass.uniforms.uSaturation.value = this.gradingPreset.saturation;
        this.gradingPass.uniforms.uWarmth.value = this.gradingPreset.warmth;
        this.composer.addPass(this.gradingPass);
        this.composer.addPass(new OutputPass());
        this.composer.setPixelRatio(this.renderer.getPixelRatio());
      } else if (this.renderPass) {
        this.renderPass.scene = scene;
        this.renderPass.camera = camera;
      }
      this.composer.render();
      return;
    }
    this.renderer.render(scene, camera);
  }

  dispose(): void {
    window.removeEventListener('resize', this.resize);
    window.removeEventListener('orientationchange', this.resize);
    document.removeEventListener('fullscreenchange', this.resize);
    window.visualViewport?.removeEventListener('resize', this.resize);
    this.composer?.dispose();
    this.renderer.dispose();
  }
}
