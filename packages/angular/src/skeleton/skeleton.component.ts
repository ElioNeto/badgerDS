import { ChangeDetectionStrategy, Component, ViewEncapsulation, input } from '@angular/core';
@Component({
  selector: 'bds-skeleton', changeDetection: ChangeDetectionStrategy.OnPush, encapsulation: ViewEncapsulation.None,
  host: { style: 'display: contents' }, styleUrl: './skeleton.css',
  template: `<fieldset class="bds-skeleton" [attr.aria-label]="label()" aria-busy="true">
    <span class="bds-skeleton__shape" [attr.data-shape]="shape()" aria-hidden="true"></span>
  </fieldset>`,
})
export class BdsSkeleton {
  readonly label = input.required<string>();
  readonly shape = input<'text' | 'rectangle' | 'circle'>('text');
}
