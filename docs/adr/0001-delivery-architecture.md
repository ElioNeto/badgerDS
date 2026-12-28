# ADR 0001: Arquitetura de entrega

Este ADR reúne as decisões de entrega do badgerDS. Esta versão registra apenas a toolchain fixada e a
identidade do workflow de release; outras seções serão acrescentadas por tarefas posteriores.

## Versões fixadas

Consulta feita em 2026-12-26. Cada linha traz a versão fixada. As linhas de pacotes npm são versões
**instaladas** (`pnpm-lock.yaml`, conferidas com `pnpm ls --depth 0`); o registro consultado é o npm
(`npm view <pacote> version`). As linhas que não são pacotes npm instalados (crate `tauri`, Rust,
formato e schema DTCG, navegadores do Playwright) são versões **apenas consultadas** em catálogo ou
documentação, e dizem isso na coluna de versão.

### Como executar o pnpm neste Windows

`pnpm` no plano significa `corepack pnpm`. A versão fica fixada em `packageManager`
(`pnpm@12.31.0`) e o Corepack a obedece. `corepack enable` falha neste ambiente com EPERM ao gravar
em `C:Program Files
odejs` (o diretório do Node não é gravável sem privilégio elevado), então não
há atalho `pnpm` no PATH e não se cria atalho fora do repositório. A forma de comando é, por
exemplo, `corepack pnpm --version` e `corepack pnpm install --frozen-lockfile`. Em ambiente onde o
`corepack enable` funcione, `pnpm` direto é equivalente.

| Item | Versão | Fonte |
| --- | --- | --- |
| Node | 24.18.1 exata (`.nvmrc` e `engines.node`, sem faixa) | versão do Node usada para o trabalho, <https://nodejs.org/en/about/previous-releases> |
| pnpm | 12.31.0 (`packageManager`) | <https://www.npmjs.com/package/pnpm> |
| Turborepo (`turbo`) | 2.11.17 | <https://www.npmjs.com/package/turbo> |
| TypeScript | 6.0.3 (a 7.1.2 é a mais recente no npm, mas o Angular 22 exige `>=6.0 <6.1`; o template do Angular CLI 22.3.2 declara `~6.0.2`) | <https://www.npmjs.com/package/typescript>, peer de `@angular/compiler-cli@22.3.4` (`npm view @angular/compiler-cli@22.3.4 peerDependencies`, 2026-12-26) |
| Vitest | 5.1.2 | <https://www.npmjs.com/package/vitest> |
| Vite | 7.3.8 (fixado de forma explícita; ver nota de licença) | <https://www.npmjs.com/package/vite>; faixa aceita pelo Vitest: `^6.4.0 || ^7.0.0 || ^8.0.0` |
| Playwright | 1.66.1 | <https://www.npmjs.com/package/playwright> |
| Style Dictionary | 5.8.1 | <https://www.npmjs.com/package/style-dictionary> |
| React / React DOM | 19.3.1 | <https://www.npmjs.com/package/react> |
| Angular (`@angular/core`) | 22.3.4 | <https://www.npmjs.com/package/@angular/core> |
| Angular CLI (`@angular/cli`) | 22.3.2 | <https://www.npmjs.com/package/@angular/cli> |
| ng-packagr | 22.3.0, fixado só para o spike Angular A | `npm view ng-packagr@22.3.0 deprecated peerDependencies`, consultado em 2026-12-26. Depreciação: “Use the Angular CLI library builder (@angular/build:library) instead.” Peers: TypeScript `>=6.0 <6.1`, compiler-cli `^22.0.0 \|\| ^22.3.0-next \|\| ^22.4.0-next`, tslib `^2.3.0` e Tailwind CSS opcional `^2.0.0 \|\| ^3.0.0 \|\| ^4.0.0`. |
| Lit | 3.3.3 | <https://www.npmjs.com/package/lit> |
| Stencil (`@stencil/core`) | 4.45.8 | <https://www.npmjs.com/package/@stencil/core> |
| Tauri CLI (`@tauri-apps/cli`) | 2.13.1 | <https://www.npmjs.com/package/@tauri-apps/cli> |
| Tauri (crate `tauri`, linha estável) | 2.13.1, apenas consultada no catálogo, não instalada (a 3.0.0-alpha.7 é pré-lançamento e não é usada) | <https://crates.io/crates/tauri> |
| Rust (`cargo`) | 1.98.0, apenas consultada (toolchain local, `cargo --version`) | toolchain local |

A entrada do ng-packagr mudou a identidade de resolução de Vite e Vitest no lockfile da raiz pelos peers opcionais `less`, `sass` e `sass-embedded`. Use o mesmo lockfile para medir A e B.

### Complementos (Step 1b)

| Item | Versão | Fonte |
| --- | --- | --- |
| Formato DTCG (Design Tokens Format Module) | 2025.10, versão estável de 2025-10-28, apenas consultada na documentação | <https://www.designtokens.org/tr/2025.10/> |
| Schema JSON do formato DTCG | 2025.10 (JSON Schema draft-07), apenas consultado; conferido em 2026-12-26 | <https://www.designtokens.org/schemas/2025.10/format.json> |
| Provider do Vitest modo browser (`@vitest/browser-playwright`) | 5.1.2, alinhado ao Vitest, com `playwright` 1.66.1 | <https://www.npmjs.com/package/@vitest/browser-playwright> |
| Navegadores do Playwright | os que acompanham o Playwright 1.66.1; apenas consultados, não baixados nesta tarefa | <https://playwright.dev/docs/browsers> |
| Medidor de bundle | `size-limit` 14.3.0 com `@size-limit/file` 14.3.0 | <https://www.npmjs.com/package/size-limit> |
| Leitor de YAML dos testes de workflow (`yaml`) | 2.9.1 exata, devDependency da raiz (ISC, sem dependências; usada pelo teste de permissões de `.github/workflows/docs.yml`) | <https://www.npmjs.com/package/yaml>, fixada em 2026-12-26 com `pnpm add -D -E yaml@2.9.1` |
| Compressor efetivo | Brotli, qualidade 11 (`BROTLI_PARAM_QUALITY: 11`), pelo `node:zlib` do Node 24.18.1; é o modo padrão do `@size-limit/file` 14.3.0 (sem `gzip: true` e sem `brotli: false`); gzip nível 9 e medição sem compressão ficam fora de uso | código instalado `node_modules/@size-limit/file/index.js`, lido em 2026-12-26 |

### Dependências dos consumidores limpos (Tarefa 5)

Instaladas só nos consumidores temporários de `spike/consumers/` (fora do workspace; não entram no
`pnpm-lock.yaml` da raiz). Versões consultadas em 2026-12-26 com `npm view <pacote>@<versão>`; as do
Angular seguem a linha 22.3 já fixada, e `@angular/build` 22.3.2 acompanha o CLI 22.3.2.

| Item | Versão | Fonte |
| --- | --- | --- |
| `@angular/build` | 22.3.2 (peer `typescript >=6.0 <6.1`) | <https://www.npmjs.com/package/@angular/build> |
| `@angular/compiler`, `@angular/compiler-cli`, `@angular/common`, `@angular/forms`, `@angular/platform-browser` | 22.3.4 (iguais ao `@angular/core`) | <https://www.npmjs.com/package/@angular/compiler-cli> |
| `rxjs` | 7.8.2 (faixa aceita pelo Angular: `^6.5.3 \|\| ^7.4.0`) | <https://www.npmjs.com/package/rxjs> |
| `tslib` | 2.9.1 | <https://www.npmjs.com/package/tslib> |
| `@types/react` / `@types/react-dom` | 19.3.4 / 19.3.0 | <https://www.npmjs.com/package/@types/react> |

Scripts de build dos consumidores ficam bloqueados (`allowBuilds` com `false`); no consumidor Angular
o pnpm exige negar explicitamente `@parcel/watcher`, `lmdb` e `msgpackr-extract`, que dependem de
binários pré-compilados por pacotes opcionais da plataforma.

Cada consumidor tem lockfile versionado (`spike/consumers/<framework>/pnpm-lock.yaml`, só pacotes de
terceiros) e instala com `--frozen-lockfile`; os pacotes internos entram depois, por `file:` e por
`overrides`. A allowlist de licenças da raiz vale para a árvore final. No consumidor Angular,
`@angular/build` 22.3.2 traz o Vite 8 e este o `lightningcss` (MPL-2.0); o `overrides` do consumidor
o remove (`lightningcss: "-"`), e o `ng build` continua funcionando. Resta `caniuse-lite` 1.0.30001835
(CC-BY-4.0, dados), via `browserslist`, sem remoção possível. Exceção de licença **só para esse
pacote** (`packageExceptions` em `.license-allowlist.json`, aplicada por `scripts/check-licenses.mjs`):
nome `caniuse-lite`, licença `CC-BY-4.0`, motivo: dados do browserslist usados em tempo de build pelo
consumidor Angular e pelo workspace raiz via ng-packagr, que nunca entram em pacote publicado; revisão: reavaliar no release. A
CC-BY-4.0 continua proibida para qualquer outro pacote.

Convenção de `peerDependencies`: faixa caret da versão fixada nesta seção (por exemplo `^19.3.1` para
`react` e `react-dom`, `^22.3.4` para `@angular/core`, `@angular/common` e `@angular/forms`), declarada
por pacote em `spike/package-map.json`; as dependências de desenvolvimento e dos consumidores seguem
exatas.

Mundo fechado dos consumidores: o lockfile resolvido passa por uma lista de permissão que falha
fechada (`spike/consumers/closed-world.mjs`), lida com um parser YAML de verdade, dependência de
desenvolvimento da raiz:

| Item | Versão | Fonte |
| --- | --- | --- |
| `yaml` | 2.9.1 (ISC, sem dependências; `js-yaml` 5.6.1 é MIT, mas traz `argparse` com PSF-2.0, fora da allowlist) | <https://www.npmjs.com/package/yaml> |

### Perfil DTCG adotado

Rótulos: **A** = caso medido, com o teste que o demonstra (linhas de
`spike/dtcg-rehearsal/rehearsal.test.ts`); **B** = observado em revisão ou em sondagem manual, NÃO
coberto por teste; **C** = requisito para a Tarefa 13. As tabelas de casos medidos estão no
README do ensaio (`spike/dtcg-rehearsal/README.md`).

**C.** O pipeline da Tarefa 13 adota o perfil **DTCG Format Module 2025.10, sem o Resolver Module e
sem extensões próprias**, validado contra o schema <https://www.designtokens.org/schemas/2025.10/format.json>
(fonte: <https://www.designtokens.org/tr/2025.10/>, consultada em 2026-12-26), com Style Dictionary
5.8.1 e Ajv 8.20.0.

**A.** Casos medidos selecionados (Style Dictionary 5.8.1 chamado direto, log `silent`, exceto as
duas últimas linhas, que passam por `buildTokens` com log `verbose`):

| Entrada | Transform e formato | Resultado exato | Teste e o que confere |
| --- | --- | --- | --- |
| oklch `[0.6, 0.1, 250]`, sem alfa | `color/css`, `css/variables` | `--c: #4f84ba;` | `:323-328`, a linha CSS |
| oklch `[0.6, 0.1, 250]`, alfa 0,5 | `color/css`, `css/variables` | `--c: rgba(79, 132, 186, 0.5);` | `:323-328`, a linha CSS |
| Display P3 `[1, 0, 0]`, alfa 0,5, sem `hex` | `color/css`, `css/variables` | `--c: rgba(255, 11, 12, 0.5);` | `:330-333`, a linha CSS |
| Display P3 `[1, 0, 0]`, alfa 0,5, `hex: '#123456'` | `color/css`, `css/variables` | `--c: #123456;` | `:343-352`, a linha CSS |
| sRGB `[1, 0, 0]`, `hex: '#123456'` | `color/css`, `css/variables` | `--c: #ff0000;`, sem `123456` | `:343-352`, o texto CSS |
| sRGB `[none, 0.5, 0.5]` | `color/css`, `css/variables` | `--c: #000000;` | `:354-359`, a linha CSS |
| Display P3 `[none, 0.5, 0.5]` | `color/css`, `css/variables` | `--c: #00807f;` | `:354-359`, a linha CSS |
| Display P3 `[1, 0, 0]`, alfa 0,5 | só `attribute/cti`, `json/nested` | objeto igual ao `$value` de entrada | `:361-368`, o JSON lido |
| `a` dimensão 1px, `b` com `$ref: '#/a/$value'` | `size/rem`, `css/variables` | `--a:` presente, `--b` ausente, build sem rejeição | `:370-374`, o texto CSS |
| dimensão `{ value: 4, unit: px }` | `typescript/es6-declarations`, `outputStringLiterals` `true` / `false` | `/export const D\s*:\s*"4px";/` / `/export const D\s*:\s*string;/` | `:376-391`, a linha da declaração |
| os três arquivos de tokens | `buildTokens` | os três arquivos existem, gerados por este build; o JSON tem ao menos 8 entradas; cada valor do JSON é igual ao do CSS e ao do `.d.ts` (cores com tolerância de alfa 1/255) | `:104-131`, comparação entre os três arquivos, não um consumidor em execução |
| os três arquivos de tokens | `buildTokens` | o consumidor TypeScript lê dois valores do JSON, iguais às duas variáveis CSS, e passa em `tsc --noEmit` com `tokens.d.ts` | `:139-155` |

**A.** O portão (schema, depois `assertProfile`) rejeita antes do Style Dictionary, nomeando o caminho,
as entradas listadas no README do ensaio: `$ref` (`:186-191`, `:200-202`, `:213`), `$extensions`
`com.example.tool` (`:193-198`, `:208-215`), `sets` e `resolutionOrder` na raiz (`:203`), `$extends`
nas duas grafias (`:217-225`), LF, U+0007, barra invertida, U+0085, U+009F, U+2028 e U+2029 em valor ou
nome (`:229-257`). O schema sozinho aceita `$ref`, `$extensions` `com.example.tool`, `$extends` e os
valores de texto desses testes (`:179-184`, `:211`, `:221-222`, `:232`, `:254`). `assertProfile` não
rejeita `$description` com LF (`:269-272`).

**B.** Sondagem manual do formato `typescript/es6-declarations` com `outputStringLiterals: true`, sem o
portão: LF, CR (U+000D) e uma lista de um item terminada em barra invertida fizeram o formatador falhar
com `Unterminated string literal`; a barra invertida seguida de `n` foi escrita sem escape e o literal
lido passou a conter uma quebra de linha. Essas são as quebras reproduzidas. TAB, U+007F, U+0085,
U+009F, U+2028, U+2029, U+0000, U+0007 e U+001F não fizeram o formatador falhar nas sondagens; o perfil
os rejeita por escolha conservadora. Pela leitura de `profile.ts:105-107`, a regra também rejeita
`modifiers` na raiz, U+007F, TAB e CR, sem teste que os exercite.

**B.** Sondagem manual com o log padrão: os dois erros de alias (circular e alvo ausente) informaram
`Some token references (1) could not be found.` sem nomear o token; os testes de alias usam o log
`verbose` (`build.ts:51-52`).

**B.** Sondagem manual e revisão: com `$extends: '#/base'` ou `$extends: '{base}'`, o Style Dictionary
5.8.1 gerou só `--base-a`, sem token herdado no grupo derivado; os testes conferem só a rejeição pelo
portão (`:217-227`).

**C.** Requisitos para a Tarefa 13, detalhados no README do ensaio: chaves JSON duplicadas detectadas
antes do `JSON.parse`; arrays fora de `$value` e `$extensions` dentro de `$value`; política de
metadados (`$description`, `$deprecated`); alias para token com extensão; texto parecido com ponteiro
em token sem `$type`; alias embutido `prefix-{a}`; teste explícito de U+007F.

### Instalação e licenças

- Lockfile versionado; instalação com `pnpm install --frozen-lockfile`.
- Scripts de build de dependências bloqueados por padrão no pnpm 12; a allowlist de scripts permitidos
  fica vazia (`allowBuilds` em `pnpm-workspace.yaml` só tem entradas `false`).
- Licenças de todas as dependências instaladas (inclusive transitivas) conferidas em 2026-12-26 com
  `pnpm licenses list`: MIT, Apache-2.0, Apache-2.0 OR MIT, ISC, BSD-2-Clause, BSD-3-Clause, 0BSD e
  BlueOak-1.0.0, todas permissivas. Nenhuma MPL-2.0.
- `lightningcss` (MPL-2.0) era trazido pelo Vite 8, que o declara como dependência direta. Foi
  evitado fixando o Vite em 7.3.8, aceito pelo Vitest 5.1.2, que não depende dele. `pnpm why
  lightningcss` não encontra o pacote.
- O Vite 7 traz o `esbuild`, cujo script de instalação fica explicitamente negado em
  `allowBuilds` (`esbuild: false`) em `pnpm-workspace.yaml`: nenhum pacote tem script de build
  permitido, ou seja, a lista de permitidos continua vazia. O binário do esbuild vem por dependência
  opcional da plataforma, sem script.
- O pacote `@teamcode/badgerds-tokens` existe como manifest privado (`private: true`) em
  `packages/tokens`; nada é publicado no npm.

## Identidade do workflow de release

Os commits de release (alteração de versão e changelog) são feitos pelo workflow do GitHub Actions
com a identidade abaixo, fixada aqui antes de configurar o CI. O CI compara contra este valor.

- Nome: `github-actions[bot]`
- E-mail: `41898282+github-actions[bot]@users.noreply.github.com`

Fonte: o README oficial do `actions/checkout` (mantido pelo GitHub), seção "Push a commit using the
built-in token", <https://github.com/actions/checkout#push-a-commit-using-the-built-in-token>, que
define o e-mail como `{user.id}+{user.login}@users.noreply.github.com`. O id 41898282 foi conferido
na API oficial em 2026-12-26 (`https://api.github.com/users/github-actions%5Bbot%5D`, tipo `Bot`).

Registro: a página de documentação docs.github.com consultada não traz esse e-mail literal; a fonte
é o README do `actions/checkout`.

### Identidade de merge do GitHub

O merge feito pela interface do GitHub grava o committer `GitHub <noreply@github.com>` (usuário
`web-flow`). Conferido em 2026-12-26 na API de commits do GitHub
(`https://api.github.com/repos/actions/checkout/commits`), onde um commit recente de merge traz
committer `GitHub` com e-mail `noreply@github.com`, associado ao login `web-flow`. A documentação do
GitHub sobre assinatura de commits só diz que commits feitos pela interface são assinados pelo
GitHub, sem citar o e-mail; a fonte do valor é a observação da API.

### Política registrada em `.identity-policy.json`

- `author`: `18756830+ElioNeto@users.noreply.github.com`, sempre.
- `committerAllowed`: o noreply do autor e `noreply@github.com` (merge do GitHub).
- `releaseIdentity`: o nome e o e-mail acima, válido como committer apenas em commits que alterem só
  os arquivos de `pathsAllowed`.
- `pathsAllowed` (globs exatos): `package.json`, `packages/*/package.json`, `CHANGELOG.md`,
  `packages/*/CHANGELOG.md`.

## Evidências externas

Registro da Tarefa 11, com data de cada observação. Só evidência sanitizada: nenhum termo, token,
dado pessoal ou caminho local. As observações do GitHub foram feitas pelo controlador em
2026-12-27 e são registradas como observadas; o que for escolha de projeto, e não medição, vem
dito como tal. O `terms.yml` roda só por `workflow_dispatch` a partir de `main`, sobre um SHA
candidato (o scanner vem de `main`; o SHA é lido como dado). A varredura de termos por pull request
como job `guard-terms` do `guards.yml` foi tentada e **não foi adotada**: workflows com
`pull_request_target` não iniciam neste repositório (ver "Resultado da transição das guardas" em
"Bootstrap das guardas de CI"). A barreira de termos continua sendo o `pre-push` local mais o
`terms.yml` manual sobre o SHA candidato.

### Plano do GitHub e proteção de `main` (2026-12-27)

- A conta está no plano GitHub Free.
- Com o repositório **privado**, a API de proteção de branch e de rulesets respondeu
  `403 Upgrade to GitHub Pro or make this repository public to enable this feature`. O GitHub
  Actions no repositório privado não iniciou jobs: "recent account payments have failed or your
  spending limit needs to be increased". No repositório público, os jobs rodam.
- O repositório `badgerDS` passou a ser um repositório novo, sem o histórico antigo (ver abaixo),
  e ficou público. Proteção aplicada a `main`: pull request obrigatório com **0 aprovações**
  (o autor não aprova o próprio pull request, então as aprovações ficam em 0 enquanto houver um
  único mantenedor; este raciocínio é escolha de projeto, não medição), **13 checks obrigatórios**
  (`lint`, `typecheck`, `test`, `visual`, `audit`, `osv`, `licenses`, `gitleaks`, `identity`,
  `changesets`, `tokens (ubuntu-24.04)`, `tokens (windows-2025)` e `tokens-compare`; a versão
  anterior deste registro listava 12 e omitia `changesets`), `enforce_admins` ligado,
  force push e exclusão bloqueados. O SonarCloud (integração da conta, fora do `ci.yml`) não é
  obrigatório.
- A proteção foi aplicada a pedido do autor em 2026-12-27.

### Histórico antigo (item 2 das condições obrigatórias, 2026-12-27)

- O SHA do primeiro rascunho do design continuava alcançável por SHA no repositório privado
  antigo, e a varredura de termos privados do autor achou 2 linhas correspondentes nele (nenhum
  termo impresso). Por isso o remoto novo foi criado só com o histórico atual, limpo. O
  repositório antigo foi renomeado para `badgerDS-old` e segue privado.
- Verificação: a consulta **autenticada** do SHA antigo no repositório novo devolveu 422
  `No commit found`, com controle positivo (SHA atual de `main`) respondendo 200. A consulta
  **anônima** (sem token) deu 422 para o SHA antigo e 200 para o atual.
- O repositório novo foi criado privado, recebeu `main` pelo guarda `pre-push` local (63 commits,
  identidade conforme, gitleaks com 60 commits varridos sem vazamento, termos PASS com contagem 0)
  e só depois foi aberto ao público.
- Das quatro partes exigidas pelo item 2: (b) cumprida pela consulta com controle positivo acima;
  (a) o inventário é o SHA do rascunho citado, sem outros SHAs antigos conhecidos registrados aqui;
  (c) e (d) (nenhuma ref, PR, issue ou cache de página retém o histórico antigo; consulta repetida
  depois da abertura) **não têm evidência neste registro**. As consultas acima foram feitas com o
  repositório ainda privado; a repetição pós-abertura continua **pendente**.

### Termos (suporte ao item 3, 2026-12-27)

O segredo `TERMS_LIST` foi criado a partir da lista local do autor (nunca impressa). O
`workflow_dispatch` do `terms.yml` em `main` sobre o SHA completo
`2042a0b0c5ebfd6adb8d45879cd1428471cb1203` concluiu com sucesso (execução 52161214166, workflow
`terms`). Isto cobre a varredura de termos sobre esse SHA; as varreduras sobre o digest do tarball
npm e do build do Storybook (item 3) ainda não existem.

Em 2026-12-27 o segredo `TERMS_LIST` passou a ser segredo do environment `terms` do GitHub,
restrito ao branch `main`; o `terms.yml` e o job `guard-terms` declaram `environment: terms`. O
segredo de mesmo nome no nível do repositório ainda existe e será apagado depois que a mudança que
declara o environment entrar em `main` (antes disso, o `terms.yml` de `main` ainda lê o segredo do
repositório).

### Varredura de segredos do GitHub (2026-12-27)

A varredura de segredos (secret scanning) e a proteção de push (push protection) do GitHub foram
habilitadas no repositório em 2026-12-27. Complementam, sem substituir, o gitleaks local
(`pre-push`) e o de CI.

### Achado: o pull request podia redefinir as guardas (2026-12-27)

Duas revisões de segurança independentes do SHA `60b0575` chegaram ao mesmo achado. No gatilho
`pull_request` do `ci.yml`, a **definição** do workflow vem do próprio pull request, embora o
script, a política e a configuração do gitleaks venham da base confiável. Um pull request podia
editar o `ci.yml` e fazer os jobs `identity` e `gitleaks` passarem no vazio (por exemplo
`run: exit 0` ou `if: false`); com 0 aprovações obrigatórias, o merge passaria. Além disso, a
varredura de termos não era check obrigatório e o segredo `TERMS_LIST` era segredo do repositório
inteiro. A decisão do autor e o novo desenho estão em "Bootstrap das guardas de CI".

### Barreira de promoção (item 1, Tarefa 11 passo 4, 2026-12-27)

Feita com dois repositórios **descartáveis**, de conteúdo 100% sintético,
`ElioNeto/zz-bds-t11-private` (privado) e `ElioNeto/zz-bds-t11-public` (público, mesma proteção
de `main` acima: pull request obrigatório, 0 aprovações, `enforce_admins`, sem force push).

- (a) `git push --no-verify` de um commit novo direto a `main` do repositório público, pelo dono
  autenticado, foi **recusado**: `GH006: Protected branch update failed for refs/heads/main ...
  Changes must be made through a pull request` (`protected branch hook declined`). `main`
  público não mudou.
- (b) Promoção do mesmo SHA: o commit `c8df305…` foi enviado a um branch do repositório privado
  (ingresso) e, depois, o mesmo objeto a um branch e a uma tag leve do repositório público.
  `git ls-remote` mostrou o SHA idêntico nas três refs.
- (c) Promoção para `main` protegido por pull request com "Rebase and merge" produziu um commit
  **novo** (`972406e…` em vez de `c8df305…`). O hash da **árvore** é idêntico nos dois
  (`87dd6fa1c190d0b4c0fed179d05e1846b015624d`); e-mails de autor e committer são o noreply
  (nome de exibição do committer: "Elio Neto").

**Achado.** Sob proteção que exige pull request, o princípio de promoção do SHA exato do item 1
vale para branches e tags públicos (verificado em (b)), mas **não para `main`**, que recebe um
commit novo com a mesma árvore. A evidência para `main` precisa, portanto, atrelar a varredura ao
hash da **árvore** (e ao SHA da cabeça do PR que foi varrida), ou o projeto precisa de outro
mecanismo (por exemplo, um ruleset com ator de bypass para a identidade do workflow de release;
**não testado**).

**Decisão para o autor** (não escolhida aqui): (1) aceitar a árvore como identidade da evidência
em `main`, atrelando varredura, digests e registro à árvore e à cabeça do PR; ou (2) investigar o
ruleset com ator de bypass para o workflow de release, o que exige teste próprio. Até a escolha,
o item 1 fica cumprido só para branches e tags.

**Limpeza pendente (autor):** apagar nas configurações do GitHub os dois repositórios descartáveis,
`ElioNeto/zz-bds-t11-private` e `ElioNeto/zz-bds-t11-public`. O token usado na verificação não tem
o escopo `delete_repo`, então os repositórios ainda existem.

### Primeiro publish no npm e proveniência (passo 2, pesquisa em 2026-12-27)

Fontes lidas em 2026-12-27, todas da documentação oficial (npm e GitHub). Onde o texto não diz,
está escrito que não diz.

- **Pacote inexistente e trusted publishing (OIDC).** A página
  <https://docs.npmjs.com/trusted-publishers/> não afirma se o publisher pode ser configurado antes
  de o pacote existir (ambíguo); os passos começam por abrir as configurações do pacote no site do
  npm, o que sugere que o pacote já exista. A página do comando
  <https://docs.npmjs.com/cli/v11/commands/npm-trust> é explícita: "The package you're configuring
  must already exist on the npm registry". Logo, **não há evidência documental de que se configure
  trusted publisher para pacote que ainda não existe**; o primeiro publish precisa de outra
  credencial. A mesma página exige 2FA no nível da conta para os comandos `trust` e diz que tokens
  granulares com bypass de 2FA não são suportados nesses comandos. Uma configuração nova de
  trusted publisher precisa concluir o primeiro publish bem-sucedido em até 2 dias, ou expira.
- **Credencial do primeiro publish.** O registro de mudanças do GitHub de 2026-10-02,
  <https://github.blog/changelog/2026-10-02-npm-staged-publishing-now-supports-creating-new-packages/>,
  diz que se pode criar pacote novo com `npm stage publish` "using a local session or a granular
  access token, including a stage-only token"; a primeira versão entra na fila e "requires a
  maintainer to promote it". Depois da criação, é possível configurar trusted publishing. Também
  vale o caminho anterior (publish manual da primeira versão, depois `npm trust`), sem página que
  o descreva como procedimento. **Em qualquer das vias é necessária uma credencial inicial
  (sessão local do autor ou token granular): parar e pedir a decisão do autor (token granular
  efêmero).** Nada foi publicado nem configurado.
- **Proveniência da primeira versão com fonte pública.**
  <https://docs.npmjs.com/generating-provenance-statements> exige: `repository` do `package.json`
  público e igual (com diferenciação de maiúsculas) ao local de publicação; provedor de CI em nuvem
  com runner hospedado na nuvem (GitHub Actions e GitLab CI/CD); permissão `id-token: write`;
  `--provenance` no publish (ou `publishConfig`, `NPM_CONFIG_PROVENANCE` ou `.npmrc`); npm CLI 9.5.0
  ou superior. Com trusted publishing a proveniência é gerada sem a flag, desde que o repositório
  e o pacote sejam públicos: "For packages in private repositories, provenance will not be
  generated even though you're using trusted publishing" (<https://docs.npmjs.com/trusted-publishers/>,
  que também exige npm CLI 11.5.1 ou superior, Node 22.14.0 ou superior e runner hospedado na
  nuvem; runner próprio não é suportado). Não foi encontrado texto que diga se a primeira versão,
  publicada com token e não por OIDC, recebe proveniência: com token, a atestação depende de
  `--provenance` rodando no GitHub Actions público e `id-token: write`; isso é leitura das
  exigências acima, não afirmação da documentação sobre o primeiro publish.
- **Pacote com escopo.** <https://docs.npmjs.com/creating-and-publishing-scoped-public-packages>:
  "By default, scoped packages are published with private visibility" e, para torná-lo público,
  `npm publish --access public`; logo o primeiro publish de pacote com escopo precisa de
  `--access public` (a página não usa a palavra "primeiro"). A página exige conta de usuário no npm
  e, para escopo de organização, criar a organização; não diz expressamente que a organização deve
  existir antes de `npm init --scope`. A titularidade do escopo, portanto, tem de ser do autor
  antes do publish.

### Pendências registradas (2026-12-27)

- **Titularidade do escopo npm** (passo 1: `npm login` e `npm org ls teamcode` com o usuário do
  próprio autor): pendente, porque o autor precisa antes recuperar a conta do npm (reset do 2FA).
  Sem ela, o escopo não está provado e o item de permissão de criar o pacote segue aberto.
- **Primeiro publish e credencial inicial:** pendente da decisão do autor sobre token granular
  efêmero (ver pesquisa acima).
- **Passada com leitor de tela (NVDA):** o autor declarou em 2026-12-27 que não a fará. Efeito na
  regra pré-registrada: evidência manual ausente conta como falha, então o desfecho oficial de
  `decide()` continua `author` / `none-eligible` até o autor decidir outra coisa.
- **Consulta repetida do histórico antigo depois da abertura** (item 2, parte d) e evidência (c):
  pendentes, ver acima.
- **Limpeza dos dois repositórios descartáveis:** pendente, ver acima.
- **Varredura nos artefatos exatos** (item 3: digest do tarball npm e do build do Storybook):
  ainda não aplicável, nada foi empacotado nem publicado.

### Storybook no site publicado (2026-12-28)

A pedido do autor, o artefato do site (`site-dist`, workflow `docs.yml`) passa a levar também o
Storybook de `packages/stories`, em `storybook/` (endereço final
`https://elioneto.github.io/badgerDS/storybook/`), e só sob demanda: push e pull request continuam
com o build leve, só do site (sem instalar o workspace raiz e sem Storybook), e o artefato com site
e Storybook só é montado na execução manual (`workflow_dispatch`), a única que chega a `verify` e
`deploy`. Não há porta nova nem caminho próprio de publicação: o Storybook passa pela mesma
barreira do site (execução manual em `main`, `PAGES_DEPLOY_ENABLED` exatamente `true` e digest
informado igual ao recalculado em `verify` e em `deploy`). O manifesto e o digest cobrem a árvore
final, site e Storybook juntos, com o mesmo contrato de arquivos regulares e não ocultos; arquivo
oculto, link simbólico ou arquivo especial na saída do Storybook falha o build. A única exclusão é
`project.json` na raiz da saída do Storybook: o Storybook grava ali metadados do build (horários,
gerenciador de pacotes, versões), que mudariam o digest a cada build e não precisam estar no site
público; ele só é apagado depois que as duas árvores passaram no contrato. O outro dado derivado
do relógio, o manifesto de componentes do Storybook (`manifests/components.json` e
`components.html`, com a duração do docgen), deixou de ser gerado: `features.componentsManifest`
fica `false` em `packages/stories/.storybook/main.ts`, e nada mais é excluído. Sem essa exclusão a segunda execução manual, a que leva o digest varrido, nunca teria o
mesmo digest da primeira. Por isso a varredura de termos do artefato exato (item "Varredura nos
artefatos exatos") vale também para o Storybook: o digest digitado no deploy é o do artefato
inteiro que passou pela varredura, e o build reprodutível a partir do mesmo commit garante que a
reconstrução da execução de deploy é igual a ele.

## Bootstrap das guardas de CI

Os jobs `identity` e `gitleaks` do `ci.yml` usam script, política (`.identity-policy.json`) e
configuração do gitleaks (`scripts/gitleaks/`) da **base confiável** (base do PR, base do merge
group ou SHA anterior de `main`), e leem a revisão avaliada só como objetos git. Falham fechado
(sem fallback para a cópia do PR) em dois casos, com mensagem explícita: a base confiável não tem
as guardas (`trusted base has no guard; bootstrap required`) e não existe base independente,
que é o push que cria `main` (`before` zerado; `no independent trusted base`). Os testes
`scripts/ci-guard.test.mjs` executam esses dois passos.

### Resultado da transição das guardas (2026-12-27): `pull_request_target` não inicia aqui

O `guards.yml` descrito na subseção seguinte foi mesclado em `main` e a transição foi tentada. O
resultado, observado no GitHub em 2026-12-27:

- Toda execução do `guards.yml` por `pull_request_target` terminou em `startup_failure`, com zero
  jobs, e nenhum check `guard-*` apareceu no pull request canário (PR #10).
- Os mesmos jobs, rodando como `pull_request` a partir de cópias do arquivo (variantes `gt-a` a
  `gt-d`), iniciaram: `guard-identity` e `guard-gitleaks` passaram e `guard-terms` passou sem o
  `environment` (com ele, no evento `pull_request`, o ref `refs/pull/N/merge` é recusado pela
  restrição do environment a `main`, como esperado). O `terms.yml` manual, com `environment: terms`,
  também funciona (`workflow_dispatch` a partir de `main`).
- Sondas mínimas (um job com um `echo`) com `pull_request_target` falharam do mesmo modo:
  com e sem `environment`, com o gatilho puro (`pull_request_target:` sem filtros nem
  `permissions`), com filtro de `branches`, com filtro de `types`, com `permissions: {}` e com o
  gatilho em forma de lista. Logo a causa não é nenhuma construção do arquivo: nenhum workflow com
  esse gatilho inicia neste repositório.
- A mudança da política de aprovação de PRs de fork (`first_time_contributors`, o valor original,
  contra `all_external_contributors`) não alterou o resultado. A causa não foi identificada: a API
  não a mostra (só a página da execução, no GitHub, exibe o motivo) e o dono não a informou.

Decisão (2026-12-27, o autor mandou seguir sem o motivo): o `guards.yml` e seu teste foram
removidos de `main` (o histórico git os guarda), os checks obrigatórios voltaram aos 13 em vigor
antes da tentativa e o desvio descrito no achado fica **registrado como risco residual aceito**: um
pull request pode editar o `ci.yml` e neutralizar os jobs `identity` e `gitleaks` do próprio
evento. A mitigação é humana: a regra da subseção "Autorização de mudanças nas guardas" (só o dono
autoriza mudanças em `.github/workflows/**` e nos scripts das guardas, e um agente nunca faz merge
de pull request que as altere sem mensagem explícita do dono), mais o `pre-push` local e a revisão
do dono. Reabrir quando o motivo do `startup_failure` for conhecido: a subseção seguinte e o
roteiro de transição valem como projeto pronto, e o controle mínimo para retestar é um workflow de
um job com `on: pull_request_target:`.

A subseção a seguir é mantida como **registro do projeto tentado**, não como estado em vigor.

### Guardas avaliadas a partir de `main` (`guards.yml`, decisão do autor em 2026-12-27; tentada, não em vigor)

Achado (ver "Evidências externas"): no gatilho `pull_request` a definição do workflow vem do pull
request, que podia neutralizar os jobs `identity` e `gitleaks` editando o `ci.yml`. Decisão do
autor: um workflow novo, `.github/workflows/guards.yml`, com gatilho único `pull_request_target`
(tipos `opened`, `synchronize`, `reopened`, `ready_for_review`, base `main`), cuja definição o
GitHub sempre lê de `main`. Ele tem três jobs, que serão os checks obrigatórios:
`guard-identity`, `guard-gitleaks` e `guard-terms`. Os nomes não repetem `identity`, `gitleaks`
nem `terms`, porque dois workflows publicando o mesmo nome de check tornam ambígua a resolução do
check obrigatório.

Modelo de confiança do `guards.yml`:

- O único checkout (`trusted/`) é a base do pull request, fixada em
  `github.event.pull_request.base.sha`, com `persist-credentials: false`. Script, política,
  configuração do gitleaks e scanner de termos vêm dela. Um pull request que altere
  `scripts/check-identity.mjs`, `.identity-policy.json`, `scripts/gitleaks/*`,
  `scripts/scan-terms.mjs` ou o próprio `guards.yml` é julgado pelas versões da base.
- O pull request entra só como **dado**: seus commits são buscados (`refs/pull/N/head` e a base)
  num repositório git nu fora do workspace, sem checkout, sem executar nada do pull request e sem
  gerenciador de pacotes. Os scripts da base o inspecionam por `git log` e `git diff-tree`. O
  intervalo avaliado é `merge-base(base, cabeça)..cabeça`, com a cabeça igual ao SHA do evento.
- Valores de `github.event` chegam ao shell só por `env:` e são validados antes do uso (número do
  pull request; SHAs de 40 hexadecimais). `permissions: {}` no topo e `contents: read` em cada job.
  Actions fixadas por SHA (as mesmas do `ci.yml`).
- `guard-identity` e `guard-gitleaks` repetem a lógica dos jobs do `ci.yml`, inclusive a mensagem
  de falha fechada (`trusted base has no guard; bootstrap required`). O gitleaks usa o binário
  fixado com sha256 conferido, a configuração e as exclusões da base, ignora `gitleaks:allow`, e a
  fonte é o repositório nu, que não tem árvore (nenhum `.gitleaksignore` do pull request é lido).
- `guard-terms` declara `environment: terms`. A lista vem do segredo do environment, é gravada em
  `$RUNNER_TEMP` com `umask 077` (segredo ausente ou vazio falha fechado) e apagada no fim. O
  scanner da base varre as mensagens, autores e diffs do intervalo e a árvore da cabeça, gravada
  como blobs soltos nomeados pelo próprio SHA (sem caminhos do pull request e sem seguir link
  simbólico). A saída do scanner é descartada no próprio passo: o log público mostra só `PASS` ou
  `FAIL`, sem contagem, sem separação por fonte, sem termo, trecho ou arquivo, e nada é gravado no
  resumo do job. O `terms.yml` manual segue a mesma regra, porque o repositório também é público.
- O scanner (`scripts/scan-terms.mjs`) não segue link simbólico nem junction: um link é lido
  como o próprio texto do alvo (`readlink`), nunca como o conteúdo do alvo, e arquivo especial
  (FIFO, socket, dispositivo) nunca é aberto. A garantia vale para uma árvore estável: um diretório
  substituído enquanto uma varredura local roda invalida a garantia, porque a enumeração e a
  recursão reabrem os diretórios por caminho. No GitHub a árvore varrida é uma materialização
  nova de blobs soltos, então essa premissa vale. Isso também protege o `terms.yml`, que varre por
  caminho o checkout do SHA candidato.
- Limites com falha fechada e mensagem fixa (constantes `env:` do workflow): no máximo 2000
  commits no intervalo (os três jobs), 20000 entradas na árvore da cabeça e 200 MiB somados dos
  blobs distintos dessa árvore (`guard-terms`). Cada blob distinto é gravado uma única vez, e a
  contagem e a soma são feitas antes de gravar qualquer arquivo.
- Orçamento do histórico: o scanner processa a saída de `git log -p` em fluxo, com memória
  limitada, e mata o processo filho no primeiro excesso de `MAX_DIFF_BYTES` (128 MiB), com
  mensagem fixa. A contagem de commits e a enumeração da árvore também param no primeiro excesso.
  O `fetch` do pull request não tem limite próprio (precisa do merge-base): só o
  `timeout-minutes` o limita. Isso é um residual aceito.
- Falha de leitura nunca vira aprovação: toda etapa que prepara a árvore do pull request falha
  fechada, uma árvore vazia é distinguida de um erro, e a árvore só é exportada depois de conferir
  que existe um arquivo por blob distinto com o tamanho listado.
- Risco aceito pelo autor: o resultado de `guard-terms` é público, então pull requests repetidos
  servem de oráculo para testar palavras candidatas contra a lista. A mitigação é que a resposta é
  um bit por execução (`PASS` ou `FAIL`); o conteúdo da lista nunca é impresso. Esse bit pode ser
  perguntado sobre um conjunto inteiro de termos candidatos de uma vez (a resposta vale para o
  conjunto), e quantos pull requests abrir ou aprovar é decisão do dono (a política de aprovação de
  PRs de fork é `all_external_contributors`). O plano Free não oferece limite de frequência para
  esse caso.
- Pull request redirecionado para `main` (base trocada depois de aberto) não dispara execução até
  o próximo evento (`synchronize`, `reopened` ou `ready_for_review`); o check obrigatório fica
  ausente e o merge fica bloqueado (falha fechada).
- A merge queue **não** é usada neste repositório, então o `guards.yml` não precisa cobrir
  `merge_group`. Se a fila for ligada no futuro, o `guards.yml` precisa ganhar cobertura de
  `merge_group` antes.

O `terms.yml` manual continua, para SHAs candidatos fora de pull request (objeto de merge, SHA
promovido).

Bootstrap desta troca (ovo e galinha): `pull_request_target` executa a definição de `main`, então
o `guards.yml` só passa a valer depois de entrar em `main`. O pull request que o introduz é julgado
pelos jobs `identity` e `gitleaks` do `ci.yml`, que ficam inalterados nele. Se os checks
obrigatórios fossem trocados antes do merge, esse pull request esperaria checks que ainda não
podem rodar. Roteiro de transição, nesta ordem:

0. **Congelamento antes do primeiro merge:** do momento em que a cabeça deste pull request é a
   final até o passo 4, nenhum outro pull request é mergeado nem aberto para merge (instrução ao
   controlador e ao dono). Como o `guard-terms` não pode rodar neste pull request (a definição
   ainda não está em `main`), o `terms.yml` manual roda sobre o SHA exato da cabeça (`workflow_dispatch`
   a partir de `main`, com o SHA completo), e o id da execução e a conclusão `success` são
   registrados antes do merge.
1. Merge do pull request que cria o `guards.yml`, com os checks obrigatórios antigos.
2. **Imediatamente**, na mesma sessão, os três contextos `guard-identity`, `guard-gitleaks` e
   `guard-terms` entram nos checks obrigatórios, **mantendo** `identity` e `gitleaks`. Cada mudança
   de configuração do GitHub nesta etapa só é feita com mensagem explícita do dono para aquele
   item. Nenhum outro pull request é mergeado durante a transição.
3. Pull request canário (mudança trivial só de documentação), observado no GitHub. A evidência é
   registrada **por contexto**, para `guard-identity`, `guard-gitleaks` e `guard-terms`
   separadamente:
   - (i) o check run se atrela ao SHA da cabeça do pull request em **duas** cabeças sucessivas
     (registrar `head_sha`, `app` e o nome do workflow pela API de check runs);
   - (ii) a conclusão do check run em cada cabeça do canário;
   - (iii) a decisão efetiva de merge para a cabeça atual e sua base (o `mergeStateStatus` e a
     avaliação dos contextos obrigatórios), e não "pendente para a execução antiga": o histórico
     de execuções no mesmo SHA é esperado, e o critério é a decisão sobre a cabeça atual;
   - demonstração negativa de `guard-identity`: um commit com autor que não é o noreply. O job
     antigo `identity` também falha nesse caso, então o bloqueio não é atribuível só à guarda nova;
     a evidência atribuível é a conclusão `failure` do próprio `guard-identity` mais ele constar na
     lista de contextos obrigatórios;
   - o comportamento negativo de `guard-gitleaks` e de `guard-terms` não pode ser demonstrado no
     GitHub: exigiria publicar um segredo sintético ou um termo proibido num repositório público
     (o push protection e o sigilo da lista impedem). Ele é demonstrado só pelos testes locais, que
     executam os passos extraídos do workflow contra um remoto `file://`. No GitHub só se observam
     o vínculo ao SHA e o sucesso em cabeças limpas. Isto é um limite aceito da transição;
   - um pull request que edita arquivos de workflow continua julgado pela base;
   - se o resultado da definição confiável faltar (arquivo ausente na base), o contexto obrigatório
     fica ausente e o merge fica bloqueado (falha fechada); o dono então restaura o arquivo na
     base por um pull request julgado pelos checks que ainda estiverem em vigor.
4. Só depois dessa evidência: remoção dos jobs `identity` e `gitleaks` do evento de pull request
   do `ci.yml` e retirada dos contextos antigos da lista de checks obrigatórios.
5. Exclusão do segredo `TERMS_LIST` do nível do repositório.

### Autorização de mudanças nas guardas (limite, não controle técnico)

Mudanças em `.github/workflows/**`, `scripts/check-identity.mjs`, `scripts/scan-terms.mjs`,
`.identity-policy.json` e `scripts/gitleaks/**` só são autorizadas pelo dono do repositório. Com 0
aprovações obrigatórias, isso não é imposto pelo GitHub: vale pela disciplina do dono, pelo canário
da transição e pelo fato de que é a base (e não o pull request) que julga o pull request seguinte.
Um agente nunca faz merge de pull request que altere esses arquivos sem uma mensagem explícita do
dono autorizando aquele pull request. Isto é um limite registrado, não um controle técnico; o
`.github/CODEOWNERS` repete a regra em comentário.

Registro histórico (antes de 2026-12-27): `terms.yml` só roda a partir de `main` e carrega o
scanner dessa revisão; naquele momento `main` não tinha o workflow nem o scanner, então ele não
podia ser o primeiro portão. O que mudou desde então: `main` tem o `terms.yml` e o scanner, o
repositório ficou público; a varredura por pull request como `guard-terms` foi tentada e não foi
adotada (ver "Resultado da transição das guardas"). A sequência de bootstrap abaixo é a que foi usada naquele momento (decisão provisória, o autor podia
mudá-la):

1. O repositório fica **privado** durante todo o bootstrap. Nada é público antes do passo 5.
2. Primeiro portão, local, executado pelo autor: o `pre-push` (identidade, gitleaks com a cópia
   confiável instalada ao lado dos hooks, e varredura de termos com a lista do autor em
   `TERMS_FILE`, fora do repositório) passa sobre o intervalo a enviar.
3. O autor envia os primeiros commits com as guardas para `main`. Os jobs `identity` e
   `gitleaks` desse primeiro push falham fechado (sem base independente), o que é esperado. Não
   há merge em `main` sem o autor.
4. Confirmação: o autor cria o segredo `TERMS_LIST` e dispara o `terms.yml`
   (`workflow_dispatch`) sobre o SHA já promovido. É uma exceção única, sem exposição porque o
   repositório é privado. A partir daí os PRs seguintes têm base confiável com as guardas.
5. A abertura pública só ocorre no portão de abertura, que reexecuta tudo (identidade, gitleaks,
   termos, licenças, auditoria) sobre o histórico completo, também pelo autor.

Política do gitleaks no `pre-push` (cadeia de confiança local):

- `scripts/gitleaks/POLICY.sha256` é o manifesto versionado com o sha256 de `gitleaks.toml` e
  `.gitleaksignore`; só muda por commit revisado.
- `scripts/install-hooks.mjs` instala a cópia confiável (os dois arquivos e o manifesto) em
  `<git common dir>/hooks/badgerds-gitleaks/`, fora de qualquer checkout, e só depois de conferir
  que os arquivos do checkout batem com o manifesto do checkout.
- O `prepare` automático (`pnpm install`) só instala o que falta: a cópia confiável só quando
  ausente por inteiro, o `pre-push` só quando ausente. Cópia ou `pre-push` existentes e diferentes
  ficam como estão, com aviso de que há atualização. Um checkout avaliado adulterado (política,
  exclusões, manifesto e até o próprio `scripts/hooks/pre-push`) não muda, numa reinstalação
  comum, nem a política, nem o manifesto em que o hook confia, nem a comparação.
- Atualizar exige o comando explícito do mantenedor
  `node scripts/install-hooks.mjs --refresh-policy`, que imprime o sha256 de cada arquivo
  instalado para conferência com o commit.
- O `pre-push` lê só a cópia instalada, recalcula o sha256 dos dois arquivos com uma lista fixa
  no próprio hook e compara com o manifesto instalado; cópia ou manifesto ausente, manifesto
  malformado ou hash diferente bloqueiam o push (falha fechada).

Suposição residual de confiança: a primeira instalação (bootstrap) e cada `--refresh-policy`
confiam no checkout de onde o comando roda. O mantenedor executa esse comando só sobre uma
revisão que revisou e confere os hashes impressos contra o `POLICY.sha256` do commit. Quem já
escreve no diretório de hooks do clone pode trocar o próprio hook; isso está fora do alcance desta
guarda. `check-identity.mjs` e `scan-terms.mjs` ainda são executados a partir do checkout que faz
o push. Hashes registrados no bootstrap (commit que introduziu o manifesto):

- `gitleaks.toml`: `881ca8614058116c2f7c7ec9c667ea91d3ac48e52f943c301927bb6c44cd29a8`
- `.gitleaksignore`: `5d374069438ef7a9fbfd867e6d7aa18d7ba0b9801cccb46e44560fff45f8ba53`

## Regras pré-registradas

Status: pré-registrado em 2026-12-26, antes de qualquer spike e de qualquer medição. Reproduz as
"Regras fixadas antes de começar o spike" da fase F0 em
`docs/superpowers/specs/2026-12-26-badgerds-design.md`, que é a autoridade; em divergência, vale a
spec. Esta seção não é ajustada depois dos números. O SHA do commit que a introduz é o recibo do
pré-registro, confirmado pelo autor; os spikes derivam desse SHA.

### Cenários obrigatórios e elegibilidade

- Cenários automáticos (identificadores usados pelos testes e por `decide`): `value`, `validation`,
  `submit`, `reset`, `disabled`, `touched`, `dialog-focus`, `dialog-return-focus` e
  `tooltip-keyboard`.
- Modos em que cada cenário roda: `react-controlled`, `react-uncontrolled` (React controlado e não
  controlado), `angular-reactive` e `angular-template` (formulário reativo e template-driven no
  Angular). Todo cenário roda nos quatro modos.
- Evidência manual (Tarefa 10): smoke no Tauri com WebView2 real (Dialog abre, foco entra, `Esc`
  fecha e o foco volta; Input recebe texto; Tooltip por teclado) e passada com leitor de tela no
  Dialog. Os snapshots em Linux complementam, não substituem, o smoke. O WebView2 é o mínimo
  obrigatório; cada runtime adicional que o autor incluir no suporte (WKWebView, WebKitGTK) exige o
  próprio smoke. A lista de runtimes adicionais exigidos é **uma só para a decisão** e vale igual
  para A e para B.
- **Elegibilidade:** só compete a variante que passa em **todos** os cenários automáticos nos quatro
  modos **e** em toda a evidência manual acima, incluindo o smoke de cada runtime da lista exigida.
  Variante que falha em qualquer um deles é inelegível. Resultado ausente conta como falha, também
  para o smoke de um runtime exigido.
- Variante inelegível pode não ter medições (por exemplo, falhou antes de gerar bundle); isso não
  impede a decisão. Na tabela, as métricas dela ficam como indisponíveis. Variante elegível
  precisa de medições completas.

### Matriz de versões e runtimes

As versões de React, Angular, Lit, Stencil, Style Dictionary e Node são as da seção "Versões
fixadas". WebView2 (Windows), WKWebView (macOS) e WebKitGTK (Linux) são alvos distintos, limitados
aos runtimes que o Tauri suporta de fato.

### Geração de wrappers e tokens

O spike testa a geração real dos wrappers (ou a escrita deles) nas versões fixadas de Lit ou
Stencil, não só a teoria. A versão do Style Dictionary e o schema DTCG são os da seção "Versões
fixadas" e do "Perfil DTCG adotado", com teste de aliases e de saídas (CSS, JSON e tipos).

### SSR

SSR não faz parte do contrato inicial e fica registrado como **limite conhecido**. Passa a integrar
o contrato só se o autor decidir que algum consumidor o exige; nesse caso este ADR registra a data
da decisão e a F0 testa renderização e hidratação de ponta a ponta.

### Medição

- **Mesmas condições nas duas abordagens:** mesma ferramenta de bundle e medidor (`size-limit`
  14.3.0 com `@size-limit/file` 14.3.0), mesmo compressor (Brotli qualidade 11 pelo `node:zlib`),
  ambos conforme a seção "Versões fixadas"; mesmo lockfile e mesmo cenário em A e em B.
- **Peso inicial:** bytes comprimidos do bundle por entry point. Entram as dependências de
  terceiros empacotadas no bundle; não entram as `peerDependencies` de framework (React, Angular).
- **Custo de adaptação:** linhas e arquivos específicos por framework depois de cumprido o
  contrato, contados **por entry point**. Forma de contagem: linhas não vazias dos arquivos-fonte
  específicos do framework atribuídos ao entry point, sem testes, sem arquivos gerados e sem
  lockfile (hipótese do controlador, sem fonte; o autor pode mudar antes do recibo).
- **Repetição:** `N = 5` execuções independentes da mesma medição por entry point (hipótese do
  controlador, sem fonte; o autor pode mudar antes do recibo). O peso de um entry point é a mediana
  das `N` execuções.
- **Variação:** por entry point, amplitude (maior − menor) dividida pela mediana das `N`
  execuções, **em proporção (adimensional, não em bytes)**. A variação usada na decisão é o
  **máximo** entre todos os entry points de A e de B. Nenhum limiar numérico é fixado de antemão,
  porque nenhum tem fonte: a F0 mede a variação.
- **Agregação:** peso agregado de cada abordagem = **soma dos bytes (comprimidos, mediana) de todos
  os entry points**; linhas e arquivos agregados = soma por entry point.
- **Ordem das métricas de adaptação:** primeiro linhas, depois arquivos (arquivos só desempatam
  linhas iguais). Se linhas e arquivos apontarem para abordagens diferentes, o caso vai ao autor.

### Regra de decisão

1. C (React primeiro, Angular depois) só entra com autorização explícita do autor; sem ela, a
   decisão para e pede a autorização.
2. Nenhuma de A e B elegível: vai ao autor.
3. Só uma elegível: ela vence.
4. As duas elegíveis: vence a de menor custo de adaptação agregado, **desde que** o peso agregado
   dela não seja pior que o da outra por mais do que a variação medida. "Pior por mais do que a
   variação" significa `(peso dela − peso da outra) / peso da outra > variação`; com variação zero,
   qualquer diferença de peso conta como pior.
5. Vão ao autor, com a tabela completa: empate dentro da variação (adaptação igual e pesos dentro
   da variação); adaptação igual com pesos diferentes além da variação; caso em que a opção de
   menor adaptação tem peso pior além da variação; indicadores de adaptação que divergem entre si;
   entry points que divergem no resultado (a mesma regra, aplicada a cada entry point com a mesma
   variação, não dá o vencedor do agregado em todos eles).
6. Se a saída exigir um ou mais pacotes além de `@teamcode/badgerds`, a decisão volta ao autor
   (conferido pelo mapa de entry points, fora de `decide`).

### Entry points e pacotes

O spike entrega um mapa explícito de workspace para manifest publicável (subpaths, `exports`,
formatos de tipos, dependências externas e `peerDependencies` por pacote) e prova esse mapa
instalando o tarball real em consumidores limpos de React e de Angular, cada um sem o outro
framework. Os entry points medidos são os do consumidor e são o mesmo conjunto em A e em B.

### Função `decide`

`tools/measure/decide.mjs` implementa a regra acima como função pura. Entrada: para A e para B,
`scenarios[modo][cenário]` (booleano), `manual` (`webview2Smoke`, `screenReaderDialog` e
`extraRuntimes`, um booleano por runtime adicional) e `entryPoints[nome]` com `compressedBytes`
(as `N` medições), `lines` e `files`; mais `requiredRuntimes` (a lista única de runtimes
adicionais exigidos, aplicada a A e a B), `requestC` e `cAuthorized`. Para variante elegível,
medições ausentes ou inválidas (número de execuções diferente de `N`, contagem negativa) e
conjuntos de entry points diferentes entre A e B, quando as duas são elegíveis, são entrada
inválida (erro), não desfecho. Para variante inelegível, medições ausentes ou inválidas não geram
erro: as métricas dela ficam `null` na tabela. Saída discriminada por `outcome`:

- `winner`, com `approach` `A` ou `B` e `reason` `only-eligible` ou `lower-adaptation`;
- `author`, com `reason` `none-eligible`, `tie-within-variation`,
  `lighter-adaptation-heavier-weight`, `adaptation-indicators-diverge`, `entry-points-diverge` ou
  `adaptation-tie`;
- `needs-author-authorization`, com `approach` `C`, quando C é pedido sem autorização;
- `author-chose-c`, com `approach` `C`, quando C é pedido com autorização.

Dois desfechos não estão na lista da spec e foram acrescentados nesta função: `adaptation-tie`
(adaptação igual, linhas e arquivos, com pesos diferentes além da variação; a spec não dá regra
para esse caso, então ele vai ao autor) e `author-chose-c` (C autorizado; a medição não decide C,
só registra a escolha do autor). O autor confirma os dois no recibo deste pré-registro.

Os desfechos `winner` e `author` trazem `table` (variação, totais e linha por entry point) para a
tabela do ADR.

### Congelamento

`tools/measure/check-rules-frozen.mjs` expõe `checkRulesFrozen(rulesSha, head)`, que devolve
`ancestor` (`git merge-base --is-ancestor rulesSha head`) e `sectionUnchanged` (esta seção, do
título até o próximo título de nível 2, idêntica nas duas revisões; só as linhas em branco no fim
são desconsideradas, e qualquer outro caractere, inclusive espaço no fim de linha, conta). Falha ao
executar o git (git ausente, diretório inválido) ou revisão desconhecida gera erro. A verificação roda para **cada SHA efetivamente medido** (um por build de A e de B), não só
para o HEAD; medição com `ancestor` ou `sectionUnchanged` falso é descartada.

## Decisão

Status: **rascunho para o autor**. Esta seção aplica a regra pré-registrada sem alterá-la.

**Estado oficial hoje:** `decide` devolve `author` / `none-eligible`, porque a evidência manual (smoke de
WebView2 e passada com leitor de tela) ainda não existe e resultado ausente conta como falha. Nenhuma de A e B
está elegível, nenhuma vence e a decisão está com o autor. Só se as duas variantes passarem na evidência manual
a regra daria `author` / `lighter-adaptation-heavier-weight` (linha 2 da tabela de resultados, hipotética). Esta
seção não escolhe A nem B e não traz recomendação, porque a regra não prevê uma. Data: 2026-12-26.

**Procedência.** Os números vêm de arquivos versionados em `docs/adr/` (medições, cenários, resultados de
`decide`, cálculo suplementar). As afirmações sobre as execuções dos cenários (saídas brutas do Vitest e versões
efetivas daquela execução), sobre os limites conhecidos de A e de B (relatórios de implementação) e sobre a
conferência de `refs/replace` pelo controlador repousam em relatórios e registros de trabalho que **não estão
em arquivo versionado**; cada uma está marcada abaixo como "relatório não versionado".

### Origem dos números

- Medições oficiais: `docs/adr/0001-measurements.json` (SHA medido `f2b7cd9f2e3098464e5c88509f0a54648d1d20ba`,
  SHA de pré-registro das regras `2070b81d1c59cac63b2628d9678a1f98ab06f082`, `N = 5`, `official: true`,
  `rulesFrozen` com `ancestor` e `sectionUnchanged` verdadeiros para A e B).
- Cenários: `docs/adr/0001-scenarios.json`, gerado a partir dos resultados reais por teste (relator JSON do
  Vitest) dos quatro consumidores limpos, executados de um clone limpo no SHA medido:
  `node spike/consumers/run.mjs --impl <a-lit|b> --framework <react|angular>`, com os cinco tarballs gerados por
  `corepack pnpm --filter <pacote> pack --pack-destination spike/.tarballs`. Os quatro consumidores passaram
  18/18 (`ALL SCENARIOS PASSED`). O único ajuste foi o relator JSON no `vitest.config.ts` dos consumidores,
  feito só no clone descartável e não versionado. O mapeamento usa o par modo e identificador de cenário de cada
  teste: teste ausente, repetido ou fora do conjunto contaria como `false`; nenhum caso ocorreu (72 de 72
  verdadeiros). As saídas brutas do Vitest dessa execução não foram versionadas (relatório não versionado); o
  arquivo `0001-scenarios.json` é o que resta dela.
- Ferramentas da execução dos cenários: Node 24.18.1, pnpm 12.31.0, Vitest 5.1.2 com
  `@vitest/browser-playwright` 5.1.2, Playwright 1.66.1, Chromium 161.0.8219.4 (revisão 1260 do Playwright),
  Windows x64. Essas versões são as efetivas daquela execução e constam do relatório não versionado; as versões
  fixadas estão na seção "Versões fixadas" e no `pnpm-lock.yaml`.
- Resultados de `decide`: `docs/adr/0001-decision-results.json`. A entrada de `decide` vem de
  `node tools/measure/to-decide-input.mjs --measurements docs/adr/0001-measurements.json --scenarios docs/adr/0001-scenarios.json`
  (linha 2 com `--manual` de um arquivo hipotético, ver abaixo).

### Tabela completa

Pesos em bytes, Brotli q11, mediana de 5 execuções. Variação `(max - min) / mediana` por entry point: 0 em todos
(builds determinísticos); variação usada na decisão: 0. Linhas e arquivos são específicos de framework, sem o
núcleo compartilhado de A.

| Entry point | Peso A | Peso B | Linhas A | Linhas B | Arquivos A | Arquivos B | Variação |
| --- | ---: | ---: | ---: | ---: | ---: | ---: | ---: |
| `react:.` | 8846 | 2027 | 171 | 278 | 6 | 8 | 0 |
| `react:./input` | 7292 | 1085 | 103 | 130 | 2 | 3 | 0 |
| `react:./dialog` | 7187 | 1306 | 65 | 148 | 2 | 4 | 0 |
| `react:./tooltip` | 6715 | 1008 | 61 | 96 | 2 | 2 | 0 |
| `angular:.` | 9272 | 3146 | 113 | 228 | 4 | 5 | 0 |
| `angular:./input` | 7559 | 1512 | 64 | 76 | 1 | 1 | 0 |
| `angular:./dialog` | 7286 | 1383 | 12 | 63 | 1 | 2 | 0 |
| `angular:./tooltip` | 6773 | 1288 | 11 | 59 | 1 | 1 | 0 |
| **Agregado** | **60930** | **12755** | **600** | **1078** | **19** | **26** | **0** |

Cenários automáticos: A 36/36 (18 por consumidor, React e Angular) e B 36/36, nos quatro modos, 9 cenários
cada. Por implementação: A React 18/18, A Angular 18/18, B React 18/18, B Angular 18/18.

### Resultado de `decide` (duas saídas de `decide` e um cálculo suplementar)

| Linha | Entrada | Saída |
| --- | --- | --- |
| 1. **Oficial**, evidência manual ausente | Medições e cenários acima; `webview2Smoke` e `screenReaderDialog` ausentes (resultado ausente conta como falha) | Saída de `decide`: `outcome: author`, `reason: none-eligible`. A e B inelegíveis; tabela com os mesmos números acima |
| 2. **Hipotética, não oficial, não é resultado** | Igual à linha 1 com `webview2Smoke` e `screenReaderDialog` assumidos verdadeiros para A e B | Saída de `decide`: `outcome: author`, `reason: lighter-adaptation-heavier-weight`. Só vale se as duas variantes passarem na evidência manual |
| 3. **Cálculo suplementar, fora da regra, não é saída de `decide`** | Peso com chunks compartilhados contados uma vez por pacote (`docs/adr/0001-sensitivity.json`), fórmula do item 4 aplicada à mão aos agregados, evidência manual assumida como na linha 2 | A 22362 B e B 8245 B; excesso de A sobre B 1,7122, maior que a variação zero usada; a fórmula daria o mesmo resultado da linha 2 para essa base de peso |

Leitura da linha 2 sob a regra: A tem menor adaptação agregada (600 contra 1078 linhas; 19 contra 26 arquivos,
os dois indicadores apontam para A). O peso de A é pior que o de B por `(60930 - 12755) / 12755 = 3,777`, maior
que a variação 0; logo o caso iria ao autor (item 5 da regra). A linha 2 só mostra o que a regra daria quando a
evidência manual passar nas duas variantes; **só a linha 1 é o estado oficial hoje**.

A linha 3 é um cálculo suplementar e não um resultado, e não passou por `decide` (que recebe peso por entry
point). O medidor oficial constrói cada entry point isolado, e o entry point raiz empacota os irmãos, então a
soma repete o runtime do Lit e o núcleo em cada entry point de A; o simétrico vale para B (pequeno: o `internal`
e os estilos). Com um build multi-entry por pacote, os chunks compartilhados saem uma vez: A passa de 60930 para
22362 B e B de 12755 para 8245 B. Esse cálculo usa **uma única execução** por pacote (`N = 1`) e, por isso, não
mede variação: o limiar de variação zero na comparação é emprestado da medição oficial, em que as 5 execuções de
todos os entry points foram idênticas. A regra não fixa limiar numérico; o limiar dela é a variação medida, e
com variação zero qualquer diferença de peso conta como pior (item 4). O método e os arquivos emitidos estão em
`docs/adr/0001-sensitivity.json`. Reprodução: `node docs/adr/0001-sensitivity.mjs <harness> <clone> --full`,
com `<harness>` este repositório e `<clone>` um clone limpo no SHA medido, instalado e com os cinco pacotes dos
spikes construídos; a saída completa é idêntica, byte a byte (`cmp`), ao arquivo versionado
`docs/adr/0001-sensitivity.json`. Sem `--full`, o script imprime só os campos medidos `A` e `B`.

### O que a regra diz e quem decide

A saída oficial hoje é `author` / `none-eligible`, por falta da evidência manual (abaixo): o item 2 da regra
manda esse caso ao autor. Só se a evidência manual passar nas duas variantes o desfecho seria
`lighter-adaptation-heavier-weight`, que o item 5 envia ao **autor, com a tabela completa**. Nenhuma de A e B é
declarada vencedora aqui. O item 3 (só uma elegível, ela vence) só se aplica quando exatamente uma variante é
elegível, o que exige evidência registrada de que ela passou; a falha isolada de uma variante não prova que a
outra passou, e a outra continuaria sem evidência manual.

Item 6 da regra, texto exato da seção "Regras pré-registradas" (reproduzido com a quebra de linha e a
indentação da fonte):

```text
6. Se a saída exigir um ou mais pacotes além de `@teamcode/badgerds`, a decisão volta ao autor
   (conferido pelo mapa de entry points, fora de `decide`).
```

O gatilho do item 6 depende da empacotagem que o autor adotar para a saída. O spike demonstrou uma: pelo
`spike/package-map.json`, A foi entregue em três pacotes (`spike-a-lit`, `spike-a-lit-react`,
`spike-a-lit-angular`) e B em dois (`spike-b-react`, `spike-b-angular`). A leitura abaixo não vai além do texto
do item e separa o gatilho, a precedência e o caso de pacote único.

1. **Gatilho (fato do texto da regra).** Se o autor adotar a empacotagem demonstrada pelo spike (3 pacotes em
   A, 2 em B), a saída exige pacotes além de `@teamcode/badgerds` e o item 6 é acionado. Se adotar uma
   empacotagem diferente, o gatilho depende de ela exigir ou não pacotes além de `@teamcode/badgerds`.
2. **Precedência (em aberto).** Quando só uma variante é elegível (item 3: "Só uma elegível: ela vence") e o
   item 6 também é acionado, o texto da regra não diz qual dos dois prevalece: o item 6 diz apenas que "a
   decisão volta ao autor". Esta seção não estabelece nenhum dos dois desfechos; a precedência é decisão do
   autor.
3. **Só `@teamcode/badgerds`.** Se o autor adotar uma empacotagem com apenas `@teamcode/badgerds`, o item 6 não
   se aplica pelo seu texto e o item 3 vale como está escrito, sujeito às demais condições (elegibilidade com
   evidência registrada, acima). Esse caso não foi medido nem demonstrado pelo spike: os entry points medidos
   são os do consumidor, mas a empacotagem de pacote único não foi construída, e esta seção não afirma que ela
   seja viável para A ou para B.

**Ambiguidade para o autor.** O texto do item 6 não define quem escolhe a empacotagem da "saída" nem se é a
demonstrada pelo spike ou uma que ainda não existe, e não diz se o item 6 prevalece sobre o item 3 quando só
uma variante é elegível. Esta seção não resolve essas questões: a escolha da empacotagem e a precedência entre
os itens 3 e 6 são do autor.

### Limites conhecidos de A (relatório não versionado)

Os spikes não têm seção "Known gaps" em README; os itens vêm dos relatórios de implementação do spike, que ficam
fora do repositório (relatório não versionado). Os itens desta lista e da lista de B repousam nesses relatórios
e não são verificáveis por arquivo versionado; os arquivos citados são os pontos de código a que cada item se
refere, sem número de linha.

- `spike/a-lit-react/src/input/index.ts`: o Input React controlado não veta uma tecla (o nativo volta sozinho);
  props removidas (`name`, `type`, `placeholder`) não são sincronizadas de volta; semântica de `defaultValue` e de
  reset aproximada (remover `defaultValue` mantém o valor antigo de reset); tipagem de evento por asserção.
- `spike/a-lit/src/tooltip/bds-tooltip.ts`: `aria-description` sobrescreve o do consumidor e fica no gatilho
  anterior se o gatilho muda; `aria-describedby` não aponta para dentro do shadow root; intervalo de hover entre
  gatilho e balão esconde o tooltip; Escape também chega ao diálogo pai.
- `spike/a-lit/src/button/bds-button.ts`: submit e reset ignoram `defaultPrevented`, sem associação de submitter
  (`event.submitter`, `formaction`) e sem tratamento de fieldset desabilitado.
- `spike/a-lit/src/dialog/bds-dialog.ts` e `spike/a-lit/src/input/bds-input.ts`: nome e descrição acessíveis não
  são encaminhados ao controle interno; `type` do Input com suporte parcial (por exemplo `file`); Enter durante
  composição IME ainda envia; um `close` tardio após reabrir rápido pode espelhar o estado no novo `open`.
- `spike/a-lit/src/dialog/tab-order.ts`: botão inerte ou de fieldset desabilitado com caixa de layout é aceito como
  candidato de Tab.
- `spike/a-lit-angular/input/index.ts`: escreve `defaultValue` em qualquer escrita de modelo enquanto o controle
  está intocado, e limpa o estado `touched` do Lit durante a escrita de valor; `markAsUntouched()` sozinho não
  chama `writeValue`.

### Limites conhecidos de B (relatório não versionado)

- `spike/b-react/src/dialog/index.tsx`, `spike/b-react/src/dialog/wrap.ts` e `spike/b-react/src/tooltip/index.tsx`:
  `instanceof Node/HTMLElement/HTMLInputElement` globais rejeitam nós de iframe do mesmo origin quando o
  componente roda na janela pai.
- `spike/b-react/src/input/index.tsx`: um reset dentro de Shadow DOM não é composto e não chega ao documento, então
  `touched` não é limpo; ao trocar a identidade do `ref` do mesmo input, a fila de reset pendente é descartada e
  recriada (caso forçado).
- `spike/b-react/src/dialog/wrap.ts`: elementos personalizados que delegam foco sem `tabindex` não são achados como
  candidatos de Tab.
- Diferença de API: o `onClose` do `Dialog` de B é o evento nativo `close` para todo fechamento (Esc, prop `open`
  falsa, `method="dialog"`); o de A dispara só para fechamento iniciado pelo usuário. B não emula a semântica de A.
- Nota de equidade: A foi corrigido para a árvore composta, mas não para iframes nem para reset em Shadow DOM, então
  B não é cobrado acima desse patamar.

### Ressalvas das medições

- O Angular é medido depois do linker (Babel 8.1.0, mesma configuração nas duas abordagens;
  `tools.angularLinker` em `docs/adr/0001-measurements.json`).
- O modo de biblioteca do Vite em ES mantém espaços em branco e anotações puras, mesmo com `minify: esbuild`
  (`bundlingPolicy.minify` no mesmo arquivo); o peso é, portanto, o de um bundle não totalmente minificado, igual
  nas duas abordagens.
- O núcleo compartilhado de A (Lit) é excluído da contagem de adaptação pela regra (`sharedCore`: 550 linhas em 11
  arquivos no entry point raiz, 213, 187 e 132 linhas nos outros três; B não tem núcleo compartilhado). Como
  informação, fora da regra: contado uma vez, o núcleo somaria 600 + 550 = 1150 linhas a A, contra 1078 de B. O
  valor que consta no arquivo versionado é 550; o 546 de um ensaio anterior não vale.
- O 1078 de B é a soma de B React (652 linhas) e B Angular (426 linhas), não um total de React; os de A são 400
  (React) e 200 (Angular). A soma por entry point repete arquivos que mais de um entry point alcança (o entry
  point raiz empacota os irmãos), então linhas e arquivos são métricas da regra, definidas por entry point, e não
  uma medida direta do volume de implementação. Nenhuma comparação com um ensaio anterior (1005 linhas, de uma
  execução de ensaio sobre um estado ainda não congelado, registrada só em relatório não versionado) é feita
  aqui: não há base equivalente versionada e citável.
- `align-exports.mjs` (18 linhas) é cópia idêntica nos dois pacotes Angular (A e B) e conta como ferramenta
  compartilhada de build, não como adaptação de nenhuma abordagem (`sharedTooling` em
  `docs/adr/0001-measurements.json`).
- A depreciação do `ng-packagr` 22.3.0 e a mudança de identidade de resolução do Vite e do Vitest no lockfile da
  raiz estão registradas na seção "Versões fixadas"; A e B foram medidos com o mesmo lockfile.

### SSR nesta decisão

SSR continua fora do contrato (seção "SSR" das regras). Nenhum teste de renderização no servidor ou de hidratação
foi executado para A ou para B; Lit e Angular têm perguntas próprias de SSR que só entram se o autor decidir que
algum consumidor exige SSR.

### Consequências para a divisão de agentes da construção (provisório)

A tabela "Agentes e modelos (provisório)" de `docs/superpowers/plans/2026-12-26-badgerds-f0-f1.md` só muda com
dados e fica como está. O que a escolha muda é a forma do trabalho, não uma medida de volume (as linhas da
tabela são métricas da regra, por entry point, e repetem arquivos). Em A, o núcleo Lit é escrito uma vez e há uma
camada por framework (400 linhas em React e 200 em Angular nas métricas da regra). Em B, cada framework tem sua
própria implementação (652 linhas em React e 426 em Angular nas métricas da regra), com mais superfície de
paridade de comportamento, coberta pelos 18 cenários por implementação. A revisão independente continua a regra
"quem escreve nunca revisa".

### Risco residual do harness de medição

O modelo de ameaça é divergência acidental ou configuração ambiente numa máquina de um único mantenedor, não um
processo malicioso do mesmo usuário. Itens estacionados, a corrigir na revisão final do ramo:

- o ramo de cópia divergente do par de classificação (o runner aceita a execução se a cópia do par rastreado no
  snapshot diverge do blob versionado) é inalcançável no SHA medido `f2b7cd9`, que não carrega arquivo de
  classificação: a classificação vem do par fixado por `tools/measure/classification.sha256`;
- as leituras oficiais de objetos git não usam `--no-replace-objects`; substituir um objeto é uma ação local
  deliberada. A ausência de `refs/replace` no clone da medição oficial foi conferida pelo controlador (relatório
  não versionado, sem prova em arquivo); no clone dos cenários e do cálculo suplementar a conferência foi feita
  por esta tarefa e também não está em arquivo;
- `rmSync` do diretório de snapshot falha com EPERM depois de a saída ser gravada (só ocupa disco); falta a nova
  tentativa.

### Evidência manual em aberto

- Smoke de WebView2 no Tauri: automatizado na Tarefa 10; sem resultado registrado neste ADR.
- Passada com leitor de tela (NVDA) no Dialog: do autor; sem resultado.
- WKWebView e WebKitGTK: sem máquina para o smoke. `requiredRuntimes` desta decisão é vazio; se o autor incluir um
  deles, o smoke ausente torna A e B inelegíveis do mesmo jeito.

### Conferência do congelamento

`checkRulesFrozen(2070b81d1c59cac63b2628d9678a1f98ab06f082, <HEAD desta decisão>)` deve devolver
`ancestor: true` e `sectionUnchanged: true`; o resultado é citado no relatório da tarefa. A seção "Regras
pré-registradas" não foi tocada: esta seção foi acrescentada depois dela.
