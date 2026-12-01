'use strict';
/*
 * Planora Survival — jogo de sobrevivência 2D em canvas.
 * Sem dependências: abra index.html em um navegador.
 */
(() => {
  // ================================================================
  // Constantes
  // ================================================================
  const TS = 32;               // tamanho do tile em px
  const W = 200, H = 200;      // tamanho do mundo em tiles
  const DAY = 240;             // duração de um dia completo em segundos
  const REACH = 84;            // alcance de interação em px
  const SLOTS = 12;
  const SAVE_KEY = 'planora_survival_save_v1';

  const DEEP = 0, SHALLOW = 1, SAND = 2, GRASS = 3, FOREST = 4, STONE = 5;
  const TILE_RGB = [
    [36, 92, 148],   // água funda
    [66, 150, 192],  // água rasa
    [212, 194, 136], // areia
    [92, 146, 80],   // grama
    [60, 110, 72],   // floresta
    [118, 114, 132], // solo rochoso
  ];
  const isWater = t => t === DEEP || t === SHALLOW;

  const ITEMS = {
    madeira:      { n: 'Madeira', i: '🪵' },
    pedra:        { n: 'Pedra', i: '🪨' },
    fibra:        { n: 'Fibra', i: '🌿' },
    fruta:        { n: 'Frutas', i: '🫐', food: { fome: 14, sede: 6 } },
    carne_crua:   { n: 'Carne Crua', i: '🥩', food: { fome: 10, vida: -6 } },
    carne_assada: { n: 'Carne Assada', i: '🍖', food: { fome: 38, vida: 8 } },
    cristal:      { n: 'Cristal', i: '💎' },
    fogueira:     { n: 'Fogueira', i: '🔥', place: 'campfire', desc: 'Aquece, ilumina, cozinha e afasta criaturas. Alimente com madeira.' },
    parede:       { n: 'Parede', i: '🧱', place: 'wall', desc: 'Bloqueia a passagem de criaturas.' },
    bandagem:     { n: 'Bandagem', i: '🩹', heal: 30, desc: 'Recupera 30 de vida.' },
    sinalizador:  { n: 'Sinalizador', i: '📡', place: 'beacon', desc: 'Envia o sinal de resgate. Defenda-o enquanto carrega!' },
  };

  // Ferramentas/armas: não ocupam espaço, funcionam automaticamente.
  const TOOLS = {
    machado:  { n: 'Machado', i: '🪓', dmg: 12, desc: 'Corta árvores 3x mais rápido. Dano 12.' },
    picareta: { n: 'Picareta', i: '⛏️', dmg: 10, desc: 'Minera rochas 3x mais rápido e extrai cristais.' },
    lanca:    { n: 'Lança', i: '🔱', dmg: 25, desc: 'Arma de alcance. Dano 25.' },
    espada:   { n: 'Espada de Cristal', i: '🗡️', dmg: 45, desc: 'Arma poderosa. Dano 45.' },
  };

  const RECIPES = [
    { id: 'machado', req: { madeira: 3, pedra: 2 } },
    { id: 'picareta', req: { madeira: 3, pedra: 3 } },
    { id: 'fogueira', req: { madeira: 5, pedra: 3 } },
    { id: 'lanca', req: { madeira: 4, pedra: 2, fibra: 2 } },
    { id: 'parede', req: { madeira: 3 }, out: 2 },
    { id: 'bandagem', req: { fibra: 3 } },
    { id: 'carne_assada', req: { carne_crua: 1 }, fire: true },
    { id: 'espada', req: { madeira: 2, cristal: 4 } },
    { id: 'sinalizador', req: { madeira: 15, pedra: 20, cristal: 10, fibra: 5 } },
  ];

  const OBJ = {
    tree:     { solid: true, inset: 9, hp: 10, drop: 'madeira', respawn: [150, 260] },
    rock:     { solid: true, inset: 5, hp: 10, drop: 'pedra', respawn: [200, 320] },
    crystal:  { solid: true, inset: 7, hp: 6, drop: 'cristal', respawn: [300, 480] },
    bush:     { solid: false },
    wall:     { solid: true, inset: 0, hp: 6 },
    campfire: { solid: true, inset: 8 },
    beacon:   { solid: true, inset: 4 },
  };

  const MOBS = {
    rabbit:  { r: 10, hp: 16, speed: 45, flee: 150, hostile: false, name: 'Saltador' },
    crawler: { r: 13, hp: 50, speed: 88, dmg: 11, hostile: true, name: 'Rastejador' },
    brute:   { r: 18, hp: 130, speed: 62, dmg: 24, hostile: true, name: 'Bruto' },
  };

  const GOALS = [
    { t: 'Colete 5 madeiras e 3 pedras. Clique em árvores e rochas.', ok: () => countItem('madeira') >= 5 && countItem('pedra') >= 3 },
    { t: 'Abra a criação (C) e faça um Machado.', ok: () => S.tools.machado },
    { t: 'Colha frutas de um arbusto e coma (botão direito).', ok: () => S.flags.ate },
    { t: 'Beba água: chegue perto de um lago e aperte F.', ok: () => S.flags.drank },
    { t: 'Construa uma Fogueira antes do anoitecer.', ok: () => S.flags.fire },
    { t: 'Crie uma Picareta.', ok: () => S.tools.picareta },
    { t: 'Encontre a região rochosa e minere Cristais 💎.', ok: () => countItem('cristal') >= 3 || S.flags.beacon },
    { t: 'Reúna materiais e construa o Sinalizador 📡.', ok: () => S.flags.beacon },
    { t: 'Defenda o Sinalizador até o sinal carregar!', ok: () => false },
  ];

  // ================================================================
  // Utilidades
  // ================================================================
  const clamp = (v, a, b) => v < a ? a : v > b ? b : v;
  const lerp = (a, b, t) => a + (b - a) * t;
  const rand = (a, b) => a + Math.random() * (b - a);
  const dist = (ax, ay, bx, by) => Math.hypot(ax - bx, ay - by);
  const angDiff = (a, b) => { let d = a - b; while (d > Math.PI) d -= Math.PI * 2; while (d < -Math.PI) d += Math.PI * 2; return d; };

  function hash2(x, y, s) {
    let h = (Math.imul(x | 0, 374761393) + Math.imul(y | 0, 668265263) + Math.imul(s | 0, 982451653)) | 0;
    h = Math.imul(h ^ (h >>> 13), 1274126177);
    h ^= h >>> 16;
    return (h >>> 0) / 4294967296;
  }
  function vnoise(x, y, s) {
    const xi = Math.floor(x), yi = Math.floor(y), xf = x - xi, yf = y - yi;
    const u = xf * xf * (3 - 2 * xf), v = yf * yf * (3 - 2 * yf);
    const a = hash2(xi, yi, s), b = hash2(xi + 1, yi, s), c = hash2(xi, yi + 1, s), d = hash2(xi + 1, yi + 1, s);
    return a + (b - a) * u + (c - a) * v + (a - b - c + d) * u * v;
  }
  function fbm(x, y, s, oct) {
    let sum = 0, amp = 1, f = 1, norm = 0;
    for (let i = 0; i < oct; i++) { sum += vnoise(x * f, y * f, s + i * 131) * amp; norm += amp; amp *= 0.5; f *= 2; }
    return sum / norm;
  }
  function mulberry32(a) {
    return () => { a |= 0; a = (a + 0x6D2B79F5) | 0; let t = Math.imul(a ^ (a >>> 15), 1 | a); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296; };
  }

  // ================================================================
  // Estado
  // ================================================================
  let tiles, tileColor, objects, fires, explored, mapImg;
  let S;            // estado salvo da partida
  let player;
  let mobs = [], particles = [], floaters = [];
  let mode = 'title'; // title | play | over
  let paused = false;
  let time = 0;     // tempo de animação
  let camX = 0, camY = 0, shake = 0;
  let invDirty = true;
  let hudTimer = 0, saveTimer = 0, exploreTimer = 0, spawnRabbitT = 0, spawnHostT = 0, craftTimer = 0;
  let drinkCd = 0, useCd = 0;
  let lastNight = null;

  // ================================================================
  // DOM
  // ================================================================
  const $ = id => document.getElementById(id);
  const canvas = $('game'), ctx = canvas.getContext('2d');
  const lightCanvas = document.createElement('canvas'), lctx = lightCanvas.getContext('2d');
  const mini = $('minimap'), mctx = mini.getContext('2d');
  const mapCanvas = document.createElement('canvas'); mapCanvas.width = W; mapCanvas.height = H;
  const mapCtx = mapCanvas.getContext('2d');
  let cw = 0, ch = 0, dpr = 1;

  function resize() {
    dpr = Math.min(window.devicePixelRatio || 1, 2);
    cw = window.innerWidth; ch = window.innerHeight;
    canvas.width = Math.floor(cw * dpr); canvas.height = Math.floor(ch * dpr);
    lightCanvas.width = canvas.width; lightCanvas.height = canvas.height;
  }
  window.addEventListener('resize', resize);
  resize();

  // ================================================================
  // Som (WebAudio, sintetizado)
  // ================================================================
  let actx = null, muted = false;
  function beep(freq, dur, type = 'square', vol = 0.04, slide = 0, delay = 0) {
    if (muted) return;
    try {
      if (!actx) actx = new (window.AudioContext || window.webkitAudioContext)();
      if (actx.state === 'suspended') actx.resume();
      const t = actx.currentTime + delay;
      const o = actx.createOscillator(), g = actx.createGain();
      o.type = type;
      o.frequency.setValueAtTime(freq, t);
      if (slide) o.frequency.exponentialRampToValueAtTime(Math.max(30, freq + slide), t + dur);
      g.gain.setValueAtTime(vol, t);
      g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
      o.connect(g).connect(actx.destination);
      o.start(t); o.stop(t + dur + 0.02);
    } catch (e) { /* sem áudio */ }
  }
  const sfx = {
    wood: () => beep(140 + Math.random() * 30, 0.08, 'triangle', 0.08),
    stone: () => beep(320 + Math.random() * 60, 0.06, 'square', 0.03),
    crystal: () => { beep(900, 0.1, 'sine', 0.05); beep(1350, 0.12, 'sine', 0.03, 0, 0.04); },
    pickup: () => beep(660, 0.07, 'sine', 0.04, 200),
    swing: () => beep(220, 0.05, 'sine', 0.015, -80),
    hit: () => beep(180, 0.09, 'sawtooth', 0.04, -90),
    hurt: () => beep(140, 0.25, 'sawtooth', 0.07, -70),
    craft: () => { beep(520, 0.08, 'triangle', 0.05); beep(780, 0.12, 'triangle', 0.05, 0, 0.08); },
    eat: () => { beep(260, 0.07, 'square', 0.03); beep(220, 0.07, 'square', 0.03, 0, 0.09); },
    drink: () => beep(500, 0.18, 'sine', 0.05, -260),
    place: () => beep(200, 0.12, 'triangle', 0.07, 60),
    die: () => { beep(300, 0.5, 'sawtooth', 0.06, -250); },
    night: () => { beep(220, 0.6, 'sine', 0.05, -60); beep(165, 0.8, 'sine', 0.04, -40, 0.3); },
    day: () => { beep(523, 0.15, 'sine', 0.04); beep(659, 0.15, 'sine', 0.04, 0, 0.12); beep(784, 0.25, 'sine', 0.04, 0, 0.24); },
    win: () => { [523, 659, 784, 1047].forEach((f, i) => beep(f, 0.3, 'triangle', 0.06, 0, i * 0.15)); },
  };

  // ================================================================
  // Geração do mundo
  // ================================================================
  function genWorld(seed, withObjects) {
    tiles = new Uint8Array(W * H);
    tileColor = new Array(W * H);
    objects = new Map();
    fires = new Set();
    explored = new Uint8Array(W * H);
    mapImg = mapCtx.createImageData(W, H);

    for (let y = 0; y < H; y++) {
      for (let x = 0; x < W; x++) {
        const i = y * W + x;
        const nx = x / W - 0.5, ny = y / H - 0.5;
        const d = Math.sqrt(nx * nx + ny * ny) * 2;
        const e = fbm(x / 26, y / 26, seed, 5) - d * d * 0.62 + 0.15;
        const m = fbm(x / 22, y / 22, seed + 101, 3);
        const r = fbm(x / 14, y / 14, seed + 202, 3);
        const l = fbm(x / 9, y / 9, seed + 303, 3);
        let t;
        if (e < 0.30) t = DEEP;
        else if (e < 0.345) t = SHALLOW;
        else if (e < 0.385) t = SAND;
        else if (l > 0.68 && d < 0.85) t = l > 0.715 ? DEEP : SHALLOW;
        else if (r > 0.60) t = STONE;
        else if (m > 0.54) t = FOREST;
        else t = GRASS;
        tiles[i] = t;
        const v = (hash2(x, y, seed + 9) - 0.5) * 14;
        const c = TILE_RGB[t];
        tileColor[i] = `rgb(${c[0] + v | 0},${c[1] + v | 0},${c[2] + v | 0})`;
      }
    }

    if (!withObjects) return;
    const rng = mulberry32(seed ^ 0x9e3779b9);
    for (let i = 0; i < W * H; i++) {
      const t = tiles[i], p = rng();
      let type = null;
      if (t === FOREST) type = p < 0.34 ? 'tree' : p < 0.39 ? 'bush' : p < 0.40 ? 'rock' : null;
      else if (t === GRASS) type = p < 0.05 ? 'tree' : p < 0.09 ? 'bush' : p < 0.11 ? 'rock' : null;
      else if (t === STONE) type = p < 0.20 ? 'rock' : p < 0.25 ? 'crystal' : p < 0.26 ? 'tree' : null;
      else if (t === SAND) type = p < 0.015 ? 'rock' : null;
      if (type) setObj(i, makeObj(type));
    }
  }

  function makeObj(type) {
    const d = OBJ[type];
    const o = { type };
    if (d.hp) o.hp = d.hp;
    if (type === 'bush') o.fruit = true;
    if (type === 'campfire') o.fuel = 150;
    if (type === 'beacon') o.charge = 0;
    return o;
  }
  function setObj(i, o) {
    o.k = i;
    objects.set(i, o);
    if (o.type === 'campfire') fires.add(o);
    if (explored && explored[i]) paintMapPixel(i);
  }
  function delObj(i) {
    const o = objects.get(i);
    if (!o) return;
    objects.delete(i);
    if (o.type === 'campfire') fires.delete(o);
    if (explored[i]) paintMapPixel(i);
  }

  function findSpawn() {
    const cx = W / 2 | 0, cy = H / 2 | 0;
    for (let r = 0; r < 90; r++) {
      for (let a = 0; a < 64; a++) {
        const x = cx + Math.round(Math.cos(a / 64 * Math.PI * 2) * r);
        const y = cy + Math.round(Math.sin(a / 64 * Math.PI * 2) * r);
        if (x < 3 || y < 3 || x >= W - 3 || y >= H - 3) continue;
        if (tiles[y * W + x] === GRASS) {
          let ok = true;
          for (let dy = -1; dy <= 1; dy++) for (let dx = -1; dx <= 1; dx++) if (isWater(tiles[(y + dy) * W + x + dx])) ok = false;
          if (ok) return { x, y };
        }
      }
    }
    return { x: cx, y: cy };
  }

  // ================================================================
  // Minimapa e exploração
  // ================================================================
  const OBJ_MAP_RGB = { tree: [34, 80, 46], rock: [160, 158, 170], crystal: [94, 240, 255], bush: [70, 140, 70], wall: [150, 100, 55], campfire: [255, 150, 40], beacon: [255, 70, 90] };
  function paintMapPixel(i) {
    const o = objects.get(i);
    const c = o ? OBJ_MAP_RGB[o.type] : TILE_RGB[tiles[i]];
    const p = i * 4;
    mapImg.data[p] = c[0]; mapImg.data[p + 1] = c[1]; mapImg.data[p + 2] = c[2]; mapImg.data[p + 3] = 255;
  }
  function exploreAround() {
    const px = player.x / TS | 0, py = player.y / TS | 0, R = 11;
    for (let y = py - R; y <= py + R; y++) {
      if (y < 0 || y >= H) continue;
      for (let x = px - R; x <= px + R; x++) {
        if (x < 0 || x >= W) continue;
        if ((x - px) ** 2 + (y - py) ** 2 > R * R) continue;
        const i = y * W + x;
        if (!explored[i]) { explored[i] = 1; paintMapPixel(i); }
      }
    }
  }
  function drawMinimap() {
    mapCtx.putImageData(mapImg, 0, 0);
    mctx.imageSmoothingEnabled = false;
    mctx.fillStyle = '#06101e';
    mctx.fillRect(0, 0, 160, 160);
    // janela de 100x100 tiles centrada no jogador
    const view = 100;
    const ptx = player.x / TS, pty = player.y / TS;
    const sx = clamp(ptx - view / 2, 0, W - view), sy = clamp(pty - view / 2, 0, H - view);
    const sc = 160 / view;
    mctx.drawImage(mapCanvas, sx, sy, view, view, 0, 0, 160, 160);
    for (const f of fires) {
      if (f.fuel <= 0) continue;
      const fx = (f.k % W - sx + 0.5) * sc, fy = ((f.k / W | 0) - sy + 0.5) * sc;
      mctx.fillStyle = '#ffb347'; mctx.beginPath(); mctx.arc(fx, fy, 3, 0, 7); mctx.fill();
    }
    if (S.beaconK != null) {
      const bx = (S.beaconK % W - sx + 0.5) * sc, by = ((S.beaconK / W | 0) - sy + 0.5) * sc;
      mctx.fillStyle = (time * 2 | 0) % 2 ? '#ff5d6c' : '#fff'; mctx.fillRect(bx - 3, by - 3, 6, 6);
    }
    const x = (ptx - sx) * sc, y = (pty - sy) * sc;
    mctx.fillStyle = '#fff'; mctx.strokeStyle = '#000'; mctx.lineWidth = 1.5;
    mctx.beginPath(); mctx.arc(x, y, 3.5, 0, 7); mctx.fill(); mctx.stroke();
    mctx.strokeStyle = 'rgba(255,255,255,0.8)';
    mctx.beginPath(); mctx.moveTo(x, y); mctx.lineTo(x + Math.cos(player.face) * 8, y + Math.sin(player.face) * 8); mctx.stroke();
  }

  // ================================================================
  // Inventário
  // ================================================================
  const maxStack = () => 99;
  function countItem(id) { let c = 0; for (const s of S.inv) if (s && s.id === id) c += s.n; return c; }
  function canAdd(id, n) {
    let space = 0;
    for (const s of S.inv) { if (!s) space += maxStack(id); else if (s.id === id) space += maxStack(id) - s.n; }
    return space >= n;
  }
  function addItem(id, n) {
    const m = maxStack(id);
    for (const s of S.inv) { if (n <= 0) break; if (s && s.id === id && s.n < m) { const a = Math.min(m - s.n, n); s.n += a; n -= a; } }
    for (let i = 0; i < S.inv.length && n > 0; i++) if (!S.inv[i]) { const a = Math.min(m, n); S.inv[i] = { id, n: a }; n -= a; }
    invDirty = true;
    return n;
  }
  function removeItem(id, n) {
    for (let i = S.inv.length - 1; i >= 0 && n > 0; i--) {
      const s = S.inv[i];
      if (s && s.id === id) { const a = Math.min(s.n, n); s.n -= a; n -= a; if (s.n <= 0) S.inv[i] = null; }
    }
    invDirty = true;
  }
  function gain(id, n, x, y) {
    if (n <= 0) return;
    const left = addItem(id, n);
    const got = n - left;
    if (got > 0) floater(x, y, `+${got} ${ITEMS[id].n}`, '#d8ffe0');
    if (left > 0) toast('Inventário cheio! Descarte itens com Q.', 'warn');
    sfx.pickup();
  }

  // ================================================================
  // Feedback visual
  // ================================================================
  function toast(msg, cls = '') {
    const box = $('toasts');
    const el = document.createElement('div');
    el.className = 'toast ' + cls;
    el.textContent = msg;
    box.appendChild(el);
    while (box.children.length > 4) box.removeChild(box.firstChild);
    setTimeout(() => el.classList.add('out'), 2600);
    setTimeout(() => el.remove(), 3100);
  }
  function floater(x, y, text, color = '#fff') { floaters.push({ x, y, text, color, t: 1.3 }); }
  function burst(x, y, color, n = 8, spd = 90, size = 3) {
    for (let k = 0; k < n; k++) {
      const a = Math.random() * Math.PI * 2, s = rand(spd * 0.3, spd);
      particles.push({ x, y, vx: Math.cos(a) * s, vy: Math.sin(a) * s - 30, t: rand(0.35, 0.7), max: 0.7, color, size: rand(size * 0.6, size * 1.3) });
    }
  }

  // ================================================================
  // Tempo / ciclo dia-noite
  // ================================================================
  const hourNow = () => (8 + S.clock * 24 / DAY) % 24;
  const dayNow = () => Math.floor((S.clock * 24 / DAY + 2) / 24) + 1;
  function daylight(h) {
    if (h >= 7 && h < 18) return 1;
    if (h >= 5 && h < 7) return (h - 5) / 2;
    if (h >= 18 && h < 20) return 1 - (h - 18) / 2;
    return 0;
  }
  const isNight = () => daylight(hourNow()) < 0.35;

  // ================================================================
  // Colisão
  // ================================================================
  function solidInset(tx, ty) {
    if (tx < 0 || ty < 0 || tx >= W || ty >= H) return 0;
    const i = ty * W + tx;
    if (tiles[i] === DEEP) return 0;
    const o = objects.get(i);
    if (o && OBJ[o.type].solid) return OBJ[o.type].inset;
    return -1;
  }
  function hitsSolid(x, y, r) {
    const x0 = Math.floor((x - r) / TS), x1 = Math.floor((x + r) / TS);
    const y0 = Math.floor((y - r) / TS), y1 = Math.floor((y + r) / TS);
    for (let ty = y0; ty <= y1; ty++) for (let tx = x0; tx <= x1; tx++) {
      const ins = solidInset(tx, ty);
      if (ins < 0) continue;
      const cx = clamp(x, tx * TS + ins, (tx + 1) * TS - ins), cy = clamp(y, ty * TS + ins, (ty + 1) * TS - ins);
      if ((x - cx) ** 2 + (y - cy) ** 2 < r * r) return true;
    }
    return false;
  }
  function moveEnt(e, dx, dy) {
    if (dx && !hitsSolid(e.x + dx, e.y, e.r)) e.x += dx;
    if (dy && !hitsSolid(e.x, e.y + dy, e.r)) e.y += dy;
  }
  const tileAt = (x, y) => {
    const tx = Math.floor(x / TS), ty = Math.floor(y / TS);
    if (tx < 0 || ty < 0 || tx >= W || ty >= H) return DEEP;
    return tiles[ty * W + tx];
  };
  function walkable(tx, ty) {
    if (tx < 1 || ty < 1 || tx >= W - 1 || ty >= H - 1) return false;
    const i = ty * W + tx;
    if (isWater(tiles[i])) return false;
    const o = objects.get(i);
    return !(o && OBJ[o.type].solid);
  }
  function nearFire(x, y, rad) {
    for (const f of fires) {
      if (f.fuel <= 0) continue;
      const fx = (f.k % W) * TS + TS / 2, fy = (f.k / W | 0) * TS + TS / 2;
      if (dist(x, y, fx, fy) < rad) return f;
    }
    return null;
  }
  function nearWater(x, y, rad) {
    const r = Math.ceil(rad / TS);
    const tx = Math.floor(x / TS), ty = Math.floor(y / TS);
    for (let yy = ty - r; yy <= ty + r; yy++) for (let xx = tx - r; xx <= tx + r; xx++) {
      if (xx < 0 || yy < 0 || xx >= W || yy >= H) continue;
      if (!isWater(tiles[yy * W + xx])) continue;
      const cx = clamp(x, xx * TS, xx * TS + TS), cy = clamp(y, yy * TS, yy * TS + TS);
      if (dist(x, y, cx, cy) <= rad) return true;
    }
    return false;
  }

  // ================================================================
  // Novo jogo / salvar / carregar
  // ================================================================
  function newState(seed) {
    return {
      seed, clock: 0,
      inv: new Array(SLOTS).fill(null), sel: 0,
      tools: { machado: false, picareta: false, lanca: false, espada: false },
      respawns: [], kills: 0, crafted: 0, goal: 0,
      flags: {}, beaconK: null, warnDay: 0,
    };
  }
  function makePlayer(x, y) {
    return { x, y, r: 12, face: 0, vida: 100, fome: 100, sede: 100, calor: 100, energia: 100, swing: 0, atkCd: 0, hurt: 0, kx: 0, ky: 0, moving: false, cause: '' };
  }

  function startNew() {
    const seed = (Math.random() * 1e9) | 0;
    genWorld(seed, true);
    S = newState(seed);
    const sp = findSpawn();
    for (let dy = -2; dy <= 2; dy++) for (let dx = -2; dx <= 2; dx++) delObj((sp.y + dy) * W + sp.x + dx);
    player = makePlayer(sp.x * TS + TS / 2, sp.y * TS + TS / 2);
    beginPlay();
    toast('Sua nave caiu em Planora. Sobreviva!', 'good');
    setTimeout(() => toast('Dica: segure o clique esquerdo em uma árvore para coletar madeira.'), 2500);
  }

  function beginPlay() {
    mobs = []; particles = []; floaters = [];
    mode = 'play'; paused = false;
    lastNight = isNight();
    invDirty = true;
    exploreAround();
    show('hud'); hide('menu'); hide('over'); hide('pause'); hide('help'); hide('craft');
    updateHud(true);
  }

  function encodeExplored() {
    // RLE: contagens alternadas começando com 0s
    const out = []; let cur = 0, run = 0;
    for (let i = 0; i < explored.length; i++) {
      if (explored[i] === cur) run++; else { out.push(run); cur = explored[i]; run = 1; }
    }
    out.push(run);
    return out.join(',');
  }
  function decodeExplored(str) {
    const parts = str.split(',').map(Number);
    let i = 0, cur = 0;
    for (const n of parts) { for (let k = 0; k < n && i < explored.length; k++) explored[i++] = cur; cur ^= 1; }
  }

  function save() {
    if (mode !== 'play') return;
    try {
      const objs = [];
      for (const [k, o] of objects) objs.push([k, o.type, o.hp || 0, o.fruit ? 1 : 0, Math.round(o.fuel || 0), +(o.charge || 0).toFixed(4)]);
      const p = player;
      const data = {
        v: 1, S: { ...S },
        player: { x: p.x, y: p.y, vida: p.vida, fome: p.fome, sede: p.sede, calor: p.calor, energia: p.energia },
        objs, explored: encodeExplored(),
      };
      localStorage.setItem(SAVE_KEY, JSON.stringify(data));
    } catch (e) { /* armazenamento indisponível */ }
  }
  function hasSave() { try { return !!localStorage.getItem(SAVE_KEY); } catch (e) { return false; } }
  function clearSave() { try { localStorage.removeItem(SAVE_KEY); } catch (e) { /* ignore */ } }
  function load() {
    let data;
    try { data = JSON.parse(localStorage.getItem(SAVE_KEY)); } catch (e) { return false; }
    if (!data || data.v !== 1) return false;
    S = Object.assign(newState(data.S.seed), data.S);
    genWorld(S.seed, false);
    for (const [k, type, hp, fruit, fuel, charge] of data.objs) {
      const o = { type };
      if (hp) o.hp = hp;
      if (type === 'bush') o.fruit = !!fruit;
      if (type === 'campfire') o.fuel = fuel;
      if (type === 'beacon') o.charge = charge;
      setObj(k, o);
    }
    decodeExplored(data.explored || '');
    for (let i = 0; i < W * H; i++) if (explored[i]) paintMapPixel(i);
    player = makePlayer(data.player.x, data.player.y);
    Object.assign(player, data.player);
    beginPlay();
    toast(`Bem-vindo de volta! Dia ${dayNow()}.`, 'good');
    return true;
  }

  // ================================================================
  // Entrada
  // ================================================================
  const keys = {};
  let mouseX = 0, mouseY = 0, mouseDown = false;
  const mouseWorld = () => ({ x: mouseX + camX, y: mouseY + camY });

  window.addEventListener('keydown', e => {
    if (mode !== 'play') return;
    keys[e.code] = true;
    if (e.code === 'Escape') {
      if (!$('help').classList.contains('hidden')) { hide('help'); return; }
      if (!$('craft').classList.contains('hidden')) { hide('craft'); return; }
      togglePause();
      return;
    }
    if (paused) return;
    if (e.code === 'KeyC' || e.code === 'Tab') { e.preventDefault(); toggleCraft(); }
    else if (e.code === 'KeyF') drink(true);
    else if (e.code === 'KeyE') useSelected();
    else if (e.code === 'KeyQ') discard(e.shiftKey);
    else if (e.code === 'KeyH') { show('help'); }
    else if (e.code === 'KeyM') toggleMute();
    else if (/^Digit[0-9]$/.test(e.code)) {
      const n = +e.code.slice(5);
      selectSlot(n === 0 ? 9 : n - 1);
    } else if (e.code === 'Minus') selectSlot(10);
    else if (e.code === 'Equal') selectSlot(11);
  });
  window.addEventListener('keyup', e => { keys[e.code] = false; });
  window.addEventListener('blur', () => { for (const k in keys) keys[k] = false; mouseDown = false; });
  canvas.addEventListener('mousemove', e => { mouseX = e.clientX; mouseY = e.clientY; });
  canvas.addEventListener('mousedown', e => {
    mouseX = e.clientX; mouseY = e.clientY;
    if (mode !== 'play' || paused) return;
    if (e.button === 0) mouseDown = true;
    if (e.button === 2) useSelected();
  });
  window.addEventListener('mouseup', e => { if (e.button === 0) mouseDown = false; });
  canvas.addEventListener('contextmenu', e => e.preventDefault());
  canvas.addEventListener('wheel', e => {
    if (mode !== 'play') return;
    e.preventDefault();
    selectSlot((S.sel + (e.deltaY > 0 ? 1 : -1) + SLOTS) % SLOTS);
  }, { passive: false });

  function selectSlot(i) { S.sel = i; invDirty = true; }

  // ================================================================
  // Ações do jogador
  // ================================================================
  function bestWeapon() {
    if (S.tools.espada) return 'espada';
    if (S.tools.lanca) return 'lanca';
    if (S.tools.machado) return 'machado';
    if (S.tools.picareta) return 'picareta';
    return null;
  }
  function gatherPower(type) {
    if (type === 'tree') return S.tools.machado ? 3 : 1;
    if (type === 'rock') return S.tools.picareta ? 3 : 1;
    if (type === 'crystal') return S.tools.picareta ? 2 : 0;
    if (type === 'wall') return S.tools.machado ? 3 : 1;
    return 0;
  }

  function attack() {
    player.swing = 1;
    player.atkCd = player.energia < 5 ? 0.6 : 0.36;
    player.energia = Math.max(0, player.energia - 2);
    const ang = player.face;
    const w = bestWeapon();
    const dmg = w ? TOOLS[w].dmg : 6;
    const range = w === 'lanca' ? 74 : 58;
    let hit = false;
    for (const m of mobs) {
      const d = dist(player.x, player.y, m.x, m.y);
      if (d > range + m.r) continue;
      if (Math.abs(angDiff(Math.atan2(m.y - player.y, m.x - player.x), ang)) > 1.15 && d > m.r + player.r + 4) continue;
      damageMob(m, dmg, ang);
      hit = true;
    }
    player.swingIcon = w ? TOOLS[w].i : null;
    if (hit) { sfx.hit(); return; }

    // objeto alvo: sob o mouse (se no alcance) ou à frente do jogador
    const mw = mouseWorld();
    let tx = Math.floor(mw.x / TS), ty = Math.floor(mw.y / TS);
    let o = objects.get(ty * W + tx);
    if (!o || dist(player.x, player.y, tx * TS + TS / 2, ty * TS + TS / 2) > REACH) {
      tx = Math.floor((player.x + Math.cos(ang) * 30) / TS); ty = Math.floor((player.y + Math.sin(ang) * 30) / TS);
      o = objects.get(ty * W + tx);
    }
    if (o) hitObject(o, tx, ty);
    else sfx.swing();
  }

  function hitObject(o, tx, ty) {
    const cx = tx * TS + TS / 2, cy = ty * TS + TS / 2;
    const i = ty * W + tx;
    if (o.type === 'bush') {
      if (o.fruit) {
        o.fruit = false;
        gain('fruta', 2, cx, cy - 10);
        gain('fibra', 2, cx, cy + 6);
        burst(cx, cy, '#e0457b', 6, 60);
        S.respawns.push({ k: i, type: 'bush', t: rand(70, 110) });
      } else {
        burst(cx, cy, '#3d8a46', 4, 40);
        toast('Este arbusto ainda não tem frutas.');
      }
      return;
    }
    if (o.type === 'campfire') { toast('Segure madeira e use o botão direito para alimentar a fogueira.'); return; }
    if (o.type === 'beacon') { toast('O sinalizador está transmitindo. Proteja-o!'); return; }
    const pw = gatherPower(o.type);
    o.shake = 0.18;
    if (pw <= 0) { toast('Você precisa de uma Picareta para minerar cristais.', 'warn'); sfx.stone(); return; }
    const amt = Math.min(pw, o.hp);
    o.hp -= pw;
    if (o.type === 'tree') { sfx.wood(); burst(cx, cy - 6, '#7a5230', 5, 70); burst(cx, cy - 14, '#3f8a4c', 4, 60); gain('madeira', amt, cx, cy - 16); }
    else if (o.type === 'rock') { sfx.stone(); burst(cx, cy, '#a7a4b3', 6, 80); gain('pedra', amt, cx, cy - 16); }
    else if (o.type === 'crystal') { sfx.crystal(); burst(cx, cy, '#5ef0ff', 8, 90); gain('cristal', amt, cx, cy - 16); }
    else if (o.type === 'wall') { sfx.wood(); burst(cx, cy, '#8a5a32', 5, 60); }
    if (o.hp <= 0) {
      delObj(i);
      if (o.type === 'wall') gain('parede', 1, cx, cy);
      else {
        const r = OBJ[o.type].respawn;
        S.respawns.push({ k: i, type: o.type, t: rand(r[0], r[1]) });
        if (o.type === 'tree' && Math.random() < 0.35) gain('fibra', 1, cx, cy);
      }
    }
  }

  function damageMob(m, dmg, ang) {
    m.hp -= dmg;
    m.hurt = 0.2;
    m.kx = Math.cos(ang) * 260; m.ky = Math.sin(ang) * 260;
    burst(m.x, m.y, m.kind === 'rabbit' ? '#c43c3c' : '#b15cff', 6, 90);
    floater(m.x, m.y - m.r - 6, `-${dmg}`, '#ffd0d0');
    if (m.kind === 'rabbit') m.panic = 4;
    if (m.hp <= 0) killMob(m);
  }
  function killMob(m) {
    m.dead = true;
    S.kills++;
    burst(m.x, m.y, m.kind === 'rabbit' ? '#e9dcc9' : '#6b3d8f', 14, 130, 4);
    if (m.kind === 'rabbit') gain('carne_crua', 2, m.x, m.y - 10);
    if (m.kind === 'crawler') { if (Math.random() < 0.6) gain('cristal', 1, m.x, m.y - 10); gain('fibra', 1, m.x, m.y + 4); }
    if (m.kind === 'brute') { gain('cristal', 2, m.x, m.y - 10); gain('carne_crua', 2, m.x, m.y + 4); }
  }

  function hurtPlayer(dmg, fx, fy, cause) {
    player.vida -= dmg;
    player.hurt = 0.35;
    player.cause = cause;
    const a = Math.atan2(player.y - fy, player.x - fx);
    player.kx = Math.cos(a) * 280; player.ky = Math.sin(a) * 280;
    shake = 8;
    sfx.hurt();
    burst(player.x, player.y, '#ff4d5e', 8, 100);
    floater(player.x, player.y - 24, `-${dmg}`, '#ff8a95');
  }

  function drink(fromKey) {
    if (drinkCd > 0) return true;
    if (!nearWater(player.x, player.y, 46)) { if (fromKey) toast('Chegue mais perto da água para beber.'); return false; }
    if (player.sede >= 99.5) { toast('Você não está com sede.'); return true; }
    player.sede = Math.min(100, player.sede + 25);
    S.flags.drank = true;
    drinkCd = 0.45;
    sfx.drink();
    burst(player.x + Math.cos(player.face) * 16, player.y + Math.sin(player.face) * 16, '#7fd0ff', 6, 50, 2.5);
    floater(player.x, player.y - 24, '+25 💧', '#a6e4ff');
    return true;
  }

  function useSelected() {
    if (useCd > 0) return;
    useCd = 0.2;
    const s = S.inv[S.sel];
    const mw = mouseWorld();
    const tx = Math.floor(mw.x / TS), ty = Math.floor(mw.y / TS), i = ty * W + tx;
    const inReach = dist(player.x, player.y, tx * TS + TS / 2, ty * TS + TS / 2) <= REACH + 12;
    const target = inReach ? objects.get(i) : null;

    if (target && target.type === 'campfire' && s && s.id === 'madeira') {
      if (target.fuel >= 400) { toast('A fogueira já está cheia.'); return; }
      target.fuel = Math.min(400, Math.max(0, target.fuel) + 60);
      removeItem('madeira', 1);
      sfx.place();
      burst(tx * TS + 16, ty * TS + 16, '#ffb347', 10, 80);
      floater(tx * TS + 16, ty * TS, '+60s 🔥', '#ffd29a');
      return;
    }
    if (!s) { if (!drink(false)) toast('Selecione um item na barra (1–0) para usá-lo.'); return; }
    const it = ITEMS[s.id];
    if (it.food) {
      const f = it.food;
      if (player.fome >= 99 && !(f.vida > 0 && player.vida < 100)) { toast('Você está satisfeito.'); return; }
      player.fome = Math.min(100, player.fome + (f.fome || 0));
      player.sede = Math.min(100, player.sede + (f.sede || 0));
      if (f.vida) {
        if (f.vida < 0) { player.vida += f.vida; player.cause = 'comida crua'; floater(player.x, player.y - 30, 'Eca! Carne crua…', '#ffb0b0'); }
        else player.vida = Math.min(100, player.vida + f.vida);
      }
      removeItem(s.id, 1);
      S.flags.ate = true;
      sfx.eat();
      floater(player.x, player.y - 24, `+${f.fome} 🍗`, '#ffd29a');
      return;
    }
    if (it.heal) {
      if (player.vida >= 100) { toast('Sua vida está cheia.'); return; }
      player.vida = Math.min(100, player.vida + it.heal);
      removeItem(s.id, 1);
      sfx.eat();
      floater(player.x, player.y - 24, `+${it.heal} ❤️`, '#ffb0c0');
      return;
    }
    if (it.place) { place(s.id, it.place, tx, ty, inReach); return; }
    if (!drink(false)) toast(`${it.n}: material de criação. Abra a criação com C.`);
  }

  function place(itemId, type, tx, ty, inReach) {
    if (!inReach) { toast('Muito longe. Aponte para um local próximo.'); return; }
    if (!canPlace(tx, ty)) { toast('Não é possível construir aqui.', 'warn'); return; }
    if (type === 'beacon' && S.beaconK != null) { toast('Você já construiu um sinalizador.'); return; }
    const i = ty * W + tx;
    const o = makeObj(type);
    setObj(i, o);
    removeItem(itemId, 1);
    sfx.place();
    burst(tx * TS + 16, ty * TS + 16, '#d8c08a', 8, 70);
    if (type === 'campfire') { S.flags.fire = true; toast('Fogueira acesa! Ela queima por um tempo: alimente-a com madeira.', 'good'); }
    if (type === 'beacon') {
      S.flags.beacon = true; S.beaconK = i;
      toast('Sinalizador ativado! Defenda-o até o sinal carregar.', 'bad');
      sfx.night();
    }
  }
  function canPlace(tx, ty) {
    if (tx < 1 || ty < 1 || tx >= W - 1 || ty >= H - 1) return false;
    const i = ty * W + tx;
    if (isWater(tiles[i]) || objects.has(i)) return false;
    const x0 = tx * TS, y0 = ty * TS;
    const overlaps = e => {
      const cx = clamp(e.x, x0, x0 + TS), cy = clamp(e.y, y0, y0 + TS);
      return (e.x - cx) ** 2 + (e.y - cy) ** 2 < e.r * e.r;
    };
    if (overlaps(player)) return false;
    for (const m of mobs) if (overlaps(m)) return false;
    return true;
  }

  function discard(all) {
    const s = S.inv[S.sel];
    if (!s) return;
    const n = all ? s.n : 1;
    removeItem(s.id, n);
    toast(`Descartou ${n} ${ITEMS[s.id].n}.`);
  }

  // ================================================================
  // Criação
  // ================================================================
  function recipeInfo(r) {
    const isTool = !!TOOLS[r.id];
    const def = isTool ? TOOLS[r.id] : ITEMS[r.id];
    const owned = isTool && S.tools[r.id];
    const fireOk = !r.fire || !!nearFire(player.x, player.y, 120);
    let hasAll = true;
    for (const k in r.req) if (countItem(k) < r.req[k]) hasAll = false;
    return { def, isTool, owned, fireOk, hasAll, can: hasAll && fireOk && !owned };
  }
  function craft(r) {
    const info = recipeInfo(r);
    if (!info.can) return;
    const out = r.out || 1;
    if (!info.isTool) {
      // espaço livre após remover os ingredientes?
      const backup = S.inv.map(s => s && { ...s });
      for (const k in r.req) removeItem(k, r.req[k]);
      if (!canAdd(r.id, out)) { S.inv = backup; invDirty = true; toast('Inventário cheio!', 'warn'); return; }
      addItem(r.id, out);
    } else {
      for (const k in r.req) removeItem(k, r.req[k]);
      S.tools[r.id] = true;
      invDirty = true;
    }
    S.crafted++;
    sfx.craft();
    toast(`Criado: ${info.def.i} ${info.def.n}${out > 1 ? ' x' + out : ''}`, 'good');
    renderCraft();
  }
  function toggleCraft() {
    const el = $('craft');
    if (el.classList.contains('hidden')) { show('craft'); renderCraft(); } else hide('craft');
  }
  // Os cartões são criados uma vez e depois apenas atualizados, para que
  // cliques não se percam quando o painel é atualizado.
  let craftCards = null;
  function buildCraft() {
    const box = $('recipes');
    box.innerHTML = '';
    craftCards = RECIPES.map(r => {
      const isTool = !!TOOLS[r.id];
      const def = isTool ? TOOLS[r.id] : ITEMS[r.id];
      const desc = def.desc || (def.food ? `Alimento: +${def.food.fome} fome${def.food.vida > 0 ? `, +${def.food.vida} vida` : ''}.` : '');
      const card = document.createElement('div');
      card.className = 'recipe';
      card.innerHTML = `<div class="top"><div class="big">${def.i}</div><div><div class="name">${def.n}</div><div class="desc">${desc}</div></div></div>
        <div class="reqs"></div><button></button>`;
      const btn = card.querySelector('button');
      btn.addEventListener('click', () => craft(r));
      box.appendChild(card);
      return { r, card, reqs: card.querySelector('.reqs'), btn };
    });
  }
  function renderCraft() {
    if (!craftCards) buildCraft();
    for (const c of craftCards) {
      const r = c.r, info = recipeInfo(r);
      c.card.classList.toggle('can', info.can);
      const reqs = Object.keys(r.req).map(k => {
        const have = countItem(k), need = r.req[k];
        return `<span class="chip ${have >= need ? 'ok' : 'no'}">${ITEMS[k].i} ${have}/${need}</span>`;
      }).join('') + (r.fire ? `<span class="chip ${info.fireOk ? 'ok' : 'no'}">🔥 perto de fogueira</span>` : '');
      if (c.reqs.innerHTML !== reqs) c.reqs.innerHTML = reqs;
      const label = info.owned ? 'Já possui' : info.can ? `Criar${r.out > 1 ? ' x' + r.out : ''}` : 'Faltam materiais';
      if (c.btn.textContent !== label) c.btn.textContent = label;
      c.btn.disabled = !info.can;
    }
  }

  // ================================================================
  // Criaturas
  // ================================================================
  function spawnMob(kind, x, y) {
    const d = MOBS[kind];
    mobs.push({ kind, x, y, r: d.r, hp: d.hp, maxHp: d.hp, hurt: 0, kx: 0, ky: 0, atkCd: 0, wanderA: Math.random() * 7, wanderT: 0, idle: false, fade: 1, panic: 0, anim: Math.random() * 10, dead: false });
  }
  function findSpawnPoint(minD, maxD, ok) {
    for (let tries = 0; tries < 12; tries++) {
      const a = Math.random() * Math.PI * 2, d = rand(minD, maxD);
      const x = player.x + Math.cos(a) * d, y = player.y + Math.sin(a) * d;
      const tx = Math.floor(x / TS), ty = Math.floor(y / TS);
      if (!walkable(tx, ty)) continue;
      if (ok && !ok(tiles[ty * W + tx], x, y)) continue;
      return { x: tx * TS + TS / 2, y: ty * TS + TS / 2 };
    }
    return null;
  }

  function updateSpawns(dt) {
    const rabbits = mobs.filter(m => m.kind === 'rabbit').length;
    const hostiles = mobs.length - rabbits;
    spawnRabbitT -= dt;
    if (spawnRabbitT <= 0) {
      spawnRabbitT = 2;
      if (rabbits < 10) {
        const p = findSpawnPoint(420, 900, t => t === GRASS || t === FOREST);
        if (p) spawnMob('rabbit', p.x, p.y);
      }
    }
    const beaconOn = S.beaconK != null;
    spawnHostT -= dt;
    if (spawnHostT <= 0) {
      spawnHostT = beaconOn ? 2.2 : 3.2;
      const day = dayNow();
      const cap = Math.min(3 + Math.floor(day * 1.5), 14) + (beaconOn ? 6 : 0);
      if ((isNight() || beaconOn) && hostiles < cap) {
        const p = findSpawnPoint(520, 760, (t, x, y) => !nearFire(x, y, 260));
        if (p) spawnMob(day >= 3 && Math.random() < 0.22 + day * 0.02 ? 'brute' : 'crawler', p.x, p.y);
      }
    }
  }

  function updateMobs(dt) {
    const night = isNight();
    const beaconOn = S.beaconK != null;
    for (const m of mobs) {
      const def = MOBS[m.kind];
      m.hurt -= dt; m.atkCd -= dt; m.wanderT -= dt; m.panic -= dt;
      m.anim += dt;
      const dx = player.x - m.x, dy = player.y - m.y, d = Math.hypot(dx, dy) || 1;
      let vx = 0, vy = 0, spd = def.speed;

      if (!def.hostile) {
        if (d < def.flee || m.panic > 0) { vx = -dx / d; vy = -dy / d; spd = 150; }
        else {
          if (m.wanderT <= 0) { m.wanderT = rand(1, 3.5); m.idle = Math.random() < 0.4; m.wanderA = Math.random() * Math.PI * 2; }
          if (!m.idle) { vx = Math.cos(m.wanderA); vy = Math.sin(m.wanderA); }
        }
      } else {
        if (!night && !beaconOn) {
          m.fade -= dt * 0.35;
          if (m.fade <= 0) { m.dead = true; burst(m.x, m.y, '#6b3d8f', 10, 60); continue; }
        }
        const fire = nearFire(m.x, m.y, 170);
        if (fire) {
          const fx = (fire.k % W) * TS + 16, fy = (fire.k / W | 0) * TS + 16;
          const fd = dist(m.x, m.y, fx, fy) || 1;
          vx = (m.x - fx) / fd; vy = (m.y - fy) / fd;
        } else if (d < 460) {
          const contact = m.r + player.r + 4;
          if (d > contact) { vx = dx / d; vy = dy / d; }
          else if (m.atkCd <= 0) { m.atkCd = 1.1; hurtPlayer(def.dmg, m.x, m.y, m.kind === 'brute' ? 'um Bruto' : 'um Rastejador'); }
        } else {
          if (m.wanderT <= 0) { m.wanderT = rand(1.5, 4); m.wanderA = Math.random() * Math.PI * 2; }
          vx = Math.cos(m.wanderA) * 0.5; vy = Math.sin(m.wanderA) * 0.5;
        }
      }
      if (vx || vy) m.dir = Math.atan2(vy, vx);
      m.moving = !!(vx || vy);
      if (isWater(tileAt(m.x, m.y))) spd *= 0.6;
      const k = Math.min(1, dt * 7);
      m.kx -= m.kx * k; m.ky -= m.ky * k;
      const ox = m.x, oy = m.y;
      moveEnt(m, (vx * spd + m.kx) * dt, (vy * spd + m.ky) * dt);
      // se travou contra um obstáculo, tenta outra direção de passeio
      if (m.moving && Math.abs(m.x - ox) + Math.abs(m.y - oy) < 0.01) { m.wanderA = Math.random() * Math.PI * 2; m.wanderT = 0.8; }
      if (d > (def.hostile ? 1500 : 1300)) m.dead = true;
    }
    mobs = mobs.filter(m => !m.dead);
  }

  // ================================================================
  // Atualização principal
  // ================================================================
  function update(dt) {
    time += dt;
    updateFx(dt);
    if (mode !== 'play' || paused) return;

    S.clock += dt;
    const p = player;
    p.atkCd -= dt; p.hurt -= dt; drinkCd -= dt; useCd -= dt;
    if (p.swing > 0) p.swing = Math.max(0, p.swing - dt * 4.5);

    // movimento
    let mx = (keys.KeyD || keys.ArrowRight ? 1 : 0) - (keys.KeyA || keys.ArrowLeft ? 1 : 0);
    let my = (keys.KeyS || keys.ArrowDown ? 1 : 0) - (keys.KeyW || keys.ArrowUp ? 1 : 0);
    const ml = Math.hypot(mx, my);
    p.moving = ml > 0;
    if (ml) { mx /= ml; my /= ml; }
    const sprint = (keys.ShiftLeft || keys.ShiftRight) && p.moving && p.energia > 1;
    let spd = sprint ? 195 : 125;
    if (isWater(tileAt(p.x, p.y))) spd *= 0.55;
    if (sprint) p.energia = Math.max(0, p.energia - 22 * dt);
    else p.energia = Math.min(100, p.energia + (p.moving ? 9 : 16) * dt);
    const k = Math.min(1, dt * 8);
    p.kx -= p.kx * k; p.ky -= p.ky * k;
    moveEnt(p, (mx * spd + p.kx) * dt, (my * spd + p.ky) * dt);
    if (p.moving) p.walk = (p.walk || 0) + dt * (sprint ? 14 : 10);

    const mw = mouseWorld();
    p.face = Math.atan2(mw.y - p.y, mw.x - p.x);
    if (mouseDown && p.atkCd <= 0) attack();

    // necessidades
    const mul = sprint ? 1.7 : 1;
    p.fome = Math.max(0, p.fome - 0.30 * mul * dt);
    p.sede = Math.max(0, p.sede - 0.42 * mul * dt);
    const warm = nearFire(p.x, p.y, 150);
    if (warm) p.calor = Math.min(100, p.calor + 7 * dt);
    else if (isNight()) p.calor = Math.max(0, p.calor - 1.25 * dt);
    else p.calor = Math.min(100, p.calor + 1.6 * dt);
    if (p.fome <= 0) { p.vida -= 1.4 * dt; p.cause = 'fome'; }
    if (p.sede <= 0) { p.vida -= 1.8 * dt; p.cause = 'sede'; }
    if (p.calor <= 0) { p.vida -= 1.6 * dt; p.cause = 'frio'; }
    if (p.fome > 55 && p.sede > 55 && p.calor > 30) p.vida = Math.min(100, p.vida + 0.55 * dt);

    // fogueiras
    for (const f of fires) {
      if (f.fuel > 0) { f.fuel -= dt; if (f.fuel <= 0) { f.fuel = 0; if (dist(p.x, p.y, (f.k % W) * TS, (f.k / W | 0) * TS) < 600) toast('Uma fogueira se apagou!', 'warn'); } }
    }

    // sinalizador
    if (S.beaconK != null) {
      const b = objects.get(S.beaconK);
      if (b) {
        b.charge = Math.min(1, b.charge + dt / 120);
        if (b.charge >= 1) { win(); return; }
      }
    }

    // renascimento de recursos
    for (const r of S.respawns) {
      r.t -= dt;
      if (r.t > 0) continue;
      if (r.type === 'bush') {
        const o = objects.get(r.k);
        if (o && o.type === 'bush') o.fruit = true;
        r.done = true;
        continue;
      }
      const tx = r.k % W, ty = r.k / W | 0;
      if (objects.has(r.k) || isWater(tiles[r.k])) { r.done = true; continue; }
      if (dist(p.x, p.y, tx * TS + 16, ty * TS + 16) < 60) { r.t = 15; continue; }
      setObj(r.k, makeObj(r.type));
      r.done = true;
    }
    S.respawns = S.respawns.filter(r => !r.done);

    updateSpawns(dt);
    updateMobs(dt);

    // eventos do ciclo
    const night = isNight();
    const h = hourNow();
    if (night !== lastNight) {
      if (night) { toast('A noite chegou… criaturas rondam. Fique perto do fogo!', 'bad'); sfx.night(); }
      else { toast(`Amanheceu! Dia ${dayNow()}.`, 'good'); sfx.day(); }
      lastNight = night;
    }
    if (h >= 16.5 && h < 18 && S.warnDay !== dayNow()) {
      S.warnDay = dayNow();
      toast('O sol está se pondo. Prepare uma fogueira!', 'warn');
    }

    // objetivos
    while (S.goal < GOALS.length - 1 && GOALS[S.goal].ok()) {
      S.goal++;
      toast('✔ Objetivo concluído!', 'good');
    }

    exploreTimer -= dt;
    if (exploreTimer <= 0) { exploreTimer = 0.25; exploreAround(); drawMinimap(); }
    saveTimer -= dt;
    if (saveTimer <= 0) { saveTimer = 20; save(); }
    craftTimer -= dt;
    if (craftTimer <= 0 && !$('craft').classList.contains('hidden')) { craftTimer = 0.5; renderCraft(); }
    if (invDirty && !$('craft').classList.contains('hidden')) renderCraft();
    hudTimer -= dt;
    if (hudTimer <= 0 || invDirty) { hudTimer = 0.1; updateHud(); }

    if (p.vida <= 0) gameOver();
  }

  function updateFx(dt) {
    for (const q of particles) { q.t -= dt; q.x += q.vx * dt; q.y += q.vy * dt; q.vy += 220 * dt; q.vx *= 0.96; }
    particles = particles.filter(q => q.t > 0);
    for (const f of floaters) { f.t -= dt; f.y -= 28 * dt; }
    floaters = floaters.filter(f => f.t > 0);
    for (const o of objects ? objects.values() : []) if (o.shake > 0) o.shake -= dt;
    shake = Math.max(0, shake - dt * 30);
  }

  // ================================================================
  // HUD
  // ================================================================
  const statEls = {};
  document.querySelectorAll('.stat').forEach(el => { statEls[el.dataset.k] = { el, fill: el.querySelector('.fill'), val: el.querySelector('.val') }; });

  function updateHud() {
    const p = player;
    for (const k in statEls) {
      const v = clamp(p[k], 0, 100);
      statEls[k].fill.style.width = v + '%';
      statEls[k].val.textContent = Math.ceil(v);
      statEls[k].el.classList.toggle('low', v < 20 && k !== 'energia');
    }
    const h = hourNow();
    const hh = String(Math.floor(h)).padStart(2, '0'), mm = String(Math.floor((h % 1) * 60 / 10) * 10).padStart(2, '0');
    $('clock').textContent = `${isNight() ? '🌙' : '☀️'} Dia ${dayNow()} · ${hh}:${mm}`;
    $('goaltext').textContent = GOALS[S.goal].t;

    const b = S.beaconK != null ? objects.get(S.beaconK) : null;
    if (b) { show('beaconbar'); $('beaconbar').querySelector('.fill').style.width = (b.charge * 100).toFixed(1) + '%'; }
    else hide('beaconbar');

    if (invDirty) {
      invDirty = false;
      const hb = $('hotbar');
      hb.innerHTML = '';
      S.inv.forEach((s, i) => {
        const el = document.createElement('div');
        el.className = 'slot' + (i === S.sel ? ' sel' : '');
        const key = i < 9 ? i + 1 : i === 9 ? 0 : i === 10 ? '-' : '=';
        el.innerHTML = `<span class="k">${key}</span>${s ? ITEMS[s.id].i + `<span class="n">${s.n}</span>` : ''}`;
        el.title = s ? ITEMS[s.id].n : '';
        el.addEventListener('mousedown', ev => { ev.stopPropagation(); selectSlot(i); });
        hb.appendChild(el);
      });
      const s = S.inv[S.sel];
      $('selname').textContent = s ? `${ITEMS[s.id].i} ${ITEMS[s.id].n}` : '';
      $('tools').innerHTML = Object.keys(TOOLS).filter(t => S.tools[t]).map(t => `<span class="tool">${TOOLS[t].i} ${TOOLS[t].n}</span>`).join('');
    }
  }

  // ================================================================
  // Renderização
  // ================================================================
  const EMOJI_FONT = '"Apple Color Emoji","Segoe UI Emoji","Noto Color Emoji",sans-serif';

  function render() {
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    ctx.imageSmoothingEnabled = true;
    if (!tiles) { ctx.fillStyle = '#0b0f1d'; ctx.fillRect(0, 0, cw, ch); return; }

    if (mode === 'title') {
      camX = W * TS / 2 + Math.sin(time * 0.04) * 900 - cw / 2;
      camY = H * TS / 2 + Math.cos(time * 0.03) * 600 - ch / 2;
    } else {
      camX = player.x - cw / 2 + (Math.random() - 0.5) * shake;
      camY = player.y - ch / 2 + (Math.random() - 0.5) * shake;
    }
    camX = Math.round(camX); camY = Math.round(camY);

    const x0 = Math.max(0, Math.floor(camX / TS) - 1), y0 = Math.max(0, Math.floor(camY / TS) - 1);
    const x1 = Math.min(W - 1, Math.ceil((camX + cw) / TS) + 1), y1 = Math.min(H - 1, Math.ceil((camY + ch) / TS) + 2);

    // fundo (oceano fora do mundo)
    ctx.fillStyle = 'rgb(30,80,132)';
    ctx.fillRect(0, 0, cw, ch);

    // tiles
    for (let ty = y0; ty <= y1; ty++) {
      for (let tx = x0; tx <= x1; tx++) {
        const i = ty * W + tx, t = tiles[i];
        const sx = tx * TS - camX, sy = ty * TS - camY;
        ctx.fillStyle = tileColor[i];
        ctx.fillRect(sx, sy, TS, TS);
        if (isWater(t)) {
          const w = Math.sin(time * 1.6 + tx * 0.9 + ty * 0.6);
          if (w > 0.55) { ctx.fillStyle = `rgba(255,255,255,${(w - 0.55) * 0.35})`; ctx.fillRect(sx + 6, sy + 12 + Math.sin(time + tx) * 3, 14, 2); }
        } else if (t === GRASS || t === FOREST) {
          const hsh = hash2(tx, ty, 77);
          if (hsh < 0.35) {
            ctx.strokeStyle = t === GRASS ? 'rgba(150,200,110,0.55)' : 'rgba(110,160,100,0.5)';
            ctx.lineWidth = 1.5;
            const gx = sx + 6 + hsh * 50 % 20, gy = sy + 10 + hsh * 90 % 16;
            ctx.beginPath(); ctx.moveTo(gx, gy + 6); ctx.lineTo(gx - 2, gy); ctx.moveTo(gx + 3, gy + 6); ctx.lineTo(gx + 4, gy - 1); ctx.stroke();
          } else if (hsh > 0.97 && t === GRASS) {
            ctx.fillStyle = hsh > 0.985 ? '#f6d6ff' : '#ffe27a';
            ctx.beginPath(); ctx.arc(sx + 16, sy + 16, 2.5, 0, 7); ctx.fill();
          }
        } else if (t === SAND && hash2(tx, ty, 78) < 0.15) {
          ctx.fillStyle = 'rgba(160,140,90,0.5)'; ctx.fillRect(sx + 10, sy + 18, 3, 2);
        } else if (t === STONE && hash2(tx, ty, 79) < 0.25) {
          ctx.fillStyle = 'rgba(80,76,92,0.6)'; ctx.fillRect(sx + 8, sy + 8, 5, 3);
        }
        // margens de água: espuma
        if (!isWater(t) && ty > 0 && isWater(tiles[i - W])) { ctx.fillStyle = 'rgba(255,255,255,0.25)'; ctx.fillRect(sx, sy, TS, 2); }
      }
    }

    // destaque do alvo / prévia de construção
    let ghost = null;
    if (mode === 'play') {
      const mw = mouseWorld();
      const tx = Math.floor(mw.x / TS), ty = Math.floor(mw.y / TS);
      const inReach = dist(player.x, player.y, tx * TS + TS / 2, ty * TS + TS / 2) <= REACH + 12;
      const s = S.inv[S.sel];
      if (s && ITEMS[s.id].place) ghost = { tx, ty, ok: inReach && canPlace(tx, ty), id: s.id };
      else if (inReach && objects.has(ty * W + tx)) {
        ctx.strokeStyle = 'rgba(255,255,255,0.45)'; ctx.lineWidth = 1.5; ctx.setLineDash([4, 4]);
        ctx.strokeRect(tx * TS - camX + 1, ty * TS - camY + 1, TS - 2, TS - 2); ctx.setLineDash([]);
      }
    }

    // ordenação por profundidade
    const draws = [];
    const lights = [];
    for (let ty = y0; ty <= y1 + 1 && ty < H; ty++) {
      for (let tx = x0; tx <= x1; tx++) {
        const o = objects.get(ty * W + tx);
        if (!o) continue;
        draws.push({ y: ty * TS + TS - 2, o, tx, ty });
        if (o.type === 'crystal') lights.push({ x: tx * TS + 16, y: ty * TS + 14, r: 60, a: 0.55, c: '94,240,255' });
        if (o.type === 'campfire' && o.fuel > 0) {
          const fl = 1 + Math.sin(time * 9 + o.k) * 0.04 + Math.sin(time * 23) * 0.03;
          const pow = Math.min(1, 0.55 + o.fuel / 120);
          lights.push({ x: tx * TS + 16, y: ty * TS + 12, r: 250 * fl * pow, a: 1, c: '255,150,60', fire: true });
        }
        if (o.type === 'beacon') lights.push({ x: tx * TS + 16, y: ty * TS - 8, r: 150, a: 0.9, c: '255,80,100' });
      }
    }
    for (const m of mobs) if (m.x > camX - 60 && m.x < camX + cw + 60 && m.y > camY - 60 && m.y < camY + ch + 60) draws.push({ y: m.y + m.r, m });
    if (mode === 'play') draws.push({ y: player.y + player.r, p: true });
    draws.sort((a, b) => a.y - b.y);
    for (const d of draws) {
      if (d.o) drawObject(d.o, d.tx * TS - camX, d.ty * TS - camY);
      else if (d.m) drawMob(d.m);
      else drawPlayer();
    }

    if (ghost) {
      const gx = ghost.tx * TS - camX, gy = ghost.ty * TS - camY;
      ctx.fillStyle = ghost.ok ? 'rgba(110,224,138,0.28)' : 'rgba(255,93,108,0.28)';
      ctx.fillRect(gx, gy, TS, TS);
      ctx.strokeStyle = ghost.ok ? 'rgba(110,224,138,0.9)' : 'rgba(255,93,108,0.9)';
      ctx.lineWidth = 2; ctx.strokeRect(gx + 1, gy + 1, TS - 2, TS - 2);
      ctx.globalAlpha = 0.7; ctx.font = `20px ${EMOJI_FONT}`; ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
      ctx.fillText(ITEMS[ghost.id].i, gx + 16, gy + 17); ctx.globalAlpha = 1;
    }

    // partículas
    for (const q of particles) {
      ctx.globalAlpha = clamp(q.t / 0.4, 0, 1);
      ctx.fillStyle = q.color;
      ctx.fillRect(q.x - camX - q.size / 2, q.y - camY - q.size / 2, q.size, q.size);
    }
    ctx.globalAlpha = 1;

    // iluminação
    const dl = mode === 'title' ? 1 : daylight(hourNow());
    const dark = (1 - dl) * 0.9;
    if (dark > 0.01) {
      lctx.setTransform(1, 0, 0, 1, 0, 0);
      lctx.globalCompositeOperation = 'source-over';
      lctx.clearRect(0, 0, lightCanvas.width, lightCanvas.height);
      lctx.fillStyle = `rgba(5,8,28,${dark})`;
      lctx.fillRect(0, 0, lightCanvas.width, lightCanvas.height);
      lctx.setTransform(dpr, 0, 0, dpr, 0, 0);
      lctx.globalCompositeOperation = 'destination-out';
      const all = mode === 'play' ? [{ x: player.x, y: player.y, r: 120, a: 0.85 }, ...lights] : lights;
      for (const L of all) {
        const x = L.x - camX, y = L.y - camY;
        if (x < -L.r || y < -L.r || x > cw + L.r || y > ch + L.r) continue;
        const g = lctx.createRadialGradient(x, y, 0, x, y, L.r);
        g.addColorStop(0, `rgba(0,0,0,${L.a})`);
        g.addColorStop(0.55, `rgba(0,0,0,${L.a * 0.6})`);
        g.addColorStop(1, 'rgba(0,0,0,0)');
        lctx.fillStyle = g;
        lctx.beginPath(); lctx.arc(x, y, L.r, 0, Math.PI * 2); lctx.fill();
      }
      ctx.setTransform(1, 0, 0, 1, 0, 0);
      ctx.drawImage(lightCanvas, 0, 0);
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
      // brilho colorido das luzes
      ctx.globalCompositeOperation = 'lighter';
      for (const L of lights) {
        const x = L.x - camX, y = L.y - camY;
        if (x < -L.r || y < -L.r || x > cw + L.r || y > ch + L.r) continue;
        const r = L.fire ? L.r * 0.6 : L.r * 0.7;
        const g = ctx.createRadialGradient(x, y, 0, x, y, r);
        g.addColorStop(0, `rgba(${L.c},${0.28 * dark})`);
        g.addColorStop(1, `rgba(${L.c},0)`);
        ctx.fillStyle = g;
        ctx.beginPath(); ctx.arc(x, y, r, 0, Math.PI * 2); ctx.fill();
      }
      ctx.globalCompositeOperation = 'source-over';
      // olhos brilhantes das criaturas no escuro
      for (const m of mobs) {
        if (!MOBS[m.kind].hostile) continue;
        drawEyes(m, dark);
      }
    }
    // tom do entardecer/amanhecer
    if (mode === 'play') {
      const h = hourNow();
      const dusk = Math.max(0, 1 - Math.abs(h - 18.6) / 1.4) + Math.max(0, 1 - Math.abs(h - 5.8) / 1.1);
      if (dusk > 0) { ctx.fillStyle = `rgba(255,110,50,${dusk * 0.12})`; ctx.fillRect(0, 0, cw, ch); }
    }

    // textos flutuantes (por cima da escuridão)
    ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
    for (const f of floaters) {
      ctx.globalAlpha = clamp(f.t / 0.5, 0, 1);
      ctx.font = `600 13px Fredoka, system-ui, sans-serif, ${EMOJI_FONT}`;
      ctx.lineWidth = 3; ctx.strokeStyle = 'rgba(0,0,0,0.6)';
      ctx.strokeText(f.text, f.x - camX, f.y - camY);
      ctx.fillStyle = f.color; ctx.fillText(f.text, f.x - camX, f.y - camY);
    }
    ctx.globalAlpha = 1;

    // vinheta de dano / vida baixa
    if (mode === 'play') {
      const lowHp = player.vida < 30 ? (0.25 + Math.sin(time * 5) * 0.1) * (1 - player.vida / 30) : 0;
      const a = Math.max(player.hurt > 0 ? player.hurt * 1.2 : 0, lowHp);
      if (a > 0) {
        const g = ctx.createRadialGradient(cw / 2, ch / 2, Math.min(cw, ch) * 0.3, cw / 2, ch / 2, Math.max(cw, ch) * 0.7);
        g.addColorStop(0, 'rgba(255,0,30,0)'); g.addColorStop(1, `rgba(200,0,30,${Math.min(0.6, a)})`);
        ctx.fillStyle = g; ctx.fillRect(0, 0, cw, ch);
      }
    }
  }

  function drawShadow(x, y, rx, ry) {
    ctx.fillStyle = 'rgba(0,0,0,0.22)';
    ctx.beginPath(); ctx.ellipse(x, y, rx, ry, 0, 0, Math.PI * 2); ctx.fill();
  }

  function drawObject(o, px, py) {
    const sh = o.shake > 0 ? Math.sin(time * 70) * 2.5 * (o.shake / 0.18) : 0;
    const v = hash2(o.k % W, o.k / W | 0, 5);
    switch (o.type) {
      case 'tree': {
        drawShadow(px + 16, py + 28, 14, 5);
        ctx.fillStyle = '#6b4a2b'; ctx.fillRect(px + 12 + sh * 0.3, py + 10, 8, 20);
        ctx.fillStyle = '#56391f'; ctx.fillRect(px + 17 + sh * 0.3, py + 10, 3, 20);
        const pal = v < 0.6 ? ['#2f7a45', '#3f9456', '#58b06a'] : v < 0.85 ? ['#2b6e5e', '#38897a', '#53a896'] : ['#4b4f9e', '#5d63b8', '#7c82d6'];
        const cx = px + 16 + sh, cy = py + 2;
        ctx.fillStyle = pal[0];
        circ(cx - 9, cy + 7, 11); circ(cx + 9, cy + 7, 11); circ(cx, cy - 2, 14);
        ctx.fillStyle = pal[1];
        circ(cx - 4, cy + 1, 10); circ(cx + 5, cy + 3, 9);
        ctx.fillStyle = pal[2];
        circ(cx - 5, cy - 4, 5);
        break;
      }
      case 'rock': {
        drawShadow(px + 16, py + 26, 14, 5);
        const hpk = o.hp / OBJ.rock.hp, s = 0.75 + 0.25 * hpk;
        ctx.save(); ctx.translate(px + 16 + sh, py + 20); ctx.scale(s, s);
        ctx.fillStyle = '#6f6c7c';
        poly([[-14, 6], [-12, -6], [-4, -12], [8, -11], [14, -2], [13, 7]]);
        ctx.fillStyle = '#8f8c9c';
        poly([[-10, 2], [-9, -6], [-3, -10], [7, -9], [10, -3], [4, 0]]);
        ctx.fillStyle = '#b3b0c0';
        poly([[-6, -6], [-2, -9], [3, -8], [-1, -5]]);
        ctx.restore();
        break;
      }
      case 'crystal': {
        drawShadow(px + 16, py + 27, 12, 4);
        const pulse = 0.85 + Math.sin(time * 3 + v * 10) * 0.15;
        ctx.save(); ctx.translate(px + 16 + sh, py + 26);
        ctx.fillStyle = '#5a5668'; poly([[-12, 2], [-8, -4], [8, -4], [12, 2]]);
        const c1 = v < 0.5 ? '#5ef0ff' : '#c08bff', c2 = v < 0.5 ? '#2bb8d6' : '#8a55e0';
        ctx.shadowColor = c1; ctx.shadowBlur = 10 * pulse;
        ctx.fillStyle = c2; poly([[-9, -2], [-11, -14], [-6, -20], [-3, -3]]);
        ctx.fillStyle = c1; poly([[-4, -2], [-2, -26], [3, -32], [6, -2]]);
        ctx.fillStyle = c2; poly([[4, -2], [8, -16], [12, -12], [10, -2]]);
        ctx.fillStyle = 'rgba(255,255,255,0.7)'; poly([[0, -6], [1, -24], [3, -27], [2, -6]]);
        ctx.restore();
        break;
      }
      case 'bush': {
        drawShadow(px + 16, py + 26, 12, 4);
        ctx.fillStyle = '#2e6e38'; circ(px + 10, py + 20, 8); circ(px + 22, py + 20, 8); circ(px + 16, py + 14, 9);
        ctx.fillStyle = '#3c8a47'; circ(px + 13, py + 15, 5); circ(px + 20, py + 18, 4);
        if (o.fruit) {
          ctx.fillStyle = '#e0457b';
          for (const [bx, by] of [[9, 17], [17, 11], [22, 21], [14, 22], [24, 15]]) circ(px + bx, py + by, 2.6);
          ctx.fillStyle = 'rgba(255,255,255,0.6)';
          for (const [bx, by] of [[9, 17], [17, 11], [22, 21]]) circ(px + bx - 0.8, py + by - 0.8, 0.9);
        }
        break;
      }
      case 'wall': {
        ctx.fillStyle = 'rgba(0,0,0,0.25)'; ctx.fillRect(px + 2, py + 26, 30, 6);
        ctx.fillStyle = '#8a5a32'; ctx.fillRect(px + sh, py - 6, 32, 34);
        ctx.fillStyle = '#a06c3e'; ctx.fillRect(px + sh, py - 6, 32, 5);
        ctx.strokeStyle = '#5e3b1e'; ctx.lineWidth = 1.5;
        for (let k = 1; k < 4; k++) { ctx.beginPath(); ctx.moveTo(px + k * 8 + sh, py - 1); ctx.lineTo(px + k * 8 + sh, py + 28); ctx.stroke(); }
        ctx.strokeRect(px + sh + 0.5, py - 5.5, 31, 33);
        if (o.hp < OBJ.wall.hp) { ctx.strokeStyle = 'rgba(30,15,5,0.7)'; ctx.beginPath(); ctx.moveTo(px + 6, py + 4); ctx.lineTo(px + 14, py + 12); ctx.lineTo(px + 10, py + 20); ctx.stroke(); }
        break;
      }
      case 'campfire': {
        const cx = px + 16, cy = py + 20;
        ctx.fillStyle = '#5a5668';
        for (let a = 0; a < 8; a++) circ(cx + Math.cos(a / 8 * Math.PI * 2) * 11, cy + Math.sin(a / 8 * Math.PI * 2) * 6, 3.5);
        ctx.strokeStyle = '#5e3b1e'; ctx.lineWidth = 4; ctx.lineCap = 'round';
        ctx.beginPath(); ctx.moveTo(cx - 8, cy + 3); ctx.lineTo(cx + 8, cy - 2); ctx.moveTo(cx - 8, cy - 2); ctx.lineTo(cx + 8, cy + 3); ctx.stroke();
        ctx.lineCap = 'butt';
        if (o.fuel > 0) {
          const f = Math.min(1, 0.5 + o.fuel / 150);
          for (let k = 0; k < 3; k++) {
            const t = time * 8 + k * 2.1 + o.k;
            const hgt = (16 + Math.sin(t) * 4) * f * (1 - k * 0.2);
            ctx.fillStyle = ['#ff6a2b', '#ffa53b', '#ffe27a'][k];
            ctx.beginPath();
            ctx.moveTo(cx - 7 + k * 2.5, cy);
            ctx.quadraticCurveTo(cx - 6 + k * 2 + Math.sin(t * 1.3) * 3, cy - hgt * 0.6, cx + Math.sin(t) * 2, cy - hgt);
            ctx.quadraticCurveTo(cx + 6 - k * 2 + Math.cos(t * 1.1) * 3, cy - hgt * 0.6, cx + 7 - k * 2.5, cy);
            ctx.fill();
          }
          if (Math.random() < 0.08) particles.push({ x: cx + rand(-4, 4) + camX, y: cy - 10 + camY, vx: rand(-15, 15), vy: rand(-90, -50), t: 0.6, color: '#ffcf6b', size: 2 });
          // barra de combustível quando perto
          if (mode === 'play' && dist(player.x, player.y, px + camX + 16, py + camY + 16) < 110) {
            ctx.fillStyle = 'rgba(0,0,0,0.5)'; ctx.fillRect(px + 2, py + 32, 28, 4);
            ctx.fillStyle = '#ffa53b'; ctx.fillRect(px + 2, py + 32, 28 * Math.min(1, o.fuel / 400), 4);
          }
        } else {
          ctx.fillStyle = '#3a3a40'; circ(cx, cy, 5);
        }
        break;
      }
      case 'beacon': {
        drawShadow(px + 16, py + 28, 14, 5);
        ctx.fillStyle = '#3d4256'; ctx.fillRect(px + 4, py + 18, 24, 12);
        ctx.fillStyle = '#5a6080'; ctx.fillRect(px + 4, py + 18, 24, 3);
        ctx.fillStyle = '#7d849f'; ctx.fillRect(px + 14, py - 18, 4, 36);
        ctx.strokeStyle = '#aab2d0'; ctx.lineWidth = 3;
        ctx.beginPath(); ctx.arc(px + 16, py - 14, 10, Math.PI * 0.15, Math.PI * 0.85, true); ctx.stroke();
        const on = (time * 2.5 | 0) % 2 === 0;
        ctx.fillStyle = on ? '#ff5d6c' : '#5ef0ff';
        ctx.shadowColor = ctx.fillStyle; ctx.shadowBlur = 14;
        circ(px + 16, py - 22, 4);
        ctx.shadowBlur = 0;
        // anel de progresso
        ctx.strokeStyle = 'rgba(94,240,255,0.9)'; ctx.lineWidth = 3;
        ctx.beginPath(); ctx.arc(px + 16, py + 6, 24, -Math.PI / 2, -Math.PI / 2 + Math.PI * 2 * o.charge); ctx.stroke();
        // ondas de sinal
        const wv = (time % 1.5) / 1.5;
        ctx.strokeStyle = `rgba(255,93,108,${1 - wv})`; ctx.lineWidth = 2;
        ctx.beginPath(); ctx.arc(px + 16, py - 22, 6 + wv * 30, 0, Math.PI * 2); ctx.stroke();
        break;
      }
    }
  }
  function circ(x, y, r) { ctx.beginPath(); ctx.arc(x, y, r, 0, Math.PI * 2); ctx.fill(); }
  function poly(pts) { ctx.beginPath(); ctx.moveTo(pts[0][0], pts[0][1]); for (let k = 1; k < pts.length; k++) ctx.lineTo(pts[k][0], pts[k][1]); ctx.closePath(); ctx.fill(); }

  function drawPlayer() {
    const p = player;
    const x = p.x - camX, y = p.y - camY;
    const bob = p.moving ? Math.abs(Math.sin(p.walk)) * 2 : 0;
    drawShadow(x, y + 11, 11, 4);
    // pernas
    ctx.fillStyle = '#3b3f55';
    const lg = p.moving ? Math.sin(p.walk) * 3 : 0;
    ctx.fillRect(x - 6, y + 4 - bob + lg, 4, 7); ctx.fillRect(x + 2, y + 4 - bob - lg, 4, 7);
    // mochila
    const fx = Math.cos(p.face), fy = Math.sin(p.face);
    ctx.fillStyle = '#7b8199';
    circ(x - fx * 8, y - 2 - bob - fy * 5, 7);
    // corpo
    ctx.fillStyle = p.hurt > 0 ? '#ff8f8f' : '#e8833a';
    circ(x, y - 2 - bob, 11);
    ctx.fillStyle = 'rgba(255,255,255,0.18)'; circ(x - 4, y - 6 - bob, 4);
    // visor
    ctx.fillStyle = '#1c2a44';
    circ(x + fx * 5, y - 4 - bob + fy * 3, 6.5);
    ctx.fillStyle = '#7fd7ff';
    circ(x + fx * 6, y - 5 - bob + fy * 3, 4.5);
    ctx.fillStyle = 'rgba(255,255,255,0.8)';
    circ(x + fx * 6 - 1.5, y - 6.5 - bob + fy * 3, 1.4);
    // item na mão
    const sw = p.swing;
    const ang = p.face + (sw > 0 ? (sw - 0.5) * 2.4 : 0.6);
    const hx = x + Math.cos(ang) * 15, hy = y - 2 - bob + Math.sin(ang) * 15;
    const icon = sw > 0 ? p.swingIcon : (bestWeapon() ? TOOLS[bestWeapon()].i : null);
    if (icon) {
      ctx.save(); ctx.translate(hx, hy); ctx.rotate(ang + Math.PI / 4);
      ctx.font = `16px ${EMOJI_FONT}`; ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
      ctx.fillText(icon, 0, 0); ctx.restore();
    } else {
      ctx.fillStyle = '#e8833a'; circ(hx, hy, 3.5);
    }
    if (sw > 0) {
      ctx.strokeStyle = `rgba(255,255,255,${sw * 0.4})`; ctx.lineWidth = 2;
      ctx.beginPath(); ctx.arc(x, y - 2, 24, p.face - 1.2, p.face + 1.2); ctx.stroke();
    }
  }

  function drawMob(m) {
    const x = m.x - camX, y = m.y - camY;
    ctx.globalAlpha = clamp(m.fade, 0, 1);
    const hurt = m.hurt > 0;
    if (m.kind === 'rabbit') {
      const hop = m.moving ? Math.abs(Math.sin(m.anim * 12)) * 4 : 0;
      const dir = Math.cos(m.dir || 0) >= 0 ? 1 : -1;
      drawShadow(x, y + 8, 8, 3);
      ctx.fillStyle = hurt ? '#ff9a9a' : '#e9dcc9';
      ctx.beginPath(); ctx.ellipse(x, y - hop, 9, 7, 0, 0, Math.PI * 2); ctx.fill();
      circ(x + dir * 7, y - 5 - hop, 5);
      ctx.fillStyle = hurt ? '#ff9a9a' : '#d9c7ae';
      ctx.beginPath(); ctx.ellipse(x + dir * 5, y - 14 - hop, 2, 6, -0.2 * dir, 0, Math.PI * 2); ctx.fill();
      ctx.beginPath(); ctx.ellipse(x + dir * 8, y - 14 - hop, 2, 6, 0.2 * dir, 0, Math.PI * 2); ctx.fill();
      ctx.fillStyle = '#ff7eb6'; circ(x + dir * 11, y - 5 - hop, 1.3);
      ctx.fillStyle = '#222'; circ(x + dir * 8.5, y - 7 - hop, 1.3);
      ctx.fillStyle = '#fff'; circ(x - dir * 9, y - 2 - hop, 2.5);
    } else {
      const big = m.kind === 'brute';
      const s = big ? 1.4 : 1;
      const dir = m.dir || 0;
      drawShadow(x, y + 10 * s, 13 * s, 4 * s);
      // patas
      ctx.strokeStyle = big ? '#3b1420' : '#24142f'; ctx.lineWidth = 2.5 * s;
      for (let k = 0; k < 3; k++) for (const side of [-1, 1]) {
        const a = dir + side * (0.9 + k * 0.6);
        const wig = Math.sin(m.anim * 14 + k * 2 + side) * 3;
        ctx.beginPath(); ctx.moveTo(x, y);
        ctx.lineTo(x + Math.cos(a) * 15 * s + wig, y + Math.sin(a) * 11 * s + 4);
        ctx.stroke();
      }
      ctx.fillStyle = hurt ? '#ff8fa0' : big ? '#6a2234' : '#3b2350';
      ctx.beginPath(); ctx.ellipse(x, y - 2, 13 * s, 10 * s, 0, 0, Math.PI * 2); ctx.fill();
      // espinhos
      ctx.fillStyle = big ? '#8c3348' : '#57306f';
      for (let k = -2; k <= 2; k++) poly([[x + k * 5 * s - 3, y - 8 * s], [x + k * 5 * s, y - 16 * s - Math.abs(k) * -1], [x + k * 5 * s + 3, y - 8 * s]]);
      drawEyes(m, 0);
    }
    // barra de vida
    if (m.hp < m.maxHp) {
      const w = m.r * 2.2;
      ctx.fillStyle = 'rgba(0,0,0,0.55)'; ctx.fillRect(x - w / 2, y - m.r - 16, w, 4);
      ctx.fillStyle = MOBS[m.kind].hostile ? '#ff5d6c' : '#6ee08a'; ctx.fillRect(x - w / 2, y - m.r - 16, w * Math.max(0, m.hp / m.maxHp), 4);
    }
    ctx.globalAlpha = 1;
  }
  function drawEyes(m, glow) {
    const x = m.x - camX, y = m.y - camY;
    const s = m.kind === 'brute' ? 1.4 : 1;
    const dir = m.dir || 0;
    const ex = Math.cos(dir) * 6 * s, ey = Math.sin(dir) * 3 * s;
    ctx.save();
    ctx.globalAlpha = clamp(m.fade, 0, 1);
    ctx.fillStyle = '#ff3355';
    ctx.shadowColor = '#ff3355'; ctx.shadowBlur = 6 + glow * 12;
    circ(x + ex - 3.5 * s, y - 4 + ey, 2.2 * s);
    circ(x + ex + 3.5 * s, y - 4 + ey, 2.2 * s);
    ctx.restore();
  }

  // ================================================================
  // Fim de jogo / vitória / pausa
  // ================================================================
  function statsHtml() {
    return `<div><b>${dayNow()}</b>dias</div><div><b>${S.kills}</b>criaturas</div><div><b>${S.crafted}</b>itens criados</div>`;
  }
  function gameOver() {
    mode = 'over';
    mouseDown = false;
    sfx.die();
    clearSave();
    const causes = { fome: 'Você morreu de fome.', sede: 'Você morreu de sede.', frio: 'Você congelou na noite de Planora.', 'comida crua': 'A carne crua foi demais para você.' };
    $('over-title').textContent = 'Você não sobreviveu';
    $('over-text').textContent = causes[player.cause] || `Você foi derrotado por ${player.cause || 'criaturas'}.`;
    $('over-stats').innerHTML = statsHtml();
    hide('hud'); hide('craft'); show('over');
  }
  function win() {
    mode = 'over';
    mouseDown = false;
    sfx.win();
    clearSave();
    $('over-title').textContent = '🚀 Resgatado!';
    $('over-text').textContent = 'O sinal atravessou a atmosfera de Planora. Uma nave de resgate pousou para buscar você. Parabéns, sobrevivente!';
    $('over-stats').innerHTML = statsHtml();
    hide('hud'); hide('craft'); show('over');
  }
  function togglePause() {
    paused = !paused;
    mouseDown = false;
    if (paused) { show('pause'); save(); } else hide('pause');
  }
  function toggleMute() {
    muted = !muted;
    $('btn-mute').textContent = `Som: ${muted ? 'desligado' : 'ligado'}`;
    toast(muted ? 'Som desligado' : 'Som ligado');
  }

  function show(id) { $(id).classList.remove('hidden'); }
  function hide(id) { $(id).classList.add('hidden'); }

  function toMenu() {
    mode = 'title'; paused = false;
    hide('hud'); hide('pause'); hide('over'); hide('craft');
    show('menu');
    $('btn-continue').disabled = !hasSave();
    mobs = [];
  }

  // botões
  let confirmNew = false;
  $('btn-new').onclick = () => {
    // confirmação na própria página (sem confirm(), que pode estar bloqueado)
    if (hasSave() && !confirmNew) {
      confirmNew = true;
      $('btn-new').textContent = 'Apagar salvamento e começar?';
      setTimeout(() => { confirmNew = false; $('btn-new').textContent = 'Novo jogo'; }, 4000);
      return;
    }
    confirmNew = false;
    $('btn-new').textContent = 'Novo jogo';
    clearSave();
    startNew();
  };
  $('btn-continue').onclick = () => { if (!load()) { toast('Não foi possível carregar o jogo salvo.', 'bad'); } };
  $('btn-help').onclick = () => show('help');
  $('btn-help2').onclick = () => show('help');
  $('btn-resume').onclick = () => togglePause();
  $('btn-mute').onclick = () => toggleMute();
  $('btn-quit').onclick = () => { save(); toMenu(); };
  $('btn-again').onclick = () => startNew();
  $('btn-menu').onclick = () => toMenu();
  document.querySelectorAll('[data-close]').forEach(b => b.addEventListener('click', () => hide(b.dataset.close)));
  window.addEventListener('beforeunload', () => save());
  document.addEventListener('visibilitychange', () => { if (document.hidden) { save(); if (mode === 'play' && !paused) togglePause(); } });

  // ================================================================
  // Loop
  // ================================================================
  let last = performance.now();
  function frame(now) {
    const dt = Math.min(0.05, (now - last) / 1000);
    last = now;
    try { update(dt); render(); } catch (err) { console.error(err); }
    requestAnimationFrame(frame);
  }

  // mundo de fundo para o menu
  genWorld((Math.random() * 1e9) | 0, true);
  S = newState(0);
  toMenu();
  requestAnimationFrame(frame);

  // gancho de depuração/testes
  window.__planora = {
    get S() { return S; }, get player() { return player; }, get mobs() { return mobs; },
    get mode() { return mode; }, tiles: () => tiles, objects: () => objects,
    startNew, load, save, update, giveAll: () => { for (const k in ITEMS) addItem(k, 20); },
  };
})();
