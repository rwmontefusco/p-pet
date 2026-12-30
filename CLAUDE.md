# Projeto Pet (web) — regras para o agente

Party game de tabuleiro para 2 jogadores no mesmo celular (estilo Mario Party), no navegador.
Fonte da verdade do escopo: o GDD ("GDD MVP: party game de tabuleiro") e `docs/ARQUITETURA.md`.
Quando uma decisão muda, atualize os documentos antes do código.

## Stack
TypeScript estrito + Vite + Three.js (tabuleiro 3D) + Canvas 2D (mini-games). Vitest para regras,
Playwright para o teste de fumaça, Biome para lint e formatação. Sem framework de UI: DOM simples.

## Comandos
- `npm run dev` — servidor em http://localhost:5173 (também na rede local, para abrir no celular).
- `npm test` — testes de regras e de fluxo (Node + happy-dom, sem navegador).
- `npm run e2e` — partida inteira em modo auto num Chromium com tela de iPhone; prints em `tests/e2e/out/`.
- `npm run check` — lint, tipos, testes e build. Rode antes de abrir PR.

URLs de debug: `?seed=42` (partida reproduzível), `?auto` (joga sozinho, acelerado), `?mg=<id>`
(abre só o mini-game: petisco, hockey, penalti, memoria, quatro_na_linha, cabo). Na página publicada
só passa um `#nome`: `#auto` ou `#<id do mini-game>`.
Teclado no computador: A ou Espaço = toque do jogador 1, L ou Enter = toque do jogador 2.

## Camadas (não misture)
- `src/core/` — regras puras. Sem DOM, sem Three, sem `Math.random` (use o `Rng` do contexto).
  Toda regra nova ganha teste em `tests/`.
- `src/net/` — partida em dois aparelhos no mesmo Wi-Fi (WebRTC sem STUN/TURN). Leia a seção Rede abaixo antes de mexer.
- `src/content/` — dados: mapas (`boards/`, cada um com sua regra `classic` ou `casinhas`), bichos, itens, mini-games, balanceamento. Números de balanceamento
  só em `content/balance.ts`.
- `src/app/MatchFlow.ts` — a única peça que chama regras e emite eventos. Depende de interfaces
  (`FlowScene`, `FlowHud`, `FlowScreens`), por isso roda nos testes sem WebGL.
- `src/board/` — Three.js. Só mostra o que o fluxo manda e devolve Promises das animações.
- `src/minigames/` — cada mini-game é uma pasta isolada que estende `MiniGame` e só fala com o resto
  por `play()` → `MiniGameResult`. Escolha o `layout`: `split` (cada um na sua metade), `shared`
  (um campo na tela inteira, use `drawWorld` e as coordenadas `sx/sy`) ou `turns` (tela gira para
  quem joga, use `drawTurn` e `currentTurn`). Novo mini-game: copie `_template/`, registre em
  `registry.ts`, ligue em `content/minigames.ts`, implemente `onAuto` e teste em `?mg=<id>`.
  `tests/minigames.test.ts` roda todos no modo auto: ele precisa terminar.
- `src/ui/` — HUD e telas em DOM. Texto dinâmico com `esc()` ou `textContent`.
- `src/i18n/` — todo texto visível passa por `t("area.contexto.nome")`. Nada de texto solto em código.

## Feedback visual (obrigatório em toda mudança que o jogador sente)
- Moedas, estrelas e itens: chame `hud.update(match)` logo depois de mudar o estado. A HUD compara com o
  que estava na tela e anima sozinha: "+n"/"−n" subindo, contador correndo, moedas caindo no gasto,
  chip novo pulsando. Nunca mude o número na tela por fora.
- Erro ou perda no tabuleiro: `hud.fail(p, texto)` (clarão vermelho, tremida, vibração no Android) e
  `scene.lament(p)`. Acerto: `hud.good(p, texto)` e `scene.celebrate(p)`.
- Item usado: `hud.itemUsed(p, item, avisoParaORival)`. Estrela ganha: `hud.starGained(p)`.
- Construção comprada ou tomada: `scene.setBuildings(match.buildings)` + `scene.claim(id)`, e
  `hud.fail` para quem perdeu. Estrelas no placar são sempre `totalStars(match, p)`.
- Dentro de mini-game: `this.feedback(p, "good" | "bad", texto)` em todo ponto, erro, gol ou tempo
  esgotado. A base já mostra vitória e derrota (rosto feliz ou triste) no fim.

## Convenções
- Jogador 1 = índice 0, azul, metade de baixo. Jogador 2 = índice 1, vermelho, metade de cima girada 180°.
- Toda decisão do jogador passa por `hud.ask()`, para o modo auto funcionar.
- Modelos 3D: `.glb` em `public/models/`, pé em y=0, olhando para +z, altura ~1,1. Ligue em
  `content/characters.ts` (`model`). Sem modelo, o placeholder de primitivas entra sozinho.
- Assets só via `assets-pipeline/` (prompt versionado + script). Nunca commite chave de API.
- Não edite `.github/workflows/`, `vite.config.ts` nem `tsconfig.json` sem a tarefa pedir.
- Uma tarefa = uma branch (`feat/<area>-<resumo>`) = um PR com print ou GIF do `npm run e2e`
  quando mudar algo visual. Nada entra direto na main.

## Verificar antes de dizer que terminou
1. `npm run check` passa.
2. `npm run dev` + `npm run e2e` chega ao resultado sem erro no console.
3. Mudou mini-game: abra pelo botão Treinar mini-games, ou `?mg=<id>&auto`, e veja os prints.

## Rede (dois aparelhos no mesmo Wi-Fi)
- **Anfitrião manda em tudo.** Quem cria a sala é o jogador 1 e roda o `MatchFlow`, as regras, o RNG e os
  mini-games. O convidado (jogador 2) não roda regra nenhuma: repete as chamadas de cena e HUD que chegam
  (`call`), responde só as perguntas do jogador 2 (`ask` → `answer`) e, no mini-game, mostra o vídeo do
  canvas do anfitrião girado 180° e devolve os toques (`ptr`, u/v de 0 a 1).
- **Nada de lógica nova no convidado.** Mudou algo visível? Faça pela cena ou pela HUD no `MatchFlow`
  e ele chega sozinho. Método novo na cena ou HUD que o convidado deve repetir: adicione em
  `SCENE_CALLS`/`HUD_CALLS` (`src/net/session.ts`). Mensagem nova: tipo em `src/net/protocol.ts` e
  suba `PROTOCOL_VERSION`.
- **Só rede local:** `iceServers: []` em `src/net/link.ts`. Não adicione STUN/TURN sem pedido do Rafael.
- **Pareamento:** código de 4 letras (tópico no ntfy.sh só para a apresentação) ou QR code
  (oferta no link `#join=`, resposta lida pela câmera de quem criou a sala). Os dois ao mesmo tempo
  na tela da sala; vale o que conectar primeiro.
- **Mini-game em rede:** use os toques que chegam em `onPointer` como sempre. `TouchRouter` com `net`
  dá todo toque local ao jogador 1 e `inject()` traz os do jogador 2. Não leia `window`/toques direto.
- Testes: `tests/net.test.ts` (partida inteira com conexão em memória) e `tests/e2e/net.mjs`
  (duas páginas num Chromium de verdade, no CI).
