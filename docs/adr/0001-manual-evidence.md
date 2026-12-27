# ADR 0001: Evidência manual e smoke de runtime (Tarefa 10)

Complementa `0001-delivery-architecture.md`, seção "Cenários obrigatórios e elegibilidade". Este arquivo
registra (1) a baseline visual em Linux, (2) o smoke automático no WebView2 real, (3) a lista de
verificação da passada com NVDA, que **o autor ainda vai preencher**, (4) os fluxos que não se
aplicam à F0 e (5) os runtimes sem máquina, para decisão do autor.

**Estado da evidência manual:** a passada com NVDA **não foi feita**. Nenhuma caixa da seção 3 está
marcada. Enquanto ela estiver vazia, `screenReaderDialog` fica sem resultado e, pela regra
pré-registrada, "resultado ausente conta como falha".

## 1. Baseline visual em Linux

- **O que cobre:** as 4 variantes (A React, A Angular, B React, B Angular), cada uma em 4 estados:
  Dialog aberto, Input em foco, Input inválido (tocado e vazio) e Tooltip visível por teclado. Total de
  16 imagens, só Chromium. Teclado real (Playwright), sem relógio nem animação: caret oculto, animações
  e transições desligadas.
- **Como é consumida:** cada variante é construída como consumidor limpo, igual ao
  `spike/consumers/run.mjs` (tarballs, `pnpm install --frozen-lockfile` fora do workspace, mundo
  fechado, licenças, build); a página resultante expõe `window.__badger.mount`, o mesmo gancho dos
  consumidores. Ver `spike/visual/build-variants.mjs`. Os tarballs são empacotados a partir de **uma cópia
  temporária** das fontes, fora do repositório e instalada com o lockfile commitado, para que o
  `prepack` (tsc, ng-packagr) escreva o `dist/` na cópia: o checkout e os diretórios congelados só são
  lidos.
- **Onde fica a baseline:** `spike/visual/__screenshots__/<variante>/<estado>-chromium-linux.png`.
  **Desvio do plano:** o plano previa `spike/consumers/**/__screenshots__/`, caminho congelado com o
  spike; por isso a suíte e a baseline ficam no diretório novo `spike/visual/`, que é um pacote próprio
  (`spike-visual`, `package.json` e entrada em `pnpm-workspace.yaml`) com só dependências já resolvidas
  no lockfile, nas mesmas versões (`vitest` 5.1.2, `@vitest/browser-playwright` 5.1.2, `playwright`
  1.66.1, `yaml` 2.9.1). O lockfile ganhou apenas o importer novo `spike/visual` (15 linhas
  acrescentadas, nenhuma entrada existente alterada).
- **Imagem fixada por digest:**
  `mcr.microsoft.com/playwright@sha256:6e51ecafc37cbc4a35e851b5610767561f89e7f0de7d2e91032b74a24f854199`
  (tag de origem `v1.66.1-noble`, Ubuntu 24.04, Chromium do Playwright 1.66.1). Fonte: cabeçalho
  `Docker-Content-Digest` de `GET https://mcr.microsoft.com/v2/playwright/manifests/v1.66.1-noble`
  (índice multi-arch), lido em 2026-12-27 (UTC). O Node do `.nvmrc` (24.18.1) é baixado dentro do
  contêiner de `https://nodejs.org/dist/v24.18.1/` e conferido por SHA-256 fixado no script
  (`SHASUMS256.txt` lido na mesma data), porque a imagem traz Node 26 e não traz corepack.
- **Gerar ou regerar a baseline (Docker Desktop):**

  ```powershell
  node spike/visual/update-baseline.mjs update
  ```

  O repositório entra somente leitura em `/src` (caminho literal derivado do arquivo), é copiado sem
  `node_modules` para `/work` e só `spike/visual/__screenshots__` é montado com escrita.
- **Conferir contra a baseline commitada (mesmo contêiner):**

  ```powershell
  corepack pnpm test:visual
  ```

  O comando sempre delega ao contêiner da imagem fixada, em qualquer host, Linux inclusive (a variável
  `VISUAL_IN_CONTAINER=1`, definida por `in-container.sh`, só impede a recursão). Não entra no
  `pnpm test` padrão, para manter o teste local rápido.
- **Job de CI:** `visual` em `.github/workflows/ci.yml` (ubuntu-24.04, `container.image` com o mesmo
  digest, `permissions: contents: read`, checkout fixado por SHA, nada é publicado). Executa
  `sh spike/visual/in-container.sh verify`. `spike/visual/pin.test.mjs` falha se o digest do job e o de
  `update-baseline.mjs` divergirem. O job ainda **não rodou no GitHub** (sem push nesta tarefa); a
  mesma sequência rodou localmente no contêiner com o mesmo digest.
- **Gerada em 2026-12-27 (UTC)** no contêiner acima; a verificação seguinte (`pnpm test:visual`) passou
  nas 4 variantes (16 de 16 estados) em contêiner novo.
- **Estados afirmados antes da imagem:** o teste confere o foco real (`document.activeElement`, através
  de shadow roots e slots) no estado "Input em foco"; no "Input inválido" confere valor vazio, campo
  tocado, foco fora do campo e `validity.valid === false` (todas as variantes expõem `validity` e
  `touched`, inclusive B, que não tem marca visual); no Tooltip confere que estava oculto antes do `Tab`.
  As afirmações não mudaram o estado capturado, então a baseline não foi regerada.
- **Observação sobre o conteúdo:** a baseline de B (React e Angular) mostra o Input inválido sem
  nenhuma marca visual (o spike B usa o `<input>` nativo e não estiliza `:invalid`); o A pinta a
  borda de vermelho (`--bds-color-invalid`). É um fato da baseline, não uma decisão.

## 2. Smoke automático no WebView2 real (Windows)

- **Data:** 2026-12-27T01:50Z (execução registrada abaixo, com o checkout intacto; execuções
  anteriores no mesmo dia deram o mesmo resultado de comportamento).
- **Versões:** WebView2 `Edg/159.0.4402.78` (lido do `/json/version` do próprio runtime), Tauri
  `2.13.1` (crate `tauri`; `tauri-build` `2.8.1`; CLI `@tauri-apps/cli` `2.13.1`), Rust
  `rustc 1.98.0 (88d9e12ae 2026-08-18)`, Windows 11 Pro 10.0.26300, Node 24.18.1, Playwright 1.66.1.
- **Comando:**

  ```powershell
  node spike/tauri-smoke/run.mjs
  ```

  Constrói as 4 variantes, as embute no binário Tauri e roda uma variante por vez. Sai com 0 só se
  todas as verificações de todas as variantes passarem, incluindo as de encerramento abaixo.
- **Como dirige o WebView2:** o host Rust (`spike/tauri-smoke/src/main.rs`) abre uma janela na página
  da variante e mais nada. O smoke conecta ao DevTools protocol do próprio WebView2
  (`--remote-debugging-port` em `127.0.0.1`, porta livre, só enquanto roda) com o Playwright
  (`connectOverCDP`), o que dá eventos de teclado confiáveis (`isTrusted`) no motor real. Exige uma
  sessão de área de trabalho interativa (a janela fica visível); não pede interação humana. A página
  recebe emulação de foco (`Emulation.setFocusEmulationEnabled`) e o smoke exige `document.hasFocus()`
  antes de enviar teclas: uma página conectada por CDP não tem emulação própria, e outra janela em
  primeiro plano fazia o `Enter` do gatilho ser perdido de vez em quando.
- **Porta de depuração e encerramento:** a porta é livre e aleatória; o smoke confere por
  `netstat -ano -p TCP` que todo socket `LISTENING` nela está em `127.0.0.1` (ex.: `127.0.0.1:64192`),
  nunca em `0.0.0.0` ou `[::]`. Ao fim de cada variante, e também nos caminhos de erro, a árvore do
  processo é morta com `taskkill /T /F` (o status é conferido) e a conexão ao `127.0.0.1:<porta>` tem de
  ser recusada; se não for em 15 s, a execução falha. Nas 4 variantes: bind só em loopback e porta
  liberada.
- **Superfície mínima do host:** sem plugins, sem comandos, sem arquivo de capability (o ACL
  gerado tem `capabilities.json` vazio, então nenhum comando core é permitido a nenhuma janela), sem
  URL remota (as páginas são embutidas em tempo de compilação), CSP
  `default-src 'self'; style-src 'self' 'unsafe-inline'; img-src 'self' data:`, `withGlobalTauri`
  falso. Build: `cargo build --locked --features custom-protocol`; `Cargo.lock` commitado, versões
  exatas (`=`); `target/` e `frontend/` ignorados pelo git.
- **Licenças das crates (222 de terceiros, da árvore do alvo `x86_64-pc-windows-msvc`, por
  `cargo metadata --locked`):** 112 `MIT OR Apache-2.0`; 38 `MIT`; 24 `Apache-2.0 OR MIT`; 18
  `Unicode-3.0`; 5 `MPL-2.0` (`cssparser`, `cssparser-macros`, `dtoa-short`, `option-ext`,
  `selectors`; ver a seção 6, **sem decisão**); 4 `Unlicense OR MIT`; 3
  `MIT/Apache-2.0`; 2 `BSD-3-Clause`; 2 `Zlib`; 2 `MIT OR Zlib OR Apache-2.0`; 2
  `MIT OR Apache-2.0 OR Zlib`; 2 `Unlicense/MIT`; e uma de cada: `0BSD OR MIT OR Apache-2.0`,
  `BSD-3-Clause AND MIT`, `BSD-3-Clause/MIT`, `Apache-2.0 AND MIT`, `CC0-1.0 OR MIT-0 OR Apache-2.0`,
  `Apache-2.0 / MIT`, `Apache-2.0`, `(MIT OR Apache-2.0) AND Unicode-3.0`. Não há GPL, AGPL nem
  licença sem texto. `cargo deny` não foi exigido nem rodado; a lista acima não substitui a
  allowlist de `corepack pnpm run licenses`, que cobre só o grafo do pnpm.

### Resultado por variante (verificações de comportamento)

| Verificação | A React | A Angular | B React | B Angular |
| --- | --- | --- | --- | --- |
| Autoverificação negativa (a asserção "oculto" falha diante de um Tooltip visível) | PASS | PASS | PASS | PASS |
| Porta de depuração só em loopback | PASS | PASS | PASS | PASS |
| Dialog fechado antes de abrir | PASS | PASS | PASS | PASS |
| `Enter` no gatilho abre o Dialog | PASS | PASS | PASS | PASS |
| Foco dentro do Dialog (através de shadow root e slot) | PASS | PASS | PASS | PASS |
| Foco entra no Dialog (primeiro elemento) | PASS | PASS | PASS | PASS |
| Dialog ainda aberto e com foco dentro, imediatamente antes do `Esc` | PASS | PASS | PASS | PASS |
| `Esc` fecha o Dialog | PASS | PASS | PASS | PASS |
| Foco volta ao gatilho | PASS | PASS | PASS | PASS |
| Input recebe texto (`hello`) | PASS | PASS | PASS | PASS |
| Tooltip oculto antes do `Tab` (foco no botão anterior) | PASS | PASS | PASS | PASS |
| Tooltip aparece com foco de teclado (`Tab`) | PASS | PASS | PASS | PASS |
| Nenhum erro não tratado na página | PASS | PASS | PASS | PASS |
| Encerramento: processo morto e porta liberada | PASS | PASS | PASS | PASS |
| **Total** | 14/14 | 14/14 | 14/14 | 14/14 |

Histórico honesto: uma primeira versão do smoke, sem emulação de foco nem espera de pintura, teve
falhas intermitentes do `Enter` do gatilho (1 de cada ~12 execuções de variante, em variantes
diferentes); depois das duas correções, 6 execuções completas seguidas (24 variantes) passaram.

Todas as variantes passaram. Nenhuma divergência de **comportamento** em relação ao que a suíte de
cenários já mede no Chromium (Linux e Windows). Nenhum spike foi alterado.

### Divergência de pixel em relação à baseline Linux

Mesma região (`#smoke-root`, 480x320 px CSS), comparada por canal com tolerância 16/255. Pixels
diferentes (razão sobre 153 600 px), execução de 01:50Z; as anteriores ficaram entre 0,8% e 3,6%
nos mesmos estados (o Dialog de A React chegou a 4,5% numa execução com a janela fora de foco):

| Estado | A React | A Angular | B React | B Angular |
| --- | --- | --- | --- | --- |
| Dialog aberto | 1679 (1,1%) | 1679 (1,1%) | 2696 (1,8%) | 2696 (1,8%) |
| Input em foco | 2680 (1,7%) | 2680 (1,7%) | 5475 (3,6%) | 5475 (3,6%) |
| Input inválido | 1780 (1,2%) | 1780 (1,2%) | 4040 (2,6%) | 4040 (2,6%) |
| Tooltip visível | 1500 (1,0%) | 1500 (1,0%) | 2414 (1,6%) | 2414 (1,6%) |

Leitura: a geometria é idêntica (480x320 nos 16 pares, sem desvio de layout); a diferença está na
rasterização do texto (fontes do sistema Windows contra as do contêiner Linux) e no anti-aliasing,
vista por inspeção das imagens do Dialog. Esta comparação **é registro, não critério de aprovação**:
os snapshots em Linux complementam o smoke e não o substituem. As imagens do WebView2 ficam em
`spike/tauri-smoke/.results/` (ignorado pelo git) a cada execução.

### Limites do smoke

- Cobre Dialog, Input e Tooltip em um viewport de 480x320 com teclado; não cobre leitor de tela,
  alto contraste, zoom do sistema nem DPI diferente de 100% (a captura em pixels CSS esconde a
  escala).
- Não instala nem altera o WebView2: usa o runtime Evergreen já presente (`159.0.4402.78`). O perfil
  do WebView2 fica em `%LOCALAPPDATA%\dev.badgerds.spike.tauri-smoke`, fora do repositório.
- A porta de depuração do WebView2 só existe durante a execução e escuta em loopback.

## 3. Passada com NVDA: Dialog e foco (a preencher pelo autor)

**Não feita.** As caixas ficam vazias de propósito.

Preparação (uma vez):

1. Rode `node spike/tauri-smoke/run.mjs` para construir as variantes e o host (o smoke automático também
   roda; é esperado).
2. Anote a versão do NVDA, a do Windows e o WebView2 (`Edg/159.0.4402.78` no registro acima):
   NVDA `______`, Windows `______`, WebView2 `______`.
3. Ligue o NVDA. Abra cada variante com o comando da própria linha (a janela abre já com o Dialog
   montado).

Para cada variante, no Dialog (`dialog`):

- [ ] `Tab` até o botão "open" e `Enter`: o NVDA anuncia que um diálogo abriu (papel "diálogo" e,
  se existir, o nome).
- [ ] O foco entra no diálogo e o NVDA lê o botão "first".
- [ ] `Tab` percorre "first" e "last" e volta a "first", sem sair do diálogo.
- [ ] `Esc` fecha o diálogo e o NVDA volta a ler o botão "open" (foco no gatilho).
- [ ] Com o diálogo aberto, o conteúdo de fora não é lido (setas e `Tab` não chegam ao fundo).

| Variante | Comando | Aberto | Foco entra | Ciclo de `Tab` | `Esc` e retorno | Fundo isolado | Observação |
| --- | --- | --- | --- | --- | --- | --- | --- |
| A React | `spike\tauri-smoke\target\debug\badgerds-tauri-smoke.exe a-react dialog` | [ ] | [ ] | [ ] | [ ] | [ ] | |
| A Angular | `spike\tauri-smoke\target\debug\badgerds-tauri-smoke.exe a-angular dialog` | [ ] | [ ] | [ ] | [ ] | [ ] | |
| B React | `spike\tauri-smoke\target\debug\badgerds-tauri-smoke.exe b-react dialog` | [ ] | [ ] | [ ] | [ ] | [ ] | |
| B Angular | `spike\tauri-smoke\target\debug\badgerds-tauri-smoke.exe b-angular dialog` | [ ] | [ ] | [ ] | [ ] | [ ] | |

Foco no Input e no Tooltip (mesma janela, trocando o último argumento por `form` e `tooltip`):

| Variante | Input: o NVDA anuncia o campo ao receber foco | Tooltip: o NVDA lê "hint" ao focar "trigger" |
| --- | --- | --- |
| A React | [ ] | [ ] |
| A Angular | [ ] | [ ] |
| B React | [ ] | [ ] |
| B Angular | [ ] | [ ] |

Resultado para `decide(...)`, a preencher pelo autor: `screenReaderDialog` de A: `______`; de B:
`______`. Data: `______`.

## 4. Fluxos não aplicáveis na F0

Estes fluxos não existem na F0 e **não entram** na passada nem no smoke; ficam para a F3 (componentes
compostos), com a própria evidência:

- cartão de aprovação (operável só por teclado e anunciado por leitor de tela);
- troca de conta (anúncio em `aria-live` e confirmação com tarefa em andamento);
- kanban (alternativa ao arrastar por clique, toque e teclado).

## 5. Runtimes sem máquina (decisão do autor)

O WebView2 é o mínimo obrigatório e está coberto acima. Não há máquina para os outros dois alvos do
Tauri, e nenhum smoke foi feito neles:

| Runtime | Plataforma | Estado | Consequência pela regra pré-registrada |
| --- | --- | --- | --- |
| WKWebView | macOS | sem máquina, sem smoke | se o autor incluir no suporte, exige smoke próprio; sem resultado, conta como falha |
| WebKitGTK | Linux | sem máquina, sem smoke (o contêiner da seção 1 roda Chromium, não WebKitGTK) | idem |

**Decisão pendente do autor:** a lista única de `requiredRuntimes` para A e B (só WebView2, ou também
WKWebView e/ou WebKitGTK) e, se houver runtime adicional, de onde virá a máquina. Nada foi decidido
aqui.

## 6. Decisão do autor pendente: licenças de crates Rust

**Nada foi aceito.** O host Tauri do smoke (`spike/tauri-smoke`) puxa 222 crates de terceiros, e 5 delas
são MPL-2.0: `cssparser`, `cssparser-macros`, `dtoa-short`, `option-ext` e `selectors`.

- A allowlist de `corepack pnpm run licenses` (script `licenses` do `package.json` da raiz, que roda `scripts/check-licenses.mjs`; `pnpm licenses` sem `run` é outro comando, nativo do pnpm) cobre só o grafo do pnpm. **Não cobre
  crates Rust**; nenhum check do repositório nem do CI olha as licenças do `Cargo.lock`. A lista da
  seção 2 foi gerada à mão, por `cargo metadata`, nesta tarefa.
- A MPL-2.0 é copyleft em nível de arquivo e a obrigação nasce na **distribuição**: quem distribui o
  código-fonte ou o binário ("Executable Form") que contém arquivos cobertos pela MPL-2.0 precisa
  disponibilizar o código-fonte desses arquivos cobertos, com as modificações, sob a MPL-2.0, e manter os
  avisos de licença. Usar a crate sem modificação como dependência não impõe a licença ao restante do
  código. Sem distribuição (nenhum binário ou fonte sai da máquina de quem roda o smoke), a obrigação
  de disponibilizar o fonte não é acionada; se o host for distribuído um dia, passa a ser.
- O host é um spike de teste, licença MIT, `publish = false`, nunca publicado nem distribuído até
  aqui; o binário só roda na máquina de quem executa o smoke. Isso é um fato do estado atual, não uma
  aceitação: a decisão continua do autor.

Opções para o autor decidir:

1. **(a)** Aceitar MPL-2.0 para o host de teste, não publicado, e registrar a exceção (por escrito
   neste ADR) restrita a `spike/tauri-smoke`.
2. **(b)** Exigir um check de licenças de crates no CI com allowlist explícita (por exemplo
   `cargo deny` ou `cargo metadata` com a mesma regra SPDX do `check-licenses.mjs`), e então decidir se
   MPL-2.0 entra na allowlist.
3. **(c)** Trocar o host por outro sem crates MPL-2.0 (por exemplo, dirigir o WebView2 sem o Tauri).
   Isso muda o que o smoke prova (o Tauri é o runtime alvo do produto), por isso não foi feito.

Até a decisão, o smoke segue como evidência de comportamento e a questão de licença fica aberta.
