import { ChangeDetectionStrategy, Component, ViewEncapsulation, input, output, signal, type OnChanges } from '@angular/core';
import { BdsButton } from '../button/button.component';
import { ApprovalHistory } from './history';
import type { ApprovalDecisionRequest, ApprovalLabels, ApprovalRequest, ApprovalView } from './types';

@Component({
  selector: 'bds-approval-card', imports: [BdsButton], changeDetection: ChangeDetectionStrategy.OnPush,
  encapsulation: ViewEncapsulation.None, styleUrl: './approval-card.css', host: { style: 'display: contents' },
  template: `<section class="bds-approval-card" [attr.aria-label]="labels().region">
    <div role="status" aria-live="polite" aria-atomic="true" class="bds-approval-card__status">
      @if (renderedRequests[0]; as request) {
        <strong>{{ request.title }}</strong>
        <span>{{ request.id }} · {{ labels().version }} {{ request.version }} · <span data-status>{{ labels()[status()] }}</span></span>
      } @else { {{ message }} }
    </div>
    @for (target of renderedRequests; track target.version + ':' + target.id) {
      @if (target.description) { <p class="bds-approval-card__detail">{{ target.description }}</p> }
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
  protected renderedRequests: readonly ApprovalRequest[] = [];
  protected message = '';

  ngOnChanges(): void {
    const view = this.view();
    if (view.state !== 'ready') {
      this.renderedRequests = [];
      this.message = view.message;
      return;
    }
    // Labels can trigger this check even when the consumer mutates and reuses the view.
    const { id, version, state, title, description } = view.request;
    const request = { id, version, state, title, description };
    this.history.observe(request);
    this.status.set(this.history.status(request));
    this.renderedRequests = [request];
  }

  protected propose(target: Pick<ApprovalRequest, 'id' | 'version'>, decision: ApprovalDecisionRequest['decision']): void {
    const current = this.view();
    if (current.state !== 'ready' || current.request.id !== target.id ||
        current.request.version !== target.version || !this.history.claim(current.request)) return;
    this.status.set('sent');
    this.decisionRequest.emit({ requestId: target.id, version: target.version, state: 'pending', decision });
  }
}
