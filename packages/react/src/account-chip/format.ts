import type { AccountOption } from './types.js';

export function accountLabel(account: AccountOption): string {
  return account.displayLabel ?? account.name;
}

export function accountMessage(template: string, account: AccountOption | undefined): string {
  const label = account ? accountLabel(account) : '';
  // Substitute once so IDs and labels containing placeholders or dollar signs stay literal.
  return template.replace(/\{account\}|\{id\}/g, token => token === '{id}' ? account?.id ?? '' : label);
}
