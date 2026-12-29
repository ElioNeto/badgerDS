export type AccountChipState = 'ready' | 'loading' | 'empty' | 'error' | 'limit';
export interface AccountOption {
  id: string;
  name: string;
  /** Localized account label, including any context needed to distinguish namesakes. Defaults to name. */
  displayLabel?: string;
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
