// Observe the committed option value, not the editable search query. DOM focus stays on root.
// readAria resolves generated IDREFs to @part names before comparison; no fixture sets DOM IDs.
import type { ComponentContract, Scenario, Step } from '../types';
import { keyBinding, state } from '../scenarios/descriptors';
import { changed, choice, press, selectionEvents, selectionForms, selectionProps, selectionStates } from '../scenarios/selection';

const field = { ...choice, noResultsText: 'No colours match.' };
const closed = { role: 'combobox', 'aria-expanded': 'false', 'aria-activedescendant': null };
const open = { role: 'combobox', 'aria-expanded': 'true', 'aria-controls': '@listbox', 'aria-autocomplete': 'list' };
const listbox = { role: 'listbox' };
const query = (text: string): Step[] => [{ kind: 'focus', target: 'root' }, { kind: 'type', text }];
const first = [press('ArrowDown'), press('Home')];
const last = [press('ArrowDown'), press('End')];
const chooseGreen = [...last, press('Enter')];

function active(name: string, steps: Step[], option: 'a' | 'c'): Scenario {
  return {
    name, states: ['expanded', 'focused', 'option-disabled'], props: { ...field, value: 'a' }, steps,
    expect: { value: 'a', focus: 'root', events: [], aria: {
      root: { ...open, 'aria-activedescendant': `@option-${option}` }, listbox,
      [`option-${option}`]: { role: 'option' }, 'option-b': { role: 'option', 'aria-disabled': 'true' },
    } },
  };
}

export const contract: ComponentContract = {
  name: 'combobox', parts: ['root', 'label', 'listbox', 'option-a', 'option-b', 'option-c', 'status'],
  props: [...selectionProps,
    { name: 'noResultsText', type: 'string', required: true, description: 'Consumer message announced in a polite live region when the open list has no results.' },
    { name: 'filter', type: '(query: string, option: { value: string; label: string; disabled?: boolean }) => boolean', required: false, description: 'Optional predicate replacing the default label search.' },
  ],
  // Adapters translate this JSON fixture into filter = (query, option) => option.value.startsWith(query).
  fixtureProps: [{ name: 'filterMode', type: "'value-prefix'", required: false, description: 'Mount a consumer predicate matching option values by prefix.' }],
  events: selectionEvents,
  states: [...selectionStates, state('collapsed', 'Popup is closed.'), state('expanded', 'The listbox is open.'),
    state('filtered', 'The query limits the available options.'), state('no-results', 'The open list has no matching options.')],
  keyboard: [
    ['ArrowDown', 'Open or move to the next enabled option.'], ['ArrowUp', 'Open or move to the previous enabled option.'],
    ['Home', 'Move to the first enabled option during popup navigation.'], ['End', 'Move to the last enabled option during popup navigation.'],
    ['Printable character', 'Edit the query and filter without committing.'], ['Enter', 'Commit the active enabled option and close.'],
    ['Escape', 'Dismiss the popup and restore the committed label.'], ['Tab', 'Leave the widget and dismiss the popup.'],
    ['Shift+Tab', 'Leave the widget backwards and dismiss the popup.'],
  ].map(([key, effect]) => keyBinding(key, 'root', effect, 'APG editable combobox with listbox popup')),
  scenarios: [
    { name: 'initially exposes the committed selection with the popup closed', states: ['selected', 'collapsed'],
      props: { ...field, value: 'a' }, steps: [], expect: { value: 'a', aria: { root: closed }, events: [] } },
    { name: 'an owner write changes the selection without emitting an edit', states: ['selected', 'collapsed'],
      props: { ...field, value: 'a' }, steps: [{ kind: 'setProps', props: { value: 'c' } }],
      expect: { value: 'c', aria: { root: closed }, events: [] } },
    { name: 'ArrowUp opens the list while keeping DOM focus on the input', states: ['expanded', 'focused'],
      props: { ...field, value: 'a' }, steps: [press('ArrowUp')],
      expect: { value: 'a', focus: 'root', aria: { root: open, listbox }, events: [] } },
    active('End activates the last enabled option', last, 'c'),
    active('Home activates the first enabled option', [...last, press('Home')], 'a'),
    active('ArrowDown moves past a disabled option without committing', [...first, press('ArrowDown')], 'c'),
    active('ArrowUp moves past a disabled option without committing', [...last, press('ArrowUp')], 'a'),
    { name: 'Enter commits the active option once', states: ['selected', 'collapsed'], props: { ...field, value: 'a' },
      steps: chooseGreen, expect: { value: 'c', focus: 'root', aria: { root: closed }, events: [changed('c')] } },
    { name: 'Escape discards navigation and retains the committed selection', states: ['collapsed', 'selected'],
      props: { ...field, value: 'a' }, steps: [...last, press('Escape')],
      expect: { value: 'a', focus: 'root', aria: { root: closed }, events: [] } },
    ...['Tab', 'Shift+Tab'].map((key): Scenario => ({
      name: `${key} leaves the popup and the widget`, states: ['collapsed'], props: { ...field, value: 'a' },
      steps: [...last, press(key)], expect: { focus: null, aria: { root: closed } },
    })),
    { name: 'typing filters by label and Enter commits an enabled match', states: ['filtered', 'selected'],
      props: { ...field, value: '' }, steps: [...query('amb'), press('End'), press('Enter')],
      expect: { value: 'a', events: [changed('a')], aria: { root: closed } } },
    { name: 'filtering uses the supplied predicate instead of the label search', states: ['filtered'],
      props: { ...field, value: '', filterMode: 'value-prefix' }, steps: [...query('c'), press('End'), press('Enter')],
      expect: { value: 'c', events: [changed('c')], aria: { root: closed } } },
    // Browser suites also check the live region's actual text against noResultsText and
    // the input's displayed label after Escape. The neutral value is the submitted key.
    { name: 'a query with no results exposes the live message and clears the active reference', states: ['filtered', 'no-results'],
      props: { ...field, value: '' }, steps: query('zz'),
      expect: { value: '', focus: 'root', events: [], aria: { root: { ...open, 'aria-activedescendant': null }, status: { 'aria-live': 'polite' } } } },
    { name: 'Enter cannot commit unmatched query text', states: ['no-results', 'empty'],
      props: { ...field, value: '' }, steps: [...query('zz'), press('Enter')],
      expect: { value: '', events: [] } },
    { name: 'removing the active option drops the obsolete reference', states: ['no-results', 'expanded'],
      props: { ...field, value: '' }, steps: [...last, { kind: 'setProps', props: { options: [] } }],
      expect: { value: '', events: [], aria: { root: { ...open, 'aria-activedescendant': null }, status: { 'aria-live': 'polite' } } } },
    { name: 'an unavailable matching option cannot be committed with Enter', states: ['option-disabled', 'filtered'],
      props: { ...field, value: '' }, steps: [...query('Blue'), press('ArrowDown'), press('Enter')], expect: { value: '', events: [] } },
    { name: 'clicking an unavailable option cannot change the value', states: ['option-disabled'],
      props: { ...field, value: 'a' }, steps: [press('ArrowDown'), { kind: 'click', target: 'option-b' }],
      expect: { value: 'a', events: [] } },
    { name: 'clicking an enabled option commits and dismisses', states: ['selected', 'collapsed'],
      props: { ...field, value: 'a' }, steps: [press('ArrowDown'), { kind: 'click', target: 'option-c' }],
      expect: { value: 'c', events: [changed('c')], aria: { root: closed } } },
    { name: 'a disabled field cannot open its list', states: ['disabled', 'collapsed'],
      props: { ...field, value: 'a', disabled: true }, steps: [press('ArrowDown')], expect: { value: 'a', focus: null, aria: { root: closed }, events: [] } },
  ],
  formScenarios: [
    ...selectionForms(field, chooseGreen),
    { name: 'navigating without committing leaves the submitted value unchanged', states: ['expanded', 'selected'],
      props: { ...field, value: 'a' }, steps: [...last, { kind: 'submit' }],
      expect: { value: 'a', form: { submitted: [['colour', 'a']], valid: true }, events: [] } },
  ],
};
