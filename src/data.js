'use strict';
/* Planora Survival — dados: itens, receitas, tabelas de saque. */
(function (PZ) {
  // cat: food | drink | med | melee | gun | ammo | mat | tool | equip | build | misc
  PZ.ITEMS = {
    // ---- comida e bebida
    agua:        { n: 'Garrafa de água', i: '💧', cat: 'drink', w: 0.6, stack: 5, use: { sede: 40 }, leaves: 'garrafa' },
    agua_suja:   { n: 'Água suja', i: '🫙', cat: 'drink', w: 0.6, stack: 5, use: { sede: 30 }, sick: 0.35, leaves: 'garrafa', desc: 'Ferva na fogueira para beber com segurança.' },
    garrafa:     { n: 'Garrafa vazia', i: '🍶', cat: 'misc', w: 0.1, stack: 10, desc: 'Encha em um lago (G perto da água).' },
    refri:       { n: 'Refrigerante', i: '🥤', cat: 'drink', w: 0.4, stack: 5, use: { sede: 25, fome: 4, energia: 8 } },
    enlatado:    { n: 'Feijão enlatado', i: '🥫', cat: 'food', w: 0.45, stack: 5, use: { fome: 35, sede: -4 } },
    salgadinho:  { n: 'Salgadinho', i: '🍿', cat: 'food', w: 0.1, stack: 5, use: { fome: 14, sede: -6 } },
    barra:       { n: 'Barra de cereal', i: '🍫', cat: 'food', w: 0.1, stack: 8, use: { fome: 16 } },
    frutas:      { n: 'Frutas silvestres', i: '🫐', cat: 'food', w: 0.1, stack: 10, use: { fome: 8, sede: 5 } },
    carne_crua:  { n: 'Carne crua', i: '🥩', cat: 'food', w: 0.5, stack: 6, use: { fome: 12 }, sick: 0.5, desc: 'Asse na fogueira. Comer crua pode fazer mal.' },
    carne_assada:{ n: 'Carne assada', i: '🍖', cat: 'food', w: 0.4, stack: 6, use: { fome: 45, vida: 5 } },
    // ---- medicina
    bandagem:    { n: 'Bandagem', i: '🩹', cat: 'med', w: 0.1, stack: 10, use: { vida: 12, bleed: true }, desc: 'Estanca sangramentos.' },
    kit:         { n: 'Kit médico', i: '🧰', cat: 'med', w: 0.6, stack: 3, use: { vida: 55, bleed: true } },
    antibiotico: { n: 'Antibióticos', i: '💊', cat: 'med', w: 0.1, stack: 5, use: { infec: -60 }, desc: 'Combate a infecção causada por mordidas.' },
    analgesico:  { n: 'Analgésicos', i: '⚕️', cat: 'med', w: 0.1, stack: 5, use: { vida: 8, energia: 15 } },
    // ---- corpo a corpo
    faca:        { n: 'Faca', i: '🔪', cat: 'melee', w: 0.3, dmg: 24, rate: 0.38, range: 1.45, dur: 140, stam: 6 },
    taco:        { n: 'Taco de beisebol', i: '🏏', cat: 'melee', w: 1.0, dmg: 32, rate: 0.62, range: 1.8, dur: 110, stam: 11, knock: 1.6 },
    taco_pregos: { n: 'Taco com pregos', i: '🏏', cat: 'melee', w: 1.2, dmg: 50, rate: 0.66, range: 1.8, dur: 150, stam: 12, knock: 1.6 },
    lanca:       { n: 'Lança improvisada', i: '🔱', cat: 'melee', w: 1.0, dmg: 30, rate: 0.55, range: 2.4, dur: 60, stam: 9 },
    machado:     { n: 'Machado', i: '🪓', cat: 'melee', w: 1.6, dmg: 44, rate: 0.78, range: 1.8, dur: 180, stam: 13, chop: 3, knock: 1.2 },
    picareta:    { n: 'Picareta', i: '⛏️', cat: 'melee', w: 2.0, dmg: 36, rate: 0.85, range: 1.8, dur: 180, stam: 14, mine: 3 },
    // ---- armas de fogo
    pistola:     { n: 'Pistola 9mm', i: '🔫', cat: 'gun', w: 0.9, dmg: 34, rate: 0.24, mag: 12, ammo: 'mun_9mm', reload: 1.4, spread: 0.035, noise: 42, range: 38 },
    espingarda:  { n: 'Espingarda', i: '💥', cat: 'gun', w: 3.2, dmg: 17, pellets: 7, rate: 0.95, mag: 6, ammo: 'mun_12', reload: 2.6, spread: 0.11, noise: 60, range: 20, knock: 2.2 },
    rifle:       { n: 'Rifle de caça', i: '🎯', cat: 'gun', w: 3.8, dmg: 95, rate: 1.2, mag: 5, ammo: 'mun_308', reload: 2.5, spread: 0.006, noise: 75, range: 70, pierce: 2 },
    arco:        { n: 'Arco', i: '🏹', cat: 'gun', w: 1.0, dmg: 48, rate: 0.9, mag: 1, ammo: 'flecha', reload: 0.55, spread: 0.02, noise: 3, range: 45, projectile: 38, desc: 'Silencioso: não atrai zumbis.' },
    // ---- munição
    mun_9mm:     { n: 'Munição 9mm', i: '🟨', cat: 'ammo', w: 0.012, stack: 120 },
    mun_12:      { n: 'Cartucho cal. 12', i: '🟥', cat: 'ammo', w: 0.04, stack: 60 },
    mun_308:     { n: 'Munição .308', i: '🟫', cat: 'ammo', w: 0.025, stack: 60 },
    flecha:      { n: 'Flecha', i: '➶', cat: 'ammo', w: 0.05, stack: 40 },
    // ---- materiais
    madeira:     { n: 'Madeira', i: '🪵', cat: 'mat', w: 0.8, stack: 40 },
    pedra:       { n: 'Pedra', i: '🪨', cat: 'mat', w: 0.9, stack: 40 },
    sucata:      { n: 'Sucata de metal', i: '⚙️', cat: 'mat', w: 0.5, stack: 40 },
    pregos:      { n: 'Pregos', i: '📌', cat: 'mat', w: 0.01, stack: 200 },
    pano:        { n: 'Pano', i: '🧵', cat: 'mat', w: 0.1, stack: 40 },
    corda:       { n: 'Corda', i: '🪢', cat: 'mat', w: 0.2, stack: 20 },
    // ---- ferramentas e equipamento
    martelo:     { n: 'Martelo', i: '🔨', cat: 'tool', w: 0.8, desc: 'Necessário para construir barricadas.' },
    chave:       { n: 'Chave inglesa', i: '🔧', cat: 'tool', w: 0.6, desc: 'Desmonte carros (G) para obter sucata.' },
    lanterna:    { n: 'Lanterna', i: '🔦', cat: 'tool', w: 0.3, desc: 'Liga e desliga com L. A luz deixa você mais visível para os zumbis.' },
    mochila:     { n: 'Mochila', i: '🎒', cat: 'equip', w: 0.8, cap: 15, desc: 'Equipe para carregar +15 kg.' },
    colete:      { n: 'Colete tático', i: '🦺', cat: 'equip', w: 2.5, armor: 0.35, desc: 'Equipe para reduzir 35% do dano.' },
    // ---- construção
    fogueira:    { n: 'Fogueira', i: '🔥', cat: 'build', w: 2.0, build: 'fogueira', desc: 'Luz e calor. Cozinhe carne e ferva água.' },
    barricada:   { n: 'Barricada de madeira', i: '🧱', cat: 'build', w: 3.0, build: 'barricada', desc: 'Bloqueia zumbis. 300 de resistência.' },
    barricada_metal: { n: 'Barricada de metal', i: '🔩', cat: 'build', w: 4.0, build: 'barricada_metal', desc: 'Muito resistente. 750 de resistência.' },
    portao:      { n: 'Portão de madeira', i: '🚪', cat: 'build', w: 3.5, build: 'portao', desc: 'Abra e feche com E. Zumbis não abrem.' },
    estacas:     { n: 'Cerca de estacas', i: '🔺', cat: 'build', w: 3.0, build: 'estacas', desc: 'Fere os zumbis que a atacam.' },
    bancada:     { n: 'Bancada de trabalho', i: '🛠️', cat: 'build', w: 6.0, build: 'bancada', desc: 'Libera receitas avançadas.' },
    saco_dormir: { n: 'Saco de dormir', i: '🛏️', cat: 'build', w: 1.5, build: 'saco_dormir', desc: 'Durma para passar a noite (se for seguro).' },
  };
  for (const id in PZ.ITEMS) { const it = PZ.ITEMS[id]; it.id = id; if (!it.stack) it.stack = 1; }

  PZ.STRUCTS = {
    fogueira:        { n: 'Fogueira', hp: 200, solid: 'circle', r: 0.55 },
    barricada:       { n: 'Barricada de madeira', hp: 300, solid: 'wall' },
    barricada_metal: { n: 'Barricada de metal', hp: 750, solid: 'wall' },
    portao:          { n: 'Portão', hp: 400, solid: 'wall', door: true },
    estacas:         { n: 'Cerca de estacas', hp: 260, solid: 'wall', spikes: 14 },
    bancada:         { n: 'Bancada', hp: 300, solid: 'box', w: 1.8, d: 0.9 },
    saco_dormir:     { n: 'Saco de dormir', hp: 50, solid: null },
  };

  // fire: precisa estar perto de fogueira; bench: perto de bancada; tool: ferramenta no inventário
  PZ.RECIPES = [
    { id: 'bandagem', req: { pano: 2 } },
    { id: 'corda', req: { pano: 3 } },
    { id: 'lanca', req: { madeira: 3, corda: 1 } },
    { id: 'arco', req: { madeira: 3, corda: 2 } },
    { id: 'flecha', out: 5, req: { madeira: 2, pedra: 1 } },
    { id: 'fogueira', req: { madeira: 4, pedra: 4 } },
    { id: 'barricada', req: { madeira: 5, pregos: 4 }, tool: 'martelo' },
    { id: 'bancada', req: { madeira: 8, sucata: 4, pregos: 6 }, tool: 'martelo' },
    { id: 'saco_dormir', req: { pano: 6, corda: 1 } },
    { id: 'carne_assada', req: { carne_crua: 1 }, fire: true },
    { id: 'agua', req: { agua_suja: 1 }, fire: true },
    { id: 'pregos', out: 10, req: { sucata: 2 }, bench: true },
    { id: 'taco_pregos', req: { taco: 1, pregos: 8 }, bench: true },
    { id: 'machado', req: { madeira: 2, sucata: 3 }, bench: true },
    { id: 'picareta', req: { madeira: 2, sucata: 4 }, bench: true },
    { id: 'portao', req: { madeira: 6, pregos: 6, sucata: 2 }, bench: true, tool: 'martelo' },
    { id: 'estacas', req: { madeira: 6, pregos: 3 }, bench: true, tool: 'martelo' },
    { id: 'barricada_metal', req: { sucata: 6, pregos: 8 }, bench: true, tool: 'martelo' },
    { id: 'kit', req: { bandagem: 3, antibiotico: 1 }, bench: true },
    { id: 'mochila', req: { pano: 10, corda: 3 }, bench: true },
  ];

  // [id, peso, min, max]
  PZ.LOOT = {
    geladeira:  { n: 'Geladeira', rolls: [1, 3], empty: 0.25, items: [['enlatado', 3], ['refri', 3], ['agua', 4], ['barra', 2], ['carne_crua', 1], ['salgadinho', 2]] },
    armario:    { n: 'Armário', rolls: [1, 3], empty: 0.25, items: [['pano', 4, 1, 3], ['bandagem', 2], ['pregos', 3, 4, 12], ['lanterna', 0.4], ['martelo', 1], ['chave', 0.8], ['mun_9mm', 1, 3, 8], ['analgesico', 1], ['garrafa', 2], ['barra', 2], ['faca', 0.8], ['corda', 1]] },
    guarda_roupa: { n: 'Guarda-roupa', rolls: [1, 2], empty: 0.3, items: [['pano', 6, 2, 5], ['mochila', 0.9], ['colete', 0.25], ['corda', 1], ['taco', 0.6]] },
    cama:       { n: 'Cama', rolls: [1, 1], empty: 0.8, items: [['pano', 3, 1, 2], ['mun_9mm', 0.5, 2, 6], ['pistola', 0.15]] },
    mercado:    { n: 'Prateleira', rolls: [2, 4], empty: 0.15, items: [['enlatado', 4], ['salgadinho', 4], ['refri', 4], ['agua', 4], ['barra', 3], ['garrafa', 1]] },
    farmacia:   { n: 'Prateleira de remédios', rolls: [1, 3], empty: 0.15, items: [['bandagem', 5, 1, 3], ['antibiotico', 2], ['analgesico', 3], ['kit', 1]] },
    policia:    { n: 'Armário de armas', rolls: [1, 3], empty: 0.1, items: [['pistola', 2], ['espingarda', 1], ['mun_9mm', 4, 6, 15], ['mun_12', 3, 3, 8], ['colete', 1], ['taco', 1], ['bandagem', 1]] },
    oficina:    { n: 'Caixa de ferramentas', rolls: [1, 3], empty: 0.2, items: [['sucata', 4, 1, 4], ['pregos', 4, 5, 15], ['chave', 1], ['martelo', 1], ['machado', 0.7], ['picareta', 0.5], ['corda', 1]] },
    fazenda:    { n: 'Caixote', rolls: [1, 3], empty: 0.2, items: [['madeira', 3, 2, 5], ['pregos', 3, 4, 10], ['machado', 1], ['rifle', 0.35], ['mun_308', 1, 2, 6], ['corda', 2], ['enlatado', 2], ['mun_12', 0.6, 2, 5]] },
    porta_malas:{ n: 'Porta-malas', rolls: [1, 2], empty: 0.35, items: [['sucata', 3, 1, 3], ['pano', 2, 1, 2], ['agua', 2], ['chave', 1], ['mun_9mm', 0.6, 2, 6], ['taco', 0.6], ['garrafa', 2], ['refri', 1]] },
    arbusto:    { n: 'Arbusto de frutas', rolls: [1, 1], empty: 0, items: [['frutas', 1, 2, 4]] },
    palete:     { n: 'Pilha de paletes', rolls: [1, 2], empty: 0.15, items: [['madeira', 4, 2, 4], ['pregos', 1, 3, 8]] },
    lixeira:    { n: 'Caçamba de lixo', rolls: [1, 2], empty: 0.3, items: [['pano', 3, 1, 2], ['garrafa', 3], ['sucata', 2, 1, 2], ['salgadinho', 1], ['corda', 0.5]] },
    zumbi:      { n: 'Corpo', rolls: [1, 1], empty: 0.65, items: [['pano', 3, 1, 2], ['barra', 1], ['mun_9mm', 0.6, 1, 4], ['bandagem', 1], ['salgadinho', 1], ['antibiotico', 0.25]] },
  };
})(window.PZ);
