import * as THREE from 'three';
import type { AdvancedGraphicsSettings, GraphicsQuality, MapConfig } from '@operation-strike/shared';
import { GRAPHICS_PRESETS } from '@operation-strike/shared';

export class SceneManager {
  readonly scene: THREE.Scene;
  readonly sunLight: THREE.DirectionalLight;
  readonly hemiLight: THREE.HemisphereLight;
  readonly fillLight: THREE.DirectionalLight;
  private skyMesh: THREE.Mesh | null = null;
  private hazeMesh: THREE.Mesh | null = null;
  private hazeUniforms: {
    uFogColor: { value: THREE.Color };
    uSunColor: { value: THREE.Color };
    uDensity: { value: number };
    uTime: { value: number };
  } | null = null;
  private skyUniforms: {
    topColor: { value: THREE.Color };
    bottomColor: { value: THREE.Color };
    sunDir: { value: THREE.Vector3 };
    sunColor: { value: THREE.Color };
    uTime: { value: number };
    cloudDensity: { value: number };
  } | null = null;
  private currentMap: MapConfig | null = null;
  private advanced: AdvancedGraphicsSettings = { ...GRAPHICS_PRESETS.medium };
  private envGeneratedFor = '';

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
    this.sunLight.shadow.bias = -0.0003;
    this.sunLight.shadow.normalBias = 0.025;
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
    this.sunLight.shadow.radius =
      adv.shadowQuality === 'high' ? 3.5 : adv.shadowQuality === 'medium' ? 2.5 : 1.5;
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
      const weather = this.resolveWeather(this.currentMap);
      const weatherSunMult =
        weather === 'rain' ? 0.68 : weather === 'fog' ? 0.76 : weather === 'cloudy' ? 0.85 : 1.0;
      this.sunLight.intensity =
        this.currentMap.sunIntensity *
        weatherSunMult *
        (adv.lightingQuality === 'low' ? 0.85 : adv.lightingQuality === 'high' ? 1.08 : 1.0);
      this.hemiLight.intensity = this.currentMap.ambientIntensity * aoBoost;
      if (this.skyUniforms) {
        this.skyUniforms.cloudDensity.value =
          weather === 'rain' ? 0.92 : weather === 'cloudy' ? 0.78 : weather === 'fog' ? 0.65 : 0.35;
      }
      this.applyFogDistance(this.currentMap);
    }
  }

  getRecommendedFarPlane(): number {
    if (this.advanced.viewDistance === 'near') return 165;
    if (this.advanced.viewDistance === 'medium') return 260;
    return 380;
  }

  private resolveWeather(map: MapConfig): 'sunny' | 'cloudy' | 'rain' | 'fog' {
    const w = this.advanced.weather || 'auto';
    if (w !== 'auto') return w;
    if (map.id === 'forest_outpost') return 'fog';
    if (map.id === 'urban_combat') return 'cloudy';
    return 'sunny';
  }

  private applyFogDistance(map: MapConfig): void {
    const weather = this.resolveWeather(map);
    const mult =
      this.advanced.viewDistance === 'near'
        ? 0.62
        : this.advanced.viewDistance === 'medium'
          ? 0.95
          : 1.35;
    const weatherFogMult = weather === 'fog' ? 0.58 : weather === 'rain' ? 0.72 : 1.0;
    this.scene.fog = new THREE.Fog(
      map.fogColor,
      map.fogNear * mult * weatherFogMult,
      map.fogFar * mult * weatherFogMult
    );
    if (this.hazeUniforms) {
      this.hazeUniforms.uFogColor.value.set(map.fogColor);
      this.hazeUniforms.uSunColor.value.set(map.sunColor);
      this.hazeUniforms.uDensity.value =
        weather === 'fog' ? 0.28 : weather === 'rain' ? 0.2 : weather === 'cloudy' ? 0.14 : 0.1;
    }
  }

  applyMapAtmosphere(map: MapConfig): void {
    this.currentMap = map;
    this.applyFogDistance(map);
    this.scene.background = new THREE.Color(map.skyBottomColor);

    this.sunLight.color.set(map.sunColor);
    this.sunLight.position.set(map.sunPosition.x, map.sunPosition.y, map.sunPosition.z);

    // Fit directional shadow frustum tightly to map arena bounds for crisp, non-clipped shadows
    const d = map.arenaHalfSize + 10;
    this.sunLight.shadow.camera.left = -d;
    this.sunLight.shadow.camera.right = d;
    this.sunLight.shadow.camera.top = d;
    this.sunLight.shadow.camera.bottom = -d;
    this.sunLight.shadow.camera.updateProjectionMatrix();

    this.hemiLight.color.set(map.skyTopColor);
    this.hemiLight.groundColor.set(map.groundColor);

    this.applyAdvanced(this.advanced);
    this.rebuildSkyDome(map);
  }

  ensureEnvironment(renderer: THREE.WebGLRenderer): void {
    if (!this.currentMap) return;
    const key = `${this.currentMap.id}:${this.advanced.reflections}`;
    if (this.envGeneratedFor === key) return;
    this.envGeneratedFor = key;

    if (this.advanced.reflections === 'off') {
      this.scene.environment = null;
      return;
    }

    const pmrem = new THREE.PMREMGenerator(renderer);
    const envScene = new THREE.Scene();
    envScene.background = new THREE.Color(this.currentMap.skyBottomColor);

    // Procedural HDRI dome + ground bounce + sun disc for realistic IBL reflections
    const skyDome = new THREE.Mesh(
      new THREE.SphereGeometry(20, 16, 12, 0, Math.PI * 2, 0, Math.PI * 0.52),
      new THREE.MeshBasicMaterial({ color: this.currentMap.skyTopColor, side: THREE.BackSide })
    );
    envScene.add(skyDome);

    const groundBounce = new THREE.Mesh(
      new THREE.SphereGeometry(20, 16, 8, 0, Math.PI * 2, Math.PI * 0.5, Math.PI * 0.5),
      new THREE.MeshBasicMaterial({ color: this.currentMap.groundColor, side: THREE.BackSide })
    );
    envScene.add(groundBounce);

    const sunPos = new THREE.Vector3(
      this.currentMap.sunPosition.x,
      this.currentMap.sunPosition.y,
      this.currentMap.sunPosition.z
    ).normalize().multiplyScalar(16);
    const sunDisc = new THREE.Mesh(
      new THREE.SphereGeometry(2.2, 12, 8),
      new THREE.MeshBasicMaterial({ color: this.currentMap.sunColor })
    );
    sunDisc.position.copy(sunPos);
    envScene.add(sunDisc);

    const envHemi = new THREE.HemisphereLight(
      this.currentMap.skyTopColor,
      this.currentMap.groundColor,
      1.4
    );
    envScene.add(envHemi);
    const envSun = new THREE.DirectionalLight(this.currentMap.sunColor, 2.4);
    envSun.position.copy(sunPos);
    envScene.add(envSun);

    const rt = pmrem.fromScene(envScene, 0.04);
    this.scene.environment?.dispose();
    this.scene.environment = rt.texture;
    skyDome.geometry.dispose();
    (skyDome.material as THREE.Material).dispose();
    groundBounce.geometry.dispose();
    (groundBounce.material as THREE.Material).dispose();
    sunDisc.geometry.dispose();
    (sunDisc.material as THREE.Material).dispose();
    pmrem.dispose();
  }

  update(dt: number): void {
    if (this.skyUniforms) {
      this.skyUniforms.uTime.value += dt;
    }
    if (this.hazeUniforms) {
      this.hazeUniforms.uTime.value += dt;
    }
  }

  private rebuildSkyDome(map: MapConfig): void {
    if (this.skyMesh) {
      this.scene.remove(this.skyMesh);
      this.skyMesh.geometry.dispose();
      (this.skyMesh.material as THREE.Material).dispose();
    }

    const sunDir = new THREE.Vector3(
      map.sunPosition.x,
      map.sunPosition.y,
      map.sunPosition.z
    ).normalize();
    const weather = this.resolveWeather(map);
    const cloudDensity =
      weather === 'rain' ? 0.92 : weather === 'cloudy' ? 0.78 : weather === 'fog' ? 0.65 : 0.35;

    const geo = new THREE.SphereGeometry(320, 28, 18);
    this.skyUniforms = {
      topColor: { value: new THREE.Color(map.skyTopColor) },
      bottomColor: { value: new THREE.Color(map.skyBottomColor) },
      sunDir: { value: sunDir },
      sunColor: { value: new THREE.Color(map.sunColor) },
      uTime: { value: 0 },
      cloudDensity: { value: cloudDensity }
    };

    const mat = new THREE.ShaderMaterial({
      side: THREE.BackSide,
      depthWrite: false,
      uniforms: this.skyUniforms,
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
        uniform vec3 sunDir;
        uniform vec3 sunColor;
        uniform float uTime;
        uniform float cloudDensity;
        varying vec3 vWorldPosition;

        float hash(vec2 p) {
          return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453123);
        }

        float noise(vec2 p) {
          vec2 i = floor(p);
          vec2 f = fract(p);
          vec2 u = f * f * (3.0 - 2.0 * f);
          return mix(
            mix(hash(i + vec2(0.0, 0.0)), hash(i + vec2(1.0, 0.0)), u.x),
            mix(hash(i + vec2(0.0, 1.0)), hash(i + vec2(1.0, 1.0)), u.x),
            u.y
          );
        }

        float fbm(vec2 p) {
          float v = 0.0;
          float a = 0.5;
          for (int i = 0; i < 4; i++) {
            v += a * noise(p);
            p *= 2.04;
            a *= 0.5;
          }
          return v;
        }

        void main() {
          vec3 dir = normalize(vWorldPosition);
          float h = clamp(dir.y, 0.0, 1.0);
          float grad = pow(h, 0.52);
          vec3 sky = mix(bottomColor, topColor, grad);

          // Sun disc & atmospheric Mie halo
          float sunDot = max(dot(dir, normalize(sunDir)), 0.0);
          float halo = pow(sunDot, 12.0) * 0.28 + pow(sunDot, 128.0) * 0.55;
          float disc = smoothstep(0.9985, 0.9994, sunDot) * 1.4;
          sky += sunColor * (halo + disc);

          // Procedural drifting clouds above horizon
          if (dir.y > 0.03) {
            vec2 uv = dir.xz / (dir.y + 0.18) * 1.15;
            uv += vec2(uTime * 0.008, uTime * 0.003);
            float c1 = fbm(uv);
            float c2 = fbm(uv * 2.1 - vec2(uTime * 0.004, 0.0));
            float cloud = smoothstep(1.0 - cloudDensity * 0.65, 0.88, c1 * 0.7 + c2 * 0.3);
            float horizonFade = smoothstep(0.03, 0.22, dir.y);
            vec3 cloudCol = mix(bottomColor * 1.06, vec3(0.98, 0.97, 0.95), 0.72) + sunColor * pow(sunDot, 6.0) * 0.18;
            sky = mix(sky, cloudCol, cloud * horizonFade * 0.68);
          }

          gl_FragColor = vec4(sky, 1.0);
        }
      `
    });

    this.skyMesh = new THREE.Mesh(geo, mat);
    this.scene.add(this.skyMesh);

    // Lightweight volumetric ground haze & sun-scatter layer (preserves close-range combat visibility)
    if (this.hazeMesh) {
      this.scene.remove(this.hazeMesh);
      this.hazeMesh.geometry.dispose();
      (this.hazeMesh.material as THREE.Material).dispose();
    }
    const hazeRadius = map.arenaHalfSize * 2.4;
    const hazeGeo = new THREE.PlaneGeometry(hazeRadius * 2, hazeRadius * 2);
    hazeGeo.rotateX(-Math.PI / 2);
    this.hazeUniforms = {
      uFogColor: { value: new THREE.Color(map.fogColor) },
      uSunColor: { value: new THREE.Color(map.sunColor) },
      uDensity: {
        value: weather === 'fog' ? 0.28 : weather === 'rain' ? 0.2 : weather === 'cloudy' ? 0.14 : 0.1
      },
      uTime: { value: 0 }
    };
    const hazeMat = new THREE.ShaderMaterial({
      transparent: true,
      depthWrite: false,
      side: THREE.DoubleSide,
      uniforms: this.hazeUniforms,
      vertexShader: `
        varying vec3 vWorld;
        void main() {
          vec4 wp = modelMatrix * vec4(position, 1.0);
          vWorld = wp.xyz;
          gl_Position = projectionMatrix * viewMatrix * wp;
        }
      `,
      fragmentShader: `
        uniform vec3 uFogColor;
        uniform vec3 uSunColor;
        uniform float uDensity;
        uniform float uTime;
        varying vec3 vWorld;
        void main() {
          float dist = length(vWorld.xz);
          float ring = smoothstep(14.0, 58.0, dist) * (1.0 - smoothstep(95.0, 140.0, dist));
          float drift = 0.82 + 0.18 * sin(vWorld.x * 0.06 + uTime * 0.25) * cos(vWorld.z * 0.06 - uTime * 0.18);
          vec3 col = mix(uFogColor, uSunColor, 0.18);
          gl_FragColor = vec4(col, ring * drift * uDensity);
        }
      `
    });
    this.hazeMesh = new THREE.Mesh(hazeGeo, hazeMat);
    this.hazeMesh.position.y = 2.2;
    this.scene.add(this.hazeMesh);
  }
}
