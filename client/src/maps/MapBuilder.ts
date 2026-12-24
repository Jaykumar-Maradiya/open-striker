import * as THREE from 'three';
import type { AdvancedGraphicsSettings, MapBoxMaterial, MapConfig } from '@operation-strike/shared';
import { GRAPHICS_PRESETS } from '@operation-strike/shared';

function createProceduralTexture(
  baseHex: string,
  detailHex: string,
  pattern: 'grid' | 'noise' | 'brick' | 'crate' | 'sandbag',
  resolution: number
): THREE.CanvasTexture {
  const size = resolution;
  const canvas = document.createElement('canvas');
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext('2d')!;

  ctx.fillStyle = baseHex;
  ctx.fillRect(0, 0, size, size);

  const scale = size / 256;

  if (pattern === 'noise' || pattern === 'grid') {
    const specks = Math.round(1400 * scale);
    for (let i = 0; i < specks; i++) {
      ctx.fillStyle = i % 2 === 0 ? detailHex : 'rgba(0,0,0,0.08)';
      ctx.globalAlpha = 0.16;
      const x = Math.random() * size;
      const y = Math.random() * size;
      ctx.fillRect(x, y, (3 + Math.random() * 6) * scale, (3 + Math.random() * 6) * scale);
    }
    ctx.globalAlpha = 1;
    if (pattern === 'grid') {
      ctx.strokeStyle = 'rgba(0,0,0,0.22)';
      ctx.lineWidth = Math.max(1, 2 * scale);
      const step = Math.max(16, Math.round(64 * scale));
      for (let p = 0; p <= size; p += step) {
        ctx.beginPath();
        ctx.moveTo(p, 0);
        ctx.lineTo(p, size);
        ctx.stroke();
        ctx.beginPath();
        ctx.moveTo(0, p);
        ctx.lineTo(size, p);
        ctx.stroke();
      }
    }
  } else if (pattern === 'brick') {
    ctx.strokeStyle = 'rgba(0,0,0,0.32)';
    ctx.lineWidth = Math.max(1, 2 * scale);
    const rowH = Math.max(8, Math.round(32 * scale));
    const brickW = Math.max(16, Math.round(64 * scale));
    for (let row = 0; row < size / rowH; row++) {
      const y = row * rowH;
      const offset = (row % 2) * (brickW / 2);
      for (let col = -1; col <= size / brickW + 1; col++) {
        ctx.fillStyle = (row + col) % 3 === 0 ? detailHex : baseHex;
        ctx.fillRect(col * brickW + offset, y, brickW, rowH);
        ctx.strokeRect(col * brickW + offset, y, brickW, rowH);
      }
    }
  } else if (pattern === 'crate') {
    const pad = Math.max(2, Math.round(8 * scale));
    ctx.strokeStyle = detailHex;
    ctx.lineWidth = Math.max(2, Math.round(10 * scale));
    ctx.strokeRect(pad, pad, size - pad * 2, size - pad * 2);
    ctx.beginPath();
    ctx.moveTo(pad + 2, pad + 2);
    ctx.lineTo(size - pad - 2, size - pad - 2);
    ctx.moveTo(size - pad - 2, pad + 2);
    ctx.lineTo(pad + 2, size - pad - 2);
    ctx.stroke();
  } else if (pattern === 'sandbag') {
    ctx.strokeStyle = 'rgba(0,0,0,0.35)';
    ctx.lineWidth = Math.max(1, 3 * scale);
    const stepY = Math.max(8, Math.round(32 * scale));
    const stepX = Math.max(16, Math.round(64 * scale));
    for (let y = 0; y < size; y += stepY) {
      const off = ((y / stepY) % 2) * (stepX / 2);
      for (let x = -stepX; x < size + stepX; x += stepX) {
        ctx.fillStyle = (x + y) % (stepX * 2) === 0 ? detailHex : baseHex;
        ctx.fillRect(x + off + 1, y + 1, stepX - 2, stepY - 2);
        ctx.strokeRect(x + off + 1, y + 1, stepX - 2, stepY - 2);
      }
    }
  }

  const tex = new THREE.CanvasTexture(canvas);
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.RepeatWrapping;
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

export class MapBuilder {
  private mapGroup = new THREE.Group();
  private materialCache = new Map<string, THREE.MeshStandardMaterial>();
  private scene: THREE.Scene;
  private lastMap: MapConfig | null = null;
  private advanced: AdvancedGraphicsSettings = { ...GRAPHICS_PRESETS.medium };
  private maxAnisotropy = 4;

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
        this.advanced.reflections !== adv.reflections);
    this.advanced = { ...adv };
    this.maxAnisotropy = maxAnisotropy;
    if (needsRebuild && this.lastMap) {
      this.clearMaterialCache();
      this.build(this.lastMap);
    }
  }

  private getTextureResolution(): number {
    if (this.advanced.textureQuality === 'low') return 64;
    if (this.advanced.textureQuality === 'medium') return 128;
    return 256;
  }

  build(map: MapConfig): void {
    this.lastMap = map;
    this.clear();

    const texRes = this.getTextureResolution();
    const shadowsEnabled = this.advanced.shadowQuality !== 'off';
    const aniso =
      this.advanced.textureQuality === 'high'
        ? Math.min(8, this.maxAnisotropy)
        : this.advanced.textureQuality === 'medium'
          ? Math.min(4, this.maxAnisotropy)
          : 1;

    // Ground
    const groundSize = map.arenaHalfSize * 2 + 24;
    const groundTex = createProceduralTexture(
      map.groundColor,
      map.groundMaterial === 'sand'
        ? '#cfb58a'
        : map.groundMaterial === 'grass'
          ? '#2f3d26'
          : '#42464a',
      map.groundMaterial === 'concrete' || map.groundMaterial === 'asphalt' ? 'grid' : 'noise',
      texRes
    );
    groundTex.repeat.set(map.arenaHalfSize / 3, map.arenaHalfSize / 3);
    groundTex.anisotropy = aniso;
    const groundMat = new THREE.MeshStandardMaterial({
      map: groundTex,
      roughness: this.advanced.reflections === 'high' ? 0.82 : 0.94,
      metalness: this.advanced.reflections === 'off' ? 0.0 : 0.06
    });
    const groundMesh = new THREE.Mesh(new THREE.PlaneGeometry(groundSize, groundSize), groundMat);
    groundMesh.rotation.x = -Math.PI / 2;
    groundMesh.receiveShadow = shadowsEnabled;
    this.mapGroup.add(groundMesh);

    // Map boxes (buildings, walls, bunkers, containers, crates, sandbags)
    for (const box of map.boxes) {
      const mat = this.getBoxMaterial(box.material, box.color, texRes, aniso);
      const mesh = new THREE.Mesh(new THREE.BoxGeometry(box.w, box.h, box.d), mat);
      mesh.position.set(box.x, box.y, box.z);
      mesh.castShadow = shadowsEnabled;
      mesh.receiveShadow = shadowsEnabled;
      mesh.frustumCulled = true;
      this.mapGroup.add(mesh);

      // Architectural roof trim on Medium/High
      if (
        this.advanced.vegetationDensity !== 'low' &&
        box.h >= 5 &&
        (box.material === 'concrete' || box.material === 'brick' || box.material === 'sandstone')
      ) {
        const trim = new THREE.Mesh(
          new THREE.BoxGeometry(box.w + 0.25, 0.35, box.d + 0.25),
          this.getBoxMaterial('metal', '#2d3135', texRes, aniso)
        );
        trim.position.set(box.x, box.y + box.h / 2 + 0.17, box.z);
        trim.castShadow = shadowsEnabled;
        this.mapGroup.add(trim);
      }
    }

    // Vegetation scaled by Vegetation Density (instanced-friendly low-poly segments)
    const densityRatio =
      this.advanced.vegetationDensity === 'low'
        ? 0.35
        : this.advanced.vegetationDensity === 'medium'
          ? 0.7
          : 1.0;
    const visibleTrees = map.trees.filter((_, idx) => {
      if (densityRatio >= 0.99) return true;
      return (idx % 10) / 10 < densityRatio;
    });

    if (visibleTrees.length > 0) {
      const segs = this.advanced.vegetationDensity === 'high' ? 8 : 5;
      const trunkGeo = new THREE.CylinderGeometry(0.28, 0.42, 4.2, segs);
      const cone1Geo = new THREE.ConeGeometry(2.1, 3.8, segs);
      const cone2Geo = new THREE.ConeGeometry(1.5, 3.0, segs);
      const trunkMat = new THREE.MeshStandardMaterial({ color: '#4a3828', roughness: 0.9 });
      const leavesMat = new THREE.MeshStandardMaterial({ color: '#2b4528', roughness: 0.85 });

      // InstancedMesh reduces draw calls from 3*N to 3 total draw calls!
      const trunkInst = new THREE.InstancedMesh(trunkGeo, trunkMat, visibleTrees.length);
      const cone1Inst = new THREE.InstancedMesh(cone1Geo, leavesMat, visibleTrees.length);
      const cone2Inst = new THREE.InstancedMesh(cone2Geo, leavesMat, visibleTrees.length);
      trunkInst.castShadow = shadowsEnabled;
      trunkInst.receiveShadow = shadowsEnabled;
      cone1Inst.castShadow = shadowsEnabled;
      cone2Inst.castShadow = shadowsEnabled && this.advanced.shadowQuality === 'high';

      const dummy = new THREE.Object3D();
      visibleTrees.forEach((tree, i) => {
        dummy.position.set(tree.x, 2.1 * tree.scale, tree.z);
        dummy.scale.setScalar(tree.scale);
        dummy.updateMatrix();
        trunkInst.setMatrixAt(i, dummy.matrix);

        dummy.position.set(tree.x, 4.6 * tree.scale, tree.z);
        dummy.updateMatrix();
        cone1Inst.setMatrixAt(i, dummy.matrix);

        dummy.position.set(tree.x, 6.5 * tree.scale, tree.z);
        dummy.updateMatrix();
        cone2Inst.setMatrixAt(i, dummy.matrix);
      });
      trunkInst.instanceMatrix.needsUpdate = true;
      cone1Inst.instanceMatrix.needsUpdate = true;
      cone2Inst.instanceMatrix.needsUpdate = true;

      this.mapGroup.add(trunkInst, cone1Inst, cone2Inst);
    }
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

    const reflBoost = this.advanced.reflections === 'high' ? 1 : this.advanced.reflections === 'low' ? 0.5 : 0;
    let mat: THREE.MeshStandardMaterial;
    if (type === 'concrete') {
      const tex = createProceduralTexture(customColor || '#757973', '#5c605b', 'grid', texRes);
      tex.repeat.set(2, 1);
      tex.anisotropy = aniso;
      mat = new THREE.MeshStandardMaterial({ map: tex, roughness: 0.88, metalness: 0.05 * reflBoost });
    } else if (type === 'sandstone') {
      const tex = createProceduralTexture(customColor || '#b89b72', '#9c805a', 'noise', texRes);
      tex.anisotropy = aniso;
      mat = new THREE.MeshStandardMaterial({ map: tex, roughness: 0.92, metalness: 0.02 * reflBoost });
    } else if (type === 'brick') {
      const tex = createProceduralTexture(customColor || '#734b3c', '#5e3c30', 'brick', texRes);
      tex.repeat.set(2, 2);
      tex.anisotropy = aniso;
      mat = new THREE.MeshStandardMaterial({ map: tex, roughness: 0.85, metalness: 0.05 * reflBoost });
    } else if (type === 'wood') {
      const tex = createProceduralTexture(customColor || '#694f38', '#4f3a27', 'noise', texRes);
      tex.anisotropy = aniso;
      mat = new THREE.MeshStandardMaterial({ map: tex, roughness: 0.86, metalness: 0.04 * reflBoost });
    } else if (type === 'crate') {
      const tex = createProceduralTexture(customColor || '#706346', '#4a412d', 'crate', texRes);
      tex.anisotropy = aniso;
      mat = new THREE.MeshStandardMaterial({ map: tex, roughness: 0.78, metalness: 0.12 * reflBoost });
    } else if (type === 'sandbag') {
      const tex = createProceduralTexture(customColor || '#9c8b68', '#827354', 'sandbag', texRes);
      tex.anisotropy = aniso;
      mat = new THREE.MeshStandardMaterial({ map: tex, roughness: 0.95, metalness: 0.0 });
    } else {
      const tex = createProceduralTexture(customColor || '#4b5459', '#384045', 'grid', texRes);
      tex.anisotropy = aniso;
      mat = new THREE.MeshStandardMaterial({
        map: tex,
        roughness: this.advanced.reflections === 'high' ? 0.36 : 0.55,
        metalness: 0.55 * Math.max(0.2, reflBoost)
      });
    }

    this.materialCache.set(key, mat);
    return mat;
  }

  private clearMaterialCache(): void {
    for (const mat of this.materialCache.values()) {
      mat.map?.dispose();
      mat.dispose();
    }
    this.materialCache.clear();
  }

  clear(): void {
    while (this.mapGroup.children.length > 0) {
      const child = this.mapGroup.children[0];
      this.mapGroup.remove(child);
      child.traverse((obj) => {
        if ((obj as THREE.Mesh).geometry) {
          (obj as THREE.Mesh).geometry.dispose();
        }
        const mat = (obj as THREE.Mesh).material;
        if (mat && !Array.from(this.materialCache.values()).includes(mat as THREE.MeshStandardMaterial)) {
          if (Array.isArray(mat)) {
            mat.forEach((m) => m.dispose());
          } else {
            mat.dispose();
          }
        }
      });
    }
  }
}
