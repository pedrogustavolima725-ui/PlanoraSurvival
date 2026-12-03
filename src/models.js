'use strict';
/* Planora Survival — modelos 3D procedurais (pessoas, zumbis, animais, armas, carros, estruturas). */
(function (PZ) {
  const M = PZ.Models = {};
  const V3 = THREE.Vector3;
  const U = PZ.U;

  // ---------- geometria ----------
  M.xf = (geo, x = 0, y = 0, z = 0, rx = 0, ry = 0, rz = 0, sx = 1, sy = 1, sz = 1) => {
    const m = new THREE.Matrix4().compose(new V3(x, y, z), new THREE.Quaternion().setFromEuler(new THREE.Euler(rx, ry, rz)), new V3(sx, sy, sz));
    const g = geo.index ? geo.toNonIndexed() : geo.clone();
    g.applyMatrix4(m);
    return g;
  };
  // UV em coordenadas de mundo (projeção pela normal dominante)
  M.worldUV = (g, scale) => {
    const p = g.attributes.position, n = g.attributes.normal, uv = new Float32Array(p.count * 2);
    for (let i = 0; i < p.count; i++) {
      const nx = Math.abs(n.getX(i)), ny = Math.abs(n.getY(i)), nz = Math.abs(n.getZ(i));
      let u, v;
      if (ny >= nx && ny >= nz) { u = p.getX(i); v = p.getZ(i); }
      else if (nx >= nz) { u = p.getZ(i); v = p.getY(i); }
      else { u = p.getX(i); v = p.getY(i); }
      uv[i * 2] = u / scale; uv[i * 2 + 1] = v / scale;
    }
    g.setAttribute('uv', new THREE.BufferAttribute(uv, 2));
    return g;
  };
  M.merge = (geos) => {
    let count = 0;
    for (const g of geos) count += g.attributes.position.count;
    const pos = new Float32Array(count * 3), nor = new Float32Array(count * 3), uv = new Float32Array(count * 2);
    const hasCol = geos.every(g => g.attributes.color);
    const col = hasCol ? new Float32Array(count * 3) : null;
    let o = 0;
    for (const g of geos) {
      const c = g.attributes.position.count;
      pos.set(g.attributes.position.array, o * 3);
      nor.set(g.attributes.normal.array, o * 3);
      if (g.attributes.uv) uv.set(g.attributes.uv.array, o * 2);
      if (hasCol) col.set(g.attributes.color.array, o * 3);
      o += c;
    }
    const out = new THREE.BufferGeometry();
    out.setAttribute('position', new THREE.BufferAttribute(pos, 3));
    out.setAttribute('normal', new THREE.BufferAttribute(nor, 3));
    out.setAttribute('uv', new THREE.BufferAttribute(uv, 2));
    if (hasCol) out.setAttribute('color', new THREE.BufferAttribute(col, 3));
    out.computeBoundingSphere();
    return out;
  };
  // pinta uma geometria com uma cor sólida por vértice
  M.colored = (g, hex) => {
    const c = new THREE.Color(hex).convertSRGBToLinear(), n = g.attributes.position.count, arr = new Float32Array(n * 3);
    for (let i = 0; i < n; i++) { arr[i * 3] = c.r; arr[i * 3 + 1] = c.g; arr[i * 3 + 2] = c.b; }
    g.setAttribute('color', new THREE.BufferAttribute(arr, 3));
    return g;
  };
  // Agrupa geometrias por material e gera uma malha por material.
  M.Batch = class {
    constructor() { this.groups = new Map(); }
    add(mat, geo, uvScale) {
      if (uvScale) M.worldUV(geo, uvScale);
      if (!this.groups.has(mat)) this.groups.set(mat, []);
      this.groups.get(mat).push(geo);
    }
    box(mat, w, h, d, x, y, z, ry = 0, uvScale = 2) { this.add(mat, M.xf(new THREE.BoxGeometry(w, h, d), x, y, z, 0, ry), uvScale); }
    build(parent, { cast = true, receive = true } = {}) {
      const meshes = [];
      for (const [mat, geos] of this.groups) {
        const mesh = new THREE.Mesh(M.merge(geos), mat);
        mesh.castShadow = cast; mesh.receiveShadow = receive;
        mesh.matrixAutoUpdate = false;
        parent.add(mesh); meshes.push(mesh);
      }
      return meshes;
    }
  };

  // cores definidas em sRGB e convertidas para o espaço linear do renderizador
  const std = (color, o = {}) => { const m = new THREE.MeshStandardMaterial(Object.assign({ color, roughness: 0.85, metalness: 0 }, o)); m.color.convertSRGBToLinear(); if (o.emissive) m.emissive.convertSRGBToLinear(); return m; };
  M.std = std;

  // ---------- humanoide ----------
  M.human = function (o) {
    const g = new THREE.Group();
    const mat = std(0xffffff, { vertexColors: true, roughness: 0.9 });
    const part = (boxes, parent) => {
      const geos = boxes.map(([w, h, d, x, y, z, c]) => M.colored(M.xf(new THREE.BoxGeometry(w, h, d), x, y, z), c));
      const m = new THREE.Mesh(M.merge(geos), mat);
      m.castShadow = true; m.receiveShadow = true;
      parent.add(m);
      return m;
    };
    const shoes = o.shoes || 0x2a2420, hair = o.hair || 0x2b1d12;
    const limb = (x, y) => { const p = new THREE.Group(); p.position.set(x, y, 0); g.add(p); return p; };
    const legL = limb(-0.11, 0.92), legR = limb(0.11, 0.92);
    for (const L of [legL, legR]) part([[0.17, 0.88, 0.2, 0, -0.44, 0, o.pants], [0.18, 0.1, 0.3, 0, -0.85, 0.04, shoes]], L);
    const body = new THREE.Group(); body.position.y = 0.92; g.add(body);
    const bodyBoxes = [[0.44, 0.16, 0.24, 0, 0.02, 0, o.pants], [0.46, 0.62, 0.27, 0, 0.36, 0, o.shirt], [0.12, 0.08, 0.12, 0, 0.71, 0, o.skin]];
    for (const b of o.stains || []) bodyBoxes.push(b);
    part(bodyBoxes, body);
    const headG = new THREE.Group(); headG.position.set(0, 0.8, 0); body.add(headG);
    const headBoxes = [[0.25, 0.28, 0.27, 0, 0, 0, o.skin], [0.27, 0.07, 0.29, 0, 0.16, -0.01, hair], [0.27, 0.18, 0.06, 0, 0.06, -0.13, hair]];
    if (o.eyes) headBoxes.push([0.05, 0.03, 0.02, -0.06, 0.03, 0.14, o.eyes], [0.05, 0.03, 0.02, 0.06, 0.03, 0.14, o.eyes]);
    part(headBoxes, headG);
    const arm = (x) => {
      const p = new THREE.Group(); p.position.set(x, 0.62, 0); body.add(p);
      part([[0.13, 0.62, 0.15, 0, -0.3, 0, o.shirt], [0.11, 0.12, 0.12, 0, -0.66, 0, o.skin]], p);
      return p;
    };
    const armL = arm(-0.31), armR = arm(0.31);
    const hand = new THREE.Group(); hand.position.set(0, -0.68, 0.02); armR.add(hand);
    return { group: g, body, legL, legR, armL, armR, head: headG, hand, mats: [mat], pack: null };
  };

  const ZSKIN = [0x7b8a68, 0x8a9578, 0x6f7d5e, 0x9a9a82, 0x7a7f6a];
  const ZSHIRT = [0x4a3c34, 0x3d4a5a, 0x5a4a3a, 0x6a5a4a, 0x3a3a3a, 0x5c3a3a, 0x4d5a45, 0x787060];
  const ZPANTS = [0x2e3440, 0x3a3226, 0x2a2a2a, 0x4a4436];
  M.zombie = function (type) {
    const brute = type === 'brute';
    const stains = [];
    for (let k = 0; k < 3; k++) stains.push([U.rand(0.12, 0.24), U.rand(0.08, 0.2), 0.02, U.rand(-0.15, 0.15), 0.25 + U.rand(0, 0.3), 0.14, 0x4a0a0a]);
    const h = M.human({
      skin: brute ? 0x8a7a70 : U.pick(ZSKIN),
      shirt: brute ? 0x5a4038 : U.pick(ZSHIRT),
      pants: U.pick(ZPANTS),
      hair: U.pick([0x1a1410, 0x3a2a1a, 0x555048, 0x111111]),
      eyes: 0xa01818, stains,
    });
    if (brute) h.group.scale.set(1.35, 1.3, 1.35);
    else if (type === 'runner') h.group.scale.set(0.92, 1.0, 0.92);
    h.body.rotation.x = brute ? 0.12 : U.rand(0.1, 0.3);
    h.head.rotation.z = U.rand(-0.3, 0.3);
    return h;
  };

  M.deer = function () {
    const g = new THREE.Group();
    const fur = std(0x7a5232), belly = std(0xb89a78), dark = std(0x2a1d12);
    const box = (w, h, d, mat, x, y, z, parent = g) => { const m = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), mat); m.position.set(x, y, z); m.castShadow = true; parent.add(m); return m; };
    box(0.42, 0.45, 1.15, fur, 0, 1.0, 0);
    box(0.36, 0.12, 0.9, belly, 0, 0.8, 0);
    const neck = new THREE.Group(); neck.position.set(0, 1.15, 0.5); neck.rotation.x = -0.6; g.add(neck);
    box(0.2, 0.55, 0.2, fur, 0, 0.25, 0, neck);
    const head = box(0.2, 0.22, 0.38, fur, 0, 0.55, 0.1, neck);
    box(0.08, 0.08, 0.08, dark, 0, 0.5, 0.31, neck);
    box(0.05, 0.16, 0.08, fur, -0.1, 0.72, 0, neck); box(0.05, 0.16, 0.08, fur, 0.1, 0.72, 0, neck);
    box(0.14, 0.14, 0.06, belly, 0, 1.12, -0.6);
    const legs = [];
    for (const [x, z] of [[-0.14, 0.42], [0.14, 0.42], [-0.14, -0.42], [0.14, -0.42]]) {
      const p = new THREE.Group(); p.position.set(x, 0.85, z); g.add(p);
      box(0.08, 0.85, 0.09, fur, 0, -0.42, 0, p);
      box(0.09, 0.06, 0.1, dark, 0, -0.84, 0.01, p);
      legs.push(p);
    }
    return { group: g, legs, neck, mats: [fur, belly, dark], head };
  };

  // ---------- armas (apontando para +z, empunhadura na origem) ----------
  const WMAT = {};
  function wm(key, color, o) { return WMAT[key] || (WMAT[key] = std(color, o)); }
  M.weapon = function (id) {
    const g = new THREE.Group();
    const add = (geo, mat, x, y, z, rx = 0, ry = 0, rz = 0) => { const m = new THREE.Mesh(geo, mat); m.position.set(x, y, z); m.rotation.set(rx, ry, rz); m.castShadow = true; g.add(m); return m; };
    const B = (w, h, d) => new THREE.BoxGeometry(w, h, d);
    const C = (rt, rb, h, s = 8) => new THREE.CylinderGeometry(rt, rb, h, s);
    const black = wm('black', 0x1c1c1e, { roughness: 0.5, metalness: 0.5 }), steel = wm('steel', 0x9aa0a6, { roughness: 0.35, metalness: 0.8 });
    const wood = wm('wood', 0x7a4f2a), lightWood = wm('lwood', 0xb58a55), grip = wm('grip', 0x2a2a2a);
    switch (id) {
      case 'pistola':
        add(B(0.036, 0.11, 0.055), grip, 0, -0.045, -0.005);
        add(B(0.04, 0.045, 0.19), black, 0, 0.03, 0.06);
        add(B(0.03, 0.02, 0.12), grip, 0, 0.0, 0.08);
        add(B(0.006, 0.012, 0.01), black, 0, 0.058, 0.145);
        add(B(0.008, 0.012, 0.01), black, -0.011, 0.058, -0.025); add(B(0.008, 0.012, 0.01), black, 0.011, 0.058, -0.025);
        break;
      case 'espingarda':
        add(B(0.05, 0.09, 0.32), wood, 0, -0.02, -0.18); add(B(0.06, 0.08, 0.22), black, 0, 0.01, 0.08);
        add(C(0.022, 0.022, 0.62), black, 0, 0.03, 0.48, Math.PI / 2); add(B(0.05, 0.05, 0.25), wood, 0, -0.03, 0.32); break;
      case 'rifle':
        add(B(0.05, 0.1, 0.36), wood, 0, -0.02, -0.2); add(B(0.06, 0.08, 0.3), wood, 0, 0.0, 0.12);
        add(C(0.016, 0.016, 0.7), black, 0, 0.04, 0.55, Math.PI / 2); add(C(0.03, 0.03, 0.22), black, 0, 0.11, 0.08, Math.PI / 2); break;
      case 'arco': {
        const bow = new THREE.Mesh(new THREE.TorusGeometry(0.45, 0.018, 4, 16, Math.PI * 0.9), wood);
        bow.rotation.set(0, Math.PI / 2, Math.PI / 2 + Math.PI * 0.05); bow.position.set(0, 0, 0.1); bow.castShadow = true; g.add(bow);
        add(B(0.005, 0.86, 0.005), wm('str', 0xdddddd), 0, 0, -0.05); break;
      }
      case 'faca': add(B(0.03, 0.04, 0.1), grip, 0, 0, 0.02); add(B(0.012, 0.035, 0.18), steel, 0, 0, 0.16); break;
      case 'taco': case 'taco_pregos':
        add(C(0.045, 0.022, 0.82), lightWood, 0, 0, 0.36, Math.PI / 2);
        if (id === 'taco_pregos') for (let k = 0; k < 8; k++) { const a = k * 0.8; add(C(0.004, 0.004, 0.12, 4), steel, Math.cos(a) * 0.04, Math.sin(a) * 0.04, 0.55 + (k % 4) * 0.05, 0, 0, a + Math.PI / 2); }
        break;
      case 'machado': add(C(0.02, 0.022, 0.75), wood, 0, 0, 0.3, Math.PI / 2); add(B(0.02, 0.16, 0.1), steel, 0, 0.07, 0.62); break;
      case 'picareta': add(C(0.02, 0.022, 0.8), wood, 0, 0, 0.32, Math.PI / 2); add(B(0.03, 0.42, 0.05), steel, 0, 0, 0.68); break;
      case 'lanca': add(C(0.02, 0.022, 1.7), wood, 0, 0, 0.5, Math.PI / 2); add(new THREE.ConeGeometry(0.035, 0.18, 6), steel, 0, 0, 1.43, Math.PI / 2); break;
      // munição (usada só para ícones)
      case 'mun_9mm': case 'mun_308':
        for (let k = 0; k < 3; k++) {
          const L = id === 'mun_308' ? 0.32 : 0.16;
          add(C(0.035, 0.035, L, 10), wm('brass', 0xc8a050, { metalness: 0.8, roughness: 0.3 }), k * 0.09 - 0.09, 0, 0, Math.PI / 2);
          add(new THREE.SphereGeometry(0.034, 10, 6, 0, Math.PI * 2, 0, Math.PI / 2), wm('lead', 0x8a7a6a, { metalness: 0.6, roughness: 0.4 }), k * 0.09 - 0.09, 0, L / 2, Math.PI / 2);
        }
        break;
      case 'mun_12':
        for (let k = 0; k < 2; k++) {
          add(C(0.05, 0.05, 0.22, 12), wm('shell', 0xa8281e, { roughness: 0.5 }), k * 0.12 - 0.06, 0, 0, Math.PI / 2);
          add(C(0.052, 0.052, 0.06, 12), wm('brass', 0xc8a050, { metalness: 0.8, roughness: 0.3 }), k * 0.12 - 0.06, 0, -0.12, Math.PI / 2);
        }
        break;
      case 'flecha':
        add(C(0.008, 0.008, 0.75, 5), wood, 0, 0, 0, Math.PI / 2);
        add(new THREE.ConeGeometry(0.022, 0.07, 5), steel, 0, 0, 0.4, Math.PI / 2);
        add(B(0.002, 0.04, 0.1), wm('fletch', 0xd8d0c0), 0, 0.02, -0.32);
        break;
      default: return null;
    }
    return g;
  };

  // Ícones renderizados a partir dos próprios modelos 3D.
  M.makeIcons = function (ids) {
    const out = {};
    let r;
    try {
      r = new THREE.WebGLRenderer({ alpha: true, antialias: true, preserveDrawingBuffer: true });
      r.setSize(96, 96);
      r.outputEncoding = THREE.sRGBEncoding;
      r.setClearColor(0x000000, 0);
      const sc = new THREE.Scene();
      sc.add(new THREE.HemisphereLight(0xffffff, 0x404040, 1.3));
      const dl = new THREE.DirectionalLight(0xffffff, 1.4); dl.position.set(1, 2, 3); sc.add(dl);
      const cam = new THREE.OrthographicCamera(-1, 1, 1, -1, 0.1, 20);
      cam.position.set(0, 0, 5); cam.lookAt(0, 0, 0);
      for (const id of ids) {
        const w = M.weapon(id);
        if (!w) continue;
        const holder = new THREE.Group();
        w.rotation.y = Math.PI / 2;
        holder.add(w);
        holder.rotation.z = id === 'pistola' ? 0 : id.startsWith('mun_') ? 0.35 : 0.7;
        sc.add(holder);
        holder.updateMatrixWorld(true);
        const box = new THREE.Box3().setFromObject(holder);
        const c = box.getCenter(new V3()), size = box.getSize(new V3());
        holder.position.sub(c);
        const half = Math.max(size.x, size.y) / 2 * 1.12;
        cam.left = -half; cam.right = half; cam.top = half; cam.bottom = -half; cam.updateProjectionMatrix();
        r.render(sc, cam);
        out[id] = r.domElement.toDataURL('image/png');
        sc.remove(holder);
      }
    } catch (e) { /* sem WebGL extra: usa emoji */ }
    if (r) { r.dispose(); if (r.forceContextLoss) r.forceContextLoss(); }
    return out;
  };

  // ---------- carros ----------
  const carBodyMat = std(0xffffff, { vertexColors: true, roughness: 0.55, metalness: 0.35 });
  const carGlassMat = std(0x1d2a33, { roughness: 0.1, metalness: 0.6 });
  M.car = function (color, wrecked) {
    const g = new THREE.Group();
    const body = [], glass = [];
    const bx = (w, h, d, x, y, z, c, rx = 0, rz = 0) => body.push(M.colored(M.xf(new THREE.BoxGeometry(w, h, d), x, y, z, rx, 0, rz), c));
    bx(1.84, 0.62, 4.3, 0, 0.62, 0, color);
    bx(1.7, 0.08, 1.2, 0, 0.97, 1.35, color, -0.08);
    glass.push(M.xf(new THREE.BoxGeometry(1.66, 0.56, 2.1), 0, 1.2, -0.25));
    bx(1.7, 0.06, 1.9, 0, 1.5, -0.3, color);
    bx(1.86, 0.14, 0.12, 0, 0.42, 2.17, 0x888888);
    bx(1.86, 0.14, 0.12, 0, 0.42, -2.17, 0x888888);
    for (const s of [-1, 1]) { bx(0.32, 0.12, 0.04, s * 0.62, 0.68, 2.16, 0xe8e2c8); bx(0.3, 0.12, 0.04, s * 0.65, 0.68, -2.16, 0x7a1010); }
    if (wrecked) for (let k = 0; k < 4; k++) bx(U.rand(0.3, 0.7), U.rand(0.2, 0.4), 0.02, U.rand(-0.6, 0.6), U.rand(0.45, 0.8), 2.17 * (k % 2 ? 1 : -1), 0x5a3a22);
    for (const [x, z] of [[-0.86, 1.35], [0.86, 1.35], [-0.86, -1.35], [0.86, -1.35]]) {
      body.push(M.colored(M.xf(new THREE.CylinderGeometry(0.34, 0.34, 0.26, 12), x, 0.34, z, 0, 0, Math.PI / 2), 0x151515));
    }
    const mb = new THREE.Mesh(M.merge(body), carBodyMat), mg = new THREE.Mesh(M.merge(glass), carGlassMat);
    for (const m of [mb, mg]) { m.castShadow = true; m.receiveShadow = true; g.add(m); }
    return g;
  };

  // ---------- estruturas construídas ----------
  M.structure = function (type) {
    const g = new THREE.Group();
    const T = PZ.TEX;
    const wood = wm('swood', 0x9c7650, { map: T.wood }), dark = wm('sdark', 0x5a4028, { map: T.wood });
    const metal = wm('smetal', 0x8a8c8e, { map: T.metal, metalness: 0.5, roughness: 0.6 });
    const b = new M.Batch();
    switch (type) {
      case 'barricada':
        b.box(dark, 0.14, 1.9, 0.14, -0.9, 0.95, 0); b.box(dark, 0.14, 1.9, 0.14, 0.9, 0.95, 0);
        for (let k = 0; k < 5; k++) b.add(wood, M.xf(new THREE.BoxGeometry(2.1, 0.26, 0.06), 0, 0.3 + k * 0.34, 0.08, 0, 0, U.rand(-0.06, 0.06)), 1);
        b.add(wood, M.xf(new THREE.BoxGeometry(2.4, 0.2, 0.05), 0, 1.0, 0.13, 0, 0, 0.62), 1);
        break;
      case 'barricada_metal':
        b.box(dark, 0.14, 2.1, 0.14, -0.95, 1.05, 0); b.box(dark, 0.14, 2.1, 0.14, 0.95, 1.05, 0);
        for (let k = 0; k < 9; k++) b.box(metal, 0.22, 2.0, 0.05 + (k % 2) * 0.03, -0.88 + k * 0.22, 1.0, 0.06, 0, 1);
        break;
      case 'portao': {
        b.box(dark, 0.16, 2.1, 0.16, -1.0, 1.05, 0); b.box(dark, 0.16, 2.1, 0.16, 1.0, 1.05, 0);
        b.build(g);
        const door = new THREE.Group(); door.position.set(-0.92, 0, 0); g.add(door);
        const db = new M.Batch();
        for (let k = 0; k < 7; k++) db.box(wood, 0.24, 1.9, 0.06, 0.13 + k * 0.26, 0.98, 0.0, 0, 1);
        db.add(dark, M.xf(new THREE.BoxGeometry(1.85, 0.14, 0.05), 0.92, 0.5, 0.06), 1);
        db.add(dark, M.xf(new THREE.BoxGeometry(1.85, 0.14, 0.05), 0.92, 1.5, 0.06), 1);
        db.build(door);
        g.userData.door = door;
        return g;
      }
      case 'estacas':
        b.box(dark, 2.0, 0.14, 0.14, 0, 0.35, 0);
        for (let k = 0; k < 7; k++) {
          b.add(wood, M.xf(new THREE.CylinderGeometry(0.0, 0.07, 1.5, 6), -0.9 + k * 0.3, 0.7, 0.2, 0.55, 0, 0), 1);
          b.add(wood, M.xf(new THREE.CylinderGeometry(0.0, 0.07, 1.3, 6), -0.75 + k * 0.3, 0.6, -0.2, -0.5, 0, 0), 1);
        }
        break;
      case 'bancada':
        b.box(wood, 1.8, 0.1, 0.9, 0, 0.9, 0, 0, 1);
        for (const [x, z] of [[-0.8, -0.35], [0.8, -0.35], [-0.8, 0.35], [0.8, 0.35]]) b.box(dark, 0.1, 0.88, 0.1, x, 0.44, z, 0, 1);
        b.box(dark, 1.7, 0.06, 0.8, 0, 0.3, 0, 0, 1);
        b.box(metal, 0.3, 0.2, 0.2, -0.5, 1.05, 0.1, 0, 1);
        b.box(wm('vise', 0x3a5a7a, { metalness: 0.4 }), 0.2, 0.15, 0.25, 0.6, 1.02, -0.2, 0, 1);
        break;
      case 'saco_dormir':
        b.box(wm('bag', 0x3e5a3a), 0.85, 0.12, 2.0, 0, 0.06, 0, 0, 1);
        b.box(wm('pillow', 0x9a9a8a), 0.6, 0.12, 0.35, 0, 0.13, -0.75, 0, 1);
        break;
      case 'fogueira': {
        const stone = wm('fstone', 0x77746e, { roughness: 1 });
        for (let k = 0; k < 9; k++) { const a = k / 9 * Math.PI * 2; b.add(stone, M.xf(new THREE.DodecahedronGeometry(0.13, 0), Math.cos(a) * 0.45, 0.08, Math.sin(a) * 0.45, a, a, 0, 1, 0.8, 1)); }
        for (let k = 0; k < 4; k++) b.add(dark, M.xf(new THREE.CylinderGeometry(0.06, 0.07, 0.8, 6), 0, 0.15, 0, Math.PI / 2 - 0.35, k * Math.PI / 4, 0), 1);
        b.build(g);
        const flames = [];
        for (let k = 0; k < 3; k++) {
          const s = new THREE.Sprite(new THREE.SpriteMaterial({ map: T.flash, color: k === 0 ? 0xffaa44 : 0xff7722, blending: THREE.AdditiveBlending, depthWrite: false, transparent: true }));
          s.position.set(U.rand(-0.1, 0.1), 0.45 + k * 0.15, U.rand(-0.1, 0.1)); s.scale.set(0.8, 1.1, 1);
          g.add(s); flames.push(s);
        }
        g.userData.flames = flames;
        return g;
      }
    }
    b.build(g);
    return g;
  };

  // ---------- natureza (geometrias para instâncias) ----------
  M.natureGeos = function () {
    const G = {};
    G.pineTrunk = M.xf(new THREE.CylinderGeometry(0.11, 0.2, 2.4, 7), 0, 1.2, 0);
    G.pineLeaves = M.merge([
      M.xf(new THREE.ConeGeometry(1.45, 2.3, 8), 0, 2.4, 0),
      M.xf(new THREE.ConeGeometry(1.1, 2.0, 8), 0, 3.5, 0, 0, 0.4),
      M.xf(new THREE.ConeGeometry(0.72, 1.6, 8), 0, 4.5, 0, 0, 0.8),
    ]);
    G.oakTrunk = M.merge([
      M.xf(new THREE.CylinderGeometry(0.14, 0.24, 2.8, 7), 0, 1.4, 0),
      M.xf(new THREE.CylinderGeometry(0.05, 0.09, 1.3, 5), 0.35, 2.6, 0, 0, 0, -0.7),
    ]);
    // copa: blocos de baixo polígono com normais esféricas (sombreamento suave)
    const blobs = [];
    for (const [x, y, z, r] of [[0, 3.5, 0, 1.5], [0.95, 3.0, 0.35, 1.1], [-0.85, 3.1, -0.3, 1.15], [0.2, 4.2, -0.4, 1.0], [-0.3, 3.0, 0.95, 1.0], [0.5, 3.6, -0.9, 0.95], [-0.6, 4.0, 0.4, 0.9]]) {
      const ico = new THREE.IcosahedronGeometry(r, 0);
      const g = ico.index ? ico.toNonIndexed() : ico;
      const p = g.attributes.position, n = g.attributes.normal;
      for (let i = 0; i < p.count; i++) {
        const px = p.getX(i), py = p.getY(i), pz = p.getZ(i);
        const k = 1 + (U.hash2(Math.round(px * 40), Math.round(py * 40) * 7 + Math.round(pz * 40), 3) - 0.5) * 0.3;
        p.setXYZ(i, px * k, py * k * 0.85, pz * k);
        const l = Math.hypot(px, py, pz) || 1;
        n.setXYZ(i, px / l, py / l, pz / l);
      }
      blobs.push(M.xf(g, x, y, z));
    }
    G.oakLeaves = M.merge(blobs);
    G.rocks = [0, 1, 2].map(seed => {
      const ico = new THREE.IcosahedronGeometry(1, 1);
      const p = ico.attributes.position;
      const g = ico.index ? ico.toNonIndexed() : ico;
      const q = g.attributes.position;
      for (let i = 0; i < q.count; i++) {
        const x = q.getX(i), y = q.getY(i), z = q.getZ(i);
        const k = 0.75 + U.hash2(Math.round(x * 50), Math.round(y * 50) + Math.round(z * 50) * 7, seed) * 0.45;
        q.setXYZ(i, x * k, Math.max(-0.2, y * k * 0.7), z * k);
      }
      g.computeVertexNormals();
      return g;
    });
    G.bush = (() => {
      const parts = [];
      for (const [x, y, z, r] of [[0, 0.45, 0, 0.6], [0.45, 0.35, 0.1, 0.42], [-0.4, 0.35, -0.1, 0.45], [0.1, 0.35, 0.45, 0.4]]) parts.push(M.xf(new THREE.IcosahedronGeometry(r, 1), x, y, z));
      return M.merge(parts);
    })();
    G.berries = (() => {
      const parts = [];
      for (let k = 0; k < 14; k++) {
        const a = U.hash2(k, 1, 9) * Math.PI * 2, h = 0.2 + U.hash2(k, 2, 9) * 0.6;
        parts.push(M.xf(new THREE.SphereGeometry(0.045, 5, 4), Math.cos(a) * 0.58, h, Math.sin(a) * 0.58));
      }
      return M.merge(parts);
    })();
    G.grass = (() => {
      const parts = [];
      for (let k = 0; k < 7; k++) {
        const a = k / 7 * Math.PI * 2, d = 0.08 + U.hash2(k, 3, 4) * 0.12;
        parts.push(M.xf(new THREE.ConeGeometry(0.03, 0.45 + U.hash2(k, 5, 4) * 0.3, 3), Math.cos(a) * d, 0.25, Math.sin(a) * d, Math.cos(a) * 0.3, 0, Math.sin(a) * 0.3));
      }
      return M.merge(parts);
    })();
    return G;
  };
})(window.PZ);
