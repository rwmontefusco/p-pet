# Projeto Pet na web: stack e arquitetura

Substitui as partes de Godot do "Documento técnico: Projeto Pet". O GDD continua valendo inteiro:
regras, mini-games, bichos e critérios de sucesso não mudam.

## A recomendação

**TypeScript + Vite + Three.js no tabuleiro + Canvas 2D nos mini-games, num app sem framework de UI,
distribuído como página (e PWA) que abre direto no celular.**

| Camada | Escolha | Por quê | O que fica de fora |
|---|---|---|---|
| Linguagem | TypeScript estrito | Tipos seguram o agente; o mesmo papel do GDScript tipado | JS puro |
| Build | Vite | Dev server com recarga instantânea e na rede local, build estático | Webpack, Next.js |
| Tabuleiro 3D | Three.js | O mais usado e o que a IA mais conhece; lê o .glb do Meshy sem conversão | Babylon.js, PlayCanvas |
| Mini-games 2D | Canvas 2D nativo, numa classe base | 5 jogos simples, tela dividida e multitoque próprios; zero dependência | Phaser, PixiJS |
| UI | DOM + CSS | Botões, HUD e telas acessíveis e fáceis de girar 180° | React |
| Testes | Vitest + happy-dom | Regras e a partida inteira rodam no Node, sem navegador | GUT |
| Teste no navegador | Playwright com tela de iPhone | Partida em modo auto, prints de cada fase | MCP do Godot |
| Lint e formatação | Biome | Uma ferramenta, rápida | ESLint + Prettier |

### Trade-offs que pesam

- **Canvas 2D em vez de Phaser.** Phaser traria física (Arcade/Matter) e animação de sprites prontas,
  mas também uma segunda engine, um segundo sistema de cenas e um sistema de input que briga com o
  roteador de toques por metade da tela. Os 5 mini-games do GDD são pequenos: o único com física de
  verdade é o Hóquei de Patinhas, e um disco com colisão em círculos são umas 60 linhas.
  Se um mini-game futuro precisar de muitos sprites ou partículas, entra o PixiJS só nele.
- **Sem framework de UI.** A UI do jogo é pouca (HUD, 4 telas). React custaria um ciclo de render
  disputando com o loop do Three e mais uma camada para o agente entender.
- **Web em vez de Godot.** Ganha: abre na hora no iPhone e no Android, sem APK, sem cadastro, sem
  TestFlight; o agente roda e testa sozinho num navegador; tudo é texto. Perde: o editor visual de
  cenas, a importação de assets do Godot e o export para loja com um clique. Para loja depois, o
  Capacitor embrulha o mesmo build num app Android/iOS.
- **iPhone não tem a API de tela cheia.** No Safari a tela cheia vem de "Adicionar à Tela de Início"
  (PWA). No Android, o botão de tela cheia funciona.

## O que muda nas decisões do documento técnico

| Antes (Godot) | Agora (web) |
|---|---|
| Godot 4.6 + GDScript tipado | TypeScript estrito + Vite + Three.js |
| APK por GitHub Release, só Android | Link de página: iPhone e Android já no MVP. GitHub Pages ou itch.io quando você quiser publicar |
| GUT, gdtoolkit | Vitest, Biome, `tsc --noEmit` |
| MCP do Godot para o agente ver o jogo | `npm run e2e` (Playwright) e URLs de debug `?auto`, `?mg=<id>`, `?seed=` |
| `debug_*.tscn` por mini-game | `?mg=<id>` abre o mini-game sozinho |
| Resources `.tres` | Módulos `src/content/*.ts` (dados tipados) |
| Autoloads MatchState / Events | `MatchState` em objeto puro, `EventBus` tipado |
| Sentry Godot + build Gradle | Fora por enquanto: erros entram no log local. Se quiser, `@sentry/browser` entra depois sem Gradle |
| Backend .NET + Postgres local | **Continua igual.** O jogo grava os eventos no aparelho e envia por POST `/events` quando `VITE_PLAYTEST_API` aponta para o backend. Nos playtests presenciais, o dev server roda na mesma rede e o celular abre `http://<IP-do-PC>:5173` |
| Blender headless para otimizar | glTF-Transform (`npx @gltf-transform/cli optimize`), em Node, sem instalar o Blender |
| Workflows ci.yml e release.yml com Java e Android SDK | ci.yml só com Node (lint, tipos, testes, build, e2e). pages.yml publica numa tag `v*`, desligado até você decidir |
| Aparelho de referência Android | Continua, mais um iPhone, já que o iOS entrou de graça |

Os pontos em aberto do sprint 1 ficam assim: **Sentry** sai da lista. **Testadores remotos** ficam
mais fáceis, porque basta mandar o link, mas os eventos deles só chegam ao backend se ele estiver
acessível pela internet (por ora, o painel de debug copia o log para colar). **Ferramenta de assets**
e **aparelho de referência** seguem iguais.

Uma pegadinha do HTTPS: uma página servida por HTTPS (Pages, itch.io) não pode mandar POST para
`http://IP-local`. Por isso a telemetria para o backend local só funciona com o dev server na rede.

## Arquitetura

```
src/
├─ core/            regras puras, sem DOM (testáveis no Node)
│  ├─ types.ts      MatchState, PlayerState, BoardData, SpaceData…
│  ├─ rng.ts        RNG com seed (mulberry32); estado salvo no snapshot
│  ├─ match.ts      createMatch, resumeCtx
│  └─ rules/        board.ts (dado, movimento, casas, estrela, loja), round.ts (mini-game, bônus, fim), economy.ts
├─ content/         dados: boards/ilha.ts, characters.ts, items.ts, minigames.ts, balance.ts
├─ app/
│  ├─ MatchFlow.ts  máquina de estados da partida
│  ├─ events.ts     EventBus tipado
│  ├─ telemetry.ts  log JSONL local + envio ao backend
│  ├─ persist.ts    snapshot no começo de cada turno
│  ├─ audio.ts      bipes provisórios (Web Audio)
│  └─ debug.ts      ?seed ?auto ?fast ?mg
├─ board/           Three.js: BoardScene, assets.ts (GLTFLoader + fallback), pieces.ts (placeholders)
├─ minigames/
│  ├─ _base/        MiniGame (intro 3 s, teto 90 s, outro, tela dividida), TouchRouter
│  ├─ _template/    molde para mini-game novo
│  ├─ petisco/ hockey/ penalti/ memoria/ quatro_na_linha/ cabo/
│  └─ registry.ts   id → classe
├─ ui/              hud.ts, screens.ts, icons.ts, styles.css
└─ i18n/            pt-BR.ts + t()
tests/              rules.test.ts, flow.test.ts, petisco.test.ts, e2e/smoke.mjs
assets-pipeline/    prompts versionados + otimização
public/models/      .glb do Meshy
```

### Regra de dependência
`core` não importa nada de fora dele (só `content`). `app/MatchFlow` importa `core` e conversa com
tela, HUD e mini-games por interfaces. `board`, `ui` e `minigames` nunca chamam regras.
Com isso a partida inteira roda nos testes com um tabuleiro falso, e um agente pode mexer num
mini-game sem tocar no tabuleiro.

### Máquina de estados (MatchFlow)
Um laço `async` com `await` nas animações, sem biblioteca de FSM, com as mesmas fases do documento técnico:

`TURN_START → ITEM_PHASE → ROLL → MOVE (bifurcação, oferta da estrela ao passar) → SPACE_EFFECT →
(depois dos 2 turnos) MINIGAME → REWARD → ROUND_END → … rodada 5 → BONUS_STARS → RESULTS`

A fase atual fica em `document.documentElement.dataset.phase`, o que serve ao e2e e ao painel de debug.

### Entrada dos 2 jogadores
- **Tabuleiro:** só um joga por vez. O painel de ação aparece no lado de quem joga (o do jogador 2
  girado 180°) e a câmera gira para ele.
- **Mini-games simultâneos:** `TouchRouter` com Pointer Events. Metade de baixo = jogador 1, de cima =
  jogador 2. Cada dedo fica preso à metade onde começou (`pointerId`), e as coordenadas do jogador 2
  chegam já convertidas para a metade girada. `touch-action: none` no canvas.
- **Por turnos:** o mesmo router no modo `turns`, aceitando só o jogador da vez.
- **Computador:** A/Espaço e L/Enter simulam os toques, para testar sem celular.

### Regras de partida (RuleSet)
Cada mapa diz a sua regra em `BoardData.rules`. `classic`: estrela que muda de lugar (`buyStar`).
`casinhas`: construções em `BoardData.buildings`, estado em `MatchState.buildings`, regras em
`core/rules/buildings.ts` (`bidOffer`, `deposit`, `totalStars`). O placar e o vencedor usam sempre
`totalStars`, então as duas regras convivem sem `if` espalhado.

### Cenário do mapa
`BoardData.scenery` (opcional) descreve o terreno só para a cena: tema (`ilha` ou `vila`), platôs
(contorno e altura), riacho e enfeites (`PropDef`). `SpaceData.h` é a altura do chão de cada casa.
As regras não leem nada disso. `src/board/scenery.ts` monta o cenário e o `Terrain`, que a cena usa
para pôr escadas onde a altura muda entre duas casas e ponte onde o caminho cruza o riacho.
Sem `scenery`, a cena monta a ilha de sempre (mar, lagoa e palmeiras).

### Layouts de mini-game
- **split:** cada jogador na sua metade (Pega o Petisco).
- **shared:** um campo só na tela inteira, jogador 1 embaixo, e o placar de cada um na sua metade (Hóquei, Pênalti, Cabo de Guerra).
- **turns:** a tela inteira gira para quem joga (Memória). O Quatro na Linha usa turns, mas deixa o
  tabuleiro parado na mesa e só gira o cabeçalho, porque girar a grade inverteria a "gravidade" das peças.
  Vale confirmar no playtest se isso lê bem para o jogador 2.

### Feedback visual
A HUD guarda o último valor mostrado de moedas, estrelas e itens e anima a diferença em todo
`hud.update()`. Por isso nenhum ganho ou gasto passa sem aviso, mesmo que uma regra nova esqueça de
pedir. Os momentos grandes têm chamada própria: `itemUsed`, `starGained`, `fail`, `good`.
Nos mini-games, `feedback()` da base dá clarão, texto que sobe, tremida e vibração.

### Modelos do Meshy (glTF)
`content/characters.ts` diz onde está o `.glb`; `board/assets.ts` carrega com `GLTFLoader`, guarda em
cache, clona por peça e cai no placeholder se falhar. Combinado de pivô: pé em y=0, frente em +z,
altura ~1,1. As animações do GDD (parado, pular, comemorar, lamentar) entram com `AnimationMixer`
quando o rig existir; hoje o pulo e a comemoração são tweens no próprio grupo.

### Fluxo com agentes
- Uma tarefa = uma pasta, quase sempre: um mini-game, um item (`rules/` + teste), um mapa (`content/boards/`).
- O agente prova que funciona com `npm run check` e `npm run e2e` e anexa os prints ao PR.
- Agentes em paralelo não pisam um no outro se cada um ficar na sua pasta de mini-game. O que é
  compartilhado (`registry.ts`, `content/minigames.ts`, `pt-BR.ts`) muda em uma linha por mini-game.

## Rede local (dois aparelhos)
| Decisão | Escolha | Por quê |
|---|---|---|
| Transporte | WebRTC data channel direto | Não precisa de servidor de jogo; latência de Wi-Fi |
| Travar no mesmo Wi-Fi | `iceServers: []` | Sem STUN/TURN só existem endereços locais |
| Pareamento por código | Tópico do ntfy.sh como mensageiro | Grátis, sem cadastro; sai depois da conexão. O PeerJS público não entregou as mensagens no CI |
| Pareamento por QR | Oferta no link, resposta lida pela câmera | Zero servidor; custa dois escaneamentos |
| Autoridade | Anfitrião roda tudo | Sem divergência de RNG; o convidado é uma tela |
| Mini-games | Vídeo do canvas do anfitrião + toques do convidado | Os 6 mini-games funcionam sem reescrever nada |

Trade-off dos mini-games: o convidado vê o jogo com o atraso do vídeo (no Wi-Fi, perto de 100 ms) e com
a qualidade da compressão. Para jogos de reflexo, o próximo passo seria mandar o estado do mini-game em
vez do vídeo, e cada aparelho desenhar o seu lado.
