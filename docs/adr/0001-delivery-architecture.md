# ADR 0001: Arquitetura de entrega

Este ADR reúne as decisões de entrega do badgerDS. Esta versão registra apenas a toolchain fixada e a
identidade do workflow de release; outras seções serão acrescentadas por tarefas posteriores.

## Versões fixadas

Consulta feita em 2026-12-26. As versões abaixo são as que ficaram instaladas (`pnpm-lock.yaml`,
conferidas com `pnpm ls --depth 0`). O registro consultado é o npm (`npm view <pacote> version`),
salvo onde a fonte é outra.

| Item | Versão | Fonte |
| --- | --- | --- |
| Node | 24.18.1 (`.nvmrc` e `engines`) | versão do Node usada para o trabalho, <https://nodejs.org/en/about/previous-releases> |
| pnpm | 12.31.0 (`packageManager`) | <https://www.npmjs.com/package/pnpm> |
| Turborepo (`turbo`) | 2.11.17 | <https://www.npmjs.com/package/turbo> |
| TypeScript | 7.1.2 | <https://www.npmjs.com/package/typescript> |
| Vitest | 5.1.2 | <https://www.npmjs.com/package/vitest> |
| Playwright | 1.66.1 | <https://www.npmjs.com/package/playwright> |
| Style Dictionary | 5.8.1 | <https://www.npmjs.com/package/style-dictionary> |
| React / React DOM | 19.3.1 | <https://www.npmjs.com/package/react> |
| Angular (`@angular/core`) | 22.3.4 | <https://www.npmjs.com/package/@angular/core> |
| Angular CLI (`@angular/cli`) | 22.3.2 | <https://www.npmjs.com/package/@angular/cli> |
| Lit | 3.3.3 | <https://www.npmjs.com/package/lit> |
| Stencil (`@stencil/core`) | 4.45.8 | <https://www.npmjs.com/package/@stencil/core> |
| Tauri CLI (`@tauri-apps/cli`) | 2.13.1 | <https://www.npmjs.com/package/@tauri-apps/cli> |
| Tauri (crate `tauri`, linha estável) | 2.13.1 (a 3.0.0-alpha.7 é pré-lançamento e não é usada) | <https://crates.io/crates/tauri> |
| Rust (`cargo`) | 1.98.0 | toolchain local |

### Complementos (Step 1b)

| Item | Versão | Fonte |
| --- | --- | --- |
| Formato DTCG (Design Tokens Format Module) | 2025.10, versão estável de 2025-10-28 | <https://www.designtokens.org/tr/2025.10/> |
| Schema JSON do formato DTCG | 2025.10 (draft-07) | <https://www.designtokens.org/schemas/2025.10/format.json> |
| Provider do Vitest modo browser (`@vitest/browser-playwright`) | 5.1.2, alinhado ao Vitest, com `playwright` 1.66.1 | <https://www.npmjs.com/package/@vitest/browser-playwright> |
| Navegadores do Playwright | os que acompanham o Playwright 1.66.1; não baixados nesta tarefa | <https://playwright.dev/docs/browsers> |
| Compressor de bundle | `size-limit` 14.3.0 com `@size-limit/file` 14.3.0 (mede o tamanho comprimido do arquivo) | <https://www.npmjs.com/package/size-limit> |

### Instalação e licenças

- Lockfile versionado; instalação com `pnpm install --frozen-lockfile`.
- Scripts de build de dependências bloqueados: `onlyBuiltDependencies` fica vazia em
  `pnpm-workspace.yaml`.
- Licenças das dependências instaladas conferidas com `pnpm licenses list`: MIT, Apache-2.0, ISC,
  BSD-2-Clause, BSD-3-Clause, 0BSD e BlueOak-1.0.0, todas permissivas, e MPL-2.0 em `lightningcss`
  (copyleft fraco por arquivo, dependência transitiva só de desenvolvimento).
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
