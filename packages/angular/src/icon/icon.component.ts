import { ChangeDetectionStrategy, Component, ViewEncapsulation, computed, input } from '@angular/core';
import { ICON_GLYPHS, type IconName } from './glyphs';

export type IconSize = 'sm' | 'md' | 'lg';

/**
 * An inline SVG glyph drawn with currentColor. With a non-empty `label` it is `role="img"` named by the label;
 * otherwise it is decorative and `aria-hidden`. The host has `display: contents`, so the SVG lays out exactly as the
 * React `<Icon>` does; style the icon through `color` on an ancestor.
 */
@Component({
  selector: 'bds-icon',
  changeDetection: ChangeDetectionStrategy.OnPush,
  // icon.css is shared word for word with the React package, so it is global (class selectors), not emulated.
  encapsulation: ViewEncapsulation.None,
  styleUrl: './icon.css',
  host: { style: 'display: contents' },
  template: `<svg
    [attr.class]="'bds-icon bds-icon--' + size()"
    viewBox="0 0 24 24"
    focusable="false"
    [attr.role]="labelled() ? 'img' : null"
    [attr.aria-label]="labelled() ? label() : null"
    [attr.aria-hidden]="labelled() ? null : 'true'"
  >@for (d of paths(); track d) {<path [attr.d]="d" />}</svg>`,
})
export class BdsIcon {
  /** Which glyph to draw. */
  readonly name = input.required<IconName>();
  /** Accessible name. Without it (or with an empty string) the icon is decorative and hidden from assistive technology. */
  readonly label = input<string>();
  /** Rendered size, from the spacing tokens: sm 16px, md 24px, lg 32px. */
  readonly size = input.required<IconSize>();

  protected readonly labelled = computed(() => Boolean(this.label()));
  protected readonly paths = computed(() => ICON_GLYPHS[this.name()]);
}
