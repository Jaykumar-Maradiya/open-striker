import * as THREE from 'three';
import { EffectComposer } from 'three/examples/jsm/postprocessing/EffectComposer.js';
import { RenderPass } from 'three/examples/jsm/postprocessing/RenderPass.js';
import { UnrealBloomPass } from 'three/examples/jsm/postprocessing/UnrealBloomPass.js';
import { OutputPass } from 'three/examples/jsm/postprocessing/OutputPass.js';
import type { AdvancedGraphicsSettings, GraphicsQuality } from '@operation-strike/shared';
import { GRAPHICS_PRESETS } from '@operation-strike/shared';

export class RendererManager {
  readonly renderer: THREE.WebGLRenderer;
  private canvas: HTMLCanvasElement;
  private quality: GraphicsQuality = 'medium';
  private advanced: AdvancedGraphicsSettings;
  private colorblindFilter = '';
  private composer: EffectComposer | null = null;
  private renderPass: RenderPass | null = null;
  private bloomPass: UnrealBloomPass | null = null;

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
