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

## As telas (v5.0)

Design de caderno feito à mão, caneta pincel na pauta, animações suaves: capa do dia com figurinhas, idioma yin-yang, menu com carimbo e data atual, verbete de dicionário, fluxo letra→palavra→item em Collocations/Chunks/Phrasal/Idioms e player discreto embaixo com grifo no Texto com áudio.

- **Primeira tela:** a **capa do caderno** — e ela **muda a cada dia do mês**
  (v5.0): são **31 capas** estilo cadernos escolares clássicos dos anos 90
  (geométrico, espaço, corrida xadrez, grafite, surf, dinossauro, futebol,
  synthwave, skate, mapa-múndi, camuflagem, pixel game, ondas japonesas,
  vulcão, pirata, circuitos tech, eclipse…), uma para cada dia — dia 1 =
  capa 1, …, dia 31 = capa 31. Ao abrir, o site carrega a capa do dia atual
  (data do aparelho), com selinho "capa do dia N" e setinhas **‹ ›** para
  folhear as outras (recarregar volta para a de hoje). As capas são
  desenhadas em CSS/SVG no próprio código, sem imagens externas; todas
  mantêm espiral, **My Lexico** em destaque, "By Berg" e a explicação do
  dicionário pessoal.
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

## Inserir informações manualmente (v4.0)

Dá para escrever direto no site, sem mexer na planilha:

- **Adicionar:** botão **+ Adicionar** no topo de qualquer categoria e
  **+ Novo texto** em Texto com áudio. O formulário é uma folha pautada com
  os mesmos campos da planilha (palavra/item, significado PT, frase,
  collocations no inglês, leitura no Kanji, significado da frase no japonês,
  "Está no Anki"). Item repetido na mesma categoria é recusado, e a ordem
  (alfabética no inglês, gojūon no japonês) se mantém sozinha.
- **Editar / Apagar:** botões na tela do item ou do texto (apagar pede
  confirmação).
- **Onde fica salvo:** no próprio aparelho (`localStorage` do navegador).
  Na primeira abertura o site carrega o `data.json`; depois, as inserções
  manuais têm prioridade e continuam lá ao fechar e reabrir. Atenção: é por
  aparelho/navegador — limpar os dados do navegador apaga as inserções.
- **Exportar / Importar / Restaurar:** na tela do menu (a da bolinha), embaixo:
  - **Exportar data.json** baixa um arquivo com os dados atuais — é ele que
    se manda para a planilha/GitHub para sincronizar;
  - **Importar data.json** carrega um arquivo `data.json` (ex.: o atualizado
    a partir da planilha), mostra quantos itens vêm, confirma e passa a
    usar esses dados (com Desfazer);
  - **Exportar Anki (.txt)** baixa `my-lexico-anki.txt` importável no Anki
    (frente/verso/baralho/tags);
  - **Importar Anki (.apkg)** lê o arquivo gerado no AnkiDroid no próprio
    aparelho, mostra prévia por categoria e entra na base local marcado
    "Está no Anki: Sim" (Collocation/other vocabulary → Collocations,
    Idions → Idioms, Phansal Verbs → Phrasal verbs, Chunks → Chunks,
    Cardgame vocabulary → Palavras soltas, japonês por kana/kanji);
  - **Restaurar original** descarta as inserções locais e volta aos dados do
    `data.json` publicado.


## Estrutura

| Arquivo      | O que é                                            |
|--------------|----------------------------------------------------|
| `index.html` | Página única do site                               |
| `style.css`  | Visual de caderno (capas do dia, espiral, folhas, tabs), passada de folha, responsivo |
| `app.js`     | Navegação, capa do dia (31 temas), player de áudio e inserção manual |
| `anki.js`    | Importar .apkg (ZIP+zstd+SQLite próprios, sem CDN) e exportar .txt pro Anki |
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

Versão atual: **v5.2.0** (2026-12-30). Histórico completo em [CHANGELOG.md](CHANGELOG.md); cada versão fica guardada no GitHub como tag/release.
