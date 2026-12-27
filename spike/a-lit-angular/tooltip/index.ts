import { Directive, ElementRef, inject, Input } from '@angular/core';
import 'spike-a-lit/tooltip';
import type { BdsTooltip } from 'spike-a-lit/tooltip';

@Directive({ selector: 'bds-tooltip', standalone: true })
export class BdsTooltipDirective {
  private readonly element = inject<ElementRef<BdsTooltip>>(ElementRef).nativeElement;

  @Input()
  set content(content: string) {
    this.element.content = content;
  }
}
