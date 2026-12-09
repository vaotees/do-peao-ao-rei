# Do Peão ao Rei — arquitetura

Este documento explica como o código está organizado e por quê. Ele complementa a
[especificação](especificacao.md).

## Camadas

| Pasta | Responsabilidade | Depende de |
| --- | --- | --- |
| `src/app` | Casca do app: rotas por hash, barra do topo (som e tema), preferências (`dpr.prefs`), título e foco a cada tela e a partida mantida entre as telas (`useGameHost`). | ui, game |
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
  `local-w`, `local-b`) com configurações próprias em `localStorage` (`dpr.mentor.<assento>`).
- A ajuda é calculada para **um espectador por vez**: quem está na vez (e, no modo 2 jogadores,
  só depois de tocar na cortina). Ao trocar de espectador, a visão é recalculada do zero.
- A cortina entre os turnos é uma capa **opaca**, não uma visão desfocada da partida (como a
  especificação pedia): onde o desfoque falha (navegador sem suporte, "reduzir transparência"
  ligado ou uma falha na borda da tela), daria para ler a ajuda do jogador anterior através
  dela. A privacidade não pode depender disso; `privacyStyles.node.test.ts` garante a capa opaca.
- Recurso desligado não é renderizado (sem botão, barra, texto ou rótulo acessível).
- O histórico de lances e o resultado não exibem nenhum selo de ajuda. O resumo de fim de jogo
  é individual e só aparece em "Ver meu resumo".
- Entre amigos, cada cor escolhe o próprio mentor numa tela só sua, e **antes de cada uma** vem
  uma tela neutra de troca de aparelho ("Passe o aparelho para as Brancas", depois "… para as
  Pretas"), igual seja qual for a escolha. Assim, uma escolha privada nunca abre logo depois de
  uma tela que os dois olham juntos. O "Voltar" da escolha das Brancas leva à troca de aparelho e
  descarta essa escolha, porque quem pegar o aparelho ali pode ser o outro jogador. Depois que o
  aparelho passa para as Pretas, nenhum "Voltar" leva de volta à escolha das Brancas (na
  configuração, ele descarta as duas escolhas).
- Cada tela privada começa do padrão (Mentor completo), nunca do que aquela cor escolheu na
  partida anterior: os assentos são cores, não pessoas, e amigos costumam trocar de cor, então
  uma tela já preenchida mostraria a cada um a última escolha do outro. Só a escolha da cortina,
  que os dois fazem juntos, é lembrada neste aparelho (`dpr.hotseat.curtain`).
- Com a cortina desligada (escolha dos dois), a ajuda de quem está na vez aparece na frente dos
  dois, então o app para de prometer privacidade: o cartão e a folha do mentor, a tela "Seu
  mentor" e as telas de escolha do começo da partida não dizem mais "Só você vê" (nem mostram o
  cadeado), e as telas de escolha avisam "Sem a cortina, os dois veem a ajuda de quem está na
  vez." O "Sobre" e o README dizem o mesmo.
- Entre amigos, o mentor não narra o lance de quem acabou de jogar, porque o aparelho vai para o
  outro jogador (contra o computador, narra). Também não narra o lance que termina a partida: no
  fim não há cortina, os dois olham a tela juntos e ninguém vê ajuda; o resultado vem no aviso de
  fim de jogo, que é público.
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
- Carregado sob demanda a partir de `import.meta.env.BASE_URL` (funciona em `/do-peao-ao-rei/`, no
  endereço <https://vaotees.github.io/do-peao-ao-rei/>).
- Duas instâncias:
  - `analysis`, sempre com força total, para a ajuda privada;
  - `opponent`, com Skill Level, para o computador.

  As buscas são enfileiradas e podem ser canceladas (`stop`).
- Se o computador falha, um aviso oferece "Tentar de novo" (a posição continua) ou "Jogar com um
  amigo", e o texto distingue as duas falhas. Se ele nunca ficou pronto nesta partida, o mais
  provável é o download, e o aviso fala da conexão ("Não consegui preparar o computador."); se
  parou no meio da partida, a conexão não tem a ver, e o aviso não fala dela ("O computador parou
  de responder."). Com lances no tabuleiro, "Jogar com um amigo" avisa "A partida atual vai
  terminar.", porque começa uma partida nova. O botão igual do aviso de demora ("Está demorando
  um pouco.", quando o computador demora a carregar na vez dele) avisa do mesmo jeito.
- Se o motor de análise falha, a partida continua sem as ajudas que dependem dele, e o mentor diz
  isso com calma ("Não deu para preparar a análise agora. A partida continua normalmente."): no
  cartão das telas largas e também no balão do celular, para as ajudas não pararem sem
  explicação. Só vê esse aviso quem usa alguma ajuda que precisa do motor. No celular, o balão
  cobre a linha de status em telas baixas, então tem um "×" que o esconde até o motor voltar a
  funcionar.

## Movimento e acessibilidade

- Durações, cores, sombras e raios vêm só dos tokens (`src/styles/tokens.css`), e um teste
  (`src/styles/tokenStyles.node.test.ts`) barra raio ou sombra com medida escrita em outro
  arquivo CSS. As luzes coloridas (`--shadow-glow-*`, `--shadow-lift-*` e outras) são só a forma,
  sem cor: cada componente pinta a sua, que muitas vezes é local (o tom do mentor, o brilho de um
  emblema), e um token de `:root` não enxerga as variáveis de um componente.
- Com `prefers-reduced-motion`:
  - não há câmera lenta no mate, ondas nem confete;
  - o tabuleiro da tela inicial não gira;
  - o aviso de fim de jogo abre na hora;
  - o mentor mostra a mensagem inteira, sem digitação.
- A digitação das mensagens do mentor é do cartão de conversa das telas largas, como na
  especificação. No celular, o balão e a folha do mentor mostram a mensagem inteira de uma vez.
  Enquanto o cartão digita, o leitor de tela já recebe a frase inteira.
- O contorno de foco do teclado (`--color-focus`) é o azul da marca mais claro no tema Noite e
  mais escuro no Claro, por contraste. No Claro, o azul da marca (#2AA9E0) teria só 2,5:1 contra
  o fundo, abaixo dos 3:1 que o WCAG AA pede para contornos e outros elementos de interface; o
  tom escuro (#007FAD) tem 4,2:1. No Noite, o tom claro (#64CBFE) tem 11,3:1 (o azul da marca,
  7,7:1).
- Cada tela tem um único `h1`, que recebe o foco ao chegar. As casas do tabuleiro têm
  `aria-label` ("e4, Cavalo branco") e o tabuleiro funciona com setas e Enter.

## Pontos de extensão

- **Visão 3D:** implemente outro componente com as mesmas props de `BoardViewProps`
  (`src/ui/board/types.ts`) e troque o `BoardView`.
- **Identidade visual:** edite apenas `src/styles/tokens.css`.
- **ClaudeExplainer (fase 2):** implemente a interface `Explainer` (`src/coach/types.ts`), que já é
  assíncrona. Envie apenas fatos do jogador que pediu a explicação, nunca dados de outro jogador.
