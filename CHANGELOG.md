# Changelog — My Lexico

Todas as versões do app ficam registradas aqui. A cada atualização,
uma cópia da versão é guardada no GitHub (tag/release da versão).

## v9.4.0 — 2026-12-31

UX/UI do My Lexico principal redistribuída a partir dos conceitos
aprovados no Figma, web e Android, sem alterar dados ou funcionalidades.

- **Início:** Bom estudo, continuar primeiro, Hoje em faixa única,
  línguas em lista compacta, backup discreto e busca/adicionar/
  configurações acessíveis sem botão flutuante competindo.
- **Biblioteca:** English/日本語 com busca visível e categorias em
  lista compacta com itens e aprendidas; Estudo fica abaixo.
- **Texto com áudio:** Ler/Destacar separados, legenda só ao destacar,
  texto respirando, vocabulário resumido expansível e player compacto
  antes de adicionar/ações secundárias.
- **Sistema visual:** papel quente, verde-petróleo e coral, hierarquia
  clara, uma ação principal por tela, divulgação progressiva, alvos de
  44px, foco visível e contraste claro/escuro.
- **Preservado:** base local e migrações, EN/JP vazios publicados,
  categorias, letra → base pura → expressão, tradução PT obrigatória,
  destaques, já aprendi/voltar, parágrafos JP, revisão manual sem FSRS,
  histórico/heatmap, backup, Drive, ElevenLabs opcional, .apkg, PWA e
  Android back/TTS/share.

## v9.3.1 — 2026-12-30

Correções dos erros encontrados no teste profundo da v9.3.0 no Chrome,
no site e no APK, sem mudar layout, base vazia ou histórico.

- **“✓ já aprendi” confiável**: clicar no botão move a palavra de
  Palavra p/ aprender para Palavra aprendida mesmo se houver duplicados
  antigos em categorias diferentes ou se a palavra estiver só em
  `newWords` sem verbete (inclusive após exclusão/tombstone). Mostra
  confirmação, registra Aprendido no histórico/heatmap, persiste ao
  recarregar e oferece Desfazer; palavra aprendida também tem
  “↩ voltar” para p/ aprender. Vale EN e JP.
- **Parágrafos japoneses em todos os caminhos**: criar, editar,
  recarregar, importar/backup e migração preservam parágrafos JP com
  Enter simples ou linha em branco, sem espaço indevido. Sequência
  literal `\n` colada/digitada vira quebra de parágrafo, e texto
  predominantemente japonês é normalizado como japonês mesmo se entrar
  pela aba errada. Comportamento EN preservado.
- **Título sem grifo**: título do texto na lista, na página e no player
  nunca recebe destaque de palavra/estudado; grifos e destaques ficam só
  no corpo do texto.

## v9.3.0 — 2026-12-30

Todas as melhorias combinadas na noite de 2026-12-30, web e APK juntos,
preservando o layout editorial aprovado.

- **Base vazia**: `data.json` publicado nasce sem textos nem verbetes em
  English e 日本語; categorias/estrutura permanecem. Quem já tinha o
  exemplo antigo salvo no aparelho tem somente o seed exatamente
  identificado removido (texto + 9 verbetes + placeholder derivado não
  editado). Item adicionado pela pessoa ou seed editado de forma
  substancial é preservado. Restaurar original volta à base vazia.
  Importar backup antigo continua funcionando e não é apagado depois
  pela migração automática, porque restaurar é escolha da pessoa.
- **Início de estudo do dia**: data, engrenagem no topo direito,
  Continuar estudando, Hoje (revisões vencendo, palavras p/ aprender,
  Revisar agora), Dias estudados, Palavra do dia da própria base com
  ouvir, English/日本語 com contagem e última atividade, Recentes e
  área Estudo. Base vazia convida a adicionar a primeira palavra/texto.
- **Histórico + status + heatmap**: Estudo com Revisão de hoje ·
  Progresso · Histórico. Histórico por data (adicionado, editado,
  aprendido, revisado, texto estudado, removido), filtros idioma/tipo e
  toque para abrir verbete/texto existente. Status no verbete/texto com
  p/ aprender/aprendida ou estudado/não estudado, criado/atualizado e
  última revisão/próximo retorno quando houver. Calendário de dias
  estudados em quadradinhos âmbar (vazio/claro/forte), toque no dia,
  sequência atual, maior sequência e total. Conta revisar, aprender,
  marcar texto estudado e adicionar palavra/texto; só abrir não conta.
  Histórico local, incluído em backup completo/Drive/exportação/
  importação, compatível com backups antigos e zerado no reset.
  Dias antigos só entram se já havia revisão/progresso confiável.
- **Configurações no lugar certo**: engrenagem consistente no canto
  superior direito do Início e das telas English/日本語, acessível e
  com voltar para a origem; fora da barra inferior e sem duplicação no
  rodapé. Privacidade continua em Configurações/Sobre e no rodapé.
- **Correções mantidas**: categoria sem índice sobrepondo verbete,
  parágrafos japoneses preservados e voltar de Novidades/Ajuda/
  Privacidade para Configurações.

## v9.2.1 — 2026-12-30

Correções das 3 falhas do teste completo no navegador, no site e no APK,
sem redesign e sem alterar dados.

- **Categoria sem sobreposição**: o grid da categoria ganhou colunas
  explícitas (índice, lista, ferramentas em lote e verbete). O verbete não
  cai mais na coluna estreita da lista nem fica escondido atrás do índice
  de letras/gojūon ao rolar, em celular, tablet e desktop.
- **Parágrafos em japonês**: texto japonês preserva parágrafos; Enter
  simples separa parágrafo (linha em branco também), sem juntar com espaço.
  Frases japonesas com 。！？ são reconhecidas pelo player/destaque.
- **Voltar das páginas de informação**: Novidades, Ajuda e Privacidade
  ganharam rota própria (`#/info/...`); voltar retorna para Configurações,
  inclusive pelo voltar do navegador/Android e após recarregar/deep link.

## v9.2.0 — 2026-12-30

Segunda lista manuscrita do Texto com áudio, sem redesign geral.

- **Bug do clique corrigido**: tocar/clicar no corpo do texto não seleciona
  tudo e não toca áudio. A causa era o handler de cada frase chamar o player
  fora do modo Destacar. Áudio só pelos botões explícitos do player.
- **Destaques distintos**: palavra p/ aprender mantém o grifo âmbar; frase
  destacada fica azul e sublinhada; parágrafo destacado fica verde e
  sublinhado, com legenda curta e leitura em claro/escuro.
- **Seções renomeadas**: “Palavra p/ aprender (N)” e, abaixo,
  “Palavra aprendida (N)”, mantendo tradução menor em vermelho.
- **Adicionar ao dicionário intuitivo**: guia visível em 3 passos, prévia da
  seleção, formulário com palavra/expressão, categoria, tradução PT
  obrigatória, exemplo opcional e estado; verbete existente é atualizado
  sem duplicar, com aviso.
- **Destacar intuitivo**: controles “Destacar: Palavra | Frase | Parágrafo”,
  instrução do próximo toque, fechar/remover fácil e arrastar para selecionar
  não dispara destaque nem áudio.
- **Texto novo no padrão**: parágrafos normalizados sem alterar o conteúdo;
  todo texto abre com título, corpo, Palavra p/ aprender, Palavra aprendida,
  legenda/destaques, ações, Marcar estudado e player na mesma lógica do
  texto padrão. Textos antigos são normalizados com segurança ao carregar.

## v9.1.0 — 2026-12-30

Correções manuscritas do Texto com áudio, preservando o layout editorial.

- **Drive login**: corrigido o redirect Android para o esquema reverso do
  client ID (`com.googleusercontent.apps.<id>:/oauth2redirect`), que é o
  aceito pelo Google para cliente Android; o esquema do pacote gerava
  `redirect_uri_mismatch`. Erros do Google agora mostram código acionável
  (sem token), ficam registrados em Configurações/diagnóstico, o retorno
  do login não se perde se a página recarregar e o OAuth é tratado como
  Production nos textos.
- **Texto com áudio**: título menor na lista e na tela; tradução abaixo da
  palavra na lista lateral, fonte menor em vermelho (claro/escuro), com
  “sem tradução ainda” quando não há; botão Marcar estudado com contorno;
  player com botões menores.
- **Destaque por escolha**: Palavra / Frase / Parágrafo — toca no trecho
  para destacar, toca de novo ou usa a lista para remover; persiste na
  base/backup; palavra aprendida não fica grifada.
- **Tradução obrigatória**: adicionar palavra/expressão a partir do Texto
  com áudio exige tradução PT (bloqueia, foca o campo e explica). Itens
  antigos sem tradução continuam editáveis/importáveis.
- **Áudio menos robótico**: padrão grátis escolhe a melhor voz
  Google/sistema disponível (web e Android, com mecanismo Google TTS
  preferido no APK). ElevenLabs opcional com chave/voice ID/modelo da
  própria pessoa em Configurações > Áudio; chave só no aparelho, fora de
  backup/exportação/Drive, com fallback claro para a voz do aparelho.
  Google Cloud TTS não foi embutido: exigiria chave/faturamento do usuário;
  a voz Google do aparelho é o padrão sem custo.
- **Zerar tudo**: novo reset total sem snapshot nem arquivo residual —
  limpa base local, configurações, revisão, histórico, tokens do Drive
  neste aparelho e chave ElevenLabs; não apaga o arquivo remoto do Drive.

## v9.0.0 — 2026-12-30

Profissionalização autorizada a partir da análise da v8, preservando
o layout editorial aprovado. Web e APK juntos; `data.json` não foi
apagado nem privatizado nesta versão.

- **Navegação**: histórico/pilha interna, voltar Android/navegador
  previsível, restauração de tela/rolagem/seleção, deep links e
  restauração de sessão no APK.
- **Dados**: IDs estáveis com migração, schema versionado, validação
  profunda, tombstones contra ressurreição, erro de gravação visível
  e compatibilidade com base/backup antigos.
- **Backup completo**: envelope com dados, configurações, revisão,
  progresso, versão, data, aparelho e checksum; prévia de importação,
  mesclar ou substituir, snapshot, desfazer, histórico local e
  lembrete discreto. Compartilhar é rotulado como compartilhado, não
  como salvo confirmado.
- **Drive direto preparado**: seção Conta e sincronização, pasta
  visível “My Lexico”, escopo `drive.file`, manual por padrão,
  automático opcional desligado e conflito sem sobrescrita silenciosa.
  IDs públicos OAuth configurados em `drive-config.js`, sem client
  secret. OAuth em Testing: só contas autorizadas conectam, com
  reautorização elegante quando expirar. Drive manual continua funcional.
  Privacidade pública em `privacy.html`.
- **Configurações/UX**: busca nas configurações, contraste AA,
  foco modal preso/devolvido, alvos de toque maiores, estados vazios
  acionáveis, zona de risco, onboarding dispensável e Sobre com
  novidades, privacidade, ajuda, diagnóstico e atualização.
- **Estudo/áudio/busca**: graus Errei/Difícil/Bom/Fácil, limite total,
  pausa/retomada, previsão, histórico, vozes EN/JP separadas, player
  por frases, busca com relevância/fuzzy/trecho, favoritos, etiquetas
  e ações em lote.
- **PWA/Android/segurança**: atualização controlada, atalhos,
  instalação guiada, WebView endurecida, ponte validada, regras de
  backup Android, ícone adaptativo, compartilhar texto para o app,
  limites de importação e testes XSS.
- **Qualidade**: testes versionados, CI, README atualizado, build sem
  senha de keystore no script, sem gerar chave nova silenciosamente e
  checksum SHA-256 do APK.

## v8.0.0 — 2026-12-30

Funções novas aprovadas pelo Berg, com o layout v7.0.0 preservado
("o layout está bonito, está legal; se for mudar alguma coisa do
layout, muda pequenas coisas"). Web e APK juntos, `data.json`
intocado e base de cada aparelho preservada.

- **Configurações profissionais**, em seções: Aparência (tema
  Claro/Escuro/Sistema, tamanho da fonte, reduzir animações),
  Dados e backup, Google Drive manual, Estudo, Áudio e Sobre
  (versão visível).
- **Tema escuro editorial** em todas as telas, respeitando o
  sistema na primeira visita; fonte Pequena/Normal/Grande.
- **Backup de verdade**: salvar JSON datado no celular
  (Downloads), compartilhar, exportar notas legíveis em Markdown,
  importar com prévia/contagem, snapshot automático antes de
  substituir/restaurar/apagar e desfazer depois. Aviso de
  alterações desde o último backup.
- **Google Drive manual**: "Salvar no Google Drive" abre o
  seletor do Android para escolher Drive/pasta; "Restaurar do
  Google Drive" abre o seletor de arquivo. Sem login nosso e sem
  sincronização automática. No navegador, baixa/compartilha o
  arquivo para enviar ao Drive manualmente.
- **Revisão do dia**: flashcards EN/JP com revelar resposta,
  "Aprendi"/"Revisar depois" e repetição espaçada leve
  (1/3/7/14/30/60 dias), fila de vencidos + novos e progresso
  da sessão.
- **Áudio melhor**: velocidade 0,75×–1,5×, repetir o texto,
  ouvir palavra/expressão e exemplo, escolha de voz quando o
  aparelho/navegador oferece vozes.
- **Busca melhor**: filtros por idioma, categoria e
  aprendido/não aprendido, buscas recentes e limpar filtros —
  mantendo busca sem acento e palavra exata primeiro.
- **Adicionar mais rápido**: colar um texto, detectar candidatos
  ainda não salvos e confirmar antes de salvar, sem inventar
  significados.
- **Progresso simples**: itens por idioma/categoria, revisados
  hoje, fila de revisão e sequência de dias.
- **Offline/instalável na web (PWA)**: manifest, ícones e
  service worker (rede primeiro, cache como reserva), com aviso
  de nova versão em vez de prender numa versão velha.

## v7.0.0 — 2026-12-30

Novo estilo visual a pedido do Berg, com referência no Journalistic –
Micro Journal ("aplique esse estilo no My Lexico"). Web e APK juntos,
dados e funções intactos — a base de cada aparelho é preservada.

- **Editorial minimalista**: fundo branco, muito espaço vazio, conteúdo
  alinhado à esquerda em coluna estreita e respirável; serifada nos
  títulos, na data, no verbete e no texto estudado; sans discreta em
  metadados e controles.
- **Um acento só**: preto e cinza como base, hairlines claras e âmbar
  contido para "hoje", seleção, progresso e pequenos destaques.
- **Saiu o visual da v6**: capa verde-floresta, latão, cartões grandes,
  pílulas, sombras, molduras, azul-ardósia/bordô e excesso de bordas.
  Também saiu o código morto das 31 capas/paisagens antigas.
- **Listas simples**: idiomas e categorias como linhas editoriais com
  contagem e divisórias finas; palavras e fluxo com bullets discretos;
  abas de categoria como links de texto com sublinhado âmbar.
- **Navegação inferior discreta** com ícones de linha pequenos
  (Início, English, 日本語, Buscar) e ação "+" no topo da capa.
- **Capa nova**: data, My Lexico em serifada grande, contagem de itens
  com o dia da semana e "hoje" em âmbar, idiomas em lista.
- Texto com áudio, busca, formulários, opções, modais, toasts e estados
  vazios no mesmo sistema; player branco com progresso âmbar.
- Ícone do app Android e barra de status no novo sistema
  branco/preto/âmbar. Responsivo 360/390/768/1280, toque de 44px ou mais.

## v6.0.0 — 2026-12-30

Redesign completo para visual profissional (pedido do Berg: "pode mudar
todo o layout"; a versão anterior estava parecendo amadora). Web e APK
juntos, dados e funções intactos — a base de cada aparelho é preservada.

- **Saiu**: letras de recorte de jornal, adesivos, doodles, espiral,
  yin-yang, bolinha com setas, sticky tabs coloridas, 31 capas escolares,
  fontes manuscritas e emojis como ícone.
- **Entrou**: sistema visual fechado de papelaria premium — papel quente,
  verde-floresta como cor principal, latão contido, azul-ardósia (inglês)
  e bordô (japonês) só como apoio; serifada nos títulos e no verbete,
  sans no restante; ícones de linha uniformes; grade única de margens,
  respiros, raios e sombras.
- **Capa única refinada** com contagem de itens por idioma e data;
  escolha de idioma em cartões; menu de categorias em grade de cartões
  com contagem; navegação entre categorias em abas limpas roláveis.
- **Texto com áudio**: leitura serifada, grifo contido nas palavras não
  aprendidas, player verde-floresta com progresso em latão.
- Formulários, busca, opções, modais, toasts e estados vazios no mesmo
  sistema. Responsivo celular/tablet/desktop, toque de 44px ou mais.
- Ícone do app Android redesenhado no mesmo sistema (verde/latão).

## v5.2.0 — 2026-12-30

Melhorias de layout aprovadas pelo Berg, aplicadas na web e no APK
(identidade de caderno mantida, sem mudar dados nem funções):

- **Leitura**: corpo do texto maior e com mais respiro entre linhas
  em definição, significado, exemplo e texto estudado; tinta mais
  escura e pauta mais suave, contraste mais forte sobre o papel.
- **Navegação**: aba lateral selecionada maior, mais puxada pra fora
  e com cor cheia, as outras recuadas e dessaturadas; botão voltar
  sempre no mesmo lugar, com área de toque de 48px; nomes das
  categorias no menu da bolinha com etiqueta de papel atrás do
  recorte, sempre legíveis sem depender só do ícone.
- **Limpeza**: adesivos reduzidos a 2 por tela (capa e menu), menores
  e nos cantos, sem cobrir texto nem botão; margens consistentes
  entre as telas; ícones das categorias com o mesmo tamanho e peso.
- **Celular/tablet**: título de categoria, abas laterais e player
  inferior sem apertar em telas de até 560px e 380px, tablet até
  900px e desktop conferidos; botões principais (Salvar, tocar
  áudio, adicionar) maiores e sempre no mesmo canto.

## v5.1.3 — 2026-12-27

- **Responsivo por tamanho de tela** (celular/tablet/desktop, web e
  APK): no celular o círculo central do menu encolhe, as letras
  recortadas das categorias ficam menores, as categorias são
  reposicionadas pra não sobrepor o centro (English/日本語, Kanji,
  Palavras soltas), as contagens não cobrem mais as figurinhas e as
  abas laterais cabem sem estourar a tela.

## v5.1.2 — 2026-12-27

Correções e melhorias de UX/UI do teste completo da v5.1.1 (identidade
de caderno mantida):

- **Collocations sem resultado velho**: filtrar a palavra no passo 2
  esconde o passo 3 quando a palavra escolhida sai do filtro e mostra
  "nenhuma palavra com esse filtro" quando não sobra nada.
- **Opções com contexto e zona de perigo**: exportar/importar separados
  em Backup / Importar, cada botão dizendo o que faz (importar
  data.json **substitui** a base, importar Anki **mescla**); Restaurar
  original isolado em "Zona de perigo", vermelho, com aviso de apagar
  inserções e sugestão de backup antes nas confirmações.
- **Tags com estado certo**: pressionado = etiquetas visíveis
  ("Tags ✓"), título alterna mostrar/ocultar.
- **Player sem voz com saída**: aviso explica como ativar voz do idioma
  no aparelho, sugere leitura do texto destacado e tem botão
  **Copiar o texto**.
- **Seleção acessível**: `aria-pressed`/`aria-current` em letras,
  palavras do fluxo, lista de palavras e abas laterais; seleção marcada
  também com contorno/▸/sublinhado, não só cor.
- **Erro de formulário**: leva o foco ao primeiro campo inválido,
  marca com `aria-invalid`/`aria-describedby` e contorno tracejado.
- **Busca com contexto**: contagem de resultados, campo onde achou
  (palavra/significado/exemplo/texto…) com trecho, botão limpar e, sem
  resultado, atalhos "Adicionar como palavra" / "Novo texto".
- **Toque ≥44px**: voltar/adicionar, letras, player, ícones do texto,
  opções, abas e ferramentas.
- **Movimento reduzido**: `prefers-reduced-motion` desliga flip,
  inclinação e transições (inclusive os tempos de capa/yin-yang).
- **Hierarquia/contraste**: títulos de categoria um pouco menores,
  textos secundários mais escuros, barra Salvar sem cobrir o último
  campo, idioma reconhecível na tela do yin-yang.
- **Categorias vazias limpas**: sem alfabeto inútil nem mensagem
  duplicada; índice só com letras que têm item.
- **Plural e contagens**: "1 item / 3 itens", "9 palavras novas" e
  contagem por categoria no menu.

## v5.1.1 — 2026-12-27

- **Importar Anki corrigido** (erro "SQLite: página de tabela inválida
  (tipo 10)"): tabelas do Anki sem rowid (`decks`, `fields` no formato
  novo) moram numa b-tree de índice, e o leitor só conhecia páginas de
  tabela. Agora lê os quatro tipos de página (interior/folha de tabela
  e de índice), incluindo os registros das páginas interiores de
  índice e payloads grandes com overflow.

## v5.1.0 — 2026-12-26

- **Importar Anki (.apkg)** nas Opções: escolhe o arquivo gerado no
  AnkiDroid, o app lê no próprio aparelho (formatos novo
  `collection.anki21b`/zstd e antigos `anki21`/`anki2`, sem biblioteca
  externa nem CDN), mostra **prévia por categoria** e, ao confirmar,
  entra na base local marcado **Está no Anki: Sim**, com Desfazer.
  Mapeamento dos baralhos: Collocation e other vocabulary →
  Collocations; Idions/Idioms → Idioms; Phansal/Phrasal Verbs →
  Phrasal verbs; Chunks → Chunks; Cardgame vocabulary e demais →
  Palavras soltas; baralho japonês entra em Hiragana/Katakana/Kanji/
  Expressões pelo termo. Repetidos não duplicam (só marcam no Anki).
- **Exportar Anki (.txt)** nas Opções: baixa `my-lexico-anki.txt`
  importável no Anki (frente/verso/baralho/tags), nos baralhos dele.
- **Exportar/Importar data.json corrigidos**: no APK o download agora
  salva em **Downloads** pela ponte Android (antes o clique no link
  blob não baixava nada no WebView); no navegador baixa normal.
  Importar mostra quantos itens vêm, pede confirmação e oferece
  Desfazer.
- **Título do texto na lista de estudados** sem a fonte de letras
  recortadas (leitura limpa); o título dentro do texto continua igual.

## v5.0.9 — 2026-12-26

- **Contraste das letras recortadas**: nos quadradinhos pretos/escuros a
  letra agora é branca (antes ficava escura sobre escuro e não dava pra
  ler); cada variante de recorte tem cor de letra explícita com
  contraste garantido — fundo escuro, letra clara; fundo claro, letra
  escura. Layout igual.

## v5.0.8 — 2026-12-26

- **Títulos em letras recortadas de jornal** (só títulos, layout igual):
  capa "My Lexico" + subtítulo "meu dicionário pessoal" + "By Berg"
  (menores e legíveis), tela de idioma, "Opções", títulos das
  categorias no menu inglês/japonês, título das telas de categoria e
  títulos dos textos. Cada letra é um recorte com fonte, fundo e
  rotação variados.
- **Versão visível nas Opções** (My Lexico v5.0.8 · By Berg).
- **Busca sem acento** ("espirito" acha "espírito") e **palavra exata
  primeiro** nos resultados.
- **Formulário japonês com exemplos em japonês** (ねこ, コーヒー, 猫,
  おはようございます, 名詞・動詞・形容詞…), sem exemplos do inglês.
- **Completar significado ao adicionar do texto**: campo de significado
  no painel Dicionário; se entrar sem, aviso com "Completar agora"
  abre a edição do item.
- **Desfazer + confirmação própria**: apagar item/texto e restaurar
  usam confirmação em papel pautado (sem confirm nativo) e oferecem
  Desfazer.
- **Player sem voz**: controles desabilitados com explicação quando o
  aparelho/navegador não tem voz.
- **Esc fecha** o menu de opções e os painéis do texto.

## v5.0.7 — 2026-12-26

- **Ícones nostálgicos das categorias no menu** (só os ícones mudam, o
  layout fica igual): inglês — Texto com áudio fita cassete/Walkman,
  Palavras soltas blocos ABC, Collocations balões de fala, Chunks
  tijolinhos, Phrasal verbs livro com seta, Idioms lâmpada vintage;
  japonês — Texto com áudio cassete, Hiragana bloco あ, Katakana bloco
  ア, Kanji carimbo 漢, Expressões torii com balão. SVG inline desenhado
  à mão, sem imagens externas.

## v5.0.6 — 2026-12-26

Correções do teste no navegador + voltar na escolha de idioma:

- **Voltar na tela do yin-yang**: botão "voltar" leva de volta pra capa.
- **Player não pula mais pro fim**: erro de voz do navegador não avança
  frase a frase até 00:48/00:48 sem som — reseta pra 00:00, barra vazia e
  avisa "sem voz neste aparelho/navegador". Abre sempre em 00:00 e o ícone
  de play ficou escuro e visível no círculo branco.
- **APK usa a voz nativa do Android**: o app web agora chama a ponte
  `AndroidLexico.speak` (antes só tentava `speechSynthesis`, que o WebView
  não tem) — pausar para a frase e continuar relê a mesma frase.
- **Grifo não esconde mais trecho do texto**: marcação em passada única,
  sem aninhar `<mark>` dentro de `<mark>` nem quebrar o HTML.
- **Busca no caderno**: botão "buscar" no menu, nas categorias e nos
  textos — acha por palavra, significado, definição, frase e título/texto,
  e tocar no resultado abre o item/texto.
- **Categoria vazia avisa**: Chunks, Phrasal verbs, Idioms e Expressões
  mostram mensagem e orientação em vez de página em branco.
- **Índice de Katakana em katakana** (ア カ サ…), não mais em hiragana.
- **Índice de letras maior**: botões de 42px, alvo de toque decente.
- **Idioms visível no menu**: animação de entrada mais curta.
- **Engrenagem de verdade** nas opções (antes parecia um sol/asterisco).
- **Salvar do formulário grudado embaixo**, sempre à mão sem rolar tudo.

## v5.0.5 — 2026-12-26

- **Fluxo letra → palavra pura → item corrigido** (Collocations, Chunks,
  Phrasal verbs, Idioms e Expressões): o passo 2 mostra só a **palavra
  pura** — letra H mostra **hand**, letra K mostra **kitchen** — nunca o
  termo composto (hand-painted). Clicando na palavra pura, o passo 3
  mostra os itens que contêm essa palavra, com significado:
  hand → hand-painted art, kitchen → kitchen table.
- A palavra pura vem do campo novo **headword** ("Palavra base", primeiro campo do
  formulário de inserção manual, antes do item inteiro; editável) ou é derivada dos tokens do termo (hífen/espaço
  separam, palavras vazias como a/the/of ficam fora), então bases antigas
  salvas no aparelho também corrigem sem precisar reeditar.

## v5.0.4 — 2026-12-26

- **Papel de parede da capa no menu de opções**: dá pra escolher
  **Caderno** (padrão, as 31 capas do dia) ou **Paisagem** (31 paisagens,
  uma por dia do mês — praia, montanha, floresta, deserto, aurora...),
  desenhadas em gradiente + SVG, sem imagens externas. Mesmo layout da
  capa (etiqueta, botão, figurinhas, setinhas pra folhear), fonte/cor
  adaptando a cada paisagem. A escolha fica salva no aparelho.
- **Menu de opções do app**: Exportar data.json, Importar data.json e
  Restaurar original saíram do rodapé do menu e foram para um botão
  discreto de engrenagem no canto da página (inglês e japonês), que abre
  um painelzinho de papel pautado desenhado à mão. Funções iguais.
- **MENU centralizado** no círculo do menu (inglês e japonês): idioma
  (English/日本語) volta a aparecer e MENU fica no centro, linhas laranja
  equilibradas.

- **Rodapé do Texto com áudio no modelo aprovado pelo Berg** (ícones um
  pouquinho menores que a prévia): fileira de botõezinhos redondos
  desenhados à mão — **Editar, Excluir, Anki, Destacar, Dicionário,
  Tags**. Destacar abre as opções de seleção (não sei / já sabia / grifar
  seleção / já estudei); Dicionário abre a escolha de categoria pra
  adicionar o selecionado; Anki alterna Sim/Não; Tags mostra/oculta
  etiquetas e grifos. Todas as funções da v5.0.3 continuam ligadas.
- **Barrinha do player menor, no rodapé da tela**: barra escura slim com
  linha de progresso laranja no topo, anterior, play redondo branco,
  fone (ouvir do começo), avançar frase, próximo, título e tempo
  decorrido/total. Layout da v4 mantido; APK regerado com esta versão.

## v5.0.3 — 2026-12-26

Correções pedidas pelo Berg (sem release ainda):

- **Texto com áudio abre na lista de textos já estudados** (inglês e
  japonês): tocar no título abre o texto; botão "🖍 grifar: estudado?"
  marca/desmarca se já foi estudado — título fica grifado de marcador e a
  marca fica salva na base do aparelho. Dentro do texto também dá pra
  grifar/desmarcar, e "voltar" retorna pra lista.
- **Palavra já aprendida não grifa no texto**: botão "✓ já aprendi" no
  verbete, nos itens de Collocations/Chunks/Phrasal/Idioms/Expressões, no
  formulário e na listinha "Palavras que eu não sabia". Só o vocabulário
  ainda não aprendido fica grifado; aprendidas aparecem sem grifo.
- **Vocabulário do texto aparece nas categorias**: palavra nova de um
  texto que ainda não está em nenhuma categoria entra automaticamente
  (Palavras soltas no inglês; Hiragana/Katakana/Kanji/Expressões no
  japonês), sem duplicar o que já existe.
- Rodapé do texto (discreto, player continua bem embaixo): Editar texto,
  Apagar texto, **Está no Anki: Sim/Não** (toca pra alternar), selecionar
  palavra/trecho e marcar **não sei** (entra nas palavras novas e grifa) ou
  **já sabia** (sai do grifo), grifar seleção, mostrar/ocultar
  etiquetas/grifos e **adicionar selecionado ao dicionário** escolhendo a
  categoria (Palavras soltas/Collocations/Chunks/Phrasal verbs/Idioms;
  Hiragana/Katakana/Kanji/Expressões no japonês). Tudo salvo na base do
  aparelho.
- Layout da v4 e caneta pincel mantidos; APK regerado com esta versão.

## v5.0.2 — 2026-12-26

Auditoria completa contra tudo que o Berg pediu (sem release ainda):

- **Causa raiz corrigida:** quem abriu a v4 tinha os dados antigos salvos no
  aparelho e não via os campos novos da v5 dentro dos menus. Agora a base
  publicada é mesclada na base do aparelho (tipo, pronúncia, definição,
  tradução, chunks entram; inserções manuais ficam). Sem exportação
  automática: cada usuário segue com a sua base.
- Palavras soltas: verbete completo (tipo, pronúncia, Definição EN,
  Significado PT, exemplo + tradução, Collocations/Chunks só se fizer
  parte, máx. 2, seção vazia some) e detalhe ocupando a largura toda no
  tablet/celular (antes caía na coluna estreita do índice).
- Collocations/Chunks/Phrasal verbs/Idioms: letra → palavras animadas
  (com digitar/pesquisar) → palavra → itens animados com significado,
  definição, exemplo e tradução. Expressões (japonês) no mesmo fluxo
  gojūon.
- Japonês: furigana sobre a palavra, etiquetas (categoria/tipo/Anki),
  significado PT, exemplo + tradução, leitura editável em todas as
  categorias.
- Texto com áudio: player slim como último elemento, bem embaixo;
  grifar seleção salva o grifo na base do aparelho; opções menores e
  discretas (adicionar/editar/apagar).
- Etiquetinha lateral selecionada ainda mais destacada.
- Mantidos: 31 capas (dia 1 = atual), yin-yang de idioma, menu à mão com
  data atual, layout da v4 fora dos pontos aprovados, inserção manual.

## v5.0.1 — 2026-12-26

Correções apontadas pelo Berg no tablet (sem release ainda):

- Menu bolinha refeito no modelo à mão aprovado: círculo grande desenhado
  no centro (English MENU), categorias com marca-texto laranja e desenhos,
  setas curvas de caneta, figurinhas (foguete, dinossauro, bola, raio),
  idioma no topo esquerdo, data atual no topo direito e rodapé do caderno.
- Yin-yang de idioma corrigido: metade azul ENGLISH empilhado em pé,
  metade vermelha 日本語 empilhado, clique expande o lado escolhido.

## v5.0 — 2026-12-26

Design aprovado nas prévias de 2026-12-26, publicado a pedido do Berg.

- 31 capas do dia (capa atual escura = dia 1 + 30 capas anos 90, mesmo layout,
  fonte/cor por capa, figurinhas adesivas).
- Idioma em yin-yang azul ENGLISH empilhado / vermelho japonês empilhado,
  fundo de livro, clique expande o lado e o outro some (~0,8s).
- Verbete organizado como dicionário: tipo, pronúncia, Definição (EN),
  Significado (PT), exemplo + tradução, Collocations/Chunks só se a palavra
  fizer parte (máx. 2, seção vazia some).
- Etiquetinha lateral selecionada bem destacada.
- Menu bolinha feito à mão (caneta pincel, pauta, masculino), carimbo no
  centro, figurinhas nos menus e data atual no topo.
- Collocations/Chunks/Phrasal verbs/Idioms: letra → palavras animadas →
  palavra → itens animados com significado.
- Texto com áudio: player bem embaixo e discreto, grifar/marcar seleção,
  opções menores.
- Animações suaves, sem seções novas; v4 (inserção manual/localStorage/
  exportar/importar) mantida.

- Layout da v4.0 mantido; só entraram os pontos aprovados nas prévias.

## v4.0 — 2026-12-26

Sistema de inserção manual de informações pelo próprio site.

- Botão **+ Adicionar** em todas as categorias (inglês: Palavras soltas,
  Collocations, Chunks, Phrasal verbs, Idioms; japonês: Hiragana, Katakana,
  Kanji, Expressões) e **+ Novo texto** em Texto com áudio, nos dois idiomas.
- Formulário em folha pautada, no mesmo design caderno da v3.0, com os
  mesmos campos das planilhas: palavra/item, significado (PT), frase simples
  (frase de exemplo no japonês), collocations no inglês, leitura em hiragana
  no Kanji, significado da frase no japonês e "Está no Anki" sim/não.
  Textos: título, texto, palavras novas e Anki.
- **Editar** e **Apagar** item/texto direto na tela dele (com confirmação
  antes de apagar). Item repetido na mesma categoria é recusado.
- A ordem se mantém sozinha: inglês em ordem alfabética, japonês em ordem
  gojūon (kanji ordenado pela leitura).
- Persistência no aparelho (`localStorage`): na primeira abertura carrega o
  `data.json`; o que for inserido/editado manualmente fica salvo no aparelho
  e tem prioridade nas próximas aberturas.
- Na tela do menu (bolinha): **Exportar data.json** (baixa os dados atuais),
  **Importar data.json** (carrega um arquivo) e **Restaurar original**
  (volta aos dados do `data.json` publicado, apagando as inserções locais) —
  para sincronizar com a planilha e o GitHub.
- Nenhuma seção nova de conteúdo; todas as funcionalidades da v3.0 mantidas.

## v3.0 — 2026-12-26

Design de caderno de verdade (pegada unissex, mais masculina: capa escura,
cores fortes e sóbrias, nada de rosa/pastel).

- Primeira tela vira a capa do caderno de diário: capa dura azul-marinho/
  grafite com espiral na lateral, elástico, etiqueta pautada com "My Lexico"
  em lettering, "By Berg", explicação do dicionário pessoal e botão
  "Abrir o caderno".
- Animação de passada de folha (page flip 3D) ao abrir a capa e ao navegar
  entre as telas e categorias.
- Páginas internas pautadas como folha de caderno (margem vermelha, espiral),
  títulos em lettering com marca-texto, palavra e significado destacados
  com efeito marca-texto, palavras novas do texto grifadas.
- Sticky tabs coloridas na lateral direita para navegar entre as categorias
  sem voltar ao menu.
- Ícones SVG e botões redesenhados (abrir, voltar, play/pausa, avançar,
  ant./próx.); player de áudio em barra escura.
- Menu da bolinha com setinhas coloridas por categoria.
- Nenhuma seção nova; todas as funcionalidades e dados da v2.0 mantidos.

## v2.0 — 2026-12-26

Primeira versão publicada do My Lexico.

- Primeira tela: botão grande "My Lexico" sobre fundo de caderno pautado,
  "By Berg" e texto explicando o dicionário pessoal.
- Clique no botão → escolha do idioma (Inglês ou Japonês) → o título
  encolhe, vira uma bolinha preta e aparecem as setinhas com as categorias.
- Inglês: Texto com áudio, Palavras soltas, Collocations, Chunks,
  Phrasal verbs, Idioms.
- Japonês: Texto com áudio, Hiragana, Katakana, Kanji, Expressões.
- Tela de categoria: lista em ordem alfabética (japonês: ordem gojūon),
  índice de letrinhas clicável, item selecionado circulado, significado
  em português, frase simples e collocations.
- Texto com áudio: texto com palavras novas grifadas, lista no cantinho,
  player com progresso, play/pausa, avançar, anterior/próximo.
- Dados iniciais: 9 itens de inglês e o texto "Welcome to the Realm —
  Sorcery: Contested Realm".
- Publicado no GitHub Pages: https://claudeberguy-ops.github.io/my-lexico/
