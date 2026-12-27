import * as THREE from 'three';
import { Reflector } from 'three/examples/jsm/objects/Reflector.js';
import type { AdvancedGraphicsSettings, MapBoxDef, MapBoxMaterial, MapConfig } from '@operation-strike/shared';
import { GRAPHICS_PRESETS } from '@operation-strike/shared';
import {
  createDustSpriteTexture,
  createPbrTextureSet,
  type PbrSurfaceKind,
  type PbrTextureSet
} from './ProceduralPBR.js';

function seededRand(seed: number): () => number {
  let s = seed | 0 || 1;
  return () => {
    s = (s * 1664525 + 1013904223) | 0;
    return ((s >>> 0) % 100000) / 100000;
  };
}

function isInsideAnyBox(x: number, z: number, boxes: MapBoxDef[], pad = 1.2): boolean {
  for (const b of boxes) {
    if (
      Math.abs(x - b.x) < b.w / 2 + pad &&
      Math.abs(z - b.z) < b.d / 2 + pad
    ) {
      return true;
    }
  }
  return false;
}

export class MapBuilder {
  private mapGroup = new THREE.Group();
  private materialCache = new Map<string, THREE.MeshStandardMaterial>();
  private textureCache = new Map<string, PbrTextureSet>();
  private scene: THREE.Scene;
  private lastMap: MapConfig | null = null;
  private advanced: AdvancedGraphicsSettings = { ...GRAPHICS_PRESETS.medium };
  private maxAnisotropy = 4;

  // Environmental animation state
  private windTime = 0;
  private dustPoints: THREE.Points | null = null;
  private dustVelocities: Float32Array | null = null;
  private dustArenaHalf = 48;
  private rainLines: THREE.LineSegments | null = null;
  private reflectors: Reflector[] = [];
  private windShaders: Array<{ uniforms: { uWindTime: { value: number } } }> = [];

  constructor(scene: THREE.Scene) {
    this.scene = scene;
    this.scene.add(this.mapGroup);
  }

  setGraphicsOptions(adv: AdvancedGraphicsSettings, maxAnisotropy = 4): void {
    const needsRebuild =
      this.lastMap !== null &&
      (this.advanced.textureQuality !== adv.textureQuality ||
        this.advanced.vegetationDensity !== adv.vegetationDensity ||
        this.advanced.shadowQuality !== adv.shadowQuality ||
        this.advanced.reflections !== adv.reflections ||
        (this.advanced.weather || 'auto') !== (adv.weather || 'auto'));
    this.advanced = { ...adv };
    this.maxAnisotropy = maxAnisotropy;
    if (needsRebuild && this.lastMap) {
      this.clearMaterialCache();
      this.build(this.lastMap);
    }
  }

  private getTextureResolution(): number {
    if (this.advanced.textureQuality === 'low') return 128;
    if (this.advanced.textureQuality === 'medium') return 256;
    return 512;
  }

  private getAnisotropy(): number {
    if (this.advanced.textureQuality === 'high') return Math.min(8, this.maxAnisotropy);
    if (this.advanced.textureQuality === 'medium') return Math.min(4, this.maxAnisotropy);
    return 1;
  }

  private getPbrSet(
    kind: PbrSurfaceKind,
    hex: string,
    texRes: number,
    aniso: number,
    rx = 1,
    ry = 1
  ): PbrTextureSet {
    const key = `${kind}:${hex}:${texRes}:${rx}x${ry}`;
    const cached = this.textureCache.get(key);
    if (cached) return cached;
    const set = createPbrTextureSet(kind, hex, texRes, aniso, rx, ry);
    this.textureCache.set(key, set);
    return set;
  }

  private applyWindShader(mat: THREE.MeshStandardMaterial, swayAmp: number): void {
    const uniformRef = { uWindTime: { value: this.windTime } };
    this.windShaders.push({ uniforms: uniformRef });
    mat.onBeforeCompile = (shader) => {
      shader.uniforms.uWindTime = uniformRef.uWindTime;
      shader.vertexShader = `uniform float uWindTime;\n${shader.vertexShader}`;
      shader.vertexShader = shader.vertexShader.replace(
        '#include <begin_vertex>',
        `#include <begin_vertex>
        float wPhase = uWindTime * 2.1 + position.x * 0.7 + position.z * 0.5;
        #ifdef USE_INSTANCING
          vec4 instPos = instanceMatrix * vec4(0.0, 0.0, 0.0, 1.0);
          wPhase = uWindTime * 2.1 + instPos.x * 0.35 + instPos.z * 0.25;
        #endif
        float hFactor = clamp(position.y, 0.0, 3.0);
        transformed.x += sin(wPhase) * ${swayAmp.toFixed(4)} * hFactor;
        transformed.z += cos(wPhase * 0.85) * ${(swayAmp * 0.6).toFixed(4)} * hFactor;`
      );
    };
  }

  build(map: MapConfig): void {
    this.lastMap = map;
    this.clear();

    const texRes = this.getTextureResolution();
    const shadowsEnabled = this.advanced.shadowQuality !== 'off';
    const aniso = this.getAnisotropy();
    const rand = seededRand(map.id.split('').reduce((a, c) => a + c.charCodeAt(0) * 17, 13));

    // 1. Realistic PBR Ground + Distant Horizon Hills
    this.buildTerrainAndHorizon(map, texRes, aniso, shadowsEnabled);

    // 2. Realistic Roads, Pathways, Markings & Surface Patches
    this.buildRoadsAndPathways(map, texRes, aniso, shadowsEnabled);

    // 3. Upgraded Buildings, Containers, Vehicles, Rocks, Crates & Sandbags
    for (const box of map.boxes) {
      this.buildDetailedBox(box, texRes, aniso, shadowsEnabled);
    }

    // 4. Realistic Trees, Grass Clumps, Bushes & Scattered Rocks/Debris
    this.buildVegetationAndDebris(map, texRes, aniso, shadowsEnabled, rand);

    // 5. Atmospheric Floating Dust Particles, Weather Rain & Selective Planar Reflections
    this.buildDustParticles(map);
    this.buildWeatherEffects(map);
    this.buildPlanarReflections(map);
  }

  private buildPlanarReflections(map: MapConfig): void {
    if (this.advanced.reflections === 'off') return;
    const res = this.advanced.reflections === 'high' ? 512 : 256;

    if (map.id === 'urban_combat') {
      // Rain-slick asphalt puddle near central plaza intersection
      const puddle = new Reflector(new THREE.CircleGeometry(4.2, 24), {
        clipBias: 0.003,
        textureWidth: res,
        textureHeight: res,
        color: 0x4f5c66
      });
      puddle.rotation.x = -Math.PI / 2;
      puddle.position.set(0, 0.025, 8);
      this.mapGroup.add(puddle);
      this.reflectors.push(puddle);
    } else if (map.id === 'military_base') {
      // Polished epoxy concrete floor inside North Hangar
      const hangarFloor = new Reflector(new THREE.PlaneGeometry(11, 7), {
        clipBias: 0.003,
        textureWidth: res,
        textureHeight: res,
        color: 0x464d48
      });
      hangarFloor.rotation.x = -Math.PI / 2;
      hangarFloor.position.set(-20, 0.024, -15);
      this.mapGroup.add(hangarFloor);
      this.reflectors.push(hangarFloor);
    }
  }

  private buildWeatherEffects(map: MapConfig): void {
    const w = this.advanced.weather || 'auto';
    const resolved = w === 'auto' ? (map.id === 'urban_combat' ? 'cloudy' : map.id === 'forest_outpost' ? 'fog' : 'sunny') : w;
    if (resolved !== 'rain') return;

    const count = this.advanced.effectsQuality === 'low' ? 180 : this.advanced.effectsQuality === 'medium' ? 340 : 520;
    const half = map.arenaHalfSize;
    const positions = new Float32Array(count * 6);
    for (let i = 0; i < count; i++) {
      const rx = (Math.random() * 2 - 1) * half;
      const ry = Math.random() * 22;
      const rz = (Math.random() * 2 - 1) * half;
      const i6 = i * 6;
      positions[i6] = rx;
      positions[i6 + 1] = ry;
      positions[i6 + 2] = rz;
      positions[i6 + 3] = rx - 0.12;
      positions[i6 + 4] = ry - 0.95;
      positions[i6 + 5] = rz - 0.08;
    }
    const geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.BufferAttribute(positions, 3));
    const mat = new THREE.LineBasicMaterial({
      color: '#b8d0e0',
      transparent: true,
      opacity: 0.36
    });
    this.rainLines = new THREE.LineSegments(geo, mat);
    this.mapGroup.add(this.rainLines);
  }

  private buildTerrainAndHorizon(
    map: MapConfig,
    texRes: number,
    aniso: number,
    shadowsEnabled: boolean
  ): void {
    const groundSize = map.arenaHalfSize * 2 + 24;
    const groundKind: PbrSurfaceKind =
      map.groundMaterial === 'sand'
        ? 'sand'
        : map.groundMaterial === 'grass'
          ? 'grass'
          : map.groundMaterial === 'asphalt'
            ? 'asphalt'
            : 'concrete';

    const rep = Math.round(map.arenaHalfSize / 4);
    const pbr = this.getPbrSet(groundKind, map.groundColor, texRes, aniso, rep, rep);
    const groundMat = new THREE.MeshStandardMaterial({
      map: pbr.map,
      normalMap: pbr.normalMap,
      normalScale: new THREE.Vector2(0.85, 0.85),
      roughnessMap: pbr.roughnessMap,
      aoMap: pbr.aoMap,
      aoMapIntensity: this.advanced.ambientOcclusion === 'high' ? 0.75 : 0.45,
      roughness: this.advanced.reflections === 'high' ? 0.86 : 0.94,
      metalness: 0.03
    });

    const groundMesh = new THREE.Mesh(new THREE.PlaneGeometry(groundSize, groundSize), groundMat);
    groundMesh.rotation.x = -Math.PI / 2;
    groundMesh.receiveShadow = shadowsEnabled;
    this.mapGroup.add(groundMesh);

    // Distant horizon terrain skirt outside playable perimeter walls (purely visual)
    const outerSize = map.arenaHalfSize * 2 + 220;
    const outerGeo = new THREE.PlaneGeometry(outerSize, outerSize, 44, 44);
    outerGeo.rotateX(-Math.PI / 2);
    const pos = outerGeo.attributes.position;
    const innerEdge = map.arenaHalfSize + 6;
    for (let i = 0; i < pos.count; i++) {
      const vx = pos.getX(i);
      const vz = pos.getZ(i);
      const distEdge = Math.max(Math.abs(vx), Math.abs(vz)) - innerEdge;
      if (distEdge > 0) {
        const wave =
          Math.sin(vx * 0.045) * Math.cos(vz * 0.045) * 6.5 +
          Math.sin(vx * 0.11 + vz * 0.08) * 2.4;
        const t = Math.min(1, distEdge / 45);
        pos.setY(i, Math.max(-0.2, (wave + 5.2) * t - 0.15));
      } else {
        pos.setY(i, -0.18);
      }
    }
    outerGeo.computeVertexNormals();
    const outerMesh = new THREE.Mesh(outerGeo, groundMat);
    outerMesh.receiveShadow = false;
    this.mapGroup.add(outerMesh);
  }

  private buildRoadsAndPathways(
    map: MapConfig,
    texRes: number,
    aniso: number,
    shadowsEnabled: boolean
  ): void {
    const half = map.arenaHalfSize;
    const makeRoadMat = (kind: PbrSurfaceKind, hex: string, rx: number, ry: number) => {
      const pbr = this.getPbrSet(kind, hex, texRes, aniso, rx, ry);
      return new THREE.MeshStandardMaterial({
        map: pbr.map,
        normalMap: pbr.normalMap,
        normalScale: new THREE.Vector2(0.9, 0.9),
        roughnessMap: pbr.roughnessMap,
        aoMap: pbr.aoMap,
        aoMapIntensity: 0.65,
        roughness: 0.88,
        metalness: 0.04,
        polygonOffset: true,
        polygonOffsetFactor: -1,
        polygonOffsetUnits: -1
      });
    };

    const addDecalStrip = (
      x: number,
      z: number,
      w: number,
      d: number,
      mat: THREE.Material,
      y = 0.015
    ) => {
      const m = new THREE.Mesh(new THREE.PlaneGeometry(w, d), mat);
      m.rotation.x = -Math.PI / 2;
      m.position.set(x, y, z);
      m.receiveShadow = shadowsEnabled;
      this.mapGroup.add(m);
    };

    if (map.id === 'urban_combat') {
      // Main N-S and E-W asphalt avenues + road markings + sidewalks
      const asphaltMat = makeRoadMat('asphalt', '#2e3236', 4, 16);
      const asphaltHMat = makeRoadMat('asphalt', '#2e3236', 16, 4);
      addDecalStrip(0, 0, 12, half * 2, asphaltMat, 0.012);
      addDecalStrip(0, 0, half * 2, 12, asphaltHMat, 0.014);

      const stripeMat = new THREE.MeshStandardMaterial({
        color: '#d8b448',
        roughness: 0.78,
        polygonOffset: true,
        polygonOffsetFactor: -2
      });
      for (let p = -half + 4; p <= half - 4; p += 5) {
        if (Math.abs(p) < 8) continue;
        addDecalStrip(0, p, 0.22, 2.4, stripeMat, 0.022);
        addDecalStrip(p, 0, 2.4, 0.22, stripeMat, 0.022);
      }
      // Sidewalk aprons around corner buildings
      const walkMat = makeRoadMat('concrete', '#787b78', 4, 4);
      for (const [sx, sz] of [
        [-24, -24],
        [24, -24],
        [-24, 24],
        [24, 24]
      ]) {
        addDecalStrip(sx, sz, 20, 20, walkMat, 0.01);
      }
    } else if (map.id === 'military_base') {
      // Base asphalt/concrete convoy road & tactical pads
      const roadMat = makeRoadMat('asphalt', '#3b3f40', 3, 14);
      const roadHMat = makeRoadMat('asphalt', '#3b3f40', 14, 3);
      addDecalStrip(0, 0, 9, half * 1.9, roadMat, 0.012);
      addDecalStrip(0, -15, half * 1.85, 7, roadHMat, 0.014);
      addDecalStrip(0, 15, half * 1.85, 7, roadHMat, 0.014);

      // Gravel shoulders & concrete aprons under hangars
      const padMat = makeRoadMat('concrete', '#636860', 4, 4);
      addDecalStrip(-20, -15, 17, 14, padMat, 0.01);
      addDecalStrip(20, 15, 17, 14, padMat, 0.01);
    } else if (map.id === 'desert_battlefield') {
      // Worn dirt & gravel convoy tracks
      const dirtMat = makeRoadMat('dirt', '#9c8058', 3, 14);
      const dirtHMat = makeRoadMat('dirt', '#9c8058', 14, 3);
      addDecalStrip(0, 0, 8, half * 1.9, dirtMat, 0.012);
      addDecalStrip(0, 0, half * 1.9, 8, dirtHMat, 0.014);
    } else if (map.id === 'forest_outpost') {
      // Muddy dirt & gravel woodland supply trails
      const trailMat = makeRoadMat('dirt', '#594834', 3, 14);
      const trailHMat = makeRoadMat('dirt', '#594834', 14, 3);
      addDecalStrip(0, 0, 6.5, half * 1.9, trailMat, 0.012);
      addDecalStrip(0, 0, half * 1.9, 6.5, trailHMat, 0.014);
    }
  }

  private buildDetailedBox(
    box: MapBoxDef,
    texRes: number,
    aniso: number,
    shadowsEnabled: boolean
  ): void {
    const mat = this.getBoxMaterial(box.material, box.color, texRes, aniso);
    const mesh = new THREE.Mesh(new THREE.BoxGeometry(box.w, box.h, box.d), mat);
    mesh.position.set(box.x, box.y, box.z);
    mesh.castShadow = shadowsEnabled;
    mesh.receiveShadow = shadowsEnabled;
    mesh.frustumCulled = true;
    this.mapGroup.add(mesh);

    const isLow = this.advanced.vegetationDensity === 'low' && this.advanced.textureQuality === 'low';
    if (isLow) return;

    const id = box.id;
    const darkMetal = this.getBoxMaterial('metal', '#282c30', texRes, aniso);
    const trimConcrete = this.getBoxMaterial('concrete', '#494d48', texRes, aniso);

    // Perimeter walls: coping cap + weathered base plinth
    if (id.startsWith('wall-')) {
      const cap = new THREE.Mesh(
        new THREE.BoxGeometry(box.w + 0.18, 0.28, box.d + 0.18),
        trimConcrete
      );
      cap.position.set(box.x, box.y + box.h / 2 + 0.12, box.z);
      this.mapGroup.add(cap);
      return;
    }

    // Vehicles (trucks / buses): wheels, windshield, headlights
    if (id.startsWith('truck-') || id.startsWith('bus-')) {
      const tireMat = this.getBoxMaterial('asphalt', '#1b1d1f', texRes, aniso);
      const glassMat = this.getGlassMaterial();
      const wheelGeo = new THREE.CylinderGeometry(0.55, 0.55, 0.36, 12);
      wheelGeo.rotateZ(Math.PI / 2);

      const isLongZ = box.d > box.w;
      const offsets = isLongZ
        ? [
            [-box.w / 2 - 0.05, -box.d * 0.32],
            [box.w / 2 + 0.05, -box.d * 0.32],
            [-box.w / 2 - 0.05, box.d * 0.32],
            [box.w / 2 + 0.05, box.d * 0.32]
          ]
        : [
            [-box.w * 0.32, -box.d / 2 - 0.05],
            [-box.w * 0.32, box.d / 2 + 0.05],
            [box.w * 0.32, -box.d / 2 - 0.05],
            [box.w * 0.32, box.d / 2 + 0.05]
          ];
      for (const [ox, oz] of offsets) {
        const wMesh = new THREE.Mesh(wheelGeo, tireMat);
        if (!isLongZ) wMesh.rotation.y = Math.PI / 2;
        wMesh.position.set(box.x + ox, 0.55, box.z + oz);
        wMesh.castShadow = shadowsEnabled;
        this.mapGroup.add(wMesh);
      }

      // Windshield band
      const ws = new THREE.Mesh(
        new THREE.BoxGeometry(isLongZ ? box.w * 0.82 : 0.08, box.h * 0.34, isLongZ ? 0.08 : box.d * 0.82),
        glassMat
      );
      ws.position.set(
        box.x + (isLongZ ? 0 : box.w / 2 + 0.02),
        box.y + box.h * 0.16,
        box.z + (isLongZ ? box.d / 2 + 0.02 : 0)
      );
      this.mapGroup.add(ws);
      return;
    }

    // Sandstone rock formations: sculpted rock lobes around the collider
    if (id.startsWith('rock-')) {
      const rockMat = this.getBoxMaterial('sandstone', '#a68960', texRes, aniso);
      const lobeGeo = new THREE.DodecahedronGeometry(Math.min(box.w, box.d) * 0.44, 1);
      for (let i = 0; i < 3; i++) {
        const lobe = new THREE.Mesh(lobeGeo, rockMat);
        lobe.position.set(
          box.x + (i - 1) * (box.w * 0.22),
          box.y - box.h * 0.1 + (i % 2) * 0.4,
          box.z + (i === 1 ? 0.5 : -0.4)
        );
        lobe.scale.set(1.1, 0.85 + i * 0.12, 1.0);
        lobe.rotation.set(i * 0.5, i * 1.1, 0);
        lobe.castShadow = shadowsEnabled;
        lobe.receiveShadow = shadowsEnabled;
        this.mapGroup.add(lobe);
      }
      return;
    }

    // Sandbags: stacked rounded sandbag rows on top
    if (box.material === 'sandbag') {
      const bagGeo = new THREE.CapsuleGeometry(0.24, 0.58, 4, 8);
      bagGeo.rotateZ(Math.PI / 2);
      const isAlongX = box.w >= box.d;
      const span = isAlongX ? box.w : box.d;
      const count = Math.max(2, Math.floor(span / 0.95));
      for (let i = 0; i < count; i++) {
        const offset = -span / 2 + 0.5 + i * (span / count);
        const bag = new THREE.Mesh(bagGeo, mat);
        if (!isAlongX) bag.rotation.y = Math.PI / 2;
        bag.position.set(
          box.x + (isAlongX ? offset : 0),
          box.y + box.h / 2 + 0.08,
          box.z + (isAlongX ? 0 : offset)
        );
        bag.castShadow = shadowsEnabled;
        this.mapGroup.add(bag);
      }
      return;
    }

    // Crates: raised frame edges
    if (box.material === 'crate') {
      const rim = new THREE.Mesh(
        new THREE.BoxGeometry(box.w + 0.08, 0.16, box.d + 0.08),
        darkMetal
      );
      rim.position.set(box.x, box.y + box.h / 2 - 0.06, box.z);
      this.mapGroup.add(rim);
      return;
    }

    // Shipping containers: corner posts & roof ribs
    if (id.startsWith('cont-')) {
      for (const sx of [-1, 1]) {
        for (const sz of [-1, 1]) {
          const post = new THREE.Mesh(new THREE.BoxGeometry(0.18, box.h + 0.04, 0.18), darkMetal);
          post.position.set(
            box.x + sx * (box.w / 2 - 0.04),
            box.y,
            box.z + sz * (box.d / 2 - 0.04)
          );
          this.mapGroup.add(post);
        }
      }
      return;
    }

    // Enterable building interiors: warm ceiling light bar & interior floor pad under -roof slabs
    if (id.endsWith('-roof') && !id.startsWith('hangar-')) {
      const lightMat = new THREE.MeshStandardMaterial({
        color: '#ffe6b0',
        emissive: '#ffcf78',
        emissiveIntensity: 1.35,
        roughness: 0.3
      });
      const fixture = new THREE.Mesh(
        new THREE.BoxGeometry(Math.min(2.4, box.w * 0.35), 0.12, 0.32),
        lightMat
      );
      fixture.position.set(box.x, box.y - box.h / 2 - 0.06, box.z);
      this.mapGroup.add(fixture);

      const floorMat = this.getBoxMaterial('concrete', '#4c504b', texRes, aniso);
      const floorPad = new THREE.Mesh(
        new THREE.PlaneGeometry(Math.max(2, box.w - 1.2), Math.max(2, box.d - 1.2)),
        floorMat
      );
      floorPad.rotation.x = -Math.PI / 2;
      floorPad.position.set(box.x, 0.018, box.z);
      floorPad.receiveShadow = shadowsEnabled;
      this.mapGroup.add(floorPad);
    }

    // Buildings & Towers (barracks, bldg, adobe, outpost, bunker, tower, kiosk)
    if (box.h >= 3.0 && Math.min(box.w, box.d) >= 3.5) {
      // Base plinth
      const plinth = new THREE.Mesh(
        new THREE.BoxGeometry(box.w + 0.16, 0.42, box.d + 0.16),
        trimConcrete
      );
      plinth.position.set(box.x, 0.21, box.z);
      plinth.receiveShadow = shadowsEnabled;
      this.mapGroup.add(plinth);

      // Roof parapet trim
      const trim = new THREE.Mesh(
        new THREE.BoxGeometry(box.w + 0.26, 0.34, box.d + 0.26),
        darkMetal
      );
      trim.position.set(box.x, box.y + box.h / 2 + 0.15, box.z);
      trim.castShadow = shadowsEnabled;
      this.mapGroup.add(trim);

      // Rooftop HVAC / Antenna prop on large buildings
      if (box.w >= 8 || box.d >= 8) {
        const hvac = new THREE.Mesh(new THREE.BoxGeometry(1.8, 0.85, 1.4), darkMetal);
        hvac.position.set(box.x - box.w * 0.2, box.y + box.h / 2 + 0.65, box.z + box.d * 0.18);
        hvac.castShadow = shadowsEnabled;
        this.mapGroup.add(hvac);

        const mast = new THREE.Mesh(new THREE.CylinderGeometry(0.04, 0.06, 2.6, 6), darkMetal);
        mast.position.set(box.x + box.w * 0.28, box.y + box.h / 2 + 1.4, box.z - box.d * 0.25);
        this.mapGroup.add(mast);
      }

      // Framed reflective windows on multi-story / barracks walls
      if (box.h >= 4.5 && (box.material === 'concrete' || box.material === 'brick')) {
        const glassMat = this.getGlassMaterial();
        const floors = box.h >= 9 ? 2 : 1;
        for (let fl = 0; fl < floors; fl++) {
          const wy = fl === 0 ? 2.7 : 6.4;
          if (wy + 0.8 > box.h) continue;
          const colsX = Math.max(1, Math.floor(box.w / 4.8));
          for (let c = 0; c < colsX; c++) {
            const wx = box.x - box.w / 2 + (c + 0.5) * (box.w / colsX);
            for (const side of [-1, 1]) {
              const win = new THREE.Mesh(new THREE.BoxGeometry(1.6, 1.1, 0.08), glassMat);
              win.position.set(wx, wy, box.z + side * (box.d / 2 + 0.03));
              this.mapGroup.add(win);
            }
          }
          const colsZ = Math.max(1, Math.floor(box.d / 4.8));
          for (let c = 0; c < colsZ; c++) {
            const wz = box.z - box.d / 2 + (c + 0.5) * (box.d / colsZ);
            for (const side of [-1, 1]) {
              const win = new THREE.Mesh(new THREE.BoxGeometry(0.08, 1.1, 1.6), glassMat);
              win.position.set(box.x + side * (box.w / 2 + 0.03), wy, wz);
              this.mapGroup.add(win);
            }
          }
        }
      }
    }
  }

  private buildVegetationAndDebris(
    map: MapConfig,
    texRes: number,
    aniso: number,
    shadowsEnabled: boolean,
    rand: () => number
  ): void {
    const densityRatio =
      this.advanced.vegetationDensity === 'low'
        ? 0.4
        : this.advanced.vegetationDensity === 'medium'
          ? 0.75
          : 1.0;

    // 1. Realistic Multi-Canopy Trees (InstancedMesh)
    const visibleTrees = map.trees.filter((_, idx) => {
      if (densityRatio >= 0.99) return true;
      return (idx % 10) / 10 < densityRatio;
    });

    if (visibleTrees.length > 0) {
      const barkPbr = this.getPbrSet('bark', '#4f3a27', texRes, aniso, 1, 3);
      const leafPbr = this.getPbrSet(
        'foliage',
        map.id === 'desert_battlefield' ? '#56613b' : '#2d4a29',
        texRes,
        aniso,
        2,
        2
      );

      const trunkMat = new THREE.MeshStandardMaterial({
        map: barkPbr.map,
        normalMap: barkPbr.normalMap,
        roughnessMap: barkPbr.roughnessMap,
        roughness: 0.92
      });
      const leavesMat = new THREE.MeshStandardMaterial({
        map: leafPbr.map,
        normalMap: leafPbr.normalMap,
        roughnessMap: leafPbr.roughnessMap,
        roughness: 0.85
      });
      this.applyWindShader(leavesMat, 0.045);

      const segs = this.advanced.vegetationDensity === 'high' ? 8 : 6;
      const trunkGeo = new THREE.CylinderGeometry(0.24, 0.44, 4.2, segs);
      const canopyGeo = new THREE.IcosahedronGeometry(1.85, 1);

      const trunkInst = new THREE.InstancedMesh(trunkGeo, trunkMat, visibleTrees.length);
      const canopy1Inst = new THREE.InstancedMesh(canopyGeo, leavesMat, visibleTrees.length);
      const canopy2Inst = new THREE.InstancedMesh(canopyGeo, leavesMat, visibleTrees.length);
      const canopy3Inst = new THREE.InstancedMesh(canopyGeo, leavesMat, visibleTrees.length);

      trunkInst.castShadow = shadowsEnabled;
      trunkInst.receiveShadow = shadowsEnabled;
      canopy1Inst.castShadow = shadowsEnabled;
      canopy2Inst.castShadow = shadowsEnabled;
      canopy3Inst.castShadow = shadowsEnabled && this.advanced.shadowQuality === 'high';

      const dummy = new THREE.Object3D();
      const col = new THREE.Color();
      visibleTrees.forEach((tree, i) => {
        const rotY = rand() * Math.PI * 2;
        dummy.position.set(tree.x, 2.1 * tree.scale, tree.z);
        dummy.rotation.set(0, rotY, 0);
        dummy.scale.setScalar(tree.scale);
        dummy.updateMatrix();
        trunkInst.setMatrixAt(i, dummy.matrix);

        dummy.position.set(tree.x, 4.5 * tree.scale, tree.z);
        dummy.scale.set(1.15 * tree.scale, 0.85 * tree.scale, 1.15 * tree.scale);
        dummy.updateMatrix();
        canopy1Inst.setMatrixAt(i, dummy.matrix);

        dummy.position.set(
          tree.x + Math.cos(rotY) * 0.7 * tree.scale,
          5.3 * tree.scale,
          tree.z + Math.sin(rotY) * 0.7 * tree.scale
        );
        dummy.scale.set(0.82 * tree.scale, 0.72 * tree.scale, 0.82 * tree.scale);
        dummy.updateMatrix();
        canopy2Inst.setMatrixAt(i, dummy.matrix);

        dummy.position.set(
          tree.x - Math.cos(rotY) * 0.55 * tree.scale,
          6.0 * tree.scale,
          tree.z - Math.sin(rotY) * 0.55 * tree.scale
        );
        dummy.scale.set(0.68 * tree.scale, 0.65 * tree.scale, 0.68 * tree.scale);
        dummy.updateMatrix();
        canopy3Inst.setMatrixAt(i, dummy.matrix);

        col.setHSL(0.28 + (rand() - 0.5) * 0.04, 0.35, 0.32 + rand() * 0.1);
        canopy1Inst.setColorAt(i, col);
        canopy2Inst.setColorAt(i, col);
        canopy3Inst.setColorAt(i, col);
      });
      trunkInst.instanceMatrix.needsUpdate = true;
      canopy1Inst.instanceMatrix.needsUpdate = true;
      canopy2Inst.instanceMatrix.needsUpdate = true;
      canopy3Inst.instanceMatrix.needsUpdate = true;
      if (canopy1Inst.instanceColor) canopy1Inst.instanceColor.needsUpdate = true;
      if (canopy2Inst.instanceColor) canopy2Inst.instanceColor.needsUpdate = true;
      if (canopy3Inst.instanceColor) canopy3Inst.instanceColor.needsUpdate = true;

      this.mapGroup.add(trunkInst, canopy1Inst, canopy2Inst, canopy3Inst);
    }

    // 2. Instanced Grass Clumps & Bushes (placed naturally outside boxes & roads)
    const grassCountBase =
      map.id === 'forest_outpost'
        ? 360
        : map.id === 'military_base'
          ? 140
          : map.id === 'desert_battlefield'
            ? 85
            : 65;
    const grassCount = Math.round(grassCountBase * densityRatio);
    if (grassCount > 0) {
      const grassHex =
        map.id === 'desert_battlefield'
          ? '#877a48'
          : map.id === 'urban_combat'
            ? '#47573b'
            : '#3d5e31';
      const gMat = new THREE.MeshStandardMaterial({
        color: grassHex,
        roughness: 0.9,
        side: THREE.DoubleSide
      });
      this.applyWindShader(gMat, 0.085);

      const tuftGeo = new THREE.ConeGeometry(0.18, 0.52, 4);
      tuftGeo.translate(0, 0.24, 0);
      const grassInst = new THREE.InstancedMesh(tuftGeo, gMat, grassCount);
      grassInst.receiveShadow = shadowsEnabled;

      const dummy = new THREE.Object3D();
      const col = new THREE.Color();
      let placed = 0;
      let attempts = 0;
      const limit = map.arenaHalfSize - 2.5;
      while (placed < grassCount && attempts < grassCount * 6) {
        attempts++;
        const gx = (rand() * 2 - 1) * limit;
        const gz = (rand() * 2 - 1) * limit;
        // Skip center asphalt roads on urban/military
        if ((map.id === 'urban_combat' || map.id === 'military_base') && (Math.abs(gx) < 6.2 || Math.abs(gz) < 6.2)) {
          continue;
        }
        if (isInsideAnyBox(gx, gz, map.boxes, 1.0)) continue;

        dummy.position.set(gx, 0, gz);
        dummy.rotation.set((rand() - 0.5) * 0.2, rand() * Math.PI * 2, (rand() - 0.5) * 0.2);
        const sc = 0.75 + rand() * 0.9;
        dummy.scale.set(sc * 1.2, sc, sc * 1.2);
        dummy.updateMatrix();
        grassInst.setMatrixAt(placed, dummy.matrix);
        col.set(grassHex).offsetHSL((rand() - 0.5) * 0.04, 0, (rand() - 0.5) * 0.08);
        grassInst.setColorAt(placed, col);
        placed++;
      }
      grassInst.count = placed;
      grassInst.instanceMatrix.needsUpdate = true;
      if (grassInst.instanceColor) grassInst.instanceColor.needsUpdate = true;
      this.mapGroup.add(grassInst);
    }

    // 3. Instanced Scattered Rocks & Concrete Debris (decorative, non-blocking)
    const rockCount = Math.round(70 * densityRatio);
    if (rockCount > 0) {
      const rPbr = this.getPbrSet(
        'rock',
        map.id === 'desert_battlefield' ? '#9e835d' : '#636661',
        texRes,
        aniso
      );
      const rockMat = new THREE.MeshStandardMaterial({
        map: rPbr.map,
        normalMap: rPbr.normalMap,
        roughnessMap: rPbr.roughnessMap,
        roughness: 0.92
      });
      const rockGeo = new THREE.DodecahedronGeometry(0.32, 0);
      const rockInst = new THREE.InstancedMesh(rockGeo, rockMat, rockCount);
      rockInst.castShadow = shadowsEnabled;
      rockInst.receiveShadow = shadowsEnabled;

      const dummy = new THREE.Object3D();
      let placed = 0;
      let attempts = 0;
      const limit = map.arenaHalfSize - 2.0;
      while (placed < rockCount && attempts < rockCount * 6) {
        attempts++;
        const rx = (rand() * 2 - 1) * limit;
        const rz = (rand() * 2 - 1) * limit;
        if (isInsideAnyBox(rx, rz, map.boxes, 0.9)) continue;
        const sx = 0.5 + rand() * 1.1;
        const sy = 0.3 + rand() * 0.55;
        const sz = 0.5 + rand() * 1.1;
        dummy.position.set(rx, sy * 0.14, rz);
        dummy.rotation.set(rand() * 2, rand() * 6, rand() * 2);
        dummy.scale.set(sx, sy, sz);
        dummy.updateMatrix();
        rockInst.setMatrixAt(placed, dummy.matrix);
        placed++;
      }
      rockInst.count = placed;
      rockInst.instanceMatrix.needsUpdate = true;
      this.mapGroup.add(rockInst);
    }
  }

  private buildDustParticles(map: MapConfig): void {
    const count =
      this.advanced.effectsQuality === 'low'
        ? 45
        : this.advanced.effectsQuality === 'medium'
          ? 90
          : 150;
    this.dustArenaHalf = map.arenaHalfSize;
    const positions = new Float32Array(count * 3);
    const velocities = new Float32Array(count * 3);
    const half = map.arenaHalfSize;

    for (let i = 0; i < count; i++) {
      positions[i * 3] = (Math.random() * 2 - 1) * half;
      positions[i * 3 + 1] = 0.6 + Math.random() * 9.5;
      positions[i * 3 + 2] = (Math.random() * 2 - 1) * half;
      if (map.id === 'desert_battlefield') {
        velocities[i * 3] = 1.25 + Math.random() * 1.1;
        velocities[i * 3 + 1] = (Math.random() - 0.5) * 0.16;
        velocities[i * 3 + 2] = 0.35 + Math.random() * 0.45;
      } else if (map.id === 'forest_outpost') {
        velocities[i * 3] = 0.22 + Math.random() * 0.35;
        velocities[i * 3 + 1] = -0.22 - Math.random() * 0.25;
        velocities[i * 3 + 2] = (Math.random() - 0.4) * 0.28;
      } else {
        velocities[i * 3] = 0.35 + Math.random() * 0.55;
        velocities[i * 3 + 1] = (Math.random() - 0.5) * 0.12;
        velocities[i * 3 + 2] = (Math.random() - 0.3) * 0.35;
      }
    }

    const geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.BufferAttribute(positions, 3));
    const pColor =
      map.id === 'desert_battlefield'
        ? '#ebd09c'
        : map.id === 'forest_outpost'
          ? '#9cb874'
          : map.id === 'urban_combat'
            ? '#c2c8cf'
            : '#dce6e0';
    const mat = new THREE.PointsMaterial({
      size: map.id === 'desert_battlefield' ? 0.25 : map.id === 'forest_outpost' ? 0.2 : 0.16,
      map: createDustSpriteTexture(),
      transparent: true,
      opacity: map.id === 'desert_battlefield' ? 0.45 : map.id === 'forest_outpost' ? 0.34 : 0.26,
      depthWrite: false,
      color: pColor
    });

    this.dustPoints = new THREE.Points(geo, mat);
    this.dustVelocities = velocities;
    this.mapGroup.add(this.dustPoints);
  }

  update(dt: number): void {
    const safeDt = Math.min(0.05, Math.max(0, dt));
    this.windTime += safeDt;
    for (const s of this.windShaders) {
      s.uniforms.uWindTime.value = this.windTime;
    }

    if (this.dustPoints && this.dustVelocities) {
      const posAttr = this.dustPoints.geometry.getAttribute('position') as THREE.BufferAttribute;
      const arr = posAttr.array as Float32Array;
      const vel = this.dustVelocities;
      const half = this.dustArenaHalf;
      for (let i = 0; i < vel.length / 3; i++) {
        const i3 = i * 3;
        arr[i3] += vel[i3] * safeDt;
        arr[i3 + 1] += vel[i3 + 1] * safeDt;
        arr[i3 + 2] += vel[i3 + 2] * safeDt;
        if (arr[i3] > half) arr[i3] = -half;
        if (arr[i3] < -half) arr[i3] = half;
        if (arr[i3 + 2] > half) arr[i3 + 2] = -half;
        if (arr[i3 + 2] < -half) arr[i3 + 2] = half;
        if (arr[i3 + 1] > 10.5) arr[i3 + 1] = 0.6;
        if (arr[i3 + 1] < 0.5) arr[i3 + 1] = 10.0;
      }
      posAttr.needsUpdate = true;
    }

    if (this.rainLines) {
      const posAttr = this.rainLines.geometry.getAttribute('position') as THREE.BufferAttribute;
      const arr = posAttr.array as Float32Array;
      const fallY = 26 * safeDt;
      const windX = -3.2 * safeDt;
      const half = this.dustArenaHalf;
      for (let i = 0; i < arr.length; i += 6) {
        arr[i] += windX;
        arr[i + 1] -= fallY;
        arr[i + 3] += windX;
        arr[i + 4] -= fallY;
        if (arr[i + 1] < 0) {
          const rx = (Math.random() * 2 - 1) * half;
          const rz = (Math.random() * 2 - 1) * half;
          const ry = 18 + Math.random() * 6;
          arr[i] = rx;
          arr[i + 1] = ry;
          arr[i + 2] = rz;
          arr[i + 3] = rx - 0.12;
          arr[i + 4] = ry - 0.95;
          arr[i + 5] = rz - 0.08;
        }
      }
      posAttr.needsUpdate = true;
    }
  }

  private getGlassMaterial(): THREE.MeshStandardMaterial {
    const key = `glass:${this.advanced.reflections}`;
    const cached = this.materialCache.get(key);
    if (cached) return cached;
    const mat = new THREE.MeshStandardMaterial({
      color: '#2c4252',
      roughness: 0.14,
      metalness: this.advanced.reflections === 'off' ? 0.2 : 0.86
    });
    this.materialCache.set(key, mat);
    return mat;
  }

  private getBoxMaterial(
    type: MapBoxMaterial,
    customColor: string | undefined,
    texRes: number,
    aniso: number
  ): THREE.MeshStandardMaterial {
    const key = `${type}:${customColor || ''}:${texRes}:${this.advanced.reflections}`;
    const cached = this.materialCache.get(key);
    if (cached) return cached;

    const reflBoost =
      this.advanced.reflections === 'high' ? 1 : this.advanced.reflections === 'low' ? 0.5 : 0;

    const kindMap: Record<MapBoxMaterial, { kind: PbrSurfaceKind; defHex: string; rough: number; metal: number; rx: number; ry: number }> = {
      concrete: { kind: 'concrete', defHex: '#757973', rough: 0.88, metal: 0.04 * reflBoost, rx: 2, ry: 1 },
      sandstone: { kind: 'sandstone', defHex: '#b89b72', rough: 0.92, metal: 0.02 * reflBoost, rx: 2, ry: 1 },
      brick: { kind: 'brick', defHex: '#734b3c', rough: 0.86, metal: 0.04 * reflBoost, rx: 2, ry: 2 },
      wood: { kind: 'wood', defHex: '#694f38', rough: 0.86, metal: 0.03 * reflBoost, rx: 2, ry: 1 },
      crate: { kind: 'crate', defHex: '#706346', rough: 0.78, metal: 0.1 * reflBoost, rx: 1, ry: 1 },
      sandbag: { kind: 'sandbag', defHex: '#9c8b68', rough: 0.95, metal: 0.0, rx: 2, ry: 1 },
      metal: { kind: 'metal', defHex: '#4b5459', rough: this.advanced.reflections === 'high' ? 0.38 : 0.54, metal: 0.58 * Math.max(0.25, reflBoost), rx: 2, ry: 1 },
      asphalt: { kind: 'asphalt', defHex: '#383c40', rough: 0.88, metal: 0.03 * reflBoost, rx: 2, ry: 2 },
      foliage: { kind: 'foliage', defHex: '#2f4b2b', rough: 0.88, metal: 0.0, rx: 2, ry: 2 }
    };

    const cfg = kindMap[type] ?? kindMap.metal;
    const pbr = this.getPbrSet(cfg.kind, customColor || cfg.defHex, texRes, aniso, cfg.rx, cfg.ry);
    const mat = new THREE.MeshStandardMaterial({
      map: pbr.map,
      normalMap: pbr.normalMap,
      normalScale: new THREE.Vector2(0.95, 0.95),
      roughnessMap: pbr.roughnessMap,
      aoMap: pbr.aoMap,
      aoMapIntensity: this.advanced.ambientOcclusion === 'high' ? 0.8 : 0.5,
      metalnessMap: type === 'metal' || type === 'crate' ? pbr.metalnessMap : null,
      roughness: cfg.rough,
      metalness: cfg.metal
    });

    this.materialCache.set(key, mat);
    return mat;
  }

  private clearMaterialCache(): void {
    for (const mat of this.materialCache.values()) {
      mat.dispose();
    }
    this.materialCache.clear();
    for (const t of this.textureCache.values()) {
      t.map.dispose();
      t.normalMap.dispose();
      t.roughnessMap.dispose();
      t.aoMap.dispose();
      t.metalnessMap.dispose();
    }
    this.textureCache.clear();
  }

  clear(): void {
    this.windShaders = [];
    this.dustPoints = null;
    this.dustVelocities = null;
    this.rainLines = null;
    for (const r of this.reflectors) {
      r.dispose();
    }
    this.reflectors = [];
    const cachedMats = new Set<THREE.Material>(this.materialCache.values());
    while (this.mapGroup.children.length > 0) {
      const child = this.mapGroup.children[0];
      this.mapGroup.remove(child);
      child.traverse((obj) => {
        if ((obj as THREE.Mesh).geometry) {
          (obj as THREE.Mesh).geometry.dispose();
        }
        const mat = (obj as THREE.Mesh).material;
        if (mat) {
          if (Array.isArray(mat)) {
            mat.forEach((m) => {
              if (!cachedMats.has(m)) m.dispose();
            });
          } else if (!cachedMats.has(mat)) {
            mat.dispose();
          }
        }
      });
    }
  }
}
