# Changelog — My Lexico

Todas as versões do app ficam registradas aqui. A cada atualização,
uma cópia da versão é guardada no GitHub (tag/release da versão).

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

- **31 capas** estilo livros/cadernos escolares clássicos dos anos 90, uma
  para cada dia do mês: dia 1 = capa 1, …, dia 31 = capa 31 (em meses com
  menos dias, entram as primeiras). Ao abrir o site, carrega a capa do dia
  atual, pela data local do aparelho.
- Temas: geométrico 90s, espaço e planetas, corrida xadrez, grafite urbano,
  oceano e surf, dinossauro, futebol, neon synthwave, skate street,
  mapa-múndi, raios de tempestade, camuflagem, quadriculado, listras
  colegiais, bolinhas retrô, montanhas aventura, foguete retrô, guitarra
  rock, pixel game 8-bit, ondas japonesas, deserto faroeste, gelo ártico,
  vulcão lava, floresta de pinheiros, trem e ferrovia, avião nas nuvens,
  BMX radical, pirata caveira, realeza clássica, circuitos tech e eclipse
  galáctico. Pegada unissex, mais masculina.
- Capas desenhadas só em CSS/SVG dentro do código — nenhuma imagem externa
  nem arquivo de imagem novo. Cada capa tem paleta, padrão, motivo e
  tipografia próprios, mantendo espiral, "My Lexico" em destaque, "By Berg",
  o texto do dicionário pessoal e o botão "Abrir o caderno" (com a mesma
  passada de folha).
- Selinho discreto na capa ("capa do dia 26 · avião nas nuvens") e setinhas
  **‹ ›** para folhear as 31 capas; recarregar a página volta para a capa
  de hoje.
- Nenhuma seção nova; todas as funcionalidades da v4.0 mantidas (inserção
  manual, localStorage, exportar/importar, categorias, player).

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
