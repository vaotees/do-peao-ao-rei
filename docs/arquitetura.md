# Arquitetura do Xadrezverso

Este documento explica como o código está organizado e por quê. Ele complementa a
[especificação](especificacao.md).

## Camadas

| Pasta | Responsabilidade | Depende de |
| --- | --- | --- |
| `src/app` | Casca do app: rotas por hash, barra do topo (som e tema), preferências (`xv.prefs`), título e foco a cada tela e a partida mantida entre as telas (`useGameHost`). | ui, game |
| `src/game` | Estado **público** da partida: lances, histórico, resultado. Toda regra vem do chess.js. | chess.js |
| `src/engine` | Motores de xadrez atrás da interface `Engine` (Stockfish em Web Worker, via UCI). | — |
| `src/coach` | "O motor calcula, o mentor explica": fatos sobre lances (`analyzeMove`), semáforo, radar e frases em português (`TemplateExplainer`). | game, engine (tipos) |
| `src/mentor` | Ajuda **privada** de cada jogador: configurações por jogador, orquestração das análises e resumo pessoal. | coach, engine |
| `src/ui` | Componentes e telas. `BoardView` só desenha o que recebe e avisa intenções (clique, arraste, teclado). | todas |
| `src/audio` | Sons sintetizados com Web Audio, sem arquivos de áudio. | — |
| `src/styles` | Tokens de design (cores, tipografia, espaços, movimento) e CSS global. | — |

## Telas e navegação

- Rotas por hash, que funcionam no GitHub Pages sem configuração de servidor:
  - `#/`: tela inicial;
  - `#/nova-partida`: configuração em 2 passos;
  - `#/jogar?contra=…`: a partida;
  - `#/pecas`: "Como as peças andam";
  - `#/sobre`: "Sobre".

  Um endereço desconhecido leva à tela inicial.
- A partida **não acaba** quando a pessoa sai dela. A tela de jogo continua montada, mas
  escondida, e "Continuar partida" volta para ela do jeito que estava.
  - Enquanto está escondida, ela não fala com o leitor de tela, não toca sons e não rouba o foco.
  - No modo 2 jogadores, a cortina cobre o tabuleiro de novo na volta.
- "Começar a partida", na configuração, sempre cria uma partida nova e substitui a entrada do
  histórico. Assim, o botão Voltar do navegador sai do jogo para a tela anterior à configuração.
  Com uma partida em andamento, a configuração avisa: "A partida atual vai terminar."
- O "Voltar" das telas (configuração, guia e "Sobre") não cria entrada nova no histórico: volta
  uma entrada quando a anterior é a tela inicial; senão, troca a entrada atual pela tela inicial.
  Assim, o Voltar do navegador nunca reabre a tela que a pessoa acabou de deixar.
- A cada troca de tela, o título da aba muda e o foco vai para o título da tela. Na partida, o
  foco vai para o tabuleiro.

## Fluxo de um lance

1. O jogador clica, arrasta ou usa o teclado no `BoardView`.
2. O controlador de seleção (`useMoveSelection`) monta o lance e pergunta ao mentor do jogador
   (`beforeMove`) se ele precisa avisar antes. Lance vermelho com avisos ligados abre o aviso.
3. O lance vai para `ChessGame`/chess.js, que valida e gera um novo `GameSnapshot` (público).
4. O mentor de quem está na vez analisa a nova posição **no próprio dispositivo** e atualiza
   só a visão daquele jogador (`MentorView`).
5. O som do lance (mover, capturar, xeque, roque, promoção) e, no fim, o som e o confete saem
   só do estado público: o lance e o resultado. O áudio só começa depois do primeiro gesto da
   pessoa (toque, clique ou tecla), como os navegadores exigem, e desligar o som corta na hora o
   que estiver tocando.

## Privacidade da ajuda

- **Estado compartilhado** (`GameSnapshot`, `MoveRecord`): só lances, posições e resultado.
  Nunca contém configuração de mentor, avisos, dicas ou avaliações.
- **Estado privado** (`src/mentor`): cada jogador deste aparelho é um *assento* (`solo`,
  `local-w`, `local-b`) com configurações próprias em `localStorage` (`xv.mentor.<assento>`).
- A ajuda é calculada para **um espectador por vez**: quem está na vez (e, no modo 2 jogadores,
  só depois de tocar na cortina). Ao trocar de espectador, a visão é recalculada do zero.
- Recurso desligado não é renderizado (sem botão, barra, texto ou rótulo acessível).
- O histórico de lances e o resultado não exibem nenhum selo de ajuda. O resumo de fim de jogo
  é individual e só aparece em "Ver meu resumo".
- Na configuração entre amigos, cada cor escolhe o próprio mentor a partir do padrão, com uma
  tela neutra de troca de aparelho entre as duas escolhas. "Voltar" descarta as duas escolhas.
- Sons: o aviso do mentor só tem som contra o computador. Entre amigos, o outro jogador ouviria,
  então ele não toca. O confete e o som de vitória dependem só do resultado, que é público.

## Pronto para o modo online (fase futura)

- O que viajaria pela rede é apenas o estado compartilhado: os lances (`MoveInput`/UCI) e o resultado.
- O Stockfish de análise roda num Web Worker do próprio navegador; as ajudas nunca saem do
  aparelho. Um servidor futuro receberia só lances e validaria com chess.js.
- O ponto de troca é o controlador da partida. Hoje os dois lados são locais: o mesmo aparelho
  ou o computador. No modo online, o lado adversário passa a chegar por um transporte de rede.

## Motor (Stockfish)

- Pacote npm `stockfish`, build WASM **lite single-threaded** (`scripts/copy-stockfish.mjs` copia
  para `public/stockfish/`). Não precisa de cabeçalhos COOP/COEP, então funciona no GitHub Pages.
- Carregado sob demanda a partir de `import.meta.env.BASE_URL` (funciona em `/apps.jogo-de-xadrez/`).
- Duas instâncias:
  - `analysis`, sempre com força total, para a ajuda privada;
  - `opponent`, com Skill Level, para o computador.

  As buscas são enfileiradas e podem ser canceladas (`stop`).

## Movimento e acessibilidade

- Durações, cores, sombras e raios vêm só dos tokens (`src/styles/tokens.css`).
- Com `prefers-reduced-motion`:
  - não há câmera lenta no mate, ondas nem confete;
  - o tabuleiro da tela inicial não gira;
  - o aviso de fim de jogo abre na hora.
- Cada tela tem um único `h1`, que recebe o foco ao chegar. As casas do tabuleiro têm
  `aria-label` ("e4, Cavalo branco") e o tabuleiro funciona com setas e Enter.

## Pontos de extensão

- **Visão 3D:** implemente outro componente com as mesmas props de `BoardViewProps`
  (`src/ui/board/types.ts`) e troque o `BoardView`.
- **Marca Urbiverso:** edite apenas `src/styles/tokens.css`.
- **ClaudeExplainer (fase 2):** implemente a interface `Explainer` (`src/coach/types.ts`), que já é
  assíncrona. Envie apenas fatos do jogador que pediu a explicação, nunca dados de outro jogador.
