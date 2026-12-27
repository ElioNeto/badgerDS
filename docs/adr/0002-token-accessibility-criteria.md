# ADR-0002: critérios de acessibilidade dos tokens (daltonismo)

Status: pré-registrado em 2026-12-27 (Tarefa 15, F1), antes de o teste de daltonismo rodar uma única vez.
Os valores medidos e o resultado só entram nas seções "Resultado" e "Exceções" depois da primeira execução.
Nada neste documento é decisão do autor: o limite abaixo é uma proposta do implementador.

## Critério

As cores de estado do agente (`color.state.*`: running, awaiting-approval, denied, limit-reached, done,
account-switched) e o acento (`color.accent.default`) devem continuar distinguíveis entre si para quem tem
protanopia, deuteranopia ou tritanopia.

- **Conjunto de pares:** as 7 cores (6 estados e o acento), todos os pares não ordenados: 21 pares.
  O par azul e violeta (`color.accent.default` `#0099ff` contra `color.state.account-switched` `#a78bfa`)
  é verificado e relatado primeiro; depois os pares entre estados.
- **Medida:** distância CIEDE2000 (ΔE00) entre as duas cores já simuladas, em cada uma das três simulações.
- **Limite mínimo proposto: ΔE00 >= 10.** É uma hipótese inicial **sem fonte**: não foi derivada de norma
  nem de estudo citado. Serve para tornar o critério reproduzível e falsificável; o autor pode substituí-lo
  por outro valor com fonte. O implementador não o afrouxa para fazer um par passar.
- **Limite do critério:** a distinção por cor não é o único sinal. Cada estado tem ícone e rótulo próprios
  (`agent-state.*`, teste da Tarefa 14); o critério mede só a parte de cor, e um par abaixo do limite não
  quebra WCAG 1.4.1 por si, mas perde a redundância de cor.

## Método de simulação

- Matrizes de Machado, Oliveira e Fernandes, "A Physiologically-based Model for Simulation of Color Vision
  Deficiency", IEEE Transactions on Visualization and Computer Graphics 15(6), 2009, severidade 1.0, uma
  matriz 3x3 por tipo de deficiência (protanopia, deuteranopia, tritanopia).
- Aplicadas em **RGB linear** (sRGB decodificado com a função de transferência inversa do sRGB), com o
  resultado limitado a [0, 1], e depois recodificado para sRGB.
- A distância é calculada em CIELAB (D65, `#rrggbb` -> XYZ -> Lab) com CIEDE2000 (Sharma, Wu e Dalal, 2005,
  com os pares de teste publicados nesse artigo conferidos no teste).
- A visão normal (sem simulação) entra no relatório só como informação, sem limite.

## Como ler o resultado

1. Todo par e simulação com ΔE00 >= 10: conforme.
2. Par abaixo do limite em qualquer simulação: **não** se muda a cor nem o limite. O par e o valor vão ao
   autor como decisão. Enquanto a decisão não chega, o par entra na lista `known-below-threshold` abaixo,
   com o valor medido, e o teste:
   - falha se o valor de um par listado mudar (tolerância de 0,01 de ΔE00);
   - falha se um par que não está na lista cair abaixo do limite;
   - falha se um par listado subir ao limite ou acima (lista obsoleta).
3. A lista não é uma aceitação: a entrada está marcada "pendente de decisão do autor" e só o autor a retira
   (corrigindo a cor) ou a converte em exceção aceita (com motivo e fonte).

## Resultado

Pendente da primeira execução do teste.

## Exceções (known-below-threshold)

Pendente da primeira execução do teste. Qualquer entrada abaixo é **pendente de decisão do autor**.
