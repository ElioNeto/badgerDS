# ADR-0004: decisão da abordagem B (implementação nativa em React e em Angular)

Status: decidida pelo autor em 2026-12-28. Este registro não altera as regras pré-registradas do
[ADR-0001](0001-delivery-architecture.md) nem os resultados da medição: ele registra a decisão
que o ADR-0001 reservou ao autor.

## Decisão

O design system usa a **abordagem B**: os componentes são implementados de forma nativa em React e
em Angular, cada um no estilo idiomático do seu framework. Os tokens (`@teamcode/badgerds-tokens`)
continuam sendo a fonte compartilhada de cores, espaçamentos e demais valores de design. A
abordagem A (núcleo em Lit com wrappers) fica descartada para a F2.

## Por que o autor decide

A medição oficial resultou em `lighter-adaptation-heavier-weight`: a regra pré-registrada manda
esse desfecho ao autor. Os números do ADR-0001 (soma por entry point, Brotli q11):

| | A (Lit + wrappers) | B (nativa) |
|---|---|---|
| Peso | 60.930 B | 12.755 B |
| Adaptação por framework | 600 linhas, 19 arquivos | 1.078 linhas, 26 arquivos |
| Cenários (4 consumidores × 9) | 18/18 em cada | 18/18 em cada |

O resultado oficial de `decide()` permanece `author` / `none-eligible`, porque a evidência manual
(WebView2 e NVDA) não existe. A decisão do autor fecha esse ponto para a F2 e não substitui a
evidência: a ausência da passada com leitor de tela continua registrada em
[0001-manual-evidence.md](0001-manual-evidence.md).

Motivos considerados: o escopo é de dois frameworks, o pacote consumido fica menor, e não há camada
de Web Components entre o código e o React ou o Angular.

## Regra de manutenção: toda mudança de componente atualiza os dois

Como há duas implementações, **toda mudança em um componente é feita nas duas, no mesmo pull
request**:

1. Alterar um componente (comportamento, API pública, estados, acessibilidade, estilo) exige a
   mudança correspondente na versão React e na versão Angular, com testes nas duas.
2. A API pública (nomes de props e inputs, eventos e outputs, valores aceitos) é a mesma nos dois
   frameworks, salvo a convenção idiomática de cada um (por exemplo `onChange` em React e
   `(changed)` em Angular), documentada na página do componente.
3. Um pull request que altera só um dos dois é recusado, a menos que descreva por que o outro não
   se aplica (por exemplo, correção de um defeito específico de um framework).
4. Valores de design vêm sempre dos tokens; nenhum componente define cor literal.
5. O changeset do pacote afetado cita os dois pacotes quando a mudança é de comportamento.

Para a F2, cada componente nasce com as duas implementações e com um teste de paridade que exercita
os mesmos cenários nos dois frameworks.

## Consequências

- Custo: duas implementações a manter e a manter equivalentes. A paridade é a disciplina
  principal e vai para o checklist de revisão.
- Ganho: pacotes menores e integração natural com formulários, SSR e ferramentas de cada
  framework.
- Se o projeto passar a suportar outros frameworks ou HTML puro, esta decisão é revista em um novo
  ADR.

## Pendências que continuam do autor

- Decisão sobre as crates em MPL-2.0 (opções a, b ou c do ADR-0001).
- Empacotamento além de `@teamcode/badgerds` (item 6 das regras): os pacotes por framework
  seguem o que o autor decidir.
- Nomes de glifo dos estados de agente (provisórios).
