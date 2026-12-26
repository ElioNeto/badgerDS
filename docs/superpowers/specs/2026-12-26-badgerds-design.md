# badgerDS — design

Status: rascunho para aprovação. Nada além deste documento foi construído.

## Intenção

Biblioteca de design system em React e Angular, mantida por uma pessoa, para ser usada em vários
projetos pessoais. O primeiro consumidor é o Badgerx, um orquestrador de agentes multiprovider
(Claude e Codex, várias contas por assinatura) com interface web em TypeScript/React e app nativo
em Tauri que embute a mesma UI. Os demais projetos ainda não existem; por isso o DS não pode
assumir o Badgerx.

Pacote: `@teamcode/badgerds`. Repositório: `ElioNeto/badgerDS` (GitHub pessoal), público, licença
MIT (escolha do autor do documento, a confirmar).

## Objetivos

- Um conjunto de tokens e componentes com aparência única, dark primeiro, utilizável em React e em
  Angular.
- Componentes específicos para ferramentas de orquestração de agentes: lista de sessões,
  transcrição, chip de conta, cartão de aprovação, diff, terminal ao vivo, kanban, indicador de
  estado do agente.
- Acessibilidade WCAG 2.2 AA verificada por teste automático e por passada humana com leitor de tela.
- Publicação em npm com proveniência verificável, sem token de longa duração na máquina do autor.

## Não objetivos

- Suporte a frameworks além de React e Angular.
- Tema claro na primeira versão (a arquitetura de tokens deve permitir adicioná-lo sem retrabalho).
- SSR como requisito da primeira versão (a decidir com dado da fase 0).
- Reescrever terminal e diff do zero: envolver bibliotecas existentes.

## Antiobjetivos (falha mesmo que funcione)

- Qualquer nome, dado, e-mail ou referência de empregador ou de terceiros no código, no histórico,
  nas fixtures, nos exemplos, nos metadados do pacote ou no Storybook publicado.
- Commit com autor diferente do noreply do ElioNeto, ou com committer fora das exceções
  explícitas da seção Segurança (merge do GitHub e workflow de release restrito).
- Estado do agente comunicado só por cor.
- Dois frameworks com comportamento divergente sem que isso esteja documentado.

## Restrições

- Fontes livres e auto-hospedadas: Inter (interface) e JetBrains Mono (terminal e diff), ambas OFL.
  Nenhuma fonte paga e nenhum ativo copiado de outro produto.
- Tokens são a única origem de cor, tipografia e espaçamento; hex solto fora dos tokens é erro de
  lint.
- Publicação só por workflow protegido do GitHub Actions, nunca da máquina do autor.

## Referência visual

Inspirada em uma página pública de produto com estética dark de ferramenta de desenvolvimento.
Valores extraídos do CSS da página, portanto aproximados (as contagens misturam seções da página):

- Superfícies em camadas de cinza quase preto (`#1f1f1f`, `#212121`, `#242424`, `#2b2b2b`,
  `#303030`) e preto; profundidade por diferença de claridade, não por sombra.
- Texto `#ffffff`; secundário `#999999` e `#ababaf`. Acento único `#0099ff`, também no foco.
- Bordas de 1px em `rgba(255,255,255,0.10)`.
- Inter com recursos OpenType (`cv01`, `cv09`, `cv11`) e números tabulares; escala de display
  54/44/42/36/28 px; corpo entre 13 e 16 px; pesos 400, 500 e 700.

Isso é inspiração de princípio. Nada é copiado.

### Contraste dos valores de referência (recalculado, fórmula WCAG)

| Par | Razão | Consequência |
|---|---|---|
| borda branca 10% sobre `#1f1f1f` | 1,3518:1 | falha 1.4.11 se for o único limite de um controle |
| branco sobre `#0099ff` | 2,9998:1 | falha para texto, inclusive no limiar de 3:1 |
| preto sobre `#0099ff` | 7,0005:1 | passa |
| `#0099ff` sobre `#1f1f1f` | 5,4947:1 | passa |
| `#999999` sobre `#1f1f1f` | 5,7855:1 | passa |
| `#0099ff` sobre `#303030` | 4,3997:1 | falha como texto normal |

Método: composição alfa em sRGB (a borda a 10% resulta em RGB 53,4 sobre `#1f1f1f`) antes da
linearização, e razão `(L_clara + 0,05) / (L_escura + 0,05)`. O limite de 3:1 vale também para
informação visual necessária à identificação de um controle ou de seu estado; o teste de contraste
da F1 usa o par real de cada estado, não só os pares desta tabela.

Decisões de design derivadas (do autor do documento, a corrigir):

- Botão primário com texto preto sobre o acento.
- Campos com borda mais forte que a divisória; a borda de 10% fica só para divisórias.
- Texto em acento só sobre as superfícies mais escuras; verificar cada par no teste de contraste.
- O azul de acento (interativo) e a cor do estado "rodando" são separados.
- "Negado" e "limite" são estados distintos, cada um com ícone e rótulo próprios.

## Estados do agente

Rodando, aguardando aprovação, negado, limite atingido, feito e conta trocada. Cada estado tem cor,
ícone de forma distinta e rótulo; a cor nunca é o único sinal. Os valores finais saem da fase 1,
com teste de contraste e simulação de daltonismo (azul e violeta são o par de maior risco).

## Abordagens consideradas para entregar React e Angular

- **A. Tokens + Web Components (Lit ou Stencil) + wrappers React e Angular.** Uma implementação por
  componente, manutenção menor no longo prazo. Riscos: formulários (Angular exige
  `ControlValueAccessor` nos controles; `ElementInternals` cobre a participação no formulário HTML),
  SSR e hidratação, acessibilidade entre shadow roots, divergência de WebView entre WebView2
  (Windows) e WebKit (macOS e Linux) no Tauri. O `custom-elements.json` é metadado, não gera
  wrapper sozinho; a geração depende da ferramenta e da versão.
- **B. Duas bibliotecas nativas (React e Angular) com tokens, contratos de componente e testes
  compartilhados.** Melhor ergonomia em cada framework e acessibilidade idiomática. Custo: o dobro
  de implementação, testes e documentação, com risco de deriva.
- **C. React primeiro, Angular depois.** Menor custo inicial. Só é aceitável com autorização
  explícita para adiar o Angular, porque o pedido é entregar os dois.

Escolha: não decidida. Não há consumidor Angular hoje, mas o DS atenderá vários projetos, o que
favorece A; a revisão independente mostrou que o limite de "30% de código específico por
framework" proposto no rascunho não tem base. A **fase 0 decide por medição**, comparando A com uma
baseline pequena de B (ver abaixo). C só entra com autorização do autor.

## Fases

**F0 — Decisão por medição.** Spike curto com Button, Input (formulário), Dialog e Tooltip em A
(Lit, e Stencil se justificar) e em B, instalados como pacotes em um projeto React e um Angular
limpos, cada um sem exigir o outro framework.

*Regras fixadas antes de começar o spike* (registradas no ADR, não ajustadas depois dos números):

- **Cenários obrigatórios:** valor, validação, submit, reset, disabled e touched (formulário
  reativo e template-driven no Angular; controlado e não controlado no React); Dialog com foco,
  retorno de foco e leitor de tela; Tooltip e Dialog com teclado; smoke no Tauri com WebView2 real,
  além dos snapshots em Linux, e smoke em cada runtime adicional (WKWebView, WebKitGTK) que o autor
  incluir no suporte. O WebView2 é o mínimo obrigatório.
- **Matriz de versões e runtimes:** versões de React, Angular, Lit ou Stencil, Style Dictionary e
  Node registradas no ADR; WebView2 (Windows), WKWebView (macOS) e WebKitGTK (Linux) tratados como
  alvos distintos, limitados aos runtimes que o Tauri suporta de fato.
- **Geração de wrappers e tokens:** o spike testa a geração real dos wrappers (ou a escrita deles)
  nas versões escolhidas de Lit ou Stencil, e não só a teoria. A versão do Style Dictionary e o
  schema DTCG ficam fixados, com teste de aliases e de saídas (CSS, JSON e tipos).
- **SSR:** não faz parte do contrato inicial. Passa a integrar o contrato se o autor decidir que
  algum consumidor o exige; nesse caso o ADR registra a data e a F0 testa renderização e hidratação
  de ponta a ponta. Sem SSR no contrato, o ADR registra isso como limite conhecido.
- **Medição:** peso inicial (bytes do bundle por entry point, comprimido) e custo de adaptação
  (linhas e arquivos específicos por framework depois de cumprido o contrato), medidos com a mesma
  ferramenta nas duas abordagens. **Antes do spike**, o ADR fixa: a ordenação das métricas de
  adaptação (primeiro linhas, depois arquivos, ou a combinação que o autor escolher; se linhas e
  arquivos divergirem, o caso vai ao autor) e o método de repetição (número de execuções
  independentes da mesma medição e como se calcula a variação entre elas).
- **Regra de decisão:** só A e B que passarem em todos os cenários obrigatórios competem. Se **só
  uma** for elegível, ela vence. Peso e custo de adaptação são agregados somando todos os entry
  points de cada abordagem. Entre duas elegíveis, vence a de menor custo de adaptação, **desde que**
  o peso agregado dela não seja pior que o da outra por mais do que a variação medida entre
  execuções repetidas da mesma medição (a F0 mede essa variação; não há limiar numérico fixado de
  antemão, porque nenhum tem fonte). Vão ao autor, com a tabela completa: empate dentro da
  variação, caso em que a opção de menor adaptação tem peso pior além da variação, indicadores de
  adaptação que divergem entre si, entry points que divergem no resultado, e caso em que nenhuma
  abordagem passa. C só entra com autorização explícita do autor.
- **Entry points e pacotes:** o spike entrega um mapa explícito de workspace para manifest
  publicável (subpaths, `exports`, formatos de tipos, dependências externas e `peerDependencies`
  por pacote, já que peers são definidos por manifest) e prova esse mapa instalando o tarball real
  em consumidores limpos de React e de Angular, cada um sem o outro framework. Se a saída exigir
  um ou mais pacotes além de `@teamcode/badgerds`, a decisão volta ao autor.

*Itens externos a confirmar na documentação oficial:* regras atuais do npm para escopo, organização
e trusted publishing; bootstrap do primeiro publish (ver Segurança); versões e geração de
wrappers por Lit ou Stencil; plano do GitHub e disponibilidade de required reviewers.

Entrega: ADR com tabela de números. Aceite: ADR revisado por agente independente.

**F1 — Tokens e temas.** Pacote `tokens` (Style Dictionary, formato DTCG, três camadas: primitivo,
semântico, componente) com tema dark. Saída: CSS custom properties, JSON e tipos. Aceite: build sem
diff não intencional; teste automático que calcula o contraste de todos os pares declarados e falha
abaixo de 4,5:1 (texto) e 3:1 (UI e foco); lint que proíbe hex fora de tokens; respeito a
`prefers-reduced-motion` e `forced-colors`.

**F2 — Primitivos.** Botão, input, select/combobox, checkbox/radio/switch, tabs, tooltip, dialog,
toast, tabela, menu, badge de estado, ícone, skeleton, banner. Aceite por componente: story com
todos os estados; zero violações axe; teclado completo (padrões WAI-ARIA APG); foco visível de 2px
com contraste; snapshot visual; uso funcional em React e em Angular (formulários reativos e
template-driven); tipos exportados.

**F3 — Compostos de orquestração.** Lista de sessões, transcrição, chip de conta, cartão de
aprovação, diff, terminal ao vivo, kanban, indicador de estado. Aceite: contrato de dados e estados
(carregando, vazio, erro, limite) por componente; cartão de aprovação operável só por teclado e
anunciado por leitor de tela; troca de conta anunciada (`aria-live`) com confirmação se houver
tarefa em andamento; kanban com alternativa ao arrastar acionável por clique, toque e teclado
(menu ou botões; WCAG 2.5.7). Metas de desempenho para listas e terminal são propostas e só se
fixam depois de medir.

*Fronteira de confiança dos compostos* (aprovação, transcrição, diff e terminal):

- O DS apresenta e emite eventos; **a autorização fica no consumidor**. O cartão de aprovação nunca
  decide nada sozinho.
- Cada evento de aprovação carrega o identificador do pedido e o estado atual; o componente
  descarta resposta para pedido obsoleto ou já resolvido, e ignora duplicação. Há testes de
  obsolescência e de duplicação no componente.
- Isso é só uma camada. O **consumidor revalida** ator, pedido e estado autoritativo antes de
  agir, e aplica a decisão como transição **atômica e idempotente** (repetir a mesma decisão não
  tem efeito novo; decisões concorrentes sobre o mesmo pedido resultam em exatamente uma). O DS
  publica um guia de integração e um conjunto de testes de referência de concorrência e de
  repetição para o consumidor adaptar; o componente nunca é a única barreira.
- Todo conteúdo recebido (transcrição, diff, saída do terminal, nomes de conta) é dado, não marcação
  nem instrução: renderização com escape por padrão, links com esquema permitido e destino
  visível, sem execução de conteúdo. Testes de renderização com conteúdo hostil (HTML, links
  `javascript:`, sequências de escape de terminal que tentem operações privilegiadas como mudar
  título, ler clipboard ou abrir links sem ação do usuário).

**F4 — Documentação.** Storybook, guia por framework, guia de tokens, página de acessibilidade,
changelog. Aceite: todo componente tem exemplo em React e em Angular que compila no CI. O
Storybook só é **publicado** depois do saneamento do histórico e da varredura de termos
proibidos sobre o build final (ver Segurança); até lá ele roda só localmente e em artefato privado.

**F5 — Publicação 0.x.** Aceite: instalação em projeto limpo React e Angular a partir do registro,
sem erro de tipos, proveniência verificável e SBOM anexado.

## Acessibilidade e governança

- Meta WCAG 2.2 AA. Critérios relevantes: 2.4.11 foco não obscurecido, 2.5.8 alvo mínimo de 24px,
  2.5.7 alternativa ao arrastar (por clique ou toque simples, e também por teclado), 3.3.8
  autenticação acessível.
- Foco visível de 2px é regra do projeto (mais estrita que o mínimo do WCAG). Zero violações do axe
  é um check parcial, não prova de conformidade.
- Passada humana com leitor de tela (NVDA no Windows, VoiceOver no macOS) a cada fase, com evidência
  manual registrada dos fluxos críticos (aprovação, troca de conta, kanban); agentes não substituem
  isso.
- Tokens com nomes semânticos, nunca pelo valor. Mudança de token leva changeset e o resultado do
  teste de contraste. Depreciação avisada em uma versão menor antes da remoção. Decisões em ADR.

## Segurança e cadeia de suprimentos

- Lockfile versionado, instalação com `--frozen-lockfile`, scripts de build de dependências
  bloqueados salvo lista explícita, auditoria (`pnpm audit` e OSV-Scanner), verificação de
  licenças permissivas, SBOM (CycloneDX), Dependabot ou Renovate.
- **Primeiro publish (a provar na F0).** O fluxo usual do npm configura a confiança do trusted
  publishing na página de um pacote que já existe. Ainda não está provado que a conta do autor pode
  criar o pacote no escopo `@teamcode`, qual bootstrap o npm aceita e como comprovar a proveniência
  da primeira versão com fonte pública. Se for preciso uma credencial inicial, isso é uma exceção
  decidida pelo autor, com token granular efêmero, restrito ao pacote, revogado logo depois do
  workflow protegido.
- Publicação por trusted publishing (OIDC) com proveniência; 2FA na conta npm; nenhum token de longa
  duração.
- **Workflow de release:** `id-token: write` só no job de publicação, hospedado pelo GitHub; tag e
  workflow protegidos; o artefato publicado é fixado ao SHA aprovado. A aprovação manual usa
  environment com required reviewers, **se o plano e a visibilidade do GitHub oferecerem isso**; a
  F0 verifica isso e como a autoaprovação funciona para um mantenedor solo. Se não houver, a
  aprovação é o gatilho manual do release, restrito ao autor e a uma tag protegida cujo SHA é o
  aprovado, e o workflow recusa rodar para qualquer outro ator ou SHA. O release exige também a
  evidência de que a varredura de termos rodou, com sucesso, **no SHA exato que será publicado** e
  **nos artefatos efetivamente publicados**: a evidência fica atrelada ao digest do tarball npm e
  ao digest do build do Storybook, e o job de publicação confere que os digests publicados são
  iguais aos varridos. Um SHA que gere builds diferentes não herda a evidência.
- Actions fixadas por SHA, `contents: read` por padrão, nada de `pull_request_target` com código de
  fork.
- **Identidade.** O hook local `pre-commit` valida a identidade efetiva (`git var GIT_AUTHOR_IDENT`
  e `git var GIT_COMMITTER_IDENT`), e não só variáveis de ambiente e `user.email`; recusa tudo que
  não seja o noreply `18756830+ElioNeto@users.noreply.github.com`. O CI confere autor e committer
  dos objetos reais de todos os commits introduzidos. O **autor** é sempre o noreply do ElioNeto,
  sem exceção. O **committer** pode ser, além do noreply, só: (a) a identidade de merge do GitHub
  (`GitHub <noreply@github.com>`, em merge pela interface) e (b) a identidade do workflow de
  release, e esta última apenas em commits que alterem somente os arquivos de versão e de
  changelog gerados pelo release. A identidade exata do workflow de release (nome e e-mail) é
  fixada no ADR da F0, **antes** de configurar o CI, e o CI compara contra esse valor fixo.
  Qualquer outra identidade falha o CI. O noreply, por si só, não
  autentica autoria. No GitHub, as opções "Keep my email addresses private" e "Block command line
  pushes that expose my email" já estão ligadas.
- **Contribuições externas.** Na fase inicial o repositório não mescla PR de fork: como o autor é
  sempre o noreply do ElioNeto, uma contribuição externa vira sugestão em issue e o mantenedor a
  reimplementa em commit próprio. Se isso mudar, a política de atribuição e a regra de identidade
  do CI são revistas por decisão do autor antes de aceitar o primeiro PR de fork.
- Segredos: gitleaks no hook e no CI, e secret scanning com push protection do GitHub.
- **Termos proibidos.** Varredura por lista de termos, que não é versionada (ela mesma vazaria o
  que protege): fica em segredo do Actions e em configuração local do hook. A lista só é entregue a
  um workflow **protegido**, cujo scanner e definição vêm do ramo `main` protegido (fixados por
  SHA) e que trata o conteúdo da mudança estritamente como dado: não executa scripts, hooks nem
  gerenciadores de pacote vindos do conteúdo varrido com acesso à lista. A saída do job é só o
  resultado (passou ou falhou, e contagem), sem reproduzir os termos nem trechos sensíveis, nem em
  log, artefato ou anotação. A varredura é **barreira antes da exposição**, não detecção depois
  dela: (1) roda localmente, pelo mantenedor, no hook `pre-push` e antes de qualquer push que
  introduza conteúdo, e o push só acontece se passar; (2) roda no CI como check obrigatório
  **antes do merge** em `main`, enquanto o repositório for privado ou o conteúdo ainda estiver em
  ramo não público; (3) roda antes de cada release, no SHA exato e nos artefatos a publicar. Uma
  varredura que só rode depois de um push em `main` não conta como barreira. Falha de forma
  bloqueante em todos os pontos. Cobre o objeto final, todas as refs, tarball, metadados do pacote,
  histórico git, fixtures, e tudo que será tornado público (artefatos, logs e Storybook). Como o
  repositório não mescla PR de fork na fase inicial, nenhum código de fork roda com acesso à lista.
- **Sequência de abertura:** sanear o histórico, tornar o repositório público, publicar o release com
  proveniência. O repositório é criado **privado** e só se torna público depois da varredura do
  histórico inteiro, de todas as refs e do tarball, porque histórico publicado não se desfaz. O
  documento e o repositório não contêm caminhos locais de usuário: usar sempre caminho relativo.
- Repositório de um mantenedor: a proteção de branch não exige aprovação humana adicional; usa-se
  checks obrigatórios e revisão cruzada por agente como check, que não substitui revisão humana.

## Condições obrigatórias antes de abrir o repositório

Portão único de exposição pública. Nada disto é opcional, e a F0 prova a parte técnica antes de o
repositório poder abrir. Cada item lista a evidência que o autor anexa ao ADR de abertura.

1. **Ingresso privado e promoção do objeto exato.** Conteúdo novo entra sempre por uma ref
   **privada** (repositório ou ramo de staging que não é público). A varredura de termos, a de
   segredos e a checagem de identidade rodam ali. Só depois de passarem o **mesmo objeto** (mesmo
   SHA, sem reescrita) é promovido para qualquer ref pública (`main`, tags, releases). Nenhuma ref
   pública recebe conteúdo por push direto. Isto vale também depois da abertura: o hook local
   `pre-push` é conveniência e pode ser pulado (`--no-verify`, ambiente sem o hook), por isso a
   barreira real é a promoção validada, não o hook.
   *Evidência:* teste na F0 que tenta o push direto a uma ref pública com o hook pulado e
   falha; registro da promoção do SHA validado.
2. **Prova de que o histórico antigo não está acessível.** Ou publicar a partir de um remoto novo
   que nunca recebeu o histórico antigo, ou provar a inacessibilidade dos SHAs antigos. A prova
   tem quatro partes, todas obrigatórias: (a) inventário dos SHAs antigos conhecidos; (b) consulta
   **autenticada** por SHA ao remoto, com **controle positivo**: um SHA atual que deve responder,
   para provar que a consulta tem acesso (um 404 sozinho não distingue "removido" de "sem
   acesso"); (c) evidência de que nenhuma ref, PR, issue ou cache de página os retém; (d) a
   consulta repetida depois da abertura. Sem isso, usar o remoto novo.
   *Evidência:* saída da consulta autenticada com o controle positivo.
3. **Varredura nos artefatos exatos.** A evidência de varredura fica atrelada ao SHA, ao digest do
   tarball npm e ao digest do build do Storybook; o job de publicação confere que os digests
   publicados são iguais aos varridos. Se o Storybook tiver deploy independente (F4), ele passa
   pela mesma conferência de digest do build escaneado. Sem evidência para o digest, não publica.
4. **Identidade e autoria.** Autor sempre o noreply do ElioNeto; committer só nas exceções
   explícitas (merge do GitHub e workflow de release restrito, com identidade fixada no ADR antes de
   configurar o CI). O CI confere os objetos reais de todos os commits que entram na promoção.
5. **Release.** Workflow e tag protegidos, `id-token: write` só no job de publicação, gatilho
   restrito ao autor e ao SHA aprovado, aprovação por required reviewers se o plano do GitHub
   oferecer (provado na F0) ou gatilho manual do autor.
6. **Escopo e primeiro publish no npm.** Titularidade de `@teamcode` confirmada, permissão de criar
   o pacote provada, bootstrap do primeiro publish e proveniência comprovados com a fonte pública.
7. **Revisão de texto final.** Varredura de termos sobre o documento, o código, os metadados, o
   Storybook e o histórico a promover, sem caminho local de usuário nem referência de terceiros.

## Estratégia multiagente na construção

Contrato primeiro (tokens, tipos e contratos de componente), implementação por fronteira em
worktrees separadas, PRs pequenos, CI como juiz. Quem escreve nunca revisa.

- Arquitetura, ADRs, o spike e contratos de componentes de risco (aprovação, diff, transcrição):
  modelo Claude de maior capacidade disponível; revisão independente do ADR por Codex.
- Tokens, pipeline, stories e documentação: Claude de volume (Sonnet).
- Primitivos: Claude Code implementa o núcleo e o wrapper React; Codex implementa o wrapper Angular
  e os testes de formulário. Cada lado lê só o contrato até a integração.
- Compostos: estados e invariantes definidos pelo modelo de maior capacidade; componentes distintos
  implementados em paralelo por Claude e Codex, com troca na revisão.
- Testes por autoria cruzada. Revisão cruzada obrigatória por PR; passada adversarial de
  acessibilidade; segurança e cadeia de suprimentos revisadas de forma independente por dois
  agentes.
- Nenhum modelo Haiku.
- **A escala acima é provisória.** A distribuição entre Claude e Codex só se fixa depois de um
  piloto com tarefas equivalentes, definidas de antemão, medindo qualidade do diff e dos testes,
  retrabalho, tempo e cota, com regra de decisão escrita antes de rodar. Nomes de modelo, cotas e
  ranking não têm evidência comparável hoje.
- A divisão de autoria e revisão por fronteira (núcleo, wrappers, testes) só se aplica depois do ADR
  da F0: se B vencer, não existe núcleo compartilhado de componentes, e a divisão por framework
  substitui a descrita para A.
- Aprovação de fase, credenciais de release e publicação são sempre do autor, nunca de um agente.
  Nenhum agente recebe a capacidade de aprovar o release nem token de publicação.

## Ferramentas (hipóteses, confirmar na fase 0)

pnpm workspaces com Turborepo (Nx se o build Angular pesar); Style Dictionary; Storybook com addon
de acessibilidade; Vitest com modo browser e Playwright; axe-core; regressão visual por screenshots
em contêiner Linux fixo, mais passada em WebKit e smoke no WebView2 real; changesets com versões
alinhadas dos pacotes; GitHub Actions. Pacotes previstos: `tokens`, `core` (se A), `react`,
`angular`, `docs`.

## Decisões já tomadas pelo autor

- Sem consumidor Angular agora, mas o DS atenderá outros projetos do autor.
- Repositório público; pacote `@teamcode/badgerds`; repositório `ElioNeto/badgerDS`.
- Repositório local em `dev/pessoal/badgerDS` (dentro do perfil do autor), remoto criado como
  privado.

## Pendente

- Confirmar a propriedade do escopo npm `@teamcode` (`npm org ls teamcode` depois do login); se não
  for do autor, escolher outro escopo.
- Confirmar que o nome `teamcode` não tem relação com terceiros.
- Licença: MIT proposta; Apache-2.0 se quiser a cláusula de patente.
- Idiomas da interface (pt-BR e inglês) e necessidade de RTL.
- Plataformas alvo do Tauri.
- Escolha final entre A, B e C (decidida pela fase 0), Lit ou Stencil, Turborepo ou Nx.
- Cota e modelos do Codex disponíveis.

## Riscos

Wrappers Angular de Web Components com formulários e SSR podem custar mais que o previsto;
divergência entre WebView2 e WebKit; escopo inflado dos compostos; paleta de referência que falha
em contraste de campo e de botão primário; vazamento de identidade no histórico antes de tornar o
repositório público; cota das assinaturas limitando o paralelismo; mantenedor único.

## Plano de reversão da criação do repositório

- Local: remover a pasta do repositório (nada além do design e do hook mora nela).
- Remoto: apagar `ElioNeto/badgerDS` na página de configurações do GitHub (o token do `gh` do
  ElioNeto não tem `delete_repo`, então a exclusão é manual).
- O que não volta: nada, enquanto o repositório for privado e sem publicação no npm. Publicação no
  npm só ocorre depois da fase 5 e não se desfaz por completo (a versão pode ser descontinuada, mas
  o nome da versão não se reutiliza).
- Confirmar que voltou: a pasta não existe e `gh api repos/ElioNeto/badgerDS` retorna 404.
- Histórico: em 2026-12-26 o histórico foi reescrito como um único commit raiz para remover um
  caminho local de usuário que aparecia na primeira versão deste documento. Os commits antigos
  continuam alcançáveis pelo SHA no GitHub (verificado em 2026-12-26) até a coleta de lixo do
  servidor, e este repositório não tem como forçá-la. **Regra obrigatória antes de tornar o
  repositório público:** publicar a partir de um remoto novo que nunca recebeu o histórico antigo
  (apagar `ElioNeto/badgerDS` e recriá-lo vazio, ou usar outro nome), com o conteúdo saneado; ou,
  se o autor preferir manter o remoto atual, anexar a prova de que os SHAs antigos deixaram de ser
  acessíveis (por exemplo, a consulta pelo SHA retorna 404) e de que nenhuma ref ou PR os
  referencia. Sem uma das duas, o repositório não abre. Apagar exige `delete_repo`, que o token do
  ElioNeto não tem, então é uma ação manual do autor.
