import { ChangeDetectionStrategy, Component, ViewEncapsulation, booleanAttribute, input } from '@angular/core';
import { BdsIcon } from '../icon/icon.component';

export type ButtonVariant = 'primary' | 'secondary';
export type ButtonSize = 'sm' | 'md';
export type ButtonType = 'button' | 'submit' | 'reset';

/**
 * A native button inside `.bds-focus-room`. Click, Enter and Space activate it (APG Button pattern); listen with
 * `(click)` on `<bds-button>`, the native click bubbling from the inner button. While `loading` that click stops at the
 * inner button and its default (a form submit) is prevented. The host has `display: contents`, so the button lays out
 * exactly as the React `<Button>` does.
 */
@Component({
  selector: 'bds-button',
  imports: [BdsIcon],
  changeDetection: ChangeDetectionStrategy.OnPush,
  // button.css is shared word for word with the React package, so it is global (class selectors), not emulated.
  encapsulation: ViewEncapsulation.None,
  styleUrl: './button.css',
  host: { style: 'display: contents' },
  template: `<span class="bds-focus-room" (click)="ignoreRoomClick($event)"><button
    [attr.type]="type()"
    [attr.class]="'bds-button bds-button--' + variant() + ' bds-button--' + size() + ' bds-focus'"
    [disabled]="disabled()"
    [attr.aria-busy]="loading() ? 'true' : null"
    (click)="swallowWhileLoading($event)"
  >@if (loading()) {<span class="bds-button__spinner bds-spin"><bds-icon name="state-running" size="sm" /></span>}<span class="bds-button__label">{{ label() }}</span></button></span>`,
})
export class BdsButton {
  /** Visible label and accessible name. The button has no built-in text. */
  readonly label = input.required<string>();
  /** Visual emphasis, from the tokens. Default `primary`. */
  readonly variant = input<ButtonVariant>('primary');
  /** Minimum size: sm 24px, md 32px. Default `md`. */
  readonly size = input<ButtonSize>('md');
  /** Native disabled: out of the tab order, no activation, not a form submitter. */
  readonly disabled = input(false, { transform: booleanAttribute });
  /** Busy: aria-busy="true", stays focusable with its label, and activation (click, Enter, Space, submit) is swallowed. */
  readonly loading = input(false, { transform: booleanAttribute });
  /** Native type. Default `button`, so the button never submits a form by accident. */
  readonly type = input<ButtonType>('button');

  protected ignoreRoomClick(event: Event): void {
    if (this.disabled() || event.target === event.currentTarget) event.stopPropagation();
  }

  protected swallowWhileLoading(event: Event): void {
    if (!this.loading()) return;
    event.preventDefault();
    event.stopImmediatePropagation();
  }
}
