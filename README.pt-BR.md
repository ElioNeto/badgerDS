# badgerDS

Um design system dark-first para React e Angular, feito para interfaces de orquestração de
agentes.

[Read in English](README.md)

Site de documentação: <https://elioneto.github.io/badgerDS/>. Exemplos dos componentes, React e
Angular lado a lado: <https://elioneto.github.io/badgerDS/storybook/>.

## Status

Pré-alfa. O repositório está em construção: a fase F0 (decisão de entrega) e a fase F1 (tokens)
estão em andamento. Nada foi publicado no npm ainda. O nome planejado do pacote é
`@teamcode/badgerds`. Não há cronograma de lançamento.

## Objetivos

- Um conjunto de tokens e componentes com aparência única, dark primeiro, utilizável em React e em
  Angular.
- Componentes para ferramentas de orquestração de agentes: lista de sessões, transcrição, chip de
  conta, cartão de aprovação, diff, terminal ao vivo, kanban e indicador de estado do agente.
- Acessibilidade com meta WCAG 2.2 AA, verificada por testes automáticos e por passadas manuais com
  leitores de tela.
- Segurança da cadeia de suprimentos como objetivo de primeira classe: dependências travadas,
  auditorias, verificação de licenças e proveniência verificável na publicação.

Como React e Angular são entregues (Web Components compartilhados com wrappers, ou duas bibliotecas
nativas) está sendo decidido por medição na fase F0.

## Pacotes planejados

Estes pacotes são planejados, não publicados, e podem mudar com a decisão da fase F0:

- `tokens`: design tokens (formato DTCG, gerados com Style Dictionary).
- `core`: implementação compartilhada dos componentes, só se a abordagem de Web Components for
  escolhida.
- `react`: componentes React.
- `angular`: componentes Angular.
- `docs`: Storybook e guias.

## Princípios

- **Acessibilidade.** O estado de um agente nunca é comunicado só por cor. Foco visível, operação
  por teclado, tamanho mínimo de alvo e alternativas ao arrastar são requisitos, não extras.
- **Tokens.** Tokens são a única origem de cor, tipografia e espaçamento. Os nomes são semânticos,
  nunca pelo valor. Um auxiliar de contraste (razão WCAG com composição alfa) e seus testes já
  existem; a validação por par dos tokens publicados é planejada.
- **Segurança.** O conteúdo recebido pelos componentes (transcrições, diffs, saída de terminal) é
  tratado como dado, não como marcação. Já em vigor: lockfile com instalação congelada, verificação
  de licenças, hooks locais de identidade de commit, varredura de segredos (gitleaks) e de termos
  proibidos, e testes locais incluindo um auxiliar de contraste. Planejado, ainda não ativo:
  workflow de release com proveniência, validação remota no CI após o bootstrap, validação de
  contraste dos tokens publicados e publicação.

## Desenvolvimento

Requisitos: a versão do Node indicada em `.nvmrc` e o gitleaks no PATH (os testes dos hooks e o
hook de pre-push o chamam; o CI fixa a 8.30.1). O pnpm não é presumido no PATH; execute-o pelo
Corepack.

```sh
corepack pnpm install --frozen-lockfile
node scripts/install-hooks.mjs
corepack pnpm test
corepack pnpm typecheck
corepack pnpm lint
```

Leia [CONTRIBUTING.md](CONTRIBUTING.md) antes de abrir uma issue ou um pull request.

## Documentação

- Design: [docs/superpowers/specs/2026-12-26-badgerds-design.md](docs/superpowers/specs/2026-12-26-badgerds-design.md)
- Registros de decisão de arquitetura: [docs/adr/](docs/adr/)

O documento de design e os ADRs estão, por ora, escritos em português.

## Segurança

Relate vulnerabilidades de forma privada, como descrito em [SECURITY.md](SECURITY.md). Não abra
issue pública para uma vulnerabilidade.

## Licença

[MIT](LICENSE)
