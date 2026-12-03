'use strict';
/* Planora Survival — jogo principal em primeira pessoa: render, céu, ciclo do dia, entrada,
   inventário, combate, construção, população de zumbis e salvamento. */
(function (PZ) {
  const U = PZ.U, UI = PZ.UI, E = PZ.E, A = PZ.Audio, Mo = PZ.Models;
  const ITEMS = PZ.ITEMS, STRUCTS = PZ.STRUCTS;
  const DAY = 600;
  const SAVE_KEY = 'planora_z_save_v1';
  const FISTS = { id: null, n: 'Punhos', cat: 'melee', dmg: 9, rate: 0.5, range: 1.3, stam: 6, knock: 0.8 };
  const EYE = 1.65, FOV = 75;
  const V3 = THREE.Vector3;

  PZ.TEX = PZ.makeTextures();
  PZ.ICONS = Mo.makeIcons(['pistola', 'espingarda', 'rifle', 'arco', 'faca', 'taco', 'taco_pregos', 'machado', 'picareta', 'lanca', 'mun_9mm', 'mun_12', 'mun_308', 'flecha']);

  // ================================================================
  // Renderizador, cena, luzes
  // ================================================================
  const canvas = UI.$('game');
  const renderer = new THREE.WebGLRenderer({ canvas, antialias: true, powerPreference: 'high-performance' });
  renderer.shadowMap.enabled = true;
  renderer.shadowMap.type = THREE.PCFSoftShadowMap;
  renderer.outputEncoding = THREE.sRGBEncoding;
  renderer.toneMapping = THREE.ACESFilmicToneMapping;
  renderer.autoClear = false;
  const scene = new THREE.Scene();
  scene.fog = new THREE.Fog(0x9eb4c4, 60, 170);
  scene.background = new THREE.Color(0x9eb4c4);
  const camera = new THREE.PerspectiveCamera(FOV, 1, 0.05, 230);
  camera.rotation.order = 'YXZ';
  scene.add(camera);
  let quality = 'alto';
  try { quality = localStorage.getItem('planora_quality') || 'alto'; } catch (e) { /* ignore */ }

  const hemi = new THREE.HemisphereLight(0xbcd0e0, 0x4a4030, 0.55);
  scene.add(hemi);
  const sun = new THREE.DirectionalLight(0xfff0d8, 2.4);
  sun.castShadow = true;
  sun.shadow.camera.left = -36; sun.shadow.camera.right = 36; sun.shadow.camera.top = 36; sun.shadow.camera.bottom = -36;
  sun.shadow.camera.near = 1; sun.shadow.camera.far = 180;
  sun.shadow.bias = -0.0004; sun.shadow.normalBias = 0.03;
  scene.add(sun); scene.add(sun.target);
  const flash = new THREE.SpotLight(0xfff1d6, 0, 34, 0.42, 0.5, 1.3);
  flash.castShadow = false; flash.shadow.mapSize.set(512, 512); flash.shadow.camera.near = 0.3; flash.shadow.bias = -0.002;
  scene.add(flash); scene.add(flash.target);
  const fireLights = [0, 1, 2, 3].map(() => { const l = new THREE.PointLight(0xff8a3a, 0, 16, 2); scene.add(l); return l; });
  const muzzleLight = new THREE.PointLight(0xffc070, 0, 12, 2);
  scene.add(muzzleLight);

  // ---------- céu: cúpula com gradiente, sol, lua e estrelas ----------
  const skyGeo = new THREE.SphereGeometry(200, 32, 16);
  skyGeo.setAttribute('color', new THREE.BufferAttribute(new Float32Array(skyGeo.attributes.position.count * 3), 3));
  const sky = new THREE.Mesh(skyGeo, new THREE.MeshBasicMaterial({ vertexColors: true, side: THREE.BackSide, fog: false, depthWrite: false }));
  sky.renderOrder = -10; sky.frustumCulled = false;
  scene.add(sky);
  const starGeo = new THREE.BufferGeometry();
  {
    const n = 700, p = new Float32Array(n * 3);
    for (let i = 0; i < n; i++) {
      const a = Math.random() * Math.PI * 2, y = Math.random() * 0.95 + 0.05, r = Math.sqrt(1 - y * y);
      p[i * 3] = Math.cos(a) * r * 190; p[i * 3 + 1] = y * 190; p[i * 3 + 2] = Math.sin(a) * r * 190;
    }
    starGeo.setAttribute('position', new THREE.BufferAttribute(p, 3));
  }
  const stars = new THREE.Points(starGeo, new THREE.PointsMaterial({ color: 0xdfe6ff, size: 1.6, sizeAttenuation: false, transparent: true, opacity: 0, fog: false, depthWrite: false }));
  stars.renderOrder = -9; stars.frustumCulled = false; scene.add(stars);
  const disc = (color, s) => { const sp = new THREE.Sprite(new THREE.SpriteMaterial({ map: PZ.TEX.soft, color, fog: false, depthWrite: false, transparent: true, blending: THREE.AdditiveBlending })); sp.scale.set(s, s, 1); sp.renderOrder = -8; scene.add(sp); return sp; };
  const sunDisc = disc(0xfff0c0, 34), moonDisc = disc(0xc8d4ff, 12);
  function paintSky(horizon, zenith, ground) {
    const p = skyGeo.attributes.position, c = skyGeo.attributes.color, tmp = new THREE.Color();
    for (let i = 0; i < p.count; i++) {
      const y = p.getY(i) / 200;
      if (y >= 0) tmp.copy(horizon).lerp(zenith, Math.pow(y, 0.55));
      else tmp.copy(horizon).lerp(ground, Math.min(1, -y * 4));
      c.setXYZ(i, tmp.r, tmp.g, tmp.b);
    }
    c.needsUpdate = true;
  }

  // ---------- visão em primeira pessoa (braços e arma numa cena própria) ----------
  const vmScene = new THREE.Scene();
  const vmCam = new THREE.PerspectiveCamera(58, 1, 0.01, 10);
  const vmHemi = new THREE.HemisphereLight(0xffffff, 0x404040, 0.7); vmScene.add(vmHemi);
  const vmSun = new THREE.DirectionalLight(0xffffff, 1.0); vmSun.position.set(0.6, 1, 0.8); vmScene.add(vmSun);
  const vmFlashL = new THREE.PointLight(0xffc070, 0, 3, 2); vmFlashL.position.set(0.1, -0.05, -0.9); vmScene.add(vmFlashL);
  const VM = { root: new THREE.Group(), id: undefined, kind: 'fists', kick: 0, swayX: 0, swayY: 0, flashT: 0 };
  vmScene.add(VM.root);
  const vmSkin = Mo.std(0xc89f7a), vmSleeve = Mo.std(0x4a5236, { roughness: 1 });
  function vmArm(parent, hx, hy, hz, ex, ey, ez) {
    const hand = new THREE.Mesh(new THREE.BoxGeometry(0.07, 0.065, 0.1), vmSkin);
    hand.position.set(hx, hy, hz); parent.add(hand);
    const L = Math.hypot(hx - ex, hy - ey, hz - ez);
    const arm = new THREE.Mesh(new THREE.BoxGeometry(0.085, 0.085, L), vmSleeve);
    arm.position.set((hx + ex) / 2, (hy + ey) / 2, (hz + ez) / 2);
    arm.lookAt(new V3(hx, hy, hz));
    parent.add(arm);
    return hand;
  }
  const ADS_Y = { pistola: -0.083, espingarda: -0.083, rifle: -0.112, arco: -0.02 };
  function buildVM(id) {
    while (VM.root.children.length) VM.root.remove(VM.root.children[0]);
    VM.id = id;
    const def = id ? ITEMS[id] : null;
    VM.kind = !def ? 'fists' : id === 'arco' ? 'bow' : def.cat === 'gun' ? 'gun' : 'melee';
    const g = new THREE.Group(); VM.root.add(g); VM.holder = g;
    VM.flash = null;
    if (VM.kind === 'gun') {
      const w = Mo.weapon(id); w.rotation.y = Math.PI; g.add(w);
      vmArm(g, 0.0, -0.07, 0.03, 0.1, -0.3, 0.42);
      const long = id !== 'pistola';
      if (long) vmArm(g, 0.0, -0.035, -0.34, -0.22, -0.3, 0.05);
      else vmArm(g, -0.035, -0.08, 0.02, -0.2, -0.32, 0.38);
      VM.base = long ? new V3(0.17, -0.19, -0.42) : new V3(0.17, -0.17, -0.5);
      VM.adsPos = new V3(0, ADS_Y[id], long ? -0.3 : -0.46);
      const fl = new THREE.Sprite(new THREE.SpriteMaterial({ map: PZ.TEX.flash, blending: THREE.AdditiveBlending, depthWrite: false, transparent: true }));
      fl.position.set(0, 0.03, long ? -0.95 : -0.22); fl.scale.set(0.3, 0.3, 1); fl.visible = false; g.add(fl);
      VM.flash = fl;
    } else if (VM.kind === 'bow') {
      const w = Mo.weapon(id); w.rotation.y = Math.PI; g.add(w);
      vmArm(g, 0.0, -0.02, 0.08, -0.15, -0.3, 0.45);
      vmArm(g, 0.06, -0.03, 0.35, 0.25, -0.25, 0.5);
      VM.base = new V3(0.05, -0.12, -0.55);
      VM.adsPos = new V3(0.02, -0.04, -0.5);
    } else if (VM.kind === 'melee') {
      const w = Mo.weapon(id); w.rotation.set(-1.25, 0, -0.35); g.add(w);
      vmArm(g, 0, 0, 0, 0.12, -0.25, 0.4);
      VM.base = new V3(0.3, -0.32, -0.42);
      VM.adsPos = VM.base;
    } else {
      VM.hands = [vmArm(g, 0.2, -0.22, -0.38, 0.32, -0.45, 0.05), vmArm(g, -0.2, -0.22, -0.38, -0.32, -0.45, 0.05)];
      VM.base = new V3(0, 0, 0);
      VM.adsPos = VM.base;
    }
    g.traverse(o => { if (o.material && o.material.fog !== undefined) o.material.fog = false; });
  }

  function applyQuality() {
    const pr = Math.min(window.devicePixelRatio || 1, quality === 'alto' ? 1.5 : 0.85);
    renderer.setPixelRatio(pr);
    const ms = quality === 'alto' ? 2048 : 1024;
    if (sun.shadow.mapSize.x !== ms) { sun.shadow.mapSize.set(ms, ms); if (sun.shadow.map) { sun.shadow.map.dispose(); sun.shadow.map = null; } }
    UI.$('btn-quality').textContent = `Gráficos: ${quality}`;
  }
  function resize() {
    renderer.setSize(window.innerWidth, window.innerHeight, false);
    camera.aspect = vmCam.aspect = window.innerWidth / window.innerHeight;
    camera.updateProjectionMatrix(); vmCam.updateProjectionMatrix();
  }
  applyQuality(); resize();
  window.addEventListener('resize', resize);

  // ================================================================
  // Estado
  // ================================================================
  const G = PZ.G = {
    scene, W: null, P: null, zombies: [], animals: [], structs: [], bags: [],
    inv: [], hot: [null, null, null, null, null], sel: -1, gear: { mochila: null, colete: null },
    time: 0, stats: { kills: 0, looted: 0 }, hordeDone: {}, flashlight: false,
    mode: 'menu', paused: false, reloadT: 0, atkCd: 0, lootCont: null, build: null, act: null,
    hotDirty: true, muzzleLight, indoors: null, shake: 0, seed: 0, yaw: 0, pitch: 0, ads: false, adsK: 0, locked: false,
  };
  G.hour = () => (8 + G.time * 24 / DAY) % 24;
  G.day = () => Math.floor((G.time * 24 / DAY + 8) / 24) + 1;
  G.isNight = () => { const h = G.hour(); return h >= 20 || h < 5.5; };
  G.isHordeNight = () => G.day() % 3 === 0;
  G.hordeIncoming = () => { const h = G.hour(); return (G.isHordeNight() && h >= 18) || (G.day() % 3 === 1 && G.day() > 1 && h < 5.5); };

  // ================================================================
  // Inventário
  // ================================================================
  function makeEntry(id, n = 1, looted) {
    const def = ITEMS[id], e = { id, n };
    if (def.cat === 'gun') e.ammo = looted ? U.randi(0, def.mag) : 0;
    if (def.dur) e.dur = looted ? Math.round(def.dur * U.rand(0.45, 1)) : def.dur;
    return e;
  }
  G.count = id => { let c = 0; for (const e of G.inv) if (e.id === id) c += e.n; return c; };
  G.weight = () => { let w = 0; for (const e of G.inv) w += ITEMS[e.id].w * e.n; return Math.round(w * 10) / 10; };
  G.capacity = () => 25 + (G.gear.mochila ? ITEMS.mochila.cap : 0);
  function addEntry(e) {
    const def = ITEMS[e.id];
    if (def.stack > 1) {
      for (const s of G.inv) {
        if (e.n <= 0) break;
        if (s.id === e.id && s.n < def.stack) { const a = Math.min(def.stack - s.n, e.n); s.n += a; e.n -= a; }
      }
      while (e.n > 0) { const a = Math.min(def.stack, e.n); G.inv.push({ id: e.id, n: a }); e.n -= a; }
    } else {
      G.inv.push(e);
      if ((def.cat === 'melee' || def.cat === 'gun') && !G.hot.includes(e)) {
        const k = G.hot.indexOf(null);
        if (k >= 0) { G.hot[k] = e; if (G.sel < 0) G.sel = k; }
      }
    }
    G.hotDirty = true;
  }
  G.add = (id, n = 1) => { addEntry(makeEntry(id, n)); };
  G.removeEntry = (e, n = 1) => {
    e.n -= n;
    if (e.n <= 0) {
      G.inv.splice(G.inv.indexOf(e), 1);
      const k = G.hot.indexOf(e); if (k >= 0) G.hot[k] = null;
      if (G.gear.mochila === e) G.gear.mochila = null;
      if (G.gear.colete === e) G.gear.colete = null;
    }
    G.hotDirty = true;
  };
  G.remove = (id, n) => {
    const list = G.inv.filter(e => e.id === id).sort((a, b) => (a.dur || 0) - (b.dur || 0) || a.n - b.n);
    for (const e of list) { if (n <= 0) break; const a = Math.min(e.n, n); G.removeEntry(e, a); n -= a; }
  };
  G.equipped = () => (G.sel >= 0 && G.hot[G.sel] && G.inv.includes(G.hot[G.sel])) ? G.hot[G.sel] : null;
  G.selectSlot = i => {
    G.sel = i;
    G.reloadT = 0; G.hotDirty = true;
  };
  function cycleWeapon(dir) {
    for (let k = 1; k <= 6; k++) {
      const i = ((G.sel < 0 ? (dir > 0 ? -1 : 5) : G.sel) + dir * k + 12) % 6;
      if (i === 5) { G.sel = -1; G.reloadT = 0; G.hotDirty = true; return; }
      if (G.hot[i]) { G.sel = i; G.reloadT = 0; G.hotDirty = true; return; }
    }
  }
  G.assignHot = e => {
    let k = G.hot.indexOf(null);
    if (k < 0) k = Math.max(0, G.sel);
    G.hot[k] = e; G.hotDirty = true;
  };
  G.isEquippedGear = e => G.gear.mochila === e || G.gear.colete === e;
  G.toggleGear = e => {
    const slot = e.id;
    G.gear[slot] = G.gear[slot] === e ? null : e;
    UI.toast(G.gear[slot] ? `${ITEMS[e.id].n} equipado.` : `${ITEMS[e.id].n} guardado.`);
  };
  G.unload = e => {
    const def = ITEMS[e.id];
    if (e.ammo > 0) { G.add(def.ammo, e.ammo); e.ammo = 0; G.hotDirty = true; }
  };
  G.drop = (e, n) => {
    const def = ITEMS[e.id];
    const out = { id: e.id, n };
    if (e.ammo != null) out.ammo = e.ammo;
    if (e.dur != null) out.dur = e.dur;
    G.removeEntry(e, n);
    G.dropItems(G.P.x + Math.sin(G.P.rot) * 0.9, G.P.z + Math.cos(G.P.rot) * 0.9, [out]);
    UI.toast(`Largou ${n > 1 ? n + ' × ' : ''}${def.n}.`);
  };
  G.rollLoot = kind => {
    const L = PZ.LOOT[kind];
    if (!L || Math.random() < L.empty) return [];
    const out = [];
    const n = U.randi(L.rolls[0], L.rolls[1]);
    for (let i = 0; i < n; i++) {
      const [id, , mn = 1, mx = 1] = U.weighted(Math.random, L.items);
      const qty = U.randi(mn, mx);
      const ex = out.find(o => o.id === id && ITEMS[id].stack > 1);
      if (ex) ex.n += qty; else out.push(makeEntry(id, qty, true));
    }
    return out;
  };

  // bolsas no chão
  const bagGeo = new THREE.DodecahedronGeometry(0.28, 0);
  const bagMat = Mo.std(0x4a3a26, { roughness: 1 });
  G.dropItems = (x, z, items) => {
    if (!items.length) return;
    let b = G.bags.find(b => U.dist(b.x, b.z, x, z) < 1.2);
    if (!b) {
      const m = new THREE.Mesh(bagGeo, bagMat);
      m.position.set(x, 0.18, z); m.scale.set(1, 0.65, 1.2); m.rotation.y = Math.random() * 6; m.castShadow = true;
      scene.add(m);
      b = { x, z, items: [], name: 'Bolsa', bag: true, m };
      G.bags.push(b);
    }
    for (const it of items) {
      const def = ITEMS[it.id];
      const ex = def.stack > 1 && b.items.find(o => o.id === it.id);
      if (ex) ex.n += it.n; else b.items.push(Object.assign({}, it));
    }
  };
  function cleanBag(b) {
    if (b.items.length) return;
    scene.remove(b.m);
    G.bags = G.bags.filter(o => o !== b);
    if (G.lootCont === b) { G.lootCont = null; UI.hide('loot'); }
  }
  G.takeFrom = (c, e) => {
    c.items.splice(c.items.indexOf(e), 1);
    addEntry(e);
    A.pickup();
    afterLootChange(c);
  };
  G.storeIn = (c, e) => {
    const k = G.hot.indexOf(e); if (k >= 0) G.hot[k] = null;
    if (G.gear.mochila === e) G.gear.mochila = null;
    if (G.gear.colete === e) G.gear.colete = null;
    G.inv.splice(G.inv.indexOf(e), 1);
    const ex = ITEMS[e.id].stack > 1 && c.items.find(o => o.id === e.id);
    if (ex) ex.n += e.n; else c.items.push(e);
    G.hotDirty = true;
    A.pickup();
  };
  G.takeAll = () => {
    const c = G.lootCont; if (!c) return;
    for (const e of c.items.slice()) { c.items.splice(c.items.indexOf(e), 1); addEntry(e); }
    A.pickup();
    afterLootChange(c);
    UI.renderLoot(G);
  };
  function afterLootChange(c) {
    if (c.bag) cleanBag(c);
    if (c.bush && !c.items.length) { G.W.setBerries(c.bush, false); c.regrow = 360; }
  }

  // ================================================================
  // Uso de itens
  // ================================================================
  G.useItem = e => {
    const def = ITEMS[e.id], u = def.use, P = G.P;
    if (!u) return;
    if (def.cat === 'food' && P.fome >= 99) return UI.toast('Você está satisfeito.');
    if (def.cat === 'drink' && P.sede >= 99) return UI.toast('Você não está com sede.');
    if (def.cat === 'med' && !(u.bleed && P.bleed) && !(u.infec && P.infec > 0) && (!u.vida || P.vida >= 100) && !(u.energia && P.energia < 95)) return UI.toast('Você não precisa disso agora.');
    if (u.fome) P.fome = U.clamp(P.fome + u.fome, 0, 100);
    if (u.sede) P.sede = U.clamp(P.sede + u.sede, 0, 100);
    if (u.vida) P.vida = U.clamp(P.vida + u.vida, 0, 100);
    if (u.energia) P.energia = U.clamp(P.energia + u.energia, 0, 100);
    if (u.infec) { P.infec = Math.max(0, P.infec + u.infec); if (P.infec === 0) UI.toast('A infecção regrediu.', 'good'); }
    if (u.bleed && P.bleed) { P.bleed = false; UI.toast('Sangramento estancado.', 'good'); }
    if (def.sick && Math.random() < def.sick) { P.sick = 60; P.vida -= 6; UI.toast('Você se sente mal…', 'bad'); }
    G.removeEntry(e, 1);
    if (def.leaves) G.add(def.leaves, 1);
    if (def.cat === 'drink') A.drink(); else A.eat();
  };
  function quickUse(kind) {
    const P = G.P;
    let pickE = null;
    const has = id => G.inv.find(e => e.id === id);
    if (kind === 'heal') {
      const order = P.bleed ? ['bandagem', 'kit'] : P.vida < 50 ? ['kit', 'bandagem', 'analgesico'] : ['bandagem', 'analgesico', 'kit'];
      for (const id of order) if ((pickE = has(id))) break;
      if (!pickE && P.infec > 0) pickE = has('antibiotico');
      if (!pickE) return UI.toast('Você não tem itens médicos.');
    } else if (kind === 'eat') {
      for (const id of ['carne_assada', 'enlatado', 'barra', 'salgadinho', 'frutas', 'carne_crua']) if ((pickE = has(id))) break;
      if (!pickE) return UI.toast('Você não tem comida.');
    } else {
      for (const id of ['agua', 'refri', 'agua_suja']) if ((pickE = has(id))) break;
      if (!pickE) return UI.toast('Você não tem bebida.');
    }
    G.useItem(pickE);
  }

  // ================================================================
  // Criação
  // ================================================================
  const nearStruct = (type, r, onlyLit) => G.structs.find(s => s.type === type && !s.dead && U.dist(s.x, s.z, G.P.x, G.P.z) < r && (!onlyLit || s.fuel > 0));
  G.craftStatus = r => {
    const fire = !!nearStruct('fogueira', 3.2, true), bench = !!nearStruct('bancada', 3.2);
    let ok = Object.keys(r.req).every(k => G.count(k) >= r.req[k]);
    if (r.tool && !G.count(r.tool)) ok = false;
    if (r.fire && !fire) ok = false;
    if (r.bench && !bench) ok = false;
    return { ok, fire, bench, station: r.bench ? 'bancada' : r.fire ? 'fogueira' : '' };
  };
  G.craft = r => {
    if (!G.craftStatus(r).ok) return;
    for (const k in r.req) G.remove(k, r.req[k]);
    G.add(r.id, r.out || 1);
    A.build();
    UI.toast(`Criado: ${ITEMS[r.id].n}${r.out > 1 ? ' ×' + r.out : ''}`, 'good');
  };

  // ================================================================
  // Estruturas
  // ================================================================
  function structCollider(type, x, z, rot) {
    const d = STRUCTS[type];
    if (d.solid === 'wall') return rot % 2 === 0 ? { kind: 'box', x0: x - 1, x1: x + 1, z0: z - 0.16, z1: z + 0.16, h: 2 } : { kind: 'box', x0: x - 0.16, x1: x + 0.16, z0: z - 1, z1: z + 1, h: 2 };
    if (d.solid === 'box') { const hw = (rot % 2 ? d.d : d.w) / 2, hd = (rot % 2 ? d.w : d.d) / 2; return { kind: 'box', x0: x - hw, x1: x + hw, z0: z - hd, z1: z + hd, h: 1 }; }
    if (d.solid === 'circle') return { kind: 'circle', x, z, r: d.r, h: 0.5 };
    return null;
  }
  G.placeStruct = (type, x, z, rot, extra = {}) => {
    const d = STRUCTS[type];
    const mesh = Mo.structure(type);
    mesh.position.set(x, 0, z); mesh.rotation.y = -rot * Math.PI / 2;
    mesh.traverse(c => { if (c.isMesh) { c.castShadow = true; c.receiveShadow = true; } });
    scene.add(mesh);
    const s = { type, x, z, rot, hp: extra.hp != null ? extra.hp : d.hp, max: d.hp, mesh, open: false, shake: 0 };
    if (type === 'fogueira') s.fuel = extra.fuel != null ? extra.fuel : 300;
    const c = structCollider(type, x, z, rot);
    if (c) { c.struct = true; c.ref = s; s.col = G.W.addCollider(c); }
    G.structs.push(s);
    if (extra.open) toggleDoor(s, true);
    return s;
  };
  G.damageStruct = (s, dmg) => {
    s.hp -= dmg; s.shake = 0.18;
    E.particles(s.x, 1, s.z, 6, s.type === 'barricada_metal' ? 0x8a8c8e : 0x8a6a48, 2, 2);
    if (s.hp <= 0) {
      s.dead = true;
      if (s.col) G.W.removeCollider(s.col);
      scene.remove(s.mesh);
      G.structs = G.structs.filter(o => o !== s);
      A.breakS();
      if (U.dist(s.x, s.z, G.P.x, G.P.z) < 40) UI.toast(`${STRUCTS[s.type].n} foi destruída!`, 'bad');
    }
  };
  function toggleDoor(s, quiet) {
    if (s.open) {
      const c = s.col;
      const blocked = [G.P, ...G.zombies.filter(z => !z.dead)].some(e => {
        const cx = U.clamp(e.x, c.x0, c.x1), cz = U.clamp(e.z, c.z0, c.z1);
        return (e.x - cx) ** 2 + (e.z - cz) ** 2 < e.r * e.r;
      });
      if (blocked) return UI.toast('Algo está bloqueando o portão.');
    }
    s.open = !s.open;
    G.W.setOff(s.col, s.open);
    s.mesh.userData.door.rotation.y = s.open ? -Math.PI / 2 : 0;
    if (!quiet) A.open();
  }
  function updateStructs(dt) {
    const fires = G.structs.filter(s => s.type === 'fogueira' && s.fuel > 0)
      .sort((a, b) => U.dist(a.x, a.z, G.P.x, G.P.z) - U.dist(b.x, b.z, G.P.x, G.P.z));
    for (const s of G.structs) {
      if (s.shake > 0) { s.shake -= dt; s.mesh.position.x = s.x + (Math.random() - 0.5) * 0.08; } else s.mesh.position.x = s.x;
      if (s.type === 'fogueira') {
        const on = s.fuel > 0;
        if (on) s.fuel -= dt;
        for (const f of s.mesh.userData.flames) {
          f.visible = on;
          if (on) { const k = 0.8 + Math.random() * 0.4; f.scale.set(0.7 * k, 1.0 * k + Math.sin(G.time * 10) * 0.1, 1); }
        }
        if (on && Math.random() < dt * 6) E.particles(s.x, 0.8, s.z, 1, 0xffb040, 0.3, 2.5);
      }
    }
    const dayF = G.dayF || 0;
    fireLights.forEach((l, i) => {
      const f = fires[i];
      if (f) { l.position.set(f.x, 1.2, f.z); l.intensity = (2.6 + Math.sin(G.time * 13 + i) * 0.3 + Math.random() * 0.3) * (1 - dayF * 0.7); }
      else l.intensity = 0;
    });
  }

  // ---------- modo construção ----------
  const ghostOk = new THREE.MeshBasicMaterial({ color: 0x7fd07f, transparent: true, opacity: 0.45, depthWrite: false });
  const ghostBad = new THREE.MeshBasicMaterial({ color: 0xe05a4a, transparent: true, opacity: 0.45, depthWrite: false });
  G.startBuild = e => {
    G.cancelBuild();
    const type = ITEMS[e.id].build;
    const g = Mo.structure(type);
    g.traverse(c => { if (c.isSprite) c.visible = false; else if (c.isMesh) { c.material = ghostOk; c.castShadow = false; } });
    scene.add(g);
    G.build = { entry: e, id: e.id, type, rot: 0, ghost: g, ok: false, x: 0, z: 0 };
    UI.show('buildhint');
  };
  G.cancelBuild = () => {
    if (!G.build) return;
    scene.remove(G.build.ghost);
    G.build = null;
    UI.hide('buildhint');
  };
  function updateBuild() {
    const b = G.build, P = G.P;
    if (!G.inv.includes(b.entry)) { const e = G.inv.find(x => x.id === b.id); if (!e) return G.cancelBuild(); b.entry = e; }
    // ponto do chão para onde a câmera olha (limitado a 4 m)
    const dir = camera.getWorldDirection(new V3());
    let px, pz;
    if (dir.y < -0.05) { const t = camera.position.y / -dir.y; px = camera.position.x + dir.x * t; pz = camera.position.z + dir.z * t; }
    else { px = P.x + Math.sin(P.rot) * 4; pz = P.z + Math.cos(P.rot) * 4; }
    const dd = U.dist(px, pz, P.x, P.z);
    if (dd > 4) { px = P.x + (px - P.x) / dd * 4; pz = P.z + (pz - P.z) / dd * 4; }
    if (dd < 1.4) { px = P.x + Math.sin(P.rot) * 1.4; pz = P.z + Math.cos(P.rot) * 1.4; }
    const d = STRUCTS[b.type];
    let x, z;
    if (d.solid === 'wall') {
      if (b.rot % 2 === 0) { x = Math.round(px); z = Math.floor(pz) + 0.5; }
      else { x = Math.floor(px) + 0.5; z = Math.round(pz); }
    } else { x = Math.round(px * 2) / 2; z = Math.round(pz * 2) / 2; }
    b.x = x; b.z = z;
    b.ghost.position.set(x, 0, z); b.ghost.rotation.y = -b.rot * Math.PI / 2;
    let ok = G.W.inMap(x, z) && !G.W.waterAt(x, z);
    const c = structCollider(b.type, x, z, b.rot) || { kind: 'circle', x, z, r: 0.5 };
    const [x0, z0, x1, z1] = c.kind === 'box' ? [c.x0, c.z0, c.x1, c.z1] : [x - c.r, z - c.r, x + c.r, z + c.r];
    if (ok) for (const o of G.W.query(x0 - 0.1, z0 - 0.1, x1 + 0.1, z1 + 0.1)) {
      const [a0, b0, a1, b1] = o.kind === 'box' ? [o.x0, o.z0, o.x1, o.z1] : [o.x - o.r, o.z - o.r, o.x + o.r, o.z + o.r];
      if (a0 < x1 - 0.02 && a1 > x0 + 0.02 && b0 < z1 - 0.02 && b1 > z0 + 0.02) { ok = false; break; }
    }
    if (ok) for (const e of [P, ...G.zombies, ...G.animals]) {
      if (e.dead) continue;
      const cx = U.clamp(e.x, x0, x1), cz = U.clamp(e.z, z0, z1);
      if ((e.x - cx) ** 2 + (e.z - cz) ** 2 < e.r * e.r) { ok = false; break; }
    }
    b.ok = ok;
    const mat = ok ? ghostOk : ghostBad;
    b.ghost.traverse(o => { if (o.isMesh) o.material = mat; });
  }
  function placeBuild() {
    const b = G.build;
    if (!b || !b.ok) { UI.toast('Não dá para construir aqui.'); return; }
    G.placeStruct(b.type, b.x, b.z, b.rot);
    G.removeEntry(b.entry, 1);
    A.build();
    E.noise(b.x, b.z, 10);
    if (!G.inv.find(x => x.id === b.id)) G.cancelBuild();
  }

  // ================================================================
  // Jogador
  // ================================================================
  function makePlayer(x, z) {
    return { x, z, r: 0.32, rot: Math.PI, vida: 100, fome: 85, sede: 80, energia: 90, estamina: 100, infec: 0, bleed: false, sick: 0, alive: true, phase: 0, swingT: 0, stamCd: 0, stepD: 0, noiseT: 0, hurtT: 0, cause: '', moving: false };
  }
  G.hurtPlayer = (dmg, src, infectChance) => {
    const P = G.P;
    if (!P.alive) return;
    if (G.gear.colete) dmg *= 1 - ITEMS.colete.armor;
    P.vida -= dmg; P.hurtT = 0.35; G.shake = 0.5;
    P.cause = src && src.type === 'brute' ? 'Esmagado por um zumbi brutamontes.' : 'Devorado pelos mortos.';
    A.hurt();
    E.blood(P.x, P.z, 0.8);
    if (src) {
      const dx = P.x - src.x, dz = P.z - src.z, d = Math.hypot(dx, dz) || 1;
      E.move(P, dx / d * 0.35, dz / d * 0.35);
      // vira um pouco a cabeça na direção do golpe
      G.yaw += U.clamp(U.angDiff(Math.atan2(-dx, -dz) + Math.PI, P.rot), -0.3, 0.3) * 0.25;
    }
    if (!P.bleed && Math.random() < 0.25) { P.bleed = true; UI.toast('Você está sangrando! Use uma bandagem (Q).', 'bad'); }
    if (infectChance && Math.random() < infectChance * (G.gear.colete ? 0.6 : 1)) {
      if (P.infec <= 0) UI.toast('Você foi mordido. A infecção começou.', 'bad');
      P.infec = Math.max(P.infec, 10) + 8;
    }
    UI.$('vignette').classList.add('hurt');
    setTimeout(() => UI.$('vignette').classList.remove('hurt'), 280);
    if (P.vida <= 0) die();
  };
  let hitTimer = 0;
  G.onHit = head => {
    const el = UI.$('hitmark');
    el.className = 'on' + (head ? ' head' : '');
    clearTimeout(hitTimer);
    hitTimer = setTimeout(() => { el.className = ''; }, 110);
  };

  function wear(e, n) {
    if (!e) return;
    const def = ITEMS[e.id];
    if (!def.dur) return;
    e.dur -= n; G.hotDirty = true;
    if (e.dur <= 0) { G.removeEntry(e, 1); UI.toast(`${def.n} quebrou!`, 'bad'); A.breakS(); }
  }

  function attack(click) {
    const P = G.P;
    if (G.atkCd > 0 || G.reloadT > 0 || !P.alive) return;
    const e = G.equipped(), def = e ? ITEMS[e.id] : FISTS;
    G.act = null;
    if (def.cat === 'gun') { if (click) fire(e, def); return; }
    melee(e, def);
  }
  const RECOIL = { pistola: 0.018, espingarda: 0.06, rifle: 0.045, arco: 0.006 };
  function fire(e, def) {
    const P = G.P;
    if (e.ammo <= 0) {
      A.empty(); G.atkCd = 0.3;
      if (G.count(def.ammo) > 0) startReload(); else UI.toast(`Sem ${ITEMS[def.ammo].n.toLowerCase()}.`);
      return;
    }
    e.ammo--; G.atkCd = def.rate; G.hotDirty = true;
    const cam = camera.position, dir = camera.getWorldDirection(new V3());
    const right = new V3().crossVectors(dir, camera.up).normalize();
    const spread = def.spread * (G.adsK > 0.5 ? 0.35 : 1) * (P.moving ? 1.7 : 1) * (P.sprinting ? 2 : 1);
    const jitter = () => {
      const d = dir.clone();
      d.addScaledVector(right, (Math.random() - 0.5) * 2 * spread);
      d.y += (Math.random() - 0.5) * 2 * spread * 0.7;
      return d.normalize();
    };
    E.noise(P.x, P.z, def.noise);
    VM.kick = 1;
    G.pitch += RECOIL[e.id] || 0.02; G.yaw += (Math.random() - 0.5) * (RECOIL[e.id] || 0.02) * 0.6;
    if (def.projectile) {
      const d = jitter();
      E.shootArrow(cam.x + d.x * 0.5, cam.y - 0.05, cam.z + d.z * 0.5, d.x, d.y, d.z, def.dmg, def.projectile, def.range);
      A.bow();
      if (G.count(def.ammo) > 0) setTimeout(() => { if (G.equipped() === e && e.ammo === 0) startReload(true); }, 300);
      return;
    }
    const muzzle = cam.clone().addScaledVector(dir, 0.7).addScaledVector(right, G.adsK > 0.5 ? 0 : 0.14).add(new V3(0, -0.12, 0));
    muzzleLight.position.copy(muzzle); muzzleLight.intensity = 4;
    if (VM.flash) { VM.flash.visible = true; VM.flash.material.rotation = Math.random() * 6.28; VM.flashT = 0.05; vmFlashL.intensity = 3; }
    A.shot(e.id);
    G.shake = Math.max(G.shake, e.id === 'pistola' ? 0.08 : 0.2);
    let anyHit = false, head = false;
    const pellets = def.pellets || 1;
    for (let k = 0; k < pellets; k++) {
      const d = jitter();
      const r = E.raycast3(cam.x, cam.y, cam.z, d.x, d.y, d.z, def.range);
      let pierce = def.pierce || 1, endT = r.tEnd;
      for (const h of r.hits) {
        if (pierce <= 0) break;
        const fall = def.pellets ? 1 - h.t / def.range * 0.6 : 1;
        const hs = Math.hypot(d.x, d.z) || 1;
        E.damage(h.ent, def.dmg * fall * (h.head ? 2.5 : 1), d.x / hs, d.z / hs, def.knock || 0.5);
        anyHit = true; head = head || h.head;
        pierce--; if (pierce === 0) endT = h.t;
      }
      if (pierce > 0 && endT < def.range) E.particles(cam.x + d.x * endT, Math.max(0.15, cam.y + d.y * endT), cam.z + d.z * endT, 5, r.ground ? 0x6a5a40 : 0xb0a890, 1.5, 1.5);
      if (k < 3) E.tracer(muzzle.x, muzzle.y, muzzle.z, cam.x + d.x * endT, cam.y + d.y * endT, cam.z + d.z * endT);
    }
    if (anyHit) G.onHit(head);
    if (e.ammo === 0 && G.count(def.ammo) > 0) UI.toast('Pente vazio: R para recarregar.');
  }
  function melee(e, def) {
    const P = G.P;
    const tired = P.estamina < def.stam * 0.5;
    G.atkCd = def.rate * (tired ? 1.7 : 1);
    P.estamina = Math.max(0, P.estamina - def.stam); P.stamCd = 0.9;
    P.swingT = 0.3; P.swingDur = 0.3; P.punchSide = !P.punchSide;
    A.swing();
    const dmg = def.dmg * (tired ? 0.5 : 1) * U.rand(0.9, 1.1);
    let hit = false;
    for (const list of [G.zombies, G.animals]) for (const z of list) {
      if (z.dead) continue;
      const dx = z.x - P.x, dz = z.z - P.z, d = Math.hypot(dx, dz);
      if (d > def.range + z.r) continue;
      if (d > 0.7 && Math.abs(U.angDiff(Math.atan2(dx, dz), P.rot)) > 0.7) continue;
      const head = G.pitch > 0.05 && !z.isAnimal;
      E.damage(z, dmg * (head ? 1.4 : 1), dx / (d || 1), dz / (d || 1), def.knock || 1);
      hit = true;
    }
    if (hit) { wear(e, 1); E.noise(P.x, P.z, 5); G.onHit(false); G.shake = Math.max(G.shake, 0.12); return; }
    // recursos à frente
    const fx = P.x + Math.sin(P.rot) * 0.9, fz = P.z + Math.cos(P.rot) * 0.9;
    let best = null, bd = def.range + 0.6;
    for (const c of G.W.query(fx - 1.6, fz - 1.6, fx + 1.6, fz + 1.6)) {
      if (!c.tree && !c.rock) continue;
      const d = U.dist(c.x, c.z, P.x, P.z) - c.r;
      if (d < bd && Math.abs(U.angDiff(Math.atan2(c.x - P.x, c.z - P.z), P.rot)) < 0.8) { bd = d; best = c; }
    }
    if (!best) return;
    G.shake = Math.max(G.shake, 0.1);
    if (best.tree) {
      const t = best.tree;
      if (!def.chop) { UI.toast('Você precisa de um machado para cortar árvores.'); A.chop(); return; }
      t.hp -= def.chop; A.chop(); wear(e, 1);
      E.particles(t.x, 1.2, t.z, 8, 0x8a6a40, 2, 2);
      G.add('madeira', 1); floatPickup('madeira', 1);
      if (t.hp <= 0) { G.W.hideTree(t); G.add('madeira', 3); floatPickup('madeira', 3); E.particles(t.x, 2.5, t.z, 30, 0x3a5a2a, 3, 3); }
      E.noise(P.x, P.z, 8);
    } else {
      const r = best.rock, pw = def.mine || 1;
      r.hp -= pw; A.stone(); wear(e, def.mine ? 1 : 2);
      E.particles(r.x, 0.6, r.z, 8, 0x9a978f, 2, 2);
      const n = def.mine ? 2 : 1; G.add('pedra', n); floatPickup('pedra', n);
      if (r.hp <= 0) G.W.hideRock(r);
      E.noise(P.x, P.z, 6);
    }
  }
  let pickTimer = 0, pickAgg = {};
  function floatPickup(id, n) { pickAgg[id] = (pickAgg[id] || 0) + n; pickTimer = 0.6; }
  function flushPickups(dt) {
    if (pickTimer <= 0) return;
    pickTimer -= dt;
    if (pickTimer <= 0) { for (const id in pickAgg) UI.toast(`+${pickAgg[id]} ${ITEMS[id].n}`, 'good'); pickAgg = {}; }
  }
  function startReload(silent) {
    const e = G.equipped();
    if (!e) return;
    const def = ITEMS[e.id];
    if (def.cat !== 'gun' || G.reloadT > 0) return;
    if (e.ammo >= def.mag) return silent || UI.toast('Arma já carregada.');
    if (!G.count(def.ammo)) return silent || UI.toast(`Sem ${ITEMS[def.ammo].n.toLowerCase()}.`);
    G.reloadT = def.reload; G.reloadDur = def.reload; G.reloadE = e;
    A.reload();
  }
  function finishReload() {
    const e = G.reloadE;
    if (!e || G.equipped() !== e) return;
    const def = ITEMS[e.id];
    const n = Math.min(def.mag - e.ammo, G.count(def.ammo));
    G.remove(def.ammo, n); e.ammo += n; G.hotDirty = true;
  }

  // ---------- interação: o que está na frente do olhar ----------
  function rectDist(x, z, r) { const cx = U.clamp(x, r[0], r[2]), cz = U.clamp(z, r[1], r[3]); return Math.hypot(x - cx, z - cz); }
  function lookScore(d, tx, tz) {
    const P = G.P;
    const ang = Math.abs(U.angDiff(Math.atan2(tx - P.x, tz - P.z), P.rot));
    if (d > 1.7 || (ang > 0.85 && d > 0.45)) return null;
    return d + ang * 1.2;
  }
  function findInteract() {
    const P = G.P;
    let best = null, bs = Infinity;
    const consider = (score, it) => { if (score != null && score < bs) { bs = score; best = it; } };
    for (const c of G.W.containers) {
      if (Math.abs(c.x - P.x) > 5 || Math.abs(c.z - P.z) > 5) continue;
      if (c.bush && c.regrow > 0) continue;
      const tx = U.clamp(P.x, c.rect[0], c.rect[2]), tz = U.clamp(P.z, c.rect[1], c.rect[3]);
      consider(lookScore(rectDist(P.x, P.z, c.rect), (tx + c.x) / 2, (tz + c.z) / 2), { kind: 'cont', c });
    }
    for (const b of G.bags) consider(lookScore(U.dist(P.x, P.z, b.x, b.z) - 0.4, b.x, b.z), { kind: 'cont', c: b });
    for (const s of G.structs) {
      if (!['portao', 'fogueira', 'bancada', 'saco_dormir'].includes(s.type)) continue;
      const d = s.col ? (s.col.kind === 'box' ? rectDist(P.x, P.z, [s.col.x0, s.col.z0, s.col.x1, s.col.z1]) : U.dist(P.x, P.z, s.x, s.z) - s.col.r) : U.dist(P.x, P.z, s.x, s.z) - 0.8;
      consider(lookScore(d, s.x, s.z), { kind: 'struct', s });
    }
    if (!best && G.W.nearWater(P.x, P.z, 1.3)) best = { kind: 'water' };
    return best;
  }
  function promptFor(it) {
    const k = (key, txt) => `<b>${key}</b>${txt}`;
    const sep = '<span class="sep">·</span>';
    if (!it) return null;
    if (it.kind === 'cont') {
      const c = it.c;
      if (c.bush) return k('E', 'Colher frutas');
      let s = k('E', `${c.items == null ? 'Revistar' : 'Abrir'} ${c.name.toLowerCase()}`);
      if (c.car && !c.car.scrapped) s += sep + k('G', 'Desmontar carro');
      if (c.sleep) s += sep + k('G', 'Dormir');
      return s;
    }
    if (it.kind === 'water') return k('E', 'Beber do lago') + sep + k('G', 'Encher garrafa');
    const s = it.s;
    if (s.type === 'portao') return k('E', s.open ? 'Fechar portão' : 'Abrir portão');
    if (s.type === 'fogueira') return k('E', 'Cozinhar') + sep + k('G', `Pôr lenha (${Math.max(0, Math.round(s.fuel / 60))} min)`);
    if (s.type === 'bancada') return k('E', 'Usar bancada');
    if (s.type === 'saco_dormir') return k('E', 'Dormir') + sep + k('G', 'Recolher');
    return null;
  }
  function startAct(dur, label, done) { G.act = { t: 0, dur, label, done, x: G.P.x, z: G.P.z }; }
  function openPanel(fn) { releaseLock(); fn(); }
  function interact(primary) {
    const it = G.interact;
    if (!it) return;
    const P = G.P;
    if (it.kind === 'cont') {
      const c = it.c;
      if (primary) {
        if (c.items == null) {
          startAct(c.car ? 1.8 : 1.1, c.bush ? 'Colhendo' : 'Revistando', () => {
            c.items = G.rollLoot(c.kind); G.stats.looted++;
            A.open();
            if (c.bush) { G.lootCont = c; G.takeAll(); UI.hide('loot'); G.lootCont = null; return; }
            openPanel(() => UI.openLoot(G, c));
          });
          A.open();
        } else {
          A.open();
          if (c.bush) { G.lootCont = c; G.takeAll(); UI.hide('loot'); G.lootCont = null; }
          else openPanel(() => UI.openLoot(G, c));
        }
      } else if (c.car && !c.car.scrapped) {
        if (!G.count('chave')) return UI.toast('Você precisa de uma chave inglesa.');
        startAct(4, 'Desmontando', () => { G.W.scrapCar(c.car); const n = U.randi(4, 7); G.add('sucata', n); if (Math.random() < 0.5) G.add('pregos', U.randi(4, 10)); UI.toast(`+${n} Sucata de metal`, 'good'); A.metal(); });
        A.metal(); E.noise(P.x, P.z, 18);
      } else if (c.sleep) sleep();
      return;
    }
    if (it.kind === 'water') {
      if (primary) {
        if (P.sede >= 99) return UI.toast('Você não está com sede.');
        P.sede = Math.min(100, P.sede + 18); A.drink();
        if (Math.random() < 0.25) { P.sick = 45; UI.toast('A água não caiu bem…', 'bad'); }
      } else {
        const b = G.inv.find(e => e.id === 'garrafa');
        if (!b) return UI.toast('Você não tem garrafas vazias.');
        G.removeEntry(b, 1); G.add('agua_suja', 1); A.drink(); UI.toast('Garrafa cheia de água suja. Ferva na fogueira.');
      }
      return;
    }
    const s = it.s;
    if (s.type === 'portao' && primary) toggleDoor(s);
    else if (s.type === 'fogueira') {
      if (primary) openPanel(() => UI.openInv(G, 'craft'));
      else { if (!G.count('madeira')) return UI.toast('Você não tem madeira.'); G.remove('madeira', 1); s.fuel = Math.min(900, Math.max(0, s.fuel) + 180); A.build(); }
    } else if (s.type === 'bancada' && primary) openPanel(() => UI.openInv(G, 'craft'));
    else if (s.type === 'saco_dormir') {
      if (primary) sleep();
      else { scene.remove(s.mesh); G.structs = G.structs.filter(o => o !== s); G.add('saco_dormir', 1); }
    }
  }
  function sleep() {
    const P = G.P;
    if (G.zombies.some(z => !z.dead && (z.state === 'chase' || U.dist(z.x, z.z, P.x, P.z) < 22))) return UI.toast('Não é seguro dormir com zumbis por perto.', 'bad');
    const h = G.hour();
    if (!(h >= 19 || h < 5) && P.energia > 60) return UI.toast('Você não está com sono.');
    const hours = (h >= 19 || h < 5) ? ((6.5 - h + 24) % 24) : 4;
    UI.$('fade').classList.add('on'); A.sleep();
    G.paused = true;
    setTimeout(() => {
      G.time += hours / 24 * DAY;
      P.energia = 100; P.fome = Math.max(5, P.fome - hours * 2.2); P.sede = Math.max(5, P.sede - hours * 3);
      P.vida = Math.min(100, P.vida + (P.bleed ? 0 : hours * 2));
      for (const z of G.zombies) if (z.state !== 'chase') { scene.remove(z.h.group); z.remove = true; }
      G.zombies = G.zombies.filter(z => !z.remove);
      UI.$('fade').classList.remove('on');
      G.paused = false;
      UI.toast(`Você dormiu ${Math.round(hours)} horas.`, 'good');
      save();
    }, 1600);
  }

  // ================================================================
  // Entrada: ponteiro travado para olhar com o mouse
  // ================================================================
  const keys = {};
  const mouse = { down: false, click: false, right: false };
  const SENS = 0.0022;
  let releasing = false, lockFailed = false;
  function requestLock() {
    if (document.pointerLockElement === canvas) return;
    try { const r = canvas.requestPointerLock(); if (r && r.catch) r.catch(() => { lockFailed = true; }); } catch (e) { lockFailed = true; }
  }
  function releaseLock() {
    mouse.down = false; mouse.right = false;
    if (document.pointerLockElement === canvas) { releasing = true; document.exitPointerLock(); }
  }
  document.addEventListener('pointerlockchange', () => {
    G.locked = document.pointerLockElement === canvas;
    if (G.locked) { lockFailed = false; return; }
    const wasReleasing = releasing; releasing = false;
    mouse.down = false; mouse.right = false;
    if (!wasReleasing && G.mode === 'play' && !G.paused && !UI.isPanelOpen() && UI.$('help').classList.contains('hidden')) togglePause();
  });
  document.addEventListener('pointerlockerror', () => { lockFailed = true; });
  const canLook = () => G.mode === 'play' && !G.paused && !UI.isPanelOpen() && G.P && G.P.alive;

  window.addEventListener('keydown', e => {
    if (e.code === 'Tab') e.preventDefault();
    if (G.mode !== 'play') return;
    if (e.repeat && !['KeyW', 'KeyA', 'KeyS', 'KeyD', 'ArrowLeft', 'ArrowRight', 'ArrowUp', 'ArrowDown'].includes(e.code)) return;
    keys[e.code] = true;
    A.init();
    if (e.code === 'Escape') {
      if (!UI.$('help').classList.contains('hidden')) return UI.hide('help');
      if (G.build) return G.cancelBuild();
      if (UI.isPanelOpen()) { UI.hide('inv'); UI.hide('loot'); G.lootCont = null; return; }
      return togglePause();
    }
    if (G.paused || !G.P.alive) return;
    switch (e.code) {
      case 'Tab': case 'KeyI':
        if (UI.$('inv').classList.contains('hidden')) openPanel(() => UI.openInv(G, 'items')); else UI.closeInv();
        break;
      case 'KeyC':
        if (UI.$('inv').classList.contains('hidden')) openPanel(() => UI.openInv(G, 'craft')); else UI.closeInv();
        break;
      case 'KeyE': interact(true); break;
      case 'KeyG': interact(false); break;
      case 'KeyR': if (G.build) G.build.rot = (G.build.rot + 1) % 4; else startReload(); break;
      case 'KeyL':
        if (!G.count('lanterna')) { UI.toast('Você não tem lanterna.'); break; }
        G.flashlight = !G.flashlight; A.empty(); break;
      case 'KeyQ': quickUse('heal'); break;
      case 'KeyZ': quickUse('eat'); break;
      case 'KeyX': quickUse('drink'); break;
      case 'KeyF': if (G.lootCont && !UI.$('loot').classList.contains('hidden')) G.takeAll(); break;
      case 'KeyH': releaseLock(); UI.show('help'); break;
      case 'KeyM': toggleMute(); break;
      default:
        if (/^Digit[1-5]$/.test(e.code)) G.selectSlot(+e.code.slice(5) - 1);
    }
  });
  window.addEventListener('keyup', e => { keys[e.code] = false; });
  window.addEventListener('blur', () => { for (const k in keys) keys[k] = false; mouse.down = false; mouse.right = false; });
  document.addEventListener('mousemove', e => {
    if (!canLook()) return;
    if (!G.locked && !lockFailed) return;
    const mx = e.movementX || 0, my = e.movementY || 0;
    if (Math.abs(mx) > 400 || Math.abs(my) > 400) return; // salto espúrio do navegador
    const s = SENS * (G.adsK > 0.5 ? 0.6 : 1);
    G.yaw -= mx * s; G.pitch -= my * s;
    G.pitch = U.clamp(G.pitch, -1.45, 1.45);
    VM.swayX = U.clamp(VM.swayX - mx * 0.0004, -0.05, 0.05); VM.swayY = U.clamp(VM.swayY + my * 0.0004, -0.05, 0.05);
  });
  canvas.addEventListener('mousedown', e => {
    A.init();
    if (G.mode !== 'play' || G.paused) return;
    if (UI.isPanelOpen()) { UI.hide('inv'); UI.hide('loot'); G.lootCont = null; return; }
    if (!G.locked && !lockFailed) { requestLock(); return; }
    if (e.button === 2) { if (G.build) G.cancelBuild(); else mouse.right = true; return; }
    if (e.button !== 0) return;
    if (G.build) { placeBuild(); return; }
    mouse.down = true; mouse.click = true;
  });
  window.addEventListener('mouseup', e => { if (e.button === 0) mouse.down = false; if (e.button === 2) mouse.right = false; });
  canvas.addEventListener('contextmenu', e => e.preventDefault());
  canvas.addEventListener('wheel', e => { e.preventDefault(); if (canLook()) cycleWeapon(e.deltaY > 0 ? 1 : -1); }, { passive: false });

  // ================================================================
  // Atualização do jogador
  // ================================================================
  function updatePlayer(dt) {
    const P = G.P;
    if (!P.alive) { P.deadT = (P.deadT || 0) + dt; return; }
    // necessidades
    const sprintMul = P.sprinting ? 1.6 : 1;
    P.fome -= 0.11 * dt * sprintMul + (P.sick > 0 ? 0.08 * dt : 0);
    P.sede -= 0.16 * dt * sprintMul + (P.sick > 0 ? 0.15 * dt : 0);
    P.energia -= 0.085 * dt * sprintMul;
    if (P.sick > 0) P.sick -= dt;
    if (P.fome <= 0) { P.fome = 0; P.vida -= 0.4 * dt; P.cause = 'Morreu de fome.'; }
    if (P.sede <= 0) { P.sede = 0; P.vida -= 0.6 * dt; P.cause = 'Morreu de sede.'; }
    if (P.energia <= 0) { P.energia = 0; P.vida -= 0.15 * dt; P.cause = 'Morreu de exaustão.'; }
    if (P.bleed) {
      P.vida -= 0.5 * dt; P.cause = 'Sangrou até a morte.';
      P.bleedDrip = (P.bleedDrip || 0) - dt;
      if (P.bleedDrip <= 0) { P.bleedDrip = 1.4; E.blood(P.x, P.z, 0.35); }
    }
    if (P.infec > 0) {
      P.infec += 0.045 * dt;
      if (P.infec > 60) { P.vida -= 0.06 * dt; P.cause = 'A infecção tomou conta.'; }
      if (P.infec >= 100) { P.cause = 'Você se transformou em um deles.'; P.vida = 0; }
    }
    if (P.fome > 40 && P.sede > 40 && !P.bleed && P.infec < 50 && P.sick <= 0) P.vida = Math.min(100, P.vida + 0.12 * dt);
    if (P.vida <= 0) return die();

    // girar com as setas (alternativa ao mouse)
    if (keys.ArrowLeft) G.yaw += 2.2 * dt;
    if (keys.ArrowRight) G.yaw -= 2.2 * dt;
    P.rot = G.yaw + Math.PI;

    // movimento relativo ao olhar
    const fw = (keys.KeyW || keys.ArrowUp ? 1 : 0) - (keys.KeyS || keys.ArrowDown ? 1 : 0);
    const st = (keys.KeyD ? 1 : 0) - (keys.KeyA ? 1 : 0);
    const fx = Math.sin(P.rot), fz = Math.cos(P.rot);
    let mx = fx * fw - fz * st, mz = fz * fw + fx * st;
    const ml = Math.hypot(mx, mz);
    if (ml) { mx /= ml; mz /= ml; }
    P.moving = ml > 0;
    const over = G.weight() > G.capacity();
    P.sprinting = (keys.ShiftLeft || keys.ShiftRight) && fw > 0 && P.estamina > 2 && !over && G.adsK < 0.5;
    let spd = P.sprinting ? 6.2 : 3.6;
    if (fw < 0) spd *= 0.75;
    if (G.adsK > 0.5) spd *= 0.6;
    if (over) spd *= 0.6;
    if (P.energia < 15) spd *= 0.85;
    if (G.W.waterAt(P.x, P.z)) spd *= 0.6;
    if (G.reloadT > 0) spd *= 0.85;
    P.stamCd -= dt;
    if (P.sprinting) { P.estamina = Math.max(0, P.estamina - 15 * dt); P.stamCd = 0.8; }
    else if (P.stamCd <= 0) P.estamina = Math.min(100, P.estamina + 14 * dt * (P.energia < 15 ? 0.5 : 1));
    const ox = P.x, oz = P.z;
    E.move(P, mx * spd * dt, mz * spd * dt);
    const moved = Math.hypot(P.x - ox, P.z - oz);
    P.speedNow = moved / dt;
    P.phase += moved * (P.sprinting ? 2.0 : 2.6);
    P.stepD += moved;
    if (P.stepD > (P.sprinting ? 1.6 : 1.3)) { P.stepD = 0; A.step(); }
    P.noiseT -= dt;
    if (P.sprinting && P.noiseT <= 0) { P.noiseT = 0.6; E.noise(P.x, P.z, 9); }
    if (G.act && U.dist(P.x, P.z, G.act.x, G.act.z) > 0.6) { G.act = null; UI.toast('Ação cancelada.'); }

    // mira pela mira da arma
    const e = G.equipped(), def = e ? ITEMS[e.id] : null;
    G.ads = mouse.right && def && def.cat === 'gun' && G.reloadT <= 0 && !UI.isPanelOpen();
    G.adsK += ((G.ads ? 1 : 0) - G.adsK) * Math.min(1, dt * 12);

    // ações
    G.atkCd -= dt;
    if (G.reloadT > 0) { G.reloadT -= dt; if (G.reloadT <= 0) finishReload(); }
    if (mouse.down && !G.build && !UI.isPanelOpen()) attack(mouse.click);
    mouse.click = false;
    if (G.act) {
      G.act.t += dt;
      UI.progress(G.act.t / G.act.dur, G.act.label);
      if (G.act.t >= G.act.dur) { const done = G.act.done; G.act = null; UI.progress(null); done(); }
    } else UI.progress(null);
    if (P.swingT > 0) P.swingT -= dt;
    P.hurtT -= dt;
  }

  // ---------- braços e arma na tela ----------
  function updateViewmodel(dt) {
    const P = G.P, e = G.equipped(), id = e ? e.id : null;
    if (VM.id !== id) buildVM(id);
    VM.root.visible = P.alive && G.mode === 'play';
    const amt = Math.min(1, (P.speedNow || 0) / 3.6);
    const bx = Math.sin(P.phase) * 0.014 * amt * (1 - G.adsK * 0.8);
    const by = -Math.abs(Math.cos(P.phase)) * 0.012 * amt * (1 - G.adsK * 0.8);
    VM.kick = Math.max(0, VM.kick - dt * 9);
    VM.swayX *= Math.max(0, 1 - dt * 8); VM.swayY *= Math.max(0, 1 - dt * 8);
    const base = VM.base.clone().lerp(VM.adsPos, G.adsK);
    const r = VM.root;
    r.position.set(base.x + bx + VM.swayX, base.y + by + VM.swayY, base.z + VM.kick * (VM.kind === 'gun' ? 0.07 : 0.03));
    r.rotation.set(VM.kick * (VM.kind === 'gun' ? 0.12 : 0.04), VM.swayX * 2, 0);
    if (P.sprinting && VM.kind === 'gun') { r.rotation.y = 0.6; r.rotation.x = -0.3; r.position.x += 0.05; }
    // recarga: arma desce e gira
    if (G.reloadT > 0) {
      const t = 1 - G.reloadT / G.reloadDur, k = Math.sin(t * Math.PI);
      r.rotation.x -= 0.7 * k; r.rotation.z = 0.5 * k; r.position.y -= 0.12 * k;
    }
    // golpe corpo a corpo
    if (P.swingT > 0) {
      const t = 1 - P.swingT / P.swingDur, k = Math.sin(t * Math.PI);
      if (VM.kind === 'melee') {
        r.rotation.x = U.lerp(0.35, -1.7, t); r.rotation.z = U.lerp(-0.1, 0.9, t);
        r.position.x -= 0.28 * k; r.position.z -= 0.2 * k; r.position.y += 0.08 * k;
      } else if (VM.kind === 'fists' && VM.hands) {
        const h = VM.hands[P.punchSide ? 0 : 1];
        h.parent.position.set(0, 0, 0);
        r.position.z -= 0.0;
        h.position.z = -0.38 - 0.28 * k; h.position.x = (P.punchSide ? 0.2 : -0.2) * (1 - 0.6 * k);
      }
    } else if (VM.hands) { VM.hands[0].position.set(0.2, -0.22, -0.38); VM.hands[1].position.set(-0.2, -0.22, -0.38); }
    if (VM.flashT > 0) { VM.flashT -= dt; if (VM.flashT <= 0 && VM.flash) VM.flash.visible = false; }
    vmFlashL.intensity = Math.max(0, vmFlashL.intensity - dt * 50);
    // luz da arma acompanha a luz do mundo
    vmHemi.intensity = hemi.intensity * 1.3 + 0.08 + (G.flashlight ? 0.25 : 0);
    vmSun.intensity = Math.min(1.2, sun.intensity * 0.45) + (G.flashlight ? 0.4 : 0);
    vmSun.color.copy(sun.color);
    // retícula
    const cross = UI.$('cross');
    const def = e ? ITEMS[e.id] : null;
    const spread = def && def.cat === 'gun' ? def.spread * (G.adsK > 0.5 ? 0.35 : 1) * (P.moving ? 1.7 : 1) : 0;
    cross.style.setProperty('--gap', (5 + spread * 160 + (P.sprinting ? 8 : 0)).toFixed(1) + 'px');
    cross.classList.toggle('ads', G.adsK > 0.5);
    cross.classList.toggle('melee', !def || def.cat !== 'gun');
  }

  // ================================================================
  // População de zumbis, animais e hordas
  // ================================================================
  let spawnT = 0;
  function spawnPoint(minD, maxD, wantDensity) {
    const W = G.W, P = G.P;
    for (let i = 0; i < 14; i++) {
      const a = Math.random() * Math.PI * 2, d = U.rand(minD, maxD);
      const x = P.x + Math.cos(a) * d, z = P.z + Math.sin(a) * d;
      if (!W.inMap(x, z) || W.waterAt(x, z)) continue;
      if (W.block[W.ci(x, z)] || W.sblock[W.ci(x, z)]) continue;
      if (wantDensity && Math.random() > W.density(x, z) + 0.08) continue;
      // em primeira pessoa: evita surgir bem na frente do jogador
      if (d < 70 && Math.abs(U.angDiff(Math.atan2(x - P.x, z - P.z), P.rot)) < 0.8 && E.los(P.x, P.z, x, z)) continue;
      return { x: Math.floor(x) + 0.5, z: Math.floor(z) + 0.5 };
    }
    return null;
  }
  function pickType() {
    const day = G.day(), night = G.isNight();
    const r = Math.random();
    if (day >= 2 && r < 0.05 + Math.min(0.08, day * 0.01)) return 'brute';
    if (r < (night ? 0.25 : 0.1)) return 'runner';
    return 'walker';
  }
  function updateSpawns(dt) {
    spawnT -= dt;
    if (spawnT > 0) return;
    spawnT = 1;
    const P = G.P, W = G.W;
    const dens = W.density(P.x, P.z);
    const alive = G.zombies.filter(z => !z.dead).length;
    const target = Math.min(48, Math.round((G.isNight() ? 24 : 12) * (0.45 + dens) + G.day() * 1.2));
    if (alive < target) {
      const p = spawnPoint(42, 68, true);
      if (p) E.spawnZombie(pickType(), p.x, p.z);
    }
    if (G.animals.length < 4 && !G.isNight()) {
      const p = spawnPoint(50, 85, false);
      if (p && W.density(p.x, p.z) < 0.5) E.spawnDeer(p.x, p.z);
    }
    const day = G.day(), h = G.hour();
    if (G.isHordeNight() && h >= 17 && h < 17.2 && !G.hordeWarned) { G.hordeWarned = true; UI.toast('Uma horda se aproxima esta noite. Prepare suas defesas!', 'bad'); A.alarm(); }
    if (G.isHordeNight() && h >= 21.5 && !G.hordeDone[day]) {
      G.hordeDone[day] = true; G.hordeWarned = false;
      const n = Math.min(40, 16 + day * 2);
      for (let i = 0; i < n; i++) {
        const p = spawnPoint(45, 62, false);
        if (p) { const z = E.spawnZombie(i % 7 === 0 && day >= 3 ? 'brute' : i % 3 === 0 ? 'runner' : 'walker', p.x, p.z, 'investigate', P.x + U.rand(-4, 4), P.z + U.rand(-4, 4)); z.horde = true; }
      }
      UI.toast('A HORDA CHEGOU!', 'bad'); A.scream();
    }
    for (const z of G.zombies) if (z.horde && z.state !== 'chase' && !z.dead) { z.state = 'investigate'; z.tx = P.x; z.tz = P.z; }
  }

  // ================================================================
  // Luz, céu e ciclo do dia
  // ================================================================
  const lin = h => new THREE.Color(h).convertSRGBToLinear();
  const cSkyDay = lin(0xb4c4cf), cSkyDusk = lin(0xc98a62), cSkyNight = lin(0x0b0f18);
  const cZenDay = lin(0x5f8dc0), cZenDusk = lin(0x4a4a6e), cZenNight = lin(0x04060c);
  const cSunDay = new THREE.Color(0xfff0d8), cSunLow = new THREE.Color(0xffa060), cMoon = new THREE.Color(0x7d90c8);
  const tmpC = new THREE.Color(), tmpZ = new THREE.Color();
  let lastNight = null, skyT = 0;
  function updateLighting(cx, cz, dt = 0.05) {
    const h = G.hour();
    const ang = (h - 6) / 12 * Math.PI;
    const elev = Math.sin(ang);
    const dayF = U.smooth(-0.06, 0.3, elev);
    G.dayF = dayF;
    const low = 1 - U.smooth(0.05, 0.45, elev);
    const sunDir = new V3(Math.cos(ang), Math.max(-0.3, elev), 0.45).normalize();
    if (dayF > 0.01) {
      sun.position.set(cx + sunDir.x * 70, Math.max(8, sunDir.y * 90), cz + sunDir.z * 70);
      sun.color.copy(cSunDay).lerp(cSunLow, low);
      sun.intensity = 2.6 * dayF + 0.15 * (1 - dayF);
    } else {
      sun.position.set(cx - 30, 70, cz + 30);
      sun.color.copy(cMoon); sun.intensity = 0.22;
    }
    sun.target.position.set(cx, 0, cz);
    hemi.intensity = 0.1 + 0.48 * dayF;
    const duskK = U.smooth(-0.15, 0.05, elev), dayK = U.smooth(0.05, 0.4, elev);
    tmpC.copy(cSkyNight).lerp(cSkyDusk, duskK).lerp(cSkyDay, dayK);
    tmpZ.copy(cZenNight).lerp(cZenDusk, duskK).lerp(cZenDay, dayK);
    scene.background.copy(tmpC); scene.fog.color.copy(tmpC);
    hemi.color.copy(tmpC).lerp(new THREE.Color(0xffffff), 0.3);
    scene.fog.near = U.lerp(6, 35, dayF); scene.fog.far = U.lerp(55, 150, dayF);
    renderer.toneMappingExposure = U.lerp(1.4, 1.0, dayF);
    skyT -= dt;
    if (skyT <= 0) { skyT = 0.5; paintSky(tmpC, tmpZ, lin(0x1a1d16).lerp(tmpC, 0.3)); }
    const cp = camera.position;
    sky.position.copy(cp); stars.position.copy(cp);
    stars.material.opacity = (1 - U.smooth(-0.2, 0.05, elev)) * 0.9;
    sunDisc.position.copy(cp).addScaledVector(sunDir, 180);
    sunDisc.material.opacity = U.smooth(-0.1, 0.05, elev);
    sunDisc.material.color.copy(cSunDay).lerp(cSunLow, low);
    moonDisc.position.copy(cp).add(new V3(-0.55, 0.65, -0.5).normalize().multiplyScalar(180));
    moonDisc.material.opacity = 1 - dayF;
    if (G.P) {
      const P = G.P, on = G.flashlight && P.alive && G.count('lanterna') > 0;
      flash.intensity = on ? 3.4 : 0;
      // sombra da lanterna só quando ligada (e no modo gráfico alto)
      const sh = on && quality === 'alto';
      if (flash.castShadow !== sh) flash.castShadow = sh;
      const dir = camera.getWorldDirection(new V3());
      flash.position.copy(cp).add(new V3(Math.cos(G.yaw) * 0.2, -0.25, -Math.sin(G.yaw) * 0.2));
      flash.target.position.copy(cp).addScaledVector(dir, 12);
      if (!G.count('lanterna')) G.flashlight = false;
    }
    if (G.mode === 'play') {
      const night = G.isNight();
      if (lastNight !== null && night !== lastNight) {
        if (night) { UI.toast(G.count('lanterna') ? 'A noite caiu. Use a lanterna (L), mas ela chama atenção.' : 'A noite caiu. Os mortos ficam mais agitados.', 'bad'); A.groan(10, 0.8); }
        else UI.toast(`Amanheceu. Dia ${G.day()}.`, 'good');
      }
      lastNight = night;
    }
  }

  // ================================================================
  // Câmera em primeira pessoa
  // ================================================================
  function updateCamera(dt) {
    const P = G.P;
    const amt = Math.min(1, (P.speedNow || 0) / 3.6) * (1 - G.adsK * 0.7);
    const bob = P.alive ? Math.abs(Math.sin(P.phase)) * 0.045 * amt * (P.sprinting ? 1.5 : 1) : 0;
    let y = EYE + bob;
    let roll = 0;
    if (!P.alive) { const t = Math.min(1, (P.deadT || 0) / 0.8); y = U.lerp(EYE, 0.35, t * t); roll = t * 1.1; }
    camera.position.set(P.x, y, P.z);
    let sx = 0, sy = 0;
    if (G.shake > 0) { sx = (Math.random() - 0.5) * G.shake * 0.06; sy = (Math.random() - 0.5) * G.shake * 0.06; G.shake = Math.max(0, G.shake - dt * 3); }
    camera.rotation.set(G.pitch + sy, G.yaw + sx, roll + Math.sin(P.phase) * 0.004 * amt);
    const e = G.equipped();
    const adsFov = e && e.id === 'rifle' ? 28 : 52;
    const want = U.lerp(FOV, adsFov, G.adsK) + (P.sprinting ? 6 : 0);
    if (Math.abs(camera.fov - want) > 0.05) { camera.fov += (want - camera.fov) * Math.min(1, dt * 12); camera.updateProjectionMatrix(); }
  }

  // ================================================================
  // Fluxo de jogo
  // ================================================================
  function disposeWorld() {
    if (!G.W) return;
    scene.remove(G.W.root);
    G.W.root.traverse(o => { if (o.geometry) o.geometry.dispose(); });
    for (const z of G.zombies) scene.remove(z.h.group);
    for (const a of G.animals) scene.remove(a.m.group);
    for (const s of G.structs) scene.remove(s.mesh);
    for (const b of G.bags) scene.remove(b.m);
    G.cancelBuild();
    G.zombies = []; G.animals = []; G.structs = []; G.bags = []; G.P = null; G.indoors = null;
  }
  function genWorld(seed) {
    disposeWorld();
    G.seed = seed;
    G.W = PZ.buildWorld(seed, scene);
    if (!G.fx) E.initFx(scene);
  }
  function resetState() {
    G.inv = []; G.hot = [null, null, null, null, null]; G.sel = -1; G.gear = { mochila: null, colete: null };
    G.time = 0; G.stats = { kills: 0, looted: 0 }; G.hordeDone = {}; G.flashlight = false; G.reloadT = 0; G.atkCd = 0;
    G.act = null; G.lootCont = null; G.hotDirty = true; G.hordeWarned = false; G.ads = false; G.adsK = 0; lastNight = null;
    VM.id = undefined;
  }
  function populate() {
    for (let i = 0; i < 34; i++) {
      const inTown = i < 26;
      const x = inTown ? U.rand(-74, 74) : U.rand(-150, 150), z = inTown ? U.rand(-74, 74) : U.rand(-150, 150);
      if (U.dist(x, z, G.P.x, G.P.z) < 40 || !G.W.inMap(x, z) || G.W.block[G.W.ci(x, z)]) continue;
      E.spawnZombie(Math.random() < 0.12 ? 'runner' : 'walker', x, z);
    }
  }
  function withLoading(fn) {
    UI.show('loading'); UI.hide('menu'); UI.hide('dead');
    setTimeout(() => { try { fn(); } finally { UI.hide('loading'); } }, 40);
  }
  function disposeWorldEntities() {
    for (const z of G.zombies) scene.remove(z.h.group);
    for (const a of G.animals) scene.remove(a.m.group);
    G.zombies = []; G.animals = [];
  }
  function startNew() {
    withLoading(() => {
      if (!G.W || G.used) genWorld((Math.random() * 1e9) | 0);
      else disposeWorldEntities();
      resetState();
      G.used = true;
      G.P = makePlayer(G.W.spawn.x, G.W.spawn.z);
      // começa olhando para o carro batido
      const sc = G.W.startCar;
      G.yaw = Math.atan2(-(sc.x - G.P.x), -(sc.z - G.P.z)); G.pitch = -0.25;
      G.add('lanterna', 1); G.add('barra', 1);
      populate();
      beginPlay();
      UI.toast('Você sobreviveu ao acidente. Reviste o carro (E).', 'good');
      setTimeout(() => UI.toast('A cidade de Planora fica a leste, seguindo a rodovia.'), 3500);
    });
  }
  function beginPlay() {
    G.mode = 'play'; G.paused = false;
    UI.show('hud'); UI.hide('menu'); UI.hide('dead'); UI.hide('pause');
    E.computeFlow();
    G.hotDirty = true;
    G.W.cull(G.P.x, G.P.z, 200);
    A.init();
    requestLock();
  }
  function die() {
    const P = G.P;
    if (!P.alive) return;
    P.alive = false; P.vida = 0; P.deadT = 0;
    G.mode = 'dead';
    A.scream();
    clearSave();
    G.cancelBuild(); UI.hide('inv'); UI.hide('loot'); UI.progress(null); UI.prompt(null);
    releaseLock();
    setTimeout(() => {
      UI.$('dead-cause').textContent = P.cause || 'Os mortos venceram desta vez.';
      UI.$('dead-stats').innerHTML = `<div><b>${G.day()}</b>dias</div><div><b>${G.stats.kills}</b>zumbis abatidos</div><div><b>${G.stats.looted}</b>locais revistados</div>`;
      UI.hide('hud'); UI.show('dead');
    }, 1800);
  }
  function togglePause() {
    G.paused = !G.paused;
    mouse.down = false; mouse.right = false;
    if (G.paused) { releaseLock(); UI.show('pause'); save(); } else { UI.hide('pause'); requestLock(); }
  }
  function toggleMute() {
    A.setMuted(!A.muted);
    UI.$('btn-mute').textContent = `Som: ${A.muted ? 'desligado' : 'ligado'}`;
  }
  function toMenu() {
    G.mode = 'menu'; G.paused = false;
    releaseLock();
    UI.hide('hud'); UI.hide('pause'); UI.hide('dead'); UI.hide('inv'); UI.hide('loot'); UI.hide('lock');
    UI.show('menu');
    UI.$('btn-continue').disabled = !hasSave();
  }

  // ================================================================
  // Salvamento
  // ================================================================
  function hasSave() { try { return !!localStorage.getItem(SAVE_KEY); } catch (e) { return false; } }
  function clearSave() { try { localStorage.removeItem(SAVE_KEY); } catch (e) { /* ignore */ } }
  function save() {
    if (G.mode !== 'play' || !G.P || !G.P.alive) return;
    try {
      const W = G.W, P = G.P;
      const data = {
        v: 2, seed: G.seed, time: G.time, stats: G.stats, hordeDone: G.hordeDone, flashlight: G.flashlight,
        yaw: G.yaw, pitch: G.pitch,
        P: { x: P.x, z: P.z, vida: P.vida, fome: P.fome, sede: P.sede, energia: P.energia, infec: P.infec, bleed: P.bleed },
        inv: G.inv, hot: G.hot.map(e => G.inv.indexOf(e)), sel: G.sel,
        gear: { mochila: G.inv.indexOf(G.gear.mochila), colete: G.inv.indexOf(G.gear.colete) },
        conts: W.containers.filter(c => c.items != null).map(c => [c.id, c.items, c.regrow || 0]),
        trees: W.trees.map((t, i) => t.alive ? -1 : i).filter(i => i >= 0),
        rocks: W.rocks.map((r, i) => r.alive ? -1 : i).filter(i => i >= 0),
        cars: W.cars.map((c, i) => c.scrapped ? i : -1).filter(i => i >= 0),
        structs: G.structs.map(s => ({ type: s.type, x: s.x, z: s.z, rot: s.rot, hp: s.hp, open: s.open, fuel: s.fuel })),
        bags: G.bags.map(b => ({ x: b.x, z: b.z, items: b.items })),
      };
      localStorage.setItem(SAVE_KEY, JSON.stringify(data));
    } catch (e) { /* armazenamento indisponível */ }
  }
  function load() {
    let d;
    try { d = JSON.parse(localStorage.getItem(SAVE_KEY)); } catch (e) { return false; }
    if (!d || (d.v !== 1 && d.v !== 2)) return false;
    withLoading(() => {
      if (!G.W || G.seed !== d.seed || G.used) genWorld(d.seed); else disposeWorldEntities();
      G.used = true;
      resetState();
      const W = G.W;
      G.time = d.time; G.stats = d.stats; G.hordeDone = d.hordeDone || {}; G.flashlight = d.flashlight;
      G.yaw = d.yaw || 0; G.pitch = d.pitch || 0;
      G.inv = d.inv; G.hot = d.hot.map(i => (i >= 0 ? G.inv[i] : null)); G.sel = d.sel;
      G.gear = { mochila: d.gear.mochila >= 0 ? G.inv[d.gear.mochila] : null, colete: d.gear.colete >= 0 ? G.inv[d.gear.colete] : null };
      const byId = new Map(W.containers.map(c => [c.id, c]));
      for (const [id, items, regrow] of d.conts) {
        const c = byId.get(id); if (!c) continue;
        c.items = items;
        if (c.bush && (regrow > 0 || !items.length)) { c.regrow = regrow || 360; W.setBerries(c.bush, false); }
      }
      for (const i of d.trees) if (W.trees[i]) W.hideTree(W.trees[i]);
      for (const i of d.rocks) if (W.rocks[i]) W.hideRock(W.rocks[i]);
      for (const i of d.cars) if (W.cars[i]) W.scrapCar(W.cars[i]);
      G.P = makePlayer(d.P.x, d.P.z);
      Object.assign(G.P, d.P);
      for (const s of d.structs) G.placeStruct(s.type, s.x, s.z, s.rot, s);
      for (const b of d.bags) G.dropItems(b.x, b.z, b.items);
      populate();
      beginPlay();
      lastNight = G.isNight();
      UI.toast(`De volta a Planora. Dia ${G.day()}.`, 'good');
    });
    return true;
  }

  // ================================================================
  // Laço principal
  // ================================================================
  let hudT = 0, mapT = 0, saveT = 30, flowT = 0, regrowT = 0, cullT = 0;
  let last = performance.now();
  function frame(now) {
    const dt = Math.min(0.05, (now - last) / 1000);
    last = now;
    try { step(dt); } catch (err) { console.error(err); }
    requestAnimationFrame(frame);
  }
  function render() {
    renderer.clear();
    renderer.render(scene, camera);
    if (G.mode === 'play' || G.mode === 'dead') {
      renderer.clearDepth();
      renderer.render(vmScene, vmCam);
    }
  }
  function step(dt) {
    if (!G.W) { render(); return; }
    if (G.mode === 'menu') {
      const t = performance.now() / 1000;
      const cx = Math.sin(t * 0.05) * 30, cz = Math.cos(t * 0.05) * 30;
      camera.position.set(cx * 1.6, 2.2, cz * 1.6);
      camera.rotation.set(-0.06, Math.atan2(-(0 - camera.position.x), -(0 - camera.position.z)) + Math.PI, 0);
      camera.lookAt(0, 2.5, 0);
      if (camera.fov !== FOV) { camera.fov = FOV; camera.updateProjectionMatrix(); }
      G.time = DAY * (18.6 / 24);
      updateLighting(camera.position.x, camera.position.z, dt);
      cullT -= dt; if (cullT <= 0) { cullT = 0.5; G.W.cull(camera.position.x, camera.position.z, 200); }
      render();
      return;
    }
    const P = G.P;
    if (G.mode === 'play' && !G.paused) {
      G.time += dt;
      updatePlayer(dt);
      flowT -= dt; if (flowT <= 0) { flowT = 0.35; E.computeFlow(); }
      E.updateZombies(dt);
      E.updateAnimals(dt);
      updateStructs(dt);
      updateSpawns(dt);
      if (G.build) updateBuild();
      flushPickups(dt);
      regrowT -= dt;
      if (regrowT <= 0) {
        regrowT = 5;
        for (const c of G.W.containers) if (c.bush && c.regrow > 0) { c.regrow -= 5; if (c.regrow <= 0) { c.regrow = 0; c.items = null; G.W.setBerries(c.bush, true); } }
      }
      if (G.mode === 'play') {
        G.interact = UI.isPanelOpen() || G.build ? null : findInteract();
        UI.prompt(G.act ? null : promptFor(G.interact));
        if (G.lootCont && !UI.$('loot').classList.contains('hidden')) {
          const c = G.lootCont;
          const d = c.rect ? rectDist(P.x, P.z, c.rect) : U.dist(P.x, P.z, c.x, c.z);
          if (d > 2.2) { UI.hide('loot'); G.lootCont = null; }
        }
        hudT -= dt;
        if (hudT <= 0 || G.hotDirty) { hudT = 0.12; UI.updateHud(G); }
        if (G.hotDirty) { G.hotDirty = false; UI.renderHotbar(G); if (!UI.$('inv').classList.contains('hidden')) UI.renderInv(G); if (G.lootCont) UI.renderLoot(G); }
        mapT -= dt; if (mapT <= 0) { mapT = 0.2; UI.drawMinimap(G); }
        saveT -= dt; if (saveT <= 0) { saveT = 30; save(); }
      }
    } else if (G.mode === 'dead') {
      updatePlayer(dt);
      E.updateZombies(dt);
    }
    UI.$('lock').classList.toggle('hidden', !(G.mode === 'play' && !G.paused && !G.locked && !lockFailed && !UI.isPanelOpen() && UI.$('help').classList.contains('hidden')));
    G.indoors = G.W.buildingAt(P.x, P.z);
    E.updateFx(dt);
    updateCamera(dt);
    updateLighting(P.x, P.z, dt);
    updateViewmodel(dt);
    G.viewDist = scene.fog.far + 5;
    cullT -= dt; if (cullT <= 0) { cullT = 0.5; G.W.cull(P.x, P.z, scene.fog.far + 15); }
    render();
  }

  // botões
  let confirmNew = false;
  UI.$('btn-new').onclick = () => {
    if (hasSave() && !confirmNew) {
      confirmNew = true; UI.$('btn-new').textContent = 'Apagar jogo salvo e começar?';
      setTimeout(() => { confirmNew = false; UI.$('btn-new').textContent = 'Novo jogo'; }, 4000);
      return;
    }
    confirmNew = false; UI.$('btn-new').textContent = 'Novo jogo';
    clearSave(); A.init(); startNew();
  };
  UI.$('btn-continue').onclick = () => { A.init(); if (!load()) UI.toast('Não foi possível carregar o jogo salvo.', 'bad'); };
  UI.$('btn-help').onclick = () => UI.show('help');
  UI.$('btn-help2').onclick = () => UI.show('help');
  UI.$('btn-resume').onclick = () => togglePause();
  UI.$('btn-mute').onclick = () => toggleMute();
  UI.$('btn-quality').onclick = () => { quality = quality === 'alto' ? 'baixo' : 'alto'; try { localStorage.setItem('planora_quality', quality); } catch (e) { /* ignore */ } applyQuality(); resize(); };
  UI.$('btn-quit').onclick = () => { save(); toMenu(); };
  UI.$('btn-again').onclick = () => { A.init(); startNew(); };
  UI.$('btn-menu').onclick = () => toMenu();
  window.addEventListener('beforeunload', () => save());
  document.addEventListener('visibilitychange', () => { if (document.hidden && G.mode === 'play') { save(); if (!G.paused) togglePause(); } });

  // inicialização: mundo de fundo para o menu
  UI.show('loading');
  setTimeout(() => {
    genWorld((Math.random() * 1e9) | 0);
    G.used = false;
    UI.hide('loading');
    toMenu();
  }, 30);
  requestAnimationFrame(frame);

  // gancho para testes automatizados
  PZ.debug = { G, step, save, load, startNew, keys, mouse, camera, renderer, interact, sleep, VM, setLockFailed: v => { lockFailed = v; } };
})(window.PZ);
