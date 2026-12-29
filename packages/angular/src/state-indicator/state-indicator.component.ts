import { ChangeDetectionStrategy, Component, ViewEncapsulation, computed, input, output } from '@angular/core';
import { BdsButton } from '../button/button.component';
import { BdsStateBadge, type AgentState } from '../state-badge/state-badge.component';

export type StateIndicatorData =
  | { kind: 'ready'; state: AgentState; label: string }
  | { kind: 'loading' | 'empty' | 'error' | 'limit'; label: string };

export interface StateIndicatorAction { id: string }

@Component({
  selector: 'bds-state-indicator',
  imports: [BdsStateBadge, BdsButton],
  changeDetection: ChangeDetectionStrategy.OnPush,
  encapsulation: ViewEncapsulation.None,
  styleUrl: './state-indicator.css',
  host: { style: 'display: contents' },
  template: `<div class="bds-state-indicator">
    <div class="bds-state-indicator__status" role="status" aria-atomic="true">
      <span>{{ agentLabel() }}</span>
      @if (badgeState(); as state) { <bds-state-badge [state]="state" [label]="data().label" /> }
      @else { <span>{{ data().label }}</span> }
    </div>
    @if (actionLabel(); as label) {
      <bds-button [label]="label" variant="secondary" size="sm" (click)="action.emit({ id: agentId() })" />
    }
  </div>`,
})
export class BdsStateIndicator {
  readonly agentId = input.required<string>();
  readonly agentLabel = input.required<string>();
  readonly data = input.required<StateIndicatorData>();
  readonly actionLabel = input<string>();
  readonly action = output<StateIndicatorAction>();
  protected readonly badgeState = computed(() => {
    const data = this.data();
    if (data.kind === 'ready') return data.state;
    return data.kind === 'limit' ? 'limit-reached' : undefined;
  });
}
