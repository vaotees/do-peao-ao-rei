# Do Peão ao Rei — especificação do MVP

> Texto do pedido, salvo como referência do projeto (07/12/2026).

> Atualização (08/12/2026): o projeto passou a se chamar Do Peão ao Rei, com foco em quem não sabe jogar, e ganhou identidade visual própria. Endereço: https://vaotees.github.io/do-peao-ao-rei/.

Você vai construir, neste repositório (vaotees/do-peao-ao-rei), o MVP do jogo **Do Peão ao Rei**: um jogo de xadrez web que ensina enquanto você joga, pensando em quem não sabe, mas quer aprender a jogar. Prazo: hoje à noite. Regra de ouro: o app precisa estar funcionando e commitado ao fim de cada etapa. Confira abrindo o app no navegador (no computador e em 375 px de largura), não só pelos testes. Trabalhe localmente e NÃO faça push até eu pedir.

Antes de tudo:
- Confira se o Node.js e o npm estão instalados numa versão compatível com a versão atual do Vite. Se não estiverem, pare e me explique como instalar a versão LTS pelo instalador do site oficial.
- Antes do primeiro commit, me mostre o nome e o e-mail que o Git vai usar. Se não for o meu e-mail de trabalho, pergunte qual usar e configure só neste repositório.

Primeiro passo: salve esta especificação em docs/especificacao.md e crie um CLAUDE.md curto com a stack, os princípios e as convenções do projeto. Depois, mostre um plano de até 15 linhas e siga executando sem esperar minha aprovação.

## Conceito
Os apps atuais explicam o erro DEPOIS da partida. Do Peão ao Rei ajuda ANTES do erro, em português simples:
1. Semáforo: ao selecionar uma peça, cada casa de destino recebe um halo verde (bom), âmbar (ok) ou vermelho (perde material ou permite mate).
2. Radar de perigo: anel vermelho pulsante nas minhas peças atacadas e mal defendidas; anel dourado nas peças adversárias que posso capturar com vantagem.
3. Mentor que avisa antes: se eu tentar um lance vermelho, um aviso explica o porquê, com os botões "Escolher outro lance" e "Jogar mesmo assim".
4. Dica: seta luminosa com o melhor lance e uma frase com o motivo.
5. Narração: depois de cada lance (meu e do adversário), 1 ou 2 frases sobre o que aconteceu e qual é a ameaça.
Princípio: "o motor calcula, o mentor explica". Toda frase do mentor vem de fatos calculados pelo motor. Nada é inventado.

## Ajuda individual e privada (requisito importante)
- Cada jogador escolhe a própria ajuda, e o adversário nunca fica sabendo.
- Presets nomeados pela intensidade da ajuda, nunca pelo nível do jogador: "Mentor completo" (tudo ligado), "Mentor discreto" (radar + dica sob demanda) e "Sem mentor". Em "Personalizar", cada recurso (semáforo, radar, avisos, dica, narração e termômetro) liga e desliga separadamente. Salve por jogador em localStorage.
- Recurso desligado não aparece de jeito nenhum para aquele jogador: nem o termômetro, nem os botões "Dica" e "Por quê?".
- Nada na tela revela a ajuda de ninguém: sem selos, sem rótulos e sem marcas de ajuda no histórico de lances. O resumo de fim de jogo de cada jogador é privado ("Ver meu resumo").
- Modo 2 jogadores no mesmo aparelho: cada um configura o próprio mentor numa tela privada no início. Entre os turnos, aparece uma "cortina" (tela desfocada: "Vez das Pretas — toque para continuar"). As ajudas só aparecem para quem está na vez, depois do toque. A cortina pode ser desligada se os dois quiserem.
- Arquitetura pronta para o modo online (fase futura): as ajudas são calculadas só no dispositivo do jogador e nunca são enviadas ao servidor.

## Stack (não troque)
- Vite + React + TypeScript strict. CSS com variáveis (design tokens em :root), sem framework de UI. Fontes via @fontsource (sem CDN).
- chess.js para TODAS as regras: lances legais, xeque, mate, afogamento, roque, en passant, promoção e empates. Não reimplemente regras.
- Stockfish (pacote npm `stockfish`) num Web Worker, via protocolo UCI, para: lance do computador, avaliação da posição, semáforo, dica e termômetro. Confira os arquivos disponíveis em node_modules/stockfish e use a build WASM single-threaded "lite": o GitHub Pages não permite os cabeçalhos COOP/COEP que a versão multi-thread exige. Carregue os arquivos do Stockfish a partir de import.meta.env.BASE_URL, para funcionar também no GitHub Pages. Carregue sob demanda, com o indicador "Preparando o mentor...". A análise (semáforo, dica, termômetro) usa sempre força total; o Skill Level vale só para o adversário (use duas instâncias ou alterne as opções).
- Uma interface `Engine` separa o Stockfish do resto do app. Plano B: se a integração do Stockfish não funcionar depois de 3 tentativas sérias, implemente atrás da mesma interface um motor próprio simples (minimax com alpha-beta e quiescence, em Web Worker), siga em frente e registre isso no README.
- Separe a lógica do jogo da renderização (`BoardView` como componente trocável), para uma futura visão 3D.
- Vitest para testes. Sem backend, sem chave de API, sem login.
- Página "Sobre" com o aviso de licença do Stockfish (GPLv3) e o link para o código-fonte dele.

## Computador (adversário)
- Três personalidades: "Calmo" (Skill Level 0, pouca profundidade e, às vezes, um lance escolhido entre os 5 melhores; precisa ser vencível por quem está aprendendo), "Equilibrado" (Skill Level ~5) e "Afiado" (Skill Level ~12). Tempo de pensamento limitado; a interface nunca trava.
- Semáforo: no começo do turno do jogador, calcule a avaliação e o melhor lance e guarde em cache. Ao selecionar uma peça, avalie só os lances dela (MultiPV + searchmoves). Vermelho = nota ≤ (melhor − 200 cp) ou permite mate. Verde = nota ≥ (melhor − 50 cp). Âmbar = o resto. Mostre os halos assim que estiverem prontos.

## Gerador de explicações (src/coach/)
- analyzeMove(fenAntes, lance, avaliacaoDoMotor) devolve fatos estruturados: captura, peças que ficaram indefesas, ameaças criadas, xeque, mate, garfo, roque, desenvolvimento, controle do centro, promoção e material perdido esperado. Use o chess.js para os ataques e o motor para a avaliação.
- Interface Explainer com a implementação TemplateExplainer: PT-BR, no máximo 2 frases, peças por extenso (Rei, Dama, Torre, Bispo, Cavalo, Peão), casas como e4, tom encorajador. Deixe o lugar pronto para um ClaudeExplainer na fase 2.

## Direção de design (pense como um UX/UI designer sênior)
Objetivo: encantar à primeira vista e não se parecer com o Chess.com (verde e bege, telas carregadas) nem com o Lichess (utilitário).
Conceito "Tabuleiro Vivo": o tabuleiro é o herói, a interface respira em volta dele e a luz é a linguagem do mentor.
- Paleta (tema "Noite", padrão): fundo azul-noite profundo (#0B1020) com uma aurora sutil e animada em gradiente (violeta #7C5CFF → ciano #22D3EE); superfícies de vidro (fundo translúcido, blur e borda clara de 1px); casas claras #E6E9F2 e escuras #7A86A8; sucesso #34D399, atenção #FBBF24, perigo #F87171. Tema "Claro" como alternativa. Todas as cores como tokens, para aplicarmos a marca Urbiverso depois.
- Tipografia: "Space Grotesk" nos títulos e "Inter" no texto (via @fontsource).

> **Atualização (07/12/2026): marca Urbiverso aplicada.** A paleta e as fontes acima foram substituídas pelas do site urbiverso.com.br: fundo espaço #03030A, superfícies de vidro em tom nebulosa #1A1A55, azul #2AA9E0 (links, foco, seleção e a seta da dica; o botão principal é sólido como o do site da marca: claro no tema Noite e escuro no Claro), verde #13A98D (acerto), laranja #F7A111 (destaque e atenção), magenta #9A2B79 (momentos especiais), coral #F75D59 (perigo), casas claras #E3E7F9 e escuras #626A9D. Semáforo: verde, laranja e coral. Fontes: Archivo (títulos estreitos e texto) e Geist Mono (rótulos e notação). Os valores ficam em `src/styles/tokens.css`.

- Peças: crie um conjunto próprio em SVG, de estilo geométrico minimalista, com silhuetas reconhecíveis à primeira vista (inclusive o Cavalo). Brancas em marfim com contorno escuro, pretas em grafite com contorno claro, sombra suave. Se o resultado não ficar bom, use os glifos Unicode cheios (♚♛♜♝♞♟) com U+FE0E.
- Linguagem de luz: semáforo em halos luminosos (não quadrados chapados), com ícone dentro (✓, !, ✕) para daltônicos; radar em anéis pulsantes; dica em seta de luz animada; xeque como uma onda vermelha saindo do Rei; xeque-mate em câmera lenta, com confete para quem venceu.
- Movimento: peças deslizam com efeito de mola (~180 ms) e as capturadas se dissolvem. Respeite prefers-reduced-motion.
- Tela inicial (a primeira impressão): hero de tela cheia com um tabuleiro em perspectiva 3D (CSS 3D, peças "em pé") girando devagar. Título: "Aprenda xadrez jogando." Subtítulo: "Pensando em quem não sabe, mas quer aprender a jogar, este jogo mostra o caminho a cada lance." Botões: "Começar a jogar" e "Como as peças andam". Três chips: Semáforo · Radar · Mentor.
- Configuração em no máximo 2 passos, com cartões grandes: "Contra quem?" (Computador / Amigo no mesmo aparelho) e "Seu mentor (só você vê)".
- Tela de jogo: tabuleiro grande ao centro; chip do adversário em cima e o seu embaixo (avatar e peças capturadas); termômetro de vantagem como uma barra fina vertical ao lado do tabuleiro; o Mentor como um cartão de conversa flutuante (uma mensagem por vez, com animação de digitação e os botões "Por quê?" e "Dica"); histórico de lances recolhível, em notação portuguesa (R, D, T, B, C; peão sem letra). Internamente, use a notação do chess.js (K, Q, R, B, N).
- Mobile-first: no celular, o mentor vira um bottom sheet e as ações (Desfazer, Dica, Mentor, Menu) ficam numa barra ao alcance do polegar. Teste em 375 px de largura.
- Microtextos amigáveis e sem jargão. Termos como xeque, roque, garfo, cravada, en passant e peça pendurada têm glossário em tooltip.
- Sons sutis gerados com Web Audio (mover, capturar, xeque), com botão de mudo.
- Acessibilidade: contraste AA, foco visível, navegação por teclado (setas + Enter), aria-label nas casas ("e4, Cavalo branco").

## Outras telas e controles
- "Como as peças andam": 6 cartões (Rei, Dama, Torre, Bispo, Cavalo, Peão), cada um com o movimento animado num mini-tabuleiro, o valor em pontos e uma dica de ouro.
- Fim de jogo: modal com o resultado e o motivo em uma frase, os botões "Jogar de novo" e "Ver meu resumo" (privado: lances bons, erros evitados com o mentor e um aprendizado do dia).
- Controles no jogo: Nova partida, Desfazer (contra o computador, desfaz o meu lance e o dele), Virar tabuleiro, Dica. Promoção com escolha da peça.

## Qualidade
- Testes Vitest: as regras via chess.js (roque, en passant, promoção e o Mate do Louco: 1.f3 e5 2.g4 Dh4#, que no chess.js é Qh4#); analyzeMove detecta garfo de Cavalo e peça pendurada; a função que classifica o semáforo (com notas simuladas); privacidade (nada do estado ou da UI do jogador A expõe o preset do jogador B).
- `npm run build` e `npm test` precisam passar antes de cada commit. Interface em PT-BR, código em inglês.

## Entrega
- README em PT-BR: o que é, diferenciais, como rodar (npm install / npm run dev), como testar, licenças das dependências (inclusive Stockfish) e roadmap. Não escolha licença para o código deste jogo nem crie arquivo LICENSE: isso eu decido.
- Workflow do GitHub Actions para o GitHub Pages (push no main + workflow_dispatch), com a base do Vite em '/do-peao-ao-rei/'. No README, explique em passos simples como um administrador ativa o Pages no repositório (Settings → Pages → Source: GitHub Actions).

## Etapas (commit local ao fim de cada uma, mensagens em PT-BR)
1. Docs (especificação + CLAUDE.md), scaffold, tokens de design e tabuleiro jogável para 2 jogadores com chess.js.
2. Stockfish no Worker (ou o plano B) e o modo contra o computador com as 3 personalidades.
3. Mentor: semáforo, radar, aviso, dica, narração e termômetro, mais a ajuda individual e privada (presets, personalizar, cortina).
4. Tela inicial, configuração, "Como as peças andam", fim de jogo, sons, polimento visual, responsividade e acessibilidade.
5. README e workflow do Pages. Não faça push: me avise que está pronto.

No final, deixe o app rodando, abra-o para mim (no painel de visualização do app ou no navegador) e me diga, em linguagem simples, o que testar e o que ficou pendente.
