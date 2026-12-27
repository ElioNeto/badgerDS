# Accessibility

The target is WCAG 2.2 level AA. These are requirements of the project, not extras. The library
is pre-alpha, so this page states goals and the method used to check them, not conformance.

## Requirements

- **Contrast.** At least 4.5:1 for text and 3:1 for user-interface components and focus
  indicators. A contrast helper and its tests exist today. Validating every declared pair of the
  published tokens, using the real pair of each state, is a planned requirement.
- **Focus.** A visible focus indicator of 2px, stricter than the WCAG minimum, that is not
  obscured by other content.
- **State beyond color.** The state of an agent is never conveyed by color alone. Each state has a
  color, an icon with a distinct shape and a text label.
- **Keyboard.** Every component is fully operable by keyboard, following the WAI-ARIA Authoring
  Practices patterns.
- **Target size and dragging.** Targets are at least 24px, and every drag interaction has an
  alternative that works by click, touch and keyboard.
- **Reduced motion.** Animation and transitions respect `prefers-reduced-motion`.
- **Forced colors.** Components stay usable when `forced-colors` is active.

## How it is checked

- In place today: a contrast helper with a local test that computes the WCAG ratio of a color
  pair.
- Planned: automated axe-core checks in CI, and a contrast test over every declared token pair.
  Zero axe violations will be a partial check, not proof of conformance.
- Planned: a human screen-reader pass at each phase, with NVDA on Windows and VoiceOver on macOS, with
  recorded evidence for the critical flows (approval, account switch and kanban). Automated tools
  and agents do not replace this pass.

## This site

The documentation site uses a temporary palette until the tokens are published. A private tokens
package manifest exists in the repository (`packages/tokens`); nothing is published. The site's
text and focus colors are checked against the same contrast thresholds with the helper.
