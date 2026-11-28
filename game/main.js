// SKYFLIP ISLE
// A small 3D voxel sandbox on a floating isle. Mine, build, and press F to phase
// through the rock so you can walk its underside, where the Sky Shards grow.
// Every 30 s the outer ring of the isle breaks off and falls; collect 8 shards,
// cross the sun-bridge that rises to the golden isle, and the run is won.
//
// Everything here is generated at load: block textures are painted on canvases,
// every sound is a WebAudio oscillator, and the only file loaded is vendor/three.min.js.

'use strict';

const THREE = window.THREE;
if (!THREE) throw new Error('three.js did not load from ./vendor/three.min.js');

const clamp = (v, a, b) => (v < a ? a : v > b ? b : v);
const lerp = (a, b, t) => a + (b - a) * t;
const smooth = (t) => t * t * (3 - 2 * t);

function mulberry32(seed) {
  let a = seed >>> 0;
  return function () {
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

// ---------------------------------------------------------------- world constants
const W = 96;      // world width  (x)
const D = 96;      // world depth  (z)
const H = 32;      // world height (y)
const CHUNK = 16;
const CHUNKS_X = W / CHUNK;
const CHUNKS_Z = D / CHUNK;
const CX = W / 2;          // isle centre
const CZ = D / 2;
const ISLE_R = 23;
const ISLE_TOP = 14;
const BRIDGE_Y = 14;
const GOLD = { x: CX, z: CZ - 34, r: 5, top: 14 };
const MAX_SHARDS = 8;

const AIR = 0, GRASS = 1, DIRT = 2, STONE = 3, LOG = 4, LEAVES = 5, EMBER = 6,
  FROST = 7, SHARD = 8, GOLDSTONE = 9, BRIDGE = 10, BEDROCK = 11;

const SOLID = new Uint8Array(16);
[GRASS, DIRT, STONE, LOG, LEAVES, EMBER, FROST, SHARD, GOLDSTONE, BRIDGE, BEDROCK].forEach((b) => { SOLID[b] = 1; });

const DEFS = {
  [GRASS]: { name: 'Turf', tiles: { top: 0, side: 1, bottom: 2 } },
  [DIRT]: { name: 'Loam', tiles: { top: 2, side: 2, bottom: 2 } },
  [STONE]: { name: 'Ridgestone', tiles: { top: 3, side: 3, bottom: 3 } },
  [LOG]: { name: 'Timber', tiles: { top: 6, side: 5, bottom: 6 } },
  [LEAVES]: { name: 'Tangleleaf', tiles: { top: 7, side: 7, bottom: 7 } },
  [EMBER]: { name: 'Ember Ore', tiles: { top: 8, side: 8, bottom: 8 } },
  [FROST]: { name: 'Frost Ore', tiles: { top: 9, side: 9, bottom: 9 } },
  [SHARD]: { name: 'Sky Shard', tiles: { top: 10, side: 10, bottom: 10 }, glow: 1 },
  [GOLDSTONE]: { name: 'Sunstone', tiles: { top: 11, side: 12, bottom: 12 }, glow: 1 },
  [BRIDGE]: { name: 'Sun Bridge', tiles: { top: 13, side: 13, bottom: 13 }, glow: 1 },
  [BEDROCK]: { name: 'Deepstone', tiles: { top: 14, side: 14, bottom: 14 } },
};

const PALETTE = [GRASS, DIRT, STONE, LOG];
const START_KIT = { [GRASS]: 24, [DIRT]: 20, [STONE]: 16, [LOG]: 10 };

// ---------------------------------------------------------------- seeded noise
function hash2(x, z, seed) {
  const h = Math.sin(x * 127.1 + z * 311.7 + seed * 53.7) * 43758.5453;
  return h - Math.floor(h);
}
function valueNoise(x, z, seed) {
  const xi = Math.floor(x), zi = Math.floor(z);
  const xf = smooth(x - xi), zf = smooth(z - zi);
  const a = hash2(xi, zi, seed), b = hash2(xi + 1, zi, seed);
  const c = hash2(xi, zi + 1, seed), d = hash2(xi + 1, zi + 1, seed);
  return lerp(lerp(a, b, xf), lerp(c, d, xf), zf);
}

// ---------------------------------------------------------------- procedural textures
const TILE = 16, ATLAS_COLS = 4;
const atlasTiles = [];

function tileCanvas(kind) {
  const c = document.createElement('canvas');
  c.width = TILE; c.height = TILE;
  const g = c.getContext('2d');
  const rnd = mulberry32(913 + kind * 137);
  const speck = (n, colors) => {
    for (let i = 0; i < n; i++) {
      g.fillStyle = colors[(rnd() * colors.length) | 0];
      g.fillRect((rnd() * TILE) | 0, (rnd() * TILE) | 0, 1, 1);
    }
  };
  const base = (color) => { g.fillStyle = color; g.fillRect(0, 0, TILE, TILE); };

  switch (kind) {
    case 0: { // turf top
      base('#63b356');
      speck(110, ['#57a34b', '#6fbf62', '#4e9644', '#7ac96b']);
      for (let i = 0; i < 12; i++) {
        g.fillStyle = rnd() < 0.5 ? '#3f8b3a' : '#8bdc7a';
        g.fillRect((rnd() * 16) | 0, (rnd() * 16) | 0, 1, 2);
      }
      break;
    }
    case 1: { // turf side
      base('#8a5a3c');
      speck(90, ['#7a4c30', '#9c6a48', '#6d4229', '#a2734e']);
      for (let x = 0; x < TILE; x++) {
        const depth = 3 + (rnd() < 0.45 ? 1 : 0) + (rnd() < 0.2 ? 1 : 0);
        g.fillStyle = '#63b356';
        g.fillRect(x, 0, 1, depth);
        g.fillStyle = '#4d9644';
        g.fillRect(x, depth - 1, 1, 1);
        if (rnd() < 0.3) { g.fillStyle = '#7ac96b'; g.fillRect(x, 0, 1, 1); }
      }
      break;
    }
    case 2: { // loam
      base('#8a5a3c');
      speck(120, ['#7a4c30', '#9c6a48', '#6d4229', '#a2734e', '#5f3a24']);
      for (let i = 0; i < 7; i++) {
        g.fillStyle = '#6b7a86';
        g.fillRect((rnd() * 15) | 0, (rnd() * 15) | 0, 2, 1);
      }
      break;
    }
    case 3: { // ridgestone
      base('#8d939e');
      speck(110, ['#828892', '#99a0ab', '#787e88', '#a4abb6']);
      for (let i = 0; i < 4; i++) {
        g.fillStyle = '#6d737d';
        const x = (rnd() * 13) | 0, y = (rnd() * 14) | 0;
        g.fillRect(x, y, 3 + ((rnd() * 2) | 0), 1);
        g.fillRect(x + 2, y, 1, 2);
      }
      break;
    }
    case 4: { // spare plank
      base('#c08b4f');
      speck(50, ['#b27f45', '#cf9a5d', '#a97540']);
      for (let y = 0; y < 16; y += 4) { g.fillStyle = '#8f6234'; g.fillRect(0, y, 16, 1); }
      break;
    }
    case 5: { // timber side
      base('#7c5233');
      for (let x = 1; x < 16; x += 4) { g.fillStyle = '#664227'; g.fillRect(x, 0, 1, 16); }
      for (let x = 3; x < 16; x += 4) { g.fillStyle = '#8d6039'; g.fillRect(x, 0, 1, 16); }
      speck(55, ['#5d3a22', '#94663c', '#557f36']);
      break;
    }
    case 6: { // timber top rings
      base('#b0895b');
      g.strokeStyle = '#8a6440'; g.lineWidth = 1;
      for (let i = 0; i < 3; i++) g.strokeRect(2 + i * 2.4, 2 + i * 2.4, 12 - i * 4.8, 12 - i * 4.8);
      g.fillStyle = '#6f4a2c'; g.fillRect(7, 7, 2, 2);
      speck(35, ['#a17c51', '#c19a6c']);
      break;
    }
    case 7: { // leaves
      base('#357b3f');
      for (let i = 0; i < 40; i++) {
        g.fillStyle = ['#2c6b36', '#3f8f46', '#276031', '#4d9c52'][(rnd() * 4) | 0];
        g.fillRect((rnd() * 15) | 0, (rnd() * 15) | 0, 2, 2);
      }
      g.fillStyle = '#1f5229';
      for (let i = 0; i < 10; i++) g.fillRect((rnd() * 16) | 0, (rnd() * 16) | 0, 1, 1);
      break;
    }
    case 8: { // ember ore
      base('#8d939e');
      speck(55, ['#7c828c', '#9aa1ac']);
      for (let i = 0; i < 5; i++) {
        const x = (rnd() * 13) | 0, y = (rnd() * 13) | 0;
        g.fillStyle = '#ff9a3c'; g.fillRect(x, y, 2, 2);
        g.fillStyle = '#ffd166'; g.fillRect(x, y, 1, 1);
      }
      break;
    }
    case 9: { // frost ore
      base('#8d939e');
      speck(55, ['#7c828c', '#9aa1ac']);
      for (let i = 0; i < 5; i++) {
        const x = (rnd() * 13) | 0, y = (rnd() * 13) | 0;
        g.fillStyle = '#5fd8f2'; g.fillRect(x, y, 2, 2);
        g.fillStyle = '#c8fbff'; g.fillRect(x, y, 1, 1);
      }
      break;
    }
    case 10: { // sky shard
      base('#1b1140');
      for (let i = 0; i < 5; i++) {
        const x = 1 + ((rnd() * 12) | 0), y = 1 + ((rnd() * 12) | 0);
        g.fillStyle = i % 2 ? '#6ff2ff' : '#b98bff';
        g.fillRect(x, y, 2, 3);
        g.fillStyle = '#eaffff';
        g.fillRect(x, y, 1, 1);
      }
      g.fillStyle = 'rgba(126,240,255,0.35)';
      g.fillRect(0, 0, 16, 1); g.fillRect(0, 15, 16, 1);
      break;
    }
    case 11: { // sunstone top
      base('#f0c253');
      for (let i = 0; i < 26; i++) {
        g.fillStyle = ['#ffe08a', '#e6b13d', '#ffd166', '#d9a63c'][(rnd() * 4) | 0];
        g.fillRect((rnd() * 15) | 0, (rnd() * 15) | 0, 2, 2);
      }
      g.strokeStyle = '#ffe9a8'; g.strokeRect(5, 5, 6, 6);
      break;
    }
    case 12: { // sunstone side
      base('#d9a63c');
      for (let y = 2; y < 16; y += 4) { g.fillStyle = '#b9872c'; g.fillRect(0, y, 16, 1); }
      speck(40, ['#f0c253', '#ffe08a', '#c4912f']);
      break;
    }
    case 13: { // sun bridge
      base('#f6c968');
      for (let y = 0; y < 16; y += 3) { g.fillStyle = '#c9943a'; g.fillRect(0, y, 16, 1); }
      for (let x = 2; x < 16; x += 5) {
        g.fillStyle = '#7ef0ff'; g.fillRect(x, 6, 1, 4);
        g.fillStyle = 'rgba(126,240,255,0.5)'; g.fillRect(x - 1, 7, 3, 2);
      }
      break;
    }
    case 14: { // deepstone
      base('#3b404c');
      for (let i = 0; i < 26; i++) {
        g.fillStyle = ['#333844', '#464c59', '#2c303a', '#515865'][(rnd() * 4) | 0];
        g.fillRect((rnd() * 14) | 0, (rnd() * 14) | 0, 2, 2);
      }
      break;
    }
    default: {
      base('#8d939e');
      speck(50, ['#7c828c', '#9aa1ac']);
    }
  }
  return c;
}

function buildAtlas() {
  const canvas = document.createElement('canvas');
  canvas.width = TILE * ATLAS_COLS;
  canvas.height = TILE * ATLAS_COLS;
  const g = canvas.getContext('2d');
  g.imageSmoothingEnabled = false;
  for (let i = 0; i < ATLAS_COLS * ATLAS_COLS; i++) {
    const tile = tileCanvas(i);
    atlasTiles[i] = tile;
    g.drawImage(tile, (i % 4) * TILE, ((i / 4) | 0) * TILE);
  }
  const tex = new THREE.CanvasTexture(canvas);
  tex.magFilter = THREE.NearestFilter;
  tex.minFilter = THREE.NearestFilter;
  tex.generateMipmaps = false;
  tex.encoding = THREE.sRGBEncoding;
  tex.needsUpdate = true;
  return tex;
}

const atlas = buildAtlas();

// ---------------------------------------------------------------- renderer / scene
const canvas = document.getElementById('game');
const renderer = new THREE.WebGLRenderer({ canvas, antialias: true, powerPreference: 'high-performance' });
renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));
renderer.setSize(window.innerWidth, window.innerHeight, false);
renderer.outputEncoding = THREE.sRGBEncoding;

const scene = new THREE.Scene();
scene.fog = new THREE.Fog(0x2b4666, 110, 330);

const camera = new THREE.PerspectiveCamera(74, window.innerWidth / window.innerHeight, 0.08, 800);

const terrainMat = new THREE.MeshBasicMaterial({ map: atlas, vertexColors: true });

// Sky dome: a huge inverted sphere with a baked dusk gradient.
function buildSky() {
  const geo = new THREE.SphereGeometry(430, 32, 20);
  const pos = geo.attributes.position;
  const colors = new Float32Array(pos.count * 3);
  const top = new THREE.Color(0x081029);
  const mid = new THREE.Color(0x1e4468);
  const horizon = new THREE.Color(0xc98a5e);
  const below = new THREE.Color(0x172233);
  const c = new THREE.Color();
  for (let i = 0; i < pos.count; i++) {
    const t = clamp(pos.getY(i) / 430, -1, 1);
    if (t >= 0) {
      if (t < 0.28) c.copy(horizon).lerp(mid, smooth(t / 0.28));
      else c.copy(mid).lerp(top, smooth((t - 0.28) / 0.72));
    } else {
      c.copy(horizon).lerp(below, smooth(-t / 0.4));
    }
    colors[i * 3] = c.r; colors[i * 3 + 1] = c.g; colors[i * 3 + 2] = c.b;
  }
  geo.setAttribute('color', new THREE.BufferAttribute(colors, 3));
  const mat = new THREE.MeshBasicMaterial({ vertexColors: true, side: THREE.BackSide, fog: false, depthWrite: false });
  const mesh = new THREE.Mesh(geo, mat);
  mesh.renderOrder = -10;
  mesh.frustumCulled = false;
  scene.add(mesh);
  return mesh;
}
const skyDome = buildSky();

// Stars in the upper sky.
function buildStars() {
  const count = 420;
  const positions = new Float32Array(count * 3);
  const rnd = mulberry32(77);
  for (let i = 0; i < count; i++) {
    const theta = rnd() * Math.PI * 2;
    const phi = Math.acos(0.15 + rnd() * 0.85);
    const r = 410;
    positions[i * 3] = r * Math.sin(phi) * Math.cos(theta);
    positions[i * 3 + 1] = r * Math.cos(phi);
    positions[i * 3 + 2] = r * Math.sin(phi) * Math.sin(theta);
  }
  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.BufferAttribute(positions, 3));
  const mat = new THREE.PointsMaterial({ color: 0xd6e9ff, size: 1.7, sizeAttenuation: false, transparent: true, opacity: 0.8, fog: false, depthWrite: false });
  const pts = new THREE.Points(geo, mat);
  pts.renderOrder = -9;
  scene.add(pts);
  return pts;
}
const stars = buildStars();

function radialTexture(inner, outer) {
  const c = document.createElement('canvas');
  c.width = 128; c.height = 128;
  const g = c.getContext('2d');
  const grad = g.createRadialGradient(64, 64, 2, 64, 64, 62);
  grad.addColorStop(0, inner);
  grad.addColorStop(0.35, outer);
  grad.addColorStop(1, 'rgba(0,0,0,0)');
  g.fillStyle = grad;
  g.fillRect(0, 0, 128, 128);
  const tex = new THREE.CanvasTexture(c);
  tex.encoding = THREE.sRGBEncoding;
  return tex;
}

const sunTex = radialTexture('rgba(255,246,214,1)', 'rgba(255,176,88,0.55)');
const sunSprite = new THREE.Sprite(new THREE.SpriteMaterial({ map: sunTex, transparent: true, depthWrite: false, fog: false, blending: THREE.AdditiveBlending }));
sunSprite.scale.set(90, 90, 1);
sunSprite.position.set(-170, 95, -330);
scene.add(sunSprite);

const shardGlowTex = radialTexture('rgba(220,255,255,0.95)', 'rgba(110,235,255,0.42)');
const goldGlowTex = radialTexture('rgba(255,244,205,1)', 'rgba(255,186,80,0.5)');

// Drifting cloud clusters (pure decoration, not part of the voxel world).
const cloudGroup = new THREE.Group();
scene.add(cloudGroup);
{
  const cloudMat = new THREE.MeshBasicMaterial({ color: 0xdfe9f6, transparent: true, opacity: 0.5, fog: true });
  const cloudGeo = new THREE.BoxGeometry(1, 1, 1);
  const rnd = mulberry32(404);
  for (let i = 0; i < 14; i++) {
    const cluster = new THREE.Group();
    const a = rnd() * Math.PI * 2;
    const rad = 60 + rnd() * 130;
    cluster.position.set(CX + Math.cos(a) * rad, 26 + rnd() * 22, CZ + Math.sin(a) * rad);
    const parts = 3 + ((rnd() * 4) | 0);
    for (let j = 0; j < parts; j++) {
      const m = new THREE.Mesh(cloudGeo, cloudMat);
      m.scale.set(4 + rnd() * 7, 1.4 + rnd() * 1.4, 3 + rnd() * 5);
      m.position.set((rnd() - 0.5) * 11, (rnd() - 0.5) * 1.6, (rnd() - 0.5) * 9);
      cluster.add(m);
    }
    cloudGroup.add(cluster);
  }
}

// ---------------------------------------------------------------- world data
const blocks = new Uint8Array(W * H * D);
const topMap = new Int16Array(W * D);
const bottomMap = new Int16Array(W * D);
const shardCells = [];      // { x, y, z } of shard blocks still buried
const shardSprites = [];

const idx = (x, y, z) => (y * D + z) * W + x;

function inBounds(x, y, z) { return x >= 0 && x < W && y >= 0 && y < H && z >= 0 && z < D; }
function getBlock(x, y, z) {
  if (x < 0 || x >= W || y < 0 || y >= H || z < 0 || z >= D) return AIR;
  return blocks[idx(x, y, z)];
}
function setRaw(x, y, z, id) {
  if (!inBounds(x, y, z)) return;
  blocks[idx(x, y, z)] = id;
}
function topSolidAt(x, z) {
  if (x < 0 || x >= W || z < 0 || z >= D) return -1;
  for (let y = H - 1; y >= 0; y--) if (SOLID[getBlock(x, y, z)]) return y;
  return -1;
}
function bottomSolidAt(x, z) {
  if (x < 0 || x >= W || z < 0 || z >= D) return -1;
  for (let y = 0; y < H; y++) if (SOLID[getBlock(x, y, z)]) return y;
  return -1;
}
function columnHasSolid(x, z) { return topSolidAt(x, z) >= 0; }

// ---------------------------------------------------------------- world generation
let worldSeed = 1337;

function isleDistance(x, z) {
  const dx = (x + 0.5 - CX) / ISLE_R;
  const dz = (z + 0.5 - CZ) / ISLE_R;
  let d = Math.sqrt(dx * dx + dz * dz);
  d += (valueNoise(x * 0.13, z * 0.13, worldSeed) - 0.5) * 0.14;
  return d;
}

function buildGoldenIsle() {
  if (goldenBeacon) { scene.remove(goldenBeacon); goldenBeacon = null; }
  for (let dx = -GOLD.r - 1; dx <= GOLD.r + 1; dx++) {
    for (let dz = -GOLD.r - 1; dz <= GOLD.r + 1; dz++) {
      const d = Math.sqrt(dx * dx + dz * dz) / GOLD.r;
      if (d > 1.08) continue;
      const x = Math.round(GOLD.x + dx);
      const z = Math.round(GOLD.z + dz);
      if (x < 0 || x >= W || z < 0 || z >= D) continue;
      const top = GOLD.top - (d > 0.82 ? 1 : 0);
      const depth = 3 + Math.round((1 - d) * 2);
      for (let y = top - depth; y <= top; y++) {
        let id = STONE;
        if (y >= top - 1) id = GOLDSTONE;
        else if (y === top - depth) id = GOLDSTONE;
        setRaw(x, y, z, id);
      }
    }
  }
  // A small tower and its crown at the centre.
  for (let i = 0; i < 4; i++) setRaw(GOLD.x, GOLD.top + 1 + i, GOLD.z, GOLDSTONE);
  setRaw(GOLD.x, GOLD.top + 5, GOLD.z, BRIDGE);

  const glow = new THREE.Sprite(new THREE.SpriteMaterial({ map: goldGlowTex, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, opacity: 0.85 }));
  glow.scale.set(16, 16, 1);
  glow.position.set(GOLD.x + 0.5, GOLD.top + 6, GOLD.z + 0.5);
  scene.add(glow);
  goldenBeacon = glow;
}
let goldenBeacon = null;

function plantTree(x, z, rnd) {
  const top = topSolidAt(x, z);
  if (top < 0) return;
  const trunk = 3 + ((rnd() * 2) | 0);
  const leafBase = top + trunk - 1;
  for (let i = 1; i <= trunk; i++) setRaw(x, top + i, z, LOG);
  for (let dy = -1; dy <= 2; dy++) {
    const rr = dy === 2 ? 1 : 2;
    for (let dx = -rr; dx <= rr; dx++) {
      for (let dz = -rr; dz <= rr; dz++) {
        if (dx === 0 && dz === 0 && dy < 2) continue;
        if (Math.abs(dx) === rr && Math.abs(dz) === rr && rnd() < 0.55) continue;
        const lx = x + dx, ly = leafBase + dy, lz = z + dz;
        if (inBounds(lx, ly, lz) && getBlock(lx, ly, lz) === AIR) setRaw(lx, ly, lz, LEAVES);
      }
    }
  }
}

function spawnShards(rnd) {
  const spots = [];
  let attempts = 0;
  while (spots.length < 11 && attempts < 900) {
    attempts++;
    const x = 8 + ((rnd() * (W - 16)) | 0);
    const z = 8 + ((rnd() * (D - 16)) | 0);
    const d = isleDistance(x, z);
    if (d < 0.3 || d > 0.76) continue;
    const bottom = bottomSolidAt(x, z);
    if (bottom < 2) continue;
    if (getBlock(x, bottom - 1, z) !== AIR) continue;
    if (spots.some((s) => Math.hypot(s.x - x, s.z - z) < 6)) continue;
    if (z < CZ - ISLE_R * 0.7) continue; // keep the sun-bridge lane clear
    setRaw(x, bottom - 1, z, SHARD);
    spots.push({ x, z, y: bottom - 1 });
  }
  return spots;
}

function generateWorld(seed) {
  worldSeed = seed;
  blocks.fill(0);
  topMap.fill(-1);
  bottomMap.fill(-1);
  shardCells.length = 0;

  const rnd = mulberry32(seed);
  const trees = [];

  for (let x = 0; x < W; x++) {
    for (let z = 0; z < D; z++) {
      const d = isleDistance(x, z);
      if (d > 1) continue;
      const rim = d > 0.9 ? 1 : 0;
      const n = valueNoise(x * 0.19 + 3.7, z * 0.19 - 8.1, seed) - 0.5;
      const top = ISLE_TOP + Math.round(n * 2.0) - rim - (d > 0.72 ? 1 : 0);
      const depth = 3 + Math.round((1 - d) * 2.2 + (valueNoise(x * 0.31, z * 0.31, seed) - 0.5) * 2);
      const bottom = Math.max(2, top - depth);

      topMap[x + z * W] = top;
      bottomMap[x + z * W] = bottom;

      for (let y = bottom; y <= top; y++) {
        let id;
        if (y === top) id = GRASS;
        else if (y >= top - 2) id = DIRT;
        else if (y === bottom) id = BEDROCK;
        else id = STONE;

        if (y < top - 2) {
          const oreRoll = rnd();
          if (oreRoll < 0.022) id = EMBER;
          else if (oreRoll < 0.038) id = FROST;
        }
        setRaw(x, y, z, id);
      }

      // Ore veins scattered through the stone.
      if (top - bottom > 4 && rnd() < 0.06) {
        const vy = bottom + 1 + ((rnd() * Math.max(1, top - bottom - 3)) | 0);
        const kind = rnd() < 0.55 ? EMBER : FROST;
        const vein = 2 + ((rnd() * 3) | 0);
        for (let i = 0; i < vein; i++) {
          const vx = x + ((rnd() * 3) | 0) - 1;
          const vz = z + ((rnd() * 3) | 0) - 1;
          const vy2 = vy + ((rnd() * 3) | 0) - 1;
          if (inBounds(vx, vy2, vz) && getBlock(vx, vy2, vz) === STONE) setRaw(vx, vy2, vz, kind);
        }
      }
    }
  }

  // Trees, kept off the centre and apart from one another.
  for (let tries = 0; tries < 40 && trees.length < 6; tries++) {
    const x = 14 + ((rnd() * (W - 28)) | 0);
    const z = 14 + ((rnd() * (D - 28)) | 0);
    if (isleDistance(x, z) > 0.66) continue;
    if (Math.hypot(x - CX, z - CZ) < 5) continue;
    if (trees.some((t) => Math.hypot(t.x - x, t.z - z) < 8)) continue;
    if (topSolidAt(x, z) < 0) continue;
    trees.push({ x, z });
    plantTree(x, z, rnd);
  }

  buildGoldenIsle();
  shardCells.push(...spawnShards(rnd));
  bridgeBuilt = false;
  bridgeCells.length = 0;
}

// ---------------------------------------------------------------- chunk meshing
const chunkGroup = new THREE.Group();
scene.add(chunkGroup);
const chunkMeshes = new Map();
const dirtyChunks = new Set();

const UV_INSET = 0.008;
function tileUV(tile) {
  const col = tile % ATLAS_COLS;
  const row = (tile / ATLAS_COLS) | 0;
  return {
    u0: (col + UV_INSET) / ATLAS_COLS,
    u1: (col + 1 - UV_INSET) / ATLAS_COLS,
    v0: 1 - (row + 1 - UV_INSET) / ATLAS_COLS,
    v1: 1 - (row + UV_INSET) / ATLAS_COLS,
  };
}

const FACES = [
  { off: [0, 1, 0], corners: [[0, 1, 0], [0, 1, 1], [1, 1, 1], [1, 1, 0]], uv: [[0, 0], [0, 1], [1, 1], [1, 0]], shade: 1.0, tile: 'top' },
  { off: [0, -1, 0], corners: [[0, 0, 0], [1, 0, 0], [1, 0, 1], [0, 0, 1]], uv: [[0, 0], [1, 0], [1, 1], [0, 1]], shade: 0.52, tile: 'bottom' },
  { off: [1, 0, 0], corners: [[1, 0, 1], [1, 0, 0], [1, 1, 0], [1, 1, 1]], uv: [[0, 0], [1, 0], [1, 1], [0, 1]], shade: 0.86, tile: 'side' },
  { off: [-1, 0, 0], corners: [[0, 0, 0], [0, 0, 1], [0, 1, 1], [0, 1, 0]], uv: [[0, 0], [1, 0], [1, 1], [0, 1]], shade: 0.86, tile: 'side' },
  { off: [0, 0, 1], corners: [[0, 0, 1], [1, 0, 1], [1, 1, 1], [0, 1, 1]], uv: [[0, 0], [1, 0], [1, 1], [0, 1]], shade: 0.7, tile: 'side' },
  { off: [0, 0, -1], corners: [[1, 0, 0], [0, 0, 0], [0, 1, 0], [1, 1, 0]], uv: [[0, 0], [1, 0], [1, 1], [0, 1]], shade: 0.7, tile: 'side' },
];

function blockVariation(x, y, z) {
  const h = Math.sin(x * 12.9898 + y * 78.233 + z * 37.719) * 43758.5453;
  return 0.93 + (h - Math.floor(h)) * 0.11;
}

function rebuildChunk(cx, cz) {
  const key = cx + ',' + cz;
  const old = chunkMeshes.get(key);
  if (old) {
    chunkGroup.remove(old);
    old.geometry.dispose();
    chunkMeshes.delete(key);
  }
  const positions = [];
  const uvs = [];
  const colors = [];
  const indices = [];
  let vi = 0;
  const x0 = cx * CHUNK;
  const z0 = cz * CHUNK;

  for (let x = x0; x < x0 + CHUNK; x++) {
    for (let z = z0; z < z0 + CHUNK; z++) {
      for (let y = 0; y < H; y++) {
        const id = getBlock(x, y, z);
        if (id === AIR || !SOLID[id]) continue;
        const def = DEFS[id];
        const glow = def.glow ? 0.16 : 0;
        const vari = blockVariation(x, y, z);
        for (let f = 0; f < FACES.length; f++) {
          const face = FACES[f];
          const nx = x + face.off[0], ny = y + face.off[1], nz = z + face.off[2];
          const neighbor = getBlock(nx, ny, nz);
          if (neighbor !== AIR) continue;
          const tileIdx = def.tiles[face.tile];
          const tu = tileUV(tileIdx);
          const shade = Math.min(1, face.shade + glow) * vari;
          const uvc = face.uv;
          for (let v = 0; v < 4; v++) {
            const corner = face.corners[v];
            positions.push(x + corner[0], y + corner[1], z + corner[2]);
            uvs.push(tu.u0 + uvc[v][0] * (tu.u1 - tu.u0), tu.v0 + uvc[v][1] * (tu.v1 - tu.v0));
            colors.push(shade, shade, shade);
          }
          indices.push(vi, vi + 1, vi + 2, vi, vi + 2, vi + 3);
          vi += 4;
        }
      }
    }
  }

  if (!positions.length) return;
  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
  geo.setAttribute('uv', new THREE.Float32BufferAttribute(uvs, 2));
  geo.setAttribute('color', new THREE.Float32BufferAttribute(colors, 3));
  geo.setIndex(indices);
  geo.computeBoundingSphere();
  const mesh = new THREE.Mesh(geo, terrainMat);
  mesh.matrixAutoUpdate = false;
  mesh.updateMatrix();
  chunkMeshes.set(key, mesh);
  chunkGroup.add(mesh);
}

function rebuildAllChunks() {
  for (let cx = 0; cx < CHUNKS_X; cx++) {
    for (let cz = 0; cz < CHUNKS_Z; cz++) rebuildChunk(cx, cz);
  }
}

function markDirty(x, z) {
  const cx = Math.floor(x / CHUNK);
  const cz = Math.floor(z / CHUNK);
  dirtyChunks.add(cx + ',' + cz);
  if (x % CHUNK === 0 && cx > 0) dirtyChunks.add((cx - 1) + ',' + cz);
  if (x % CHUNK === CHUNK - 1 && cx < CHUNKS_X - 1) dirtyChunks.add((cx + 1) + ',' + cz);
  if (z % CHUNK === 0 && cz > 0) dirtyChunks.add(cx + ',' + (cz - 1));
  if (z % CHUNK === CHUNK - 1 && cz < CHUNKS_Z - 1) dirtyChunks.add(cx + ',' + (cz + 1));
}

function flushDirty() {
  if (!dirtyChunks.size) return;
  for (const key of dirtyChunks) {
    const [cx, cz] = key.split(',').map(Number);
    rebuildChunk(cx, cz);
  }
  dirtyChunks.clear();
}

// ---------------------------------------------------------------- shard glow sprites
function clearShardSprites() {
  for (const s of shardSprites) scene.remove(s);
  shardSprites.length = 0;
}

function addShardSprite(cell) {
  const mat = new THREE.SpriteMaterial({ map: shardGlowTex, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, opacity: 0.9 });
  const sprite = new THREE.Sprite(mat);
  sprite.scale.set(2.6, 2.6, 1);
  sprite.position.set(cell.x + 0.5, cell.y + 0.5, cell.z + 0.5);
  sprite.userData.baseY = cell.y + 0.5;
  sprite.userData.cellX = cell.x;
  sprite.userData.cellY = cell.y;
  sprite.userData.cellZ = cell.z;
  sprite.userData.phase = Math.random() * Math.PI * 2;
  scene.add(sprite);
  shardSprites.push(sprite);
}

// ---------------------------------------------------------------- particles
const MAX_PARTICLES = 300;
const particleGeo = new THREE.BoxGeometry(1, 1, 1);
const particleMat = new THREE.MeshBasicMaterial({ color: 0xffffff });
const particleMesh = new THREE.InstancedMesh(particleGeo, particleMat, MAX_PARTICLES);
particleMesh.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
particleMesh.count = 0;
particleMesh.frustumCulled = false;
scene.add(particleMesh);
const particles = [];
const dummy = new THREE.Object3D();
const tmpColor = new THREE.Color();

const BLOCK_TINT = {
  [GRASS]: 0x63b356, [DIRT]: 0x8a5a3c, [STONE]: 0x8d939e, [LOG]: 0x7c5233,
  [LEAVES]: 0x357b3f, [EMBER]: 0xff9a3c, [FROST]: 0x5fd8f2, [SHARD]: 0x8ff6ff,
  [GOLDSTONE]: 0xf0c253, [BRIDGE]: 0xf6c968, [BEDROCK]: 0x3b404c,
};

function spawnParticle(x, y, z, vx, vy, vz, size, life, color, rotSpeed) {
  if (particles.length >= MAX_PARTICLES) particles.shift();
  particles.push({
    pos: new THREE.Vector3(x, y, z),
    vel: new THREE.Vector3(vx, vy, vz),
    size, life, maxLife: life,
    rot: new THREE.Vector3(Math.random() * 3, Math.random() * 3, Math.random() * 3),
    rotSpeed: rotSpeed || 2,
    color: new THREE.Color(color),
  });
}

function burstBlock(x, y, z, id, count, power) {
  const color = BLOCK_TINT[id] || 0xffffff;
  for (let i = 0; i < count; i++) {
    spawnParticle(
      x + Math.random(), y + Math.random(), z + Math.random(),
      (Math.random() - 0.5) * power, (Math.random() - 0.2) * power, (Math.random() - 0.5) * power,
      0.07 + Math.random() * 0.1, 0.35 + Math.random() * 0.4, color, 3,
    );
  }
}

function updateParticles(dt) {
  for (let i = particles.length - 1; i >= 0; i--) {
    const p = particles[i];
    p.life -= dt;
    if (p.life <= 0) { particles.splice(i, 1); continue; }
    p.vel.y -= 16 * dt;
    p.pos.addScaledVector(p.vel, dt);
    if (p.pos.y < -40) { particles.splice(i, 1); continue; }
    p.rot.x += p.rotSpeed * dt;
    p.rot.y += p.rotSpeed * 0.7 * dt;
  }
  particleMesh.count = particles.length;
  for (let i = 0; i < particles.length; i++) {
    const p = particles[i];
    const lifeT = clamp(p.life / p.maxLife, 0, 1);
    dummy.position.copy(p.pos);
    dummy.rotation.set(p.rot.x, p.rot.y, p.rot.z);
    dummy.scale.setScalar(p.size * (0.4 + lifeT * 0.8));
    dummy.updateMatrix();
    particleMesh.setMatrixAt(i, dummy.matrix);
    tmpColor.copy(p.color);
    particleMesh.setColorAt(i, tmpColor);
  }
  particleMesh.instanceMatrix.needsUpdate = true;
  if (particleMesh.instanceColor) particleMesh.instanceColor.needsUpdate = true;
}

// ---------------------------------------------------------------- audio
let audioCtx = null;
let masterGain = null;

function ensureAudio() {
  if (audioCtx) {
    if (audioCtx.state === 'suspended') audioCtx.resume().catch(() => {});
    return audioCtx;
  }
  const Ctx = window.AudioContext || window.webkitAudioContext;
  if (!Ctx) return null;
  audioCtx = new Ctx();
  masterGain = audioCtx.createGain();
  masterGain.gain.value = 0.55;
  masterGain.connect(audioCtx.destination);
  return audioCtx;
}

function tone(freq, dur, type, gain, slideTo, delay) {
  const ctx = ensureAudio();
  if (!ctx) return;
  const t0 = ctx.currentTime + (delay || 0);
  const osc = ctx.createOscillator();
  const g = ctx.createGain();
  osc.type = type || 'sine';
  osc.frequency.setValueAtTime(freq, t0);
  if (slideTo) osc.frequency.exponentialRampToValueAtTime(Math.max(30, slideTo), t0 + dur);
  g.gain.setValueAtTime(0.0001, t0);
  g.gain.exponentialRampToValueAtTime(gain || 0.09, t0 + 0.012);
  g.gain.exponentialRampToValueAtTime(0.0001, t0 + dur);
  osc.connect(g); g.connect(masterGain);
  osc.start(t0);
  osc.stop(t0 + dur + 0.02);
}

function noiseBurst(dur, gain, lowpass) {
  const ctx = ensureAudio();
  if (!ctx) return;
  const len = Math.floor(ctx.sampleRate * dur);
  const buffer = ctx.createBuffer(1, len, ctx.sampleRate);
  const data = buffer.getChannelData(0);
  for (let i = 0; i < len; i++) data[i] = (Math.random() * 2 - 1) * (1 - i / len);
  const src = ctx.createBufferSource();
  src.buffer = buffer;
  const filter = ctx.createBiquadFilter();
  filter.type = 'lowpass';
  filter.frequency.value = lowpass || 500;
  const g = ctx.createGain();
  g.gain.value = gain || 0.2;
  src.connect(filter); filter.connect(g); g.connect(masterGain);
  src.start();
}

const sfx = {
  mine() {
    tone(210, 0.09, 'square', 0.055, 140);
    noiseBurst(0.08, 0.1, 900);
  },
  place() {
    tone(300, 0.07, 'triangle', 0.07, 380);
    tone(150, 0.05, 'sine', 0.05, 120);
  },
  jump() { tone(320, 0.1, 'sine', 0.035, 440); },
  flip() {
    tone(150, 0.4, 'sine', 0.08, 620, 0);
    tone(225, 0.35, 'triangle', 0.04, 900, 0.05);
    noiseBurst(0.35, 0.09, 1600);
  },
  shard() {
    [660, 880, 1320, 1760].forEach((f, i) => tone(f, 0.22, 'sine', 0.06, f * 1.02, i * 0.075));
  },
  ore() { tone(420, 0.12, 'triangle', 0.05, 560); },
  bridge() {
    [262, 330, 392, 523, 659].forEach((f, i) => tone(f, 0.5, 'sine', 0.05, f, i * 0.11));
    noiseBurst(0.8, 0.06, 2200);
  },
  crumble() {
    noiseBurst(1.3, 0.28, 320);
    tone(70, 0.9, 'sawtooth', 0.05, 42);
  },
  win() {
    [523, 659, 784, 1046, 1318].forEach((f, i) => tone(f, 0.55, 'triangle', 0.07, f, i * 0.12));
  },
  fail() {
    [392, 330, 262, 196].forEach((f, i) => tone(f, 0.5, 'sine', 0.07, f * 0.98, i * 0.13));
  },
  deny() { tone(120, 0.09, 'square', 0.04, 90); },
};

// ---------------------------------------------------------------- player and state
const player = {
  pos: new THREE.Vector3(CX + 0.5, 0, CZ + 0.5),
  vel: new THREE.Vector3(),
  gravityDir: -1,   // -1 pulls down (topside), +1 pulls up (underside)
  onGround: false,
  coyote: 0,
  yaw: 0,
  pitch: -0.12,
  halfW: 0.3,
  halfH: 0.85,
  flipCooldown: 0,
  walkPhase: 0,
};

const state = {
  mode: 'title',           // title | play | paused | won | failed
  shards: 0,
  elapsed: 0,
  crumbleTimer: 30,
  crumbleCycles: 0,
  crumbleActive: true,
  bridgeBuilt: false,
  inventory: Object.assign({}, START_KIT),
  slot: 0,
  bestTime: 0,
  toastTimer: 0,
  shake: 0,
  started: false,
};

let bridgeCells = [];
let bridgeBuilt = false;

// ---------------------------------------------------------------- collision + physics
function playerCollides(px, py, pz) {
  const hw = player.halfW, hh = player.halfH;
  const x0 = Math.floor(px - hw + 0.001), x1 = Math.floor(px + hw - 0.001);
  const y0 = Math.floor(py - hh + 0.001), y1 = Math.floor(py + hh - 0.001);
  const z0 = Math.floor(pz - hw + 0.001), z1 = Math.floor(pz + hw - 0.001);
  for (let x = x0; x <= x1; x++) {
    for (let y = y0; y <= y1; y++) {
      for (let z = z0; z <= z1; z++) {
        if (SOLID[getBlock(x, y, z)]) return true;
      }
    }
  }
  return false;
}

function moveAxis(axis, delta) {
  if (!delta) return false;
  const steps = Math.max(1, Math.ceil(Math.abs(delta) / 0.12));
  const step = delta / steps;
  let blocked = false;
  for (let i = 0; i < steps; i++) {
    player.pos[axis] += step;
    if (playerCollides(player.pos.x, player.pos.y, player.pos.z)) {
      player.pos[axis] -= step;
      blocked = true;
      break;
    }
  }
  return blocked;
}

function updatePlayer(dt) {
  const up = -player.gravityDir;
  player.flipCooldown = Math.max(0, player.flipCooldown - dt);

  // Horizontal wish direction from the facts of yaw, not the camera roll.
  const fx = -Math.sin(player.yaw), fz = -Math.cos(player.yaw);
  const rx = Math.cos(player.yaw), rz = -Math.sin(player.yaw);
  let mx = 0, mz = 0;
  // On the underside the camera is rolled 180°, so screen-right is world-left:
  // mirror strafing there or A/D would move the wrong way on screen.
  const strafe = player.gravityDir === 1 ? -1 : 1;
  if (keys.has('KeyW')) { mx += fx; mz += fz; }
  if (keys.has('KeyS')) { mx -= fx; mz -= fz; }
  if (keys.has('KeyD')) { mx += rx * strafe; mz += rz * strafe; }
  if (keys.has('KeyA')) { mx -= rx * strafe; mz -= rz * strafe; }
  const len = Math.hypot(mx, mz);
  if (len > 1e-4) { mx /= len; mz /= len; }
  const sprint = keys.has('ShiftLeft') || keys.has('ShiftRight');
  const speed = 5.4 * (sprint ? 1.55 : 1);
  const accel = player.onGround ? 16 : 7;

  player.vel.x = lerp(player.vel.x, mx * speed, clamp(accel * dt, 0, 1));
  player.vel.z = lerp(player.vel.z, mz * speed, clamp(accel * dt, 0, 1));

  // Jump away from whichever side of the isle you are standing on.
  if (keys.has('Space') && (player.onGround || player.coyote > 0)) {
    player.vel.y = up * 8.6 + player.gravityDir * 0.0;
    player.onGround = false;
    player.coyote = 0;
    sfx.jump();
  }

  player.vel.y += player.gravityDir * 27 * dt;
  player.vel.y = clamp(player.vel.y, -32, 32);

  player.coyote = Math.max(0, player.coyote - dt);
  const wasGround = player.onGround;
  player.onGround = false;

  const hitY = moveAxis('y', player.vel.y * dt);
  if (hitY) {
    if (player.vel.y * player.gravityDir < 0) player.onGround = true;
    player.vel.y = 0;
  }

  const hitX = moveAxis('x', player.vel.x * dt);
  if (hitX) {
    // Step up one block if the ground allows it (also works on the underside).
    const savedY = player.pos.y;
    player.pos.y += up * 1.05;
    if (playerCollides(player.pos.x, player.pos.y, player.pos.z) || moveAxis('x', player.vel.x * dt)) {
      player.pos.y = savedY;
      player.vel.x = 0;
    }
  }
  const hitZ = moveAxis('z', player.vel.z * dt);
  if (hitZ) {
    const savedY = player.pos.y;
    player.pos.y += up * 1.05;
    if (playerCollides(player.pos.x, player.pos.y, player.pos.z) || moveAxis('z', player.vel.z * dt)) {
      player.pos.y = savedY;
      player.vel.z = 0;
    }
  }

  // Ground probe keeps coyote time honest on the underside and the crown.
  if (!player.onGround) {
    const probe = 0.08;
    if (playerCollides(player.pos.x, player.pos.y + player.gravityDir * probe, player.pos.z)) {
      player.onGround = true;
    }
  }

  player.coyote = player.onGround ? 0.11 : Math.max(0, player.coyote - dt);

  if (Math.abs(player.vel.x) + Math.abs(player.vel.z) > 0.4 && player.onGround) {
    player.walkPhase += dt * 9;
  } else {
    player.walkPhase = 0;
  }

  // Out of the world: the sky keeps you, and the run is over.
  if (player.pos.y < -30 || player.pos.y > 92) failRun();
}

// ---------------------------------------------------------------- interaction (mining / placing)
function raycastVoxel(origin, dir, maxDist) {
  let x = Math.floor(origin.x), y = Math.floor(origin.y), z = Math.floor(origin.z);
  const stepX = dir.x > 0 ? 1 : -1;
  const stepY = dir.y > 0 ? 1 : -1;
  const stepZ = dir.z > 0 ? 1 : -1;
  const tDeltaX = dir.x === 0 ? Infinity : Math.abs(1 / dir.x);
  const tDeltaY = dir.y === 0 ? Infinity : Math.abs(1 / dir.y);
  const tDeltaZ = dir.z === 0 ? Infinity : Math.abs(1 / dir.z);
  let tMaxX = dir.x === 0 ? Infinity : (dir.x > 0 ? x + 1 - origin.x : origin.x - x) * tDeltaX;
  let tMaxY = dir.y === 0 ? Infinity : (dir.y > 0 ? y + 1 - origin.y : origin.y - y) * tDeltaY;
  let tMaxZ = dir.z === 0 ? Infinity : (dir.z > 0 ? z + 1 - origin.z : origin.z - z) * tDeltaZ;
  let normal = [0, 0, 0];
  let t = 0;

  for (let i = 0; i < 256; i++) {
    if (SOLID[getBlock(x, y, z)]) return { x, y, z, normal };
    if (tMaxX < tMaxY && tMaxX < tMaxZ) { x += stepX; t = tMaxX; tMaxX += tDeltaX; normal = [-stepX, 0, 0]; }
    else if (tMaxY < tMaxZ) { y += stepY; t = tMaxY; tMaxY += tDeltaY; normal = [0, -stepY, 0]; }
    else { z += stepZ; t = tMaxZ; tMaxZ += tDeltaZ; normal = [0, 0, -stepZ]; }
    if (t > maxDist) break;
  }
  return null;
}

const aimDir = new THREE.Vector3();
const aimOrigin = new THREE.Vector3();

function currentTarget() {
  camera.getWorldPosition(aimOrigin);
  camera.getWorldDirection(aimDir);
  return raycastVoxel(aimOrigin, aimDir, 6.2);
}

const highlight = new THREE.LineSegments(
  new THREE.EdgesGeometry(new THREE.BoxGeometry(1.004, 1.004, 1.004)),
  new THREE.LineBasicMaterial({ color: 0xa8f8ff, transparent: true, opacity: 0.95 }),
);
highlight.visible = false;
scene.add(highlight);

function blockOverlapsPlayer(bx, by, bz) {
  const hw = player.halfW, hh = player.halfH;
  return (
    bx + 1 > player.pos.x - hw && bx < player.pos.x + hw &&
    by + 1 > player.pos.y - hh && by < player.pos.y + hh &&
    bz + 1 > player.pos.z - hw && bz < player.pos.z + hw
  );
}

function selectedBlock() { return PALETTE[state.slot]; }

function mineTarget() {
  if (state.mode !== 'play') return false;
  const target = currentTarget();
  if (!target) return false;
  const id = getBlock(target.x, target.y, target.z);
  if (id === GOLDSTONE || id === BRIDGE) {
    player.shake = Math.min(0.3, player.shake + 0.1);
    sfx.deny();
    toast('Sunstone holds. Only the isle own rock gives way.');
    return false;
  }
  if (id === BEDROCK) {
    sfx.deny();
    toast('Deepstone is too dense to break.');
    return false;
  }
  return breakBlock(target.x, target.y, target.z, true);
}

function breakBlock(x, y, z, byPlayer) {
  const id = getBlock(x, y, z);
  if (id === AIR) return false;
  setRaw(x, y, z, AIR);
  markDirty(x, z);
  flushDirty();

  if (id === SHARD) {
    state.shards++;
    sfx.shard();
    burstBlock(x, y, z, SHARD, 22, 4);
    removeShardSpriteAt(x, y, z);
    if (state.shards >= MAX_SHARDS && !bridgeBuilt) {
      buildBridge();
    } else {
      toast(`Sky Shard claimed — ${state.shards} of ${MAX_SHARDS}`);
    }
    updateHud(true);
  } else if (id === EMBER || id === FROST) {
    state.inventory[STONE] = (state.inventory[STONE] || 0) + 2;
    sfx.ore();
    burstBlock(x, y, z, id, 14, 3);
    toast(id === EMBER ? 'Ember ore — +2 Ridgestone' : 'Frost ore — +2 Ridgestone');
    updateHud(true);
  } else {
    if (id === GRASS || id === DIRT || id === STONE || id === LOG) {
      state.inventory[id] = (state.inventory[id] || 0) + 1;
    }
    if (byPlayer) {
      sfx.mine();
      burstBlock(x, y, z, id, 9, 2.4);
    }
    updateHud(true);
  }
  // If the block we broke was the last support of a shard hanging below, drop it.
  return true;
}

function placeSelected() {
  if (state.mode !== 'play') return false;
  const target = currentTarget();
  if (!target) return false;
  const id = selectedBlock();
  if ((state.inventory[id] || 0) <= 0) {
    sfx.deny();
    toast(`No ${DEFS[id].name} left — mine more.`);
    return false;
  }
  const px = target.x + target.normal[0];
  const py = target.y + target.normal[1];
  const pz = target.z + target.normal[2];
  if (!inBounds(px, py, pz) || getBlock(px, py, pz) !== AIR) return false;
  if (blockOverlapsPlayer(px, py, pz)) {
    sfx.deny();
    toast('Too close to build there.');
    return false;
  }
  setRaw(px, py, pz, id);
  markDirty(px, pz);
  flushDirty();
  state.inventory[id]--;
  sfx.place();
  burstBlock(px, py, pz, id, 5, 1.4);
  updateHud(true);
  return true;
}

function removeShardSpriteAt(x, y, z) {
  for (let i = shardSprites.length - 1; i >= 0; i--) {
    const s = shardSprites[i];
    if (s.userData.cellX === x && s.userData.cellZ === z && s.userData.cellY === y) {
      scene.remove(s);
      shardSprites.splice(i, 1);
      return;
    }
  }
}

// ---------------------------------------------------------------- gravity flip
function findSupportColumn(x, z) {
  const bx = Math.floor(x), bz = Math.floor(z);
  let best = null;
  let bestDist = Infinity;
  for (let r = 0; r <= 4; r++) {
    for (let dx = -r; dx <= r; dx++) {
      for (let dz = -r; dz <= r; dz++) {
        if (r > 0 && Math.abs(dx) !== r && Math.abs(dz) !== r) continue;
        const cx = bx + dx, cz = bz + dz;
        const top = topSolidAt(cx, cz);
        if (top < 0) continue;
        const dist = Math.hypot(cx + 0.5 - x, cz + 0.5 - z);
        if (dist < bestDist) {
          bestDist = dist;
          best = { x: cx, z: cz, top, bottom: bottomSolidAt(cx, cz) };
        }
      }
    }
    if (best) break;
  }
  return best;
}

function flipGravity() {
  if (state.mode !== 'play' || player.flipCooldown > 0) return false;
  const col = findSupportColumn(player.pos.x, player.pos.z);
  if (!col) {
    sfx.deny();
    toast('Nothing above or below to hold you.');
    return false;
  }
  const previous = player.gravityDir;
  player.gravityDir = player.gravityDir === -1 ? 1 : -1;
  player.vel.set(0, 0, 0);
  player.onGround = false;
  player.flipCooldown = 0.55;

  if (player.gravityDir === 1) {
    // Falling up: settle just beneath the lowest rock of this column.
    player.pos.x = col.x + 0.5;
    player.pos.z = col.z + 0.5;
    player.pos.y = col.bottom - player.halfH - 0.03;
  } else {
    player.pos.x = col.x + 0.5;
    player.pos.z = col.z + 0.5;
    player.pos.y = col.top + 1 + player.halfH + 0.03;
  }

  // Push out of anything solid (the column can be a tree or a shard).
  let guard = 0;
  while (playerCollides(player.pos.x, player.pos.y, player.pos.z) && guard++ < 12) {
    player.pos.y += (player.gravityDir === 1 ? -1 : 1) * 0.2;
  }

  sfx.flip();
  player.shake = 0.5;
  flashScreen();
  burstBlock(Math.floor(player.pos.x), Math.floor(player.pos.y), Math.floor(player.pos.z), SHARD, 26, 6);
  toast(player.gravityDir === 1 ? 'Gravity flipped — you walk the underside now.' : 'Gravity restored — back on the crown.');
  updateHud(true);
  return previous !== player.gravityDir;
}

// ---------------------------------------------------------------- crumble
function collectColumns() {
  const set = new Set();
  for (let x = 0; x < W; x++) {
    for (let z = 0; z < D; z++) {
      if (columnHasSolid(x, z)) set.add(x + ',' + z);
    }
  }
  return set;
}

function crumbleEdge() {
  if (!state.crumbleActive) return;
  const cols = collectColumns();
  if (cols.size < 430) {
    state.crumbleActive = false;
    toast('The isle has settled. Its rim will fall no further.');
    updateHud(true);
    return;
  }

  const remove = [];
  for (const key of cols) {
    const [x, z] = key.split(',').map(Number);
    let exposed = false;
    for (const [dx, dz] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) {
      if (!cols.has((x + dx) + ',' + (z + dz))) { exposed = true; break; }
    }
    if (exposed) remove.push({ x, z });
  }
  if (remove.length < 12) {
    state.crumbleActive = false;
    toast('The isle has settled. Its rim will fall no further.');
    return;
  }

  const debris = [];
  let removedCount = 0;
  for (const col of remove) {
    for (let y = 0; y < H; y++) {
      const id = getBlock(col.x, y, col.z);
      if (id === AIR) continue;
      if (id === GOLDSTONE || id === BRIDGE || id === SHARD) continue;
      if (debris.length < 150) debris.push({ x: col.x, y, z: col.z, id });
      setRaw(col.x, y, col.z, AIR);
      removedCount++;
    }
    markDirty(col.x, col.z);
  }

  if (removedCount === 0) {
    state.crumbleActive = false;
    return;
  }

  // The ledge falls away in slow chunks.
  for (const d of debris) {
    spawnParticle(
      d.x + 0.5, d.y + 0.5, d.z + 0.5,
      (Math.random() - 0.5) * 2.2, (Math.random() - 0.3) * 2.5, (Math.random() - 0.5) * 2.2,
      0.75 + Math.random() * 0.35, 1.4 + Math.random() * 1.6,
      BLOCK_TINT[d.id] || 0x8d939e, 2.4,
    );
  }

  state.crumbleCycles++;
  player.shake = 0.85;
  sfx.crumble();
  toast(`EDGE COLLAPSE ${state.crumbleCycles} — ${removedCount} blocks fall away.`);
  flushDirty();
  updateHud(true);

  if (state.crumbleCycles >= 8) {
    state.crumbleActive = false;
  }
}

// ---------------------------------------------------------------- sun bridge + win
function buildBridge() {
  bridgeBuilt = true;
  state.bridgeBuilt = true;
  bridgeCells = [];

  // Find the isle's current northern rim along the bridge lane. Scan only the
  // main isle's band of z, never the golden isle that sits further north.
  let edgeZ = null;
  const minZ = Math.round(CZ - ISLE_R);
  for (let x = Math.round(CX) - 1; x <= Math.round(CX) + 1; x++) {
    for (let z = minZ; z < CZ; z++) {
      if (columnHasSolid(x, z)) { edgeZ = edgeZ === null ? z : Math.min(edgeZ, z); break; }
    }
  }
  if (edgeZ === null) edgeZ = Math.round(CZ - ISLE_R * 0.6);

  const nearGold = Math.round(GOLD.z + 2);
  const startZ = edgeZ - 1;

  // The rim is not level, so a fixed deck height would leave the bridge floating
  // above the isle and unreachable. Start the deck flush with the isle surface at
  // its near end and climb at most one block per step to the golden crown.
  const laneX = Math.round(CX);
  let edgeTop = BRIDGE_Y;
  for (let z = startZ + 1; z <= startZ + 4; z++) {
    const top = topSolidAt(laneX, z);
    if (top >= 0) { edgeTop = top; break; }
  }
  let deckY = edgeTop;
  for (let z = startZ; z >= nearGold; z--) {
    const t = (startZ - z) / Math.max(1, startZ - nearGold);
    deckY = Math.min(Math.round(lerp(edgeTop, GOLD.top, t)), deckY + 1);
    for (let dx = -1; dx <= 1; dx++) {
      const x = laneX + dx;
      if (!inBounds(x, deckY, z)) continue;
      if (getBlock(x, deckY, z) === AIR) {
        setRaw(x, deckY, z, BRIDGE);
        bridgeCells.push({ x, y: deckY, z });
        markDirty(x, z);
      }
    }
  }
  flushDirty();
  sfx.bridge();
  player.shake = 0.4;
  flashScreen();
  toast('THE SUN-BRIDGE RISES — cross north to the golden isle.');
  updateHud(true);
}

function checkWin() {
  if (state.mode !== 'play' || player.gravityDir !== -1) return;
  const dx = player.pos.x - (GOLD.x + 0.5);
  const dz = player.pos.z - (GOLD.z + 0.5);
  if (Math.hypot(dx, dz) < GOLD.r + 0.4 && player.pos.y > GOLD.top && player.pos.y < GOLD.top + 3 && player.onGround) {
    winRun();
  }
}

function winRun() {
  if (state.mode === 'won') return;
  state.mode = 'won';
  state.elapsed = state.elapsed;
  if (!state.bestTime || state.elapsed < state.bestTime) state.bestTime = state.elapsed;
  try { localStorage.setItem('skyflip-best', String(state.bestTime)); } catch { /* ignore */ }
  sfx.win();
  exitPointerLock();
  showOverlay('won');
}

function failRun() {
  if (state.mode !== 'play') return;
  state.mode = 'failed';
  sfx.fail();
  exitPointerLock();
  showOverlay('failed');
}

function restartRun() {
  generateWorld((Math.random() * 1e9) | 0);
  clearShardSprites();
  for (const cell of shardCells) addShardSprite(cell);
  rebuildAllChunks();
  resetPlayer();
  state.shards = 0;
  state.elapsed = 0;
  state.crumbleTimer = 30;
  state.crumbleCycles = 0;
  state.crumbleActive = true;
  state.bridgeBuilt = false;
  bridgeBuilt = false;
  bridgeCells = [];
  state.inventory = Object.assign({}, START_KIT);
  state.slot = 0;
  state.mode = 'play';
  state.started = true;
  particles.length = 0;
  updateHud(true);
  hideOverlay();
  requestLock();
}

// ---------------------------------------------------------------- player reset
function resetPlayer() {
  // Spawn toward the south of the isle, facing north toward the golden isle.
  const spawnZ = Math.floor(CZ + 12);
  const top = topSolidAt(Math.floor(CX), spawnZ);
  player.pos.set(CX + 0.5, (top >= 0 ? top + 1 : ISLE_TOP + 1) + player.halfH + 0.02, spawnZ + 0.5);
  player.vel.set(0, 0, 0);
  player.gravityDir = -1;
  player.onGround = false;
  player.yaw = 0;
  player.pitch = -0.1;
  player.flipCooldown = 0;
  player.shake = 0;
}

// ---------------------------------------------------------------- HUD and overlays
const el = {
  overlay: document.getElementById('overlay'),
  overlayCard: document.getElementById('overlay-card'),
  shardPips: document.getElementById('shard-pips'),
  shardNum: document.getElementById('shard-num'),
  gravityPill: document.getElementById('gravity-pill'),
  crumbleTime: document.getElementById('crumble-time'),
  crumbleBar: document.getElementById('crumble-bar'),
  crumbleSub: document.getElementById('crumble-sub'),
  crumbleLabel: document.getElementById('crumble-label'),
  timerline: document.getElementById('timerline'),
  toast: document.getElementById('toast'),
  flash: document.getElementById('flash'),
};

for (let i = 0; i < MAX_SHARDS; i++) {
  const pip = document.createElement('span');
  pip.className = 'pip';
  el.shardPips.appendChild(pip);
}

function formatTime(seconds) {
  const total = Math.max(0, seconds);
  const m = Math.floor(total / 60);
  const s = Math.floor(total % 60);
  return `${String(m).padStart(2, '0')}:${String(s).padStart(2, '0')}`;
}
function formatTimePrecise(seconds) {
  const total = Math.max(0, seconds);
  const m = Math.floor(total / 60);
  const s = total - m * 60;
  return `${String(m).padStart(2, '0')}:${s.toFixed(2).padStart(5, '0')}`;
}

function updateHud(force) {
  const pips = el.shardPips.children;
  for (let i = 0; i < pips.length; i++) {
    pips[i].className = i < state.shards ? 'pip on' : 'pip';
  }
  el.shardNum.textContent = `${state.shards} / ${MAX_SHARDS}`;
  el.gravityPill.textContent = player.gravityDir === 1 ? 'UNDERSIDE' : 'TOPSIDE';
  el.gravityPill.className = player.gravityDir === 1 ? 'flipped' : '';

  if (state.crumbleActive) {
    const t = Math.max(0, state.crumbleTimer);
    el.crumbleLabel.textContent = 'EDGE COLLAPSE';
    el.crumbleTime.textContent = `0:${String(Math.ceil(t)).padStart(2, '0')}`;
    el.crumbleTime.className = t <= 8 ? 'urgent' : '';
    el.crumbleBar.style.width = `${(t / 30) * 100}%`;
    el.crumbleSub.textContent = state.crumbleCycles === 0 ? 'outer ring falls' : `ring ${state.crumbleCycles} fell · next ring`;
  } else {
    el.crumbleLabel.textContent = 'ISLE SETTLED';
    el.crumbleTime.textContent = '—';
    el.crumbleTime.className = '';
    el.crumbleBar.style.width = '0%';
    el.crumbleSub.textContent = 'no more rings fall';
  }

  for (let i = 0; i < PALETTE.length; i++) {
    const id = PALETTE[i];
    document.getElementById('slot' + i).className = 'slot' + (state.slot === i ? ' sel' : '');
    document.getElementById('count' + i).textContent = String(state.inventory[id] || 0);
  }
  el.timerline.textContent = formatTime(state.elapsed);
}

function setupPaletteIcons() {
  for (let i = 0; i < PALETTE.length; i++) {
    const id = PALETTE[i];
    const tile = atlasTiles[DEFS[id].tiles.side];
    const c = document.createElement('canvas');
    c.width = 32; c.height = 32;
    const g = c.getContext('2d');
    g.imageSmoothingEnabled = false;
    g.drawImage(tile, 0, 0, 16, 16, 0, 0, 32, 32);
    document.getElementById('icon' + i).src = c.toDataURL();
  }
}

let toastHideAt = 0;
function toast(message) {
  el.toast.textContent = message;
  el.toast.classList.add('show');
  toastHideAt = performance.now() + 2600;
}

function flashScreen() {
  el.flash.classList.add('on');
  setTimeout(() => el.flash.classList.remove('on'), 70);
}

function showOverlay(kind) {
  let html = '';
  if (kind === 'title') {
    html = `
      <div class="kicker">A two-sided voxel sandbox</div>
      <h2>SKYFLIP <span class="thin">ISLE</span></h2>
      <p class="lede">An isle floats in the dusk, and its rim is breaking away. Gather the <b>eight Sky Shards</b> that grow on its belly — flip gravity to walk the underside — then cross the sun-bridge to the golden isle before the edges are gone.</p>
      <div class="keygrid">
        <div><kbd>W A S D</kbd> walk</div>
        <div><kbd>Mouse</kbd> look</div>
        <div><kbd>Space</kbd> jump</div>
        <div><kbd>LMB</kbd> mine block</div>
        <div><kbd>RMB</kbd> place block</div>
        <div><kbd>1–4</kbd> pick block</div>
        <div><kbd>F</kbd> flip gravity</div>
        <div><kbd>Esc</kbd> pause</div>
      </div>
      <button id="btn-go">ENTER THE ISLE</button>
      <p class="hint">Headphones help. Click the isle to lock the cursor.</p>`;
  } else if (kind === 'paused') {
    html = `
      <div class="kicker">CURSOR RELEASED</div>
      <h2>PAUSED</h2>
      <p class="lede">The isle waits. The countdown does not.</p>
      <div class="statrow">
        <div class="stat"><div class="v">${state.shards} / ${MAX_SHARDS}</div><div class="k">Shards</div></div>
        <div class="stat"><div class="v">${formatTime(state.elapsed)}</div><div class="k">Time</div></div>
        <div class="stat"><div class="v">${state.crumbleActive ? Math.ceil(state.crumbleTimer) + 's' : '—'}</div><div class="k">Next fall</div></div>
      </div>
      <button id="btn-go">RESUME</button>
      <p class="hint">Press Esc again after resuming to release the cursor.</p>`;
  } else if (kind === 'won') {
    html = `
      <div class="kicker win-tag">THE SUN ISLE IS YOURS</div>
      <h2>ISLE CLAIMED</h2>
      <p class="lede">You walked both faces of the isle, tore its shards from the dark, and crossed as the rim fell away. The sunstone crown is warm underfoot.</p>
      <div class="statrow">
        <div class="stat"><div class="v">${formatTimePrecise(state.elapsed)}</div><div class="k">Your time</div></div>
        <div class="stat"><div class="v">${state.bestTime ? formatTimePrecise(state.bestTime) : '—'}</div><div class="k">Best</div></div>
        <div class="stat"><div class="v">${state.shards} / ${MAX_SHARDS}</div><div class="k">Shards</div></div>
      </div>
      <button id="btn-restart">FLIP AGAIN</button>
      <p class="hint">A fresh isle is generated each run.</p>`;
  } else {
    html = `
      <div class="kicker fail-tag">THE SKY KEEPS YOU</div>
      <h2>SWALLOWED BY THE SKY</h2>
      <p class="lede">You stepped off the isle and there was nothing to catch you. The shards are still down there.</p>
      <div class="statrow">
        <div class="stat"><div class="v">${state.shards} / ${MAX_SHARDS}</div><div class="k">Shards</div></div>
        <div class="stat"><div class="v">${formatTime(state.elapsed)}</div><div class="k">Time</div></div>
      </div>
      <button id="btn-restart">TRY AGAIN</button>
      <p class="hint">Tip: press F to fall up onto the underside and mine there.</p>`;
  }
  el.overlayCard.innerHTML = html;
  el.overlay.classList.add('show');
  const go = document.getElementById('btn-go');
  if (go) go.addEventListener('click', () => (kind === 'title' ? startRun() : resumeRun()));
  const restart = document.getElementById('btn-restart');
  if (restart) restart.addEventListener('click', restartRun);
}

function hideOverlay() {
  el.overlay.classList.remove('show');
}

function startRun() {
  ensureAudio();
  state.mode = 'play';
  state.started = true;
  hideOverlay();
  document.body.classList.add('playing');
  requestLock();
  updateHud(true);
}

function resumeRun() {
  ensureAudio();
  state.mode = 'play';
  hideOverlay();
  requestLock();
}

function pauseRun() {
  if (state.mode !== 'play') return;
  state.mode = 'paused';
  showOverlay('paused');
}

// ---------------------------------------------------------------- input
const keys = new Set();
let ignoreLockLossUntil = 0;

function requestLock() {
  ignoreLockLossUntil = performance.now() + 700;
  if (!canvas.requestPointerLock) return;
  try {
    const result = canvas.requestPointerLock();
    if (result && typeof result.catch === 'function') result.catch(() => {});
  } catch { /* headless or unsupported */ }
}

function exitPointerLock() {
  if (document.pointerLockElement && document.exitPointerLock) {
    try { document.exitPointerLock(); } catch { /* ignore */ }
  }
}

window.addEventListener('keydown', (e) => {
  if (['ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight', 'Space', 'Tab'].includes(e.code)) e.preventDefault();
  if (e.repeat) {
    keys.add(e.code);
    return;
  }
  keys.add(e.code);
  if (state.mode === 'play') {
    if (e.code === 'Digit1' || e.code === 'Digit2' || e.code === 'Digit3' || e.code === 'Digit4') {
      state.slot = Number(e.code.slice(5)) - 1;
      updateHud(true);
      tone(520 + state.slot * 60, 0.06, 'sine', 0.03);
    } else if (e.code === 'KeyF') {
      flipGravity();
    }
  }
  if (e.code === 'Escape' && state.mode === 'play') pauseRun();
  if (e.code === 'KeyR' && (state.mode === 'won' || state.mode === 'failed')) restartRun();
  if (e.code === 'Enter' && state.mode === 'title') startRun();
});

window.addEventListener('keyup', (e) => keys.delete(e.code));
window.addEventListener('blur', () => keys.clear());

window.addEventListener('mousemove', (e) => {
  if (state.mode !== 'play') return;
  const locked = document.pointerLockElement === canvas;
  if (!locked && !inputOverride) return;
  const sens = 0.0022;
  // Rolled 180° on the underside, so horizontal look is mirrored to stay natural.
  player.yaw -= e.movementX * sens * (player.gravityDir === 1 ? -1 : 1);
  player.pitch = clamp(player.pitch - e.movementY * sens, -1.48, 1.48);
});

window.addEventListener('mousedown', (e) => {
  if (state.mode !== 'play') return;
  ensureAudio();
  const locked = document.pointerLockElement === canvas;
  if (!locked && !inputOverride) {
    requestLock();
    return;
  }
  if (e.button === 0) mineTarget();
  else if (e.button === 2) placeSelected();
});

window.addEventListener('contextmenu', (e) => e.preventDefault());

document.addEventListener('pointerlockchange', () => {
  if (state.mode !== 'play') return;
  if (document.pointerLockElement !== canvas && performance.now() > ignoreLockLossUntil) {
    pauseRun();
  }
});

document.addEventListener('visibilitychange', () => {
  if (document.hidden && state.mode === 'play') pauseRun();
});

// Mouse-look and clicking without pointer lock, for automated checks only.
let inputOverride = false;

// ---------------------------------------------------------------- camera
const camEuler = new THREE.Euler(0, 0, 0, 'YXZ');
function updateCamera(dt) {
  const up = -player.gravityDir;
  const bob = state.mode === 'play' && player.onGround ? Math.sin(player.walkPhase) * 0.035 : 0;
  player.shake = Math.max(0, player.shake - dt * 1.9);
  const shake = player.shake * player.shake;
  camera.position.set(
    player.pos.x + (Math.random() - 0.5) * shake * 0.3,
    player.pos.y + up * 0.64 + bob + (Math.random() - 0.5) * shake * 0.3,
    player.pos.z + (Math.random() - 0.5) * shake * 0.3,
  );
  camEuler.set(
    player.pitch * (player.gravityDir === 1 ? -1 : 1),
    player.yaw,
    player.gravityDir === 1 ? Math.PI : 0,
  );
  camera.quaternion.setFromEuler(camEuler);
}

// ---------------------------------------------------------------- main loop
let lastFrame = performance.now();
let hudAccum = 0;
let renderOff = false;
const frameDurations = [];

function frame(now) {
  requestAnimationFrame(frame);
  const frameStart = performance.now();
  const rawDt = (now - lastFrame) / 1000;
  lastFrame = now;
  const dt = clamp(rawDt, 0, 0.05);

  if (state.mode === 'play') {
    state.elapsed += dt;
    updatePlayer(dt);
    if (state.crumbleActive) {
      state.crumbleTimer -= dt;
      if (state.crumbleTimer <= 0) {
        state.crumbleTimer += 30;
        crumbleEdge();
      }
    }
    checkWin();

    const target = currentTarget();
    if (target) {
      highlight.visible = true;
      highlight.position.set(target.x + 0.5, target.y + 0.5, target.z + 0.5);
    } else {
      highlight.visible = false;
    }
  } else {
    highlight.visible = false;
  }

  // Sparkle the shard beacons and the golden crown.
  const t = now / 1000;
  for (const s of shardSprites) {
    s.position.y = s.userData.baseY + Math.sin(t * 1.6 + s.userData.phase) * 0.14;
    const pulse = 0.78 + Math.sin(t * 2.4 + s.userData.phase) * 0.16;
    s.material.opacity = pulse;
    s.scale.setScalar(2.3 + Math.sin(t * 2.4 + s.userData.phase) * 0.35);
  }
  if (goldenBeacon) {
    goldenBeacon.material.opacity = 0.66 + Math.sin(t * 1.3) * 0.16;
    goldenBeacon.scale.setScalar(15 + Math.sin(t * 1.3) * 2);
  }

  cloudGroup.children.forEach((c, i) => {
    c.position.x += Math.sin(t * 0.05 + i) * 0.004 + 0.006;
    if (c.position.x > CX + 220) c.position.x -= 440;
  });

  updateParticles(dt);
  updateCamera(dt);
  if (!renderOff) renderer.render(scene, camera);

  hudAccum += rawDt;
  if (hudAccum > 0.1) {
    hudAccum = 0;
    if (state.mode === 'play' || state.mode === 'paused') updateHud();
  }
  if (toastHideAt && now > toastHideAt) {
    el.toast.classList.remove('show');
    toastHideAt = 0;
  }
  frameDurations.push(performance.now() - frameStart);
  if (frameDurations.length > 40) frameDurations.shift();
}

// ---------------------------------------------------------------- boot
function boot() {
  const params = new URLSearchParams(window.location.search);
  const seedParam = Number.parseInt(params.get('seed') || '', 10);
  const seed = Number.isFinite(seedParam) ? seedParam : 1337 + ((Math.random() * 100000) | 0);
  if (window.__skyflipSeed !== undefined) {
    generateWorld(window.__skyflipSeed);
  } else {
    generateWorld(seed);
  }
  clearShardSprites();
  for (const cell of shardCells) addShardSprite(cell);
  rebuildAllChunks();
  setupPaletteIcons();
  resetPlayer();
  try {
    const best = Number.parseFloat(localStorage.getItem('skyflip-best') || '0');
    if (best > 0) state.bestTime = best;
  } catch { /* ignore */ }
  updateHud(true);
  showOverlay('title');
  window.addEventListener('resize', () => {
    camera.aspect = window.innerWidth / window.innerHeight;
    camera.updateProjectionMatrix();
    renderer.setSize(window.innerWidth, window.innerHeight, false);
  });
  requestAnimationFrame(frame);
}

boot();

// ---------------------------------------------------------------- debug hooks
window.__skyflip = {
  get mode() { return state.mode; },
  get shards() { return state.shards; },
  get selected() { return DEFS[selectedBlock()].name; },
  get gravity() { return player.gravityDir; },
  get elapsed() { return state.elapsed; },
  get crumbleTimer() { return state.crumbleTimer; },
  get bridgeBuilt() { return bridgeBuilt; },
  pos() { return { x: player.pos.x, y: player.pos.y, z: player.pos.z }; },
  get onGround() { return player.onGround; },
  get yaw() { return player.yaw; },
  get pitch() { return player.pitch; },
  aimAt(x, y, z) {
    const eyeY = player.pos.y + (-player.gravityDir) * 0.64;
    const dx = x - player.pos.x, dy = y - eyeY, dz = z - player.pos.z;
    const horiz = Math.hypot(dx, dz);
    player.yaw = Math.atan2(-dx, -dz);
    const theta = Math.atan2(dy, horiz);
    player.pitch = player.gravityDir === 1 ? -theta : theta;
    updateCamera(0);
  },
  target() { return currentTarget(); },
  start() { startRun(); },
  reset() { restartRun(); },
  flip() { return flipGravity(); },
  mine() { return mineTarget(); },
  place() { return placeSelected(); },
  select(i) { state.slot = clamp(i, 0, 3); updateHud(true); },
  giveShards(n) {
    for (let i = 0; i < n; i++) {
      const cell = shardCells.find((c) => getBlock(c.x, c.y, c.z) === SHARD);
      if (!cell) break;
      breakBlock(cell.x, cell.y, cell.z, false);
      shardCells.splice(shardCells.indexOf(cell), 1);
    }
    return state.shards;
  },
  forceCrumble() { state.crumbleTimer = 0.0001; crumbleEdge(); return state.crumbleCycles; },
  shardTotal() { return shardCells.filter((c) => getBlock(c.x, c.y, c.z) === SHARD).length; },
  simulate(seconds) {
    const steps = Math.max(1, Math.round((seconds || 0.5) * 60));
    for (let i = 0; i < steps; i++) updatePlayer(1 / 60);
    updateCamera(0);
    return { pos: { x: player.pos.x, y: player.pos.y, z: player.pos.z }, onGround: player.onGround };
  },
  getBlock(x, y, z) { return getBlock(x, y, z); },
  setBlock(x, y, z, id) { setRaw(x, y, z, id); markDirty(x, z); flushDirty(); },
  findShard() { const c = shardCells.find((s) => getBlock(s.x, s.y, s.z) === SHARD); return c ? { x: c.x, y: c.y, z: c.z } : null; },
  teleport(x, y, z) { player.pos.set(x, y, z); player.vel.set(0, 0, 0); },
  look(yaw, pitch) { player.yaw = yaw; player.pitch = pitch; updateCamera(0); },
  setInputOverride(v) { inputOverride = !!v; },
  allowInput(v) { inputOverride = !!v; },
  forceMode(m) { state.mode = m; if (m === 'play') { hideOverlay(); document.body.classList.add('playing'); } },
  teleportToGold() {
    const rim = Math.round(GOLD.r * 0.55);
    player.pos.set(GOLD.x + 0.5, GOLD.top + 2.0, GOLD.z + rim + 0.5);
    player.vel.set(0, 0, 0);
    player.gravityDir = -1;
    updateCamera(0);
  },
  frameTimes() { return frameDurations.slice(); },
  stats() { return { calls: renderer.info.render.calls, triangles: renderer.info.render.triangles, chunks: chunkMeshes.size, particles: particles.length, size: [renderer.domElement.width, renderer.domElement.height] }; },
  renderOff(v) { renderOff = !!v; },
  hide(part, hidden) {
    const map = { terrain: chunkGroup, sky: skyDome, stars, clouds: cloudGroup, sun: sunSprite, particles: particleMesh };
    if (part === 'sprites') {
      shardSprites.forEach((s) => { s.visible = !hidden; });
      if (goldenBeacon) goldenBeacon.visible = !hidden;
      return true;
    }
    if (!map[part]) return false;
    map[part].visible = !hidden;
    return true;
  },
  bench(n) {
    const times = [];
    for (let i = 0; i < (n || 3); i++) {
      const t0 = performance.now();
      renderer.render(scene, camera);
      times.push(performance.now() - t0);
    }
    return times;
  },
  gotoShard() {
    const c = shardCells.find((s) => getBlock(s.x, s.y, s.z) === SHARD);
    if (!c) return null;
    const bottom = bottomSolidAt(c.x, c.z);
    player.gravityDir = 1;
    player.pos.set(c.x + 0.5, bottom - player.halfH - 0.05, c.z + 0.5);
    player.vel.set(0, 0, 0);
    this.aimAt(c.x + 0.5, c.y + 0.5, c.z + 0.5);
    return { x: c.x, y: c.y, z: c.z };
  },
};
