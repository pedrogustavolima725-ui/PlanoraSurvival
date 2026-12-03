# PlanoraSurvival

Jogo de sobrevivência zumbi em **primeira pessoa** e 3D, que roda no navegador. Dia 41 após o surto: Planora era uma cidade tranquila do interior e agora as ruas pertencem aos mortos. Saqueie casas e lojas, gerencie fome, sede e infecção, construa barricadas e resista às hordas.

Feito com JavaScript puro e [Three.js](https://threejs.org/) r128, que está incluído em `vendor/`. Não tem etapa de build nem dependências para instalar.

## Como jogar

Sirva a pasta com qualquer servidor estático e abra no navegador:

```bash
python3 -m http.server 8000
```

Depois acesse http://localhost:8000. Abrir o `index.html` direto do disco também funciona na maioria dos navegadores.

Clique na tela para o mouse controlar a visão. `Esc` libera o cursor e pausa.

### Controles

| Tecla | Ação |
|---|---|
| `W A S D` | Mover · `Shift` correr |
| Mouse | Olhar |
| Clique esquerdo | Atacar / atirar |
| Botão direito | Mirar pela mira da arma |
| `R` | Recarregar (girar peça no modo construção) |
| `1`–`5` / roda do mouse | Trocar arma |
| `E` / `G` | Interagir / ação secundária (revistar, dormir, desmontar carro, encher garrafa…) |
| `Tab` / `C` | Mochila / criação |
| `L` | Lanterna |
| `Q` / `Z` / `X` | Curar / comer / beber rápido |
| `H` | Ajuda · `M` som |

## O que tem no jogo

- **Mapa de 320 × 320 m gerado a cada partida**: cidade com quarteirões, casas com cômodos e móveis, mercado, farmácia, delegacia, oficina, posto de gasolina na rodovia, fazendas com celeiros, cabanas na floresta, lagos e carros abandonados.
- **Saque**: cada móvel tem sua tabela de itens. A geladeira tem comida, a farmácia tem remédios e o armário da delegacia tem armas. Desmonte carros com chave inglesa para obter sucata.
- **Sobrevivência**: vida, fome, sede, energia e fôlego. Mordidas podem causar **sangramento** e **infecção**; o sangramento se trata com bandagem e a infecção com antibióticos. Água de lago e carne crua podem fazer mal.
- **Combate em primeira pessoa**: armas de corpo a corpo com durabilidade (faca, taco, taco com pregos, machado, picareta, lança) e de fogo com munição escassa e recarga (pistola, espingarda, rifle com luneta). Tiros na cabeça causam 2,5× de dano, e o arco é silencioso, com flechas que caem com a gravidade.
- **Zumbis com sentidos**: enxergam pior à noite, ouvem tiros de longe e seguem um campo de navegação pelas portas e corredores até você. Há três tipos: comum, corredor e brutamontes. A cada 3 noites vem uma **horda**.
- **Construção**: barricadas de madeira e de metal, portões que abrem e fecham, cercas de estacas que ferem quem as ataca, fogueira para cozinhar e ferver água, bancada de trabalho e saco de dormir. Os zumbis quebram estruturas que bloqueiam o caminho.
- **Ciclo de dia e noite** (10 minutos por dia) com sol, lua, estrelas, neblina e sombras dinâmicas. A lanterna ilumina para onde você olha.
- **Mochila com peso**: o limite é de 25 kg, ou 40 kg com mochila. Sobrecarregado, você fica lento.
- Minimapa, salvamento automático no navegador e dois níveis de gráficos.

## Estrutura

- `index.html` e `style.css`: página, HUD e menus
- `src/core.js`: utilidades, ruído, texturas procedurais e sons sintetizados
- `src/data.js`: itens, armas, receitas e tabelas de saque
- `src/models.js`: modelos 3D procedurais (pessoas, zumbis, cervos, armas, carros, estruturas e vegetação)
- `src/world.js`: geração do mapa, colisão e grade de navegação
- `src/entities.js`: zumbis, animais, balística e efeitos
- `src/ui.js`: HUD, mochila, criação e saque
- `src/main.js`: renderização em primeira pessoa, ciclo do dia, controles, combate, construção, hordas e salvamento
- `vendor/three.min.js`: Three.js r128 (licença MIT, em `vendor/three-LICENSE`)
