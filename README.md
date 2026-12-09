# Do Peão ao Rei

**Aprenda xadrez jogando.** Do Peão ao Rei é um jogo de xadrez para a web, feito para quem não sabe
jogar, mas quer aprender. Você joga contra o computador ou contra um amigo no mesmo aparelho e, se
quiser ajuda, liga o mentor: ele ensina enquanto você joga e avisa **antes** do erro, em português
simples.

Jogue em <https://vaotees.github.io/do-peao-ao-rei/>.

> O motor calcula, o mentor explica: toda frase do mentor vem de fatos calculados pelo chess.js e
> pelo Stockfish. Nada é inventado.

## O jogo

- **Xadrez completo:** todas as regras vêm do chess.js, incluindo roque, en passant, promoção,
  xeque-mate e os empates (afogamento, repetição, regra dos 50 lances e material insuficiente).
- **Computador com 3 personalidades:** Calmo (para começar), Equilibrado e Afiado.
- **Dois jogadores no mesmo aparelho**, com uma cortina entre os turnos (ligada por padrão) para
  que a ajuda de cada um fique em segredo.
- **Nova partida em 2 passos:** "Contra quem?" e "Seu mentor (só você vê)".
- **A partida espera por você:** dá para ir à tela inicial, ao guia das peças ou ao "Sobre" e
  voltar com "Continuar partida".
- **Fim de jogo especial:** xeque-mate em câmera lenta, confete para quem venceu e um resumo
  pessoal em "Ver meu resumo".
- **Sons sutis** gerados no próprio navegador, com botão para desligar.
- Funciona no celular (a partir de 320 px de largura) e no computador, com tema Noite e Claro,
  teclado, leitor de tela e respeito a quem prefere menos movimento.

## A ajuda opcional: o mentor

Quem só quer jogar escolhe "Sem mentor" e nenhuma ajuda aparece. Quem quer aprender liga o mentor
e escolhe o que ver:

- **Semáforo:** ao escolher uma peça, cada casa de destino ganha um halo verde (bom), laranja
  (ok) ou vermelho (perde material ou permite mate), com os ícones ✓, ! e ✕ para quem não distingue
  cores.
- **Radar de perigo:** anel pulsante nas suas peças atacadas e mal defendidas, e anel tracejado
  nas peças do adversário que você pode capturar com vantagem.
- **Mentor que avisa antes:** se você tentar um lance arriscado, um aviso explica o porquê, com
  "Escolher outro lance" e "Jogar mesmo assim".
- **Dica:** uma seta de luz com o melhor lance e uma frase com o motivo.
- **Narração:** depois de cada lance, uma ou duas frases sobre o que aconteceu e qual é a ameaça.
- **Termômetro:** uma barra fina ao lado do tabuleiro mostra quem está melhor.
- **Ajuda individual e privada:** cada jogador escolhe a própria ajuda ("Mentor completo",
  "Mentor discreto", "Sem mentor" ou "Personalizar"). Entre amigos, com a cortina entre os turnos,
  cada um vê só a sua. Sem a cortina, os dois veem a ajuda de quem está na vez. As ajudas são
  calculadas só no aparelho de quem joga.
- **Como as peças andam:** seis cartões animados, com o valor de cada peça e uma dica de ouro.

## Como rodar

Você precisa do [Node.js](https://nodejs.org) (versão LTS; 22.12 ou mais nova).

```bash
npm install
npm run dev
```

Depois abra <http://localhost:5173/do-peao-ao-rei/> no navegador.

O `npm install` também copia os arquivos do Stockfish de `node_modules/stockfish` para
`public/stockfish/` (pasta fora do Git), por meio de `scripts/copy-stockfish.mjs`.

## Como testar

```bash
npm test          # testes automáticos (Vitest)
npm run build     # checagem de tipos (TypeScript strict) e build de produção
npm run lint      # verificação de código (oxlint)
npm run preview   # serve o build de produção em http://localhost:4173/do-peao-ao-rei/
```

Os testes cobrem:

- as regras pelo chess.js: roque, en passant, promoção e o Mate do Louco;
- o gerador de fatos: garfo de Cavalo e peça pendurada;
- a classificação do semáforo;
- a privacidade da ajuda: nada do jogador A aparece para o jogador B;
- o motor, com um motor falso e com uma partida contra o Stockfish de verdade;
- as telas, a navegação, os sons e os componentes da interface.

## Organização do código

| Pasta | O que tem |
| --- | --- |
| `src/app` | Rotas (`#/`, `#/nova-partida`, `#/jogar`, `#/pecas`, `#/sobre`), barra do topo, preferências e a partida mantida entre as telas. |
| `src/game` | Regras e estado público da partida (tudo pelo chess.js). |
| `src/engine` | Stockfish num Web Worker, via UCI, atrás da interface `Engine`. |
| `src/coach` | Fatos sobre os lances e as frases do mentor em português. |
| `src/mentor` | Ajuda privada de cada jogador. |
| `src/ui` | Componentes e telas. O `BoardView` é trocável, pronto para uma futura visão 3D. |
| `src/audio` | Sons gerados com Web Audio. |
| `src/styles` | Design tokens: cores, fontes, raios, sombras e durações. |

Os detalhes estão em [docs/arquitetura.md](docs/arquitetura.md). A especificação do MVP está em
[docs/especificacao.md](docs/especificacao.md).

## Publicação no GitHub Pages

O workflow [.github/workflows/pages.yml](.github/workflows/pages.yml) testa, gera e publica o site
a cada push no `main`. Ele também pode ser disparado à mão. O endereço será
<https://vaotees.github.io/do-peao-ao-rei/> (a base do Vite é `/do-peao-ao-rei/`).

No plano gratuito do GitHub, o Pages só publica repositórios públicos. Antes da primeira
publicação, é preciso ativar o Pages uma vez no repositório:

1. Abra o repositório no GitHub e clique em **Settings**.
2. No menu da esquerda, clique em **Pages**.
3. Em **Build and deployment**, no campo **Source**, escolha **GitHub Actions**.
4. Pronto: o site é publicado na próxima vez que algo chegar ao `main`. Para publicar na hora,
   abra a aba **Actions**, escolha **Publicar no GitHub Pages** e clique em **Run workflow**.

## Licenças

A licença do código deste jogo ainda não foi definida; por isso não há arquivo LICENSE. As
dependências usadas têm estas licenças:

| Dependência | Licença | Código-fonte |
| --- | --- | --- |
| [Stockfish](https://stockfishchess.org) 19 (motor de xadrez) | GPLv3 | <https://github.com/official-stockfish/Stockfish/tree/sf_19> |
| [stockfish.js](https://github.com/nmrugg/stockfish.js) 19.0.1 (pacote npm `stockfish`, build WASM “lite”) | GPLv3 | <https://github.com/nmrugg/stockfish.js/tree/v19.0.1> |
| [chess.js](https://github.com/jhlywa/chess.js) | BSD-2-Clause | <https://github.com/jhlywa/chess.js> |
| [React](https://react.dev) | MIT | <https://github.com/facebook/react> |
| Fontes [Archivo](https://github.com/Omnibus-Type/Archivo) e [Geist Mono](https://github.com/vercel/geist-font) (via Fontsource) | SIL Open Font License 1.1 | links ao lado |

O Stockfish vai junto com o site, na pasta `stockfish/`, sem modificações e sob a
[GPLv3](https://www.gnu.org/licenses/gpl-3.0.html): é o stockfish.js 19.0.1, baseado no Stockfish 19,
e o arquivo `stockfish/VERSION.txt` diz a versão exata. A página "Sobre" do app mostra esse aviso, a
versão e os links para o código-fonte dessas versões. Quando o pacote `stockfish` for atualizado, um
teste avisa que é preciso atualizar as versões e os links na página "Sobre" e nesta tabela.

O build também gera o arquivo `licencas-de-terceiros.txt`, com os avisos de direitos autorais e os
textos completos das licenças do chess.js, do React e das fontes. Ele é publicado junto com o site,
e a página "Sobre" tem o link "Textos das licenças".

As ferramentas de desenvolvimento (Vite, TypeScript, Vitest, Testing Library, jsdom e oxlint) usam
as licenças MIT ou Apache-2.0.

## Roadmap

- Modo online: a arquitetura já separa o estado público da ajuda privada, que nunca sai do
  aparelho.
- Visão 3D do tabuleiro: outro componente com as mesmas props do `BoardView`.
- Explicações escritas pelo Claude (`ClaudeExplainer`), mandando só os fatos de quem pediu.
- Salvar e retomar partidas depois de fechar o navegador; revisar a partida lance a lance.
- Mais personalidades do computador e desafios guiados.
