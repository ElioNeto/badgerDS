# Roadmap

Phases are ordered, and there is no release schedule. Each phase has acceptance criteria that must
pass before it is considered done.

| Phase | Focus | Status |
| --- | --- | --- |
| F0 | Delivery decision by measurement (approach A or B) | In progress |
| F1 | Tokens and themes | In progress |
| F2 | Primitives | Not started |
| F3 | Orchestration composites | Not started |
| F4 | Documentation and Storybook | Not started |
| F5 | First 0.x publication | Not started |

## F0: decision by measurement

A short spike with Button, Input, Dialog and Tooltip in both delivery approaches, with decision
rules fixed before it starts. Output: an architecture decision record with a table of numbers,
reviewed independently.

## F1: tokens and themes

The `tokens` package with a dark theme, in three layers (primitive, semantic, component). Output:
CSS custom properties, JSON and types. Acceptance: a test computes the contrast of all declared
pairs and fails below 4.5:1 for text and 3:1 for UI and focus, a lint forbids raw hex values
outside tokens, and `prefers-reduced-motion` and `forced-colors` are respected.

## F2: primitives

Button, input, select and combobox, checkbox, radio and switch, tabs, tooltip, dialog, toast, table,
menu, state badge, icon, skeleton and banner. Acceptance per component: a story with all states,
zero axe violations, complete keyboard support, a 2px visible focus, a visual snapshot, and working
use in React and Angular.

## F3: orchestration composites

Session list, transcript, account chip, approval card, diff, live terminal, kanban and agent state
indicator, each with a data contract and states for loading, empty, error and limit.

## F4: documentation

Storybook, a guide per framework, a tokens guide, an accessibility page and a changelog. Storybook
is published only after the history is sanitized and the built output is scanned.

## F5: publication

First 0.x release with install checks in clean React and Angular projects, verifiable provenance and
an attached SBOM.
