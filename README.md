# My Lexico — Léxico

Um dicionário pessoal, um caderno de estudos de inglês e japonês: palavras,
collocations, chunks, phrasal verbs, idioms e textos com áudio — tudo que eu
vou aprendendo, guardado num lugar só. **By Berg.**

Site simples, mas bem feito: HTML, CSS e JavaScript puros, sem build.

## Como funciona (o fluxo)

1. Eu estudo com a IA (textos em inglês ou japonês, com as palavras novas marcadas).
2. O que eu peço para guardar vai para as **planilhas** — elas são o banco de dados:
   - **Inglês:** Índice · Texto com áudio · Palavras soltas · Collocations · Chunks · Phrasal verbs · Idioms (ordem alfabética A–Z)
   - **Japonês:** Índice · Texto com áudio · Hiragana · Katakana · Kanji · Expressões (ordem gojūon)
3. O **site pega essas informações e exibe** nas telas. Nesta versão standalone,
   os dados das planilhas ficam espelhados em [`data.json`](data.json) — quando
   entrar palavra ou texto novo na planilha, o `data.json` é atualizado junto.

## As telas

- **Primeira tela:** a **capa do caderno de diário** — capa dura escura
  (azul-marinho/grafite) com espiral, elástico e etiqueta pautada com
  **My Lexico** em lettering, "By Berg" e a explicação do dicionário pessoal.
- Clicou em **Abrir o caderno** → a capa vira com animação de passada de folha →
  escolhe o idioma (**Inglês** ou **Japonês**) → **bolinha preta com setinhas**
  coloridas para as categorias. A opção sob o dedo/mouse fica destacada com
  marca-texto e contorno.
- As páginas internas são folhas pautadas de caderno, com títulos em lettering,
  destaques de marca-texto e **sticky tabs coloridas** na lateral para trocar
  de categoria sem voltar ao menu. Toda navegação tem passada de folha.
- **Tela de categoria:** lista em ordem alfabética (japonês: gojūon) com índice de
  letrinhas clicável, item selecionado **circulado** no centro, significado em
  português, frase simples e collocations.
- **Texto com áudio:** o texto de estudo com as palavras novas grifadas e listadas
  no cantinho direito; embaixo, o player com título, barra de progresso,
  play/pausa, avançar e ant./próx. O áudio é a leitura do próprio aparelho
  (`speechSynthesis`, en-US / ja-JP).

## Estrutura

| Arquivo      | O que é                                            |
|--------------|----------------------------------------------------|
| `index.html` | Página única do site                               |
| `style.css`  | Visual de caderno (capa, espiral, folhas, tabs), passada de folha, responsivo |
| `app.js`     | Navegação entre telas e player de áudio            |
| `data.json`  | Dados vindos das planilhas (inglês e japonês)      |
| `README.md`  | Este arquivo                                       |

## Como rodar localmente

O `app.js` carrega o `data.json` com `fetch`, então é preciso um servidor
estático (abrir o `index.html` direto pelo `file://` não carrega os dados):

```bash
cd lexico-repo
python3 -m http.server 8000
# abra http://localhost:8000
```

Qualquer servidor estático serve (Live Server do VS Code, `npx serve`, GitHub Pages…).

## Formato dos dados

`data.json` tem `languages.en` e `languages.ja`, cada um com `categories`
(cada categoria: `id`, `title`, `type` `"words"` ou `"texts"`, e `items` com
`term`, `meaning`, `sentence`, `collocations`, `anki`) e `texts`
(`title`, `text`, `newWords`, `anki`). Itens de kanji podem ter `reading`
(leitura em hiragana).

## Versão

Versão atual: **v3.0** (2026-12-26). Histórico completo em [CHANGELOG.md](CHANGELOG.md); cada versão fica guardada no GitHub como tag/release.
