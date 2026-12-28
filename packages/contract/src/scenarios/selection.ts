import type { PropSpec, Scenario, Step } from '../types';
import { nativeControlStates, state } from './descriptors';

const options: { value: string; label: string; disabled?: boolean }[] = [
  { value: 'a', label: 'Amber' },
  { value: 'b', label: 'Blue', disabled: true },
  { value: 'c', label: 'Green' },
];
export const choice = { label: 'Colour', name: 'colour', placeholder: 'Choose a colour', options };

export const selectionProps: PropSpec[] = [
  { name: 'label', type: 'string', required: true, description: 'Visible accessible name of the control.' },
  { name: 'options', type: 'readonly { value: string; label: string; disabled?: boolean }[]', required: true, description: 'Ordered choices with consumer-provided labels. Disabled options cannot be selected by the user.' },
  { name: 'value', type: 'string', required: false, description: 'Committed option value. React supports controlled value and uncontrolled defaultValue; Angular supports value and forms.' },
  { name: 'placeholder', type: 'string', required: false, description: 'Consumer text displayed when no choice has been made.' },
  { name: 'name', type: 'string', required: false, description: 'Form field name used to submit the committed value.' },
  { name: 'required', type: 'boolean', required: false, default: false, description: 'Requires a selection for form validity.' },
  { name: 'disabled', type: 'boolean', required: false, default: false, description: 'Prevents interaction and excludes the field from submission.' },
];

export const selectionEvents = [{ name: 'changed', payload: 'string', description: 'The value of the option committed by the user.' }];
export const selectionStates = [
  state('empty', 'Shows the consumer placeholder with no choice committed.'),
  state('selected', 'Displays the label and holds the corresponding option value.'),
  state('option-disabled', 'A disabled option is unavailable for selection.'),
  state('invalid', 'A required enabled field with no selection is invalid.'),
  state('touched', 'Keyboard focus has left the control.'),
  ...nativeControlStates(),
];
export const press = (key: string): Step => ({ kind: 'press', key, target: 'root' });
export const changed = (detail: string) => ({ name: 'changed', detail });

/** The same form expectations run through both React modes and both Angular form directives. */
export function selectionForms(props: Scenario['props'], chooseGreen: Step[]): Scenario[] {
  const field = { ...props, value: 'a', required: true };
  return [
    { name: 'missing required choice is invalid before an edit', states: ['empty', 'invalid'],
      props: { ...field, value: '' }, steps: [], expect: { form: { valid: false, touched: false }, events: [] } },
    { name: 'submission contains the initial option value', states: ['selected'],
      props: field, steps: [{ kind: 'submit' }], expect: { value: 'a', form: { valid: true, submitted: [['colour', 'a']] }, events: [] } },
    { name: 'a user selection updates validity and the submitted value', states: ['empty', 'selected'],
      props: { ...field, value: '' }, steps: [...chooseGreen, { kind: 'submit' }],
      expect: { value: 'c', form: { valid: true, submitted: [['colour', 'c']] }, events: [changed('c')] } },
    { name: 'focus alone leaves the field untouched', states: ['focused'],
      props: field, steps: [{ kind: 'focus', target: 'root' }], expect: { focus: 'root', form: { touched: false }, events: [] } },
    { name: 'tab out marks the field touched', states: ['touched'],
      props: field, steps: [press('Tab')], expect: { focus: null, form: { touched: true }, events: [] } },
    { name: 'reset restores the initial selection and clears touched silently', states: ['selected', 'touched'],
      props: field, steps: [...chooseGreen, press('Tab'), { kind: 'reset' }, { kind: 'submit' }],
      expect: { value: 'a', form: { touched: false, valid: true, submitted: [['colour', 'a']] }, events: [changed('c')] } },
    { name: 'disabling the required field exempts it from validation and submission', states: ['disabled'],
      props: { ...field, value: '' }, steps: [{ kind: 'setProps', props: { disabled: true } }, { kind: 'submit' }],
      expect: { form: { valid: true, submitted: [] }, events: [] } },
  ];
}
