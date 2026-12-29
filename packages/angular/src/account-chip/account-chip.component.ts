import {
  APP_ID, ChangeDetectionStrategy, Component, ViewEncapsulation, booleanAttribute,
  computed, inject, input, output, signal, type OnChanges,
} from '@angular/core';
import { BdsButton } from '../button/button.component';
import { BdsDialog } from '../dialog/dialog.component';

export type AccountChipState = 'ready' | 'loading' | 'empty' | 'error' | 'limit';
export interface AccountOption {
  id: string;
  name: string;
  /** Localized account label, including any context needed to distinguish namesakes. Defaults to name. */
  displayLabel?: string;
}

function accountMessage(template: string, account: AccountOption | undefined): string {
  const label = account?.displayLabel ?? account?.name ?? '';
  return template.replace(/\{account\}|\{id\}/g, token => token === '{id}' ? account?.id ?? '' : label);
}

export interface AccountSwitch { fromId: string | null; toId: string }

export interface AccountChipLabels {
  /** Use {account} for the current label and optionally {id} for its ID. */
  current: string;
  noActive: string;
  switchAccount: string;
  /** Use {account} for the destination label and optionally {id} for its ID. */
  confirmTitle: string;
  taskInProgress: string;
  cancel: string;
  confirm: string;
  loading: string;
  empty: string;
  error: string;
  limit: string;
}

let nextId = 0;
@Component({
  selector: 'bds-account-chip', imports: [BdsButton, BdsDialog],
  changeDetection: ChangeDetectionStrategy.OnPush, encapsulation: ViewEncapsulation.None,
  host: { style: 'display: contents' }, styleUrl: './account-chip.css',
  template: `<div class="bds-account-chip">
    <span class="bds-account-chip__current" aria-live="polite" aria-atomic="true">
      @for (id of announcementKeys(); track id) { <span>{{ message() }}</span> }
    </span>
    @if (state() === 'limit') { <span>{{ labels().limit }}</span> }
    @if (state() === 'ready' && choices().length) {
      <span class="bds-account-chip__picker bds-focus-room">
        <select #picker class="bds-focus" [attr.aria-label]="labels().switchAccount" (change)="request(picker)">
          <option value="" disabled selected>{{ labels().switchAccount }}</option>
          @for (account of choices(); track account.id) { <option [value]="account.id">{{ account.displayLabel ?? account.name }}</option> }
        </select>
      </span>
      <bds-dialog [open]="!!target()" [labelledBy]="titleId" (closeRequested)="pending.set(null)">
        <h2 [id]="titleId">{{ confirmationTitle() }}</h2>
        <p>{{ labels().taskInProgress }}</p>
        <bds-button [label]="labels().cancel" variant="secondary" (click)="pending.set(null)" />
        <bds-button [label]="labels().confirm" (click)="confirm()" />
      </bds-dialog>
    }
  </div>`,
})
export class BdsAccountChip implements OnChanges {
  readonly labels = input.required<AccountChipLabels>();
  readonly accounts = input.required<readonly AccountOption[]>();
  readonly activeId = input.required<string | null>();
  readonly state = input<AccountChipState>('ready');
  readonly taskInProgress = input(false, { transform: booleanAttribute });
  readonly switchRequested = output<AccountSwitch>();
  protected readonly titleId = `${inject(APP_ID)}-account-switch-${++nextId}`;
  protected readonly pending = signal<AccountSwitch | null>(null);
  protected readonly choices = computed(() => this.accounts().filter(account => account.id !== this.activeId()));
  protected readonly target = computed(() => {
    const pending = this.pending();
    if (!pending || pending.fromId !== this.activeId() || this.state() !== 'ready') return undefined;
    return this.choices().find(account => account.id === pending.toId);
  });
  protected readonly confirmationTitle = computed(() => accountMessage(this.labels().confirmTitle, this.target()));
  protected readonly active = computed(() => this.accounts().find(account => account.id === this.activeId()));
  // Keep the live region mounted and replace its contents even when two committed accounts have identical names.
  protected readonly announcementKeys = computed(() => [
    this.state() === 'ready' || this.state() === 'limit' ? this.active()?.id : undefined,
  ]);
  protected readonly message = computed(() => {
    if (this.state() === 'loading') return this.labels().loading;
    if (this.state() === 'error') return this.labels().error;
    if (this.state() === 'empty' || (this.state() === 'ready' && !this.accounts().length)) return this.labels().empty;
    const active = this.active();
    return active ? accountMessage(this.labels().current, active) : this.labels().noActive;
  });
  ngOnChanges(): void {
    if (this.pending() && !this.target()) this.pending.set(null);
  }
  protected request(picker: HTMLSelectElement): void {
    const toId = picker.value;
    picker.value = '';
    if (!this.choices().some(account => account.id === toId) || this.state() !== 'ready') return;
    const request = { fromId: this.activeId(), toId };
    if (this.taskInProgress()) this.pending.set(request);
    else this.switchRequested.emit(request);
  }
  protected confirm(): void {
    const request = this.pending();
    if (!request || !this.target()) return;
    this.pending.set(null);
    this.switchRequested.emit(request);
  }
}
