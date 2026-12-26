# ADR-0000: regras do piloto Claude x Codex

Status: pré-registrado em 2026-12-26, antes de qualquer agente rodar. A seção "Resultado" só é preenchida depois.

## Objetivo

Comparar o Claude Sonnet e o Codex numa tarefa equivalente e de função pura, para informar (não decidir)
a divisão de agentes da construção. O piloto não sustenta generalizar para tarefas de framework.

## Tarefa

Implementar `contrastRatio(fg, bg)` e `relativeLuminance(rgb)` em `packages/tokens/src/contrast.ts`, de modo
que `packages/tokens/test/contrast.test.ts` passe. A base, o teste e a fixture são idênticos para os dois
agentes e estão congelados no commit que contém este documento (SHA comum).

Contrato (idêntico para os dois): `contrastRatio(fg: string, bg: string): number` aceita `#rrggbb` e
`rgba(r,g,b,a)` em `fg`; `bg` deve ser `#rrggbb` opaco; compõe o alfa em sRGB sobre `bg` antes de
linearizar; a razão é `(L_clara + 0,05) / (L_escura + 0,05)`; entrada malformada lança erro.
`relativeLuminance(rgb: [number, number, number]): number`.

## Execução

- Cada agente trabalha em worktree própria derivada do SHA comum, sem ver a do outro.
- Os dois recebem o mesmo texto de tarefa.
- Nenhum push.

## Métricas

Passou na 1ª rodada (sim ou não); número de tentativas; tempo; versão e modelo; cota ou tokens
consumidos (quando observáveis); linhas do diff; retrabalho; correções pedidas pela revisão.

## Revisão

Um terceiro agente independente, que não é nenhum dos dois autores, revisa os dois diffs anonimizados
(rotulados X e Y, em ordem sorteada), sem saber quem os escreveu. A revisão classifica os achados em
Critical, Important e Minor.

## Regra de vitória

Vence quem passar o teste com menos retrabalho apontado pela revisão cega (menos achados Critical e
Important). Em empate de retrabalho, vence quem consumiu menos tempo e cota. Qualquer empate
remanescente vai ao autor. O resultado informa a tabela de agentes e modelos do plano, que continua
provisória.

## Resultado

Executado em 2026-12-26, a partir do SHA comum `b5062ff`, uma worktree por agente.

| Métrica | Claude Sonnet | Codex (modelo `gpt-6.2-sol`, esforço alto) |
|---|---|---|
| Passou o teste congelado (6/6) | sim | sim |
| Passou na 1ª rodada de implementação | sim | sim |
| Tentativas de rodar o teste | 2 (o vermelho inicial rodou em paralelo com a criação do arquivo, portanto não foi um vermelho isolado) | 2 (vermelho isolado, depois verde) |
| Tempo | cerca de 31 s | cerca de 1 min 30 s a 2 min (medido pelo relógio entre o despacho e o fim; sem duração exata) |
| Tokens ou cota | 65,6 mil tokens | não observável |
| Linhas de `contrast.ts` | 36 | 50 |
| Verificação extra | nenhuma | `tsc` estrito |

Revisão cega por um terceiro agente (Claude de maior capacidade), diffs anonimizados e sorteados. A
revisão encontrou 0 Critical e 0 Important nos dois, 6 Minor em um e 5 Minor no outro; o mapeamento só foi
aberto depois. Diferenças relevantes apontadas: o limiar de linearização `0.03928` (Claude) contra
`0.04045` (Codex, o valor padrão do sRGB), com efeito máximo de cerca de 1,5e-5 na razão e sem efeito em
canais inteiros; o código do Claude não compila com `--noUncheckedIndexedAccess`, que o repositório não
usa; o Codex aceita `RGBA(` em maiúsculas e mensagens de erro menos precisas na ramificação hexadecimal.

**Aplicação da regra pré-registrada.** Retrabalho (Critical e Important): empate, 0 a 0. Desempate por
tempo e cota: o Claude Sonnet foi mais rápido; a cota do Codex não é observável, então o desempate se
apoia só no tempo. Vencedor pela regra: **Claude Sonnet**. Integrada a sua implementação (commit
`feat(tokens): add contrastRatio`).

**Limites do piloto.** Tarefa de função pura e pequena, uma amostra por agente. Não sustenta generalizar
para tarefas de framework. A tabela de agentes do plano continua provisória e não muda por este
resultado. Pendência menor registrada no ledger: alinhar o limiar para `0.04045`, se o autor preferir.
