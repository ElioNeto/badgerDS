import { ChangeDetectionStrategy, Component, ViewEncapsulation, computed, input, output, signal, type OnChanges } from '@angular/core';
import { BdsButton } from '../button/button.component';
import { ApprovalHistory } from './history';
import type { ApprovalDecisionRequest, ApprovalLabels, ApprovalRequest, ApprovalView } from './types';

@Component({
  selector: 'bds-approval-card', imports: [BdsButton], changeDetection: ChangeDetectionStrategy.OnPush,
  encapsulation: ViewEncapsulation.None, styleUrl: './approval-card.css', host: { style: 'display: contents' },
  template: `<section class="bds-approval-card" [attr.aria-label]="labels().region">
    <div role="status" aria-live="polite" aria-atomic="true" class="bds-approval-card__status">
      @let model = view();
      @if (model.state === 'ready') {
        <strong>{{ model.request.title }}</strong>
        <span>{{ model.request.id }} · {{ labels().version }} {{ model.request.version }} · <span data-status>{{ labels()[status()] }}</span></span>
      } @else { {{ model.message }} }
    </div>
    @if (model.state === 'ready' && model.request.description) {
      <p class="bds-approval-card__detail">{{ model.request.description }}</p>
    }
    @for (target of actionTargets(); track target.version + ':' + target.id) {
      @if (status() === 'pending' || status() === 'sent') {
        <div class="bds-approval-card__actions">
          <bds-button [label]="labels().approve" [disabled]="status() === 'sent'" (click)="propose(target, 'approve')" />
          <bds-button [label]="labels().deny" variant="secondary" [disabled]="status() === 'sent'" (click)="propose(target, 'deny')" />
        </div>
      }
    }
  </section>`,
})
export class BdsApprovalCard implements OnChanges {
  readonly view = input.required<ApprovalView>();
  readonly labels = input.required<ApprovalLabels>();
  readonly decisionRequest = output<ApprovalDecisionRequest>();
  private readonly history = new ApprovalHistory();
  protected readonly status = signal<ReturnType<ApprovalHistory['status']>>('pending');
  // Track the rendered target independently of later mutations of the consumer's request.
  protected readonly actionTargets = computed(() => {
    const view = this.view();
    return view.state === 'ready' ? [{ id: view.request.id, version: view.request.version }] : [];
  });

  ngOnChanges(): void {
    const view = this.view();
    if (view.state === 'ready') {
      this.history.observe(view.request);
      this.status.set(this.history.status(view.request));
    }
  }

  protected propose(target: Pick<ApprovalRequest, 'id' | 'version'>, decision: ApprovalDecisionRequest['decision']): void {
    const current = this.view();
    if (current.state !== 'ready' || current.request.id !== target.id ||
        current.request.version !== target.version || !this.history.claim(current.request)) return;
    this.status.set('sent');
    this.decisionRequest.emit({ requestId: target.id, version: target.version, state: 'pending', decision });
  }
}
