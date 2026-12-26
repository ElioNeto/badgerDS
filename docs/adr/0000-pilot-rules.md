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

(a preencher depois do piloto)
