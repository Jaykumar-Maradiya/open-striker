import * as THREE from 'three';
import type { AdvancedGraphicsSettings, GraphicsQuality, MapConfig } from '@operation-strike/shared';
import { GRAPHICS_PRESETS } from '@operation-strike/shared';

export class SceneManager {
  readonly scene: THREE.Scene;
  readonly sunLight: THREE.DirectionalLight;
  readonly hemiLight: THREE.HemisphereLight;
  readonly fillLight: THREE.DirectionalLight;
  private skyMesh: THREE.Mesh | null = null;
  private currentMap: MapConfig | null = null;
  private advanced: AdvancedGraphicsSettings = { ...GRAPHICS_PRESETS.medium };

  constructor() {
    this.scene = new THREE.Scene();
    this.scene.background = new THREE.Color('#20262b');

    this.hemiLight = new THREE.HemisphereLight('#a8bfd4', '#3d4035', 0.8);
    this.scene.add(this.hemiLight);

    this.sunLight = new THREE.DirectionalLight('#fff2d8', 1.9);
    this.sunLight.position.set(45, 65, 30);
    this.sunLight.castShadow = true;
    this.sunLight.shadow.camera.near = 5;
    this.sunLight.shadow.camera.far = 190;
    const d = 62;
    this.sunLight.shadow.camera.left = -d;
    this.sunLight.shadow.camera.right = d;
    this.sunLight.shadow.camera.top = d;
    this.sunLight.shadow.camera.bottom = -d;
    this.sunLight.shadow.bias = -0.0005;
    this.scene.add(this.sunLight);

    // Secondary rim/bounce fill light enabled on High lighting quality
    this.fillLight = new THREE.DirectionalLight('#7fa4c8', 0.45);
    this.fillLight.position.set(-40, 28, -35);
    this.fillLight.castShadow = false;
    this.scene.add(this.fillLight);
  }

  applyQuality(quality: GraphicsQuality): void {
    this.applyAdvanced(GRAPHICS_PRESETS[quality]);
  }

  applyAdvanced(adv: AdvancedGraphicsSettings): void {
    this.advanced = { ...adv };

    // Shadows
    const shadowSizes: Record<AdvancedGraphicsSettings['shadowQuality'], number> = {
      off: 256,
      low: 512,
      medium: 1024,
      high: 2048
    };
    const size = shadowSizes[adv.shadowQuality];
    this.sunLight.castShadow = adv.shadowQuality !== 'off';
    if (this.sunLight.shadow.mapSize.width !== size) {
      this.sunLight.shadow.mapSize.set(size, size);
      this.sunLight.shadow.map?.dispose();
      this.sunLight.shadow.map = null;
    }

    // Lighting quality & Ambient Occlusion contrast
    const aoBoost = adv.ambientOcclusion === 'high' ? 0.85 : adv.ambientOcclusion === 'low' ? 0.94 : 1.05;
    this.fillLight.visible = adv.lightingQuality === 'high';
    this.fillLight.intensity = adv.reflections === 'high' ? 0.55 : 0.35;
    if (this.currentMap) {
      this.sunLight.intensity =
        this.currentMap.sunIntensity *
        (adv.lightingQuality === 'low' ? 0.85 : adv.lightingQuality === 'high' ? 1.08 : 1.0);
      this.hemiLight.intensity = this.currentMap.ambientIntensity * aoBoost;
      this.applyFogDistance(this.currentMap);
    }
  }

  getRecommendedFarPlane(): number {
    if (this.advanced.viewDistance === 'near') return 165;
    if (this.advanced.viewDistance === 'medium') return 260;
    return 380;
  }

  private applyFogDistance(map: MapConfig): void {
    const mult =
      this.advanced.viewDistance === 'near'
        ? 0.62
        : this.advanced.viewDistance === 'medium'
          ? 0.95
          : 1.35;
    this.scene.fog = new THREE.Fog(map.fogColor, map.fogNear * mult, map.fogFar * mult);
  }

  applyMapAtmosphere(map: MapConfig): void {
    this.currentMap = map;
    this.applyFogDistance(map);
    this.scene.background = new THREE.Color(map.skyBottomColor);

    this.sunLight.color.set(map.sunColor);
    this.sunLight.position.set(map.sunPosition.x, map.sunPosition.y, map.sunPosition.z);

    this.hemiLight.color.set(map.skyTopColor);
    this.hemiLight.groundColor.set(map.groundColor);

    this.applyAdvanced(this.advanced);
    this.rebuildSkyDome(map.skyTopColor, map.skyBottomColor);
  }

  private rebuildSkyDome(topHex: string, bottomHex: string): void {
    if (this.skyMesh) {
      this.scene.remove(this.skyMesh);
      this.skyMesh.geometry.dispose();
      (this.skyMesh.material as THREE.Material).dispose();
    }

    const geo = new THREE.SphereGeometry(280, 20, 14);
    const mat = new THREE.ShaderMaterial({
      side: THREE.BackSide,
      depthWrite: false,
      uniforms: {
        topColor: { value: new THREE.Color(topHex) },
        bottomColor: { value: new THREE.Color(bottomHex) }
      },
      vertexShader: `
        varying vec3 vWorldPosition;
        void main() {
          vec4 worldPosition = modelMatrix * vec4(position, 1.0);
          vWorldPosition = worldPosition.xyz;
          gl_Position = projectionMatrix * viewMatrix * worldPosition;
        }
      `,
      fragmentShader: `
        uniform vec3 topColor;
        uniform vec3 bottomColor;
        varying vec3 vWorldPosition;
        void main() {
          float h = normalize(vWorldPosition).y;
          float t = clamp(pow(max(h, 0.0), 0.55), 0.0, 1.0);
          gl_FragColor = vec4(mix(bottomColor, topColor, t), 1.0);
        }
      `
    });

    this.skyMesh = new THREE.Mesh(geo, mat);
    this.scene.add(this.skyMesh);
  }
}
