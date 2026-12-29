import { ChangeDetectionStrategy, Component, ElementRef, ViewEncapsulation, inject, input, output, type AfterViewChecked, type OnChanges } from '@angular/core';
import { BdsStateBadge, type AgentState } from '../state-badge/state-badge.component';
import { captureSessionFocus, restoreSessionFocus, type SessionFocus } from './focus';

export interface SessionListItem {
  /** Stable and unique within the list. */
  id: string;
  label: string;
  description?: string;
  badge?: { state: AgentState; label: string };
}

export interface SessionListFeedback {
  /** A limit keeps the available sessions selectable. Loading and error replace the list. */
  kind: 'loading' | 'error' | 'limit';
  label: string;
}

export interface SessionSelection { id: string }

@Component({
  selector: 'bds-session-list',
  imports: [BdsStateBadge],
  changeDetection: ChangeDetectionStrategy.OnPush,
  encapsulation: ViewEncapsulation.None,
  styleUrl: './session-list.css',
  host: { style: 'display: contents' },
  template: `<div class="bds-session-list__frame bds-focus-room">
    <section class="bds-session-list bds-focus" tabindex="-1" [attr.aria-label]="label()">
      <div role="status" aria-atomic="true">{{ feedback()?.label ?? (sessions().length ? '' : emptyLabel()) }}</div>
      @if ((!feedback() || feedback()?.kind === 'limit') && sessions().length) {
        <ul role="list">
          @for (session of sessions(); track session.id) {
            <li class="bds-focus-room">
              <button type="button" class="bds-session-list__row bds-focus"
                [attr.aria-current]="session.id === selectedId() ? 'true' : null"
                (click)="sessionSelect.emit({ id: session.id })">
                <span class="bds-session-list__summary">
                  <span>{{ session.label }}</span>
                  @if (session.description) { <span class="bds-session-list__description">{{ session.description }}</span> }
                </span>
                @if (session.badge; as badge) { <bds-state-badge [state]="badge.state" [label]="badge.label" /> }
              </button>
            </li>
          }
        </ul>
      }
    </section>
  </div>`,
})
export class BdsSessionList implements OnChanges, AfterViewChecked {
  readonly label = input.required<string>();
  readonly sessions = input.required<readonly SessionListItem[]>();
  readonly selectedId = input<string>();
  readonly emptyLabel = input.required<string>();
  readonly feedback = input<SessionListFeedback>();
  readonly sessionSelect = output<SessionSelection>();

  private readonly host = inject<ElementRef<HTMLElement>>(ElementRef);
  private focusedBeforeUpdate: SessionFocus | null = null;

  ngOnChanges(): void {
    this.focusedBeforeUpdate = captureSessionFocus(this.host.nativeElement.querySelector('section'));
  }

  ngAfterViewChecked(): void {
    const snapshot = this.focusedBeforeUpdate;
    this.focusedBeforeUpdate = null;
    restoreSessionFocus(snapshot);
  }
}
