import { booleanAttribute, Directive, ElementRef, inject, Input, output } from '@angular/core';
import 'spike-a-lit/dialog';
import type { BdsDialog } from 'spike-a-lit/dialog';

@Directive({ selector: 'bds-dialog', standalone: true, host: { '(close)': 'closed.emit()' } })
export class BdsDialogDirective {
  private readonly element = inject<ElementRef<BdsDialog>>(ElementRef).nativeElement;
  readonly closed = output<void>();

  @Input({ transform: booleanAttribute })
  set open(open: boolean) {
    this.element.open = open;
  }
}
