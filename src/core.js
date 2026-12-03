'use strict';
/* Planora Survival — núcleo: utilidades, ruído, texturas procedurais e áudio. */
window.PZ = window.PZ || {};
(function (PZ) {
  // ================================================================
  // Utilidades
  // ================================================================
  const U = PZ.U = {};
  U.clamp = (v, a, b) => v < a ? a : v > b ? b : v;
  U.lerp = (a, b, t) => a + (b - a) * t;
  U.rand = (a, b) => a + Math.random() * (b - a);
  U.randi = (a, b) => Math.floor(U.rand(a, b + 1));
  U.pick = arr => arr[Math.floor(Math.random() * arr.length)];
  U.dist = (ax, az, bx, bz) => Math.hypot(ax - bx, az - bz);
  U.angDiff = (a, b) => { let d = a - b; while (d > Math.PI) d -= Math.PI * 2; while (d < -Math.PI) d += Math.PI * 2; return d; };
  U.smooth = (a, b, x) => { const t = U.clamp((x - a) / (b - a), 0, 1); return t * t * (3 - 2 * t); };

  U.hash2 = (x, y, s) => {
    let h = (Math.imul(x | 0, 374761393) + Math.imul(y | 0, 668265263) + Math.imul(s | 0, 982451653)) | 0;
    h = Math.imul(h ^ (h >>> 13), 1274126177);
    h ^= h >>> 16;
    return (h >>> 0) / 4294967296;
  };
  U.vnoise = (x, y, s) => {
    const xi = Math.floor(x), yi = Math.floor(y), xf = x - xi, yf = y - yi;
    const u = xf * xf * (3 - 2 * xf), v = yf * yf * (3 - 2 * yf);
    const a = U.hash2(xi, yi, s), b = U.hash2(xi + 1, yi, s), c = U.hash2(xi, yi + 1, s), d = U.hash2(xi + 1, yi + 1, s);
    return a + (b - a) * u + (c - a) * v + (a - b - c + d) * u * v;
  };
  U.fbm = (x, y, s, oct = 4) => {
    let sum = 0, amp = 1, f = 1, norm = 0;
    for (let i = 0; i < oct; i++) { sum += U.vnoise(x * f, y * f, s + i * 131) * amp; norm += amp; amp *= 0.5; f *= 2; }
    return sum / norm;
  };
  U.rng = a => () => { a |= 0; a = (a + 0x6D2B79F5) | 0; let t = Math.imul(a ^ (a >>> 15), 1 | a); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296; };
  U.weighted = (rng, list) => {
    let tot = 0; for (const e of list) tot += e[1];
    let r = rng() * tot;
    for (const e of list) { r -= e[1]; if (r <= 0) return e; }
    return list[list.length - 1];
  };

  // ================================================================
  // Texturas procedurais (canvas)
  // ================================================================
  function canvasTex(size, draw, repeat = true) {
    const c = document.createElement('canvas');
    c.width = c.height = size;
    const g = c.getContext('2d');
    draw(g, size);
    const t = new THREE.CanvasTexture(c);
    if (repeat) { t.wrapS = t.wrapT = THREE.RepeatWrapping; }
    t.encoding = THREE.sRGBEncoding;
    t.anisotropy = 8;
    return t;
  }
  function speckle(g, n, size, colors, rmin, rmax, alpha = 1) {
    g.globalAlpha = alpha;
    for (let i = 0; i < n; i++) {
      g.fillStyle = colors[(Math.random() * colors.length) | 0];
      const r = rmin + Math.random() * (rmax - rmin);
      g.fillRect(Math.random() * size, Math.random() * size, r, r);
    }
    g.globalAlpha = 1;
  }
  function blotches(g, n, size, colors, rmin, rmax, alpha) {
    for (let i = 0; i < n; i++) {
      g.globalAlpha = alpha * Math.random();
      g.fillStyle = colors[(Math.random() * colors.length) | 0];
      const x = Math.random() * size, y = Math.random() * size, r = rmin + Math.random() * (rmax - rmin);
      for (const [ox, oy] of [[0, 0], [size, 0], [-size, 0], [0, size], [0, -size]]) {
        g.beginPath(); g.arc(x + ox, y + oy, r, 0, Math.PI * 2); g.fill();
      }
    }
    g.globalAlpha = 1;
  }

  PZ.makeTextures = function () {
    const T = {};
    T.grass = canvasTex(512, (g, s) => {
      g.fillStyle = '#56683a'; g.fillRect(0, 0, s, s);
      blotches(g, 70, s, ['#4a5d30', '#62733f', '#6f7445', '#4f6233'], 20, 70, 0.5);
      const cols = ['#3d5226', '#5b7038', '#6c7f45', '#48602f', '#7d8650', '#566b35', '#344a20', '#8a8a55'];
      g.lineWidth = 1.2;
      for (let i = 0; i < 14000; i++) {
        g.strokeStyle = cols[(Math.random() * cols.length) | 0];
        g.globalAlpha = 0.45 + Math.random() * 0.4;
        const x = Math.random() * s, y = Math.random() * s, l = 3 + Math.random() * 7, a = -Math.PI / 2 + (Math.random() - 0.5) * 1.2;
        g.beginPath(); g.moveTo(x, y); g.lineTo(x + Math.cos(a) * l, y + Math.sin(a) * l); g.stroke();
      }
      g.globalAlpha = 1;
      speckle(g, 500, s, ['#6b5a3c', '#7a6848', '#5a4c33'], 1, 3, 0.6);
    });
    T.asphalt = canvasTex(256, (g, s) => {
      g.fillStyle = '#3a3a3c'; g.fillRect(0, 0, s, s);
      blotches(g, 30, s, ['#2f2f31', '#454547', '#38383a'], 10, 40, 0.5);
      speckle(g, 9000, s, ['#2a2a2b', '#4a4a4c', '#555557', '#303032', '#606062'], 1, 2, 0.8);
      g.strokeStyle = 'rgba(20,20,20,0.6)'; g.lineWidth = 1;
      for (let i = 0; i < 6; i++) {
        let x = Math.random() * s, y = Math.random() * s;
        g.beginPath(); g.moveTo(x, y);
        for (let k = 0; k < 8; k++) { x += (Math.random() - 0.5) * 30; y += (Math.random() - 0.5) * 30; g.lineTo(x, y); }
        g.stroke();
      }
    });
    T.concrete = canvasTex(256, (g, s) => {
      g.fillStyle = '#9b988f'; g.fillRect(0, 0, s, s);
      blotches(g, 40, s, ['#8a877e', '#a8a59c', '#7d7a72'], 10, 40, 0.18);
      speckle(g, 5000, s, ['#7f7c74', '#b0ada4', '#8f8c84'], 1, 2, 0.6);
      g.strokeStyle = 'rgba(60,58,54,0.5)'; g.lineWidth = 2;
      g.strokeRect(0, 0, s, s);
    });
    T.dirt = canvasTex(256, (g, s) => {
      g.fillStyle = '#6e5b40'; g.fillRect(0, 0, s, s);
      blotches(g, 50, s, ['#5e4c34', '#7d6a4c', '#665238'], 8, 36, 0.5);
      speckle(g, 6000, s, ['#4f3f2a', '#8a7655', '#5b4a33', '#9a8866'], 1, 3, 0.7);
    });
    T.sand = canvasTex(256, (g, s) => {
      g.fillStyle = '#a89470'; g.fillRect(0, 0, s, s);
      blotches(g, 40, s, ['#9a8664', '#b7a37f'], 10, 40, 0.4);
      speckle(g, 7000, s, ['#8c7a5a', '#c2b08c', '#a08c69'], 1, 2, 0.6);
    });
    T.wood = canvasTex(256, (g, s) => {
      const pw = 32;
      for (let x = 0; x < s; x += pw) {
        const base = 120 + Math.random() * 40;
        g.fillStyle = `rgb(${base | 0},${base * 0.72 | 0},${base * 0.45 | 0})`;
        g.fillRect(x, 0, pw, s);
        g.strokeStyle = 'rgba(50,30,15,0.25)'; g.lineWidth = 1;
        for (let k = 0; k < 6; k++) { const gx = x + 3 + Math.random() * (pw - 6); g.beginPath(); g.moveTo(gx, 0); g.bezierCurveTo(gx + 3, s * 0.3, gx - 3, s * 0.6, gx + 1, s); g.stroke(); }
        g.fillStyle = 'rgba(30,18,8,0.8)'; g.fillRect(x, 0, 2, s);
        const cut = Math.random() * s; g.fillRect(x, cut, pw, 2);
      }
      speckle(g, 1500, s, ['rgba(40,25,10,0.5)', 'rgba(200,170,120,0.3)'], 1, 2);
    });
    T.plaster = canvasTex(256, (g, s) => {
      g.fillStyle = '#e8e4da'; g.fillRect(0, 0, s, s);
      blotches(g, 90, s, ['#d6d1c4', '#f2efe6', '#c9c3b4'], 4, 22, 0.16);
      speckle(g, 4000, s, ['#cfcabd', '#f5f3ec', '#bdb7a8'], 1, 2, 0.5);
      // sujeira escorrida
      for (let i = 0; i < 8; i++) {
        const x = Math.random() * s, w = 4 + Math.random() * 14;
        const gr = g.createLinearGradient(0, 0, 0, s);
        gr.addColorStop(0, 'rgba(90,80,60,0)'); gr.addColorStop(1, 'rgba(90,80,60,0.22)');
        g.fillStyle = gr; g.fillRect(x, 0, w, s);
      }
    });
    T.brick = canvasTex(256, (g, s) => {
      g.fillStyle = '#8d8478'; g.fillRect(0, 0, s, s);
      const bh = 16, bw = 48;
      for (let y = 0, row = 0; y < s; y += bh, row++) {
        for (let x = -(row % 2) * bw / 2; x < s; x += bw) {
          const r = 150 + Math.random() * 40;
          g.fillStyle = `rgb(${r | 0},${r * 0.48 | 0},${r * 0.36 | 0})`;
          g.fillRect(x + 1, y + 1, bw - 2, bh - 2);
        }
      }
      speckle(g, 3000, s, ['rgba(40,20,10,0.4)', 'rgba(220,180,150,0.25)'], 1, 2);
    });
    T.roof = canvasTex(256, (g, s) => {
      g.fillStyle = '#ffffff'; g.fillRect(0, 0, s, s);
      const th = 20, tw = 32;
      for (let y = 0, row = 0; y < s; y += th, row++) {
        for (let x = -(row % 2) * tw / 2; x < s; x += tw) {
          const v = 150 + Math.random() * 45;
          const gr = g.createLinearGradient(0, y, 0, y + th);
          gr.addColorStop(0, `rgb(${v | 0},${v | 0},${v | 0})`); gr.addColorStop(1, `rgb(${v * 0.8 | 0},${v * 0.8 | 0},${v * 0.8 | 0})`);
          g.fillStyle = gr; g.fillRect(x + 1, y, tw - 2, th - 1);
        }
      }
      blotches(g, 25, s, ['#5a5a40', '#404030'], 6, 26, 0.35);
    });
    T.tile = canvasTex(256, (g, s) => {
      const n = 4, ts = s / n;
      for (let y = 0; y < n; y++) for (let x = 0; x < n; x++) {
        const v = 200 + Math.random() * 25;
        g.fillStyle = `rgb(${v | 0},${v * 0.96 | 0},${v * 0.88 | 0})`; g.fillRect(x * ts, y * ts, ts, ts);
      }
      g.strokeStyle = '#8a8478'; g.lineWidth = 2;
      for (let k = 0; k <= n; k++) { g.beginPath(); g.moveTo(k * ts, 0); g.lineTo(k * ts, s); g.moveTo(0, k * ts); g.lineTo(s, k * ts); g.stroke(); }
      speckle(g, 1500, s, ['rgba(90,80,60,0.25)', 'rgba(255,255,255,0.2)'], 1, 2);
    });
    T.metal = canvasTex(128, (g, s) => {
      g.fillStyle = '#cfcfcf'; g.fillRect(0, 0, s, s);
      speckle(g, 1500, s, ['#b5b5b5', '#e6e6e6', '#a0a0a0'], 1, 2, 0.6);
      blotches(g, 10, s, ['#8a5a30', '#6d4422'], 3, 12, 0.5);
    });
    T.bark = canvasTex(128, (g, s) => {
      g.fillStyle = '#5a4430'; g.fillRect(0, 0, s, s);
      g.strokeStyle = 'rgba(25,15,8,0.6)'; g.lineWidth = 2;
      for (let i = 0; i < 26; i++) { const x = Math.random() * s; g.beginPath(); g.moveTo(x, 0); g.lineTo(x + (Math.random() - 0.5) * 10, s); g.stroke(); }
      speckle(g, 800, s, ['#6e5640', '#3e2e20'], 1, 3, 0.7);
    });
    T.blood = canvasTex(128, (g, s) => {
      g.clearRect(0, 0, s, s);
      for (let i = 0; i < 18; i++) {
        const r = 6 + Math.random() * 22, a = Math.random() * Math.PI * 2, d = Math.random() * 30;
        g.fillStyle = `rgba(${90 + Math.random() * 40 | 0},6,8,${0.5 + Math.random() * 0.4})`;
        g.beginPath(); g.arc(s / 2 + Math.cos(a) * d, s / 2 + Math.sin(a) * d, r, 0, Math.PI * 2); g.fill();
      }
      for (let i = 0; i < 30; i++) {
        g.fillStyle = 'rgba(110,8,10,0.7)';
        const a = Math.random() * Math.PI * 2, d = 30 + Math.random() * 30;
        g.beginPath(); g.arc(s / 2 + Math.cos(a) * d, s / 2 + Math.sin(a) * d, 1 + Math.random() * 3, 0, Math.PI * 2); g.fill();
      }
    }, false);
    T.flash = canvasTex(64, (g, s) => {
      const gr = g.createRadialGradient(s / 2, s / 2, 0, s / 2, s / 2, s / 2);
      gr.addColorStop(0, 'rgba(255,255,230,1)'); gr.addColorStop(0.3, 'rgba(255,200,90,0.8)'); gr.addColorStop(1, 'rgba(255,120,20,0)');
      g.fillStyle = gr; g.fillRect(0, 0, s, s);
    }, false);
    T.flash.encoding = THREE.LinearEncoding;
    T.soft = canvasTex(64, (g, s) => {
      const gr = g.createRadialGradient(s / 2, s / 2, 0, s / 2, s / 2, s / 2);
      gr.addColorStop(0, 'rgba(255,255,255,1)'); gr.addColorStop(1, 'rgba(255,255,255,0)');
      g.fillStyle = gr; g.fillRect(0, 0, s, s);
    }, false);
    return T;
  };

  // ================================================================
  // Áudio sintetizado (WebAudio)
  // ================================================================
  const A = PZ.Audio = { ctx: null, master: null, muted: false, noise: null, wind: null };
  A.init = function () {
    if (A.ctx) { if (A.ctx.state === 'suspended') A.ctx.resume(); return; }
    try {
      A.ctx = new (window.AudioContext || window.webkitAudioContext)();
      A.master = A.ctx.createGain(); A.master.gain.value = 0.7; A.master.connect(A.ctx.destination);
      const len = A.ctx.sampleRate * 2;
      A.noise = A.ctx.createBuffer(1, len, A.ctx.sampleRate);
      const d = A.noise.getChannelData(0);
      for (let i = 0; i < len; i++) d[i] = Math.random() * 2 - 1;
      // vento ambiente
      const src = A.ctx.createBufferSource(); src.buffer = A.noise; src.loop = true;
      const f = A.ctx.createBiquadFilter(); f.type = 'lowpass'; f.frequency.value = 380;
      const g = A.ctx.createGain(); g.gain.value = 0.035;
      const lfo = A.ctx.createOscillator(); lfo.frequency.value = 0.08;
      const lg = A.ctx.createGain(); lg.gain.value = 0.025;
      lfo.connect(lg).connect(g.gain);
      src.connect(f).connect(g).connect(A.master);
      src.start(); lfo.start();
      A.wind = g;
    } catch (e) { A.ctx = null; }
  };
  A.setMuted = m => { A.muted = m; if (A.master) A.master.gain.value = m ? 0 : 0.7; };
  const ok = () => A.ctx && !A.muted;
  const vol = d => d == null ? 1 : U.clamp(1 - d / 60, 0, 1) ** 1.5;

  function noiseBurst({ dur = 0.2, freq = 1000, type = 'lowpass', q = 1, gain = 0.5, sweepTo = null, delay = 0 }) {
    const t = A.ctx.currentTime + delay;
    const s = A.ctx.createBufferSource(); s.buffer = A.noise;
    s.playbackRate.value = 0.8 + Math.random() * 0.4;
    const f = A.ctx.createBiquadFilter(); f.type = type; f.frequency.setValueAtTime(freq, t); f.Q.value = q;
    if (sweepTo) f.frequency.exponentialRampToValueAtTime(sweepTo, t + dur);
    const g = A.ctx.createGain(); g.gain.setValueAtTime(gain, t); g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
    s.connect(f).connect(g).connect(A.master);
    s.start(t, Math.random()); s.stop(t + dur + 0.05);
  }
  function tone({ freq = 440, to = null, dur = 0.2, type = 'sine', gain = 0.2, delay = 0, attack = 0.005 }) {
    const t = A.ctx.currentTime + delay;
    const o = A.ctx.createOscillator(); o.type = type; o.frequency.setValueAtTime(freq, t);
    if (to) o.frequency.exponentialRampToValueAtTime(to, t + dur);
    const g = A.ctx.createGain(); g.gain.setValueAtTime(0.0001, t); g.gain.exponentialRampToValueAtTime(gain, t + attack); g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
    o.connect(g).connect(A.master); o.start(t); o.stop(t + dur + 0.05);
  }

  A.shot = (kind) => {
    if (!ok()) return;
    const big = kind === 'rifle' ? 1.3 : kind === 'espingarda' ? 1.2 : 1;
    noiseBurst({ dur: 0.35 * big, freq: 4000, sweepTo: 200, gain: 0.9 });
    tone({ freq: 140 * (2 - big * 0.7), to: 40, dur: 0.18 * big, type: 'triangle', gain: 0.7 });
    noiseBurst({ dur: 0.9, freq: 500, sweepTo: 120, gain: 0.08, delay: 0.05 }); // eco
  };
  A.bow = () => { if (!ok()) return; tone({ freq: 210, to: 90, dur: 0.18, type: 'triangle', gain: 0.25 }); noiseBurst({ dur: 0.12, freq: 2500, type: 'bandpass', gain: 0.1 }); };
  A.swing = () => { if (!ok()) return; noiseBurst({ dur: 0.16, freq: 600, type: 'bandpass', q: 2, sweepTo: 1800, gain: 0.12 }); };
  A.hit = (d) => { if (!ok()) return; const v = vol(d); noiseBurst({ dur: 0.1, freq: 700, gain: 0.5 * v }); tone({ freq: 110, to: 60, dur: 0.1, type: 'sine', gain: 0.4 * v }); };
  A.chop = () => { if (!ok()) return; tone({ freq: 220, to: 120, dur: 0.09, type: 'triangle', gain: 0.4 }); noiseBurst({ dur: 0.07, freq: 1800, type: 'bandpass', gain: 0.25 }); };
  A.stone = () => { if (!ok()) return; tone({ freq: 900, to: 500, dur: 0.06, type: 'square', gain: 0.06 }); noiseBurst({ dur: 0.08, freq: 3000, type: 'highpass', gain: 0.2 }); };
  A.metal = () => { if (!ok()) return; tone({ freq: 620, dur: 0.3, type: 'square', gain: 0.04 }); tone({ freq: 931, dur: 0.25, type: 'sine', gain: 0.05 }); };
  A.reload = () => { if (!ok()) return; noiseBurst({ dur: 0.04, freq: 3500, type: 'highpass', gain: 0.3 }); noiseBurst({ dur: 0.05, freq: 2500, type: 'highpass', gain: 0.35, delay: 0.35 }); };
  A.empty = () => { if (!ok()) return; noiseBurst({ dur: 0.03, freq: 4000, type: 'highpass', gain: 0.2 }); };
  A.pickup = () => { if (!ok()) return; noiseBurst({ dur: 0.08, freq: 1500, type: 'bandpass', gain: 0.12 }); };
  A.open = () => { if (!ok()) return; tone({ freq: 180, to: 140, dur: 0.25, type: 'sawtooth', gain: 0.03 }); noiseBurst({ dur: 0.2, freq: 900, type: 'bandpass', gain: 0.08 }); };
  A.eat = () => { if (!ok()) return; for (let i = 0; i < 3; i++) noiseBurst({ dur: 0.06, freq: 1200, type: 'bandpass', gain: 0.12, delay: i * 0.13 }); };
  A.drink = () => { if (!ok()) return; for (let i = 0; i < 3; i++) tone({ freq: 300 + i * 40, to: 180, dur: 0.12, gain: 0.08, delay: i * 0.16 }); };
  A.hurt = () => { if (!ok()) return; tone({ freq: 170, to: 110, dur: 0.22, type: 'sawtooth', gain: 0.12 }); noiseBurst({ dur: 0.12, freq: 500, gain: 0.3 }); };
  A.build = () => { if (!ok()) return; for (let i = 0; i < 3; i++) { tone({ freq: 260, to: 160, dur: 0.07, type: 'triangle', gain: 0.3, delay: i * 0.15 }); } };
  A.breakS = () => { if (!ok()) return; noiseBurst({ dur: 0.5, freq: 1200, sweepTo: 200, gain: 0.5 }); };
  A.step = () => { if (!ok()) return; noiseBurst({ dur: 0.05, freq: 900, type: 'bandpass', gain: 0.025 }); };
  A.groan = (d, pitch = 1) => {
    if (!ok()) return;
    const v = vol(d) * 0.22;
    if (v < 0.01) return;
    const t = A.ctx.currentTime;
    const o = A.ctx.createOscillator(); o.type = 'sawtooth';
    const base = (70 + Math.random() * 40) * pitch;
    o.frequency.setValueAtTime(base, t);
    o.frequency.linearRampToValueAtTime(base * (0.75 + Math.random() * 0.2), t + 1.1);
    const lfo = A.ctx.createOscillator(); lfo.frequency.value = 5 + Math.random() * 4;
    const lg = A.ctx.createGain(); lg.gain.value = 6; lfo.connect(lg).connect(o.frequency);
    const f = A.ctx.createBiquadFilter(); f.type = 'bandpass'; f.frequency.value = 450 + Math.random() * 300; f.Q.value = 2.5;
    const g = A.ctx.createGain(); g.gain.setValueAtTime(0.0001, t); g.gain.linearRampToValueAtTime(v, t + 0.25); g.gain.linearRampToValueAtTime(0.0001, t + 1.2);
    o.connect(f).connect(g).connect(A.master);
    o.start(t); lfo.start(t); o.stop(t + 1.3); lfo.stop(t + 1.3);
  };
  A.scream = () => { if (!ok()) return; tone({ freq: 380, to: 200, dur: 0.7, type: 'sawtooth', gain: 0.06 }); noiseBurst({ dur: 0.6, freq: 1200, type: 'bandpass', q: 3, gain: 0.12 }); };
  A.cricket = () => { if (!ok()) return; for (let i = 0; i < 3; i++) tone({ freq: 4200 + Math.random() * 300, dur: 0.04, gain: 0.008, delay: i * 0.07 }); };
  A.alarm = () => { if (!ok()) return; for (let i = 0; i < 4; i++) tone({ freq: i % 2 ? 300 : 240, dur: 0.5, type: 'sawtooth', gain: 0.04, delay: i * 0.5 }); };
  A.sleep = () => { if (!ok()) return; tone({ freq: 330, to: 220, dur: 1.5, gain: 0.06 }); };
})(window.PZ);
