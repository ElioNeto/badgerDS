// TypeScript consumer: reads the emitted JSON and the emitted declarations.
import tokens from '../dist/tokens.json' with { type: 'json' };
import type * as Declared from '../dist/tokens.d.ts';

/** Literal types come from the emitted declarations, values from the emitted JSON. */
export type BackdropColorLiteral = typeof Declared.DialogBackdropColor;
export type PaddingLiteral = typeof Declared.DialogPadding;

export function dialogStyle(): { background: string; padding: string } {
  return { background: tokens.dialog.backdrop.color, padding: tokens.dialog.padding };
}
