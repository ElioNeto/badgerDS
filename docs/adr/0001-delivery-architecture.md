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

Perfil: **DTCG Format Module 2025.10, sem o Resolver Module e sem extensões próprias**. Os tokens são
escritos em JSON conforme o formato estável (`$type`, `$value`, `$description`, `$extensions`,
aliases `{grupo.token}`) e validados contra o schema oficial
<https://www.designtokens.org/schemas/2025.10/format.json>. Fonte do perfil:
<https://www.designtokens.org/tr/2025.10/>, consultada em 2026-12-26. O Style Dictionary 5.8.1
consome esse formato; o perfil não depende de transformações que não estejam no Style Dictionary
instalado.

O Ajv valida apenas o **formato** (schema 2025.10). O schema aceita `$ref`, `$extends` e `$extensions`
de qualquer fabricante, então as regras do **perfil** são verificadas à parte, antes do build, por
`assertProfile` no ensaio, que nomeia o caminho do token (inclusive `$root`). Rejeita: os nomes
`resolutionOrder`, `sets` e `modifiers` na raiz (nomes do Resolver Module, reservados pelo projeto de
propósito porque o perfil não tem Resolver, mesmo que o Format permitisse um grupo com esse nome);
`$ref` (JSON Pointer) em qualquer lugar, inclusive dentro de um valor; `$extends` em qualquer forma,
na raiz e em grupos, porque a herança de grupo não é suportada até o pipeline suportá-la (a revisão
reproduziu que o Style Dictionary 5.8.1 monta o grupo sem os tokens herdados; nenhum teste cobre isso); `$extensions`
não vazio em qualquer nó, `$root` incluído (lista permitida vazia); e barra invertida, caractere de
controle (C0, U+007F, C1) ou U+2028/U+2029 em nome ou em valor de texto, inclusive em listas de fontes,
o serializador de literais TypeScript nativo só escapa aspas duplas e só foram reproduzidos como problema o LF (literal não terminado) e a barra invertida; os demais caracteres não quebraram o formatador nas sondagens e são rejeitados por escolha conservadora do perfil. Campos de
metadados (`$description`, `$deprecated`) não são verificados. As demais lacunas do portão (chaves JSON
duplicadas, arrays fora de `$value`, `$extensions` dentro de `$value`, alias para extensão, texto
parecido com ponteiro sem `$type`, alias embutido `prefix-{a}`) estão em "Requirements for Task 13" no
README do ensaio, para a Tarefa 13 fechar; o Style Dictionary 5.8.1 descarta sem erro um token
escrito com `$ref`, por isso o portão roda antes do build.

Ensaio (`spike/dtcg-rehearsal`, Style Dictionary 5.8.1, schema 2025.10 vendorizado e validado com
Ajv 8.20.0): cor com alfa estruturado, cadeia de alias em três camadas e saídas CSS, JSON e `.d.ts`
funcionam. As três saídas usam os mesmos transforms de valor (os do grupo `css`, sem os de atributo e
nome); só o transform de nome muda (`name/kebab` em CSS e JSON, `name/pascal` nas declarações). O
formato nativo `typescript/es6-declarations` com `outputStringLiterals: true` gera os tipos literais
e é o usado. O Style Dictionary não valida contra o schema. A tabela cobre conversão de cor por transform, `hex` de fallback, componente `none`,
JSON sem transform de cor, transforms compartilhados para duração e lista de fontes, token `$ref`
descartado e mensagens de erro de alias; o que não está nela nem na frase após a tabela não foi medido.
Cada linha é demonstrada por teste em `spike/dtcg-rehearsal/rehearsal.test.ts` (nomes na tabela do README do
ensaio):

| Entrada | Transform e saída | Resultado medido |
| --- | --- | --- |
| oklch `[0.6, 0.1, 250]`, opaco | `color/css`, CSS | `#4f84ba` |
| oklch `[0.6, 0.1, 250]`, alfa 0,5 | `color/css`, CSS | `rgba(79, 132, 186, 0.5)` |
| sRGB `[0.1, 0.1, 0.1]`, alfa 0,5 | `color/css`, token resolvido (o teste confere o token plano, não as três saídas) | `rgba(26, 26, 26, 0.5)` |
| Display P3 `[1, 0, 0]`, alfa 0,5, sem `hex`, fora do gamut sRGB | `color/css`, CSS | `rgba(255, 11, 12, 0.5)` |
| Display P3 `[1, 0, 0]`, alfa 0,5, `hex: '#123456'` | `color/css`, CSS | `#123456` (alfa perdido) |
| sRGB `[1, 0, 0]`, `hex: '#123456'`, dentro do gamut | `color/css`, CSS | `#ff0000` (`hex` ignorado) |
| sRGB `[none, 0.5, 0.5]` | `color/css`, CSS | `#000000` |
| Display P3 `[none, 0.5, 0.5]` | `color/css`, CSS | `#00807f` |
| Display P3 `[1, 0, 0]`, alfa 0,5 | `color/hex` (grupo `js`, não usado no ensaio), CSS | `#ff0b0c80` |
| sRGB `[0.1, 0.1, 0.1]`, alfa 0,5 | `color/hex`, CSS | `#1a1a1a80` |
| Display P3 `[1, 0, 0]`, alfa 0,5 | sem transform de cor, `json/nested` | objeto estruturado preservado |
| duração `{ value: 250, unit: ms }` | transforms compartilhados, CSS, JSON e `.d.ts` | `0.25s` em CSS e JSON, mesma string como tipo literal no `.d.ts` |
| fontFamily `["Example Sans", "sans-serif"]` | transforms compartilhados, CSS, JSON e `.d.ts` | mesma string em CSS e JSON, literal igual no `.d.ts` |
| token com `$ref` | Style Dictionary direto, CSS | token descartado, sem erro |
| alias circular, alvo de alias ausente | build com log verbose | erros que nomeiam `{a}` e `{nope.target}` |

Medido fora da tabela, um teste cada: os valores dos oito tokens das três camadas coincidem em CSS, JSON e
`.d.ts` (teste `css, json and d.ts carry equivalent values ...`, que também compila o consumidor
TypeScript); a dimensão `4px` e a opção de literais de `typescript/es6-declarations` (teste
`typescript/es6-declarations with outputStringLiterals ...`). A mensagem do log padrão, que não nomeia o
token (só o log `verbose` o faz), foi vista em sondagem manual e nenhum teste a cobre: os testes só
usam o log verbose.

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

Pendente (Tarefa 11, nada configurado no GitHub pela Tarefa 2): o repositório está em conta pessoal,
sem workflow obrigatório de organização. O `terms.yml` roda só por `workflow_dispatch` a partir de
`main`, sobre um SHA candidato (o scanner vem de `main`; o SHA é lido como dado). A barreira antes
do merge é, portanto, o `pre-push` local (lista em `TERMS_FILE`, fora do repositório) mais uma
execução do `terms.yml` sobre o SHA candidato. A Tarefa 11 deve criar o segredo `TERMS_LIST`,
avaliar ruleset ou check obrigatório conforme o plano do GitHub e, se indisponível, manter o
repositório privado.

## Bootstrap das guardas de CI

Os jobs `identity` e `gitleaks` do `ci.yml` usam script, política (`.identity-policy.json`) e
configuração do gitleaks (`scripts/gitleaks/`) da **base confiável** (base do PR, base do merge
group ou SHA anterior de `main`), e leem a revisão avaliada só como objetos git. Falham fechado
(sem fallback para a cópia do PR) em dois casos, com mensagem explícita: a base confiável não tem
as guardas (`trusted base has no guard; bootstrap required`) e não existe base independente,
que é o push que cria `main` (`before` zerado; `no independent trusted base`). Os testes
`scripts/ci-guard.test.mjs` executam esses dois passos.

`terms.yml` só roda a partir de `main` e carrega o scanner dessa revisão; hoje `main` não tem o
workflow nem o scanner, então ele não pode ser o primeiro portão. Sequência de bootstrap (decisão
provisória, o autor pode mudá-la):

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
