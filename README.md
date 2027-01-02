# Projeto Pet (web)

Esqueleto jogável do Projeto Pet no navegador: tabuleiro 3D da Ilha, 2 jogadores no mesmo celular,
dado, moedas, estrela, 5 rodadas, estrelas bônus e o mini-game Pega o Petisco em tela dividida.

```
npm install
npm run dev        # abre em http://localhost:5173 e no IP da rede local
npm test
npm run check
```

Para jogar no celular durante o desenvolvimento, abra o endereço "Network" que o `npm run dev` mostra.
No iPhone, "Adicionar à Tela de Início" abre em tela cheia.

Arquitetura e decisões: [docs/ARQUITETURA.md](docs/ARQUITETURA.md). Regras para agentes: [CLAUDE.md](CLAUDE.md).

## Dois aparelhos no mesmo Wi-Fi
Na tela inicial, **Jogar em dois aparelhos**. Quem toca em **Criar sala** vê um código de 4 letras e um
QR code. No outro aparelho, **Entrar na sala** e digite o código, ou aponte a câmera para o QR (aí o
convidado mostra um QR de volta, que quem criou a sala lê em **Ler a resposta do convidado**).
A conexão é direta entre os aparelhos e só fecha na mesma rede: não há servidor STUN nem TURN.
O código passa pelo ntfy.sh (serviço público de mensagens, sem cadastro) só para os aparelhos se apresentarem; o QR não usa servidor.
Precisa de HTTPS (câmera e WebRTC), então teste pelo GitHub Pages, não pela página do Claude.

## Mapas
- **Vila dos Pets** (id `vila`, regra `casinhas`): vila em platôs (prado, platôs oeste, leste e do
  meio, e o Alto), com um riacho que sai de um bebedouro gigante, ponte e escadas. 4 Casinhas de bicho
  (Casinha do Cão, Coelheira, Toca do Gato e Casa da Tartaruga: 1★, depósito mínimo 6), 2 Torres de
  Arranhar (2★, mínimo 12) e a Tigela Dourada no platô do meio (3★, mínimo 18, só pela Escadaria que
  desce do Alto). O cenário (platôs, riacho e enfeites) fica em `BoardData.scenery` e a altura de cada
  casa em `SpaceData.h`; a cena desenha escada onde a altura muda e ponte onde o caminho cruza o riacho.
  Passou pela casa da frente, pode depositar e virar dono. O rival toma depositando mais do que o dono depositou (as moedas
  do dono não voltam). O dono pode reforçar. Não tem a estrela que muda de lugar.
- **Ilha** (regra `classic`): a estrela que muda de lugar, por 20 moedas.

## O que já funciona
- Título, escolha de bicho (cada um na sua metade, sem repetir), tabuleiro com 27 casas e bifurcação
  pela praia ou pela ponte, câmera que segue o bicho da vez e gira para o jogador 2.
- Casas azul, vermelha, item, sorte (roleta de moedas ou troca de lugar) e loja. Estrela por 20 moedas
  que muda de lugar.
- 17 mini-games: Pega o Petisco, Hóquei de Patinhas, Pênalti de Coco, Memória do Pet Shop, Quatro na
  Linha, Cabo de Guerra, Bicho Secreto, Velha Gigante, Bolinha no Copo, Raquetada, Par Relâmpago,
  Fliperama, Flecha Certa, Gira-Gravidade, Muralha, Guerra de Almofadas e Barquinhos. Sorteio sem
  repetição, teto de 90 s, recompensa e penalidade do GDD.
- **Treinar mini-games** na tela inicial: abre qualquer mini-game direto, sem tabuleiro, e volta para a lista.
- Os 4 itens do GDD: Dado Duplo, Troca-Troca, Ímã de Moedas e Escudo de Pelúcia. Loja com escolha.
- Feedback visual: moedas ganhas e gastas sobem e caem do placar, estrela ganha com explosão no meio da
  tela, cartão grande de item usado (e aviso para o rival), clarão vermelho, tremida e vibração em erro,
  rosto triste de quem perde o mini-game.
- Estrelas bônus (Rei dos Mini-games e Sortudo), resultado com desempate por moedas e revanche.
- Partida salva no começo de cada turno (continua depois de recarregar), log de playtest local,
  painel de debug (três toques na borda esquerda, no meio da tela).

## O que falta do GDD
- Penalidade "voltar 2 casas".
- Regra da maré da Ilha (alternar a bifurcação a cada rodada).
- Modelos do Meshy no lugar dos placeholders e os sons do Rafael no lugar dos bipes.
