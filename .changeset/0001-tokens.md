---
"@teamcode/badgerds-tokens": minor
---

Initial tokens package (pre-alpha, private, not published). Design tokens in DTCG 2025.10 with three layers (primitive, semantic, component), a dark default theme scope, focus tokens, and a Style Dictionary 5.8.1 build that writes `dist/tokens.css`, `dist/tokens.json`, `dist/tokens.d.ts` and `dist/a11y.css` (focus ring, reduced motion and forced colors support) deterministically, with an output check that compares the exact text of all four files and a refusal to build into a directory that holds other files. Includes the schema, duplicate-key and metadata-policy validation, the generated contrast table, the color-vision criterion with its accepted exceptions (ADR-0002), a literal-color lint (best effort), and an `exports` map limited to `./build`, the four `dist` files and `./package.json`.
