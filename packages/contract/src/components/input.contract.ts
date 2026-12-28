// Native single-line text entry. The observed value is the input's current string in every binding.
// The description IDs refer to elements in the consumer's document. Browser suites must supply
// the referenced elements and check their accessible description, not only the IDREF attribute.
// A consumer can include a character count among those descriptions. Its visible text may change
// with each edit; announce the settled count on blur. Browser suites must check live-region text
// mutations: the neutral runner only observes the final ARIA attributes and the input value.
import type { ComponentContract, Scenario } from '../types';
import { keyBinding, nativeControlStates, state } from '../scenarios/descriptors';

const label = 'Title';
const field = { label, name: 'title' };
const changed = (detail: string) => ({ name: 'changed', detail });
const plain = { role: null, tabindex: null, 'aria-invalid': null, 'aria-describedby': null };

const scenarios: Scenario[] = [
  {
    name: 'email uses native single-line email value sanitization',
    states: ['filled'],
    props: { label, type: 'email', value: '  a@b.test  ' },
    steps: [],
    expect: { value: 'a@b.test', events: [] },
  },
  {
    name: 'the native text input starts empty with a visible label and no error attributes',
    states: ['empty'],
    props: { label },
    steps: [],
    expect: { value: '', focus: null, aria: { root: plain }, events: [] },
  },
  {
    name: 'clicking the label focuses the input without editing it',
    states: ['focused'],
    props: { label },
    steps: [{ kind: 'click', target: 'label' }],
    expect: { value: '', focus: 'root', events: [] },
  },
  {
    name: 'typing and deleting emit the entire resulting value for each edit',
    states: ['filled', 'focused'],
    props: { label, value: '' },
    steps: [{ kind: 'type', target: 'root', text: 'ab' }, { kind: 'press', key: 'Backspace' }],
    expect: { value: 'a', focus: 'root', events: [changed('a'), changed('ab'), changed('a')] },
  },
  {
    name: 'an owner can replace and clear a value without emitting changed',
    states: ['filled', 'empty'],
    props: { label, value: 'First' },
    steps: [{ kind: 'setProps', props: { value: 'Second' } }, { kind: 'setProps', props: { value: '' } }],
    expect: { value: '', events: [] },
  },
  {
    name: 'an invalid input retains the hint and points to the error',
    states: ['invalid', 'described'],
    props: { label, describedBy: 'input-hint' },
    steps: [{ kind: 'setProps', props: { invalid: true, describedBy: 'input-hint input-error' } }],
    expect: { aria: { root: { 'aria-invalid': 'true', 'aria-describedby': 'input-hint input-error' } }, events: [] },
  },
  {
    name: 'clearing the error removes aria-invalid and keeps the remaining hint',
    states: ['described'],
    props: { label, invalid: true, describedBy: 'input-hint input-error' },
    steps: [{ kind: 'setProps', props: { invalid: false, describedBy: 'input-hint' } }],
    expect: { aria: { root: { 'aria-invalid': null, 'aria-describedby': 'input-hint' } }, events: [] },
  },
  {
    name: 'a disabled input ignores focus and emits no changes',
    states: ['disabled'],
    props: { label, disabled: true, value: 'Fixed' },
    steps: [{ kind: 'focus', target: 'root' }],
    expect: { value: 'Fixed', focus: null, events: [] },
  },
  {
    name: 'editing keeps the count associated without turning the input into a live region',
    states: ['counted', 'focused', 'filled'],
    props: { label, value: '', describedBy: 'input-count' },
    steps: [{ kind: 'type', target: 'root', text: 'ab' }],
    expect: {
      value: 'ab', focus: 'root', events: [changed('a'), changed('ab')],
      aria: { root: { 'aria-describedby': 'input-count', 'aria-live': null } },
    },
  },
  {
    name: 'leaving a counted input keeps the description available without emitting another edit',
    states: ['counted', 'filled'],
    props: { label, value: '', describedBy: 'input-count' },
    steps: [{ kind: 'type', target: 'root', text: 'a' }, { kind: 'blur', target: 'root' }],
    expect: {
      value: 'a', focus: null, events: [changed('a')],
      aria: { root: { 'aria-describedby': 'input-count', 'aria-live': null } },
    },
  },
  {
    name: 'a read-only input accepts focus and ignores editing keys',
    states: ['read-only', 'focused'],
    props: { label, readOnly: true, value: 'Fixed' },
    steps: [{ kind: 'focus', target: 'root' }, { kind: 'press', key: 'x' }, { kind: 'press', key: 'Backspace' }],
    expect: { value: 'Fixed', focus: 'root', events: [] },
  },
];

const formScenarios: Scenario[] = [
  {
    name: 'submit includes the initial named value',
    states: ['filled'],
    props: { ...field, value: 'Draft' },
    steps: [{ kind: 'submit' }],
    expect: { value: 'Draft', form: { submitted: [['title', 'Draft']], valid: true, touched: false }, events: [] },
  },
  {
    name: 'required rejects an empty value; the named empty string is still present in form data',
    states: ['required', 'empty'],
    props: { ...field, value: '', required: true },
    steps: [{ kind: 'submit' }],
    expect: { value: '', form: { valid: false, submitted: [['title', '']] }, events: [] },
  },
  {
    name: 'typing in a required field makes the edited value valid and submittable',
    states: ['required', 'filled'],
    props: { ...field, value: '', required: true },
    steps: [{ kind: 'type', target: 'root', text: 'hi' }, { kind: 'submit' }],
    expect: { value: 'hi', form: { valid: true, submitted: [['title', 'hi']] }, events: [changed('h'), changed('hi')] },
  },
  {
    name: 'focus alone leaves the field untouched',
    states: ['focused'],
    props: { ...field, value: '' },
    steps: [{ kind: 'focus', target: 'root' }],
    expect: { focus: 'root', form: { touched: false }, events: [] },
  },
  {
    name: 'leaving the field marks it touched even without an edit',
    states: ['touched'],
    props: { ...field, value: '' },
    steps: [{ kind: 'focus', target: 'root' }, { kind: 'blur', target: 'root' }],
    expect: { focus: null, form: { touched: true }, events: [] },
  },
  {
    name: 'reset restores the initial value and clears touched without another change',
    states: ['filled', 'touched'],
    props: { ...field, value: 'A' },
    steps: [
      { kind: 'press', target: 'root', key: 'End' }, { kind: 'press', key: 'b' }, { kind: 'blur', target: 'root' },
      { kind: 'reset' }, { kind: 'submit' },
    ],
    expect: { value: 'A', form: { submitted: [['title', 'A']], valid: true, touched: false }, events: [changed('Ab')] },
  },
  {
    name: 'disabling an empty required field excludes it from validation and submission',
    states: ['disabled'],
    props: { ...field, value: '', required: true },
    steps: [{ kind: 'setProps', props: { disabled: true } }, { kind: 'submit' }],
    expect: { value: '', form: { valid: true, submitted: [] }, events: [] },
  },
  {
    name: 'a read-only value is included on submit',
    states: ['read-only'],
    props: { ...field, value: 'Fixed', readOnly: true },
    steps: [{ kind: 'submit' }],
    expect: { value: 'Fixed', form: { valid: true, submitted: [['title', 'Fixed']] }, events: [] },
  },
];

export const contract: ComponentContract = {
  name: 'input',
  parts: ['root', 'label'],
  props: [
    { name: 'label', type: 'string', required: true, description: 'Visible label associated with the native input.' },
    { name: 'value', type: 'string', required: false, description: 'Text value. React supports controlled value and uncontrolled defaultValue. Angular supports the value input and forms through ControlValueAccessor.' },
    { name: 'type', type: "'text' | 'search' | 'email' | 'tel' | 'url' | 'password'", required: false, default: 'text', description: 'Native single-line text input type.' },
    { name: 'name', type: 'string', required: false, description: 'Native form field name used when submitting the value.' },
    { name: 'invalid', type: 'boolean', required: false, default: false, description: 'Marks the input with aria-invalid="true" when an error is presented. Omit the attribute when clear.' },
    { name: 'describedBy', type: 'string', required: false, description: 'Space-separated IDs of consumer-provided descriptions, including error text when applicable.' },
    { name: 'required', type: 'boolean', required: false, default: false, description: 'Requires a nonempty value for validation.' },
    { name: 'disabled', type: 'boolean', required: false, default: false, description: 'Disables editing, focus, validation and submission of this field.' },
    { name: 'readOnly', type: 'boolean', required: false, default: false, description: 'Prevents user edits while allowing focus and native form submission.' },
  ],
  events: [{ name: 'changed', payload: 'string', description: 'The entire new value after each user edit. Owner writes and resets emit no changed event.' }],
  states: [
    state('empty', 'The native value is the empty string.'),
    state('filled', 'The field contains text.'),
    ...nativeControlStates(),
    state('read-only', 'Focusable text that the user cannot edit.'),
    state('required', 'An editable required field validates its value.'),
    state('described', 'The native field refers to the consumer’s descriptive text.'),
    state('counted', 'A character count is associated with the field and can be announced on blur without interrupting typing.'),
    state('invalid', 'The input presents an error with aria-invalid and can reference its explanation.'),
    state('touched', 'Focus left the field since mount or reset.'),
  ],
  keyboard: [keyBinding('Backspace', 'root', 'Deletes the preceding character using native text editing.', 'APG Keyboard Interface: native text editing')],
  scenarios,
  formScenarios,
};
