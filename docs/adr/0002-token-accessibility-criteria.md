# ADR-0002: critérios de acessibilidade dos tokens (daltonismo)

Status: pré-registrado em 2026-12-27 (Tarefa 15, F1), antes de o teste de daltonismo rodar uma única vez.
Os valores medidos e o resultado só entram nas seções "Resultado" e "Exceções" depois da primeira execução.
Nada nas seções de critério e método é decisão do autor: o limite abaixo é uma proposta do implementador.
Atualização de 2026-12-27: o autor decidiu sobre as exceções (seção "Decisão do autor", no fim).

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
3. A lista não é uma aceitação por si: a entrada nasceu marcada "pendente de decisão do autor". Em 2026-12-27 o
   autor a converteu em exceção aceita (seção "Decisão do autor").

## Resultado

Primeira execução do teste (`packages/tokens/test/color-blind.test.ts`), depois do commit deste ADR: dos 21
pares x 3 simulações (63 valores), **8 medições ficam abaixo de ΔE00 10**, em 5 pares. Nenhuma cor e nenhum
limite foi alterado.

O par azul e violeta foi verificado primeiro (acento `#0099ff` contra `account-switched` `#a78bfa`):
visão normal 23,59; protanopia **0,66**; deuteranopia **5,59**; tritanopia 21,18. Sob protanopia os dois ficam
praticamente iguais. A tabela completa de distâncias (visão normal e as três simulações, 21 pares) está no
relatório da Tarefa 15; o teste só a imprime com a variável de ambiente `COLORBLIND_TABLE=1` (por padrão não imprime nada).

Margens estreitas, ainda acima do limite: awaiting-approval/denied em tritanopia (10,87), denied/limit-reached
em deuteranopia (10,96) e limit-reached/done em deuteranopia (10,54).

## Exceções (known-below-threshold)

**Aceitas pelo autor em 2026-12-27, com as condições da seção "Decisão do autor"** (antes disso estavam
pendentes de decisão). São os pares que a primeira execução mostrou abaixo do limite, listados para o teste
não ficar vermelho sem esconder o achado. Valores de ΔE00 (4 casas):

| Par | Simulação | ΔE00 |
| --- | --- | --- |
| accent / account-switched | protanopia | 0,6561 |
| accent / account-switched | deuteranopia | 5,5946 |
| running / done | tritanopia | 2,9225 |
| awaiting-approval / limit-reached | protanopia | 5,4123 |
| awaiting-approval / limit-reached | deuteranopia | 3,0262 |
| awaiting-approval / limit-reached | tritanopia | 4,7059 |
| denied / limit-reached | tritanopia | 6,2054 |
| denied / done | deuteranopia | 6,8812 |

São 5 pares distintos e 8 medições: accent/account-switched (protanopia 0,66 e deuteranopia 5,59), running/done (tritanopia 2,92), awaiting-approval/limit-reached (protanopia 5,41, deuteranopia 3,03 e tritanopia 4,71), denied/limit-reached (tritanopia 6,21) e denied/done (deuteranopia 6,88).

As opções que se apresentaram ao autor eram corrigir a cor de algum desses estados (o que reabriria a matriz
de contraste da Tarefa 14), substituir o limite por outro com fonte, ou aceitar o par como exceção porque ícone e
rótulo (`agent-state.*`) carregam a distinção. O teste falha se qualquer valor acima mudar, se um par fora da lista
cair abaixo de 10, ou se um par da lista chegar a 10.

## Decisão do autor (2026-12-27, final para a F1)

O autor **aceita os 5 pares / 8 medições da lista `known-below-threshold` como exceções documentadas**. Nenhuma cor muda, o
limite 10 não muda e a matriz de contraste da Tarefa 14 não é reaberta. O texto acima (hipótese do limite sem
fonte, resultados da primeira execução e ordem dos commits) permanece como foi escrito; o que mudou é o estado da
lista, de pendente para aceita.

Condições registradas:

1. A distinção entre estados depende do **ícone e do rótulo próprios de cada estado** (`agent-state.*`), pois a
   cor não é o único meio (WCAG 1.4.1).
2. A fase de componentes (F2) deve **provar que isso foi renderizado**: glifo real distinto, com silhueta
   distinta; rótulo visível; e verificação sob protanopia, deuteranopia e tritanopia simuladas.
3. Os nomes dos glifos ainda são **placeholders**, pendentes de confirmação do autor.

A formulação anterior "6 pares" foi um erro de contagem; o conjunto aceito é o dos 5 pares / 8 medições listados acima.

## Anel de foco sobre preenchimento de estado: composição suportada (rodada de revisão 1, Tarefa 15)

A decisão do autor da F1 continua: o anel `focus.ring.on-state` (branco, 2px) nunca é interno e nunca é cortável.
O que sustenta isso é uma composição suportada no CSS empacotado (`dist/a11y.css`): o controle focável fica dentro
de `.bds-focus-room`, um invólucro transparente que reserva `--bds-focus-room` (deslocamento do foco + largura do
foco, 4px) em todos os lados. O vão mostra a superfície atrás do invólucro e o contorno cai dentro da caixa do
invólucro. O contrato suportado é exatamente este: o invólucro é a unidade que não pode ser cortada e o espaço reservado é o próprio preenchimento (padding) dele; um ancestral com `overflow: hidden` precisa ser pelo menos do tamanho do invólucro (para um controle de 80px, 88px). Um ancestral menor que o invólucro corta o anel e o vão, e nada no CSS impede isso. Fora dessa composição não há garantia. Os testes de
navegador (`forced-colors.test.ts`) provam a composição nas cinco superfícies com os seis preenchimentos de estado, sem preenchimento adicionado pela fixture, com um hospedeiro cortante exatamente do tamanho do invólucro (88 x 40), e detectam, com o mesmo predicado, um hospedeiro 2px menor, o controle sem o invólucro e o anel interno.

## Resultado da F2 (Tarefa 4)

A condição 2 da decisão do autor foi provada sobre o que é renderizado. O badge de estado (`StateBadge` no React,
`bds-state-badge` no Angular) mostra, para cada um dos seis estados, um glifo próprio (o ícone, decorativo), o rótulo
visível vindo da prop `label` e o preenchimento `color.state.*` com tinta `color.text.on-state`. Os testes
`packages/{react,angular}/test/state-badge.glyphs.browser.ts` rodam iguais nos dois pacotes, sobre o componente montado
pelo adaptador.

- **Silhueta.** Cada glifo, como renderizado no badge, é rasterizado em máscara preenchida de 64 x 64 (traço com
  alfa >= 50%, regiões fechadas preenchidas) e os 15 pares são comparados por IoU. O limite, **IoU <= 0,70**, foi fixado
  no teste antes da primeira execução e é uma **hipótese sem fonte**, como o ΔE00 10: se um par passar dele, o glifo é
  redesenhado, não o limite. Na primeira execução todos os pares ficaram abaixo, sem redesenho; o maior foi
  awaiting-approval/denied (0,42), seguido de denied/account-switched (0,33) e awaiting-approval/limit-reached (0,31);
  denied/limit-reached ficou em 0,24. A medida consegue falhar: os ícones `info` (círculo) e `error` (octógono), de
  contorno igual e detalhe interno diferente, dão 0,94.
- **Daltonismo.** Os pixels do badge renderizado são simulados com as mesmas matrizes de Machado et al. do teste dos
  tokens. Sob protanopia, deuteranopia e tritanopia, o glifo e o rótulo mantêm contraste de pelo menos 4,5:1 contra o
  preenchimento simulado (o menor é denied sob protanopia, cerca de 6,1:1), as silhuetas lidas dos pixels simulados
  (16 x 16) continuam abaixo de IoU 0,70 (maior 0,44) e os seis rótulos são distintos. Os preenchimentos lidos da tela
  são exatamente os valores dos tokens, e as distâncias entre eles (com uma amostra do acento renderizada ao lado)
  reproduzem os 5 pares / 8 medições aceitos acima, lidos da mesma lista do teste dos tokens, sem nenhum par novo
  abaixo de 10.

Pendente do autor: os nomes dos glifos (`state-running`, `state-awaiting-approval`, `state-denied`,
`state-limit-reached`, `state-done`, `state-account-switched`) continuam **provisórios**, e os desenhos podem mudar com
eles; os ids em `agent-state.*` dos tokens também seguem como placeholders.

### Atualização da revisão 1 (Tarefa 4)

Os números de silhueta e de contraste acima foram substituídos pelos desta subseção; o texto acima fica como registro
da primeira medida.

- **Medida de silhueta trocada.** A máscara preenchida só fechava regiões cercadas pelo traço, então um glifo aberto
  (arco, seta, check) valia só pelo próprio traço, e a IoU media coincidência de pixels, não forma. A silhueta agora é a
  **envoltória convexa** da tinta renderizada, alinhada pelo centroide antes da IoU: o glifo aberto conta pela área que
  abrange e a posição não entra na comparação. A medida não tem parâmetro (nenhum raio ou tolerância a escolher). O
  limite continua **IoU <= 0,70**, a mesma hipótese sem fonte, sem ajuste. A medida falha onde deve: o mesmo glifo aberto
  deslocado 2 unidades dá 0,95; `state-done` contra o `check` genérico, dois traços abertos parecidos, dá 0,82; círculo
  contra octógono dá 0,95.
- **Redesenho.** Com a medida nova, os glifos anteriores tinham quatro pares acima de 0,70: running/account-switched
  0,88, running/denied 0,76, denied/account-switched 0,75 e limit-reached/account-switched 0,72 (running/limit-reached
  ficou em 0,70). O limite não mudou; os glifos mudaram: running virou um triângulo de "play", account-switched uma
  seta horizontal com ponta nas duas extremidades e a ampulheta ficou mais estreita. Depois disso o maior par é
  denied/limit-reached, 0,63; todos os outros ficam entre 0,32 e 0,57. A verificação sobre os pixels simulados em 16 x 16
  passou a ser declarada só como checagem de sanidade (maior 0,65); a evidência de daltonismo é o contraste e o ΔE00.
- **Contraste medido na região do rótulo.** A tinta antes vinha do pixel mais escuro do badge inteiro, que o glifo
  sozinho já fornecia. Agora o rótulo é medido no recorte da sua própria caixa (e o glifo no da dele): sob as três
  simulações, a tinta do rótulo contra o preenchimento fica em pelo menos 4,5:1 (o menor é denied sob protanopia, cerca
  de 6,1:1). Um teste esconde só o rótulo (`opacity: 0` ou `color: transparent`) e a prova do rótulo falha, enquanto a
  do glifo continua passando. A conclusão de que o rótulo continua legível sob as simulações se apoia nessa medida.
- **O que a prova cobre.** A prova cobre os glifos `state-*` do ícone, como renderizados no badge, e as cores
  `color.state.*` dos tokens. Ela **não** cobre os ids `agent-state.*.icon` dos tokens, que seguem placeholders
  (`spinner`, `hourglass`, `octagon-x`, `gauge`, `check-circle`, `arrow-left-right`) e que o badge não lê. Quatro
  desenhos diferem desses ids: denied é um círculo cortado (não um octógono), limit-reached é uma seta sob um teto (não
  um medidor), done é um check sem círculo e, depois do redesenho, running é um triângulo de "play" (não um spinner). Alinhar nomes e desenhos entre o ícone e os tokens é item pendente do autor.
- **Rótulos são obrigação do consumidor.** O rótulo é texto livre da prop `label`. Dar a cada estado um rótulo visível,
  não vazio e distinto dos demais (denied e limit-reached sobretudo) é obrigação do consumidor, registrada no contrato;
  o badge não tem como verificá-la. A afirmação de que denied e limit-reached nunca compartilham rótulo vale sob essa
  obrigação; a de que nunca compartilham glifo vale sempre.
