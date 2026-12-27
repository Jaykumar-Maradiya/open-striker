import type { MapId, Vec3 } from '../types/game.js';

export type MapBoxMaterial =
  | 'concrete'
  | 'sandstone'
  | 'wood'
  | 'metal'
  | 'brick'
  | 'sandbag'
  | 'foliage'
  | 'asphalt'
  | 'crate';

export interface MapBoxDef {
  id: string;
  x: number;
  y: number;
  z: number;
  w: number;
  h: number;
  d: number;
  material: MapBoxMaterial;
  color?: string;
}

export interface MapTreeDef {
  x: number;
  z: number;
  scale: number;
}

export interface MapConfig {
  id: MapId;
  name: string;
  subtitle: string;
  description: string;
  arenaHalfSize: number;
  groundColor: string;
  groundMaterial: 'concrete' | 'sand' | 'grass' | 'asphalt';
  skyTopColor: string;
  skyBottomColor: string;
  fogColor: string;
  fogNear: number;
  fogFar: number;
  sunColor: string;
  sunIntensity: number;
  sunPosition: Vec3;
  ambientColor: string;
  ambientIntensity: number;
  boxes: MapBoxDef[];
  trees: MapTreeDef[];
  spawns: {
    alpha: Vec3[];
    bravo: Vec3[];
    ffa: Vec3[];
  };
  waypoints: Vec3[];
}

function makePerimeterWalls(half: number, h: number, material: MapBoxMaterial): MapBoxDef[] {
  const t = 2;
  const span = half * 2 + t * 2;
  return [
    { id: 'wall-n', x: 0, y: h / 2, z: -half - t / 2, w: span, h, d: t, material },
    { id: 'wall-s', x: 0, y: h / 2, z: half + t / 2, w: span, h, d: t, material },
    { id: 'wall-w', x: -half - t / 2, y: h / 2, z: 0, w: t, h, d: span, material },
    { id: 'wall-e', x: half + t / 2, y: h / 2, z: 0, w: t, h, d: span, material }
  ];
}

/**
 * Creates a hollow, enterable 4-wall building with two opposite 3.2m doorways and a roof slab.
 */
function makeEnterableBuilding(
  prefix: string,
  x: number,
  z: number,
  w: number,
  h: number,
  d: number,
  wallMat: MapBoxMaterial,
  roofMat: MapBoxMaterial = wallMat
): MapBoxDef[] {
  const t = 0.85;
  const doorW = Math.min(3.2, w * 0.42);
  const segW = Math.max(1.0, (w - doorW) / 2);
  const offsetX = doorW / 2 + segW / 2;
  return [
    // North & South walls with center doorways
    { id: `${prefix}-nw`, x: x - offsetX, y: h / 2, z: z - d / 2 + t / 2, w: segW, h, d: t, material: wallMat },
    { id: `${prefix}-ne`, x: x + offsetX, y: h / 2, z: z - d / 2 + t / 2, w: segW, h, d: t, material: wallMat },
    { id: `${prefix}-sw`, x: x - offsetX, y: h / 2, z: z + d / 2 - t / 2, w: segW, h, d: t, material: wallMat },
    { id: `${prefix}-se`, x: x + offsetX, y: h / 2, z: z + d / 2 - t / 2, w: segW, h, d: t, material: wallMat },
    // Solid West & East side walls
    { id: `${prefix}-w`, x: x - w / 2 + t / 2, y: h / 2, z, w: t, h, d: d - t * 2, material: wallMat },
    { id: `${prefix}-e`, x: x + w / 2 - t / 2, y: h / 2, z, w: t, h, d: d - t * 2, material: wallMat },
    // Roof slab
    { id: `${prefix}-roof`, x, y: h + 0.35, z, w: w + 0.4, h: 0.7, d: d + 0.4, material: roofMat }
  ];
}

export const MAPS: Record<MapId, MapConfig> = {
  military_base: {
    id: 'military_base',
    name: 'FOB Ironridge',
    subtitle: 'Military Base',
    description: 'Fortified forward operating base with hangars, concrete bunkers, watchtowers, and supply crates.',
    arenaHalfSize: 48,
    groundColor: '#565a52',
    groundMaterial: 'concrete',
    skyTopColor: '#4e6c88',
    skyBottomColor: '#b7c4cc',
    fogColor: '#98a6ad',
    fogNear: 45,
    fogFar: 145,
    sunColor: '#fff2d8',
    sunIntensity: 1.9,
    sunPosition: { x: 45, y: 65, z: 30 },
    ambientColor: '#7c8b96',
    ambientIntensity: 0.75,
    boxes: [
      ...makePerimeterWalls(48, 5, 'concrete'),
      // Central Command Bunker
      { id: 'hq-w', x: -6, y: 2.5, z: 0, w: 1.5, h: 5, d: 10, material: 'concrete' },
      { id: 'hq-e', x: 6, y: 2.5, z: 0, w: 1.5, h: 5, d: 10, material: 'concrete' },
      { id: 'hq-roof', x: 0, y: 5.2, z: 0, w: 14, h: 0.8, d: 11, material: 'metal' },
      // North & South Hangar Walls
      { id: 'hangar-n1', x: -20, y: 3.5, z: -20, w: 14, h: 7, d: 1.4, material: 'metal' },
      { id: 'hangar-n2', x: -20, y: 3.5, z: -10, w: 14, h: 7, d: 1.4, material: 'metal' },
      { id: 'hangar-n-roof', x: -20, y: 7.2, z: -15, w: 15, h: 0.7, d: 12, material: 'metal' },
      { id: 'hangar-s1', x: 20, y: 3.5, z: 20, w: 14, h: 7, d: 1.4, material: 'metal' },
      { id: 'hangar-s2', x: 20, y: 3.5, z: 10, w: 14, h: 7, d: 1.4, material: 'metal' },
      { id: 'hangar-s-roof', x: 20, y: 7.2, z: 15, w: 15, h: 0.7, d: 12, material: 'metal' },
      // Enterable Barracks Compounds
      ...makeEnterableBuilding('barracks-ne', 24, -22, 12, 5, 8, 'concrete', 'metal'),
      ...makeEnterableBuilding('barracks-sw', -24, 22, 12, 5, 8, 'concrete', 'metal'),
      // Tactical Shipping Containers
      { id: 'cont-1', x: -16, y: 1.6, z: 4, w: 3, h: 3.2, d: 8, material: 'metal', color: '#455947' },
      { id: 'cont-2', x: 16, y: 1.6, z: -4, w: 3, h: 3.2, d: 8, material: 'metal', color: '#7a4b38' },
      { id: 'cont-3', x: 0, y: 1.6, z: -24, w: 8, h: 3.2, d: 3, material: 'metal', color: '#475566' },
      { id: 'cont-4', x: 0, y: 1.6, z: 24, w: 8, h: 3.2, d: 3, material: 'metal', color: '#5c5540' },
      // Sandbag bunkers & low cover
      { id: 'sb-1', x: -10, y: 0.75, z: -12, w: 5, h: 1.5, d: 1.2, material: 'sandbag' },
      { id: 'sb-2', x: 10, y: 0.75, z: 12, w: 5, h: 1.5, d: 1.2, material: 'sandbag' },
      { id: 'sb-3', x: -28, y: 0.75, z: -2, w: 1.4, h: 1.5, d: 6, material: 'sandbag' },
      { id: 'sb-4', x: 28, y: 0.75, z: 2, w: 1.4, h: 1.5, d: 6, material: 'sandbag' },
      // Supply Crates
      { id: 'crate-1', x: -6, y: 1, z: 14, w: 2.2, h: 2, d: 2.2, material: 'crate' },
      { id: 'crate-2', x: 6, y: 1, z: -14, w: 2.2, h: 2, d: 2.2, material: 'crate' },
      { id: 'crate-3', x: -34, y: 1.2, z: -26, w: 3, h: 2.4, d: 3, material: 'crate' },
      { id: 'crate-4', x: 34, y: 1.2, z: 26, w: 3, h: 2.4, d: 3, material: 'crate' },
      // Watchtower pillars
      { id: 'tower-nw', x: -36, y: 4, z: -36, w: 4, h: 8, d: 4, material: 'concrete' },
      { id: 'tower-se', x: 36, y: 4, z: 36, w: 4, h: 8, d: 4, material: 'concrete' }
    ],
    trees: [
      { x: -42, z: -8, scale: 1.1 },
      { x: 42, z: 8, scale: 1.1 },
      { x: -40, z: 36, scale: 1.2 },
      { x: 40, z: -36, scale: 1.0 }
    ],
    spawns: {
      alpha: [
        { x: -38, y: 1, z: -18 },
        { x: -38, y: 1, z: 0 },
        { x: -38, y: 1, z: 18 },
        { x: -24, y: 1, z: -36 },
        { x: -12, y: 1, z: -38 }
      ],
      bravo: [
        { x: 38, y: 1, z: 18 },
        { x: 38, y: 1, z: 0 },
        { x: 38, y: 1, z: -18 },
        { x: 24, y: 1, z: 36 },
        { x: 12, y: 1, z: 38 }
      ],
      ffa: [
        { x: -38, y: 1, z: -18 },
        { x: 38, y: 1, z: 18 },
        { x: -36, y: 1, z: 28 },
        { x: 36, y: 1, z: -28 },
        { x: 0, y: 1, z: -36 },
        { x: 0, y: 1, z: 36 },
        { x: -24, y: 1, z: -4 },
        { x: 24, y: 1, z: 4 }
      ]
    },
    waypoints: [
      { x: 0, y: 1, z: 0 },
      { x: -14, y: 1, z: -15 },
      { x: 14, y: 1, z: 15 },
      { x: -14, y: 1, z: 15 },
      { x: 14, y: 1, z: -15 },
      { x: 0, y: 1, z: -18 },
      { x: 0, y: 1, z: 18 },
      { x: -28, y: 1, z: 8 },
      { x: 28, y: 1, z: -8 },
      { x: -32, y: 1, z: -18 },
      { x: 32, y: 1, z: 18 }
    ]
  },

  desert_battlefield: {
    id: 'desert_battlefield',
    name: 'Kharak Dunes',
    subtitle: 'Desert Battlefield',
    description: 'Sun-scorched sandstone compound with open sniper lanes, ruined walls, and armored convoys.',
    arenaHalfSize: 52,
    groundColor: '#bfa47a',
    groundMaterial: 'sand',
    skyTopColor: '#5680a6',
    skyBottomColor: '#e6cfa8',
    fogColor: '#d9c29c',
    fogNear: 50,
    fogFar: 165,
    sunColor: '#ffe9b8',
    sunIntensity: 2.3,
    sunPosition: { x: 60, y: 70, z: -25 },
    ambientColor: '#bfa884',
    ambientIntensity: 0.85,
    boxes: [
      ...makePerimeterWalls(52, 4.5, 'sandstone'),
      // Central Courtyard Ruins
      { id: 'ruin-n', x: 0, y: 2.2, z: -9, w: 12, h: 4.4, d: 1.6, material: 'sandstone' },
      { id: 'ruin-s', x: 0, y: 2.2, z: 9, w: 12, h: 4.4, d: 1.6, material: 'sandstone' },
      { id: 'ruin-c', x: 0, y: 1.2, z: 0, w: 4, h: 2.4, d: 4, material: 'sandstone' },
      // Adobe Compounds (NE & SW enterable with doorways)
      { id: 'adobe-nw', x: -24, y: 3, z: -24, w: 14, h: 6, d: 10, material: 'sandstone' },
      { id: 'adobe-se', x: 24, y: 3, z: 24, w: 14, h: 6, d: 10, material: 'sandstone' },
      ...makeEnterableBuilding('adobe-ne', 26, -20, 10, 5, 12, 'sandstone'),
      ...makeEnterableBuilding('adobe-sw', -26, 20, 10, 5, 12, 'sandstone'),
      // Sandbag defensive lines
      { id: 'dsb-1', x: -14, y: 0.8, z: 0, w: 1.5, h: 1.6, d: 9, material: 'sandbag' },
      { id: 'dsb-2', x: 14, y: 0.8, z: 0, w: 1.5, h: 1.6, d: 9, material: 'sandbag' },
      { id: 'dsb-3', x: 0, y: 0.8, z: -26, w: 9, h: 1.6, d: 1.5, material: 'sandbag' },
      { id: 'dsb-4', x: 0, y: 0.8, z: 26, w: 9, h: 1.6, d: 1.5, material: 'sandbag' },
      // Armored Convoy Trucks (hull + cab)
      { id: 'truck-1', x: -12, y: 1.5, z: 16, w: 7, h: 3, d: 3.2, material: 'metal', color: '#7a6c4f' },
      { id: 'truck-2', x: 12, y: 1.5, z: -16, w: 7, h: 3, d: 3.2, material: 'metal', color: '#6b6047' },
      // Crates & rock outcrops
      { id: 'rock-1', x: -36, y: 1.8, z: -4, w: 5, h: 3.6, d: 6, material: 'sandstone' },
      { id: 'rock-2', x: 36, y: 1.8, z: 4, w: 5, h: 3.6, d: 6, material: 'sandstone' },
      { id: 'dcrate-1', x: -8, y: 1, z: -18, w: 2.4, h: 2, d: 2.4, material: 'crate' },
      { id: 'dcrate-2', x: 8, y: 1, z: 18, w: 2.4, h: 2, d: 2.4, material: 'crate' }
    ],
    trees: [],
    spawns: {
      alpha: [
        { x: -42, y: 1, z: -22 },
        { x: -42, y: 1, z: 6 },
        { x: -42, y: 1, z: 26 },
        { x: -16, y: 1, z: -42 },
        { x: 4, y: 1, z: -42 }
      ],
      bravo: [
        { x: 42, y: 1, z: 22 },
        { x: 42, y: 1, z: -6 },
        { x: 42, y: 1, z: -26 },
        { x: 16, y: 1, z: 42 },
        { x: -4, y: 1, z: 42 }
      ],
      ffa: [
        { x: -42, y: 1, z: -20 },
        { x: 42, y: 1, z: 20 },
        { x: -40, y: 1, z: 32 },
        { x: 40, y: 1, z: -32 },
        { x: 0, y: 1, z: -40 },
        { x: 0, y: 1, z: 40 },
        { x: -20, y: 1, z: 2 },
        { x: 20, y: 1, z: -2 }
      ]
    },
    waypoints: [
      { x: -8, y: 1, z: 0 },
      { x: 8, y: 1, z: 0 },
      { x: 0, y: 1, z: -16 },
      { x: 0, y: 1, z: 16 },
      { x: -20, y: 1, z: -10 },
      { x: 20, y: 1, z: 10 },
      { x: -16, y: 1, z: 26 },
      { x: 16, y: 1, z: -26 },
      { x: -34, y: 1, z: -12 },
      { x: 34, y: 1, z: 12 }
    ]
  },

  forest_outpost: {
    id: 'forest_outpost',
    name: 'Pinecrest Outpost',
    subtitle: 'Forest Battlefield',
    description: 'Dense woodland valley with timber cabins, radar bunkers, pine groves, and ambush clearings.',
    arenaHalfSize: 50,
    groundColor: '#3f4f35',
    groundMaterial: 'grass',
    skyTopColor: '#3f5a6e',
    skyBottomColor: '#9eb3a8',
    fogColor: '#7c9186',
    fogNear: 35,
    fogFar: 130,
    sunColor: '#f2f0d5',
    sunIntensity: 1.65,
    sunPosition: { x: -40, y: 55, z: 45 },
    ambientColor: '#667a68',
    ambientIntensity: 0.8,
    boxes: [
      ...makePerimeterWalls(50, 4.5, 'wood'),
      // Central Logging Cabin
      { id: 'cabin-c1', x: -5, y: 2.2, z: 0, w: 1.2, h: 4.4, d: 9, material: 'wood' },
      { id: 'cabin-c2', x: 5, y: 2.2, z: 0, w: 1.2, h: 4.4, d: 9, material: 'wood' },
      { id: 'cabin-roof', x: 0, y: 4.6, z: 0, w: 12, h: 0.7, d: 10, material: 'wood' },
      // Timber Outposts
      { id: 'outpost-n', x: -18, y: 2.4, z: -22, w: 10, h: 4.8, d: 8, material: 'wood' },
      { id: 'outpost-s', x: 18, y: 2.4, z: 22, w: 10, h: 4.8, d: 8, material: 'wood' },
      // Enterable Concrete Radar Bunkers
      ...makeEnterableBuilding('bunker-e', 24, -16, 9, 4, 9, 'concrete', 'metal'),
      ...makeEnterableBuilding('bunker-w', -24, 16, 9, 4, 9, 'concrete', 'metal'),
      // Fallen logs & tactical cover
      { id: 'log-1', x: -14, y: 0.75, z: -4, w: 1.4, h: 1.5, d: 7, material: 'wood' },
      { id: 'log-2', x: 14, y: 0.75, z: 4, w: 1.4, h: 1.5, d: 7, material: 'wood' },
      { id: 'log-3', x: 0, y: 0.75, z: -18, w: 7, h: 1.5, d: 1.4, material: 'wood' },
      { id: 'log-4', x: 0, y: 0.75, z: 18, w: 7, h: 1.5, d: 1.4, material: 'wood' },
      // Supply drops
      { id: 'fcrate-1', x: 10, y: 1, z: -10, w: 2.4, h: 2, d: 2.4, material: 'crate' },
      { id: 'fcrate-2', x: -10, y: 1, z: 10, w: 2.4, h: 2, d: 2.4, material: 'crate' },
      { id: 'fsb-1', x: -30, y: 0.8, z: -6, w: 5, h: 1.6, d: 1.4, material: 'sandbag' },
      { id: 'fsb-2', x: 30, y: 0.8, z: 6, w: 5, h: 1.6, d: 1.4, material: 'sandbag' }
    ],
    trees: [
      { x: -12, z: -14, scale: 1.2 },
      { x: 12, z: 14, scale: 1.25 },
      { x: -28, z: -28, scale: 1.3 },
      { x: 28, z: 28, scale: 1.3 },
      { x: -36, z: -16, scale: 1.15 },
      { x: 36, z: 16, scale: 1.15 },
      { x: -34, z: 28, scale: 1.4 },
      { x: 34, z: -28, scale: 1.4 },
      { x: -8, z: 28, scale: 1.1 },
      { x: 8, z: -28, scale: 1.1 },
      { x: -20, z: 4, scale: 1.0 },
      { x: 20, z: -4, scale: 1.0 },
      { x: -40, z: 6, scale: 1.25 },
      { x: 40, z: -6, scale: 1.25 },
      { x: -14, z: -38, scale: 1.3 },
      { x: 14, z: 38, scale: 1.3 }
    ],
    spawns: {
      alpha: [
        { x: -40, y: 1, z: -24 },
        { x: -40, y: 1, z: -4 },
        { x: -40, y: 1, z: 20 },
        { x: -22, y: 1, z: -38 },
        { x: -4, y: 1, z: -38 }
      ],
      bravo: [
        { x: 40, y: 1, z: 24 },
        { x: 40, y: 1, z: 4 },
        { x: 40, y: 1, z: -20 },
        { x: 22, y: 1, z: 38 },
        { x: 4, y: 1, z: 38 }
      ],
      ffa: [
        { x: -40, y: 1, z: -20 },
        { x: 40, y: 1, z: 20 },
        { x: -38, y: 1, z: 22 },
        { x: 38, y: 1, z: -22 },
        { x: 0, y: 1, z: -36 },
        { x: 0, y: 1, z: 36 },
        { x: -18, y: 1, z: -6 },
        { x: 18, y: 1, z: 6 }
      ]
    },
    waypoints: [
      { x: 0, y: 1, z: 0 },
      { x: 0, y: 1, z: -12 },
      { x: 0, y: 1, z: 12 },
      { x: -16, y: 1, z: -10 },
      { x: 16, y: 1, z: 10 },
      { x: -16, y: 1, z: 16 },
      { x: 16, y: 1, z: -16 },
      { x: -28, y: 1, z: 0 },
      { x: 28, y: 1, z: 0 },
      { x: -8, y: 1, z: -26 },
      { x: 8, y: 1, z: 26 }
    ]
  },

  urban_combat: {
    id: 'urban_combat',
    name: 'Sector 7 Downtown',
    subtitle: 'Urban Combat Zone',
    description: 'High-density city intersection with multi-story office blocks, street barricades, and alley flank routes.',
    arenaHalfSize: 46,
    groundColor: '#3b3e42',
    groundMaterial: 'asphalt',
    skyTopColor: '#3b4a59',
    skyBottomColor: '#919aa3',
    fogColor: '#7a838c',
    fogNear: 40,
    fogFar: 135,
    sunColor: '#e8edf2',
    sunIntensity: 1.7,
    sunPosition: { x: 35, y: 72, z: -40 },
    ambientColor: '#717b85',
    ambientIntensity: 0.78,
    boxes: [
      ...makePerimeterWalls(46, 6, 'concrete'),
      // Four Corner City Buildings (NW & SE have enterable ground-floor lobbies)
      ...makeEnterableBuilding('bldg-nw', -24, -24, 16, 10, 16, 'brick', 'concrete'),
      { id: 'bldg-ne', x: 24, y: 6, z: -24, w: 16, h: 12, d: 16, material: 'concrete' },
      { id: 'bldg-sw', x: -24, y: 5.5, z: 24, w: 16, h: 11, d: 16, material: 'concrete' },
      ...makeEnterableBuilding('bldg-se', 24, 24, 16, 9, 16, 'brick', 'concrete'),
      // Central Plaza Monument & Kiosks
      { id: 'plaza-c', x: 0, y: 2, z: 0, w: 5, h: 4, d: 5, material: 'concrete' },
      { id: 'kiosk-1', x: -10, y: 1.6, z: -10, w: 4, h: 3.2, d: 4, material: 'metal', color: '#454e57' },
      { id: 'kiosk-2', x: 10, y: 1.6, z: 10, w: 4, h: 3.2, d: 4, material: 'metal', color: '#544a45' },
      // Jersey Barriers & Street Barricades
      { id: 'bar-n', x: 0, y: 0.75, z: -14, w: 8, h: 1.5, d: 1.1, material: 'concrete' },
      { id: 'bar-s', x: 0, y: 0.75, z: 14, w: 8, h: 1.5, d: 1.1, material: 'concrete' },
      { id: 'bar-w', x: -14, y: 0.75, z: 0, w: 1.1, h: 1.5, d: 8, material: 'concrete' },
      { id: 'bar-e', x: 14, y: 0.75, z: 0, w: 1.1, h: 1.5, d: 8, material: 'concrete' },
      // Abandoned City Buses / Armored Vans
      { id: 'bus-1', x: -8, y: 1.6, z: 24, w: 3.2, h: 3.2, d: 10, material: 'metal', color: '#5c6670' },
      { id: 'bus-2', x: 8, y: 1.6, z: -24, w: 3.2, h: 3.2, d: 10, material: 'metal', color: '#59635a' },
      // Alley Cover Crates
      { id: 'ucrate-1', x: -34, y: 1, z: 0, w: 3, h: 2, d: 3, material: 'crate' },
      { id: 'ucrate-2', x: 34, y: 1, z: 0, w: 3, h: 2, d: 3, material: 'crate' },
      { id: 'ucrate-3', x: 0, y: 1, z: -32, w: 3, h: 2, d: 3, material: 'crate' },
      { id: 'ucrate-4', x: 0, y: 1, z: 32, w: 3, h: 2, d: 3, material: 'crate' }
    ],
    trees: [
      { x: -12, z: 12, scale: 0.9 },
      { x: 12, z: -12, scale: 0.9 }
    ],
    spawns: {
      alpha: [
        { x: -38, y: 1, z: -8 },
        { x: -38, y: 1, z: 8 },
        { x: -8, y: 1, z: -38 },
        { x: 4, y: 1, z: -38 },
        { x: -36, y: 1, z: -36 }
      ],
      bravo: [
        { x: 38, y: 1, z: 8 },
        { x: 38, y: 1, z: -8 },
        { x: 8, y: 1, z: 38 },
        { x: -4, y: 1, z: 38 },
        { x: 36, y: 1, z: 36 }
      ],
      ffa: [
        { x: -38, y: 1, z: -8 },
        { x: 38, y: 1, z: 8 },
        { x: -8, y: 1, z: -38 },
        { x: 8, y: 1, z: 38 },
        { x: -38, y: 1, z: 8 },
        { x: 38, y: 1, z: -8 },
        { x: -12, y: 1, z: 16 },
        { x: 12, y: 1, z: -16 }
      ]
    },
    waypoints: [
      { x: -8, y: 1, z: 0 },
      { x: 8, y: 1, z: 0 },
      { x: 0, y: 1, z: -8 },
      { x: 0, y: 1, z: 8 },
      { x: -24, y: 1, z: 0 },
      { x: 24, y: 1, z: 0 },
      { x: 0, y: 1, z: -22 },
      { x: 0, y: 1, z: 22 },
      { x: -14, y: 1, z: 14 },
      { x: 14, y: 1, z: -14 }
    ]
  }
};

export const MAP_LIST: MapConfig[] = [
  MAPS.military_base,
  MAPS.desert_battlefield,
  MAPS.forest_outpost,
  MAPS.urban_combat
];

export function isValidMapId(value: unknown): value is MapId {
  return typeof value === 'string' && value in MAPS;
}
