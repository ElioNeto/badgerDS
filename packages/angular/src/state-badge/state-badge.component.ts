import { ChangeDetectionStrategy, Component, ViewEncapsulation, computed, input } from '@angular/core';
import { BdsIcon } from '../icon/icon.component';
import { STATE_ICON_NAMES } from '../icon/glyphs';

/** The state of an agent; each has its own glyph and state color. */
export type AgentState = keyof typeof STATE_ICON_NAMES;

/**
 * The state of an agent as a glyph of its own, a visible label and the state color (color is never the only signal).
 * The glyph is decorative: the label names the state. Not interactive. The host has `display: contents`, so the badge
 * lays out exactly as the React `<StateBadge>` does.
 */
@Component({
  selector: 'bds-state-badge',
  imports: [BdsIcon],
  changeDetection: ChangeDetectionStrategy.OnPush,
  // state-badge.css is shared word for word with the React package, so it is global (class selectors), not emulated.
  encapsulation: ViewEncapsulation.None,
  styleUrl: './state-badge.css',
  host: { style: 'display: contents' },
  template: `<span class="bds-state-badge" [attr.data-state]="state()"><bds-icon [name]="glyph()" size="sm" /><span class="bds-state-badge__label">{{ label() }}</span></span>`,
})
export class BdsStateBadge {
  /** Agent state: picks the glyph and the state color. */
  readonly state = input.required<AgentState>();
  /** Visible label of the state. The badge has no built-in text. */
  readonly label = input.required<string>();

  protected readonly glyph = computed(() => STATE_ICON_NAMES[this.state()]);
}
