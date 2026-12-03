'use strict';
/* Planora Survival — geração do mapa: cidade, estradas, construções, natureza, colisão e grade de navegação. */
(function (PZ) {
  const U = PZ.U, M = PZ.Models;
  const SIZE = 320, HALF = 160, CELL = 4, NC = SIZE / CELL;
  const WALL_H = 3.0, WT = 0.24;

  PZ.buildWorld = function (seed, scene) {
    const T = PZ.TEX;
    const rng = U.rng(seed);
    const R = (a, b) => a + rng() * (b - a);
    const RI = (a, b) => Math.floor(R(a, b + 1));
    const pick = arr => arr[Math.floor(rng() * arr.length)];
    const chance = p => rng() < p;

    const W = {
      seed, SIZE, HALF,
      block: new Uint8Array(SIZE * SIZE), sblock: new Uint8Array(SIZE * SIZE),
      reserved: new Uint8Array(SIZE * SIZE), water: new Uint8Array(SIZE * SIZE),
      hash: Array.from({ length: NC * NC }, () => []),
      buildings: [], containers: [], trees: [], rocks: [], bushes: [], cars: [], lakes: [], roads: [], zones: [],
      root: new THREE.Group(), qid: 1, instSets: [],
    };
    scene.add(W.root);
    const cellOf = v => Math.floor(v + HALF);
    W.ci = (x, z) => cellOf(z) * SIZE + cellOf(x);
    W.inMap = (x, z) => x > -HALF + 1 && x < HALF - 1 && z > -HALF + 1 && z < HALF - 1;

    // ============================================================
    // Colisores (hash espacial de 4 m + grade de 1 m para navegação)
    // ============================================================
    function bounds(c) { return c.kind === 'box' ? [c.x0, c.z0, c.x1, c.z1] : [c.x - c.r, c.z - c.r, c.x + c.r, c.z + c.r]; }
    function eachHash(c, fn) {
      const [x0, z0, x1, z1] = bounds(c);
      const a = U.clamp(Math.floor((x0 + HALF) / CELL), 0, NC - 1), b = U.clamp(Math.floor((x1 + HALF) / CELL), 0, NC - 1);
      const e = U.clamp(Math.floor((z0 + HALF) / CELL), 0, NC - 1), f = U.clamp(Math.floor((z1 + HALF) / CELL), 0, NC - 1);
      for (let z = e; z <= f; z++) for (let x = a; x <= b; x++) fn(z * NC + x);
    }
    function eachCell(c, fn) {
      const [x0, z0, x1, z1] = bounds(c);
      const a = U.clamp(cellOf(x0), 0, SIZE - 1), b = U.clamp(Math.ceil(x1 + HALF) - 1, 0, SIZE - 1);
      const e = U.clamp(cellOf(z0), 0, SIZE - 1), f = U.clamp(Math.ceil(z1 + HALF) - 1, 0, SIZE - 1);
      for (let z = e; z <= f; z++) for (let x = a; x <= b; x++) {
        if (c.kind === 'circle') {
          const px = x - HALF + 0.5, pz = z - HALF + 0.5;
          if (c.r > 0.7 && (px - c.x) ** 2 + (pz - c.z) ** 2 > c.r * c.r) continue;
          if (c.r <= 0.7 && (x !== cellOf(c.x) || z !== cellOf(c.z))) continue;
        }
        fn(z * SIZE + x);
      }
    }
    W.addCollider = c => {
      eachHash(c, i => W.hash[i].push(c));
      if (c.nav !== false) eachCell(c, i => (c.struct ? W.sblock : W.block)[i]++);
      return c;
    };
    W.removeCollider = c => {
      eachHash(c, i => { const a = W.hash[i]; const k = a.indexOf(c); if (k >= 0) a.splice(k, 1); });
      if (c.nav !== false && !c.off) eachCell(c, i => { const arr = c.struct ? W.sblock : W.block; if (arr[i]) arr[i]--; });
    };
    W.setOff = (c, off) => {
      if (!!c.off === off) return;
      c.off = off;
      if (c.nav !== false) eachCell(c, i => { const arr = c.struct ? W.sblock : W.block; if (off) { if (arr[i]) arr[i]--; } else arr[i]++; });
    };
    W.query = (x0, z0, x1, z1) => {
      const out = [], q = ++W.qid;
      const a = U.clamp(Math.floor((x0 + HALF) / CELL), 0, NC - 1), b = U.clamp(Math.floor((x1 + HALF) / CELL), 0, NC - 1);
      const e = U.clamp(Math.floor((z0 + HALF) / CELL), 0, NC - 1), f = U.clamp(Math.floor((z1 + HALF) / CELL), 0, NC - 1);
      for (let z = e; z <= f; z++) for (let x = a; x <= b; x++) for (const c of W.hash[z * NC + x]) if (c._q !== q) { c._q = q; if (!c.off) out.push(c); }
      return out;
    };
    W.blockedCell = (cx, cz) => cx < 0 || cz < 0 || cx >= SIZE || cz >= SIZE || W.block[cz * SIZE + cx] > 0;
    function reserve(x0, z0, x1, z1) {
      for (let z = Math.max(0, cellOf(z0)); z <= Math.min(SIZE - 1, cellOf(z1)); z++)
        for (let x = Math.max(0, cellOf(x0)); x <= Math.min(SIZE - 1, cellOf(x1)); x++) W.reserved[z * SIZE + x] = 1;
    }
    const isReserved = (x, z) => !W.inMap(x, z) || W.reserved[W.ci(x, z)] > 0;

    // ============================================================
    // Materiais
    // ============================================================
    const std = M.std;
    const MAT = {
      ground: std(0xffffff, { map: T.grass, vertexColors: true, roughness: 1 }),
      asphalt: std(0xffffff, { map: T.asphalt, roughness: 0.95 }),
      concrete: std(0xffffff, { map: T.concrete, roughness: 0.95 }),
      dirt: std(0xffffff, { map: T.dirt, roughness: 1, polygonOffset: true, polygonOffsetFactor: -1, polygonOffsetUnits: -1 }),
      sand: std(0xffffff, { map: T.sand, roughness: 1, polygonOffset: true, polygonOffsetFactor: -1, polygonOffsetUnits: -1 }),
      floorWood: std(0xb48c62, { map: T.wood }),
      floorTile: std(0xffffff, { map: T.tile, roughness: 0.6 }),
      floorConc: std(0xbab6ad, { map: T.concrete }),
      furn: std(0x6b4a2e, { map: T.wood }),
      white: std(0xdcdad2, { roughness: 0.4, metalness: 0.2 }),
      fabric: std(0x5f6f80, { roughness: 1 }),
      sofa: std(0x5a3e3a, { roughness: 1 }),
      shelf: std(0x8c9096, { map: T.metal, metalness: 0.5, roughness: 0.5 }),
      locker: std(0x4b5a4c, { map: T.metal, metalness: 0.5, roughness: 0.55 }),
      crate: std(0xa88655, { map: T.wood }),
      hay: std(0xc6a558, { roughness: 1 }),
      glass: std(0x6f8a96, { roughness: 0.05, metalness: 0.5, transparent: true, opacity: 0.3, depthWrite: false }),
      line: std(0xd8c860, { roughness: 0.8 }),
      lineW: std(0xd8d8d0, { roughness: 0.8 }),
      pole: std(0x5b5146, { roughness: 0.9 }),
      metalDark: std(0x3a3d40, { metalness: 0.6, roughness: 0.5 }),
      fence: std(0x8a7558, { map: T.wood }),
      roofs: [0x7a3b2e, 0x555a60, 0x5a4030, 0x3e5040, 0x6a5a50].map(c => std(c, { map: T.roof })),
      roofMetal: std(0x8a8f94, { map: T.metal, metalness: 0.5, roughness: 0.6 }),
      water: std(0x2b4b58, { roughness: 0.12, metalness: 0.35, transparent: true, opacity: 0.88 }),
      bark: std(0xffffff, { map: T.bark }),
      pine: std(0x2e4a2a, { roughness: 0.95 }),
      oak: std(0x4d6a30, { roughness: 0.95 }),
      rock: std(0x8a877f, { map: T.concrete, roughness: 1, flatShading: true }),
      bush: std(0x3f5f2c, { roughness: 1 }),
      berry: std(0x8a1a3a, { roughness: 0.5 }),
      grass: std(0x5c7038, { roughness: 1 }),
    };
    W.MAT = MAT;
    const CAR_COLORS = [0x7a2a24, 0x2c3e5a, 0x4a5a3a, 0x8a8a80, 0x3a3a3a, 0xa89060, 0x5a2a4a, 0xd0d0c8, 0x2a4a4a];
    const PLASTER = [0xd8cfb8, 0xc9d1c4, 0xd6c3b0, 0xb8c4cc, 0xe0d8c8, 0xc2b8a3, 0xcfb9a0];

    // lotes de malhas estáticas por região (16 blocos de 80 m)
    const chunks = new Map();
    const CH = 80;
    function batchAt(x, z) {
      const k = Math.floor((x + HALF) / CH) + ',' + Math.floor((z + HALF) / CH);
      if (!chunks.has(k)) chunks.set(k, new M.Batch());
      return chunks.get(k);
    }
    function wbox(batch, mat, x0, z0, x1, z1, y0, y1, uv = 2) {
      const g = new THREE.BoxGeometry(x1 - x0, y1 - y0, z1 - z0);
      batch.add(mat, M.xf(g, (x0 + x1) / 2, (y0 + y1) / 2, (z0 + z1) / 2), uv);
    }

    // ============================================================
    // Terreno
    // ============================================================
    {
      const geo = new THREE.PlaneGeometry(SIZE, SIZE, 128, 128);
      geo.rotateX(-Math.PI / 2);
      const p = geo.attributes.position, cols = new Float32Array(p.count * 3), uv = geo.attributes.uv;
      for (let i = 0; i < p.count; i++) {
        const x = p.getX(i), z = p.getZ(i);
        const n = U.fbm(x / 34, z / 34, seed + 11, 4), n2 = U.fbm(x / 9, z / 9, seed + 12, 2);
        const dry = U.smooth(0.5, 0.7, n), dark = U.smooth(0.55, 0.3, n);
        let r = 1, g = 1, b = 1;
        r = U.lerp(r, 1.18, dry); g = U.lerp(g, 1.05, dry); b = U.lerp(b, 0.7, dry);
        r *= U.lerp(1, 0.78, dark); g *= U.lerp(1, 0.9, dark); b *= U.lerp(1, 0.78, dark);
        const k = 0.9 + n2 * 0.2;
        cols[i * 3] = r * k; cols[i * 3 + 1] = g * k; cols[i * 3 + 2] = b * k;
        uv.setXY(i, x / 5, z / 5);
      }
      geo.setAttribute('color', new THREE.BufferAttribute(cols, 3));
      const ground = new THREE.Mesh(geo, MAT.ground);
      ground.receiveShadow = true;
      W.root.add(ground);
      W.ground = ground;
    }
    function patch(mat, x, z, rx, rz, y = 0.012) {
      const geo = new THREE.CircleGeometry(1, 40);
      const p = geo.attributes.position;
      for (let i = 1; i < p.count; i++) { const k = 0.85 + U.hash2(i, x | 0, z | 0) * 0.3; p.setXY(i, p.getX(i) * k, p.getY(i) * k); }
      geo.rotateX(-Math.PI / 2);
      geo.scale(rx, 1, rz);
      M.worldUV(geo, 4);
      const pos = geo.attributes.position;
      for (let i = 0; i < pos.count; i++) pos.setXYZ(i, pos.getX(i) + x, y, pos.getZ(i) + z);
      M.worldUV(geo, 4);
      const m = new THREE.Mesh(geo, mat); m.receiveShadow = true; W.root.add(m);
    }

    // ============================================================
    // Estradas
    // ============================================================
    const ROAD_HW = 4;
    function road(x0, z0, x1, z1, highway) {
      W.roads.push({ x0, z0, x1, z1, highway });
      reserve(x0 - 1, z0 - 1, x1 + 1, z1 + 1);
    }
    reserve(-132, 3, -108, 14); // área inicial do jogador
    road(-HALF, -ROAD_HW, HALF, ROAD_HW, true);          // rodovia leste-oeste
    road(-ROAD_HW, -HALF, ROAD_HW, HALF, true);          // rodovia norte-sul
    for (const s of [-48, 48]) {
      road(-76, s - ROAD_HW, 76, s + ROAD_HW);
      road(s - ROAD_HW, -76, s + ROAD_HW, 76);
    }
    const onRoad = (x, z, m = 0) => W.roads.some(r => x > r.x0 - m && x < r.x1 + m && z > r.z0 - m && z < r.z1 + m);
    W.onRoad = onRoad;
    const inIntersection = (x, z, r0) => W.roads.some(r => r !== r0 && x > r.x0 - 0.5 && x < r.x1 + 0.5 && z > r.z0 - 0.5 && z < r.z1 + 0.5);
    for (const r of W.roads) {
      const g = new THREE.BoxGeometry(r.x1 - r.x0, 0.04, r.z1 - r.z0);
      const geo = M.worldUV(M.xf(g, (r.x0 + r.x1) / 2, 0.02 + (r.highway ? 0 : 0.002), (r.z0 + r.z1) / 2), 7);
      const m = new THREE.Mesh(geo, MAT.asphalt); m.receiveShadow = true; m.matrixAutoUpdate = false; W.root.add(m);
      const horiz = (r.x1 - r.x0) > (r.z1 - r.z0);
      const len = horiz ? r.x1 - r.x0 : r.z1 - r.z0;
      const c = horiz ? (r.z0 + r.z1) / 2 : (r.x0 + r.x1) / 2;
      for (let t = 0; t < len; t += 6) {
        const a = (horiz ? r.x0 : r.z0) + t;
        const [mx, mz] = horiz ? [a + 1.5, c] : [c, a + 1.5];
        if (inIntersection(mx, mz, r)) continue;
        const bt = batchAt(mx, mz);
        if (horiz) wbox(bt, r.highway ? MAT.line : MAT.lineW, a, c - 0.07, a + 3, c + 0.07, 0.04, 0.046);
        else wbox(bt, r.highway ? MAT.line : MAT.lineW, c - 0.07, a, c + 0.07, a + 3, 0.04, 0.046);
        if (r.highway) for (const side of [-1, 1]) {
          const off = (ROAD_HW - 0.35) * side;
          if (horiz) { if (!inIntersection(a + 3, c + off, r)) wbox(bt, MAT.lineW, a, c + off - 0.06, a + 6, c + off + 0.06, 0.04, 0.046); }
          else if (!inIntersection(c + off, a + 3, r)) wbox(bt, MAT.lineW, c + off - 0.06, a, c + off + 0.06, a + 6, 0.04, 0.046);
        }
      }
    }
    // calçadas e postes da cidade
    {
      const segs = [[-76, -52], [-44, -4], [4, 44], [52, 76]];
      for (const s of [-48, 0, 48]) for (const [a, b] of segs) for (const side of [-1, 1]) {
        const o0 = s + side * ROAD_HW, o1 = s + side * (ROAD_HW + 1.8);
        const lo = Math.min(o0, o1), hi = Math.max(o0, o1);
        wbox(batchAt((a + b) / 2, s), MAT.concrete, a, lo, b, hi, 0, 0.12, 3);
        wbox(batchAt(s, (a + b) / 2), MAT.concrete, lo, a, hi, b, 0, 0.12, 3);
        for (let t = a + 4; t < b; t += 20) {
          const pc = s + side * (ROAD_HW + 1.5);
          for (const [px, pz] of [[t, pc], [pc, t]]) {
            const bt = batchAt(px, pz);
            bt.add(MAT.pole, M.xf(new THREE.CylinderGeometry(0.08, 0.11, 6, 6), px, 3, pz));
            bt.add(MAT.metalDark, M.xf(new THREE.BoxGeometry(0.12, 0.12, 1.4), px, 5.9, pz - side * 0.6 * (px === t ? 1 : 0)));
            W.addCollider({ kind: 'circle', x: px, z: pz, r: 0.15, h: 6, nav: false });
          }
        }
      }
    }

    // ============================================================
    // Construções
    // ============================================================
    let cid = 0;
    function container(kind, x, z, rect, extra = {}) {
      const c = Object.assign({ id: cid++, kind, name: PZ.LOOT[kind] ? PZ.LOOT[kind].n : kind, x, z, rect, items: null }, extra);
      W.containers.push(c);
      return c;
    }
    function signTexture(text) {
      const c = document.createElement('canvas'); c.width = 512; c.height = 128;
      const g = c.getContext('2d');
      g.fillStyle = '#e9e2cf'; g.fillRect(0, 0, 512, 128);
      g.fillStyle = 'rgba(80,60,40,0.25)'; for (let i = 0; i < 40; i++) g.fillRect(Math.random() * 512, Math.random() * 128, 20 + Math.random() * 60, 2 + Math.random() * 6);
      g.fillStyle = '#7a2420'; g.font = 'bold 78px Oswald, Impact, sans-serif'; g.textAlign = 'center'; g.textBaseline = 'middle';
      g.fillText(text, 256, 68);
      g.strokeStyle = '#3a2a1a'; g.lineWidth = 8; g.strokeRect(4, 4, 504, 120);
      const t = new THREE.CanvasTexture(c); t.encoding = THREE.sRGBEncoding; t.anisotropy = 8;
      return t;
    }

    /*
     * Construção num referencial local: largura w (x), profundidade d (z), porta no lado +z.
     * k = rotação em múltiplos de 90°. Tudo continua alinhado aos eixos.
     */
    function building(spec) {
      const { cx, cz, w, d, k, type } = spec;
      const B = { type, name: spec.name, cx, cz, k };
      const sx = k % 2 ? d : w, sz = k % 2 ? w : d;
      B.x0 = cx - sx / 2; B.x1 = cx + sx / 2; B.z0 = cz - sz / 2; B.z1 = cz + sz / 2;
      const L = (lx, lz) => k === 0 ? [cx + lx, cz + lz] : k === 1 ? [cx - lz, cz + lx] : k === 2 ? [cx - lx, cz - lz] : [cx + lz, cz - lx];
      const rect = (lx0, lz0, lx1, lz1) => { const a = L(lx0, lz0), b = L(lx1, lz1); return [Math.min(a[0], b[0]), Math.min(a[1], b[1]), Math.max(a[0], b[0]), Math.max(a[1], b[1])]; };
      const angle = -k * Math.PI / 2;
      B.L = L; B.rect = rect; B.angle = angle;
      reserve(B.x0 - 3, B.z0 - 3, B.x1 + 3, B.z1 + 3);

      const wallMat = std(spec.wallColor, { map: spec.wallTex, transparent: true, opacity: 1 });
      B.wallMat = wallMat;
      const wb = new M.Batch();
      const sb = batchAt(cx, cz);
      // piso
      const [fx0, fz0, fx1, fz1] = rect(-w / 2, -d / 2, w / 2, d / 2);
      wbox(sb, spec.floor, fx0, fz0, fx1, fz1, 0, 0.1, 2);
      // paredes
      const wall = (lx0, lz0, lx1, lz1, h = WALL_H) => {
        const [x0, z0, x1, z1] = rect(lx0, lz0, lx1, lz1);
        wbox(wb, wallMat, x0, z0, x1, z1, 0, h, 3);
        W.addCollider({ kind: 'box', x0, z0, x1, z1, h, wall: true, bld: B });
      };
      const door = spec.door || 2;
      const dg0 = -door / 2, dg1 = door / 2;
      wall(-w / 2, -d / 2, w / 2, -d / 2 + WT);                       // fundos
      wall(-w / 2, d / 2 - WT, dg0, d / 2); wall(dg1, d / 2 - WT, w / 2, d / 2); // frente com porta
      wbox(wb, wallMat, ...rect(dg0, d / 2 - WT, dg1, d / 2), 2.3, WALL_H, 3); // verga
      wall(-w / 2, -d / 2 + WT, -w / 2 + WT, d / 2 - WT);              // esquerda
      wall(w / 2 - WT, -d / 2 + WT, w / 2, d / 2 - WT);                // direita
      // janelas (vidro apenas visual)
      const win = (lx0, lz0, lx1, lz1) => { const [x0, z0, x1, z1] = rect(lx0, lz0, lx1, lz1); wbox(wb, MAT.glass, x0, z0, x1, z1, 1.0, 2.1, 1); };
      for (let x = -w / 2 + 2; x <= w / 2 - 3; x += 4) win(x, -d / 2 - 0.03, x + 1.3, -d / 2 + WT + 0.03);
      for (let z = -d / 2 + 2; z <= d / 2 - 3; z += 4) { win(-w / 2 - 0.03, z, -w / 2 + WT + 0.03, z + 1.3); win(w / 2 - WT - 0.03, z, w / 2 + 0.03, z + 1.3); }
      if (w >= 10) { win(-w / 2 + 1.2, d / 2 - WT - 0.03, -w / 2 + 2.5, d / 2 + 0.03); win(w / 2 - 2.5, d / 2 - WT - 0.03, w / 2 - 1.2, d / 2 + 0.03); }
      // divisória interna
      if (spec.partition != null) {
        const pz = spec.partition, gx = spec.partGap;
        wall(-w / 2 + WT, pz, gx, pz + WT);
        wall(gx + 2, pz, w / 2 - WT, pz + WT);
        wbox(wb, wallMat, ...rect(gx, pz, gx + 2, pz + WT), 2.3, WALL_H, 3);
      }
      B.walls = wb.build(W.root);
      // telhado
      B.roof = new THREE.Group(); W.root.add(B.roof);
      const rb = new M.Batch();
      if (spec.roof === 'flat') {
        rb.add(MAT.concrete, M.xf(new THREE.BoxGeometry(w + 0.2, 0.25, d + 0.2), cx, WALL_H + 0.12, cz, 0, angle), 3);
        for (const [a, b, c, e] of [[-w / 2 - 0.1, -d / 2 - 0.1, w / 2 + 0.1, -d / 2 + 0.15], [-w / 2 - 0.1, d / 2 - 0.15, w / 2 + 0.1, d / 2 + 0.1], [-w / 2 - 0.1, -d / 2, -w / 2 + 0.15, d / 2], [w / 2 - 0.15, -d / 2, w / 2 + 0.1, d / 2]])
          wbox(rb, wallMat, ...rect(a, b, c, e), WALL_H, WALL_H + 0.6, 3);
        const [ax, az] = L(w / 4, -d / 4);
        rb.add(MAT.metalDark, M.xf(new THREE.BoxGeometry(1.2, 0.8, 1.2), ax, WALL_H + 0.65, az), 0);
      } else {
        const a = spec.roof === 'barn' ? 0.6 : 0.5;
        const half = d / 2 + 0.5, hr = (d / 2) * Math.tan(a), sl = half / Math.cos(a);
        const roofMat = spec.roofMat;
        for (const s of [-1, 1]) {
          let g = M.xf(new THREE.BoxGeometry(w + 0.6, 0.12, sl), 0, WALL_H + hr / 2 + 0.06 - 0.25 * 0, s * half / 2 - s * 0.25, s * a);
          g = M.xf(g, cx, 0, cz, 0, angle);
          rb.add(roofMat, g, 0);
        }
        // empenas
        for (const sx2 of [-1, 1]) {
          const lx = sx2 * (w / 2 - WT / 2);
          const pts = [[lx, WALL_H, -d / 2], [lx, WALL_H, d / 2], [lx, WALL_H + hr, 0]];
          const gg = new THREE.BufferGeometry();
          const arr = [];
          for (const off of [-WT / 2, WT / 2]) for (const [x, y, z] of (off < 0 ? pts : [pts[0], pts[2], pts[1]])) arr.push(x + off, y, z);
          gg.setAttribute('position', new THREE.Float32BufferAttribute(arr, 3));
          gg.computeVertexNormals();
          rb.add(wallMat, M.xf(gg, cx, 0, cz, 0, angle), 3);
        }
      }
      rb.build(B.roof);
      // placa
      if (spec.sign) {
        const s = new THREE.Mesh(new THREE.PlaneGeometry(Math.min(4.2, w - 1), 0.95), new THREE.MeshStandardMaterial({ map: signTexture(spec.sign), roughness: 0.8 }));
        const [px, pz] = L(0, d / 2 + 0.03);
        s.position.set(px, 2.65, pz); s.rotation.y = angle; s.castShadow = true;
        W.root.add(s);
      }
      // móveis: retângulo local, altura, material, tipo de saque
      B.furn = (lx0, lz0, lx1, lz1, h, mat, loot, extra) => {
        const [x0, z0, x1, z1] = rect(lx0, lz0, lx1, lz1);
        wbox(sb, mat, x0, z0, x1, z1, 0.1, h, 1.5);
        W.addCollider({ kind: 'box', x0, z0, x1, z1, h, furn: true });
        if (loot) return container(loot, (x0 + x1) / 2, (z0 + z1) / 2, [x0, z0, x1, z1], Object.assign({ bld: B }, extra || {}));
        return null;
      };
      B.deco = (lx0, lz0, lx1, lz1, y0, y1, mat) => { const [x0, z0, x1, z1] = rect(lx0, lz0, lx1, lz1); wbox(sb, mat, x0, z0, x1, z1, y0, y1, 1.5); };
      B.ix0 = B.x0 + WT; B.ix1 = B.x1 - WT; B.iz0 = B.z0 + WT; B.iz1 = B.z1 - WT;
      W.buildings.push(B);
      return B;
    }

    // mobília de uma casa
    function furnishHouse(B, w, d, part) {
      const f = B.furn, x0 = -w / 2 + WT, x1 = w / 2 - WT, z0 = -d / 2 + WT, z1 = d / 2 - WT;
      // quarto (fundos)
      const bed = f(x1 - 1.7, z0, x1 - 0.1, z0 + 2.1, 0.55, MAT.fabric, 'cama', { sleep: true });
      B.deco(x1 - 1.6, z0 + 0.05, x1 - 0.2, z0 + 0.45, 0.55, 0.75, MAT.white);
      f(x0, z0, x0 + 1.5, z0 + 0.65, 2.0, MAT.furn, 'guarda_roupa');
      // sala/cozinha (frente)
      const fz = part != null ? part + WT : z0 + 3;
      f(x0, z1 - 0.8, x0 + 0.85, z1, 1.85, MAT.white, 'geladeira');
      f(x0, fz + 0.6, x0 + 0.6, fz + 2.1, 1.9, MAT.furn, 'armario');
      f(x1 - 0.95, z1 - 2.6, x1, z1 - 0.4, 0.8, MAT.sofa, null);
      if (w >= 12) f(1.5, fz + 1.2, 2.9, fz + 2.1, 0.78, MAT.furn, null);
      if (part == null && d >= 9) f(x1 - 0.7, z0 + 2.8, x1, z0 + 4.2, 1.2, MAT.furn, 'armario');
      return bed;
    }

    const houseSpec = (cx, cz, w, d, k) => {
      const brick = chance(0.3);
      const part = d >= 10 ? -d / 2 + Math.floor(d * 0.45) : null;
      return {
        cx, cz, w, d, k, type: 'casa', name: 'Casa',
        wallTex: brick ? T.brick : T.plaster, wallColor: brick ? 0xffffff : pick(PLASTER),
        floor: chance(0.6) ? MAT.floorWood : MAT.floorTile, roof: 'gable', roofMat: pick(MAT.roofs),
        partition: part, partGap: -w / 2 + 1 + RI(0, 2),
      };
    };
    function placeIn(lot, w, d, face) {
      // face: direção da rua (dx,dz). Escolhe k e posiciona com recuo de 4 m.
      const k = face[1] === 1 ? 0 : face[0] === -1 ? 1 : face[1] === -1 ? 2 : 3;
      const sx = k % 2 ? d : w, sz = k % 2 ? w : d;
      let cx = (lot.x0 + lot.x1) / 2, cz = (lot.z0 + lot.z1) / 2;
      if (face[0] === 1) cx = lot.x1 - 4 - sx / 2;
      if (face[0] === -1) cx = lot.x0 + 4 + sx / 2;
      if (face[1] === 1) cz = lot.z1 - 4 - sz / 2;
      if (face[1] === -1) cz = lot.z0 + 4 + sz / 2;
      return { cx, cz, k };
    }

    // ---- lotes da cidade
    const lots = [];
    const Q = [[-44, -24], [-24, -4], [4, 24], [24, 44]];
    const faceX = r => r[0] === -44 ? [-1, 0] : r[1] === -4 ? [1, 0] : r[0] === 4 ? [-1, 0] : [1, 0];
    const faceZ = r => r[0] === -44 ? [0, -1] : r[1] === -4 ? [0, 1] : r[0] === 4 ? [0, -1] : [0, 1];
    for (const qx of Q) for (const qz of Q) lots.push({ x0: qx[0], x1: qx[1], z0: qz[0], z1: qz[1], faces: [faceX(qx), faceZ(qz)], inner: true });
    for (const q of Q) {
      lots.push({ x0: q[0], x1: q[1], z0: 52, z1: 72, faces: [[0, -1]] });
      lots.push({ x0: q[0], x1: q[1], z0: -72, z1: -52, faces: [[0, 1]] });
      lots.push({ x0: 52, x1: 72, z0: q[0], z1: q[1], faces: [[-1, 0]] });
      lots.push({ x0: -72, x1: -52, z0: q[0], z1: q[1], faces: [[1, 0]] });
    }
    // embaralha
    for (let i = lots.length - 1; i > 0; i--) { const j = Math.floor(rng() * (i + 1)); [lots[i], lots[j]] = [lots[j], lots[i]]; }
    const specials = ['mercado', 'farmacia', 'delegacia', 'oficina', 'mercado2'];
    const yardLots = [];
    for (const lot of lots) {
      const face = pick(lot.faces);
      let kind = 'casa';
      if (lot.inner && specials.length) kind = specials.shift();
      else if (chance(0.14)) kind = 'vazio';
      if (kind === 'vazio') { yardLots.push(lot); continue; }
      if (kind === 'casa') {
        const w = pick([10, 12, 12, 14]), d = pick([8, 10, 10, 12]);
        const p = placeIn(lot, w, d, face);
        const spec = houseSpec(p.cx, p.cz, w, d, p.k);
        const B = building(spec);
        furnishHouse(B, w, d, spec.partition);
        lot.b = B;
        if (chance(0.4)) fenceLot(lot, face);
        // carro na entrada
        if (chance(0.35)) {
          const [ex, ez] = B.L(w / 2 + 2.2, d / 2 + 2.2);
          if (!onRoad(ex, ez, 1)) addCar(ex, ez, B.angle + (face[0] ? Math.PI / 2 : 0) + U.rand(-0.1, 0.1), true);
        }
        if (chance(0.3)) { const [px, pz] = B.L(-w / 2 - 1.2, -d / 2 + 1); pallet(px, pz); }
        continue;
      }
      // comerciais
      const defs = {
        mercado: { w: 14, d: 12, sign: 'MERCADO', name: 'Mercado' },
        mercado2: { w: 12, d: 10, sign: 'MERCEARIA', name: 'Mercearia' },
        farmacia: { w: 12, d: 10, sign: 'FARMÁCIA', name: 'Farmácia' },
        delegacia: { w: 14, d: 12, sign: 'DELEGACIA', name: 'Delegacia' },
        oficina: { w: 14, d: 12, sign: 'OFICINA', name: 'Oficina', door: 4 },
      };
      const df = defs[kind];
      const p = placeIn(lot, df.w, df.d, face);
      const B = building({
        cx: p.cx, cz: p.cz, w: df.w, d: df.d, k: p.k, type: kind, name: df.name, sign: df.sign, door: df.door,
        wallTex: kind === 'delegacia' ? T.brick : T.concrete, wallColor: kind === 'delegacia' ? 0xffffff : pick([0xd0ccc2, 0xbfc8cf, 0xd8d0c0]),
        floor: kind === 'oficina' ? MAT.floorConc : MAT.floorTile, roof: 'flat',
      });
      lot.b = B;
      const w = df.w, d = df.d, x0 = -w / 2 + WT, x1 = w / 2 - WT, z0 = -d / 2 + WT, z1 = d / 2 - WT;
      const f = B.furn;
      if (kind === 'mercado' || kind === 'mercado2') {
        for (let z = z0 + 2; z < z1 - 3.5; z += 2.6) { f(x0 + 1.2, z, -1.1, z + 0.8, 1.6, MAT.shelf, 'mercado'); f(1.1, z, x1 - 1.2, z + 0.8, 1.6, MAT.shelf, 'mercado'); }
        f(x0, z0, x1, z0 + 0.7, 1.9, MAT.white, 'geladeira');
        f(x1 - 2.2, z1 - 1.8, x1 - 0.4, z1 - 1.0, 1.0, MAT.furn, null);
        lixeira(...B.L(w / 2 + 1.5, -d / 2 + 1.5));
        pallet(...B.L(-w / 2 - 1.4, -d / 2 + 1.5));
      } else if (kind === 'farmacia') {
        f(x0, z0, x1, z0 + 0.6, 2.0, MAT.shelf, 'farmacia');
        f(x0, z0 + 1.6, x0 + 0.6, z1 - 2.5, 2.0, MAT.shelf, 'farmacia');
        f(x1 - 0.6, z0 + 1.6, x1, z1 - 2.5, 2.0, MAT.shelf, 'farmacia');
        f(-2.5, z1 - 2.6, 2.5, z1 - 1.8, 1.05, MAT.furn, 'armario');
      } else if (kind === 'delegacia') {
        f(x0, z0, x0 + 2.4, z0 + 0.6, 2.0, MAT.locker, 'policia');
        f(x1 - 2.4, z0, x1, z0 + 0.6, 2.0, MAT.locker, 'policia');
        f(-3, 0, -1, 1.2, 0.78, MAT.furn, 'armario');
        f(1, 0, 3, 1.2, 0.78, MAT.furn, 'armario');
        f(x0, z1 - 2.6, x0 + 0.6, z1 - 0.8, 1.9, MAT.locker, 'armario');
        addCar(...B.L(w / 2 + 3, d / 2 + 2), B.angle, false, 0xe8e8e8);
      } else if (kind === 'oficina') {
        f(x0, z0, x0 + 1.8, z0 + 0.7, 1.0, MAT.crate, 'oficina');
        f(x1 - 1.8, z0, x1, z0 + 0.7, 1.0, MAT.crate, 'oficina');
        f(x0, -1, x0 + 0.7, 1.2, 1.1, MAT.locker, 'oficina');
        f(-1.5, z0, 1.5, z0 + 0.9, 0.95, MAT.furn, null);
        addCar(...B.L(1.5, 0.5), B.angle + Math.PI / 2, true);
        pallet(...B.L(w / 2 + 1.5, -d / 2 + 2));
        pallet(...B.L(w / 2 + 1.5, -d / 2 + 4));
      }
    }
    // árvores e restos nos lotes vazios
    for (const lot of yardLots) {
      for (let n = 0; n < 4; n++) treeAt(R(lot.x0 + 3, lot.x1 - 3), R(lot.z0 + 3, lot.z1 - 3), chance(0.5) ? 'oak' : 'pine');
      if (chance(0.5)) pallet(R(lot.x0 + 4, lot.x1 - 4), R(lot.z0 + 4, lot.z1 - 4));
      if (chance(0.4)) addCar(R(lot.x0 + 5, lot.x1 - 5), R(lot.z0 + 5, lot.z1 - 5), R(0, 6.28), true);
    }

    function fenceLot(lot, face) {
      const sb = batchAt((lot.x0 + lot.x1) / 2, (lot.z0 + lot.z1) / 2);
      const m = 0.6;
      const sides = [
        [[lot.x0 + m, lot.z0 + m], [lot.x1 - m, lot.z0 + m], [0, -1]],
        [[lot.x0 + m, lot.z1 - m], [lot.x1 - m, lot.z1 - m], [0, 1]],
        [[lot.x0 + m, lot.z0 + m], [lot.x0 + m, lot.z1 - m], [-1, 0]],
        [[lot.x1 - m, lot.z0 + m], [lot.x1 - m, lot.z1 - m], [1, 0]],
      ];
      for (const [a, b, n] of sides) {
        if (n[0] === face[0] && n[1] === face[1]) continue;
        const horiz = a[1] === b[1];
        const len = horiz ? b[0] - a[0] : b[1] - a[1];
        // portãozinho no meio do lado
        const gap0 = len / 2 - 1, gap1 = len / 2 + 1;
        for (const [s0, s1] of [[0, gap0], [gap1, len]]) {
          const x0 = horiz ? a[0] + s0 : a[0] - 0.05, x1 = horiz ? a[0] + s1 : a[0] + 0.05;
          const z0 = horiz ? a[1] - 0.05 : a[1] + s0, z1 = horiz ? a[1] + 0.05 : a[1] + s1;
          wbox(sb, MAT.fence, x0, z0, x1, z1, 0.45, 0.6, 1);
          wbox(sb, MAT.fence, x0, z0, x1, z1, 0.85, 1.0, 1);
          for (let t = s0; t <= s1; t += 0.5) {
            const px = horiz ? a[0] + t : a[0], pz = horiz ? a[1] : a[1] + t;
            wbox(sb, MAT.fence, px - 0.05, pz - 0.05, px + 0.05, pz + 0.05, 0, 1.15, 1);
          }
          W.addCollider({ kind: 'box', x0, z0, x1, z1, h: 1.1 });
        }
      }
    }
    function pallet(x, z) {
      const sb = batchAt(x, z);
      const h = U.rand(0.3, 0.9);
      wbox(sb, MAT.crate, x - 0.6, z - 0.5, x + 0.6, z + 0.5, 0, h, 1);
      W.addCollider({ kind: 'box', x0: x - 0.6, z0: z - 0.5, x1: x + 0.6, z1: z + 0.5, h, furn: true });
      container('palete', x, z, [x - 0.6, z - 0.5, x + 0.6, z + 0.5]);
    }
    function lixeira(x, z) {
      const sb = batchAt(x, z);
      wbox(sb, MAT.locker, x - 0.9, z - 0.6, x + 0.9, z + 0.6, 0, 1.3, 1);
      wbox(sb, MAT.metalDark, x - 0.95, z - 0.65, x + 0.95, z + 0.65, 1.3, 1.38, 1);
      W.addCollider({ kind: 'box', x0: x - 0.9, z0: z - 0.6, x1: x + 0.9, z1: z + 0.6, h: 1.3, furn: true });
      container('lixeira', x, z, [x - 0.9, z - 0.6, x + 0.9, z + 0.6]);
    }

    // ---- carros
    function addCar(x, z, rot, wreck = true, color) {
      if (!W.inMap(x, z)) return;
      const g = M.car(color || pick(CAR_COLORS), wreck);
      g.position.set(x, 0, z); g.rotation.y = rot;
      g.traverse(c => { if (c.isMesh) { c.castShadow = true; c.receiveShadow = true; } });
      W.root.add(g);
      const c = Math.abs(Math.cos(rot)), s = Math.abs(Math.sin(rot));
      const hx = 0.92 * c + 2.15 * s, hz = 0.92 * s + 2.15 * c;
      const col = W.addCollider({ kind: 'box', x0: x - hx, z0: z - hz, x1: x + hx, z1: z + hz, h: 1.5, car: true });
      const car = { x, z, rot, mesh: g, col, scrapped: false };
      car.cont = container('porta_malas', x, z, [col.x0, col.z0, col.x1, col.z1], { car });
      W.cars.push(car);
      return car;
    }
    // carros abandonados nas ruas
    for (const r of W.roads) {
      const horiz = (r.x1 - r.x0) > (r.z1 - r.z0);
      const len = horiz ? r.x1 - r.x0 : r.z1 - r.z0;
      const n = Math.round(len / (r.highway ? 32 : 26));
      for (let i = 0; i < n; i++) {
        const t = R(6, len - 6), lane = pick([-1.9, 1.9]);
        const x = horiz ? r.x0 + t : (r.x0 + r.x1) / 2 + lane, z = horiz ? (r.z0 + r.z1) / 2 + lane : r.z0 + t;
        if (inIntersection(x, z, r) || Math.abs(x) < 8 && Math.abs(z) < 8) continue;
        if (W.cars.some(c => U.dist(c.x, c.z, x, z) < 7)) continue;
        const base = horiz ? Math.PI / 2 : 0;
        const rot = base + (chance(0.5) ? Math.PI : 0) + (chance(0.25) ? R(-0.9, 0.9) : R(-0.08, 0.08));
        addCar(x, z, rot, true);
      }
    }

    // ---- posto de gasolina
    {
      const px = pick([-1, 1]) * 108, pz = -22;
      patch(MAT.dirt, px, pz + 4, 16, 14, 0.008);
      wbox(batchAt(px, pz), MAT.concrete, px - 12, pz - 7, px + 12, pz + 16, 0, 0.06, 3);
      reserve(px - 14, pz - 9, px + 14, pz + 18);
      const B = building({ cx: px, cz: pz - 2, w: 12, d: 8, k: 0, type: 'posto', name: 'Posto de gasolina', sign: 'POSTO', wallTex: T.concrete, wallColor: 0xe0dcd0, floor: MAT.floorTile, roof: 'flat' });
      const f = B.furn, x0 = -6 + WT, x1 = 6 - WT, z0 = -4 + WT;
      f(x0 + 1, z0 + 1.6, -0.8, z0 + 2.4, 1.6, MAT.shelf, 'mercado');
      f(0.8, z0 + 1.6, x1 - 1, z0 + 2.4, 1.6, MAT.shelf, 'mercado');
      f(x0, z0, x0 + 1.8, z0 + 0.7, 1.0, MAT.crate, 'oficina');
      f(x1 - 2.5, z0, x1, z0 + 0.7, 1.9, MAT.white, 'geladeira');
      // cobertura e bombas
      const sb = batchAt(px, pz);
      const cz0 = pz + 6, cz1 = pz + 14;
      wbox(sb, MAT.lineW, px - 7, cz0, px + 7, cz1, 4.4, 4.9, 2);
      wbox(sb, MAT.roofs[0], px - 7.05, cz0 - 0.05, px + 7.05, cz1 + 0.05, 4.4, 4.6, 2);
      for (const [x, z] of [[px - 5, cz0 + 1], [px + 5, cz0 + 1], [px - 5, cz1 - 1], [px + 5, cz1 - 1]]) {
        wbox(sb, MAT.lineW, x - 0.2, z - 0.2, x + 0.2, z + 0.2, 0, 4.4, 1);
        W.addCollider({ kind: 'box', x0: x - 0.2, z0: z - 0.2, x1: x + 0.2, z1: z + 0.2, h: 4.4 });
      }
      for (const x of [px - 2, px + 2]) {
        wbox(sb, MAT.concrete, x - 0.6, pz + 9.4, x + 0.6, pz + 10.6, 0, 0.2, 1);
        wbox(sb, MAT.roofs[0], x - 0.35, pz + 9.6, x + 0.35, pz + 10.4, 0.2, 1.7, 1);
        W.addCollider({ kind: 'box', x0: x - 0.6, z0: pz + 9.4, x1: x + 0.6, z1: pz + 10.6, h: 1.7 });
      }
      addCar(px + R(-3, 3), pz + 12.5, Math.PI / 2 + R(-0.2, 0.2), true);
      lixeira(px + 8, pz - 4);
      W.zones.push({ x: px, z: pz, r: 22, d: 0.7, name: 'posto' });
    }

    // ---- fazendas e cabanas
    const farSpots = [];
    function freeArea(x, z, r) {
      if (!W.inMap(x - r, z - r) || !W.inMap(x + r, z + r)) return false;
      if (Math.abs(x) < 90 && Math.abs(z) < 90) return false;
      for (let a = 0; a < 16; a++) { const px = x + Math.cos(a / 16 * Math.PI * 2) * r, pz = z + Math.sin(a / 16 * Math.PI * 2) * r; if (isReserved(px, pz)) return false; }
      return !isReserved(x, z) && !farSpots.some(s => U.dist(s.x, s.z, x, z) < s.r + r + 10);
    }
    function findSpot(r, tries = 300) {
      for (let i = 0; i < tries; i++) {
        const x = R(-140, 140), z = R(-140, 140);
        if (freeArea(x, z, r)) { const s = { x: Math.round(x), z: Math.round(z), r }; farSpots.push(s); return s; }
      }
      return null;
    }
    for (let n = 0; n < 3; n++) {
      const s = findSpot(24);
      if (!s) continue;
      patch(MAT.dirt, s.x, s.z, 20, 18);
      const hb = building(Object.assign(houseSpec(s.x - 9, s.z - 6, 10, 8, RI(0, 3)), { name: 'Casa de fazenda' }));
      furnishHouse(hb, 10, 8, null);
      const bb = building({ cx: s.x + 9, cz: s.z + 4, w: 12, d: 16, k: RI(0, 3), type: 'celeiro', name: 'Celeiro', door: 4, wallTex: T.wood, wallColor: 0x8a3a2a, floor: MAT.floorConc, roof: 'barn', roofMat: MAT.roofMetal });
      bb.furn(-5.6, -7.6, -3.6, -6.6, 1.0, MAT.crate, 'fazenda');
      bb.furn(3.6, -7.6, 5.6, -6.6, 1.0, MAT.crate, 'fazenda');
      bb.furn(-5.6, -2, -4.6, 0, 1.0, MAT.crate, 'fazenda');
      bb.furn(3.4, -2, 5.6, 0.5, 1.1, MAT.hay, null);
      bb.furn(3.4, 1.5, 5.6, 3.6, 1.1, MAT.hay, null);
      addCar(s.x + R(-4, 4), s.z + 12, R(0, 6.28), true);
      pallet(s.x - 3, s.z + 6);
      W.zones.push({ x: s.x, z: s.z, r: 26, d: 0.5, name: 'fazenda' });
    }
    for (let n = 0; n < 3; n++) {
      const s = findSpot(8);
      if (!s) continue;
      const B = building({ cx: s.x, cz: s.z, w: 6, d: 6, k: RI(0, 3), type: 'cabana', name: 'Cabana', wallTex: T.wood, wallColor: 0x8a6a48, floor: MAT.floorWood, roof: 'gable', roofMat: MAT.roofs[2] });
      B.furn(-2.76, -2.76, -1.2, -2.1, 1.9, MAT.furn, 'armario');
      B.furn(1.0, -2.76, 2.76, -0.8, 0.5, MAT.fabric, 'cama', { sleep: true });
      B.furn(-2.76, 0.5, -1.8, 2.0, 1.0, MAT.crate, 'fazenda');
    }

    // ---- lagos
    for (let n = 0; n < 3; n++) {
      const r = R(13, 22);
      const s = findSpot(r + 4);
      if (!s) continue;
      const lake = { x: s.x, z: s.z, r };
      W.lakes.push(lake);
      patch(MAT.sand, s.x, s.z, r + 3, r + 3, 0.01);
      const geo = new THREE.CircleGeometry(r, 48); geo.rotateX(-Math.PI / 2);
      const m = new THREE.Mesh(geo, MAT.water); m.position.set(s.x, 0.06, s.z); m.receiveShadow = true; W.root.add(m);
      W.addCollider({ kind: 'circle', x: s.x, z: s.z, r: r - 1.6, h: 0, water: true });
      for (let z = Math.floor(s.z - r - 1); z <= s.z + r + 1; z++) for (let x = Math.floor(s.x - r - 1); x <= s.x + r + 1; x++) {
        if (!W.inMap(x, z)) continue;
        if (U.dist(x + 0.5, z + 0.5, s.x, s.z) < r + 0.6) W.water[W.ci(x, z)] = 1;
      }
    }

    // ============================================================
    // Natureza (instanciada)
    // ============================================================
    const NG = M.natureGeos();
    const trees = W.trees, rocks = W.rocks, bushes = W.bushes;
    function treeAt(x, z, kind) {
      if (!W.inMap(x, z)) return;
      const s = R(0.8, 1.35);
      const t = { x, z, kind, s, rot: R(0, 6.28), hp: 10, alive: true, tint: R(0.75, 1.15) };
      t.col = W.addCollider({ kind: 'circle', x, z, r: 0.32 * s, h: 5, tree: t });
      W.trees.push(t);
    }
    const nearLake = (x, z, m) => W.lakes.some(l => U.dist(x, z, l.x, l.z) < l.r + m);
    for (let i = 0; i < 16000 && trees.length < 2600; i++) {
      const x = R(-157, 157), z = R(-157, 157);
      const edge = Math.max(Math.abs(x), Math.abs(z)) > 146;
      const f = U.fbm(x / 45, z / 45, seed + 31, 3);
      let p = edge ? 0.95 : U.smooth(0.42, 0.62, f) * 0.9 + 0.03;
      if (Math.abs(x) < 82 && Math.abs(z) < 82) p *= 0.05;
      if (rng() > p) continue;
      if (isReserved(x, z) || onRoad(x, z, 3) || nearLake(x, z, 3)) continue;
      if (trees.length && W.query(x - 1.2, z - 1.2, x + 1.2, z + 1.2).some(c => c.tree && U.dist(c.x, c.z, x, z) < 2.2)) continue;
      treeAt(x, z, rng() < 0.62 ? 'pine' : 'oak');
    }
    for (let i = 0; i < 1500 && rocks.length < 170; i++) {
      const x = R(-150, 150), z = R(-150, 150);
      if (Math.abs(x) < 80 && Math.abs(z) < 80) continue;
      if (isReserved(x, z) || onRoad(x, z, 2) || nearLake(x, z, 1)) continue;
      const n = rng() < 0.4 ? RI(2, 4) : 1;
      for (let k = 0; k < n; k++) {
        const rx = x + R(-2.5, 2.5), rz = z + R(-2.5, 2.5), s = R(0.45, 1.25);
        const r = { x: rx, z: rz, s, v: RI(0, 2), rot: R(0, 6.28), hp: 12, alive: true };
        r.col = W.addCollider({ kind: 'circle', x: rx, z: rz, r: 0.8 * s, h: s, rock: r });
        rocks.push(r);
      }
    }
    for (let i = 0; i < 2500 && bushes.length < 420; i++) {
      const x = R(-152, 152), z = R(-152, 152);
      if (isReserved(x, z) && !(Math.abs(x) < 76 && Math.abs(z) < 76 && chance(0.3))) continue;
      if (onRoad(x, z, 1.5) || nearLake(x, z, 0.5)) continue;
      if (W.query(x - 0.8, z - 0.8, x + 0.8, z + 0.8).length) continue;
      const berry = rng() < 0.12;
      const b = { x, z, s: R(0.7, 1.3), rot: R(0, 6.28), berry };
      if (berry) b.cont = container('arbusto', x, z, [x - 0.7, z - 0.7, x + 0.7, z + 0.7], { bush: b });
      bushes.push(b);
    }

    // Instâncias agrupadas em blocos de 60 m para que o recorte por câmera funcione.
    function inst(geo, mat, list, mk, opts = {}) {
      const key = opts.key || 'idx';
      const groups = new Map();
      for (const o of list) {
        const k = Math.floor((o.x + HALF) / 60) + ',' + Math.floor((o.z + HALF) / 60);
        if (!groups.has(k)) groups.set(k, []);
        groups.get(k).push(o);
      }
      const res = new Map();
      res.parts = []; res.view = opts.view || 150;
      W.instSets.push(res);
      const mat4 = new THREE.Matrix4(), q = new THREE.Quaternion(), e = new THREE.Euler(), col = new THREE.Color();
      for (const [k, items] of groups) {
        const g = new THREE.BufferGeometry();
        for (const name in geo.attributes) g.setAttribute(name, geo.attributes[name]);
        if (geo.index) g.setIndex(geo.index);
        const m = new THREE.InstancedMesh(g, mat, items.length);
        let cx = 0, cz = 0;
        items.forEach((o, i) => {
          o[key] = i; o[key + 'k'] = k;
          const r = mk(o, col);
          e.set(r.rx || 0, r.ry || 0, r.rz || 0); q.setFromEuler(e);
          mat4.compose(new THREE.Vector3(r.x, r.y || 0, r.z), q, new THREE.Vector3(r.sx, r.sy == null ? r.sx : r.sy, r.sz == null ? r.sx : r.sz));
          m.setMatrixAt(i, mat4);
          if (opts.color) m.setColorAt(i, col);
          cx += o.x; cz += o.z;
        });
        cx /= items.length; cz /= items.length;
        let rad = 0;
        for (const o of items) rad = Math.max(rad, U.dist(o.x, o.z, cx, cz));
        g.boundingSphere = new THREE.Sphere(new THREE.Vector3(cx, 3, cz), rad + 7);
        m.castShadow = opts.cast !== false; m.receiveShadow = true;
        m.instanceMatrix.needsUpdate = true;
        if (m.instanceColor) m.instanceColor.needsUpdate = true;
        W.root.add(m);
        res.set(k, m);
        res.parts.push({ m, cx, cz, rad });
      }
      res.hide = (o) => {
        const m = res.get(o[key + 'k']);
        if (!m) return;
        m.setMatrixAt(o[key], new THREE.Matrix4().makeScale(0, 0, 0));
        m.instanceMatrix.needsUpdate = true;
      };
      res.set2 = (o, matrix) => { const m = res.get(o[key + 'k']); if (m) { m.setMatrixAt(o[key], matrix); m.instanceMatrix.needsUpdate = true; } };
      return res;
    }
    const pines = trees.filter(t => t.kind === 'pine'), oaks = trees.filter(t => t.kind === 'oak');
    const treeMk = t => ({ x: t.x, z: t.z, ry: t.rot, sx: t.s, sy: t.s * R(0.9, 1.15) });
    W.treeMeshes = {
      pine: [inst(NG.pineTrunk, MAT.bark, pines, treeMk, { view: 125 }), inst(NG.pineLeaves, MAT.pine, pines, (t, c) => { c.setRGB(t.tint, t.tint, t.tint * 0.95); return treeMk(t); }, { color: true, view: 125 })],
      oak: [inst(NG.oakTrunk, MAT.bark, oaks, treeMk, { view: 125 }), inst(NG.oakLeaves, MAT.oak, oaks, (t, c) => { c.setRGB(t.tint * 1.05, t.tint, t.tint * 0.8); return treeMk(t); }, { color: true, view: 125 })],
    };
    W.rockMeshes = [0, 1, 2].map(v => {
      const list = rocks.filter(r => r.v === v);
      return inst(NG.rocks[v], MAT.rock, list, r => ({ x: r.x, y: 0.1 * r.s, z: r.z, ry: r.rot, sx: r.s }), { view: 110 });
    });
    W.bushMesh = inst(NG.bush, MAT.bush, bushes, (b, c) => { const k = R(0.8, 1.15); c.setRGB(k, k, k * 0.9); return { x: b.x, z: b.z, ry: b.rot, sx: b.s, sy: b.s * 0.8 }; }, { color: true, view: 85 });
    const berryB = bushes.filter(b => b.berry);
    W.berryMesh = inst(NG.berries, MAT.berry, berryB, b => ({ x: b.x, z: b.z, ry: b.rot, sx: b.s, sy: b.s * 0.8 }), { cast: false, key: 'bidx', view: 60 });
    // tufos de grama
    const tufts = [];
    for (let i = 0; i < 9000 && tufts.length < 4500; i++) {
      const x = R(-155, 155), z = R(-155, 155);
      if (onRoad(x, z, 0.3) || nearLake(x, z, 0.5)) continue;
      if (isReserved(x, z) && rng() < 0.8) continue;
      tufts.push({ x, z, s: R(0.6, 1.4), r: R(0, 6.28), k: R(0.75, 1.2) });
    }
    inst(NG.grass, MAT.grass, tufts, (t, c) => { c.setRGB(t.k * 1.05, t.k, t.k * 0.7); return { x: t.x, z: t.z, ry: t.r, sx: t.s }; }, { color: true, cast: false, view: 42 });

    W.hideTree = t => {
      t.alive = false;
      W.removeCollider(t.col);
      for (const m of W.treeMeshes[t.kind]) m.hide(t);
    };
    W.hideRock = r => {
      r.alive = false;
      W.removeCollider(r.col);
      W.rockMeshes[r.v].hide(r);
    };
    W.setBerries = (b, on) => {
      if (!on) return W.berryMesh.hide(b);
      const mat = new THREE.Matrix4().compose(new THREE.Vector3(b.x, 0, b.z), new THREE.Quaternion().setFromEuler(new THREE.Euler(0, b.rot, 0)), new THREE.Vector3(b.s, b.s * 0.8, b.s));
      W.berryMesh.set2(b, mat);
    };
    // esconde blocos de vegetação além da distância de visão de cada tipo
    W.cull = (x, z, far) => {
      for (const set of W.instSets) {
        const v = Math.min(set.view, far);
        for (const p of set.parts) p.m.visible = U.dist(x, z, p.cx, p.cz) - p.rad < v;
      }
    };
    W.scrapCar = car => {
      car.scrapped = true;
      car.mesh.traverse(c => { if (c.isMesh && c.material.color) { c.material = c.material.clone(); c.material.color.multiplyScalar(0.45); } });
      car.mesh.rotation.z = 0.05;
    };

    // monta os lotes estáticos
    for (const b of chunks.values()) b.build(W.root);
    W.root.traverse(o => { if (o.isMesh && !o.isInstancedMesh) { o.updateMatrix(); o.matrixAutoUpdate = false; } });

    // ============================================================
    // Consultas
    // ============================================================
    W.buildingAt = (x, z) => {
      for (const b of W.buildings) if (x > b.ix0 && x < b.ix1 && z > b.iz0 && z < b.iz1) return b;
      return null;
    };
    W.density = (x, z) => {
      if (Math.abs(x) < 80 && Math.abs(z) < 80) return 1;
      for (const s of W.zones) if (U.dist(x, z, s.x, s.z) < s.r) return s.d;
      return 0.3;
    };
    W.waterAt = (x, z) => W.inMap(x, z) && W.water[W.ci(x, z)] > 0;
    W.nearWater = (x, z, r) => {
      for (const l of W.lakes) { const d = U.dist(x, z, l.x, l.z); if (d < l.r + r && d > l.r - 2.5 - r) return true; }
      return false;
    };
    W.spawn = { x: -118, z: 7.5 };
    // carro batido do jogador
    W.startCar = addCar(-121, 7.5, Math.PI / 2 + 0.35, true, 0x2c4a6a);
    W.startCar.cont.items = [{ id: 'faca', n: 1, dur: 140 }, { id: 'agua', n: 1 }, { id: 'barra', n: 2 }, { id: 'bandagem', n: 2 }, { id: 'garrafa', n: 1 }];

    // ============================================================
    // Imagem do minimapa
    // ============================================================
    {
      const c = document.createElement('canvas'); c.width = SIZE; c.height = SIZE;
      const g = c.getContext('2d');
      const img = g.createImageData(SIZE, SIZE);
      for (let z = 0; z < SIZE; z++) for (let x = 0; x < SIZE; x++) {
        const wx = x - HALF, wz = z - HALF;
        const n = U.fbm(wx / 34, wz / 34, seed + 11, 3);
        const p = (z * SIZE + x) * 4;
        img.data[p] = 66 + n * 30; img.data[p + 1] = 84 + n * 26; img.data[p + 2] = 46; img.data[p + 3] = 255;
        if (W.water[z * SIZE + x]) { img.data[p] = 40; img.data[p + 1] = 72; img.data[p + 2] = 92; }
      }
      g.putImageData(img, 0, 0);
      g.fillStyle = 'rgba(25,45,25,0.85)';
      for (const t of trees) g.fillRect(t.x + HALF - 1, t.z + HALF - 1, 2, 2);
      g.fillStyle = '#4a4a4a';
      for (const r of W.roads) g.fillRect(r.x0 + HALF, r.z0 + HALF, r.x1 - r.x0, r.z1 - r.z0);
      for (const b of W.buildings) {
        g.fillStyle = b.type === 'casa' || b.type === 'cabana' ? '#8a7a66' : b.type === 'celeiro' ? '#7a3a2a' : '#b0aa9a';
        g.fillRect(b.x0 + HALF, b.z0 + HALF, b.x1 - b.x0, b.z1 - b.z0);
      }
      W.mapCanvas = c;
    }
    return W;
  };
})(window.PZ);
