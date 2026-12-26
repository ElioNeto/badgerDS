# Architecture

This page summarizes the design. It reflects decisions taken so far and marks what is still open.

## Layers

- **Tokens.** Three layers: primitive, semantic and component. The format is DTCG, built with
  Style Dictionary, producing CSS custom properties, JSON and types. Names are semantic and never
  based on the value. The first theme is dark; the structure allows a light theme to be added
  without rework.
- **Components.** Primitives first (button, input, select, checkbox, tabs, tooltip, dialog and
  similar), then composites for agent-orchestration tools: session list, transcript, account chip,
  approval card, diff, live terminal, kanban and agent state indicator.
- **Documentation.** Storybook, a guide per framework and a tokens guide, planned for phase F4.

## Delivery for React and Angular

How React and Angular are delivered is not decided. Phase F0 decides it by measurement, with rules
fixed before the spike starts. Two approaches are compared:

- **Approach A: tokens, Web Components and wrappers.** One implementation per component, written
  with Lit or Stencil, with thin wrappers for React and for Angular. Maintenance is smaller in the
  long run. Points to measure: form participation and Angular form integration, server rendering
  and hydration (outside the initial contract; including it depends on a decision by the
  project owner), accessibility across shadow roots, and differences between the WebView engines
  of the desktop targets.
- **Approach B: two native libraries.** A React library and an Angular library that share tokens,
  component contracts and tests. Each has idiomatic ergonomics and accessibility. The cost is
  roughly double the implementation, tests and documentation, and a risk of drift between the two.

The spike builds Button, Input, Dialog and Tooltip in both approaches, installs them as packages
in clean React and Angular projects, and measures initial bundle weight and the cost of adaptation
per framework. The decision rule, the order of the metrics and the way variation is measured are
recorded before any number is collected. No approach is preferred on this page.

## Trust boundary of the composite components

The approval, transcript, diff and terminal components present data and emit events. Authorization
stays with the consuming application, which must revalidate the actor, the request and the
authoritative state before acting. All received content is treated as data, never as markup or
instruction.
