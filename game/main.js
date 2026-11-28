/* =========================================================================
   SKYFLIP ISLE — a floating voxel sandbox
   Single file, no build step, three.js r13x from ./vendor/three.min.js
   ========================================================================= */
(function () {
  'use strict';

  // ---------------------------------------------------------------- config
  const CS = 8;                 // chunk footprint (x & z)
  const YMIN = -30;             // lowest block layer tracked per column
  const LY = 64;                // layers tracked per column
  const HALF = 24;              // island is 48 x 48 blocks
  const GOLD_Z = -64;           // centre of the distant golden isle
  const BRIDGE_Z0 = -22;        // bridge start (island rim)
  const BRIDGE_Z1 = -50;        // bridge end (golden isle rim)
  const COLLAPSE_MS = 30000;    // rim crumbles this often
  const SHARD_TOTAL = 8;

  const canvasHost = document.getElementById('app');
  const $ = (id) => document.getElementById(id);

  // ------------------------------------------------------------- utilities
  function mulberry32(a) {
    return function () {
      a |= 0; a = (a + 0x6D2B79F5) | 0;
      let t = Math.imul(a ^ (a >>> 15), 1 | a);
      t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
      return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
    };
  }
  const clamp = (v, a, b) => (v < a ? a : v > b ? b : v);
  const lerp = (a, b, t) => a + (b - a) * t;

  // Deterministic hash noise, used for terrain + texture speckles.
  function hash2(x, z, seed) {
    let h = Math.imul(x | 0, 374761393) ^ Math.imul(z | 0, 668265263) ^ Math.imul(seed | 0, 2246822519);
    h = Math.imul(h ^ (h >>> 13), 1274126177);
    return ((h ^ (h >>> 16)) >>> 0) / 4294967296;
  }
  function valueNoise(x, z, seed) {
    const xi = Math.floor(x), zi = Math.floor(z);
    const xf = x - xi, zf = z - zi;
    const u = xf * xf * (3 - 2 * xf), v = zf * zf * (3 - 2 * zf);
    const a = hash2(xi, zi, seed), b = hash2(xi + 1, zi, seed);
    const c = hash2(xi, zi + 1, seed), d = hash2(xi + 1, zi + 1, seed);
    return lerp(lerp(a, b, u), lerp(c, d, u), v);
  }
  function fbm(x, z, seed) {
    return 0.58 * valueNoise(x * 0.13, z * 0.13, seed) +
      0.28 * valueNoise(x * 0.31, z * 0.31, seed + 11) +
      0.14 * valueNoise(x * 0.72, z * 0.72, seed + 37);
  }

  // =====================================================================
  //  PROCEDURAL TEXTURE ATLAS (4 x 4 tiles of 32 px, all drawn in canvas)
  // =====================================================================
  const TILE_PX = 32;
  const ATLAS_N = 4;
  const T = {
    GRASS_TOP: 0, GRASS_SIDE: 1, DIRT: 2, STONE: 3,
    PLANKS_TOP: 4, PLANKS_SIDE: 5, GOLD: 6, GOLD_SIDE: 7,
    DARKSTONE: 8, MOSS: 9, CLOUD: 10, GLOW: 11, LEAF: 12
  };

  let atlasSource = null;

  function makeAtlas() {
    const c = document.createElement('canvas');
    c.width = c.height = TILE_PX * ATLAS_N;
    atlasSource = c;
    const g = c.getContext('2d');
    g.imageSmoothingEnabled = false;
    const rnd = mulberry32(90210);

    function tile(index, paint) {
      const col = index % ATLAS_N, row = (index / ATLAS_N) | 0;
      g.save();
      g.translate(col * TILE_PX, row * TILE_PX);
      g.beginPath(); g.rect(0, 0, TILE_PX, TILE_PX); g.clip();
      paint(g, TILE_PX);
      g.restore();
    }
    function speck(g, size, colors, count, minS, maxS) {
      for (let i = 0; i < count; i++) {
        g.fillStyle = colors[(rnd() * colors.length) | 0];
        const s = minS + ((rnd() * (maxS - minS + 1)) | 0);
        g.fillRect((rnd() * (size - s)) | 0, (rnd() * (size - s)) | 0, s, s);
      }
    }

    tile(T.GRASS_TOP, (g, s) => {
      g.fillStyle = '#4d9330'; g.fillRect(0, 0, s, s);
      speck(g, s, ['#56a136', '#458427', '#60ad3d', '#3a7520', '#6bb845'], 90, 1, 3);
      speck(g, s, ['#70c04a', '#356a1c'], 16, 2, 4);
    });

    tile(T.GRASS_SIDE, (g, s) => {
      g.fillStyle = '#8a5a30'; g.fillRect(0, 0, s, s);
      speck(g, s, ['#96653a', '#7d5029', '#a06f42', '#714723'], 70, 1, 3);
      // jagged green cap
      g.fillStyle = '#5cab37';
      g.fillRect(0, 0, s, 9);
      for (let x = 0; x < s; x++) {
        const d = 2 + ((hash2(x, 3, 7) * 4) | 0);
        g.fillRect(x, 9, 1, d);
      }
      g.fillStyle = '#74c946';
      for (let x = 0; x < s; x += 2) if (rnd() > 0.45) g.fillRect(x, 0, 1, 6);
      g.fillStyle = '#4f9c2d';
      for (let x = 1; x < s; x += 3) if (rnd() > 0.5) g.fillRect(x, 8, 1, 2);
    });

    tile(T.DIRT, (g, s) => {
      g.fillStyle = '#8a5a30'; g.fillRect(0, 0, s, s);
      speck(g, s, ['#96653a', '#7d5029', '#a3744a', '#6c4420', '#9c6a3d'], 110, 1, 3);
    });

    tile(T.STONE, (g, s) => {
      g.fillStyle = '#9ba3ac'; g.fillRect(0, 0, s, s);
      speck(g, s, ['#a7afb8', '#8d959e', '#b3bac2', '#818992', '#949ca5'], 110, 1, 3);
      // a few blocky cracks
      g.fillStyle = '#767e87';
      for (let i = 0; i < 4; i++) {
        const x = (rnd() * s) | 0, y = (rnd() * s) | 0;
        g.fillRect(x, y, 5, 1); g.fillRect(x + 3, y + 2, 1, 4);
      }
    });

    tile(T.DARKSTONE, (g, s) => {
      g.fillStyle = '#6c7480'; g.fillRect(0, 0, s, s);
      speck(g, s, ['#767e8a', '#616974', '#818995', '#565d68'], 100, 1, 4);
    });

    tile(T.PLANKS_TOP, (g, s) => {
      g.fillStyle = '#c08a4a'; g.fillRect(0, 0, s, s);
      for (let r = 0; r < 4; r++) {
        for (let x = 0; x < s; x++) {
          const t = valueNoise(x * 0.4, r * 3.1, 5);
          g.fillStyle = t > 0.62 ? '#cf9a58' : t > 0.34 ? '#bb8345' : '#a97339';
          g.fillRect(x, r * 8, 1, 8);
        }
        g.fillStyle = '#8d5c2c'; g.fillRect(0, r * 8, s, 1);
        g.fillRect(((rnd() * (s - 8)) | 0) + 2, r * 8 + 4, 6, 1);
      }
    });

    tile(T.PLANKS_SIDE, (g, s) => {
      g.fillStyle = '#b9834a'; g.fillRect(0, 0, s, s);
      for (let y = 0; y < s; y++) {
        for (let x = 0; x < s; x++) {
          const t = valueNoise(x * 0.55, y * 0.16, 9);
          g.fillStyle = t > 0.58 ? '#c68f52' : t > 0.3 ? '#b27c42' : '#9d6b36';
          g.fillRect(x, y, 1, 1);
        }
      }
      g.fillStyle = '#7f5527';
      for (let y = 7; y < s; y += 8) g.fillRect(0, y, s, 1);
      for (let y = 0; y < s; y += 8) {
        g.fillRect(3 + ((rnd() * 10) | 0), y + 3, 1, 2);
        g.fillRect(20 + ((rnd() * 8) | 0), y + 4, 1, 2);
      }
    });

    tile(T.GOLD, (g, s) => {
      g.fillStyle = '#f3c33c'; g.fillRect(0, 0, s, s);
      speck(g, s, ['#ffd95c', '#e8b230', '#ffe987', '#d9a225'], 80, 1, 3);
      for (let i = 0; i < 5; i++) {
        g.fillStyle = 'rgba(255,250,200,0.85)';
        g.fillRect((rnd() * (s - 6)) | 0, (rnd() * (s - 6)) | 0, 2, 2);
      }
      // brick-like seams so gold reads as crafted blocks
      g.fillStyle = '#b8860f';
      g.fillRect(0, 0, s, 1); g.fillRect(0, 15, s, 1); g.fillRect(0, 31, s, 1);
      g.fillRect(15, 1, 1, 14); g.fillRect(7, 16, 1, 15);
    });

    tile(T.GOLD_SIDE, (g, s) => {
      g.fillStyle = '#e0ad2a'; g.fillRect(0, 0, s, s);
      speck(g, s, ['#ffd45e', '#c9991f', '#f7c743'], 90, 1, 3);
      g.fillStyle = '#b8860f';
      g.fillRect(0, 0, s, 2); g.fillRect(0, 30, s, 2);
      g.fillStyle = '#ffeaa0';
      g.fillRect(4, 5, 3, 2); g.fillRect(20, 12, 4, 2); g.fillRect(11, 22, 3, 2);
    });

    tile(T.MOSS, (g, s) => {
      g.fillStyle = '#5aa53a'; g.fillRect(0, 0, s, s);
      speck(g, s, ['#69b846', '#4c9330', '#7ac750', '#3f7d27'], 110, 1, 4);
    });

    tile(T.LEAF, (g, s) => {
      g.fillStyle = '#3f9a34'; g.fillRect(0, 0, s, s);
      speck(g, s, ['#4cae3c', '#358a2b', '#5ec04a', '#2c7523', '#6bcb54'], 120, 2, 5);
      g.fillStyle = 'rgba(20,70,18,0.5)';
      for (let i = 0; i < 12; i++) g.fillRect((rnd() * s) | 0, (rnd() * s) | 0, 3, 2);
    });

    tile(T.CLOUD, (g, s) => {
      g.fillStyle = '#ffffff'; g.fillRect(0, 0, s, s);
      speck(g, s, ['#f4fbff', '#e8f4ff'], 40, 2, 6);
    });

    tile(T.GLOW, (g, s) => {
      g.fillStyle = '#ffd25c'; g.fillRect(0, 0, s, s);
      speck(g, s, ['#ffe07a', '#f7be36', '#ffefae', '#e8ac26'], 70, 1, 4);
      g.fillStyle = '#fff6cf';
      g.fillRect(6, 6, 4, 4); g.fillRect(21, 17, 5, 5);
    });

    const tex = new THREE.CanvasTexture(c);
    if ('encoding' in tex) tex.encoding = THREE.sRGBEncoding;
    tex.magFilter = THREE.NearestFilter;
    tex.minFilter = THREE.NearestFilter;
    tex.generateMipmaps = false;
    tex.wrapS = tex.wrapT = THREE.ClampToEdgeWrapping;
    tex.needsUpdate = true;
    return tex;
  }

  // =====================================================================
  //  BLOCK TYPES
  // =====================================================================
  const AIR = 0, GRASS = 1, DIRT = 2, STONE = 3, PLANK = 4, GOLD = 5, DARK = 6, GLOWBLOCK = 7, LEAF = 8;
  const BLOCKS = {
    [GRASS]: { name: 'Grass', top: T.GRASS_TOP, side: T.GRASS_SIDE, bottom: T.DIRT, mineTime: 0.22 },
    [DIRT]: { name: 'Dirt', top: T.DIRT, side: T.DIRT, bottom: T.DIRT, mineTime: 0.2 },
    [STONE]: { name: 'Stone', top: T.STONE, side: T.STONE, bottom: T.STONE, mineTime: 0.36 },
    [PLANK]: { name: 'Planks', top: T.PLANKS_TOP, side: T.PLANKS_SIDE, bottom: T.PLANKS_TOP, mineTime: 0.26 },
    [GOLD]: { name: 'Gold', top: T.GOLD, side: T.GOLD_SIDE, bottom: T.GOLD, mineTime: 0.5 },
    [DARK]: { name: 'Deep Stone', top: T.DARKSTONE, side: T.DARKSTONE, bottom: T.DARKSTONE, mineTime: 0.4 },
    [GLOWBLOCK]: { name: 'Sunstone', top: T.GLOW, side: T.GOLD_SIDE, bottom: T.GLOW, mineTime: 0.5 },
    [LEAF]: { name: 'Leaves', top: T.LEAF, side: T.LEAF, bottom: T.LEAF, mineTime: 0.12 }
  };
  const HOTBAR = [GRASS, DIRT, STONE, PLANK];

  // =====================================================================
  //  VOXEL STORAGE — sparse chunks, each column is a Map of local index
  // =====================================================================
  const chunkStore = new Map();       // "cx,cz" -> chunk
  const dirtyChunks = new Set();

  function ck(cx, cz) { return cx + ',' + cz; }

  function ensureChunk(cx, cz) {
    const key = ck(cx, cz);
    let ch = chunkStore.get(key);
    if (!ch) {
      ch = { cx, cz, key, blocks: new Map(), mesh: null, dirty: true, count: 0 };
      chunkStore.set(key, ch);
      dirtyChunks.add(key);
    }
    return ch;
  }

  function localIndex(lx, lz, ly) { return lx + lz * CS + ly * CS * CS; }
  function decodeIndex(k) {
    const lx = k % CS;
    const lz = ((k / CS) | 0) % CS;
    const ly = (k / (CS * CS)) | 0;
    return [lx, lz, ly];
  }

  function getBlock(x, y, z) {
    if (y < YMIN || y >= YMIN + LY) return AIR;
    const cx = Math.floor(x / CS), cz = Math.floor(z / CS);
    const ch = chunkStore.get(ck(cx, cz));
    if (!ch) return AIR;
    const lx = x - cx * CS, lz = z - cz * CS, ly = y - YMIN;
    return ch.blocks.get(localIndex(lx, lz, ly)) || AIR;
  }

  function isSolid(x, y, z) { return getBlock(x, y, z) !== AIR; }

  function setBlock(x, y, z, id, silent) {
    if (y < YMIN || y >= YMIN + LY) return;
    const cx = Math.floor(x / CS), cz = Math.floor(z / CS);
    const lx = x - cx * CS, lz = z - cz * CS, ly = y - YMIN;
    const idx = localIndex(lx, lz, ly);
    let ch = chunkStore.get(ck(cx, cz));
    if (!ch) {
      if (id === AIR) return;
      ch = ensureChunk(cx, cz);
    }
    const had = ch.blocks.get(idx) || AIR;
    if (had === id) return;
    if (id === AIR) ch.blocks.delete(idx); else ch.blocks.set(idx, id);
    ch.count += (id === AIR ? -1 : (had === AIR ? 1 : 0));
    ch.dirty = true;
    dirtyChunks.add(ch.key);
    if (!silent) {
      // neighbouring chunks need a rebuild when we touch a border face
      if (lx === 0) markDirty(cx - 1, cz);
      if (lx === CS - 1) markDirty(cx + 1, cz);
      if (lz === 0) markDirty(cx, cz - 1);
      if (lz === CS - 1) markDirty(cx, cz + 1);
    }
  }
  function markDirty(cx, cz) {
    const ch = chunkStore.get(ck(cx, cz));
    if (ch) { ch.dirty = true; dirtyChunks.add(ch.key); }
  }

  // =====================================================================
  //  RENDERER / SCENE / SKY
  // =====================================================================
  let renderer, scene, camera, atlasTex, blockMaterial;
  const SHADOW_RANGE = 78;

  function initRenderer() {
    renderer = new THREE.WebGLRenderer({ antialias: true, powerPreference: 'high-performance' });
    renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));
    renderer.setSize(window.innerWidth, window.innerHeight);
    renderer.shadowMap.enabled = true;
    renderer.shadowMap.type = THREE.PCFSoftShadowMap;
    if ('outputEncoding' in renderer) renderer.outputEncoding = THREE.sRGBEncoding;
    renderer.setClearColor(0xcdeaff, 1);
    canvasHost.appendChild(renderer.domElement);

    scene = new THREE.Scene();
    scene.fog = new THREE.Fog(0xd6efff, 150, 420);

    camera = new THREE.PerspectiveCamera(72, window.innerWidth / window.innerHeight, 0.08, 1200);

    atlasTex = makeAtlas();
    blockMaterial = new THREE.MeshLambertMaterial({
      map: atlasTex,
      vertexColors: true
    });
  }

  let skyDome, sunSprite, sunLight, hemiLight;

  function initSky() {
    const uniforms = {
      topColor: { value: new THREE.Color(0x3a8fdd) },
      midColor: { value: new THREE.Color(0x92d3ff) },
      bottomColor: { value: new THREE.Color(0xe8f7ff) },
      sunDir: { value: new THREE.Vector3(0.55, 0.62, -0.55).normalize() },
      sunColor: { value: new THREE.Color(0xfff3c4) }
    };
    const skyMat = new THREE.ShaderMaterial({
      uniforms,
      side: THREE.BackSide,
      depthWrite: false,
      fog: false,
      vertexShader: `
        varying vec3 vDir;
        void main() {
          vDir = normalize(position);
          gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
        }`,
      fragmentShader: `
        uniform vec3 topColor; uniform vec3 midColor; uniform vec3 bottomColor;
        uniform vec3 sunDir; uniform vec3 sunColor;
        varying vec3 vDir;
        void main() {
          vec3 d = normalize(vDir);
          float h = clamp(d.y * 0.5 + 0.5, 0.0, 1.0);
          vec3 col = mix(bottomColor, midColor, smoothstep(0.30, 0.56, h));
          col = mix(col, topColor, smoothstep(0.55, 0.95, h));
          float s = max(dot(d, normalize(sunDir)), 0.0);
          col += sunColor * (pow(s, 220.0) * 1.4 + pow(s, 12.0) * 0.20);
          gl_FragColor = vec4(col, 1.0);
        }`
    });
    skyDome = new THREE.Mesh(new THREE.SphereGeometry(700, 32, 20), skyMat);
    skyDome.frustumCulled = false;
    scene.add(skyDome);

    // billboard sun with a soft halo drawn on canvas
    const sc = document.createElement('canvas');
    sc.width = sc.height = 128;
    const sg = sc.getContext('2d');
    const grad = sg.createRadialGradient(64, 64, 4, 64, 64, 64);
    grad.addColorStop(0, 'rgba(255,255,240,1)');
    grad.addColorStop(0.22, 'rgba(255,246,190,0.95)');
    grad.addColorStop(0.5, 'rgba(255,228,130,0.35)');
    grad.addColorStop(1, 'rgba(255,220,120,0)');
    sg.fillStyle = grad;
    sg.fillRect(0, 0, 128, 128);
    const sunTex = new THREE.CanvasTexture(sc);
    sunSprite = new THREE.Sprite(new THREE.SpriteMaterial({
      map: sunTex, transparent: true, depthWrite: false, depthTest: false, fog: false,
      blending: THREE.AdditiveBlending
    }));
    sunSprite.scale.set(150, 150, 1);
    sunSprite.position.set(230, 300, -260);
    sunSprite.renderOrder = -1;
    scene.add(sunSprite);
  }

  function initLights() {
    hemiLight = new THREE.HemisphereLight(0xbfe4ff, 0x8a9a6a, 0.52);
    scene.add(hemiLight);

    sunLight = new THREE.DirectionalLight(0xfff4d8, 0.98);
    sunLight.position.set(46, 82, 28);
    sunLight.castShadow = true;
    sunLight.shadow.mapSize.set(2048, 2048);
    const cam = sunLight.shadow.camera;
    cam.left = -SHADOW_RANGE; cam.right = SHADOW_RANGE;
    cam.top = SHADOW_RANGE; cam.bottom = -SHADOW_RANGE;
    cam.near = 1; cam.far = 280;
    sunLight.shadow.bias = -0.0009;
    sunLight.shadow.normalBias = 0.035;
    scene.add(sunLight);
    scene.add(sunLight.target);

    // cool bounce light from the cloud sea below keeps the underside readable
    const bounce = new THREE.DirectionalLight(0xcfe8ff, 0.42);
    bounce.position.set(-30, -60, 18);
    scene.add(bounce);
    scene.add(bounce.target);
  }

  // =====================================================================
  //  CHUNK MESHING — one merged geometry per chunk, baked face light + AO
  // =====================================================================
  const FACES = [
    { n: [1, 0, 0], a: [0, 0, -1], b: [0, 1, 0], v: [[1, 0, 1], [1, 0, 0], [1, 1, 0], [1, 1, 1]], shade: 0.82, key: 'side' },
    { n: [-1, 0, 0], a: [0, 0, 1], b: [0, 1, 0], v: [[0, 0, 0], [0, 0, 1], [0, 1, 1], [0, 1, 0]], shade: 0.74, key: 'side' },
    { n: [0, 1, 0], a: [1, 0, 0], b: [0, 0, -1], v: [[0, 1, 1], [1, 1, 1], [1, 1, 0], [0, 1, 0]], shade: 1.0, key: 'top' },
    { n: [0, -1, 0], a: [1, 0, 0], b: [0, 0, 1], v: [[0, 0, 0], [1, 0, 0], [1, 0, 1], [0, 0, 1]], shade: 0.52, key: 'bottom' },
    { n: [0, 0, 1], a: [1, 0, 0], b: [0, 1, 0], v: [[0, 0, 1], [1, 0, 1], [1, 1, 1], [0, 1, 1]], shade: 0.9, key: 'side' },
    { n: [0, 0, -1], a: [-1, 0, 0], b: [0, 1, 0], v: [[1, 0, 0], [0, 0, 0], [0, 1, 0], [1, 1, 0]], shade: 0.66, key: 'side' }
  ];
  const UV_ORDER = [[0, 0], [1, 0], [1, 1], [0, 1]];
  const AO_SIGNS = [[-1, -1], [1, -1], [1, 1], [-1, 1]];
  const AO_LEVEL = [0.58, 0.75, 0.89, 1.0];
  const QUAD_TRI = [0, 1, 2, 0, 2, 3];

  function tileUV(tileIndex, u, v) {
    const col = tileIndex % ATLAS_N, row = (tileIndex / ATLAS_N) | 0;
    const pad = 0.5 / (TILE_PX * ATLAS_N);
    const u0 = col / ATLAS_N + pad, u1 = (col + 1) / ATLAS_N - pad;
    const v1 = 1 - row / ATLAS_N - pad, v0 = 1 - (row + 1) / ATLAS_N + pad;
    return [lerp(u0, u1, u), lerp(v0, v1, v)];
  }

  function buildChunkGeometry(ch) {
    const pos = [], nor = [], uvs = [], cols = [];
    const baseX = ch.cx * CS, baseZ = ch.cz * CS;

    ch.blocks.forEach((id, key) => {
      const def = BLOCKS[id];
      if (!def) return;
      const [lx, lz, ly] = decodeIndex(key);
      const wx = baseX + lx, wy = YMIN + ly, wz = baseZ + lz;

      for (let f = 0; f < 6; f++) {
        const face = FACES[f];
        const nx = wx + face.n[0], ny = wy + face.n[1], nz = wz + face.n[2];
        if (isSolid(nx, ny, nz)) continue;
        const tile = def[face.key];

        // two triangles per quad: (v0 v1 v2) (v0 v2 v3)
        for (let k = 0; k < 6; k++) {
          const vi = QUAD_TRI[k];
          const vtx = face.v[vi];
          pos.push(wx + vtx[0], wy + vtx[1], wz + vtx[2]);
          nor.push(face.n[0], face.n[1], face.n[2]);

          const [u, v] = UV_ORDER[vi];
          const [tu, tv] = tileUV(tile, u, v);
          uvs.push(tu, tv);

          // ambient occlusion from the three blocks hugging this corner
          const sa = AO_SIGNS[vi][0], sb = AO_SIGNS[vi][1];
          const s1 = isSolid(wx + face.n[0] + face.a[0] * sa, wy + face.n[1] + face.a[1] * sa, wz + face.n[2] + face.a[2] * sa) ? 1 : 0;
          const s2 = isSolid(wx + face.n[0] + face.b[0] * sb, wy + face.n[1] + face.b[1] * sb, wz + face.n[2] + face.b[2] * sb) ? 1 : 0;
          const cr = isSolid(
            wx + face.n[0] + face.a[0] * sa + face.b[0] * sb,
            wy + face.n[1] + face.a[1] * sa + face.b[1] * sb,
            wz + face.n[2] + face.a[2] * sa + face.b[2] * sb
          ) ? 1 : 0;
          const ao = (s1 && s2) ? 0 : 3 - (s1 + s2 + cr);
          const light = face.shade * AO_LEVEL[ao];
          cols.push(light, light, light);
        }
      }
    });

    if (!pos.length) return null;
    const geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
    geo.setAttribute('normal', new THREE.Float32BufferAttribute(nor, 3));
    geo.setAttribute('uv', new THREE.Float32BufferAttribute(uvs, 2));
    geo.setAttribute('color', new THREE.Float32BufferAttribute(cols, 3));
    geo.computeBoundingSphere();
    geo.computeBoundingBox();
    return geo;
  }

  function rebuildChunk(ch) {
    const geo = buildChunkGeometry(ch);
    if (ch.mesh) {
      scene.remove(ch.mesh);
      ch.mesh.geometry.dispose();
      ch.mesh = null;
    }
    if (geo) {
      const mesh = new THREE.Mesh(geo, blockMaterial);
      mesh.castShadow = true;
      mesh.receiveShadow = true;
      mesh.position.set(0, 0, 0);
      mesh.matrixAutoUpdate = false;
      mesh.updateMatrix();
      scene.add(mesh);
      ch.mesh = mesh;
    }
    ch.dirty = false;
  }

  function flushDirtyChunks() {
    if (!dirtyChunks.size) return;
    const keys = Array.from(dirtyChunks);
    dirtyChunks.clear();
    for (const k of keys) {
      const ch = chunkStore.get(k);
      if (ch && ch.dirty) rebuildChunk(ch);
    }
  }

  // Rebuild every chunk touching a world-space box (used after worldgen edits).
  function rebuildAll() {
    chunkStore.forEach((ch) => { ch.dirty = true; dirtyChunks.add(ch.key); });
    flushDirtyChunks();
  }

  // =====================================================================
  //  WORLD GENERATION — island, caves, golden isle
  // =====================================================================
  const BASE_TOP = 11;

  // Superellipse distance: gives a chunky rounded-square footprint.
  function isleDistance(x, z) {
    const ax = Math.abs(x + 0.5), az = Math.abs(z + 0.5);
    return Math.pow(Math.pow(ax, 4) + Math.pow(az, 4), 0.25);
  }

  function topHeight(x, z) {
    const d = isleDistance(x, z);
    if (d > HALF) return null;
    let h = (fbm(x, z, 3) - 0.5) * 6.0 + (valueNoise(x * 0.55, z * 0.55, 91) - 0.5) * 1.6;
    // keep a gentle spawn meadow in the middle
    const ds = Math.hypot(x + 0.5, z + 0.5);
    if (ds < 9) h = lerp(h, -0.4, (1 - ds / 9) * 0.7);
    // flatten the north dock so the golden bridge lands cleanly
    if (z < -17 && Math.abs(x) < 5) h = lerp(h, 0, clamp((Math.abs(x) < 4 ? 1 : 0.6) * (z < -19 ? 1 : 0.6), 0, 1));
    // slightly raised, crunchy rim
    const rim = clamp((d - (HALF - 3)) / 3, 0, 1);
    h += rim * 0.9;
    return BASE_TOP + Math.round(h);
  }

  function islandDepth(x, z, top) {
    const d = isleDistance(x, z);
    const t = Math.sqrt(Math.max(0, 1 - Math.pow(clamp(d / (HALF - 0.5), 0, 1), 2.1)));
    return Math.max(2, Math.round(t * 15 + 1));
  }

  // Cave pockets. Each one hosts exactly one Sky Shard.
  const CAVE_SPOTS = [
    { x: -13, y: 2, z: 7, r: 4.6 },
    { x: 12, y: 3, z: 9, r: 4.4 },
    { x: 7, y: -1, z: -12, r: 5.0 },
    { x: -9, y: 0, z: -13, r: 4.3 },
    { x: 0, y: -4, z: 1, r: 5.6 },
    { x: -17, y: 4, z: -4, r: 3.9 },
    { x: 16, y: 0, z: -4, r: 4.1 },
    { x: 2, y: 5, z: 15, r: 4.0 }
  ];
  // extra decorative pockets (no shard)
  const EXTRA_CAVES = [
    { x: -4, y: 6, z: -8, r: 3.2 },
    { x: 18, y: 6, z: 4, r: 3.0 },
    { x: -18, y: 7, z: 13, r: 2.8 },
    { x: 6, y: 7, z: 18, r: 2.9 }
  ];

  const shardSpawns = [];
  let spawnPoint = new THREE.Vector3(0, 20, 0);

  function carveSphere(cx, cy, cz, r, seed) {
    const ri = Math.ceil(r + 1);
    for (let x = Math.floor(cx - ri); x <= cx + ri; x++) {
      for (let y = Math.floor(cy - ri); y <= cy + ri; y++) {
        for (let z = Math.floor(cz - ri); z <= cz + ri; z++) {
          const dx = (x + 0.5 - cx), dy = (y + 0.5 - cy) * 1.25, dz = (z + 0.5 - cz);
          const dist = Math.sqrt(dx * dx + dy * dy + dz * dz);
          const wobble = 0.78 + 0.42 * valueNoise(x * 0.42, z * 0.42 + y * 0.31, seed);
          if (dist < r * wobble) setBlock(x, y, z, AIR, true);
        }
      }
    }
  }

  function carveTunnel(a, b, r, seed) {
    const steps = Math.ceil(a.distanceTo(b) * 2);
    for (let i = 0; i <= steps; i++) {
      const t = i / steps;
      const x = lerp(a.x, b.x, t) + Math.sin(t * 9 + seed) * 1.1;
      const y = lerp(a.y, b.y, t) + Math.cos(t * 7 + seed) * 0.8;
      const z = lerp(a.z, b.z, t) + Math.sin(t * 5 + seed * 2) * 1.1;
      carveSphere(x, y, z, r, seed + i);
    }
  }

  function generateIsland() {
    // ---- solid body
    for (let x = -HALF; x < HALF; x++) {
      for (let z = -HALF; z < HALF; z++) {
        const top = topHeight(x, z);
        if (top === null) continue;
        const depth = islandDepth(x, z, top);
        const bottom = top - depth;
        for (let y = bottom; y <= top; y++) {
          let id;
          if (y === top) id = GRASS;
          else if (y > top - 3) id = DIRT;
          else if (y < bottom + 2) id = DARK;
          else id = STONE;
          // a sprinkle of dark deep stone for colour variation
          if (id === STONE && y < top - 8 && hash2(x, z * 7 + y, 4) > 0.82) id = DARK;
          setBlock(x, y, z, id, true);
        }
      }
    }

    // ---- cave network
    const seeds = [17, 29, 41, 53, 67, 71, 83, 97, 101, 113, 127, 139];
    CAVE_SPOTS.forEach((c, i) => carveSphere(c.x, c.y, c.z, c.r, seeds[i % seeds.length]));
    EXTRA_CAVES.forEach((c, i) => carveSphere(c.x, c.y, c.z, c.r, seeds[(i + 4) % seeds.length]));

    // connect adjacent caverns with worm tunnels
    const all = CAVE_SPOTS.concat(EXTRA_CAVES);
    for (let i = 0; i < all.length; i++) {
      const a = all[i], b = all[(i + 1) % all.length];
      carveTunnel(
        new THREE.Vector3(a.x, a.y, a.z),
        new THREE.Vector3(b.x, b.y, b.z),
        2.0 + (i % 3) * 0.35,
        seeds[(i + 6) % seeds.length]
      );
    }

    // ---- shard anchors: find a cave floor near each primary pocket
    CAVE_SPOTS.forEach((c, i) => {
      let best = null;
      for (let y = c.y + 4; y >= c.y - c.r - 2; y--) {
        for (let attempt = 0; attempt < 24; attempt++) {
          const ox = Math.round((hash2(i, attempt, 51) - 0.5) * (c.r * 1.1));
          const oz = Math.round((hash2(attempt, i, 77) - 0.5) * (c.r * 1.1));
          const x = c.x + ox, z = c.z + oz;
          if (isSolid(x, y, z) || isSolid(x, y + 1, z) || isSolid(x, y + 2, z)) continue;
          if (!isSolid(x, y - 1, z)) continue;
          if (isSolid(x + 1, y + 1, z) && isSolid(x - 1, y + 1, z) && isSolid(x, y + 1, z + 1) && isSolid(x, y + 1, z - 1)) continue;
          best = new THREE.Vector3(x + 0.5, y + 0.35, z + 0.5);
          break;
        }
        if (best) break;
      }
      if (!best) best = new THREE.Vector3(c.x + 0.5, c.y + 1, c.z + 0.5);
      shardSpawns.push(best);
    });

    // ---- scattered trees + boulders keep the crown cheerful
    const treeSpots = [
      [-8, -4], [10, -8], [-14, 11], [14, 3], [-5, 14],
      [18, -12], [-19, -7], [6, -15], [-11, 4], [9, 12], [-16, -14], [17, 14]
    ];
    treeSpots.forEach(([tx, tz], i) => plantTree(tx, tz, i));

    const rockSpots = [[-3, -10], [13, -16], [-12, 17], [19, 6], [-20, 3]];
    rockSpots.forEach(([rx, rz], i) => {
      const top = topHeight(rx, rz);
      if (top === null) return;
      const n = 2 + ((hash2(rx, rz, 31) * 3) | 0);
      for (let k = 0; k < n; k++) {
        const ox = Math.round((hash2(k, i, 17) - 0.5) * 3);
        const oz = Math.round((hash2(i, k, 23) - 0.5) * 3);
        const t2 = topHeight(rx + ox, rz + oz);
        if (t2 === null) continue;
        setBlock(rx + ox, t2 + 1, rz + oz, k === 0 ? DARK : STONE, true);
        if (k === 0) setBlock(rx + ox, t2 + 2, rz + oz, STONE, true);
      }
    });

    // ---- spawn / camera start
    const sx = 0, sz = 4;
    const st = topHeight(sx, sz) || BASE_TOP;
    spawnPoint.set(sx + 0.5, st + 1.9, sz + 0.5);
  }

  function plantTree(x, z, seed) {
    const top = topHeight(x, z);
    if (top === null) return;
    if (z < -16 && Math.abs(x) < 6) return; // keep the dock clear
    const trunkH = 3 + ((hash2(x, z, seed + 5) * 3) | 0);
    for (let i = 1; i <= trunkH; i++) setBlock(x, top + i, z, PLANK, true);
    const cy = top + trunkH;
    for (let dx = -2; dx <= 2; dx++) {
      for (let dz = -2; dz <= 2; dz++) {
        for (let dy = -1; dy <= 2; dy++) {
          const r = Math.abs(dx) + Math.abs(dz) + Math.abs(dy) * 1.6;
          if (r > 3.5) continue;
          if (dx === 0 && dz === 0 && dy <= 0) continue;
          if (r > 2.6 && dy <= -1) continue;
          if (getBlock(x + dx, cy + dy, z + dz) !== AIR) continue;
          setBlock(x + dx, cy + dy, z + dz, LEAF, true);
        }
      }
    }
    setBlock(x, cy + 1, z, LEAF, true);
  }

  // ---- the distant golden isle + its little spire
  function generateGoldenIsle() {
    const size = 13;
    for (let x = -size; x < size; x++) {
      for (let z = -size; z < size; z++) {
        const ax = Math.abs(x + 0.5), az = Math.abs(z + 0.5);
        const d = Math.pow(Math.pow(ax, 4) + Math.pow(az, 4), 0.25);
        if (d > size - 0.4) continue;
        const wz = GOLD_Z + z;
        const h = (fbm(x * 1.4, z * 1.4, 61) - 0.5) * 2.4;
        const top = BASE_TOP + Math.round(h * (d / size));
        const depth = Math.round(10 * Math.sqrt(Math.max(0, 1 - Math.pow(d / size, 2))));
        for (let y = top - Math.max(1, depth); y <= top; y++) {
          let id = GOLD;
          if (y < top - 4) id = (y % 4 === 0) ? GLOWBLOCK : GOLD;
          else if (y < top) id = GOLD;
          else id = GOLD;
          if (y === top && hash2(x, z, 13) > 0.88) id = GLOWBLOCK;
          setBlock(x, y, wz, id, true);
        }
      }
    }
    // spire at the centre — a landmark visible from the main isle
    for (let y = BASE_TOP + 1; y <= BASE_TOP + 9; y++) {
      const r = y > BASE_TOP + 7 ? 1 : 2;
      for (let x = -r; x <= r; x++) for (let z = -r; z <= r; z++) {
        if (Math.abs(x) === r && Math.abs(z) === r && r > 1) continue;
        setBlock(x, y, GOLD_Z + z, GLOWBLOCK, true);
      }
    }
    for (let y = BASE_TOP + 10; y <= BASE_TOP + 11; y++) setBlock(0, y, GOLD_Z, GLOWBLOCK, true);
  }

  // =====================================================================
  //  CLOUDS — instanced puffs drifting below the isle
  // =====================================================================
  let clouds = null;
  const cloudPuffs = [];
  const CLOUD_COUNT = 400;

    function initClouds() {
    const geo = new THREE.BoxGeometry(1, 1, 1);
    const mat = new THREE.MeshLambertMaterial({ color: 0xeef7ff, emissive: 0x6f96b4, emissiveIntensity: 0.3, fog: true });
    const mesh = new THREE.InstancedMesh(geo, mat, CLOUD_COUNT);
    mesh.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
    mesh.frustumCulled = false;
    scene.add(mesh);

    const rnd = mulberry32(2468);
    const CELL = 5.2;

    // chunky voxel clouds: a random walk over a coarse grid, then boxes on it
    function addCloud(cx, cy, cz, steps, seed) {
      const cells = new Map();
      let gx = 0, gy = 0, gz = 0;
      cells.set('0,0,0', true);
      for (let s = 0; s < steps; s++) {
        const dir = (rnd() * 3) | 0;
        const sign = rnd() > 0.5 ? 1 : -1;
        if (dir === 0) gx += sign;
        else if (dir === 1) gz += sign;
        else if (rnd() > 0.65) gy += 1;
        if (Math.abs(gx) + Math.abs(gz) > 5) { gx = 0; gz = 0; }
        cells.set(gx + ',' + gy + ',' + gz, true);
      }
      const drift = 0.3 + rnd() * 0.45;
      cells.forEach((_, key) => {
        const [x, y, z] = key.split(',').map(Number);
        if (cloudPuffs.length >= CLOUD_COUNT) return;
        cloudPuffs.push({
          x: cx + x * CELL,
          y: cy + y * CELL * 0.75,
          z: cz + z * CELL,
          sx: CELL * (1.05 + rnd() * 0.35),
          sy: CELL * (1.1 + rnd() * 0.6),
          sz: CELL * (1.0 + rnd() * 0.35),
          rot: 0,
          drift
        });
      });
    }

    for (let c = 0; c < 20; c++) {
      const angle = (c / 20) * Math.PI * 2 + rnd() * 0.5;
      const radius = 60 + rnd() * 180;
      addCloud(
        Math.cos(angle) * radius,
        -30 + rnd() * 22,
        Math.sin(angle) * radius - 40,
        7 + ((rnd() * 6) | 0), c
      );
    }
    // cloud sea directly under the isle so the flipped view has depth
    for (let c = 0; c < 9; c++) {
      const a = (c / 9) * Math.PI * 2 + 0.4;
      const r = 34 + rnd() * 58;
      addCloud(Math.cos(a) * r, -58 + rnd() * 7, Math.sin(a) * r - 14, 8 + ((rnd() * 5) | 0), c + 40);
    }
    while (cloudPuffs.length > CLOUD_COUNT) cloudPuffs.pop();
    mesh.count = cloudPuffs.length;
    clouds = { mesh, dummy: new THREE.Object3D() };
    updateCloudMatrices(0);
  }

  function updateCloudMatrices(dt) {
    if (!clouds) return;
    const d = clouds.dummy;
    for (let i = 0; i < cloudPuffs.length; i++) {
      const p = cloudPuffs[i];
      if (dt) {
        p.x += p.drift * dt * 1.4;
        if (p.x > 300) p.x -= 600;
      }
      d.position.set(p.x, p.y, p.z);
      d.scale.set(p.sx, p.sy, p.sz);
      d.rotation.set(0, p.rot, 0);
      d.updateMatrix();
      clouds.mesh.setMatrixAt(i, d.matrix);
    }
    clouds.mesh.instanceMatrix.needsUpdate = true;
  }
  // =====================================================================
  //  PLAYER — first person controller with flippable gravity
  // =====================================================================
  const player = {
    pos: new THREE.Vector3(0, 22, 0),
    vel: new THREE.Vector3(),
    yaw: 0.35,
    pitch: -0.16,
    roll: 0,
    flipped: false,
    onGround: false,
    radius: 0.34,
    half: 0.9,
    eye: 0.72,
    walkSpeed: 4.7,
    sprintSpeed: 7.3,
    jumpSpeed: 8.6,
    coyote: 0,
    jumpBuffer: 0
  };
  const keys = Object.create(null);
  const game = {
    state: 'menu',        // menu | playing | paused | won
    startedAt: 0,
    elapsed: 0,
    shards: 0,
    selected: 0,
    nextCollapseAt: 0,
    collapses: 0,
    bridgesBuilt: false
  };

  function gravitySign() { return player.flipped ? -1 : 1; }

  // ---------------------------------------------------------------- input
  function initInput() {
    window.addEventListener('keydown', (e) => {
      if (e.repeat) { keys[e.code] = true; return; }
      keys[e.code] = true;
      if (e.code === 'KeyF' && game.state === 'playing') { e.preventDefault(); toggleGravity(); }
      if (e.code === 'KeyE' && game.state === 'playing') { e.preventDefault(); placeSelectedBlock(); }
      if (e.code === 'Space') { e.preventDefault(); player.jumpBuffer = 0.16; }
      if (/^Digit[1-4]$/.test(e.code)) selectSlot(parseInt(e.code.slice(5), 10) - 1);
      if (e.code === 'KeyP' && game.state === 'playing') pauseGame();
    });
    window.addEventListener('keyup', (e) => { keys[e.code] = false; });
    window.addEventListener('blur', () => { for (const k in keys) keys[k] = false; });

    document.addEventListener('mousemove', (e) => {
      if (document.pointerLockElement !== renderer.domElement) return;
      if (game.state !== 'playing') return;
      const s = 0.0023;
      player.yaw -= e.movementX * s;
      player.pitch -= e.movementY * s;
      player.pitch = clamp(player.pitch, -1.5, 1.5);
    });

    renderer.domElement.addEventListener('mousedown', (e) => {
      if (game.state === 'playing' && document.pointerLockElement === renderer.domElement) {
        if (e.button === 0) mineLookedAtBlock();
        else if (e.button === 2) placeSelectedBlock();
      }
      if (e.button === 0 && (game.state === 'menu' || game.state === 'paused')) {
        // handled by the buttons; nothing to do here
      }
    });
    renderer.domElement.addEventListener('contextmenu', (e) => e.preventDefault());

    document.addEventListener('pointerlockchange', () => {
      if (document.pointerLockElement !== renderer.domElement && game.state === 'playing') {
        pauseGame();
      }
    });

    $('startBtn').addEventListener('click', () => startGame());
    $('resumeBtn').addEventListener('click', () => resumeGame());
    $('againBtn').addEventListener('click', () => { window.location.reload(); });
  }

  function requestLock() {
    const el = renderer.domElement;
    if (el.requestPointerLock) el.requestPointerLock();
  }

  // ---------------------------------------------------------------- audio
  let audioCtx = null, masterGain = null;
  function ensureAudio() {
    if (audioCtx) return audioCtx;
    const AC = window.AudioContext || window.webkitAudioContext;
    if (!AC) return null;
    audioCtx = new AC();
    masterGain = audioCtx.createGain();
    masterGain.gain.value = 0.32;
    masterGain.connect(audioCtx.destination);
    return audioCtx;
  }

  function tone(freq, dur, type, vol, slideTo, delay) {
    const ctx = ensureAudio();
    if (!ctx) return;
    const t0 = ctx.currentTime + (delay || 0);
    const osc = ctx.createOscillator();
    const g = ctx.createGain();
    osc.type = type || 'square';
    osc.frequency.setValueAtTime(freq, t0);
    if (slideTo) osc.frequency.exponentialRampToValueAtTime(Math.max(30, slideTo), t0 + dur);
    g.gain.setValueAtTime(0.0001, t0);
    g.gain.exponentialRampToValueAtTime(vol || 0.15, t0 + 0.012);
    g.gain.exponentialRampToValueAtTime(0.0001, t0 + dur);
    osc.connect(g); g.connect(masterGain);
    osc.start(t0);
    osc.stop(t0 + dur + 0.03);
  }

  function sfx(kind) {
    switch (kind) {
      case 'mine':
        tone(190, 0.1, 'square', 0.16, 95);
        tone(420, 0.05, 'triangle', 0.08, 200);
        break;
      case 'place':
        tone(280, 0.08, 'triangle', 0.15, 420);
        break;
      case 'shard':
        tone(660, 0.12, 'sine', 0.22, 880);
        tone(990, 0.16, 'sine', 0.16, 1320, 0.07);
        tone(1480, 0.22, 'sine', 0.1, 1760, 0.15);
        break;
      case 'flip':
        tone(520, 0.18, 'sine', 0.18, 240);
        tone(240, 0.22, 'triangle', 0.1, 620, 0.06);
        break;
      case 'collapse':
        tone(120, 0.5, 'sawtooth', 0.16, 48);
        tone(70, 0.7, 'triangle', 0.12, 34, 0.1);
        break;
      case 'win':
        [523, 659, 784, 1046].forEach((f, i) => tone(f, 0.5, 'sine', 0.2, f, i * 0.12));
        [261, 392].forEach((f, i) => tone(f, 1.2, 'triangle', 0.12, f, 0.5 + i * 0.05));
        break;
      case 'bridge':
        tone(392, 0.3, 'triangle', 0.12, 523);
        tone(784, 0.4, 'sine', 0.1, 1046, 0.1);
        break;
    }
  }

  // ------------------------------------------------------------- particles
  // Pooled cubes with a shared material per colour: cheap, and unlike
  // InstancedMesh.instanceColor this path tints reliably in every build.
  const MAX_PARTICLES = 200;
  const particles = [];
  const particleMats = new Map();
  let particleGeo = null;
  const BLOCK_COLORS = {
    [GRASS]: 0x63b83c, [DIRT]: 0x8a5a30, [STONE]: 0x9ba3ac,
    [PLANK]: 0xb9834a, [GOLD]: 0xf3c33c, [DARK]: 0x6c7480, [GLOWBLOCK]: 0xffe987,
    [LEAF]: 0x4cae3c
  };

  function particleMaterial(colorHex) {
    let mat = particleMats.get(colorHex);
    if (!mat) {
      mat = new THREE.MeshBasicMaterial({ color: colorHex, fog: true });
      particleMats.set(colorHex, mat);
    }
    return mat;
  }

  function initParticles() {
    particleGeo = new THREE.BoxGeometry(1, 1, 1);
    for (let i = 0; i < MAX_PARTICLES; i++) {
      const mesh = new THREE.Mesh(particleGeo, particleMaterial(0xffffff));
      mesh.visible = false;
      mesh.frustumCulled = false;
      scene.add(mesh);
      particles.push({
        alive: false, mesh,
        pos: new THREE.Vector3(), vel: new THREE.Vector3(),
        life: 0, maxLife: 1, size: 0.2, gravity: 1
      });
    }
  }

  function emitParticles(x, y, z, colorHex, count, speed, size, life, gravityScale) {
    let spawned = 0;
    for (let i = 0; i < particles.length && spawned < count; i++) {
      const p = particles[i];
      if (p.alive) continue;
      p.alive = true;
      p.mesh.material = particleMaterial(colorHex);
      p.mesh.visible = true;
      p.pos.set(x + (Math.random() - 0.5) * 0.7, y + (Math.random() - 0.5) * 0.7, z + (Math.random() - 0.5) * 0.7);
      p.vel.set((Math.random() - 0.5) * speed, Math.random() * speed * 0.85 + 0.6, (Math.random() - 0.5) * speed);
      p.maxLife = life * (0.7 + Math.random() * 0.6);
      p.life = p.maxLife;
      p.size = size * (0.7 + Math.random() * 0.7);
      p.gravity = gravityScale;
      spawned++;
    }
  }

  function updateParticles(dt) {
    const g = gravitySign();
    for (let i = 0; i < particles.length; i++) {
      const p = particles[i];
      if (!p.alive) continue;
      p.life -= dt;
      if (p.life <= 0) {
        p.alive = false;
        p.mesh.visible = false;
        continue;
      }
      p.vel.y -= g * 18 * p.gravity * dt;
      p.pos.addScaledVector(p.vel, dt);
      const k = p.life / p.maxLife;
      const s = p.size * (0.35 + 0.65 * k);
      p.mesh.position.copy(p.pos);
      p.mesh.scale.set(s, s, s);
      p.mesh.rotation.set(p.pos.x * 1.7, p.pos.y * 1.3, 0);
    }
  }

  // ----------------------------------------------------------- raycasting
  function raycastVoxels(origin, dir, maxDist) {
    let x = Math.floor(origin.x), y = Math.floor(origin.y), z = Math.floor(origin.z);
    const stepX = dir.x > 0 ? 1 : dir.x < 0 ? -1 : 0;
    const stepY = dir.y > 0 ? 1 : dir.y < 0 ? -1 : 0;
    const stepZ = dir.z > 0 ? 1 : dir.z < 0 ? -1 : 0;
    const invX = dir.x !== 0 ? 1 / Math.abs(dir.x) : Infinity;
    const invY = dir.y !== 0 ? 1 / Math.abs(dir.y) : Infinity;
    const invZ = dir.z !== 0 ? 1 / Math.abs(dir.z) : Infinity;
    let tMaxX = stepX > 0 ? (x + 1 - origin.x) * invX : stepX < 0 ? (origin.x - x) * invX : Infinity;
    let tMaxY = stepY > 0 ? (y + 1 - origin.y) * invY : stepY < 0 ? (origin.y - y) * invY : Infinity;
    let tMaxZ = stepZ > 0 ? (z + 1 - origin.z) * invZ : stepZ < 0 ? (origin.z - z) * invZ : Infinity;
    let nx = 0, ny = 0, nz = 0;
    let dist = 0;

    while (dist <= maxDist) {
      const id = getBlock(x, y, z);
      if (id !== AIR) return { x, y, z, id, nx, ny, nz, dist };
      if (tMaxX < tMaxY && tMaxX < tMaxZ) {
        x += stepX; dist = tMaxX; tMaxX += invX; nx = -stepX; ny = 0; nz = 0;
      } else if (tMaxY < tMaxZ) {
        y += stepY; dist = tMaxY; tMaxY += invY; nx = 0; ny = -stepY; nz = 0;
      } else {
        z += stepZ; dist = tMaxZ; tMaxZ += invZ; nx = 0; ny = 0; nz = -stepZ;
      }
    }
    return null;
  }

  function viewRay() {
    const dir = new THREE.Vector3(0, 0, -1).applyQuaternion(camera.quaternion).normalize();
    return { origin: camera.position.clone(), dir };
  }

  function blockTouchesPlayer(bx, by, bz) {
    const p = player.pos, r = player.radius + 0.06, h = player.half + 0.06;
    return (bx + 1 > p.x - r && bx < p.x + r &&
      by + 1 > p.y - h && by < p.y + h &&
      bz + 1 > p.z - r && bz < p.z + r);
  }

  function mineLookedAtBlock() {
    const { origin, dir } = viewRay();
    const hit = raycastVoxels(origin, dir, 6.0);
    if (!hit) return;
    const id = hit.id;
    setBlock(hit.x, hit.y, hit.z, AIR);
    emitParticles(hit.x + 0.5, hit.y + 0.5, hit.z + 0.5, BLOCK_COLORS[id] || 0xffffff, 10, 3.2, 0.22, 0.6, 1);
    sfx('mine');
  }

  function placeSelectedBlock() {
    if (game.state !== 'playing') return;
    const { origin, dir } = viewRay();
    const hit = raycastVoxels(origin, dir, 6.0);
    if (!hit) return;
    const tx = hit.x + hit.nx, ty = hit.y + hit.ny, tz = hit.z + hit.nz;
    if (ty < YMIN || ty >= YMIN + LY) return;
    if (getBlock(tx, ty, tz) !== AIR) return;
    if (blockTouchesPlayer(tx, ty, tz)) return;
    const id = HOTBAR[game.selected];
    setBlock(tx, ty, tz, id);
    emitParticles(tx + 0.5, ty + 0.5, tz + 0.5, BLOCK_COLORS[id], 5, 1.8, 0.16, 0.35, 1);
    sfx('place');
  }

  // ------------------------------------------------------------ movement
  function collidesAt(p) {
    const r = player.radius - 0.003, h = player.half - 0.003;
    const x0 = Math.floor(p.x - r), x1 = Math.floor(p.x + r);
    const y0 = Math.floor(p.y - h), y1 = Math.floor(p.y + h);
    const z0 = Math.floor(p.z - r), z1 = Math.floor(p.z + r);
    for (let x = x0; x <= x1; x++)
      for (let y = y0; y <= y1; y++)
        for (let z = z0; z <= z1; z++)
          if (isSolid(x, y, z)) return true;
    return false;
  }

  function tryAxis(axis, amount) {
    if (amount === 0) return;
    const steps = Math.max(1, Math.ceil(Math.abs(amount) / 0.16));
    const d = amount / steps;
    const key = axis === 0 ? 'x' : axis === 1 ? 'y' : 'z';
    for (let i = 0; i < steps; i++) {
      player.pos[key] += d;
      if (collidesAt(player.pos)) {
        player.pos[key] -= d;
        if (axis === 1) player.vel.y = 0;
        else player.vel[key] = 0;
        return;
      }
    }
  }

  function probeGround() {
    const g = gravitySign();
    const p = player.pos;
    const yEdge = p.y - g * (player.half + 0.09);
    const yb = Math.floor(yEdge);
    const r = player.radius * 0.9;
    const x0 = Math.floor(p.x - r), x1 = Math.floor(p.x + r);
    const z0 = Math.floor(p.z - r), z1 = Math.floor(p.z + r);
    for (let x = x0; x <= x1; x++)
      for (let z = z0; z <= z1; z++)
        if (isSolid(x, yb, z)) return true;
    return false;
  }

  function updatePlayer(dt) {
    if (game.state !== 'playing') return;
    const g = gravitySign();

    // -------- horizontal intent in camera-yaw space
    let ix = 0, iz = 0;
    if (keys['KeyW'] || keys['ArrowUp']) iz += 1;
    if (keys['KeyS'] || keys['ArrowDown']) iz -= 1;
    if (keys['KeyA'] || keys['ArrowLeft']) ix -= 1;
    if (keys['KeyD'] || keys['ArrowRight']) ix += 1;
    const len = Math.hypot(ix, iz);
    if (len > 0) { ix /= len; iz /= len; }

    const sprint = keys['ShiftLeft'] || keys['ShiftRight'];
    const speed = (sprint ? player.sprintSpeed : player.walkSpeed) * (player.onGround ? 1 : 0.94);
    const sinY = Math.sin(player.yaw), cosY = Math.cos(player.yaw);
    // forward (yaw 0 looks toward -Z)
    const fx = -sinY, fz = -cosY;
    const rx = cosY, rz = -sinY;
    const wishX = (fx * iz + rx * ix) * speed;
    const wishZ = (fz * iz + rz * ix) * speed;

    const accel = player.onGround ? 15 : 6.5;
    player.vel.x += (wishX - player.vel.x) * Math.min(1, accel * dt);
    player.vel.z += (wishZ - player.vel.z) * Math.min(1, accel * dt);

    // -------- gravity + jump
    player.vel.y -= g * 27 * dt;
    player.coyote = Math.max(0, player.coyote - dt);
    player.jumpBuffer = Math.max(0, player.jumpBuffer - dt);
    if (player.onGround) player.coyote = 0.12;
    if (player.jumpBuffer > 0 && player.coyote > 0) {
      player.vel.y = g * player.jumpSpeed;
      player.onGround = false;
      player.coyote = 0;
      player.jumpBuffer = 0;
      tone(300, 0.08, 'triangle', 0.07, 420);
    }

    player.vel.y = clamp(player.vel.y, -42, 42);

    // -------- integrate with collision, one axis at a time
    tryAxis(0, player.vel.x * dt);
    tryAxis(2, player.vel.z * dt);
    tryAxis(1, player.vel.y * dt);

    player.onGround = probeGround();
    if (player.onGround && player.vel.y * g < 0) player.vel.y = 0;

    // -------- water-less safety nets
    if (player.pos.y < -78) {
      respawn('The clouds caught you');
    }
    if (player.flipped && player.pos.y > 48) {
      player.flipped = false;
      player.vel.y = 0;
      showToast('Nothing above — gravity snaps back');
      sfx('flip');
    }

    updateCamera(dt);
  }

  function updateCamera(dt) {
    const g = gravitySign();
    camera.position.set(
      player.pos.x,
      player.pos.y + g * player.eye,
      player.pos.z
    );
    const targetRoll = player.flipped ? Math.PI : 0;
    player.roll += (targetRoll - player.roll) * Math.min(1, 12 * dt);
    const euler = new THREE.Euler(player.pitch, player.yaw, 0, 'YXZ');
    camera.quaternion.setFromEuler(euler);
    if (Math.abs(player.roll) > 0.001) {
      const rollQ = new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(0, 0, 1), player.roll);
      camera.quaternion.multiply(rollQ);
    }
  }

  function toggleGravity() {
    player.flipped = !player.flipped;
    player.vel.y = gravitySign() * 2.6;
    player.onGround = false;
    player.coyote = 0;
    $('flipPill').classList.toggle('on', player.flipped);
    sfx('flip');
    showToast(player.flipped ? 'Gravity flipped — mind the ceiling' : 'Gravity restored');
    emitParticles(player.pos.x, player.pos.y, player.pos.z, player.flipped ? 0xb79bff : 0x9fe6ff, 18, 3.5, 0.16, 0.7, 0);
  }

  function respawn(msg) {
    player.pos.copy(spawnPoint);
    player.vel.set(0, 0, 0);
    player.flipped = false;
    player.roll = 0;
    player.pitch = -0.1;
    player.onGround = false;
    $('flipPill').classList.remove('on');
    showToast(msg || 'The isle pulls you back');
  }

  function selectSlot(i) {
    game.selected = clamp(i, 0, HOTBAR.length - 1);
    document.querySelectorAll('#hotbar .slot').forEach((el, idx) => {
      el.classList.toggle('active', idx === game.selected);
    });
  }
  // =====================================================================
  //  SKY SHARDS
  // =====================================================================
  const shards = [];
  let shardGroup = null;

  function makeGlowTexture() {
    const c = document.createElement('canvas');
    c.width = c.height = 64;
    const g = c.getContext('2d');
    const grad = g.createRadialGradient(32, 32, 1, 32, 32, 32);
    grad.addColorStop(0, 'rgba(255,255,235,1)');
    grad.addColorStop(0.25, 'rgba(255,232,140,0.85)');
    grad.addColorStop(0.6, 'rgba(255,196,70,0.28)');
    grad.addColorStop(1, 'rgba(255,180,40,0)');
    g.fillStyle = grad;
    g.fillRect(0, 0, 64, 64);
    return new THREE.CanvasTexture(c);
  }

  function initShards() {
    shardGroup = new THREE.Group();
    scene.add(shardGroup);

    const coreGeo = new THREE.OctahedronGeometry(0.4, 0);
    const coreMat = new THREE.MeshLambertMaterial({
      color: 0xffcf57, emissive: 0xd98a12, emissiveIntensity: 0.55
    });
    const ringGeo = new THREE.TorusGeometry(0.72, 0.035, 5, 22);
    const ringMat = new THREE.MeshBasicMaterial({ color: 0xfff3b0, transparent: true, opacity: 0.9 });
    const glowTex = makeGlowTexture();

    shardSpawns.forEach((spawn, i) => {
      const group = new THREE.Group();
      const core = new THREE.Mesh(coreGeo, coreMat);
      core.castShadow = true;
      group.add(core);

      const halo = new THREE.Sprite(new THREE.SpriteMaterial({
        map: glowTex, color: 0xffc74a, transparent: true, opacity: 0.5,
        blending: THREE.AdditiveBlending, depthWrite: false
      }));
      halo.scale.set(1.15, 1.15, 1);
      group.add(halo);

      const ring = new THREE.Mesh(ringGeo, ringMat);
      ring.rotation.x = Math.PI / 2;
      group.add(ring);
      const ring2 = new THREE.Mesh(ringGeo, ringMat);
      ring2.rotation.z = Math.PI / 2.4;
      group.add(ring2);

      group.position.set(spawn.x, spawn.y + 0.85, spawn.z);
      // a warm pool of light so the cavern glows around the shard
      const lamp = new THREE.PointLight(0xffc247, 1.5, 11, 1.6);
      lamp.position.set(0, 0.1, 0);
      group.add(lamp);
      shardGroup.add(group);
      shards.push({
        group, core, ring, ring2, halo,
        base: group.position.clone(),
        collected: false,
        phase: i * 1.17
      });
    });
  }

  function updateShards(dt, t) {
    if (!shardGroup) return;
    for (const s of shards) {
      if (s.collected) continue;
      s.group.rotation.y += dt * 1.25;
      s.core.rotation.x += dt * 0.7;
      s.ring.rotation.z += dt * 0.9;
      s.ring2.rotation.y += dt * 1.4;
      s.group.position.y = s.base.y + Math.sin(t * 1.8 + s.phase) * 0.14;
      const pulse = 1.12 + Math.sin(t * 2.4 + s.phase) * 0.1;
      s.halo.scale.set(pulse, pulse, 1);

      const d = s.group.position.distanceTo(player.pos);
      if (d < 1.9) collectShard(s);
    }
  }

  function collectShard(s) {
    if (s.collected) return;
    s.collected = true;
    s.group.visible = false;
    game.shards++;
    $('shardCount').textContent = String(game.shards);
    document.querySelectorAll('#shardPips i').forEach((el, i) => {
      el.classList.toggle('on', i < game.shards);
    });
    emitParticles(s.group.position.x, s.group.position.y, s.group.position.z, 0xffc93a, 24, 4.6, 0.12, 1.1, 0.2);
    emitParticles(s.group.position.x, s.group.position.y, s.group.position.z, 0xfff0b8, 10, 2.4, 0.16, 0.8, 0);
    sfx('shard');
    if (game.shards >= SHARD_TOTAL) {
      showToast('All eight shards — the sky bridge awakens!', 4200);
      buildBridge();
    } else {
      showToast('Sky Shard ' + game.shards + ' / ' + SHARD_TOTAL, 2200);
    }
    flashShardPanel();
  }

  function flashShardPanel() {
    const panel = $('shardPanel');
    panel.animate(
      [{ transform: 'scale(1)' }, { transform: 'scale(1.12)' }, { transform: 'scale(1)' }],
      { duration: 380, easing: 'ease-out' }
    );
  }

  // =====================================================================
  //  EDGE COLLAPSE — the rim drops away every 30 seconds
  // =====================================================================
  let rimLimit = HALF;
  const RIM_MIN = 13;
  let shakeTime = 0;

  function collapseEdge() {
    rimLimit = Math.max(RIM_MIN, rimLimit - 1.6);
    let removed = 0;
    let debris = 0;
    for (let x = -HALF; x < HALF; x++) {
      for (let z = -HALF; z < HALF; z++) {
        if (isleDistance(x, z) < rimLimit) continue;
        // the north dock is spared so the golden bridge always has a footing
        if (Math.abs(x) <= 4 && z <= -17) continue;
        let columnRemoved = false;
        for (let y = YMIN; y < YMIN + LY; y++) {
          if (!isSolid(x, y, z)) continue;
          if (debris < 46 && y > 6) {
            emitParticles(x + 0.5, y + 0.6, z + 0.5,
              hash2(x, z, 21) > 0.5 ? 0x8a5a30 : 0x63b83c, 2, 2.6, 0.45, 2.4, 1);
            debris++;
          }
          setBlock(x, y, z, AIR);
          removed++;
          columnRemoved = true;
        }
        if (columnRemoved) debris += 0;
      }
    }
    game.collapses++;
    shakeTime = 0.9;
    sfx('collapse');
    if (removed > 0) {
      showToast('The rim gives way — ' + (SHARD_TOTAL - game.shards) + ' shards still buried', 3200);
    }
  }

  // =====================================================================
  //  GOLDEN BRIDGE
  // =====================================================================
  const bridgeQueue = [];
  let bridgeTimer = 0;

  function buildBridge() {
    if (game.bridgesBuilt) return;
    game.bridgesBuilt = true;
    const y = BASE_TOP;
    for (let z = BRIDGE_Z0; z >= BRIDGE_Z1; z--) {
      for (let x = -2; x <= 2; x++) {
        bridgeQueue.push([x, y, z, GOLD]);
        // low golden kerb so the walkway reads as a road
        if (x === 0) bridgeQueue.push([x, y - 1, z, GOLD]);
      }
      // lantern posts along both sides
      if ((BRIDGE_Z0 - z) % 6 === 3) {
        bridgeQueue.push([-2, y + 1, z, GLOWBLOCK]);
        bridgeQueue.push([2, y + 1, z, GLOWBLOCK]);
      }
    }
    bridgeTimer = 0.32;
    sfx('bridge');
  }

  function updateBridge(dt) {
    if (!bridgeQueue.length) return;
    bridgeTimer -= dt;
    if (bridgeTimer > 0) return;
    bridgeTimer = 0.022;
    let budget = 16;
    while (budget-- > 0 && bridgeQueue.length) {
      const [x, y, z, id] = bridgeQueue.shift();
      if (getBlock(x, y, z) === AIR) {
        setBlock(x, y, z, id);
        if (Math.random() > 0.92) {
          emitParticles(x + 0.5, y + 1.2, z + 0.5, 0xffe066, 1, 1.6, 0.14, 0.7, 0.4);
        }
      }
    }
  }

  function checkWin() {
    if (game.state !== 'playing' || !game.bridgesBuilt) return;
    const d = Math.hypot(player.pos.x - 0.5, player.pos.z - (GOLD_Z + 0.5));
    if (d < 11 && player.pos.y > 9 && player.pos.y < 26) winGame();
  }

  // =====================================================================
  //  HUD + SCREENS
  // =====================================================================
  let toastTimer = null;

  function showToast(msg, ms) {
    const el = $('toast');
    el.textContent = msg;
    el.classList.add('on');
    if (toastTimer) clearTimeout(toastTimer);
    toastTimer = setTimeout(() => el.classList.remove('on'), ms || 2400);
  }

  function formatTime(seconds) {
    const s = Math.max(0, Math.floor(seconds));
    const m = Math.floor(s / 60);
    return m + ':' + String(s % 60).padStart(2, '0');
  }

  function paintHotbar() {
    const slots = document.querySelectorAll('#hotbar .slot canvas');
    slots.forEach((cv, i) => {
      const def = BLOCKS[HOTBAR[i]];
      const ctx = cv.getContext('2d');
      ctx.imageSmoothingEnabled = false;
      ctx.clearRect(0, 0, 32, 32);
      if (!atlasSource || !def) return;
      const tile = def.top;
      const col = tile % ATLAS_N, row = (tile / ATLAS_N) | 0;
      ctx.drawImage(atlasSource, col * TILE_PX, row * TILE_PX, TILE_PX, TILE_PX, 0, 0, 32, 32);
    });
  }

  function updateHUD(dt) {
    const obj = $('objective');
    const wanted = game.shards >= SHARD_TOTAL
      ? 'Cross the golden bridge'
      : 'Dig out the sky shards — ' + (SHARD_TOTAL - game.shards) + ' left';
    if (obj && obj.textContent !== wanted) obj.textContent = wanted;

    const t = game.collapseTimer;
    const timeEl = $('collapseTime');
    timeEl.textContent = '0:' + String(Math.max(0, Math.ceil(t))).padStart(2, '0');
    timeEl.classList.toggle('warn', t <= 8);
    $('collapseFill').style.width = clamp((t / (COLLAPSE_MS / 1000)) * 100, 0, 100) + '%';
    $('collapseFill').style.background = t <= 8
      ? 'linear-gradient(90deg,#ffb347,#ff6a3d)'
      : 'linear-gradient(90deg,#ffe27a,#ffb347)';
  }

  function startGame() {
    ensureAudio();
    if (audioCtx && audioCtx.state === 'suspended') audioCtx.resume();
    game.state = 'playing';
    game.startedAt = performance.now();
    game.elapsed = 0;
    game.collapseTimer = COLLAPSE_MS / 1000;
    $('startScreen').classList.add('hidden');
    $('pauseScreen').classList.add('hidden');
    document.body.classList.add('playing');
    requestLock();
    showToast('Eight shards lie beneath your feet — dig!', 3600);
  }

  function pauseGame() {
    if (game.state !== 'playing') return;
    game.state = 'paused';
    $('pauseStats').textContent = game.shards + ' / ' + SHARD_TOTAL +
      ' shards · ' + formatTime(game.elapsed) + ' elapsed · ' + game.collapses + ' collapses';
    $('pauseScreen').classList.remove('hidden');
    document.body.classList.remove('playing');
    if (document.pointerLockElement) document.exitPointerLock();
  }

  function resumeGame() {
    if (game.state !== 'paused') return;
    game.state = 'playing';
    $('pauseScreen').classList.add('hidden');
    document.body.classList.add('playing');
    requestLock();
  }

  function winGame() {
    if (game.state === 'won') return;
    game.state = 'won';
    // scenic framing: gold under foot, main isle and sky behind
    camera.position.set(-13, 20.5, -45);
    camera.lookAt(0, 11, GOLD_Z);
    if (document.pointerLockElement) document.exitPointerLock();
    $('winTime').textContent = formatTime(game.elapsed);
    $('winScreen').classList.remove('hidden');
    document.body.classList.remove('playing');
    sfx('win');
    for (let i = 0; i < 5; i++) {
      emitParticles(
        player.pos.x + (Math.random() - 0.5) * 6,
        player.pos.y + 1 + Math.random() * 3,
        player.pos.z + (Math.random() - 0.5) * 6,
        [0xffe066, 0xfff6c9, 0x9fe6ff][i % 3], 26, 5.5, 0.22, 1.8, 0.15
      );
    }
  }

  // =====================================================================
  //  MAIN LOOP
  // =====================================================================
  let lastTime = performance.now();
  let clockTime = 0;

  function frame(now) {
    requestAnimationFrame(frame);
    const dt = Math.min(0.048, Math.max(0.0001, (now - lastTime) / 1000));
    lastTime = now;
    clockTime += dt;

    if (game.state === 'playing') {
      game.elapsed += dt;
      game.collapseTimer -= dt;
      if (game.collapseTimer <= 0) {
        collapseEdge();
        game.collapseTimer = COLLAPSE_MS / 1000;
      }
      updatePlayer(dt);
      updateShards(dt, clockTime);
      updateBridge(dt);
      checkWin();
      updateHUD(dt);
    } else if (game.state === 'menu') {
      // slow scenic orbit behind the title card
      const a = clockTime * 0.055;
      camera.position.set(Math.cos(a) * 46, 33 + Math.sin(a * 0.7) * 3, Math.sin(a) * 46 + 6);
      camera.lookAt(0, 4, -6);
    } else if (game.state === 'won') {
      // hold the last framing from winGame()
    }

    // collapse shake
    if (shakeTime > 0) {
      shakeTime = Math.max(0, shakeTime - dt);
      const amp = shakeTime * 0.22;
      camera.position.x += (Math.random() - 0.5) * amp;
      camera.position.y += (Math.random() - 0.5) * amp;
    }

    updateCloudMatrices(dt);
    updateParticles(dt);
    flushDirtyChunks();

    skyDome.position.copy(camera.position);
    sunLight.position.set(camera.position.x + 46, 82, camera.position.z + 28);
    sunLight.target.position.set(camera.position.x, 6, camera.position.z - 10);
    sunLight.target.updateMatrixWorld();

    renderer.render(scene, camera);
  }

  // =====================================================================
  //  BOOT
  // =====================================================================
  function showWebGLFailure() {
    const fail = $('webglFail');
    if (fail) fail.classList.add('show');
    const loading = $('loading');
    if (loading) loading.style.display = 'none';
  }

  function boot() {
    if (typeof THREE === 'undefined') { showWebGLFailure(); return; }
    try {
      initRenderer();
    } catch (err) {
      showWebGLFailure();
      return;
    }
    initSky();
    initLights();

    generateIsland();
    generateGoldenIsle();
    rebuildAll();

    initParticles();
    initShards();
    initClouds();
    initInput();
    paintHotbar();
    selectSlot(0);

    player.pos.copy(spawnPoint);
    player.pos.y += 0.6;
    player.yaw = 0.15;
    game.collapseTimer = COLLAPSE_MS / 1000;
    $('shardCount').textContent = '0';

    updateCamera(0.016);
    camera.position.set(46, 33, 46);
    camera.lookAt(0, 4, -6);

    $('loading').style.display = 'none';
    lastTime = performance.now();
    requestAnimationFrame(frame);

    // debug / test hook (harmless in normal play)
    window.__skyflip = {
      game, player, shards,
      start: startGame,
      teleport(x, y, z, yaw, pitch) {
        player.pos.set(x, y, z);
        player.vel.set(0, 0, 0);
        if (yaw !== undefined) player.yaw = yaw;
        if (pitch !== undefined) player.pitch = pitch;
        updateCamera(0.016);
      },
      look(yaw, pitch) { player.yaw = yaw; player.pitch = pitch; updateCamera(0.016); },
      flip: toggleGravity,
      collect(i) { if (shards[i]) collectShard(shards[i]); },
      collectAll() { shards.forEach((s) => collectShard(s)); },
      mine: mineLookedAtBlock,
      place: placeSelectedBlock,
      select: selectSlot,
      collapse: collapseEdge,
      setTimer(v) { game.collapseTimer = v; },
      pose(x, y, z, yaw, pitch, flipped) {
        player.pos.set(x, y, z);
        player.vel.set(0, 0, 0);
        player.yaw = yaw; player.pitch = pitch;
        player.flipped = !!flipped;
        player.roll = flipped ? Math.PI : 0;
        $('flipPill').classList.toggle('on', !!flipped);
        updateCamera(0.016);
      },
      advance(seconds) {
        const step = 1 / 60;
        let left = Math.min(90, Math.max(0, seconds));
        while (left > 0) {
          const dt = Math.min(step, left);
          game.elapsed += dt;
          game.collapseTimer -= dt;
          if (game.collapseTimer <= 0) { collapseEdge(); game.collapseTimer = COLLAPSE_MS / 1000; }
          updatePlayer(dt);
          updateShards(dt, clockTime);
          updateBridge(dt);
          checkWin();
          updateHUD(dt);
          left -= dt;
        }
        flushDirtyChunks();
      },
      win: winGame,
      particlesAlive() {
        return particles.filter((p) => p.alive).slice(0, 12).map((p) => ({
          pos: p.pos.toArray().map((v) => +v.toFixed(1)),
          color: p.mesh.material.color.getHexString(),
          visible: p.mesh.visible
        }));
      },
      stats() {
        return {
          state: game.state, shards: game.shards, collapses: game.collapses,
          pos: [player.pos.x, player.pos.y, player.pos.z], yaw: player.yaw, pitch: player.pitch,
          chunks: chunkStore.size, blocks: (() => { let n = 0; chunkStore.forEach(c => n += c.blocks.size); return n; })()
        };
      },
      shardSpawns: shardSpawns.map((p) => [p.x, p.y, p.z])
    };
  }

  boot();

  // ---------------------------------------------------------------- resize
  window.addEventListener('resize', () => {
    if (!renderer || !camera) return;
    camera.aspect = window.innerWidth / window.innerHeight;
    camera.updateProjectionMatrix();
    renderer.setSize(window.innerWidth, window.innerHeight);
  });

})();
