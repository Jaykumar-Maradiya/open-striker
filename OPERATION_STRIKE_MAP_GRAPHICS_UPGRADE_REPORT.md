# OPERATION STRIKE – COMPLETE MAP-BY-MAP PBR, LIGHTING, REFLECTIONS AND VISUAL EFFECTS UPGRADE REPORT

## 1. All Maps Discovered
1. **`military_base` — FOB Ironridge** (`arenaHalfSize: 48`, 96m × 96m playable arena, ground: `concrete`)
2. **`desert_battlefield` — Kharak Dunes** (`arenaHalfSize: 52`, 104m × 104m playable arena, ground: `sand`)
3. **`forest_outpost` — Pinecrest Outpost** (`arenaHalfSize: 50`, 100m × 100m playable arena, ground: `grass`)
4. **`urban_combat` — Sector 7 Downtown** (`arenaHalfSize: 46`, 92m × 92m playable arena, ground: `asphalt`)

---

## 2. Map-by-Map & Object-by-Object Audit

### A. `military_base` (FOB Ironridge)
| Object | Category | Previous Material / State | Upgrade Implemented |
|---|---|---|---|
| Ground + Horizon Skirt | Terrain & Ground | `MeshStandardMaterial` (Albedo, Normal, Roughness) | Added `aoMap` (`channel: 0`) for crevice/tile darkening |
| Convoy Asphalt Roads & Hangar Pads | Roads & Pathways | `MeshStandardMaterial` (Albedo, Normal, Roughness) | Added `aoMap` (`channel: 0`) + Hangar N `Reflector` polished floor (`256px`/`512px`) |
| `hq-w/e/roof`, `hangar-n*/s*`, `barracks-ne/sw`, `tower-nw/se` | Buildings & Architecture | `MeshStandardMaterial` (`concrete` / `metal`) | `aoMap` + `metalnessMap` on metal structures, enterable `barracks` interiors + ceiling lights |
| `cont-1..4` | Metal Objects | `MeshStandardMaterial` (`metal`, flat scalar metalness) | Added procedural `metalnessMap` + `aoMap` |
| `sb-1..4`, `crate-1..4` | Military Props | `MeshStandardMaterial` (`sandbag` / `crate`) | Added `aoMap` + `metalnessMap` on crate trim |
| Trees & Instanced Grass/Rocks | Vegetation & Rocks | Instanced PBR + wind shader | Preserved instancing + wind shader; added `aoMap` on bark/rock |

### B. `desert_battlefield` (Kharak Dunes)
| Object | Category | Previous Material / State | Upgrade Implemented |
|---|---|---|---|
| Sand Ground + Horizon Dunes | Terrain & Ground | `MeshStandardMaterial` (`sand`) | Added `aoMap` + wind-blown sand particles (`#ebd09c`) |
| `ruin-n/s/c`, `adobe-nw/se`, `adobe-ne/sw` | Buildings & Architecture | `MeshStandardMaterial` (`sandstone`) | Added `aoMap`, enterable `adobe-ne/sw` interiors + ceiling lights |
| `truck-1/2` | Vehicles | `MeshStandardMaterial` (`metal` + tire/glass props) | Added `metalnessMap` + `aoMap` |
| `dsb-1..4`, `dcrate-1/2`, `rock-1/2` | Props & Rocks | `MeshStandardMaterial` (`sandbag`, `crate`, `sandstone`) | Added `aoMap` + `metalnessMap` on crate hardware |

### C. `forest_outpost` (Pinecrest Outpost)
| Object | Category | Previous Material / State | Upgrade Implemented |
|---|---|---|---|
| Grass Ground + Horizon Hills | Terrain & Ground | `MeshStandardMaterial` (`grass`) | Added `aoMap` + drifting foliage/pollen particles (`#9cb874`) |
| Dirt Trails & Clearings | Roads & Pathways | `MeshStandardMaterial` (`dirt` / `gravel`) | Added `aoMap` |
| `cabin-c1/c2/roof`, `outpost-n/s`, `bunker-e/w` | Buildings & Architecture | `MeshStandardMaterial` (`wood` / `concrete`) | Added `aoMap`, enterable `bunker-e/w` interiors + ceiling lights |
| `log-1..4`, `fcrate-1/2`, `fsb-1/2` | Wood & Military Props | `MeshStandardMaterial` (`wood`, `crate`, `sandbag`) | Added `aoMap` + `metalnessMap` on crate hardware |
| Pine/Oak Trees & Bushes | Vegetation | Multi-canopy `InstancedMesh` + wind shader | Preserved instancing + wind shader + `aoMap` on trunks |

### D. `urban_combat` (Sector 7 Downtown)
| Object | Category | Previous Material / State | Upgrade Implemented |
|---|---|---|---|
| Asphalt Avenues, Crosswalks & Plaza | Roads & Pathways | `MeshStandardMaterial` (`asphalt`, `concrete`) | Added `aoMap` + central plaza rain-slick `Reflector` puddle (`(0, 0.025, 8)`) |
| `bldg-ne/sw`, `bldg-nw/se`, `plaza-c`, `bar-*` | Buildings & Concrete | `MeshStandardMaterial` (`concrete`) + windows | Added `aoMap`, enterable `bldg-nw/se` interiors + ceiling lights |
| `kiosk-1/2`, `bus-1/2`, `ucrate-1..4` | Metal & Vehicles | `MeshStandardMaterial` (`metal`, `crate`) | Added `metalnessMap` + `aoMap` |

---

## 3. Summary of the 7 Graphics Systems

| System | Previous State | New State | Status |
|---|---|---|---|
| **1. PBR Materials** | Albedo, Normal, Roughness maps in `ProceduralPBR.ts` | Added synchronized `aoMap` (`channel: 0`) on terrain/roads/buildings/props + `metalnessMap` on metal/crate surfaces | Implemented |
| **2. Soft Shadows** | `PCFSoftShadowMap` with fixed `d = 62` frustum and default radius | Added per-tier `shadow.radius` (`1.5`/`2.5`/`3.5`) and per-map frustum fitting (`arenaHalfSize + 10`) | Implemented |
| **3. HDRI Lighting** | `PMREMGenerator` with `HemisphereLight` + `DirectionalLight` only | Added sky-top dome, ground-bounce hemisphere, and sun-disc emissive sphere inside `PMREMGenerator` | Implemented |
| **4. Planar Reflections** | Not implemented (PMREM environment reflections only) | Selective `Reflector` on `urban_combat` plaza puddle and `military_base` Hangar N floor (`256px` low / `512px` high, off when `reflections: 'off'`) | Implemented |
| **5. Volumetric Fog** | Linear `THREE.Fog` only | Added `hazeMesh` volumetric ground haze & sun-scatter shader ring integrated with weather/fog density | Implemented |
| **6. Particle System** | Uniform `dustPoints` + optional rain lines | Map-tailored particle velocities/sizes/colors (desert wind-blown sand, forest falling leaves/pollen, urban ash, military dust) + weather rain | Implemented |
| **7. Color Grading** | `ACESFilmicToneMapping` + `UnrealBloomPass` + `OutputPass` | Added `ColorGradingShader` `ShaderPass` in `EffectComposer` with per-map contrast, saturation, and warmth presets | Implemented |

---

## 4. Files Modified
- [`client/src/maps/ProceduralPBR.ts`](file:///c:/open-striker/client/src/maps/ProceduralPBR.ts)
- [`client/src/maps/MapBuilder.ts`](file:///c:/open-striker/client/src/maps/MapBuilder.ts)
- [`client/src/core/SceneManager.ts`](file:///c:/open-striker/client/src/core/SceneManager.ts)
- [`client/src/core/RendererManager.ts`](file:///c:/open-striker/client/src/core/RendererManager.ts)
- [`client/src/core/Engine.ts`](file:///c:/open-striker/client/src/core/Engine.ts)

---

## 5. Verification & Build Results
- `npm run build:shared`: Passed (exit code 0)
- `npm run typecheck`: Passed across `shared`, `server`, and `client` (exit code 0)
- `npm test`: `17` total — `16` passed, `0` failed, `1` skipped (`POSTGRES INTEGRATION` skipped because `DATABASE_URL` is not configured)
- `npm run build`: `vite build` succeeded (`139 modules transformed`, exit code 0)

### Remaining / Unverified Notes
- Live browser visual inspection of the newly added planar `Reflector` puddles, volumetric ground haze, and `ColorGradingShader` pass across all 4 maps was not performed in a headless browser session in this step; all shaders, types, and bundles compiled cleanly via `tsc` and `vite build`.
