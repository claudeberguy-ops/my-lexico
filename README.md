# My Lexico — Dicionário pessoal

Um dicionário pessoal de estudos de inglês e japonês: palavras,
collocations, chunks, phrasal verbs, idioms e textos com áudio — tudo que eu
vou aprendendo, guardado num lugar só. **By Berg.**

Site simples, mas bem feito: HTML, CSS e JavaScript puros, sem build.

## Como funciona (o fluxo)

1. Eu estudo com a IA (textos em inglês ou japonês, com as palavras novas marcadas).
2. O que eu peço para guardar vai para as **planilhas** — elas são o banco de dados:
   - **Inglês:** Índice · Texto com áudio · Palavras soltas · Collocations · Chunks · Phrasal verbs · Idioms (ordem alfabética A–Z)
   - **Japonês:** Índice · Texto com áudio · Hiragana · Katakana · Kanji · Expressões (ordem gojūon)
3. O **site/app exibe a base de cada aparelho**. Desde a v9.3.0, o
   [`data.json`](data.json) publicado nasce **vazio** em English e 日本語:
   sem texto nem verbetes de exemplo. As planilhas pessoais continuam
   existindo fora do app; inserções no site/APK ficam locais até a pessoa
   exportar, compartilhar ou salvar no Drive.

## As telas (v9.0)

Visual editorial minimalista, com referência no Journalistic – Micro
Journal: fundo branco, muito espaço vazio, serifada nos títulos e no
verbete, preto/cinza com um único acento âmbar, listas simples com
divisórias finas e navegação inferior discreta. Sem cartões, pílulas,
sombras ou capa colorida.

- **Início:** página de estudo do dia — data, **My Lexico** em serifada,
  engrenagem no topo direito, Continuar estudando, Hoje, Dias estudados
  (heatmap âmbar), Palavra do dia da própria base, idiomas com contagem
  e última atividade, Recentes e Estudo (Revisão de hoje · Progresso ·
  Histórico).
- **Menu English/日本語:** categorias em linhas editoriais com contagem;
  busca e engrenagem de Configurações no cabeçalho, no topo direito.
- **Categoria:** abas de texto para trocar de categoria, índice por
  letra, lista de palavras com bullets e verbete de dicionário
  (definição, significado, exemplo, collocations/chunks, estado no
  Anki). Collocations, Chunks, Phrasal verbs, Idioms e Expressões
  seguem o fluxo letra → palavra base → expressão inteira.
- **Texto com áudio:** texto de estudo em serifada com as palavras
  ainda não aprendidas grifadas e listadas ao lado; embaixo, o player
  branco com progresso âmbar, play/pausa, avançar e anterior/próximo.
  O áudio é a leitura do próprio aparelho (`speechSynthesis`,
  en-US / ja-JP).
- **Navegação inferior:** Início, English, 日本語 e Buscar, com ícones
  de linha pequenos e ponto âmbar na tela atual.

## Inserir informações manualmente (v4.0)

Dá para escrever direto no site, sem mexer na planilha:

- **Adicionar:** botão **+ Adicionar** no topo de qualquer categoria e
  **+ Novo texto** em Texto com áudio. O formulário tem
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
- **Exportar / Importar / Restaurar:** em Configurações (engrenagem no
  topo direito do Início e dos idiomas):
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
  - **Restaurar base vazia original** descarta as inserções locais e volta
    ao `data.json` publicado vazio, com snapshot antes para desfazer.


## Estrutura

| Arquivo      | O que é                                            |
|--------------|----------------------------------------------------|
| `index.html` | Página única do site                               |
| `style.css`  | Visual de caderno (capas do dia, espiral, folhas, tabs), passada de folha, responsivo |
| `app.js`     | Navegação, capa do dia (31 temas), player de áudio e inserção manual |
| `anki.js`    | Importar .apkg (ZIP+zstd+SQLite próprios, sem CDN) e exportar .txt pro Anki |
| `data.json`  | Estrutura publicada vazia EN/JP (sem exemplo)       |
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

Versão atual: **v9.3.1** (2026-12-30). Histórico completo em [CHANGELOG.md](CHANGELOG.md); cada versão fica guardada no GitHub como tag/release.

## Novidades da v8.0

- **Configurações** em seções (Aparência, Dados e backup, Google
  Drive manual, Estudo, Áudio, Sobre): tema Claro/Escuro/Sistema,
  tamanho da fonte e reduzir animações.
- **Backup**: salvar/compartilhar JSON datado, notas legíveis em
  Markdown, importar com prévia, snapshot automático e desfazer.
- **Google Drive manual**: salvar/restaurar pelo seletor do
  Android, sem login e sem sincronização automática.
- **Revisão do dia** com flashcards e repetição espaçada leve,
  **progresso** simples e **colar texto** para adicionar
  candidatos confirmados.
- **Áudio** com velocidade, repetir e escolha de voz; **busca**
  com filtros e recentes.
- **PWA**: instalável e offline depois do primeiro acesso.


## v9.0.0 — profissionalização

- Navegação com histórico interno, voltar previsível, restauração de
  tela/rolagem e links diretos (`#/review`, `#/search`, `#/settings`,
  `#/en`, `#/ja` e categorias).
- IDs estáveis, schema versionado, validação profunda, exclusões que
  não ressuscitam ao mesclar a base publicada e erro de gravação visível.
- Backup completo com dados, configurações, revisão, progresso,
  versão, data, aparelho e checksum; importação com prévia,
  mescla/substituição, snapshot e desfazer.
- Busca global com relevância, fuzzy leve, textos, exemplos,
  expressões, etiquetas e favoritos.
- Revisão Errei/Difícil/Bom/Fácil, limite total, pausa/retomada,
  previsão e histórico simples.
- Vozes EN/JP separadas, player por frases com anterior/próxima,
  busca por frase e destaque da frase atual.
- PWA com atualização controlada e atalhos; Android com voltar
  interno, compartilhar texto para adicionar rápido e WebView endurecida.

### Google Drive

O caminho manual continua funcional: salvar/restaurar pelo seletor
do Android ou baixar/compartilhar no navegador.

O Drive direto usa pasta visível **My Lexico**, escopo mínimo
`drive.file`, sincronização manual por padrão e conflito com escolha
manual. Os IDs públicos OAuth do projeto **My Lexico** estão em
`drive-config.js` (client ID não é senha; nenhum client secret é usado).
O OAuth está em **Production**. No Android o retorno do login usa o
esquema reverso do client ID, como o Google exige para cliente Android.
Erros do Google aparecem com código acionável em Configurações.

Página inicial: https://claudeberguy-ops.github.io/my-lexico/
Privacidade: https://claudeberguy-ops.github.io/my-lexico/privacy.html

### Privacidade da base publicada

O repositório e o GitHub Pages são públicos nesta versão. Qualquer
pessoa com o link pode ver o código e o `data.json` publicado, que
nasce vazio. Inserções e histórico feitos só no aparelho ficam no
armazenamento local e não sobem sozinhos. Backup/Drive só acontecem
por ação da pessoa, ou pela sincronização automática se ela ligar
essa opção depois de conectar a conta.

### Testes

```bash
npm test
```

A CI em `.github/workflows/ci.yml` roda sintaxe, testes do núcleo,
testes estáticos, validação JSON e varredura básica de segredos.


## v9.1.0 — Texto com áudio

- Título do Texto com áudio menor; tradução vermelha menor abaixo de cada
  palavra na lista lateral; Marcar estudado com contorno; player menor.
- Destaque por **palavra, frase ou parágrafo** (toca para destacar/remover),
  persistido na base e no backup.
- Adicionar do texto exige **tradução PT**.
- Voz padrão: melhor voz Google/sistema do aparelho. **ElevenLabs**
  opcional em Configurações > Áudio com chave da própria pessoa (só no
  aparelho, fora de backup/Drive; pode usar crédito da conta dela).
  Google Cloud TTS não é embutido porque exigiria chave e faturamento
  próprios; a voz Google do aparelho é o padrão sem custo.
- **Zerar tudo** em Configurações > Zona de risco limpa o aparelho sem
  snapshot/arquivo residual e sem apagar o backup remoto do Drive.


## v9.2.1 — Correções do teste completo

- Índice de letras/gojūon das categorias não sobrepõe o verbete ao rolar;
  verbete com largura legível em celular, tablet e desktop.
- Texto japonês preserva parágrafos (Enter simples separa parágrafo).
- Voltar de Novidades/Ajuda/Privacidade retorna para Configurações.

## v9.2.0 — Texto com áudio intuitivo

- Clicar no texto não seleciona tudo nem toca áudio; áudio só pelo player.
- Frase destacada azul sublinhada e parágrafo destacado verde sublinhado;
  palavra p/ aprender mantém o grifo âmbar, com legenda.
- Seções **Palavra p/ aprender (N)** e **Palavra aprendida (N)**.
- **Adicionar ao dicionário** guiado em 3 passos, com tradução PT
  obrigatória, exemplo opcional e atualização sem duplicar.
- Controles **Destacar: Palavra | Frase | Parágrafo** com instrução clara.
- Textos novos e antigos normalizados para o mesmo padrão de parágrafos,
  seções, destaques, ações e player do texto que já vem no app.


## v9.3.0 — base vazia, estudo do dia e histórico

- English e 日本語 começam vazios no site/APK; categorias permanecem.
  A migração local remove só o exemplo antigo exatamente identificado e
  preserva itens adicionados/editados substancialmente. Backup antigo
  importado depois é restauração deliberada e não é apagado pela
  migração.
- Início editorial de estudo do dia: continuar, hoje, dias estudados,
  palavra do dia da própria base, idiomas com última atividade,
  recentes e Estudo.
- Histórico por data com filtros, status em verbete/texto e heatmap de
  dias estudados em âmbar, com sequências e detalhe ao tocar no dia.
  Histórico é local e entra no backup completo/Drive.
- Engrenagem de Configurações no topo direito do Início e de
  English/日本語, fora da barra inferior.


## v9.3.1 — correções do teste profundo

- “✓ já aprendi” move a palavra mesmo com duplicados antigos ou verbete
  faltando, com confirmação, histórico, persistência, Desfazer e
  “↩ voltar” para p/ aprender, em EN e JP.
- Parágrafos japoneses preservados ao criar/editar/recarregar/importar,
  com Enter simples, linha em branco ou sequência literal `\n`.
- Título do texto sem grifo; destaques só no corpo.
