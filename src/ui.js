'use strict';
/* Planora Survival — interface: HUD, minimapa, mochila, criação e saque. */
(function (PZ) {
  const UI = PZ.UI = {};
  const $ = id => document.getElementById(id);
  UI.$ = $;
  const ITEMS = () => PZ.ITEMS;
  const CATS = [['gun', 'Armas de fogo'], ['melee', 'Corpo a corpo'], ['ammo', 'Munição'], ['med', 'Medicina'], ['food', 'Comida'], ['drink', 'Bebida'], ['tool', 'Ferramentas'], ['equip', 'Equipamento'], ['build', 'Construção'], ['mat', 'Materiais'], ['misc', 'Outros']];
  UI.icon = (id, cls = '') => PZ.ICONS && PZ.ICONS[id] ? `<img class="mi ${cls}" src="${PZ.ICONS[id]}" alt="">` : PZ.ITEMS[id].i;
  const fmtW = w => w < 1 ? `${Math.round(w * 1000)} g` : `${w.toFixed(1)} kg`;

  // ---------------- avisos ----------------
  UI.toast = (msg, cls = '') => {
    const box = $('toasts');
    const el = document.createElement('div');
    el.className = 'toast ' + cls; el.textContent = msg;
    box.appendChild(el);
    while (box.children.length > 4) box.removeChild(box.firstChild);
    setTimeout(() => el.classList.add('out'), 3000);
    setTimeout(() => el.remove(), 3500);
  };
  let lastPrompt = null;
  UI.prompt = html => {
    if (html === lastPrompt) return;
    lastPrompt = html;
    const el = $('prompt');
    if (!html) { el.classList.add('hidden'); return; }
    el.innerHTML = html; el.classList.remove('hidden');
  };
  UI.progress = (frac, label) => {
    const el = $('progress');
    if (frac == null) { el.classList.add('hidden'); return; }
    el.classList.remove('hidden');
    el.querySelector('.plbl').textContent = label;
    el.querySelector('.pfill').style.width = (frac * 100).toFixed(0) + '%';
  };
  UI.show = id => $(id).classList.remove('hidden');
  UI.hide = id => $(id).classList.add('hidden');
  UI.isPanelOpen = () => !$('inv').classList.contains('hidden') || !$('loot').classList.contains('hidden');

  // ---------------- HUD ----------------
  const statEls = {};
  document.querySelectorAll('.stat').forEach(el => { statEls[el.dataset.k] = { el, fill: el.querySelector('.fill') }; });
  UI.updateHud = G => {
    const P = G.P;
    for (const k in statEls) {
      const v = PZ.U.clamp(P[k], 0, 100);
      statEls[k].fill.style.width = v + '%';
      const low = k === 'infec' ? v > 60 : (k !== 'estamina' && v < 20);
      statEls[k].el.classList.toggle('low', low);
    }
    statEls.infec.el.classList.toggle('hidden', P.infec <= 0);
    const b = [];
    if (P.bleed) b.push('<span class="badge red">Sangrando</span>');
    if (P.infec > 0) b.push('<span class="badge green">Infectado</span>');
    if (G.weight() > G.capacity()) b.push('<span class="badge amber">Sobrecarregado</span>');
    if (P.energia < 15) b.push('<span class="badge amber">Exausto</span>');
    if (P.sick > 0) b.push('<span class="badge green">Enjoado</span>');
    if (G.indoors) b.push('<span class="badge amber">Abrigado</span>');
    const html = b.join('');
    if ($('badges').innerHTML !== html) $('badges').innerHTML = html;
    const h = G.hour();
    $('clock-time').textContent = `${String(Math.floor(h)).padStart(2, '0')}:${String(Math.floor((h % 1) * 60)).padStart(2, '0')}`;
    $('clock-day').textContent = `Dia ${G.day()}${G.isNight() ? ' · Noite' : ''}`;
    $('horde').classList.toggle('hidden', !G.hordeIncoming());
    // arma
    const e = G.equipped();
    const def = e ? ITEMS()[e.id] : null;
    $('w-name').textContent = def ? def.n : 'Mãos livres';
    if (def && def.cat === 'gun') {
      const reserve = G.count(def.ammo);
      $('w-ammo').innerHTML = G.reloadT > 0 ? 'Recarregando…' : `${e.ammo}<small> / ${reserve}</small>`;
    } else $('w-ammo').innerHTML = '';
    const dur = $('w-dur');
    if (def && def.dur) { dur.style.display = ''; dur.firstChild.style.width = (e.dur / def.dur * 100) + '%'; } else dur.style.display = 'none';
  };

  UI.renderHotbar = G => {
    const hb = $('hotbar');
    hb.innerHTML = '';
    G.hot.forEach((e, i) => {
      const el = document.createElement('div');
      el.className = 'slot' + (i === G.sel ? ' sel' : '');
      const def = e ? ITEMS()[e.id] : null;
      let inner = `<span class="k">${i + 1}</span>`;
      if (def) {
        inner += UI.icon(e.id);
        if (def.cat === 'gun') inner += `<span class="a">${e.ammo}</span>`;
        else if (def.dur) inner += `<span class="d"><i style="width:${(e.dur / def.dur * 100).toFixed(0)}%"></i></span>`;
      }
      el.innerHTML = inner;
      el.title = def ? def.n : 'Vazio';
      el.addEventListener('mousedown', ev => { ev.stopPropagation(); G.selectSlot(i); });
      hb.appendChild(el);
    });
  };

  // ---------------- minimapa ----------------
  const mctx = $('minimap').getContext('2d');
  UI.drawMinimap = G => {
    const W = G.W, P = G.P, S = 180, view = 110;
    const sx = P.x + 160 - view / 2, sz = P.z + 160 - view / 2, k = S / view;
    mctx.fillStyle = '#18201a'; mctx.fillRect(0, 0, S, S);
    mctx.imageSmoothingEnabled = false;
    mctx.drawImage(W.mapCanvas, sx, sz, view, view, 0, 0, S, S);
    const dot = (x, z, c, r) => { mctx.fillStyle = c; mctx.beginPath(); mctx.arc((x + 160 - sx) * k, (z + 160 - sz) * k, r, 0, 7); mctx.fill(); };
    for (const s of G.structs) dot(s.x, s.z, s.type === 'fogueira' ? '#ffa040' : '#d9a441', 2);
    for (const b of G.bags) dot(b.x, b.z, '#e6e1d3', 1.6);
    for (const z of G.zombies) if (!z.dead && (z.state === 'chase' || PZ.U.dist(z.x, z.z, P.x, P.z) < 18)) dot(z.x, z.z, '#d23a2f', 2.2);
    const cx = S / 2, cz = S / 2;
    mctx.save(); mctx.translate(cx, cz); mctx.rotate(-P.rot + Math.PI);
    mctx.fillStyle = '#fff'; mctx.strokeStyle = '#000'; mctx.lineWidth = 1.2;
    mctx.beginPath(); mctx.moveTo(0, -6); mctx.lineTo(4, 4); mctx.lineTo(0, 2); mctx.lineTo(-4, 4); mctx.closePath(); mctx.fill(); mctx.stroke();
    mctx.restore();
    mctx.strokeStyle = 'rgba(214,196,150,0.25)'; mctx.strokeRect(0.5, 0.5, S - 1, S - 1);
  };

  // ---------------- mochila ----------------
  let invTab = 'items', selEntry = null, selRecipe = null;
  UI.openInv = (G, tab) => {
    if (tab) invTab = tab;
    UI.hide('loot');
    UI.show('inv');
    UI.renderInv(G);
  };
  UI.closeInv = () => UI.hide('inv');
  document.querySelectorAll('#inv .tab').forEach(b => b.addEventListener('click', () => { invTab = b.dataset.tab; UI.renderInv(PZ.G); }));
  document.querySelectorAll('[data-close]').forEach(b => b.addEventListener('click', () => { UI.hide(b.dataset.close); if (b.dataset.close === 'loot') PZ.G.lootCont = null; }));

  function describe(def) {
    const p = [];
    if (def.use) {
      const u = def.use, names = { fome: 'Fome', sede: 'Sede', vida: 'Vida', energia: 'Energia', infec: 'Infecção' };
      for (const k in names) if (u[k]) p.push([names[k], (u[k] > 0 ? '+' : '') + u[k]]);
      if (u.bleed) p.push(['Sangramento', 'estanca']);
      if (def.sick) p.push(['Risco', `${Math.round(def.sick * 100)}% de enjoo`]);
    }
    if (def.cat === 'melee') { p.push(['Dano', def.dmg]); p.push(['Alcance', def.range + ' m']); p.push(['Golpes/s', (1 / def.rate).toFixed(1)]); }
    if (def.cat === 'gun') {
      p.push(['Dano', def.pellets ? `${def.dmg} × ${def.pellets}` : def.dmg]);
      p.push(['Pente', def.mag]); p.push(['Munição', ITEMS()[def.ammo].n]);
      p.push(['Ruído', def.noise > 20 ? 'Alto' : 'Silencioso']);
    }
    if (def.cap) p.push(['Capacidade', `+${def.cap} kg`]);
    if (def.armor) p.push(['Proteção', `${def.armor * 100}%`]);
    p.push(['Peso', fmtW(def.w)]);
    return p;
  }

  UI.renderInv = G => {
    document.querySelectorAll('#inv .tab').forEach(b => b.classList.toggle('on', b.dataset.tab === invTab));
    $('tab-items').classList.toggle('hidden', invTab !== 'items');
    $('tab-craft').classList.toggle('hidden', invTab !== 'craft');
    const w = G.weight(), cap = G.capacity();
    $('inv-weight').textContent = `${w.toFixed(1)} / ${cap} kg`;
    const wf = document.querySelector('#inv .wfill');
    wf.style.width = Math.min(100, w / cap * 100) + '%'; wf.classList.toggle('over', w > cap);
    if (invTab === 'items') renderItems(G); else renderCraft(G);
  };

  function itemRow(e, onClick, on) {
    const def = ITEMS()[e.id];
    const row = document.createElement('div');
    row.className = 'row' + (on ? ' on' : '');
    let extra = '';
    if (def.cat === 'gun') extra = `<small>${e.ammo}/${def.mag}</small>`;
    else if (def.dur) extra = `<small>${Math.round(e.dur / def.dur * 100)}%</small>`;
    if (PZ.G.isEquippedGear(e)) extra += '<small>equipado</small>';
    row.innerHTML = `<span class="ic">${UI.icon(e.id)}</span><span class="nm">${def.n}${extra}</span><span class="q">${e.n > 1 ? '×' + e.n : ''}</span><span class="wt">${fmtW(def.w * e.n)}</span>`;
    row.addEventListener('click', onClick);
    return row;
  }

  function renderItems(G) {
    const list = $('inv-list'); list.innerHTML = '';
    if (selEntry && !G.inv.includes(selEntry)) selEntry = null;
    if (!G.inv.length) list.innerHTML = '<div class="empty">Sua mochila está vazia. Revistar casas e carros é o jeito mais rápido de conseguir suprimentos.</div>';
    for (const [cat, label] of CATS) {
      const items = G.inv.filter(e => ITEMS()[e.id].cat === cat);
      if (!items.length) continue;
      const h = document.createElement('div'); h.className = 'cat'; h.textContent = label; list.appendChild(h);
      for (const e of items) list.appendChild(itemRow(e, () => { selEntry = e; renderItems(G); }, e === selEntry));
    }
    const det = $('inv-detail'); det.innerHTML = '';
    if (!selEntry) { det.innerHTML = '<p>Selecione um item para ver detalhes e ações.</p>'; return; }
    const def = ITEMS()[selEntry.id];
    det.innerHTML = `<div class="big">${UI.icon(selEntry.id)}</div><h3>${def.n}</h3>${def.desc ? `<p>${def.desc}</p>` : ''}<div class="props">${describe(def).map(([a, b]) => `<span>${a}</span><span>${b}</span>`).join('')}</div><div class="acts"></div>`;
    const acts = det.querySelector('.acts');
    const btn = (label, fn, ghost) => { const b = document.createElement('button'); b.className = 'btn' + (ghost ? ' ghost' : ''); b.textContent = label; b.addEventListener('click', () => { fn(); UI.renderInv(G); }); acts.appendChild(b); };
    if (def.use) btn(def.cat === 'food' ? 'Comer' : def.cat === 'drink' ? 'Beber' : 'Usar', () => G.useItem(selEntry));
    if (def.cat === 'melee' || def.cat === 'gun') {
      const slot = G.hot.indexOf(selEntry);
      if (slot >= 0) btn(`Tirar do slot ${slot + 1}`, () => { G.hot[slot] = null; G.hotDirty = true; }, true);
      else btn('Pôr na barra', () => G.assignHot(selEntry));
    }
    if (def.cat === 'gun' && selEntry.ammo > 0) btn('Descarregar', () => G.unload(selEntry), true);
    if (def.cat === 'equip') btn(G.isEquippedGear(selEntry) ? 'Desequipar' : 'Equipar', () => G.toggleGear(selEntry));
    if (def.build) btn('Construir', () => { UI.closeInv(); G.startBuild(selEntry); });
    btn('Largar 1', () => G.drop(selEntry, 1), true);
    if (selEntry.n > 1) btn('Largar tudo', () => G.drop(selEntry, selEntry.n), true);
  }

  function renderCraft(G) {
    const list = $('craft-list'); list.innerHTML = '';
    const groups = [['Geral', r => !r.bench && !r.fire], ['Fogueira', r => r.fire], ['Bancada de trabalho', r => r.bench]];
    for (const [label, f] of groups) {
      const h = document.createElement('div'); h.className = 'cat'; h.textContent = label; list.appendChild(h);
      for (const r of PZ.RECIPES.filter(f)) {
        const def = ITEMS()[r.id], st = G.craftStatus(r);
        const row = document.createElement('div');
        row.className = 'row' + (r === selRecipe ? ' on' : '') + (st.ok ? '' : ' dim');
        row.innerHTML = `<span class="ic">${UI.icon(r.id)}</span><span class="nm">${def.n}${r.out > 1 ? `<small>×${r.out}</small>` : ''}</span><span class="q">${st.ok ? '✔' : ''}</span><span class="wt">${st.station || ''}</span>`;
        row.addEventListener('click', () => { selRecipe = r; renderCraft(G); });
        list.appendChild(row);
      }
    }
    const det = $('craft-detail'); det.innerHTML = '';
    if (!selRecipe) { det.innerHTML = '<p>Escolha uma receita. Algumas exigem estar perto de uma fogueira ou bancada, ou ter um martelo.</p>'; return; }
    const r = selRecipe, def = ITEMS()[r.id], st = G.craftStatus(r);
    const reqs = Object.keys(r.req).map(k => { const have = G.count(k); return `<div class="req"><span>${UI.icon(k, 'sm')} ${ITEMS()[k].n}</span><span class="${have >= r.req[k] ? 'ok' : 'no'}">${have}/${r.req[k]}</span></div>`; });
    if (r.tool) reqs.push(`<div class="req"><span>${ITEMS()[r.tool].i} ${ITEMS()[r.tool].n} (ferramenta)</span><span class="${G.count(r.tool) ? 'ok' : 'no'}">${G.count(r.tool) ? 'OK' : 'falta'}</span></div>`);
    if (r.fire) reqs.push(`<div class="req"><span>🔥 Perto de fogueira acesa</span><span class="${st.fire ? 'ok' : 'no'}">${st.fire ? 'OK' : 'não'}</span></div>`);
    if (r.bench) reqs.push(`<div class="req"><span>🛠️ Perto de bancada</span><span class="${st.bench ? 'ok' : 'no'}">${st.bench ? 'OK' : 'não'}</span></div>`);
    det.innerHTML = `<div class="big">${UI.icon(r.id)}</div><h3>${def.n}${r.out > 1 ? ' ×' + r.out : ''}</h3>${def.desc ? `<p>${def.desc}</p>` : ''}<div class="props">${describe(def).map(([a, b]) => `<span>${a}</span><span>${b}</span>`).join('')}</div><div class="reqs">${reqs.join('')}</div><div class="acts"></div>`;
    const b = document.createElement('button'); b.className = 'btn'; b.textContent = 'Criar'; b.disabled = !st.ok;
    b.addEventListener('click', () => { G.craft(r); UI.renderInv(G); });
    det.querySelector('.acts').appendChild(b);
  }

  // ---------------- saque ----------------
  UI.openLoot = (G, cont) => {
    G.lootCont = cont;
    UI.hide('inv');
    UI.show('loot');
    UI.renderLoot(G);
  };
  UI.renderLoot = G => {
    const c = G.lootCont;
    if (!c) return;
    $('loot-title').textContent = c.name;
    const list = $('loot-list'); list.innerHTML = '';
    if (!c.items.length) list.innerHTML = '<div class="empty">Vazio.</div>';
    c.items.forEach(e => list.appendChild(itemRow(e, () => { G.takeFrom(c, e); UI.renderLoot(G); })));
    const inv = $('loot-inv'); inv.innerHTML = '';
    if (!G.inv.length) inv.innerHTML = '<div class="empty">Nada na mochila.</div>';
    G.inv.forEach(e => inv.appendChild(itemRow(e, () => { G.storeIn(c, e); UI.renderLoot(G); })));
    $('loot-weight').textContent = `${G.weight().toFixed(1)} / ${G.capacity()} kg`;
    $('loot-all').disabled = !c.items.length;
  };
  $('loot-all').addEventListener('click', () => { PZ.G.takeAll(); });
})(window.PZ);
