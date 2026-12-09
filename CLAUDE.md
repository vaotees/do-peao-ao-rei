# Do Peão ao Rei — guia do projeto

Jogo de xadrez web feito para quem não sabe jogar, mas quer aprender: você joga contra o computador ou contra um amigo e, se quiser, liga um mentor que ensina enquanto você joga. Especificação completa: [docs/especificacao.md](docs/especificacao.md).

## Como trabalhar com o Estevão
- Fale com ele em português simples, sem jargão.
- Commit local ao fim de cada etapa, com mensagem em PT-BR. Não faça push até ele pedir.
- Antes de cada commit: `npm run build` e `npm test` passando, e o app conferido no navegador (computador e 375 px de largura).

## Stack (não trocar)
- Vite 8 + React 19 + TypeScript strict. CSS puro com design tokens em `:root` (`src/styles/tokens.css`), sem framework de UI. Fontes via @fontsource: Archivo (títulos e texto; títulos estreitos com o eixo de largura) e Geist Mono (rótulos pequenos em maiúsculas e notação dos lances).
- chess.js para TODAS as regras. Nunca reimplemente regras de xadrez.
- Stockfish (pacote npm `stockfish`, build WASM "lite" single-thread) num Web Worker via UCI, sempre atrás da interface `Engine` (`src/engine/`). `scripts/copy-stockfish.mjs` copia os arquivos para `public/stockfish/` (fora do Git); carregue-os a partir de `import.meta.env.BASE_URL`.
- Vitest (+ jsdom e Testing Library) para testes. Sem backend, sem chave de API, sem login.
- Base do Vite: `/do-peao-ao-rei/` (GitHub Pages).

## Princípios
- Do Peão ao Rei é um jogo de xadrez feito para quem não sabe jogar, mas quer aprender: os textos (tela inicial, título da aba, Sobre, README) falam primeiro com essa pessoa. A tela inicial diz "Aprenda xadrez jogando." (decisão de 08/12/2026, que volta ao texto da especificação). O mentor e as ajudas continuam opcionais: com "Sem mentor", nenhuma ajuda aparece.
- "O motor calcula, o mentor explica": toda frase do mentor vem de fatos calculados pelo chess.js e pelo motor. Nada é inventado.
- Ajuda individual e privada: cada jogador vê só a própria ajuda. Nada na tela, no histórico ou no estado compartilhado da partida revela a ajuda de outro jogador. As ajudas são calculadas só no dispositivo de quem joga.
- Recurso de ajuda desligado não aparece de jeito nenhum (nem botão, nem barra, nem texto).
- Lógica separada da renderização: `BoardView` é trocável (futura visão 3D).
- Mobile-first (testar em 375 px), acessível (contraste AA, foco visível, teclado, aria-label nas casas) e respeitando `prefers-reduced-motion`.

## Convenções
- Interface em PT-BR; código, nomes e comentários em inglês.
- Notação interna do chess.js (K, Q, R, B, N); na tela, notação portuguesa (R, D, T, B, C; peão sem letra).
- Cores, sombras, raios e durações só via tokens CSS; nada de cor solta nos componentes.
- Identidade visual "Madeira e Marfim": fundo ébano #19130F no tema Noite e papel #F6EFE2 no Claro; tabuleiro marfim #ECE1CC e nogueira #7E5A44; cor-guia lilás #9388C5 (seta da dica, seleção e foco no Noite; links #B8B1CD no Noite; links e foco #574575 no Claro); verde #83D89B (acerto), âmbar #E77D26 (atenção), vermelho #B44334 (perigo), ouro #F0C868 (conquista e oportunidade) e vinho #A3405A (momentos especiais). O botão principal é sólido e dourado: #E0BC69 no Noite e #7A5214 no Claro. O degradê de latão só aparece no anel do tabuleiro da tela inicial e em momentos especiais, nunca atrás de texto; o símbolo (peão marfim com coroa dourada num ladrilho de nogueira) usa cores chapadas.
- Testes ao lado do código (`*.test.ts` / `*.test.tsx`).
- Pastas: `src/game` (regras e estado da partida), `src/engine` (motor), `src/coach` (fatos e explicações), `src/mentor` (ajuda privada por jogador), `src/ui` (componentes e telas), `src/audio` (sons), `src/styles` (tokens e CSS global).
- Não crie arquivo LICENSE: a licença do código é decisão do Estevão.
