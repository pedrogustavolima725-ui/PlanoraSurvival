'use strict';
/* Planora Survival — entidades: jogador, zumbis, animais, combate, navegação e efeitos. */
(function (PZ) {
  const U = PZ.U, M = PZ.Models;
  const E = PZ.E = {};
  const HALF = 160, SIZE = 320;

  // ================================================================
  // Colisão e movimento
  // ================================================================
  E.collide = function (ent) {
    const W = PZ.G.W, r = ent.r;
    const cols = W.query(ent.x - r - 0.6, ent.z - r - 0.6, ent.x + r + 0.6, ent.z + r + 0.6);
    for (let it = 0; it < 2; it++) for (const c of cols) {
      if (c.kind === 'box') {
        const cx = U.clamp(ent.x, c.x0, c.x1), cz = U.clamp(ent.z, c.z0, c.z1);
        const dx = ent.x - cx, dz = ent.z - cz, d2 = dx * dx + dz * dz;
        if (d2 >= r * r) continue;
        if (d2 > 1e-9) { const d = Math.sqrt(d2); ent.x += dx / d * (r - d); ent.z += dz / d * (r - d); }
        else {
          const l = ent.x - c.x0, rr = c.x1 - ent.x, t = ent.z - c.z0, b = c.z1 - ent.z, m = Math.min(l, rr, t, b);
          if (m === l) ent.x = c.x0 - r; else if (m === rr) ent.x = c.x1 + r; else if (m === t) ent.z = c.z0 - r; else ent.z = c.z1 + r;
        }
        ent.blockedBy = c;
      } else {
        const dx = ent.x - c.x, dz = ent.z - c.z, d = Math.hypot(dx, dz), m = r + c.r;
        if (d >= m) continue;
        if (d < 1e-6) ent.x += m; else { ent.x += dx / d * (m - d); ent.z += dz / d * (m - d); }
        ent.blockedBy = c;
      }
    }
    ent.x = U.clamp(ent.x, -157, 157); ent.z = U.clamp(ent.z, -157, 157);
  };
  E.move = (ent, dx, dz) => {
    const steps = Math.max(1, Math.ceil(Math.hypot(dx, dz) / 0.25));
    ent.blockedBy = null;
    for (let i = 0; i < steps; i++) { ent.x += dx / steps; ent.z += dz / steps; E.collide(ent); }
  };
  // linha de visão pela grade de navegação (paredes e móveis bloqueiam)
  E.los = (ax, az, bx, bz) => {
    const W = PZ.G.W;
    const d = U.dist(ax, az, bx, bz), n = Math.ceil(d / 0.5);
    for (let i = 1; i < n; i++) {
      const t = i / n, x = ax + (bx - ax) * t, z = az + (bz - az) * t;
      if (!W.inMap(x, z)) return false;
      const c = W.ci(x, z);
      if (W.block[c] && W.query(x - 0.3, z - 0.3, x + 0.3, z + 0.3).some(k => (k.wall || k.car) && x >= k.x0 - 0.05 && x <= k.x1 + 0.05 && z >= k.z0 - 0.05 && z <= k.z1 + 0.05)) return false;
    }
    return true;
  };

  // raio 2D contra colisores e entidades
  function rayBox(ox, oz, dx, dz, c) {
    let tmin = -Infinity, tmax = Infinity;
    for (const [o, d, a, b] of [[ox, dx, c.x0, c.x1], [oz, dz, c.z0, c.z1]]) {
      if (Math.abs(d) < 1e-9) { if (o < a || o > b) return null; continue; }
      let t1 = (a - o) / d, t2 = (b - o) / d; if (t1 > t2) [t1, t2] = [t2, t1];
      tmin = Math.max(tmin, t1); tmax = Math.min(tmax, t2);
      if (tmin > tmax) return null;
    }
    return tmax < 0 ? null : Math.max(0, tmin);
  }
  function rayCircle(ox, oz, dx, dz, cx, cz, r) {
    const fx = ox - cx, fz = oz - cz;
    const b = fx * dx + fz * dz, c = fx * fx + fz * fz - r * r;
    const disc = b * b - c;
    if (disc < 0) return null;
    const t = -b - Math.sqrt(disc);
    return t >= 0 ? t : (c < 0 ? 0 : null);
  }
  E.raycast = (ox, oz, dx, dz, maxD, skip) => {
    const G = PZ.G, W = G.W;
    const ex = ox + dx * maxD, ez = oz + dz * maxD;
    let wallT = maxD, wallObj = null;
    for (const c of W.query(Math.min(ox, ex), Math.min(oz, ez), Math.max(ox, ex), Math.max(oz, ez))) {
      if (c.struct || c.water || (c.h != null && c.h < 1.0)) continue;
      const t = c.kind === 'box' ? rayBox(ox, oz, dx, dz, c) : rayCircle(ox, oz, dx, dz, c.x, c.z, c.r);
      if (t != null && t < wallT) { wallT = t; wallObj = c; }
    }
    const hits = [];
    for (const list of [G.zombies, G.animals]) for (const e of list) {
      if (e.dead || e === skip) continue;
      const t = rayCircle(ox, oz, dx, dz, e.x, e.z, e.r + 0.08);
      if (t != null && t < wallT) hits.push({ t, ent: e });
    }
    hits.sort((a, b) => a.t - b.t);
    return { hits, wallT, wallObj };
  };

  // ================================================================
  // Navegação: campo de fluxo (BFS) em torno do jogador
  // ================================================================
  const FW = 96, FH = 48;
  const flow = new Int16Array(FW * FW), queue = new Int32Array(FW * FW);
  let fOx = 0, fOz = 0;
  const DIRS = [[1, 0], [-1, 0], [0, 1], [0, -1], [1, 1], [1, -1], [-1, 1], [-1, -1]];
  E.computeFlow = () => {
    const G = PZ.G, W = G.W, P = G.P;
    const pcx = Math.floor(P.x + HALF), pcz = Math.floor(P.z + HALF);
    fOx = pcx - FH; fOz = pcz - FH;
    flow.fill(-1);
    let qh = 0, qt = 0;
    const s = FH * FW + FH; flow[s] = 0; queue[qt++] = s;
    const pass = (lx, lz) => {
      if (lx < 0 || lz < 0 || lx >= FW || lz >= FW) return false;
      const wx = lx + fOx, wz = lz + fOz;
      if (wx < 0 || wz < 0 || wx >= SIZE || wz >= SIZE) return false;
      const i = wz * SIZE + wx;
      return W.block[i] === 0 && W.sblock[i] === 0;
    };
    while (qh < qt) {
      const cur = queue[qh++], lx = cur % FW, lz = (cur / FW) | 0, dv = flow[cur] + 1;
      for (const [dx, dz] of DIRS) {
        const nx = lx + dx, nz = lz + dz;
        if (!pass(nx, nz)) continue;
        if (dx && dz && (!pass(lx + dx, lz) || !pass(lx, lz + dz))) continue;
        const ni = nz * FW + nx;
        if (flow[ni] !== -1) continue;
        flow[ni] = dv; queue[qt++] = ni;
      }
    }
  };
  E.flowAt = (x, z) => {
    const lx = Math.floor(x + HALF) - fOx, lz = Math.floor(z + HALF) - fOz;
    if (lx < 0 || lz < 0 || lx >= FW || lz >= FW) return -2;
    return flow[lz * FW + lx];
  };
  E.flowDir = (x, z) => {
    const lx = Math.floor(x + HALF) - fOx, lz = Math.floor(z + HALF) - fOz;
    if (lx < 1 || lz < 1 || lx >= FW - 1 || lz >= FW - 1) return null;
    let best = flow[lz * FW + lx], bx = -1, bz = -1;
    if (best < 0) best = 9999;
    for (const [dx, dz] of DIRS) {
      const v = flow[(lz + dz) * FW + lx + dx];
      if (v >= 0 && v < best) { best = v; bx = lx + dx; bz = lz + dz; }
    }
    if (bx < 0) return null;
    const tx = bx + fOx - HALF + 0.5, tz = bz + fOz - HALF + 0.5;
    const d = U.dist(x, z, tx, tz) || 1;
    return [(tx - x) / d, (tz - z) / d];
  };

  // ================================================================
  // Efeitos: partículas, sangue, traçantes, clarão
  // ================================================================
  E.initFx = (scene) => {
    const G = PZ.G;
    const N = 600;
    const geo = new THREE.BufferGeometry();
    const pos = new Float32Array(N * 3), col = new Float32Array(N * 3);
    geo.setAttribute('position', new THREE.BufferAttribute(pos, 3));
    geo.setAttribute('color', new THREE.BufferAttribute(col, 3));
    const pts = new THREE.Points(geo, new THREE.PointsMaterial({ size: 0.09, vertexColors: true, sizeAttenuation: true, transparent: true, depthWrite: false }));
    pts.frustumCulled = false;
    scene.add(pts);
    G.fx = { pts, pos, col, vel: new Float32Array(N * 3), life: new Float32Array(N), N, next: 0, decals: [], tracers: [], arrows: [] };
    for (let i = 0; i < N; i++) pos[i * 3 + 1] = -100;
    const dm = new THREE.MeshBasicMaterial({ map: PZ.TEX.blood, transparent: true, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -2 });
    for (let i = 0; i < 50; i++) {
      const m = new THREE.Mesh(new THREE.PlaneGeometry(1, 1), dm.clone());
      m.rotation.x = -Math.PI / 2; m.visible = false; m.renderOrder = 1;
      scene.add(m); G.fx.decals.push({ m, t: 0 });
    }
    const tm = new THREE.LineBasicMaterial({ color: 0xffe9a0, transparent: true, opacity: 0.9, blending: THREE.AdditiveBlending });
    for (let i = 0; i < 16; i++) {
      const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.BufferAttribute(new Float32Array(6), 3));
      const l = new THREE.Line(g, tm.clone()); l.visible = false; l.frustumCulled = false; scene.add(l);
      G.fx.tracers.push({ l, t: 0 });
    }
    const flash = new THREE.Sprite(new THREE.SpriteMaterial({ map: PZ.TEX.flash, blending: THREE.AdditiveBlending, depthWrite: false, transparent: true }));
    flash.scale.set(0.9, 0.9, 1); flash.visible = false; scene.add(flash);
    G.fx.flash = flash; G.fx.flashT = 0;
    G.fx.arrowGeo = M.merge([M.xf(new THREE.CylinderGeometry(0.008, 0.008, 0.75, 4), 0, 0, 0, Math.PI / 2), M.xf(new THREE.ConeGeometry(0.02, 0.06, 4), 0, 0, 0.4, Math.PI / 2)]);
    G.fx.arrowMat = M.std(0x6a4a2a);
  };
  E.particles = (x, y, z, n, color, spd = 3, up = 2, size) => {
    const fx = PZ.G.fx, c = new THREE.Color(color);
    for (let k = 0; k < n; k++) {
      const i = fx.next; fx.next = (fx.next + 1) % fx.N;
      fx.pos[i * 3] = x; fx.pos[i * 3 + 1] = y; fx.pos[i * 3 + 2] = z;
      const a = Math.random() * Math.PI * 2, s = Math.random() * spd;
      fx.vel[i * 3] = Math.cos(a) * s; fx.vel[i * 3 + 1] = Math.random() * up; fx.vel[i * 3 + 2] = Math.sin(a) * s;
      const v = 0.8 + Math.random() * 0.4;
      fx.col[i * 3] = c.r * v; fx.col[i * 3 + 1] = c.g * v; fx.col[i * 3 + 2] = c.b * v;
      fx.life[i] = 0.5 + Math.random() * 0.6;
    }
  };
  E.blood = (x, z, amount = 1) => {
    E.particles(x, 1.1, z, Math.round(10 * amount), 0x7a0a0a, 2.5, 2.5);
    const fx = PZ.G.fx;
    const d = fx.decals.reduce((a, b) => (a.t < b.t ? a : b));
    d.t = 60 + Math.random() * 30;
    d.m.visible = true;
    d.m.position.set(x + U.rand(-0.4, 0.4), 0.13 + Math.random() * 0.01, z + U.rand(-0.4, 0.4));
    const s = U.rand(0.7, 1.5) * amount;
    d.m.scale.set(s, s, 1); d.m.rotation.z = Math.random() * 6.28;
    d.m.material.opacity = 0.9;
  };
  E.tracer = (x0, y0, z0, x1, y1, z1) => {
    const fx = PZ.G.fx;
    const tr = fx.tracers.find(t => t.t <= 0) || fx.tracers[0];
    const a = tr.l.geometry.attributes.position.array;
    a[0] = x0; a[1] = y0; a[2] = z0; a[3] = x1; a[4] = y1; a[5] = z1;
    tr.l.geometry.attributes.position.needsUpdate = true;
    tr.t = 0.05; tr.l.visible = true;
  };
  // Altura do corpo de cada criatura (para tiros na cabeça e por cima/baixo).
  E.bodyH = e => e.isAnimal ? 1.4 : e.type === 'brute' ? 2.35 : 1.85;
  E.headY = e => e.isAnimal ? 1.2 : e.type === 'brute' ? 2.0 : 1.55;
  // Raio 3D: usa o raio 2D e filtra as entidades pela altura do impacto.
  E.raycast3 = (ox, oy, oz, dx, dy, dz, maxD, skip) => {
    const hs = Math.hypot(dx, dz) || 1e-6;
    const hx = dx / hs, hz = dz / hs;
    const maxH = maxD * hs;
    const r = E.raycast(ox, oz, hx, hz, maxH, skip);
    let endH = r.wallT;
    if (dy < 0) endH = Math.min(endH, oy / -dy * hs);
    const hits = [];
    for (const h of r.hits) {
      if (h.t > endH) break;
      const y = oy + dy * (h.t / hs);
      if (y < 0 || y > E.bodyH(h.ent)) continue;
      hits.push({ t: h.t / hs, ent: h.ent, y, head: y > E.headY(h.ent) });
    }
    const tEnd = endH / hs;
    return { hits, tEnd, wall: r.wallT <= endH && r.wallObj ? r.wallObj : null, ground: dy < 0 && endH < r.wallT };
  };
  E.muzzle = (x, y, z) => {
    const fx = PZ.G.fx;
    fx.flash.position.set(x, y, z); fx.flash.visible = true; fx.flashT = 0.05;
    fx.flash.material.rotation = Math.random() * 6.28;
    PZ.G.muzzleLight.position.set(x, y + 0.2, z); PZ.G.muzzleLight.intensity = 3.5;
  };
  E.updateFx = (dt) => {
    const G = PZ.G, fx = G.fx;
    for (let i = 0; i < fx.N; i++) {
      if (fx.life[i] <= 0) continue;
      fx.life[i] -= dt;
      const p = i * 3;
      fx.vel[p + 1] -= 9.8 * dt;
      fx.pos[p] += fx.vel[p] * dt; fx.pos[p + 1] += fx.vel[p + 1] * dt; fx.pos[p + 2] += fx.vel[p + 2] * dt;
      if (fx.pos[p + 1] < 0.12) { fx.pos[p + 1] = 0.12; fx.vel[p] *= 0.5; fx.vel[p + 2] *= 0.5; fx.vel[p + 1] = 0; }
      if (fx.life[i] <= 0) fx.pos[p + 1] = -100;
    }
    fx.pts.geometry.attributes.position.needsUpdate = true;
    fx.pts.geometry.attributes.color.needsUpdate = true;
    for (const d of fx.decals) if (d.t > 0) { d.t -= dt; if (d.t < 10) d.m.material.opacity = Math.max(0, d.t / 10) * 0.9; if (d.t <= 0) d.m.visible = false; }
    for (const t of fx.tracers) if (t.t > 0) { t.t -= dt; if (t.t <= 0) t.l.visible = false; }
    if (fx.flashT > 0) { fx.flashT -= dt; if (fx.flashT <= 0) { fx.flash.visible = false; } }
    G.muzzleLight.intensity = Math.max(0, G.muzzleLight.intensity - dt * 60);
    // flechas (com gravidade)
    for (const a of fx.arrows) {
      if (a.stuck) { a.t -= dt; if (a.t <= 0) { a.dead = true; G.scene.remove(a.m); } continue; }
      a.vy -= 5 * dt;
      const sx = a.vx * dt, sy = a.vy * dt, sz = a.vz * dt;
      const len = Math.hypot(sx, sy, sz);
      const r = E.raycast3(a.x, a.y, a.z, sx / len, sy / len, sz / len, len);
      if (r.hits.length) {
        const h = r.hits[0];
        E.damage(h.ent, a.dmg * (h.head ? 2.5 : 1), a.vx / a.spd, a.vz / a.spd, 0.8);
        if (h.head && PZ.G.onHit) PZ.G.onHit(true); else if (PZ.G.onHit) PZ.G.onHit(false);
        a.dead = true; G.scene.remove(a.m);
        if (Math.random() < 0.5) PZ.G.dropItems(h.ent.x, h.ent.z, [{ id: 'flecha', n: 1 }], true);
        continue;
      }
      if (r.tEnd < len) {
        const t = r.tEnd / len;
        a.x += sx * t; a.y += sy * t; a.z += sz * t;
        a.stuck = true; a.t = 30; a.m.position.set(a.x, Math.max(0.05, a.y), a.z);
        PZ.G.dropItems(a.x, a.z, [{ id: 'flecha', n: 1 }], true);
        continue;
      }
      a.x += sx; a.y += sy; a.z += sz; a.dist += len;
      a.m.position.set(a.x, a.y, a.z);
      a.m.lookAt(a.x + a.vx, a.y + a.vy, a.z + a.vz);
      if (a.dist > a.range) { a.dead = true; G.scene.remove(a.m); }
    }
    fx.arrows = fx.arrows.filter(a => !a.dead);
  };
  E.shootArrow = (x, y, z, dx, dy, dz, dmg, speed, range) => {
    const G = PZ.G, fx = G.fx;
    const m = new THREE.Mesh(fx.arrowGeo, fx.arrowMat);
    m.position.set(x, y, z); m.castShadow = true;
    G.scene.add(m);
    fx.arrows.push({ m, x, y, z, vx: dx * speed, vy: dy * speed, vz: dz * speed, spd: speed, dmg, range, dist: 0 });
  };

  // ================================================================
  // Animação de humanoides
  // ================================================================
  E.animHuman = (h, phase, amt, pose) => {
    const s = Math.sin(phase) * amt;
    h.legL.rotation.x = s * 0.7; h.legR.rotation.x = -s * 0.7;
    if (pose === 'zombie') {
      h.armL.rotation.x = -1.35 + Math.sin(phase * 0.5) * 0.15; h.armR.rotation.x = -1.25 - Math.sin(phase * 0.5 + 1) * 0.15;
      h.armL.rotation.z = 0.1; h.armR.rotation.z = -0.1;
    } else if (pose === 'aim') {
      h.armR.rotation.x = -1.5; h.armL.rotation.x = -1.4; h.armL.rotation.z = -0.45; h.armR.rotation.z = 0;
    } else {
      h.armL.rotation.x = -s * 0.6; h.armR.rotation.x = s * 0.6; h.armL.rotation.z = 0; h.armR.rotation.z = 0;
    }
    h.body.position.y = 0.92 + Math.abs(Math.cos(phase)) * amt * 0.05;
  };

  // ================================================================
  // Zumbis
  // ================================================================
  const ZT = {
    walker: { hp: 80, spd: [1.0, 1.5], chase: [2.2, 2.9], dmg: 12, r: 0.33, infect: 0.12 },
    runner: { hp: 60, spd: [1.4, 1.9], chase: [4.7, 5.3], dmg: 9, r: 0.3, infect: 0.12 },
    brute:  { hp: 340, spd: [1.0, 1.3], chase: [2.4, 2.7], dmg: 30, r: 0.5, infect: 0.2 },
  };
  E.ZT = ZT;
  E.spawnZombie = (type, x, z, state = 'wander', tx, tz) => {
    const G = PZ.G, d = ZT[type];
    const h = M.zombie(type);
    h.group.position.set(x, 0, z);
    G.scene.add(h.group);
    const zz = {
      type, x, z, r: d.r, hp: d.hp, max: d.hp, spd: U.rand(...d.spd), chaseSpd: U.rand(...d.chase), dmg: d.dmg,
      state, tx: tx != null ? tx : x, tz: tz != null ? tz : z, rot: Math.random() * 6.28, h, phase: Math.random() * 10,
      atkCd: 0, atkT: 0, groan: U.rand(2, 10), hurt: 0, dead: false, deadT: 0, think: Math.random() * 0.3, lostT: 0,
      wanderT: 0, kx: 0, kz: 0, stuckT: 0,
    };
    G.zombies.push(zz);
    return zz;
  };
  function zombieDie(z) {
    const G = PZ.G;
    z.dead = true; z.deadT = 0;
    G.stats.kills++;
    E.blood(z.x, z.z, 1.4);
    if (Math.random() < 0.38) G.dropItems(z.x, z.z, G.rollLoot('zumbi'));
  }
  E.damage = (e, dmg, dx, dz, knock = 1) => {
    if (e.dead) return;
    e.hp -= dmg;
    e.hurt = 0.12;
    e.kx = dx * 5 * knock; e.kz = dz * 5 * knock;
    E.blood(e.x, e.z, 0.6);
    PZ.Audio.hit(U.dist(e.x, e.z, PZ.G.P.x, PZ.G.P.z));
    if (e.isAnimal) { e.flee = 8; if (e.hp <= 0) E.animalDie(e); return; }
    if (e.state !== 'chase') { e.state = 'chase'; PZ.Audio.groan(U.dist(e.x, e.z, PZ.G.P.x, PZ.G.P.z), 1.2); }
    if (e.type !== 'brute') e.atkT = 0; // golpe interrompe o ataque
    if (e.hp <= 0) zombieDie(e);
  };

  E.noise = (x, z, radius) => {
    const G = PZ.G;
    for (const zz of G.zombies) {
      if (zz.dead || zz.state === 'chase') continue;
      if (U.dist(x, z, zz.x, zz.z) < radius) { zz.state = 'investigate'; zz.tx = x + U.rand(-3, 3); zz.tz = z + U.rand(-3, 3); }
    }
    for (const a of G.animals) if (!a.dead && U.dist(x, z, a.x, a.z) < radius * 1.5) a.flee = 6;
  };

  E.updateZombies = (dt) => {
    const G = PZ.G, P = G.P, W = G.W;
    const night = G.isNight();
    const sight = night ? (G.flashlight ? 15 : 8) : 22;
    for (const z of G.zombies) {
      const h = z.h;
      if (z.dead) {
        z.deadT += dt;
        const t = Math.min(1, z.deadT / 0.45);
        h.group.rotation.x = -t * Math.PI / 2;
        h.group.position.y = t * 0.15;
        if (z.deadT > 40) h.group.position.y -= (z.deadT - 40) * 0.1;
        if (z.deadT > 45) z.remove = true;
        continue;
      }
      z.hurt -= dt; z.atkCd -= dt; z.think -= dt; z.groan -= dt;
      const dx = P.x - z.x, dz = P.z - z.z, d = Math.hypot(dx, dz) || 0.001;
      // percepção
      if (z.think <= 0) {
        z.think = 0.25 + Math.random() * 0.15;
        const sees = P.alive && d < sight && E.los(z.x, z.z, P.x, P.z);
        if (sees || (P.alive && d < 2.2)) {
          if (z.state !== 'chase') { z.state = 'chase'; if (Math.random() < 0.6) PZ.Audio.groan(d, 1.15); }
          z.tx = P.x; z.tz = P.z; z.lostT = 0;
        } else if (z.state === 'chase') {
          z.lostT += 0.3;
          if (z.lostT > 6 && d > 5) { z.state = 'investigate'; }
          else { z.tx = P.x; z.tz = P.z; }
        }
        if (!P.alive && z.state === 'chase') z.state = 'wander';
      }
      if (z.groan <= 0) { z.groan = U.rand(5, 14); if (d < 35) PZ.Audio.groan(d, z.type === 'brute' ? 0.7 : 1); }

      let vx = 0, vz = 0, spd = z.spd;
      if (z.state === 'chase') {
        spd = z.chaseSpd;
        const contact = z.r + P.r + 0.45;
        if (d < contact) {
          vx = 0; vz = 0;
          if (z.atkT <= 0 && z.atkCd <= 0) z.atkT = 0.45;
        } else {
          const fd = d < 2.5 && E.los(z.x, z.z, P.x, P.z) ? null : E.flowDir(z.x, z.z);
          if (fd) { vx = fd[0]; vz = fd[1]; }
          else { vx = dx / d; vz = dz / d; }
          // sem caminho até o jogador: ataca a construção que estiver bloqueando
          if (z.blockedBy && z.blockedBy.struct && z.atkCd <= 0 && z.atkT <= 0) { z.atkT = 0.45; z.atkStruct = z.blockedBy.ref; }
        }
        z.rot = Math.atan2(dx, dz);
      } else if (z.state === 'investigate') {
        const tx = z.tx - z.x, tz = z.tz - z.z, td = Math.hypot(tx, tz);
        if (td < 1.5) { z.state = 'wander'; z.wanderT = U.rand(2, 5); }
        else { vx = tx / td; vz = tz / td; spd = z.spd * 1.3; z.rot = Math.atan2(tx, tz); }
      } else {
        z.wanderT -= dt;
        if (z.wanderT <= 0) {
          z.wanderT = U.rand(3, 8);
          if (Math.random() < 0.45) { z.tx = z.x; z.tz = z.z; }
          else { const a = Math.random() * 6.28; z.tx = z.x + Math.cos(a) * U.rand(3, 10); z.tz = z.z + Math.sin(a) * U.rand(3, 10); }
        }
        const tx = z.tx - z.x, tz = z.tz - z.z, td = Math.hypot(tx, tz);
        if (td > 0.6) { vx = tx / td; vz = tz / td; z.rot = Math.atan2(tx, tz); }
      }

      // ataque com preparação
      if (z.atkT > 0) {
        z.atkT -= dt;
        if (z.atkT <= 0) {
          z.atkCd = z.type === 'brute' ? 1.6 : 1.15;
          if (z.atkStruct) {
            const s = z.atkStruct; z.atkStruct = null;
            if (!s.dead) {
              G.damageStruct(s, z.type === 'brute' ? 45 : 14);
              PZ.Audio.hit(d);
              if (PZ.STRUCTS[s.type].spikes) E.damage(z, PZ.STRUCTS[s.type].spikes, 0, 0, 0);
            }
          } else if (d < z.r + P.r + 0.95 && P.alive) {
            G.hurtPlayer(z.dmg, z, ZT[z.type].infect);
          }
        }
      }

      // separação entre zumbis
      for (const o of G.zombies) {
        if (o === z || o.dead) continue;
        const ox = z.x - o.x, oz = z.z - o.z, od = ox * ox + oz * oz, m = z.r + o.r;
        if (od < m * m && od > 1e-6) { const k = (m - Math.sqrt(od)) * 0.5 / Math.sqrt(od); z.x += ox * k; z.z += oz * k; }
      }
      const slow = W.waterAt(z.x, z.z) ? 0.6 : 1;
      z.kx -= z.kx * Math.min(1, dt * 8); z.kz -= z.kz * Math.min(1, dt * 8);
      const ox = z.x, oz = z.z;
      E.move(z, (vx * spd * slow + z.kx) * dt, (vz * spd * slow + z.kz) * dt);
      const moved = Math.hypot(z.x - ox, z.z - oz);
      if ((vx || vz) && moved < spd * dt * 0.2) { z.stuckT += dt; if (z.stuckT > 1.5 && z.state !== 'chase') { z.wanderT = 0; z.stuckT = 0; } } else z.stuckT = 0;

      // modelo (invisível além da neblina)
      const far = PZ.G.viewDist || 150;
      h.group.visible = d < far;
      if (!h.group.visible) { if (d > 95 && z.state !== 'chase') z.remove = true; continue; }
      z.phase += dt * (moved / dt) * 2.6;
      h.group.position.set(z.x, 0, z.z);
      h.group.rotation.y += U.angDiff(z.rot, h.group.rotation.y) * Math.min(1, dt * 8);
      E.animHuman(h, z.phase, Math.min(1, moved / dt / 1.5) * 0.9 + 0.05, 'zombie');
      if (z.atkT > 0) { h.armL.rotation.x = -2.0; h.armR.rotation.x = -2.1; }
      const flash = z.hurt > 0;
      for (const m of h.mats) if (m.emissive) m.emissive.setHex(flash ? 0x550000 : 0x000000);

      if (d > 95 && z.state !== 'chase') z.remove = true;
    }
    for (const z of G.zombies) if (z.remove) G.scene.remove(z.h.group);
    G.zombies = G.zombies.filter(z => !z.remove);
  };

  // ================================================================
  // Animais (cervos)
  // ================================================================
  E.spawnDeer = (x, z) => {
    const G = PZ.G, m = M.deer();
    m.group.position.set(x, 0, z); G.scene.add(m.group);
    G.animals.push({ isAnimal: true, x, z, r: 0.45, hp: 70, max: 70, m, rot: Math.random() * 6.28, phase: 0, flee: 0, wanderT: 0, tx: x, tz: z, kx: 0, kz: 0, dead: false, deadT: 0, hurt: 0 });
  };
  E.animalDie = a => {
    a.dead = true; a.deadT = 0;
    E.blood(a.x, a.z, 1.5);
    PZ.G.dropItems(a.x, a.z, [{ id: 'carne_crua', n: U.randi(2, 4) }, { id: 'pano', n: 1 }]);
  };
  E.updateAnimals = (dt) => {
    const G = PZ.G, P = G.P;
    for (const a of G.animals) {
      if (a.dead) {
        a.deadT += dt;
        a.m.group.rotation.z = Math.min(1, a.deadT / 0.5) * Math.PI / 2;
        a.m.group.position.y = Math.min(1, a.deadT / 0.5) * 0.4;
        if (a.deadT > 60) a.remove = true;
        continue;
      }
      a.flee -= dt; a.wanderT -= dt; a.hurt -= dt;
      const dx = a.x - P.x, dz = a.z - P.z, d = Math.hypot(dx, dz) || 1;
      if (d < (P.sprinting ? 22 : 13) && P.alive) a.flee = 5;
      let vx = 0, vz = 0, spd = 1.2;
      if (a.flee > 0) { vx = dx / d; vz = dz / d; spd = 6.5; }
      else {
        if (a.wanderT <= 0) { a.wanderT = U.rand(3, 9); const ang = Math.random() * 6.28; a.tx = a.x + Math.cos(ang) * 8; a.tz = a.z + Math.sin(ang) * 8; if (Math.random() < 0.5) { a.tx = a.x; a.tz = a.z; } }
        const tx = a.tx - a.x, tz = a.tz - a.z, td = Math.hypot(tx, tz);
        if (td > 0.5) { vx = tx / td; vz = tz / td; }
      }
      a.kx -= a.kx * Math.min(1, dt * 8); a.kz -= a.kz * Math.min(1, dt * 8);
      const ox = a.x, oz = a.z;
      E.move(a, (vx * spd + a.kx) * dt, (vz * spd + a.kz) * dt);
      if (a.blockedBy && a.flee > 0) { const ang = Math.atan2(vx, vz) + U.rand(-1.5, 1.5); a.tx = a.x + Math.sin(ang) * 6; a.tz = a.z + Math.cos(ang) * 6; }
      const moved = Math.hypot(a.x - ox, a.z - oz);
      if (vx || vz) a.rot = Math.atan2(vx, vz);
      a.phase += moved * 3.2;
      const g = a.m.group;
      g.position.set(a.x, 0, a.z);
      g.rotation.y += U.angDiff(a.rot, g.rotation.y) * Math.min(1, dt * 6);
      const amp = Math.min(1, moved / dt / 3) * 0.7;
      a.m.legs.forEach((l, i) => { l.rotation.x = Math.sin(a.phase + (i % 2 ? Math.PI : 0) + (i > 1 ? 0.5 : 0)) * amp; });
      a.m.neck.rotation.x = -0.6 + (spd < 2 && !(vx || vz) ? 0.9 : 0);
      for (const m of a.m.mats) m.emissive.setHex(a.hurt > 0 ? 0x550000 : 0);
      if (d > 120) a.remove = true;
    }
    for (const a of G.animals) if (a.remove) G.scene.remove(a.m.group);
    G.animals = G.animals.filter(a => !a.remove);
  };
})(window.PZ);
