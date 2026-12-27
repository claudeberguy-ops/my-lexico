# Changelog — My Lexico

Todas as versões do app ficam registradas aqui. A cada atualização,
uma cópia da versão é guardada no GitHub (tag/release da versão).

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
