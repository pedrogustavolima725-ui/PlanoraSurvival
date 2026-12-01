# PlanoraSurvival

Jogo de sobrevivência 2D para navegador. Sua nave caiu no planeta alienígena **Planora**: colete recursos, crie ferramentas, mantenha-se alimentado, hidratado e aquecido, sobreviva às criaturas da noite e construa um **sinalizador de resgate**.

Feito em HTML, CSS e JavaScript puro, sem dependências nem etapa de build.

## Como jogar

Abra `index.html` em um navegador moderno. Se preferir, sirva a pasta localmente:

```bash
python3 -m http.server 8000
```

Depois acesse http://localhost:8000.

### Controles

| Tecla | Ação |
|---|---|
| `W A S D` / setas | Mover |
| `Shift` | Correr (gasta energia) |
| Clique esquerdo (segurar) | Coletar recursos / atacar |
| Clique direito ou `E` | Usar item selecionado: comer, curar, construir, alimentar fogueira |
| `F` | Beber água (perto de lagos e do mar) |
| `C` | Menu de criação |
| `1`–`0`, `-`, `=` / roda do mouse | Selecionar item |
| `Q` / `Shift+Q` | Descartar 1 item / a pilha |
| `H` | Ajuda · `M` som · `Esc` pausa |

## Mecânicas

- **Mundo procedural**: cada partida gera uma ilha nova, com oceano, praias, lagos, campos, florestas e regiões rochosas com cristais.
- **Necessidades**: vida, fome, sede, calor e energia. Quando fome, sede ou calor chegam a zero, você perde vida. Se todos estiverem bem, a vida se recupera.
- **Ciclo dia/noite** (4 minutos por dia): à noite a temperatura cai e surgem **Rastejadores**. A partir do dia 3 também aparecem **Brutos**. Eles temem o fogo e se desfazem ao amanhecer.
- **Fogueiras**: aquecem, iluminam, afastam criaturas e permitem cozinhar carne. Elas consomem combustível, então alimente-as com madeira.
- **Criação**: machado, picareta, lança, espada de cristal, fogueira, paredes, bandagens, carne assada e o sinalizador. Ferramentas e armas funcionam automaticamente depois de criadas.
- **Fauna**: os Saltadores fogem de você e fornecem carne.
- **Recursos renascem** com o tempo. Arbustos voltam a dar frutas.
- **Objetivos guiados** ensinam o jogo passo a passo.
- **Minimapa** com névoa de exploração.
- **Salvamento automático** no `localStorage` do navegador. Use "Continuar" no menu para retomar.
- **Vitória**: construa o sinalizador (15 madeira, 20 pedra, 10 cristal, 5 fibra) e defenda-o por 2 minutos enquanto ele carrega, com criaturas atacando mesmo de dia.

## Estrutura

- `index.html`: estrutura da página, HUD e menus
- `style.css`: visual da interface
- `game.js`: motor do jogo (geração do mundo, física, IA, criação, renderização, iluminação, som e salvamento)
