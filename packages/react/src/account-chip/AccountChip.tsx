import { useId, useLayoutEffect, useState } from 'react';
import { Button } from '../button/Button.js';
import { Dialog } from '../dialog/Dialog.js';
import './account-chip.css';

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

export interface AccountChipProps {
  labels: AccountChipLabels;
  accounts: readonly AccountOption[];
  activeId: string | null;
  taskInProgress?: boolean;
  state?: AccountChipState;
  onSwitchRequested?: (request: AccountSwitch) => void;
}

type PickerProps = Omit<AccountChipProps, 'state'>;

function AccountPicker({ labels, accounts, activeId, taskInProgress, onSwitchRequested }: PickerProps) {
  const [pending, setPending] = useState<AccountSwitch | null>(null);
  const target = pending && pending.fromId === activeId ? accounts.find(account => account.id === pending.toId) : undefined;
  const titleId = useId();
  useLayoutEffect(() => {
    if (!target) setPending(null);
  }, [target]);

  function request(toId: string) {
    if (toId === activeId || !accounts.some(account => account.id === toId)) return;
    if (taskInProgress) setPending({ fromId: activeId, toId });
    else onSwitchRequested?.({ fromId: activeId, toId });
  }

  return <>
    <span className="bds-account-chip__picker bds-focus-room">
      <select className="bds-focus" aria-label={labels.switchAccount} value="" onChange={event => {
        const toId = event.currentTarget.value;
        event.currentTarget.value = '';
        request(toId);
      }}>
        <option value="" disabled>{labels.switchAccount}</option>
        {accounts.filter(account => account.id !== activeId).map(account =>
          <option key={account.id} value={account.id}>{account.displayLabel ?? account.name}</option>)}
      </select>
    </span>
    <Dialog open={Boolean(target)} labelledBy={titleId} onCloseRequested={() => setPending(null)}>
      <h2 id={titleId}>{accountMessage(labels.confirmTitle, target)}</h2>
      <p>{labels.taskInProgress}</p>
      <Button label={labels.cancel} variant="secondary" onClick={() => setPending(null)} />
      <Button label={labels.confirm} onClick={() => {
        if (!target) return;
        setPending(null);
        onSwitchRequested?.({ fromId: activeId, toId: target.id });
      }} />
    </Dialog>
  </>;
}

export function AccountChip({ labels, accounts, activeId, state = 'ready', ...props }: Readonly<AccountChipProps>) {
  const active = accounts.find(account => account.id === activeId);
  const empty = state === 'empty' || (state === 'ready' && accounts.length === 0);
  let message = active ? accountMessage(labels.current, active) : labels.noActive;
  if (state === 'loading') message = labels.loading;
  else if (state === 'error') message = labels.error;
  else if (empty) message = labels.empty;
  return <div className="bds-account-chip">
    <span className="bds-account-chip__current" aria-live="polite" aria-atomic="true">
      <span key={state === 'ready' || state === 'limit' ? active?.id : undefined}>{message}</span>
    </span>
    {state === 'limit' && <span>{labels.limit}</span>}
    {state === 'ready' && accounts.some(account => account.id !== activeId) &&
      <AccountPicker labels={labels} accounts={accounts} activeId={activeId} {...props} />}
  </div>;
}
