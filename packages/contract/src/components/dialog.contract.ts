import type { ComponentContract } from '../types';
import { keyBinding } from '../scenarios/descriptors';

export const contract: ComponentContract = {
  name: 'dialog', parts: ['root', 'first', 'last'],
  props: [
    { name: 'open', type: 'boolean', required: true, description: 'Whether the dialog is open.' },
    { name: 'modal', type: 'boolean', required: false, default: true, description: 'Whether the dialog is modal.' },
    { name: 'labelledBy', type: 'string', required: true, description: 'ID of the element naming the dialog.' },
  ],
  events: [
    { name: 'closeRequested', payload: 'null', description: 'The user requested closing; the owner updates open.' },
    { name: 'close', payload: 'null', description: 'The dialog closed. React uses onClose; Angular uses closed.' },
  ],
  states: [
    { name: 'closed', description: 'The dialog is closed.' },
    { name: 'modal', description: 'The modal dialog blocks the background and contains focus.' },
    { name: 'nonmodal', description: 'The dialog is open without making the background inert.' },
  ],
  keyboard: [
    keyBinding('Tab', 'last', 'Move focus to the first control at the modal boundary.', 'WAI-ARIA APG Modal Dialog pattern'),
    keyBinding('Shift+Tab', 'first', 'Move focus to the last control at the modal boundary.', 'WAI-ARIA APG Modal Dialog pattern'),
    keyBinding('Escape', 'first', 'Request that the owner close the dialog.', 'WAI-ARIA APG Modal Dialog pattern'),
  ],
  scenarios: [
    { name: 'closed dialog', states: ['closed'], props: { open: false, labelledBy: 'title' }, steps: [], expect: { events: [] } },
    { name: 'modal wraps focus', states: ['modal'], props: { open: true, labelledBy: 'title' },
      steps: [{ kind: 'focus', target: 'last' }, { kind: 'press', target: 'last', key: 'Tab' }], expect: { focus: 'first', events: [] } },
    { name: 'nonmodal dialog opens', states: ['nonmodal'], props: { open: true, modal: false, labelledBy: 'title' }, steps: [], expect: { events: [] } },
  ],
};
