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
| Lit | 3.3.3 | <https://www.npmjs.com/package/lit> |
| Stencil (`@stencil/core`) | 4.45.8 | <https://www.npmjs.com/package/@stencil/core> |
| Tauri CLI (`@tauri-apps/cli`) | 2.13.1 | <https://www.npmjs.com/package/@tauri-apps/cli> |
| Tauri (crate `tauri`, linha estável) | 2.13.1, apenas consultada no catálogo, não instalada (a 3.0.0-alpha.7 é pré-lançamento e não é usada) | <https://crates.io/crates/tauri> |
| Rust (`cargo`) | 1.98.0, apenas consultada (toolchain local, `cargo --version`) | toolchain local |

### Complementos (Step 1b)

| Item | Versão | Fonte |
| --- | --- | --- |
| Formato DTCG (Design Tokens Format Module) | 2025.10, versão estável de 2025-10-28, apenas consultada na documentação | <https://www.designtokens.org/tr/2025.10/> |
| Schema JSON do formato DTCG | 2025.10 (JSON Schema draft-07), apenas consultado; conferido em 2026-12-26 | <https://www.designtokens.org/schemas/2025.10/format.json> |
| Provider do Vitest modo browser (`@vitest/browser-playwright`) | 5.1.2, alinhado ao Vitest, com `playwright` 1.66.1 | <https://www.npmjs.com/package/@vitest/browser-playwright> |
| Navegadores do Playwright | os que acompanham o Playwright 1.66.1; apenas consultados, não baixados nesta tarefa | <https://playwright.dev/docs/browsers> |
| Medidor de bundle | `size-limit` 14.3.0 com `@size-limit/file` 14.3.0 | <https://www.npmjs.com/package/size-limit> |
| Compressor efetivo | Brotli, qualidade 11 (`BROTLI_PARAM_QUALITY: 11`), pelo `node:zlib` do Node 24.18.1; é o modo padrão do `@size-limit/file` 14.3.0 (sem `gzip: true` e sem `brotli: false`); gzip nível 9 e medição sem compressão ficam fora de uso | código instalado `node_modules/@size-limit/file/index.js`, lido em 2026-12-26 |

### Perfil DTCG adotado

Perfil: **DTCG Format Module 2025.10, sem o Resolver Module e sem extensões próprias**. Os tokens são
escritos em JSON conforme o formato estável (`$type`, `$value`, `$description`, `$extensions`,
aliases `{grupo.token}`) e validados contra o schema oficial
<https://www.designtokens.org/schemas/2025.10/format.json>. Fonte do perfil:
<https://www.designtokens.org/tr/2025.10/>, consultada em 2026-12-26. O Style Dictionary 5.8.1
consome esse formato; o perfil não depende de transformações que não estejam no Style Dictionary
instalado.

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
