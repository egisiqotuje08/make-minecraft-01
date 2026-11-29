/* ============================================================================
   SKYFLIP ISLE — a floating voxel sandbox (round 4 build)
   Three.js r128 by itself, no build step and no network requests.

   The isle is a 48 x 48 slab of blocks hanging over a pastel sea. Eight Sky
   Shards sit in chambers hollowed out beneath it. F turns gravity upside
   down: the cloud deck becomes a floor and a player who steps off the rim
   falls upward into the cave system. The outer ring of the isle crumbles
   every 30 seconds; fall into the sea and the run is over.

   Sound is synthesised in audio.js. This file holds the world, the mesher,
   the player, the shard hunt, the crumbling rim and the render loop.
   ========================================================================== */
(function () {
  'use strict';

  const THREE = window.THREE;
  const $ = function (id) { return document.getElementById(id); };
  const Audio = window.SkyflipAudio;

  if (!THREE) {
    const box = $('errorBox');
    if (box) {
      box.classList.remove('hidden');
      const t = $('errorText');
      if (t) t.textContent = 'Three.js could not be loaded from game/vendor/three.min.js.';
    }
    return;
  }

  /* ------------------------------------------------------------------ *
   *  Tuning
   * ------------------------------------------------------------------ */
  const SIZE = 48;
  const HALF = SIZE / 2;
  const SEED = 20261129;

  const GRAVITY = 30;
  const WALK_SPEED = 5.4;
  const AIR_CONTROL = 24;
  const JUMP_SPEED = 8.7;
  const COYOTE_TIME = 0.14;
  const PLAYER_W = 0.34;
  const PLAYER_H = 1.72;
  const EYE_OFFSET = 0.66;
  const REACH = 6.5;

  const TOTAL_SHARDS = 8;
  const COLLAPSE_EVERY = 30;
  const MIN_RADIUS = 9.5;
  const SKY_FLOOR_Y = 62;

  const TYPES = { AIR: 0, MOSS: 1, SOIL: 2, ROCK: 3, TIMBER: 4, GOLD: 5 };
  const BLOCK_INFO = {
    1: { name: 'Moss',   top: 0x7cc857, side: 0x58a03f, bottom: 0x8a6b48, swatch: '#67b247', chip: 0x9ade6e },
    2: { name: 'Soil',   top: 0xab7d50, side: 0x8f6239, bottom: 0x7a5231, swatch: '#96673d', chip: 0xc08a58 },
    3: { name: 'Rock',   top: 0xb0bac3, side: 0x909aa4, bottom: 0x7b848d, swatch: '#98a2ac', chip: 0xc6d0d8 },
    4: { name: 'Timber', top: 0xcaa06b, side: 0x9d6d3c, bottom: 0xb68b58, swatch: '#a57642', chip: 0xe0b47c },
    5: { name: 'Gold',   top: 0xffd968, side: 0xf1b62d, bottom: 0xd69a1c, swatch: '#f4c33f', chip: 0xffe38c }
  };

  const GOLD_ISLE_X = 53;
  const GOLD_ISLE_Y = 5;
  const GOLD_ISLE_R = 8;
  const BRIDGE_TOP = 5;

  const clamp = function (v, a, b) { return v < a ? a : v > b ? b : v; };
  const lerp = function (a, b, t) { return a + (b - a) * t; };

  /* ------------------------------------------------------------------ *
   *  Small deterministic noise
   * ------------------------------------------------------------------ */
  function hash2(x, z) {
    let h = Math.imul(x | 0, 374761393) + Math.imul(z | 0, 668265263) + Math.imul(SEED, 1442695041);
    h = Math.imul(h ^ (h >>> 13), 1274126177);
    return ((h ^ (h >>> 16)) >>> 0) / 4294967296;
  }
  function fade(t) { return t * t * (3 - 2 * t); }
  function noise2(x, z) {
    const xi = Math.floor(x), zi = Math.floor(z);
    const xf = x - xi, zf = z - zi;
    const a = hash2(xi, zi), b = hash2(xi + 1, zi);
    const c = hash2(xi, zi + 1), d = hash2(xi + 1, zi + 1);
    const u = fade(xf), v = fade(zf);
    return (a * (1 - u) + b * u) * (1 - v) + (c * (1 - u) + d * u) * v;
  }
  function fbm2(x, z, octaves) {
    let sum = 0, amp = 0.5, freq = 1, norm = 0;
    for (let i = 0; i < octaves; i++) {
      sum += noise2(x * freq, z * freq) * amp;
      norm += amp;
      amp *= 0.5;
      freq *= 2.03;
    }
    return sum / norm;
  }

  /* ------------------------------------------------------------------ *
   *  Renderer and scene
   * ------------------------------------------------------------------ */
  const query = new URLSearchParams(window.location.search);
  const LITE = query.get('quality') === 'low' || query.get('lite') === '1';

  const canvas = $('scene');
  let renderer;
  try {
    renderer = new THREE.WebGLRenderer({ canvas: canvas, antialias: !LITE, powerPreference: 'high-performance' });
  } catch (err) {
    showFatal('WebGL could not start: ' + (err && err.message ? err.message : err));
    return;
  }

  renderer.setPixelRatio(LITE ? 1 : Math.min(window.devicePixelRatio || 1, 2));
  renderer.setSize(window.innerWidth, window.innerHeight, false);
  if ('outputEncoding' in renderer) renderer.outputEncoding = THREE.sRGBEncoding;
  renderer.shadowMap.enabled = false;

  const scene = new THREE.Scene();
  // Keep the isle crisp: fog only reaches it at the far horizon.
  scene.fog = new THREE.Fog(0xb9dcee, 170, 520);

  const camera = new THREE.PerspectiveCamera(74, window.innerWidth / window.innerHeight, 0.08, 900);
  camera.rotation.order = 'YXZ';

  /* --- sky dome --- */
  function makeSkyTexture() {
    const c = document.createElement('canvas');
    c.width = 8; c.height = 512;
    const ctx = c.getContext('2d');
    const g = ctx.createLinearGradient(0, 0, 0, 512);
    g.addColorStop(0.0, '#22608f');
    g.addColorStop(0.30, '#4f9ccb');
    g.addColorStop(0.56, '#8ecce8');
    g.addColorStop(0.78, '#cfe9f5');
    g.addColorStop(1.0, '#f2e9cf');
    ctx.fillStyle = g;
    ctx.fillRect(0, 0, 8, 512);
    const tex = new THREE.CanvasTexture(c);
    tex.magFilter = THREE.LinearFilter;
    tex.minFilter = THREE.LinearFilter;
    if ('encoding' in tex) tex.encoding = THREE.sRGBEncoding;
    return tex;
  }

  const sky = new THREE.Mesh(
    new THREE.SphereGeometry(540, 32, 20),
    new THREE.MeshBasicMaterial({ map: makeSkyTexture(), side: THREE.BackSide, depthWrite: false, fog: false })
  );
  scene.add(sky);

  /* --- sun + soft glow --- */
  const sunDir = new THREE.Vector3(0.44, 0.58, 0.34).normalize();
  const sun = new THREE.Mesh(
    new THREE.SphereGeometry(15, 20, 16),
    new THREE.MeshBasicMaterial({ color: 0xfff7dc, fog: false })
  );
  sun.position.copy(sunDir).multiplyScalar(400);
  scene.add(sun);

  function makeGlowTexture() {
    const c = document.createElement('canvas');
    c.width = c.height = 128;
    const ctx = c.getContext('2d');
    const g = ctx.createRadialGradient(64, 64, 3, 64, 64, 64);
    g.addColorStop(0.0, 'rgba(255,248,215,1)');
    g.addColorStop(0.26, 'rgba(255,232,160,0.55)');
    g.addColorStop(0.62, 'rgba(255,220,140,0.16)');
    g.addColorStop(1.0, 'rgba(255,220,140,0)');
    ctx.fillStyle = g;
    ctx.fillRect(0, 0, 128, 128);
    return new THREE.CanvasTexture(c);
  }
  const glowTex = makeGlowTexture();
  const sunGlow = new THREE.Sprite(new THREE.SpriteMaterial({
    map: glowTex, color: 0xfff0c0, blending: THREE.AdditiveBlending,
    depthWrite: false, depthTest: false, fog: false, transparent: true
  }));
  sunGlow.position.copy(sun.position);
  sunGlow.scale.setScalar(126);
  scene.add(sunGlow);

  /* --- light --- */
  const hemi = new THREE.HemisphereLight(0xd6efff, 0x46697e, 0.64);
  scene.add(hemi);
  const sunLight = new THREE.DirectionalLight(0xfff0c8, 1.22);
  sunLight.position.set(38, 58, 24);
  scene.add(sunLight);
  scene.add(sunLight.target);
  const seaFill = new THREE.DirectionalLight(0x8cc4e4, 0.38);
  seaFill.position.set(-16, -44, 20);
  scene.add(seaFill);

  /* --- sea, two tones --- */
  const sea = new THREE.Mesh(
    new THREE.PlaneGeometry(1000, 1000),
    new THREE.MeshLambertMaterial({ color: 0x2678a4, transparent: true, opacity: 0.96 })
  );
  sea.rotation.x = -Math.PI / 2;
  sea.position.y = -30;
  scene.add(sea);
  const seaDeep = new THREE.Mesh(
    new THREE.PlaneGeometry(1400, 1400),
    new THREE.MeshBasicMaterial({ color: 0x1b5d83 })
  );
  seaDeep.rotation.x = -Math.PI / 2;
  seaDeep.position.y = -31.4;
  scene.add(seaDeep);

  /* --- clouds --- */
  const cloudMat = new THREE.MeshLambertMaterial({ color: 0xffffff, transparent: true, opacity: 0.92, emissive: 0x9cbacf });
  const cloudBox = new THREE.BoxGeometry(1, 1, 1);
  const clouds = [];
  for (let i = 0; i < 22; i++) {
    const group = new THREE.Group();
    const puffs = 4 + Math.floor(hash2(i * 7 + 1, 3) * 4);
    for (let j = 0; j < puffs; j++) {
      const m = new THREE.Mesh(cloudBox, cloudMat);
      m.scale.set(
        7 + hash2(i * 31 + j, 11) * 13,
        3 + hash2(i * 17 + j, 23) * 3.6,
        6 + hash2(i * 41 + j, 31) * 11
      );
      m.position.set(
        (hash2(i * 13 + j, 41) - 0.5) * 24,
        (hash2(i * 19 + j, 53) - 0.5) * 5,
        (hash2(i * 29 + j, 61) - 0.5) * 17
      );
      group.add(m);
    }
    group.position.set(
      (hash2(i, 71) - 0.5) * 430,
      40 + hash2(i, 83) * 36,
      (hash2(i, 97) - 0.5) * 430
    );
    group.userData.speed = 0.5 + hash2(i, 101) * 0.9;
    scene.add(group);
    clouds.push(group);
  }

  /* --- golden motes drifting around the isle --- */
  function buildMotes() {
    const count = 140;
    const pos = new Float32Array(count * 3);
    for (let i = 0; i < count; i++) {
      const a = hash2(i * 3 + 1, 5) * Math.PI * 2;
      const r = 6 + hash2(i * 5 + 2, 9) * 28;
      pos[i * 3] = Math.cos(a) * r;
      pos[i * 3 + 1] = -16 + hash2(i * 7 + 3, 13) * 34;
      pos[i * 3 + 2] = Math.sin(a) * r;
    }
    const geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.BufferAttribute(pos, 3));
    const mat = new THREE.PointsMaterial({
      color: 0xffe7a6, size: 0.13, transparent: true, opacity: 0.55,
      sizeAttenuation: true, depthWrite: false
    });
    const points = new THREE.Points(geo, mat);
    points.frustumCulled = false;
    scene.add(points);
    return { points: points, geo: geo, base: pos.slice(0) };
  }
  const motes = buildMotes();

  /* ------------------------------------------------------------------ *
   *  Voxel store
   * ------------------------------------------------------------------ */
  const blocks = new Map();
  const byType = { 1: [], 2: [], 3: [], 4: [], 5: [] };
  function keyOf(x, y, z) { return ((x + 128) << 16) | ((y + 128) << 8) | (z + 128); }

  function getBlock(x, y, z) {
    const rec = blocks.get(keyOf(x, y, z));
    return rec && !rec.dead ? rec.t : 0;
  }
  function isSolid(x, y, z) { return getBlock(x, y, z) !== 0; }

  function addBlock(x, y, z, t) {
    if (y < -60 || y > 60) return null;
    const rec = blocks.get(keyOf(x, y, z));
    if (rec && !rec.dead) { rec.t = t; return rec; }
    const fresh = { x: x, y: y, z: z, t: t, dead: false };
    blocks.set(keyOf(x, y, z), fresh);
    if (!byType[t]) byType[t] = [];
    byType[t].push(fresh);
    return fresh;
  }
  function removeBlock(x, y, z) {
    const rec = blocks.get(keyOf(x, y, z));
    if (rec && !rec.dead) { rec.dead = true; return rec; }
    return null;
  }

  /* ------------------------------------------------------------------ *
   *  Terrain silhouettes
   * ------------------------------------------------------------------ */
  function topAt(x, z) {
    const px = x + 0.5, pz = z + 0.5;
    const r = Math.hypot(px, pz) / HALF;
    const sq = Math.max(Math.abs(px), Math.abs(pz)) / HALF;
    const edge = Math.max(r * 0.84, sq * 0.48);
    const n = fbm2(px * 0.072, pz * 0.072, 3);
    const ridge = Math.abs(fbm2(px * 0.148 + 31.7, pz * 0.148 - 12.4, 2) - 0.5);
    let h = 5.9 + (n - 0.5) * 2.8 + ridge * 1.5;
    h -= Math.pow(Math.max(0, edge - 0.60) / 0.40, 2) * 3.7;
    return Math.round(h);
  }

  function bottomAt(x, z) {
    const px = x + 0.5, pz = z + 0.5;
    const r = Math.hypot(px, pz) / HALF;
    const n = fbm2(px * 0.11 + 7.3, pz * 0.11 + 3.9, 2);
    let b = -11.6 - n * 4.4;
    b += Math.pow(Math.max(0, r - 0.68) / 0.32, 2) * 3.3;
    return Math.round(b);
  }

  function insideCoast(x, z) {
    const px = x + 0.5, pz = z + 0.5;
    const r = Math.hypot(px, pz);
    const sq = Math.max(Math.abs(px), Math.abs(pz));
    const coast = fbm2(px * 0.17 + 51.2, pz * 0.17 - 23.7, 3);
    return r <= HALF - 4.2 + coast * 5.2 && sq <= HALF - 2.6 + coast * 3.4;
  }

  function generateIsland() {
    for (let x = -HALF; x < HALF; x++) {
      for (let z = -HALF; z < HALF; z++) {
        if (!insideCoast(x, z)) continue;
        const top = topAt(x, z);
        const bot = bottomAt(x, z);
        for (let y = bot; y <= top; y++) {
          let t = TYPES.ROCK;
          if (y === top) t = TYPES.MOSS;
          else if (y >= top - 2) t = TYPES.SOIL;
          else if (y > top - 5 && hash2(x * 3 + y, z * 5 - y) > 0.87) t = TYPES.SOIL;
          addBlock(x, y, z, t);
        }
      }
    }
  }

  function plantTrees() {
    let placed = 0;
    for (let i = 0; i < 100 && placed < 10; i++) {
      const a = hash2(i * 5 + 2, 17) * Math.PI * 2;
      const rad = 6 + hash2(i * 11 + 4, 29) * 13;
      const x = Math.round(Math.cos(a) * rad);
      const z = Math.round(Math.sin(a) * rad);
      if (!insideCoast(x, z)) continue;
      if (Math.hypot(x + 0.5, z + 0.5) < 4.8) continue;
      const base = topAt(x, z);
      if (base < 2) continue;
      const flat = topAt(x + 1, z) === base && topAt(x - 1, z) === base &&
                   topAt(x, z + 1) === base && topAt(x, z - 1) === base;
      if (!flat) continue;

      let clash = false;
      for (let dx = -2; dx <= 2 && !clash; dx++) {
        for (let dz = -2; dz <= 2; dz++) {
          if (getBlock(x + dx, base + 2, z + dz) === TYPES.TIMBER) { clash = true; break; }
        }
      }
      if (clash) continue;

      const trunk = 3 + Math.round(hash2(i, 33) * 1.7);
      for (let y = 1; y <= trunk; y++) addBlock(x, base + y, z, TYPES.TIMBER);
      const crown = base + trunk;
      for (let dx = -2; dx <= 2; dx++) {
        for (let dz = -2; dz <= 2; dz++) {
          for (let dy = 0; dy <= 2; dy++) {
            const d = Math.abs(dx) + Math.abs(dz) + dy;
            if (d > 3 && hash2(x + dx + dy * 9, z + dz) > 0.35) continue;
            if (dx === 0 && dz === 0 && dy < 2) continue;
            if (dy > 1 && Math.abs(dx) + Math.abs(dz) > 1) continue;
            const bx = x + dx, by = crown + dy, bz = z + dz;
            if (!isSolid(bx, by, bz)) addBlock(bx, by, bz, TYPES.MOSS);
          }
        }
      }
      placed++;
    }
  }

  /* ------------------------------------------------------------------ *
   *  Caves and the eight shard chambers
   * ------------------------------------------------------------------ */
  const shardAnchors = [];

  function carveSphere(cx, cy, cz, radius, jitter) {
    const r = Math.ceil(radius);
    for (let x = Math.floor(cx) - r; x <= Math.floor(cx) + r; x++) {
      for (let y = Math.floor(cy) - r; y <= Math.floor(cy) + r; y++) {
        for (let z = Math.floor(cz) - r; z <= Math.floor(cz) + r; z++) {
          const dx = x + 0.5 - cx, dy = y + 0.5 - cy, dz = z + 0.5 - cz;
          const d = Math.sqrt(dx * dx + dy * dy + dz * dz);
          const wobble = jitter ? (hash2(x * 7 + y, z * 13 + y) - 0.5) * 0.55 : 0;
          if (d > radius + wobble) continue;
          if (y > topAt(x, z) - 3) continue;
          removeBlock(x, y, z);
        }
      }
    }
  }

  function carveShaft(x, z, fromY, toY, radius) {
    for (let y = toY; y <= fromY; y++) {
      for (let dx = -Math.ceil(radius); dx <= Math.ceil(radius); dx++) {
        for (let dz = -Math.ceil(radius); dz <= Math.ceil(radius); dz++) {
          if (dx * dx + dz * dz > radius * radius) continue;
          const bx = Math.round(x) + dx, bz = Math.round(z) + dz;
          if (!insideCoast(bx, bz)) continue;
          removeBlock(bx, y, bz);
        }
      }
    }
  }

  function generateCaves() {
    const layout = [
      { a: 0.30, r: 8.0 }, { a: 1.18, r: 12.5 }, { a: 2.05, r: 9.0 }, { a: 2.86, r: 14.5 },
      { a: 3.62, r: 10.0 }, { a: 4.42, r: 15.0 }, { a: 5.30, r: 11.0 }, { a: 6.12, r: 16.0 }
    ];

    layout.forEach(function (spot, i) {
      const x = Math.cos(spot.a) * spot.r;
      const z = Math.sin(spot.a) * spot.r;

      // guarantee that each chamber hangs under solid ground
      let bx = Math.round(x), bz = Math.round(z);
      for (let tries = 0; tries < 12 && !insideCoast(bx, bz); tries++) {
        bx = Math.round(x * (1 - tries * 0.04));
        bz = Math.round(z * (1 - tries * 0.04));
      }
      const bot = bottomAt(bx, bz);
      const top = topAt(bx, bz);
      const chamberY = clamp(bot + 4.6, top - 13, top - 5);
      const chamberR = 2.9 + (i % 3) * 0.35;

      carveSphere(bx, chamberY, bz, chamberR, true);
      carveSphere(bx + Math.cos(spot.a + 1.4) * 2.4, chamberY + 0.6, bz + Math.sin(spot.a + 1.4) * 2.4, 1.8, true);
      carveShaft(bx, bz, Math.round(chamberY) - 1, bot - 2, 1.45);

      shardAnchors.push({ x: bx + 0.5, y: chamberY + 0.2, z: bz + 0.5, chamber: chamberR });
    });

    // tunnels linking neighbouring chambers
    for (let i = 0; i < shardAnchors.length; i++) {
      const a = shardAnchors[i];
      const b = shardAnchors[(i + 1) % shardAnchors.length];
      const dist = Math.hypot(b.x - a.x, b.z - a.z);
      const steps = Math.ceil(dist / 1.2);
      for (let s = 0; s <= steps; s++) {
        const t = s / steps;
        const px = lerp(a.x, b.x, t);
        const pz = lerp(a.z, b.z, t);
        const py = lerp(a.y, b.y, t) + Math.sin(t * Math.PI) * 0.8;
        carveSphere(px, py, pz, 1.35, false);
      }
    }

    // weathering pockets so the underside reads as rock, not a flat lid
    for (let i = 0; i < 24; i++) {
      const a = hash2(i * 13 + 5, 3) * Math.PI * 2;
      const rad = 5 + hash2(i * 17 + 9, 19) * 15;
      const x = Math.cos(a) * rad, z = Math.sin(a) * rad;
      const y = bottomAt(Math.round(x), Math.round(z)) + 2 + hash2(i * 23 + 1, 7) * 4;
      carveSphere(x, y, z, 1.4 + hash2(i * 29, 11) * 1.8, true);
    }
  }

  function generateGoldIsle() {
    for (let dx = -GOLD_ISLE_R; dx <= GOLD_ISLE_R; dx++) {
      for (let dz = -GOLD_ISLE_R; dz <= GOLD_ISLE_R; dz++) {
        const d = Math.hypot(dx, dz);
        if (d > GOLD_ISLE_R - 0.2 + (hash2(dx + 200, dz + 200) - 0.5) * 1.6) continue;
        const x = GOLD_ISLE_X + dx;
        const lift = d > GOLD_ISLE_R - 2.6 ? 1 : 0;
        for (let y = GOLD_ISLE_Y - 2; y <= GOLD_ISLE_Y + lift; y++) addBlock(x, y, dz, TYPES.GOLD);
      }
    }
    for (let y = GOLD_ISLE_Y + 1; y <= GOLD_ISLE_Y + 6; y++) {
      addBlock(GOLD_ISLE_X, y, 0, TYPES.GOLD);
      if (y <= GOLD_ISLE_Y + 2) {
        addBlock(GOLD_ISLE_X - 1, y, 0, TYPES.GOLD);
        addBlock(GOLD_ISLE_X + 1, y, 0, TYPES.GOLD);
        addBlock(GOLD_ISLE_X, y, -1, TYPES.GOLD);
        addBlock(GOLD_ISLE_X, y, 1, TYPES.GOLD);
      }
    }
  }

  /* ------------------------------------------------------------------ *
   *  Mesher: one vertex-coloured, face-culled mesh per block type
   * ------------------------------------------------------------------ */
  const FACES = [
    { n: [1, 0, 0], v: [[1, 0, 1], [1, 0, 0], [1, 1, 0], [1, 1, 1]], shade: 0.80 },
    { n: [-1, 0, 0], v: [[0, 0, 0], [0, 0, 1], [0, 1, 1], [0, 1, 0]], shade: 0.68 },
    { n: [0, 1, 0], v: [[0, 1, 1], [1, 1, 1], [1, 1, 0], [0, 1, 0]], shade: 1.0 },
    { n: [0, -1, 0], v: [[0, 0, 0], [1, 0, 0], [1, 0, 1], [0, 0, 1]], shade: 0.64 },
    { n: [0, 0, 1], v: [[0, 0, 1], [1, 0, 1], [1, 1, 1], [0, 1, 1]], shade: 0.88 },
    { n: [0, 0, -1], v: [[0, 0, 0], [0, 1, 0], [1, 1, 0], [1, 0, 0]], shade: 0.62 }
  ];

  const chunkMeshes = {};
  const dirtyTypes = new Set([1, 2, 3, 4, 5]);
  const blockMaterial = new THREE.MeshLambertMaterial({ vertexColors: true, emissive: 0x080c10 });
  const goldMaterial = new THREE.MeshLambertMaterial({ vertexColors: true, emissive: 0x3a2500 });

  const topCache = new Map();
  function cachedTopAt(x, z) {
    const k = ((x + 128) << 8) | (z + 128);
    let v = topCache.get(k);
    if (v === undefined) { v = topAt(x, z); topCache.set(k, v); }
    return v;
  }

  function buildGeometry(t) {
    const info = BLOCK_INFO[t];
    const list = byType[t] || [];
    const positions = [];
    const normals = [];
    const colors = [];
    const color = new THREE.Color();
    const shades = [info.top, info.side, info.bottom];

    for (let i = 0; i < list.length; i++) {
      const rec = list[i];
      if (rec.dead) continue;
      const x = rec.x, y = rec.y, z = rec.z;
      const tint = 0.94 + hash2(x * 3 + y * 7, z * 5 - y * 3) * 0.12;
      const depth = cachedTopAt(x, z) - y;
      const depthShade = depth > 15 ? 0.58 : depth > 9 ? 0.69 : depth > 5 ? 0.84 : 1;

      for (let f = 0; f < 6; f++) {
        const face = FACES[f];
        if (isSolid(x + face.n[0], y + face.n[1], z + face.n[2])) continue;
        const base = f === 2 ? shades[0] : f === 3 ? shades[2] : shades[1];
        color.setHex(base);
        if (color.convertSRGBToLinear) color.convertSRGBToLinear();
        const k = face.shade * tint * depthShade;
        const v = face.v;
        const tri = [v[0], v[1], v[2], v[0], v[2], v[3]];
        for (let q = 0; q < 6; q++) {
          const c = tri[q];
          positions.push(x + c[0], y + c[1], z + c[2]);
          normals.push(face.n[0], face.n[1], face.n[2]);
          colors.push(color.r * k, color.g * k, color.b * k);
        }
      }
    }

    const geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
    geo.setAttribute('normal', new THREE.Float32BufferAttribute(normals, 3));
    geo.setAttribute('color', new THREE.Float32BufferAttribute(colors, 3));
    geo.computeBoundingSphere();
    return geo;
  }

  function rebuildType(t) {
    const geo = buildGeometry(t);
    let mesh = chunkMeshes[t];
    if (!mesh) {
      mesh = new THREE.Mesh(geo, t === TYPES.GOLD ? goldMaterial : blockMaterial);
      mesh.matrixAutoUpdate = false;
      chunkMeshes[t] = mesh;
      scene.add(mesh);
    } else {
      mesh.geometry.dispose();
      mesh.geometry = geo;
    }
    mesh.visible = geo.attributes.position.count > 0;
  }

  function markDirty(x, y, z, changedType) {
    if (changedType) dirtyTypes.add(changedType);
    const offsets = [[1, 0, 0], [-1, 0, 0], [0, 1, 0], [0, -1, 0], [0, 0, 1], [0, 0, -1]];
    for (let i = 0; i < offsets.length; i++) {
      const t = getBlock(x + offsets[i][0], y + offsets[i][1], z + offsets[i][2]);
      if (t) dirtyTypes.add(t);
    }
  }

  function flushDirtyMeshes() {
    if (dirtyTypes.size === 0) return;
    dirtyTypes.forEach(function (t) { rebuildType(t); });
    dirtyTypes.clear();
  }

  /* --- block highlight --- */
  const highlight = new THREE.LineSegments(
    new THREE.EdgesGeometry(new THREE.BoxGeometry(1.006, 1.006, 1.006)),
    new THREE.LineBasicMaterial({ color: 0xfff2b8, transparent: true, opacity: 0.95 })
  );
  highlight.visible = false;
  scene.add(highlight);

  /* ------------------------------------------------------------------ *
   *  Build the world
   * ------------------------------------------------------------------ */
  generateIsland();
  generateGoldIsle();
  generateCaves();
  plantTrees();

  const SPAWN_X = 0;
  const SPAWN_Z = 0;
  const spawnTop = topAt(SPAWN_X, SPAWN_Z);

  // flatten a little landing pad at spawn
  for (let dx = -2; dx <= 2; dx++) {
    for (let dz = -2; dz <= 2; dz++) {
      const top = topAt(SPAWN_X + dx, SPAWN_Z + dz);
      for (let y = top; y <= top + 4; y++) removeBlock(SPAWN_X + dx, y, SPAWN_Z + dz);
      for (let y = top; y > spawnTop; y--) addBlock(SPAWN_X + dx, y, SPAWN_Z + dz, TYPES.MOSS);
    }
  }
  for (let dx = -2; dx <= 2; dx++) {
    for (let dz = -2; dz <= 2; dz++) {
      if (!isSolid(SPAWN_X + dx, spawnTop, SPAWN_Z + dz)) addBlock(SPAWN_X + dx, spawnTop, SPAWN_Z + dz, TYPES.MOSS);
      removeBlock(SPAWN_X + dx, spawnTop + 1, SPAWN_Z + dz);
      removeBlock(SPAWN_X + dx, spawnTop + 2, SPAWN_Z + dz);
    }
  }

  Object.keys(byType).forEach(function (t) { rebuildType(Number(t)); });

  /* ------------------------------------------------------------------ *
   *  Player
   * ------------------------------------------------------------------ */
  const player = {
    pos: new THREE.Vector3(SPAWN_X + 0.5, spawnTop + 1 + PLAYER_H / 2, SPAWN_Z + 0.5),
    vel: new THREE.Vector3(),
    yaw: -1.15,
    pitch: -0.14,
    gravity: -1,
    onGround: true,
    walkPhase: 0,
    eyeY: spawnTop + 1 + PLAYER_H / 2 + EYE_OFFSET
  };

  let started = false;
  let won = false;
  let lost = false;
  let elapsed = 0;
  let mined = 0;
  let flips = 0;
  let selectedType = TYPES.MOSS;
  let flipKick = 0;
  let shake = 0;
  let jumpBuffer = 0;
  let coyote = 0;
  let mineCooldown = 0;
  let fallStartY = null;

  const freeCam = { active: false, pos: new THREE.Vector3(), target: new THREE.Vector3() };

  /* --- the little explorer, drawn only in free-camera shots --- */
  const avatar = new THREE.Group();
  avatar.visible = false;
  scene.add(avatar);
  const avatarLimbs = {};
  (function buildAvatar() {
    const skin = new THREE.MeshLambertMaterial({ color: 0xefb98c });
    const shirt = new THREE.MeshLambertMaterial({ color: 0x2a8f88 });
    const shirtDark = new THREE.MeshLambertMaterial({ color: 0x1f6b67 });
    const pants = new THREE.MeshLambertMaterial({ color: 0x39465f });
    const boot = new THREE.MeshLambertMaterial({ color: 0x242b39 });
    function part(parent, w, h, d, mat, x, y, z) {
      const m = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), mat);
      m.position.set(x, y, z);
      parent.add(m);
      return m;
    }
    const torso = part(avatar, 0.52, 0.62, 0.28, shirt, 0, 0.36, 0);
    part(torso, 0.54, 0.12, 0.30, shirtDark, 0, -0.24, 0);
    part(avatar, 0.40, 0.38, 0.38, skin, 0, 0.90, 0);
    part(avatar, 0.42, 0.10, 0.10, new THREE.MeshLambertMaterial({ color: 0x21303d }), 0, 0.94, -0.16);
    part(avatar, 0.46, 0.10, 0.36, new THREE.MeshLambertMaterial({ color: 0x487a3a }), 0, 1.10, 0.02);
    part(avatar, 0.32, 0.12, 0.26, new THREE.MeshLambertMaterial({ color: 0x5d9549 }), 0, 1.21, 0.02);

    function arm(side) {
      const g = new THREE.Group();
      g.position.set(side * 0.34, 0.60, 0);
      part(g, 0.18, 0.34, 0.20, shirt, 0, -0.16, 0);
      part(g, 0.16, 0.24, 0.18, skin, 0, -0.42, 0);
      avatar.add(g);
      return g;
    }
    function leg(side) {
      const g = new THREE.Group();
      g.position.set(side * 0.14, 0.10, 0);
      part(g, 0.20, 0.44, 0.22, pants, 0, -0.22, 0);
      part(g, 0.22, 0.12, 0.26, boot, 0, -0.48, -0.01);
      avatar.add(g);
      return g;
    }
    avatarLimbs.armL = arm(-1);
    avatarLimbs.armR = arm(1);
    avatarLimbs.legL = leg(-1);
    avatarLimbs.legR = leg(1);
  })();

  /* ------------------------------------------------------------------ *
   *  HUD
   * ------------------------------------------------------------------ */
  const toastEl = $('toast');
  let toastTimer = 0;
  function toast(text, gold) {
    if (!toastEl) return;
    toastEl.textContent = text;
    toastEl.classList.toggle('gold', !!gold);
    toastEl.classList.add('show');
    clearTimeout(toastTimer);
    toastTimer = setTimeout(function () { toastEl.classList.remove('show'); }, 2800);
  }

  const pips = [];
  (function buildPips() {
    const wrap = $('shardPips');
    if (!wrap) return;
    for (let i = 0; i < TOTAL_SHARDS; i++) {
      const d = document.createElement('div');
      d.className = 'pip';
      wrap.appendChild(d);
      pips.push(d);
    }
  })();

  const slots = [];
  (function buildHotbar() {
    const bar = $('hotbar');
    if (!bar) return;
    [TYPES.MOSS, TYPES.SOIL, TYPES.ROCK, TYPES.TIMBER].forEach(function (t, i) {
      const slot = document.createElement('div');
      slot.className = 'slot' + (t === selectedType ? ' active' : '');
      slot.innerHTML =
        '<span class="num">' + (i + 1) + '</span>' +
        '<span class="swatch" style="background:' + BLOCK_INFO[t].swatch + '"></span>' +
        '<span class="nm">' + BLOCK_INFO[t].name + '</span>';
      bar.appendChild(slot);
      slots.push({ el: slot, type: t });
    });
  })();

  function selectBlock(t) {
    selectedType = t;
    slots.forEach(function (s) { s.el.classList.toggle('active', s.type === t); });
    toast('Block: ' + BLOCK_INFO[t].name);
    if (Audio) Audio.play('ui');
  }

  let soundMuted = false;
  function refreshSoundChip() {
    const chip = $('soundChip');
    const label = $('soundLabel');
    if (chip) chip.classList.toggle('muted', soundMuted);
    if (label) label.textContent = soundMuted ? 'OFF' : 'ON';
  }
  function toggleSound() {
    if (!Audio) return;
    if (!soundMuted) Audio.init();
    soundMuted = Audio.toggleMute();
    refreshSoundChip();
    if (!soundMuted) Audio.play('ui');
    toast(soundMuted ? 'Sound muted — press M to bring it back' : 'Sound on');
  }

  function refreshShardHud() {
    const count = collectedCount();
    pips.forEach(function (p, i) { p.classList.toggle('on', i < count); });
    const label = $('shardCount');
    if (label) label.textContent = count + ' / ' + TOTAL_SHARDS;
    const gs = $('gravityStatus');
    const gl = $('gravityLabel');
    if (gs) gs.classList.toggle('inverted', player.gravity > 0);
    if (gl) gl.textContent = player.gravity > 0 ? 'INVERTED' : 'DOWN';
  }

  function flashScreen() {
    const f = $('flash');
    if (!f) return;
    f.style.transition = 'none';
    f.style.opacity = '0.8';
    requestAnimationFrame(function () {
      f.style.transition = 'opacity .55s ease-out';
      f.style.opacity = '0';
    });
  }

  /* ------------------------------------------------------------------ *
   *  Input
   * ------------------------------------------------------------------ */
  const keys = Object.create(null);
  let dragging = false;

  function requestLock() {
    if (document.pointerLockElement === canvas) return;
    try {
      const p = canvas.requestPointerLock();
      if (p && p.catch) p.catch(function () {});
    } catch (err) { /* pointer lock may be unavailable, e.g. headless */ }
  }

  function startGame() {
    if (started || won || lost) return;
    started = true;
    const overlay = $('overlay');
    if (overlay) overlay.classList.add('hidden');
    requestLock();
    if (Audio) Audio.init();
    runStart = performance.now();
    toast('Collect 8 Sky Shards — they are beneath the isle');
  }

  function flipGravity() {
    if (!started || won || lost) return;
    player.gravity *= -1;
    player.vel.y = 0;
    player.onGround = false;
    flips++;
    flipKick = player.gravity > 0 ? 0.22 : -0.22;
    shake = 0.35;
    if (Audio) Audio.play('flip');
    refreshShardHud();
    flashScreen();
    toast(player.gravity > 0
      ? 'Gravity inverted — the sky is your floor now'
      : 'Gravity restored — falling down again', player.gravity > 0);
  }

  window.addEventListener('keydown', function (e) {
    const code = e.code;
    if (code === 'Space') e.preventDefault();
    keys[code] = true;
    if (!started && !won && !lost) {
      if (code === 'Space' || code === 'Enter') startGame();
      return;
    }
    if (won || lost) return;
    if (code === 'Space' && !e.repeat) jumpBuffer = 0.16;
    if (code === 'KeyF' && !e.repeat) flipGravity();
    if (code === 'KeyM' && !e.repeat) toggleSound();
    if (code === 'Digit1' || code === 'Numpad1') selectBlock(TYPES.MOSS);
    if (code === 'Digit2' || code === 'Numpad2') selectBlock(TYPES.SOIL);
    if (code === 'Digit3' || code === 'Numpad3') selectBlock(TYPES.ROCK);
    if (code === 'Digit4' || code === 'Numpad4') selectBlock(TYPES.TIMBER);
  });

  window.addEventListener('keyup', function (e) { keys[e.code] = false; });
  window.addEventListener('blur', function () {
    Object.keys(keys).forEach(function (k) { keys[k] = false; });
  });

  document.addEventListener('mousemove', function (e) {
    if (!started || won || lost) return;
    const locked = document.pointerLockElement === canvas;
    if (!locked && !dragging) return;
    const mx = e.movementX || 0;
    const my = e.movementY || 0;
    const sens = 0.0022;
    player.yaw -= mx * sens;
    player.pitch = clamp(player.pitch - my * sens, -1.45, 1.45);
  });

  canvas.addEventListener('mousedown', function (e) {
    if (!started) { startGame(); return; }
    if (won || lost) return;
    if (document.pointerLockElement !== canvas) {
      dragging = true;
      requestLock();
    }
    if (e.button === 0) mineTarget();
    else if (e.button === 2) placeBlock();
  });

  window.addEventListener('mouseup', function () { dragging = false; });
  canvas.addEventListener('contextmenu', function (e) { e.preventDefault(); });

  const startBtn = $('startBtn');
  if (startBtn) startBtn.addEventListener('click', startGame);
  const againBtn = $('againBtn');
  if (againBtn) againBtn.addEventListener('click', function () { location.reload(); });
  const retryBtn = $('retryBtn');
  if (retryBtn) retryBtn.addEventListener('click', function () { location.reload(); });
  const soundChip = $('soundChip');
  if (soundChip) soundChip.addEventListener('click', function (e) { e.stopPropagation(); toggleSound(); });

  /* ------------------------------------------------------------------ *
   *  Voxel raycast (DDA) and block targeting
   * ------------------------------------------------------------------ */
  const _dir = new THREE.Vector3();
  const _origin = new THREE.Vector3();
  const target = { hit: false, x: 0, y: 0, z: 0, nx: 0, ny: 0, nz: 0, t: 0 };

  function raycastVoxel(origin, dir, maxDist) {
    let x = Math.floor(origin.x), y = Math.floor(origin.y), z = Math.floor(origin.z);
    const stepX = dir.x >= 0 ? 1 : -1;
    const stepY = dir.y >= 0 ? 1 : -1;
    const stepZ = dir.z >= 0 ? 1 : -1;
    const dx = dir.x === 0 ? Infinity : Math.abs(1 / dir.x);
    const dy = dir.y === 0 ? Infinity : Math.abs(1 / dir.y);
    const dz = dir.z === 0 ? Infinity : Math.abs(1 / dir.z);
    let tx = dir.x === 0 ? Infinity : ((stepX > 0 ? x + 1 - origin.x : origin.x - x) * dx);
    let ty = dir.y === 0 ? Infinity : ((stepY > 0 ? y + 1 - origin.y : origin.y - y) * dy);
    let tz = dir.z === 0 ? Infinity : ((stepZ > 0 ? z + 1 - origin.z : origin.z - z) * dz);

    if (isSolid(x, y, z)) return { x: x, y: y, z: z, nx: 0, ny: 0, nz: 0, t: 0 };

    let t = 0;
    let guard = 0;
    while (t <= maxDist && guard++ < 400) {
      let nx = 0, ny = 0, nz = 0;
      if (tx <= ty && tx <= tz) { x += stepX; t = tx; tx += dx; nx = -stepX; }
      else if (ty <= tz) { y += stepY; t = ty; ty += dy; ny = -stepY; }
      else { z += stepZ; t = tz; tz += dz; nz = -stepZ; }
      if (t > maxDist) break;
      if (isSolid(x, y, z)) return { x: x, y: y, z: z, nx: nx, ny: ny, nz: nz, t: t };
    }
    return null;
  }

  function updateTarget() {
    if (!started || won || lost || freeCam.active) {
      target.hit = false;
      highlight.visible = false;
      return;
    }
    camera.getWorldDirection(_dir);
    _origin.copy(camera.position);
    const hit = raycastVoxel(_origin, _dir, REACH);
    if (hit) {
      target.hit = true;
      target.x = hit.x; target.y = hit.y; target.z = hit.z;
      target.nx = hit.nx; target.ny = hit.ny; target.nz = hit.nz;
      target.t = getBlock(hit.x, hit.y, hit.z);
      highlight.position.set(hit.x + 0.5, hit.y + 0.5, hit.z + 0.5);
      highlight.visible = true;
    } else {
      target.hit = false;
      highlight.visible = false;
    }
  }

  /* ------------------------------------------------------------------ *
   *  Mining particles
   * ------------------------------------------------------------------ */
  const PARTICLE_MAX = 140;
  const particlePositions = new Float32Array(PARTICLE_MAX * 3);
  const particleColors = new Float32Array(PARTICLE_MAX * 3);
  for (let i = 0; i < PARTICLE_MAX; i++) particlePositions[i * 3 + 1] = -9999;

  const particleGeo = new THREE.BufferGeometry();
  particleGeo.setAttribute('position', new THREE.BufferAttribute(particlePositions, 3));
  particleGeo.setAttribute('color', new THREE.BufferAttribute(particleColors, 3));
  const particlePoints = new THREE.Points(particleGeo, new THREE.PointsMaterial({
    size: 0.17, vertexColors: true, sizeAttenuation: true, transparent: true, opacity: 0.95
  }));
  particlePoints.frustumCulled = false;
  scene.add(particlePoints);

  const particles = [];
  let particleCursor = 0;

  function burstParticles(x, y, z, hex, count) {
    const c = new THREE.Color(hex);
    if (c.convertSRGBToLinear) c.convertSRGBToLinear();
    for (let i = 0; i < count; i++) {
      const idx = particleCursor++ % PARTICLE_MAX;
      particlePositions[idx * 3] = x + (Math.random() - 0.5) * 0.8;
      particlePositions[idx * 3 + 1] = y + (Math.random() - 0.5) * 0.8;
      particlePositions[idx * 3 + 2] = z + (Math.random() - 0.5) * 0.8;
      particleColors[idx * 3] = c.r;
      particleColors[idx * 3 + 1] = c.g;
      particleColors[idx * 3 + 2] = c.b;
      particles.push({
        idx: idx,
        vx: (Math.random() - 0.5) * 3.4,
        vy: Math.random() * 3.2 + 0.6,
        vz: (Math.random() - 0.5) * 3.4,
        life: 0.55 + Math.random() * 0.35
      });
    }
    particleGeo.attributes.position.needsUpdate = true;
    particleGeo.attributes.color.needsUpdate = true;
  }

  function updateParticles(dt) {
    if (!particles.length) return;
    for (let i = particles.length - 1; i >= 0; i--) {
      const p = particles[i];
      p.life -= dt;
      if (p.life <= 0) {
        particlePositions[p.idx * 3 + 1] = -9999;
        particles.splice(i, 1);
        continue;
      }
      p.vy -= 16 * dt;
      particlePositions[p.idx * 3] += p.vx * dt;
      particlePositions[p.idx * 3 + 1] += p.vy * dt;
      particlePositions[p.idx * 3 + 2] += p.vz * dt;
    }
    particleGeo.attributes.position.needsUpdate = true;
  }

  /* ------------------------------------------------------------------ *
   *  Collision and movement, written to work in either gravity direction
   * ------------------------------------------------------------------ */
  function collidesAt(pos) {
    const eps = 1e-3;
    const x0 = Math.floor(pos.x - PLAYER_W + eps);
    const x1 = Math.floor(pos.x + PLAYER_W - eps);
    const y0 = Math.floor(pos.y - PLAYER_H / 2 + eps);
    const y1 = Math.floor(pos.y + PLAYER_H / 2 - eps);
    const z0 = Math.floor(pos.z - PLAYER_W + eps);
    const z1 = Math.floor(pos.z + PLAYER_W - eps);
    for (let x = x0; x <= x1; x++)
      for (let y = y0; y <= y1; y++)
        for (let z = z0; z <= z1; z++)
          if (isSolid(x, y, z)) return true;
    return false;
  }

  function blockTouchesPlayer(bx, by, bz) {
    return (
      player.pos.x + PLAYER_W > bx && player.pos.x - PLAYER_W < bx + 1 &&
      player.pos.y + PLAYER_H / 2 > by && player.pos.y - PLAYER_H / 2 < by + 1 &&
      player.pos.z + PLAYER_W > bz && player.pos.z - PLAYER_W < bz + 1
    );
  }

  function moveHorizontal(dx, dz) {
    const steps = Math.max(1, Math.ceil(Math.max(Math.abs(dx), Math.abs(dz)) / 0.14));
    const sx = dx / steps, sz = dz / steps;
    for (let i = 0; i < steps; i++) {
      player.pos.x += sx;
      player.pos.z += sz;
      if (!collidesAt(player.pos)) continue;

      if (player.onGround) {
        const beforeY = player.pos.y;
        player.pos.y += 1.02;
        if (!collidesAt(player.pos)) continue;   // stepped onto a ledge
        player.pos.y = beforeY;
      }
      player.pos.x -= sx;
      player.pos.z -= sz;
      player.vel.x = 0;
      player.vel.z = 0;
      return;
    }
  }

  function moveVertical(dy) {
    const steps = Math.max(1, Math.ceil(Math.abs(dy) / 0.12));
    const sy = dy / steps;
    for (let i = 0; i < steps; i++) {
      player.pos.y += sy;
      if (!collidesAt(player.pos)) continue;
      if (sy > 0) {
        player.pos.y = Math.floor(player.pos.y + PLAYER_H / 2) - PLAYER_H / 2 - 1e-3;
        if (player.gravity > 0) player.onGround = true;
      } else {
        player.pos.y = Math.floor(player.pos.y - PLAYER_H / 2) + 1 + PLAYER_H / 2 + 1e-3;
        if (player.gravity < 0) player.onGround = true;
      }
      player.vel.y = 0;
      return;
    }

    if (player.gravity > 0 && player.pos.y + PLAYER_H / 2 >= SKY_FLOOR_Y) {
      player.pos.y = SKY_FLOOR_Y - PLAYER_H / 2 - 1e-3;
      player.vel.y = 0;
      player.onGround = true;
    }
  }

  function updatePlayer(dt) {
    const gravity = player.gravity;
    if (started && !won && !lost) {
      let ix = 0, iz = 0;
      if (keys['KeyW'] || keys['ArrowUp']) iz -= 1;
      if (keys['KeyS'] || keys['ArrowDown']) iz += 1;
      if (keys['KeyA'] || keys['ArrowLeft']) ix -= 1;
      if (keys['KeyD'] || keys['ArrowRight']) ix += 1;

      const sinY = Math.sin(player.yaw), cosY = Math.cos(player.yaw);
      let wx = ix * cosY + iz * sinY;
      let wz = -ix * sinY + iz * cosY;
      const len = Math.hypot(wx, wz);
      if (len > 1e-4) { wx /= len; wz /= len; }

      const speed = WALK_SPEED * (player.onGround ? 1 : 0.94);
      const accel = player.onGround ? 26 : AIR_CONTROL;
      const k = 1 - Math.exp(-accel * dt);
      player.vel.x += (wx * speed - player.vel.x) * k;
      player.vel.z += (wz * speed - player.vel.z) * k;

      // a short grace after leaving a ledge, so a jump a hair late still lands
      coyote = player.onGround ? COYOTE_TIME : Math.max(0, coyote - dt);
      jumpBuffer = Math.max(0, jumpBuffer - dt);
      if ((keys['Space'] || jumpBuffer > 0) && (player.onGround || coyote > 0)) {
        player.vel.y = -gravity * JUMP_SPEED;
        player.onGround = false;
        jumpBuffer = 0;
        coyote = 0;
        if (Audio) Audio.play('jump');
      }

      player.vel.y += gravity * GRAVITY * dt;
      player.vel.y = clamp(player.vel.y, -40, 40);

      player.onGround = false;
      moveHorizontal(player.vel.x * dt, player.vel.z * dt);
      moveVertical(player.vel.y * dt);

      if (!player.onGround && !won) {
        if (fallStartY === null && player.pos.y < spawnTop - 10) fallStartY = player.pos.y;
      }

      if (player.pos.y < -46) { loseGame(); return; }
      if (player.pos.y > 88) { player.pos.y = 88; player.vel.y = 0; }

      const horizSpeed = Math.hypot(player.vel.x, player.vel.z);
      player.walkPhase += dt * (2 + horizSpeed * 1.7);
      const swing = Math.min(1, horizSpeed / WALK_SPEED) * 0.75;
      avatarLimbs.armL.rotation.x = Math.sin(player.walkPhase) * swing;
      avatarLimbs.armR.rotation.x = -Math.sin(player.walkPhase) * swing;
      avatarLimbs.legL.rotation.x = -Math.sin(player.walkPhase) * swing;
      avatarLimbs.legR.rotation.x = Math.sin(player.walkPhase) * swing;

      checkShardPickup();
      checkWin();
      elapsed += dt;
    }

    // camera
    _origin.set(player.pos.x, player.pos.y + EYE_OFFSET, player.pos.z);
    player.eyeY += (_origin.y - player.eyeY) * Math.min(1, dt * 18);
    _origin.y = player.eyeY;
    flipKick *= Math.exp(-9 * dt);
    shake *= Math.exp(-7 * dt);

    if (freeCam.active) {
      camera.position.copy(freeCam.pos);
      camera.lookAt(freeCam.target);
      avatar.visible = true;
    } else {
      camera.position.copy(_origin);
      const bob = Math.sin(player.walkPhase * 2) * 0.012 * Math.min(1, Math.hypot(player.vel.x, player.vel.z) / WALK_SPEED);
      camera.position.y += bob;
      if (shake > 0.002) {
        camera.position.x += (Math.random() - 0.5) * shake * 0.12;
        camera.position.y += (Math.random() - 0.5) * shake * 0.12;
      }
      camera.rotation.set(player.pitch, player.yaw, flipKick, 'YXZ');
      avatar.visible = false;
    }

    avatar.position.set(player.pos.x, player.pos.y - PLAYER_H / 2, player.pos.z);
    avatar.rotation.y = player.yaw + Math.PI;
    avatar.rotation.z = player.gravity > 0 ? Math.PI : 0;
  }

  /* ------------------------------------------------------------------ *
   *  Mining and building
   * ------------------------------------------------------------------ */
  function mineTarget() {
    if (!started || won || lost || !target.hit) return;
    if (mineCooldown > 0) return;
    mineCooldown = 0.12;
    const rec = removeBlock(target.x, target.y, target.z);
    if (!rec) return;
    markDirty(target.x, target.y, target.z, rec.t);
    mined++;
    const info = BLOCK_INFO[rec.t];
    burstParticles(target.x + 0.5, target.y + 0.5, target.z + 0.5, info ? info.chip : 0xffffff, 10);
    if (Audio) Audio.play('break');
    shake = Math.max(shake, 0.16);
    updateTarget();
  }

  function placeBlock() {
    if (!started || won || lost || !target.hit) return;
    if (!target.nx && !target.ny && !target.nz) return;
    const bx = target.x + target.nx;
    const by = target.y + target.ny;
    const bz = target.z + target.nz;
    if (isSolid(bx, by, bz)) return;
    if (by < -50 || by > 70) return;
    if (blockTouchesPlayer(bx, by, bz)) return;
    addBlock(bx, by, bz, selectedType);
    markDirty(bx, by, bz, selectedType);
    if (Audio) Audio.play('place');
    updateTarget();
  }

  /* ------------------------------------------------------------------ *
   *  Sky Shards
   * ------------------------------------------------------------------ */
  const shards = [];
  const shardCoreGeo = new THREE.OctahedronGeometry(0.52, 0);
  const shardCoreMat = new THREE.MeshLambertMaterial({ color: 0xffd45f, emissive: 0xffa11a, emissiveIntensity: 0.3 });
  const shardRingGeo = new THREE.TorusGeometry(0.74, 0.045, 6, 24);
  const shardRingMat = new THREE.MeshBasicMaterial({ color: 0xffeab5, transparent: true, opacity: 0.42 });

  shardAnchors.forEach(function (anchor, i) {
    const group = new THREE.Group();
    group.position.set(anchor.x, anchor.y, anchor.z);
    const core = new THREE.Mesh(shardCoreGeo, shardCoreMat);
    core.scale.set(1, 1.55, 1);
    group.add(core);
    const ring = new THREE.Mesh(shardRingGeo, shardRingMat);
    ring.rotation.x = Math.PI / 2.3;
    group.add(ring);
    const flare = new THREE.Sprite(new THREE.SpriteMaterial({
      map: glowTex, color: 0xffc45c, blending: THREE.AdditiveBlending,
      transparent: true, opacity: 0.55, depthWrite: false
    }));
    flare.scale.setScalar(2.3);
    group.add(flare);
    group.add(new THREE.PointLight(0xffc45c, 0.82, 13, 2));
    scene.add(group);
    shards.push({ group: group, core: core, ring: ring, flare: flare, baseY: anchor.y, phase: i * 1.27, collected: false });
  });

  function collectedCount() {
    let n = 0;
    for (let i = 0; i < shards.length; i++) if (shards[i].collected) n++;
    return n;
  }

  function collectShard(shard) {
    if (!shard || shard.collected) return false;
    shard.collected = true;
    shard.group.visible = false;
    burstParticles(shard.group.position.x, shard.group.position.y, shard.group.position.z, 0xffd46a, 28);
    shake = Math.max(shake, 0.4);
    if (Audio) Audio.play('shard');
    refreshShardHud();

    const n = collectedCount();
    if (n < TOTAL_SHARDS) {
      toast('Sky Shard ' + n + ' / ' + TOTAL_SHARDS + ' claimed', true);
    } else {
      toast('All 8 shards claimed — a gold bridge rises to the east', true);
      buildBridge();
    }
    return true;
  }

  function checkShardPickup() {
    for (let i = 0; i < shards.length; i++) {
      const s = shards[i];
      if (s.collected) continue;
      const dx = player.pos.x - s.group.position.x;
      const dy = player.pos.y - s.group.position.y;
      const dz = player.pos.z - s.group.position.z;
      if (dx * dx + dy * dy + dz * dz < 2.4 * 2.4) collectShard(s);
    }
  }

  function updateShards(dt, time) {
    for (let i = 0; i < shards.length; i++) {
      const s = shards[i];
      if (s.collected) continue;
      s.group.rotation.y += dt * 0.8;
      s.core.rotation.y += dt * 1.4;
      s.ring.rotation.z += dt * 0.6;
      s.group.position.y = s.baseY + Math.sin(time * 1.5 + s.phase) * 0.17;
      s.flare.scale.setScalar(2.05 + Math.sin(time * 2.2 + s.phase) * 0.35);
    }
    if (trophy) {
      trophy.rotation.y += dt * 0.7;
      trophy.position.y = GOLD_ISLE_Y + 8.2 + Math.sin(time * 1.1) * 0.25;
      trophyGlow.position.copy(trophy.position);
    }
  }

  /* ------------------------------------------------------------------ *
   *  Gold isle, bridge and trophy
   * ------------------------------------------------------------------ */
  const trophy = new THREE.Mesh(
    new THREE.OctahedronGeometry(1.15, 0),
    new THREE.MeshLambertMaterial({ color: 0xffdd74, emissive: 0xffa927, emissiveIntensity: 0.9 })
  );
  trophy.position.set(GOLD_ISLE_X + 0.5, GOLD_ISLE_Y + 8.2, 0.5);
  scene.add(trophy);

  const trophyGlow = new THREE.Sprite(new THREE.SpriteMaterial({
    map: glowTex, color: 0xffdf8a, blending: THREE.AdditiveBlending, transparent: true, depthWrite: false
  }));
  trophyGlow.scale.setScalar(13);
  trophyGlow.position.copy(trophy.position);
  scene.add(trophyGlow);

  let bridgeBuilt = false;
  let bridgeInfo = null;

  function surfaceTopAt(x, z) {
    for (let y = 42; y >= -30; y--) if (isSolid(x, y, z)) return y;
    return null;
  }

  function buildBridge() {
    if (bridgeBuilt) return;
    bridgeBuilt = true;
    collapse.frozen = true;

    let startX = Math.max(MIN_RADIUS - 2, Math.floor(collapse.radius) - 1);
    let bridgeY = null;
    for (let tries = 0; tries < 16 && bridgeY === null; tries++) {
      const top = surfaceTopAt(startX, 0);
      if (top !== null && top > 0) bridgeY = top;
      else startX--;
    }
    if (bridgeY === null) { bridgeY = BRIDGE_TOP; startX = 10; }

    const endX = GOLD_ISLE_X - GOLD_ISLE_R + 2;
    const baseY = bridgeY;
    const yAt = function (x) {
      return baseY + Math.max(0, Math.min(BRIDGE_TOP - baseY, Math.floor((x - startX) / 8)));
    };

    for (let x = startX; x <= endX; x++) {
      const y = yAt(x);
      for (let z = -2; z <= 2; z++) {
        const rec = addBlock(x, y, z, TYPES.GOLD);
        if (rec) rec.bridge = true;
      }
    }
    for (let x = startX + 2; x <= endX; x += 7) {
      const y = yAt(x);
      for (let z = -2; z <= 2; z += 4) {
        const a = addBlock(x, y + 1, z, TYPES.GOLD);
        const b = addBlock(x, y + 2, z, TYPES.GOLD);
        if (a) a.bridge = true;
        if (b) b.bridge = true;
      }
    }
    dirtyTypes.add(TYPES.GOLD);
    bridgeInfo = { startX: startX, endX: endX, y: baseY, yAt: yAt };
    setTimeout(function () { toast('Walk east across the gold bridge to claim the isle', true); }, 2200);
  }

  function checkWin() {
    if (won) return;
    if (collectedCount() < TOTAL_SHARDS) return;
    const dx = player.pos.x - (GOLD_ISLE_X + 0.5);
    const dz = player.pos.z - 0.5;
    if (dx * dx + dz * dz > 6.2 * 6.2) return;
    if (player.pos.y < -4) return;
    winGame();
  }

  function formatTime(seconds) {
    const s = Math.max(0, Math.floor(seconds));
    const m = Math.floor(s / 60);
    const r = s % 60;
    return m + ':' + (r < 10 ? '0' + r : r);
  }

  function winGame() {
    if (won) return;
    won = true;
    try { if (document.pointerLockElement) document.exitPointerLock(); } catch (err) { /* noop */ }
    if (Audio) Audio.play('win');

    const wt = $('winTime');
    const wm = $('winMined');
    const wf = $('winFlips');
    if (wt) wt.textContent = formatTime(elapsed);
    if (wm) wm.textContent = String(mined);
    if (wf) wf.textContent = String(flips);

    const overlay = $('winOverlay');
    if (overlay) overlay.classList.remove('hidden');
    const crosshair = $('crosshair');
    if (crosshair) crosshair.style.opacity = '0.25';
    const hint = $('hint');
    if (hint) hint.style.display = 'none';
    highlight.visible = false;
  }

  function loseGame() {
    if (lost || won) return;
    lost = true;
    player.vel.set(0, 0, 0);
    try { if (document.pointerLockElement) document.exitPointerLock(); } catch (err) { /* noop */ }
    if (Audio) Audio.play('fail');

    const ls = $('loseShards');
    const lt = $('loseTime');
    const lm = $('loseMined');
    const ld = $('loseDepth');
    if (ls) ls.textContent = collectedCount() + ' / ' + TOTAL_SHARDS;
    if (lt) lt.textContent = formatTime(elapsed);
    if (lm) lm.textContent = String(mined);
    if (ld) ld.textContent = 'SEA';

    const overlay = $('loseOverlay');
    if (overlay) overlay.classList.remove('hidden');
    const crosshair = $('crosshair');
    if (crosshair) crosshair.style.opacity = '0.25';
    const hint = $('hint');
    if (hint) hint.style.display = 'none';
    highlight.visible = false;
  }

  /* ------------------------------------------------------------------ *
   *  The crumbling rim
   * ------------------------------------------------------------------ */
  const collapse = { radius: HALF - 0.8, timer: COLLAPSE_EVERY, queue: [], qi: 0, frozen: false };
  let collapseWarned = false;

  function triggerCollapse() {
    if (collapse.frozen) return;
    collapseWarned = false;
    collapse.radius = Math.max(MIN_RADIUS, collapse.radius - 1.35);
    const doomed = [];
    for (let t = 1; t <= 5; t++) {
      const list = byType[t] || [];
      for (let i = 0; i < list.length; i++) {
        const rec = list[i];
        if (rec.dead || rec.bridge) continue;
        if (rec.x >= HALF || rec.x < -HALF) continue;
        if (rec.z >= HALF || rec.z < -HALF) continue;
        const d = Math.max(Math.abs(rec.x + 0.5), Math.abs(rec.z + 0.5));
        if (d > collapse.radius) doomed.push(rec);
      }
    }
    doomed.sort(function (a, b) {
      return Math.max(Math.abs(b.x + 0.5), Math.abs(b.z + 0.5)) - Math.max(Math.abs(a.x + 0.5), Math.abs(a.z + 0.5));
    });
    collapse.queue = doomed;
    collapse.qi = 0;
    if (doomed.length > 0) {
      shake = Math.max(shake, 0.55);
      if (Audio) Audio.play('collapse');
      toast('The rim gives way — the isle is shrinking');
    }
  }

  function updateCollapse(dt) {
    if (started && !won && !lost && !collapse.frozen) {
      collapse.timer -= dt;
      if (!collapseWarned && collapse.timer <= 10 && collapse.timer > 0) {
        collapseWarned = true;
        if (Audio) Audio.play('tick');
        toast('10 seconds — the rim is about to give way');
      }
      if (collapse.timer <= 0) {
        collapse.timer = COLLAPSE_EVERY;
        triggerCollapse();
      }
    }
    if (collapse.qi < collapse.queue.length) {
      let removed = 0;
      for (let i = 0; i < 110 && collapse.qi < collapse.queue.length; i++) {
        const rec = collapse.queue[collapse.qi++];
        if (rec.bridge) continue;
        if (removeBlock(rec.x, rec.y, rec.z)) removed++;
      }
      if (removed > 0) {
        for (let t = 1; t <= 5; t++) dirtyTypes.add(t);
        shake = Math.max(shake, 0.12);
      }
      if (collapse.qi >= collapse.queue.length) { collapse.queue = []; collapse.qi = 0; }
    }
    refreshCollapseHud();
  }

  function refreshCollapseHud() {
    const panel = $('collapsePanel');
    if (panel) {
      const urgent = started && !won && !lost && !collapse.frozen && collapse.timer > 0 && collapse.timer <= 10;
      panel.classList.toggle('urgent', urgent);
    }
    const timeEl = $('collapseTime');
    if (timeEl) {
      const t = collapse.frozen ? 0 : Math.max(0, Math.ceil(collapse.timer));
      timeEl.textContent = collapse.frozen ? 'stable' : t + 's';
    }
    const bar = $('collapseBar');
    if (bar) {
      const pct = collapse.frozen ? 100 : clamp(collapse.timer / COLLAPSE_EVERY, 0, 1) * 100;
      bar.style.width = pct.toFixed(1) + '%';
    }
  }

  /* ------------------------------------------------------------------ *
   *  Sky floor and drifting scenery
   * ------------------------------------------------------------------ */
  let worldTime = 0;

  (function buildCloudFloor() {
    const c = document.createElement('canvas');
    c.width = c.height = 256;
    const ctx = c.getContext('2d');
    for (let i = 0; i < 46; i++) {
      const x = hash2(i * 7 + 3, 19) * 256;
      const y = hash2(i * 11 + 5, 23) * 256;
      const r = 16 + hash2(i * 17 + 7, 31) * 34;
      const g = ctx.createRadialGradient(x, y, 0, x, y, r);
      g.addColorStop(0, 'rgba(255,255,255,0.58)');
      g.addColorStop(0.6, 'rgba(255,255,255,0.18)');
      g.addColorStop(1, 'rgba(255,255,255,0)');
      ctx.fillStyle = g;
      ctx.fillRect(x - r, y - r, r * 2, r * 2);
    }
    const tex = new THREE.CanvasTexture(c);
    tex.wrapS = tex.wrapT = THREE.RepeatWrapping;
    tex.repeat.set(4, 4);
    const deck = new THREE.Mesh(
      new THREE.PlaneGeometry(460, 460),
      new THREE.MeshBasicMaterial({ map: tex, transparent: true, opacity: 0.55, depthWrite: false, side: THREE.DoubleSide, fog: false })
    );
    deck.rotation.x = -Math.PI / 2;
    deck.position.y = SKY_FLOOR_Y + 0.5;
    scene.add(deck);
  })();

  let compassTick = 0;
  function updateCompass(dt) {
    compassTick += dt;
    if (compassTick < 0.1) return;
    compassTick = 0;
    let best = null, bestD = Infinity;
    for (let i = 0; i < shards.length; i++) {
      const s = shards[i];
      if (s.collected) continue;
      const dx = s.group.position.x - player.pos.x;
      const dz = s.group.position.z - player.pos.z;
      const d = dx * dx + dz * dz;
      if (d < bestD) { bestD = d; best = s; }
    }
    const needle = $('compassNeedle');
    const distEl = $('compassDist');
    if (!best) {
      if (distEl) distEl.textContent = '—';
      if (needle) needle.style.transform = 'rotate(0deg)';
      return;
    }
    const dx = best.group.position.x - player.pos.x;
    const dz = best.group.position.z - player.pos.z;
    const needed = Math.atan2(-dx, -dz);
    let rel = needed - player.yaw;
    while (rel > Math.PI) rel -= Math.PI * 2;
    while (rel < -Math.PI) rel += Math.PI * 2;
    if (needle) needle.style.transform = 'rotate(' + (-rel * 180 / Math.PI).toFixed(1) + 'deg)';
    if (distEl) distEl.textContent = Math.round(Math.sqrt(bestD)) + 'm';
  }

  function updateScenery(dt) {
    for (let i = 0; i < clouds.length; i++) {
      const c = clouds[i];
      c.position.x += c.userData.speed * dt * 1.6;
      if (c.position.x > 235) c.position.x = -235;
    }
    sea.position.y = -30 + Math.sin(worldTime * 0.55) * 0.1;
    sunGlow.position.copy(sun.position);
    sunGlow.scale.setScalar(124 + Math.sin(worldTime * 0.4) * 3);
    const pos = motes.geo.attributes.position.array;
    const base = motes.base;
    for (let i = 0; i < pos.length / 3; i++) {
      pos[i * 3] = base[i * 3] + Math.sin(worldTime * 0.3 + i) * 1.4;
      pos[i * 3 + 1] = base[i * 3 + 1] + Math.sin(worldTime * 0.45 + i * 1.7) * 0.9;
      pos[i * 3 + 2] = base[i * 3 + 2] + Math.cos(worldTime * 0.26 + i) * 1.4;
    }
    motes.geo.attributes.position.needsUpdate = true;
  }

  /* ------------------------------------------------------------------ *
   *  Fatal error panel
   * ------------------------------------------------------------------ */
  function showFatal(message) {
    if (window.console && console.error) console.error('[SKYFLIP] ' + message);
    const box = $('errorBox');
    if (box) {
      box.classList.remove('hidden');
      const t = $('errorText');
      if (t) t.textContent = message;
    }
  }

  /* ------------------------------------------------------------------ *
   *  Test hook (window.__skyflip)
   * ------------------------------------------------------------------ */
  const hook = {
    version: '4.0.0',
    ready: false,
    started: false,
    shardCount: 0,
    shardTotal: TOTAL_SHARDS,
    gravityFlipped: false,
    won: false,
    lost: false,
    blockType: selectedType,
    blockName: 'Moss',
    collapseIn: COLLAPSE_EVERY,
    collapseRadius: collapse.radius,
    bridgeVisible: false,
    mined: 0,
    flips: 0,
    blocksAlive: 0,
    time: 0,
    fps: 0,
    player: { x: 0, y: 0, z: 0 },
    camera: { x: 0, y: 0, z: 0, yaw: 0, pitch: 0 }
  };

  hook.getState = function () {
    return {
      version: hook.version,
      ready: hook.ready,
      started: hook.started,
      shardCount: hook.shardCount,
      shardTotal: hook.shardTotal,
      gravityFlipped: hook.gravityFlipped,
      won: hook.won,
      lost: hook.lost,
      blockType: hook.blockType,
      blockName: hook.blockName,
      collapseIn: hook.collapseIn,
      collapseRadius: hook.collapseRadius,
      bridgeVisible: hook.bridgeVisible,
      mined: hook.mined,
      flips: hook.flips,
      time: hook.time,
      player: { x: hook.player.x, y: hook.player.y, z: hook.player.z },
      shards: shards.map(function (s) {
        return { x: s.group.position.x, y: s.group.position.y, z: s.group.position.z, collected: s.collected };
      })
    };
  };

  function lookAtPoint(x, y, z) {
    const ex = player.pos.x, ey = player.pos.y + EYE_OFFSET, ez = player.pos.z;
    const dx = x - ex, dy = y - ey, dz = z - ez;
    const horiz = Math.hypot(dx, dz) || 1e-6;
    player.yaw = Math.atan2(-dx, -dz);
    player.pitch = clamp(Math.atan2(dy, horiz), -1.45, 1.45);
  }

  hook.debug = {
    start: function () {
      if (!started) startGame();
      const overlay = $('overlay');
      if (overlay) overlay.classList.add('hidden');
    },
    teleport: function (x, y, z) {
      player.pos.set(x, y, z);
      player.vel.set(0, 0, 0);
      player.onGround = false;
      player.eyeY = y + EYE_OFFSET;
    },
    look: function (yaw, pitch) {
      player.yaw = yaw;
      player.pitch = clamp(pitch, -1.45, 1.45);
    },
    lookAt: function (x, y, z) { lookAtPoint(x, y, z); },
    flip: function () { if (!started) startGame(); flipGravity(); },
    setInverted: function (v) {
      if (!started) startGame();
      if ((player.gravity > 0) !== !!v) flipGravity();
    },
    selectBlock: function (n) { if (n >= 1 && n <= 4) selectBlock(n); },
    target: function () {
      return target.hit
        ? { x: target.x, y: target.y, z: target.z, nx: target.nx, ny: target.ny, nz: target.nz, type: target.t }
        : null;
    },
    mine: function () { mineTarget(); return mined; },
    place: function () { placeBlock(); return getBlock(target.x + target.nx, target.y + target.ny, target.z + target.nz); },
    mineAt: function (x, y, z) {
      const rec = removeBlock(x, y, z);
      if (!rec) return false;
      markDirty(x, y, z, rec.t);
      mined++;
      const info = BLOCK_INFO[rec.t];
      burstParticles(x + 0.5, y + 0.5, z + 0.5, info ? info.chip : 0xffffff, 12);
      return true;
    },
    placeAt: function (x, y, z, t) {
      const before = getBlock(x, y, z);
      if (before) return false;
      addBlock(x, y, z, t || selectedType);
      markDirty(x, y, z, t || selectedType);
      return true;
    },
    collectShard: function (index) { return collectShard(shards[index]); },
    giveShards: function (n) {
      const count = typeof n === 'number' ? n : TOTAL_SHARDS;
      for (let i = 0; i < shards.length && i < count; i++) collectShard(shards[i]);
      return collectedCount();
    },
    shardPositions: function () {
      return shards.map(function (s) {
        return { x: s.group.position.x, y: s.group.position.y, z: s.group.position.z, collected: s.collected };
      });
    },
    blockAt: function (x, y, z) { return getBlock(x, y, z); },
    surfaceAt: function (x, z) { return surfaceTopAt(x, z); },
    removeAt: function (x, y, z) { return removeBlock(x, y, z) ? true : false; },
    setCollapse: function (seconds) { collapse.timer = Math.max(0, seconds); },
    collapseNow: function () { collapse.timer = 0.01; },
    bridgeInfo: function () {
      return bridgeInfo ? { startX: bridgeInfo.startX, endX: bridgeInfo.endX, y: bridgeInfo.y } : null;
    },
    winNow: function () {
      if (!started) startGame();
      hook.debug.giveShards(TOTAL_SHARDS);
      winGame();
    },
    loseNow: function () {
      if (!started) startGame();
      loseGame();
    },
    freeCam: function (px, py, pz, tx, ty, tz) {
      freeCam.active = true;
      freeCam.pos.set(px, py, pz);
      freeCam.target.set(tx, ty, tz);
    },
    clearFreeCam: function () { freeCam.active = false; },
    hideOverlays: function () {
      const a = $('overlay'); if (a) a.classList.add('hidden');
      const b = $('winOverlay'); if (b) b.classList.add('hidden');
      const c = $('loseOverlay'); if (c) c.classList.add('hidden');
    },
    showTitle: function () {
      const a = $('overlay'); if (a) a.classList.remove('hidden');
    },
    hideToast: function () {
      if (toastEl) { toastEl.classList.remove('show'); toastEl.textContent = ''; }
    },
    mute: function (v) {
      soundMuted = !!v;
      if (Audio) Audio.setMuted(soundMuted);
      refreshSoundChip();
    },
    pose: function (x, y, z, yaw, pitch) {
      hook.debug.teleport(x, y, z);
      hook.debug.look(yaw, pitch);
    },
    // Advance the real fixed-step simulation synchronously. Used by the
    // headless play test, where background frame throttling makes wall-clock
    // waits unreliable; the render loop keeps running as usual.
    step: function (seconds) {
      const n = Math.max(1, Math.min(600, Math.ceil((seconds || 0.1) / FIXED_STEP)));
      for (let i = 0; i < n; i++) simulate(FIXED_STEP);
      updateTarget();
      flushDirtyMeshes();
      syncHook();
      renderer.render(scene, camera);
      return hook.getState();
    }
  };

  window.__skyflip = hook;

  function syncHook() {
    hook.ready = true;
    hook.started = started;
    hook.shardCount = collectedCount();
    hook.gravityFlipped = player.gravity > 0;
    hook.won = won;
    hook.lost = lost;
    hook.blockType = selectedType;
    hook.blockName = BLOCK_INFO[selectedType] ? BLOCK_INFO[selectedType].name : 'Moss';
    hook.collapseIn = Math.max(0, collapse.timer);
    hook.collapseRadius = collapse.radius;
    hook.bridgeVisible = bridgeBuilt;
    hook.mined = mined;
    hook.flips = flips;
    hook.blocksAlive = blocks.size;
    hook.time = elapsed;
    hook.player.x = player.pos.x;
    hook.player.y = player.pos.y;
    hook.player.z = player.pos.z;
    hook.camera.x = camera.position.x;
    hook.camera.y = camera.position.y;
    hook.camera.z = camera.position.z;
    hook.camera.yaw = player.yaw;
    hook.camera.pitch = player.pitch;
    hook.fps = lastFps;
  }

  /* ------------------------------------------------------------------ *
   *  Main loop
   * ------------------------------------------------------------------ */
  const fpsEl = $('fps');
  let fpsTime = 0;
  let fpsFrames = 0;
  let lastFps = 0;
  let lastTime = performance.now();
  let runStart = 0;
  const FIXED_STEP = 1 / 60;
  let accumulator = 0;

  function simulate(dt) {
    worldTime += dt;
    mineCooldown = Math.max(0, mineCooldown - dt);
    updatePlayer(dt);
    updateCollapse(dt);
    updateShards(dt, worldTime);
    updateScenery(dt);
    updateParticles(dt);
  }

  function frame(now) {
    requestAnimationFrame(frame);

    let realDt = (now - lastTime) / 1000;
    lastTime = now;
    if (!isFinite(realDt) || realDt < 0) realDt = FIXED_STEP;
    realDt = Math.min(realDt, 0.25);

    accumulator += realDt;
    let steps = 0;
    while (accumulator >= FIXED_STEP && steps < 20) {
      simulate(FIXED_STEP);
      accumulator -= FIXED_STEP;
      steps++;
    }
    if (steps >= 20) accumulator = 0;

    updateTarget();
    if (freeCam.active || !started || won || lost) highlight.visible = false;
    updateCompass(realDt);
    flushDirtyMeshes();
    syncHook();
    renderer.render(scene, camera);

    fpsFrames++;
    fpsTime += realDt;
    if (fpsTime > 0.5) {
      lastFps = Math.round(fpsFrames / fpsTime);
      if (fpsEl) fpsEl.textContent = lastFps + ' FPS';
      fpsTime = 0;
      fpsFrames = 0;
    }
  }

  function onResize() {
    camera.aspect = window.innerWidth / window.innerHeight;
    camera.updateProjectionMatrix();
    renderer.setPixelRatio(LITE ? 1 : Math.min(window.devicePixelRatio || 1, 2));
    renderer.setSize(window.innerWidth, window.innerHeight, false);
  }
  window.addEventListener('resize', onResize);

  refreshShardHud();
  refreshCollapseHud();
  refreshSoundChip();
  syncHook();
  requestAnimationFrame(frame);

  hook.ready = true;
  document.documentElement.setAttribute('data-skyflip', 'ready');
})();
