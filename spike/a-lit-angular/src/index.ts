import { booleanAttribute, Directive, ElementRef, inject, Input } from '@angular/core';
import 'spike-a-lit';
import type { BdsButton } from 'spike-a-lit';
import { BdsInputAccessor, BdsRequiredValidator } from 'spike-a-lit-angular/input';
import { BdsDialogDirective } from 'spike-a-lit-angular/dialog';
import { BdsTooltipDirective } from 'spike-a-lit-angular/tooltip';

@Directive({ selector: 'bds-button', standalone: true })
export class BdsButtonDirective {
  private readonly element = inject<ElementRef<BdsButton>>(ElementRef).nativeElement;

  @Input()
  set type(type: BdsButton['type']) {
    this.element.type = type;
  }

  @Input({ transform: booleanAttribute })
  set disabled(disabled: boolean) {
    this.element.disabled = disabled;
  }
}

export { BdsInputAccessor, BdsRequiredValidator, BdsDialogDirective, BdsTooltipDirective };

export const BADGER_IMPORTS = [
  BdsButtonDirective,
  BdsInputAccessor,
  BdsRequiredValidator,
  BdsDialogDirective,
  BdsTooltipDirective,
] as const;
