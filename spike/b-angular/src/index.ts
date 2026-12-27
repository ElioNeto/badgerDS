import { booleanAttribute, Component, input } from '@angular/core';
import { BdsDialog } from 'spike-b-angular/dialog';
import { BdsInput } from 'spike-b-angular/input';
import { BdsTooltip } from 'spike-b-angular/tooltip';

@Component({
  selector: 'bds-button',
  standalone: true,
  template: '<button [type]="type()" [disabled]="disabled()"><ng-content /></button>',
  styles: `
    button {
      font: inherit;
      color: var(--bds-color-text, CanvasText);
      background: var(--bds-color-surface, Canvas);
      border: 1px solid var(--bds-color-border, GrayText);
      border-radius: var(--bds-radius, 4px);
      padding: var(--bds-space, 0.25rem 0.5rem);
    }
    button:focus-visible {
      outline: 2px solid var(--bds-color-focus, Highlight);
      outline-offset: 1px;
    }
    button:disabled { opacity: 0.6; }
  `,
})
export class BdsButton {
  readonly type = input<'button' | 'submit' | 'reset'>('button');
  readonly disabled = input(false, { transform: booleanAttribute });
}

export { BdsInput, BdsDialog, BdsTooltip };
export const BADGER_IMPORTS = [BdsButton, BdsInput, BdsDialog, BdsTooltip] as const;
