# ADR-0003: aceite da F1 (tokens e temas)

Status: aceita pelo autor em 2026-12-27. Este documento é um registro de acompanhamento: ele não
altera o objeto aceito (o pacote `@teamcode/badgerds-tokens` e o que o cerca no SHA abaixo).

## Objeto aceito

- SHA de `main`: `5f412ddc71fbe3a181af8b195f088146a6d32233`.
- Repositório público `ElioNeto/badgerDS`. A F1 chegou a `main` pelos pull requests #3 (tokens), #4
  (contraste), #5 (lint e acessibilidade) e #7 (documentação), com os pull requests #1 (arquivos
  da comunidade e site), #2 (correção dos testes no Linux), #6 (evidências externas) e #8
  (integridade do CI e do site) em torno deles; os pull requests #9 a #13 tratam das guardas de CI
  (ver "Risco residual aceito").
- Pacote: `@teamcode/badgerds-tokens`, `private: true`, versão `0.0.0`. Nada foi publicado no npm.
- Conteúdo da F1: tokens DTCG em três camadas, build determinístico com oráculo de saída
  (`dist/tokens.css`, `dist/tokens.json`, `dist/tokens.d.ts`, `dist/a11y.css`), matriz de contraste
  de 112 pares, lint de cor literal, CSS empacotado de foco, movimento reduzido e forced-colors,
  critério de daltonismo (ADR-0002), README e changeset inicial.

## Evidências no SHA aceito

Coletadas em um clone limpo, destacado nesse SHA, sem alterações locais:

- `corepack pnpm install --frozen-lockfile`: código 0.
- `corepack pnpm run lint` (com actionlint obrigatório), `typecheck` e `licenses`: código 0.
- `corepack pnpm run test`: código 0 na primeira execução (43 arquivos, 676 testes passados, 10
  pulados, incluindo os suites de navegador).
- `corepack pnpm audit --audit-level high`: sem achados na raiz e no site.
- Build do pacote de tokens duas vezes: os quatro arquivos, sem caracteres CR, com o mesmo digest
  do manifesto (`8f7ebcc42825ca378414a47391d60706b379255e82853e04b12f482aca05618b`).
- `node scripts/check-changesets.mjs`: ok. `node scripts/check-identity.mjs 8e43e3a..5f412dd`: 74
  commits, 0 rejeitados. Varredura de termos sobre o mesmo intervalo: `PASS`.
- Busca textual por caminhos absolutos, e-mails pessoais, linhas de coautoria e padrões de segredo
  na árvore do SHA: um falso positivo (a URL `api.github.com/users/...` citada no ADR-0001).
- GitHub, no mesmo SHA: o workflow `ci` do push concluiu com sucesso nos 13 jobs
  (`lint`, `typecheck`, `test`, `visual`, `audit`, `osv`, `licenses`, `gitleaks`, `identity`,
  `changesets`, `tokens` nos dois sistemas operacionais e `tokens-compare`), e o workflow `terms`
  manual sobre o SHA completo concluiu com sucesso.
- Proteção de `main` em vigor: pull request obrigatório, 13 checks obrigatórios, administradores
  incluídos, sem force push e sem exclusão da branch. Secret scanning e push protection ligados.

## Pareceres independentes

Cada tarefa da F1 passou por revisão independente do Codex em leitura e, na paleta e nos estados,
também por um Claude de maior capacidade. A revisão de segurança e de cadeia de suprimentos do SHA
congelado foi feita por dois agentes (Codex e Claude de maior capacidade), em leitura. Nenhum dos
dois encontrou achado Critical. Os achados Important foram tratados como segue:

- Corrigidos: comparação de manifestos por nome exato de artefato, cobertura do grafo de
  dependências do site no `audit` e no OSV (com a correção do `vite` do site), lista de checks
  obrigatórios do ADR, secret scanning e push protection, escopo do segredo `TERMS_LIST` a um
  environment restrito à `main`, saída pública da varredura de termos reduzida a `PASS` ou `FAIL`.
- Estacionados com justificativa (registrados em ADR-0001 e nos relatórios): o build seguir links no
  diretório de saída e a leitura de arquivos pelo lint e pelo `check-changesets` fora da árvore.
  Ambos exigem que alguém plante um link na máquina do mantenedor, fora do modelo de ameaça
  (erro acidental em um repositório de um só mantenedor).
- O lint de cor literal é um guarda de melhor esforço contra cor fixa acidental; seus limites
  conhecidos ficam no topo do módulo, e a F2 deve rodá-lo sobre os primeiros componentes reais.

## Decisões do autor registradas na F1

- O anel de foco de estado (`focus.ring.on-state`) continua branco, medido contra a superfície
  adjacente pelo vão de 2 px, nunca inset e nunca recortável; a relação contra o preenchimento de
  estado é informativa.
- `color.text.on-state` (preto) foi criado, com os pares de texto e de ícone dos estados.
- Cinco pares de cores de estado (oito medições) abaixo de ΔE00 10 sob simulação de daltonismo foram
  aceitos como exceções documentadas, condicionadas a ícone e rótulo próprios por estado e à prova
  renderizada na F2 (ADR-0002). Os nomes dos glifos dos estados continuam provisórios, à espera de
  confirmação do autor.

## Risco residual aceito

Um pull request pode editar o `ci.yml` e neutralizar os jobs `identity` e `gitleaks` do próprio
evento. A correção prevista (workflow com `pull_request_target`) foi implementada e testada, mas
nenhum workflow com esse gatilho inicia neste repositório (`startup_failure` com zero jobs, até para
uma sonda mínima de um job), por uma causa que a API não mostra e que não foi identificada. O
`guards.yml` foi removido e o projeto ficou registrado no ADR-0001. A mitigação é humana: só o dono
autoriza mudanças em `.github/workflows/**` e nos scripts das guardas, e um agente nunca faz merge
de pull request que as altere sem mensagem explícita do dono. O autor aceitou este risco com o aceite
da F1.

## Pendências que atravessam a F1

- Decisão entre as abordagens A e B (ADR-0001): o resultado oficial de `decide` é
  `author` / `none-eligible` porque a evidência manual não existe, e o autor declarou que não fará a
  passada com NVDA. A escolha é do autor.
- Licença MPL-2.0 de cinco crates transitivas do host Tauri do spike (decisão do autor, nada
  aceito).
- Posse do escopo `@teamcode` no npm e credencial do primeiro publish (depende da recuperação da
  conta npm pelo autor). Nada será publicado sem trusted publishing ou token efêmero decidido pelo
  autor.
- Causa do `startup_failure` de `pull_request_target` (a página da execução no GitHub mostra o
  motivo).
- Barreira de promoção para `main`: o SHA exato vale para branches e tags, mas um merge por pull
  request gera um commit novo com a mesma árvore; a evidência de `main` deve se vincular ao hash da
  árvore e ao SHA varrido na cabeça do pull request (ADR-0001, "Evidências externas").
- Condições obrigatórias antes de abrir o repositório que ainda não têm evidência: varredura dos
  artefatos exatos (tarball do npm e build do Storybook), controles de release e a consulta repetida
  do histórico antigo depois da abertura.
- Site de documentação: construído e determinístico, mas não publicado; o deploy do Pages continua
  desligado.

## O que a F2 herda

Os tokens, o build com oráculo, o CSS empacotado, a matriz de contraste e o lint. A F2 depende do
aceite da F1 (este documento) e precisa respeitar a regra de que nenhum componente use cor fora dos
tokens, rodar o lint sobre os primeiros componentes reais e provar, renderizados, os ícones e
rótulos dos estados.
