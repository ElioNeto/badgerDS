import { ChangeDetectionStrategy, Component, ViewEncapsulation, booleanAttribute, input, output } from '@angular/core';

@Component({
  selector: 'bds-banner', changeDetection: ChangeDetectionStrategy.OnPush, encapsulation: ViewEncapsulation.None,
  host: { style: 'display: contents' }, styleUrl: './banner.css',
  template: `<div class="bds-banner" [attr.data-tone]="tone()">
    <output [attr.role]="tone() === 'error' ? 'alert' : 'status'">{{ message() }}</output>
    @if (dismissible() && dismissLabel()) {
      <span class="bds-focus-room"><button type="button" class="bds-focus" (click)="dismissed.emit()">{{ dismissLabel() }}</button></span>
    }
  </div>`,
})
export class BdsBanner {
  readonly message = input.required<string>();
  readonly tone = input<'info' | 'error' | 'success' | 'warning'>('info');
  readonly dismissible = input(false, { transform: booleanAttribute });
  readonly dismissLabel = input<string>();
  readonly dismissed = output<void>();
}
