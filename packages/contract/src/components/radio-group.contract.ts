// Contract of the radio group: a native <fieldset role="radiogroup"> named by its <legend> (the `label` prop) that holds
// `Radio` children, each a native <input type="radio"> drawn from the tokens inside a <label> with its own text, the
// circle in .bds-focus-room. The radios share one native name (the `name` prop, or a generated one), so the browser
// gives the group the APG Radio Group keyboard: Tab enters on the checked radio (or the first) and leaves the group,
// the arrows move focus and selection to the next or previous enabled radio, wrapping, and Space selects the focused
// radio. A disabled group is a disabled fieldset: no radio is focusable or submitted. `changed` carries the value of the
// radio the user selected.
//
// The scenarios mount a group with three radios, given by the adapter-only `options` fixture (the `Radio` children: React children,
// Angular projected content). The plain scenarios keep `value` in step with `changed`; the form scenarios mount the
// group in a native form once per binding (React controlled `value` and uncontrolled `defaultValue`, Angular reactive
// and template-driven), where `value` is the initial value of the form (`null`: nothing selected) and `disabled`
// disables the form control. The observed value is the value of the checked radio, or `null`.
import type { ComponentContract, JsonValue, Scenario } from '../types';

const plain = { role: null, tabindex: null };
const changed = (detail: string) => ({ name: 'changed', detail });
const label = 'Choice';

const options = (disabled?: string): JsonValue =>
  [
    { value: 'a', label: 'First' },
    { value: 'b', label: 'Second' },
    { value: 'c', label: 'Third' },
  ].map((option) => (option.value === disabled ? { ...option, disabled: true } : option));

const group = { label, options: options() };
const press = (key: string, target: string) => ({ kind: 'press', key, target }) as const;

const scenarios: Scenario[] = [
  {
    name: 'a group with no selection is a radiogroup named by its legend, its radios native',
    states: ['none-selected'],
    props: { ...group },
    steps: [],
    expect: {
      value: null,
      focus: null,
      aria: { root: { role: 'radiogroup', tabindex: null }, label: plain, 'radio-a': plain, 'radio-b': plain, 'radio-c': plain },
      events: [],
    },
  },
  {
    name: 'the value checks its radio',
    states: ['selected'],
    props: { ...group, value: 'b' },
    steps: [],
    expect: { value: 'b', events: [] },
  },
  {
    name: 'clicking a radio selects it, focuses it and emits changed',
    states: ['selected', 'focused'],
    props: { ...group, value: 'a' },
    steps: [{ kind: 'click', target: 'radio-c' }],
    expect: { value: 'c', focus: 'radio-c', events: [changed('c')] },
  },
  {
    name: 'clicking the checked radio emits nothing',
    states: ['selected', 'focused'],
    props: { ...group, value: 'a' },
    steps: [{ kind: 'click', target: 'radio-a' }],
    expect: { value: 'a', focus: 'radio-a', events: [] },
  },
  {
    name: 'ArrowDown moves focus and selection to the next radio',
    states: ['selected', 'focused'],
    props: { ...group, value: 'a' },
    steps: [press('ArrowDown', 'radio-a')],
    expect: { value: 'b', focus: 'radio-b', events: [changed('b')] },
  },
  {
    name: 'ArrowRight moves focus and selection to the next radio',
    states: ['selected', 'focused'],
    props: { ...group, value: 'b' },
    steps: [press('ArrowRight', 'radio-b')],
    expect: { value: 'c', focus: 'radio-c', events: [changed('c')] },
  },
  {
    name: 'ArrowDown on the last radio wraps to the first',
    states: ['selected', 'focused'],
    props: { ...group, value: 'c' },
    steps: [press('ArrowDown', 'radio-c')],
    expect: { value: 'a', focus: 'radio-a', events: [changed('a')] },
  },
  {
    name: 'ArrowUp on the first radio wraps to the last',
    states: ['selected', 'focused'],
    props: { ...group, value: 'a' },
    steps: [press('ArrowUp', 'radio-a')],
    expect: { value: 'c', focus: 'radio-c', events: [changed('c')] },
  },
  {
    name: 'ArrowLeft moves focus and selection to the previous radio',
    states: ['selected', 'focused'],
    props: { ...group, value: 'b' },
    steps: [press('ArrowLeft', 'radio-b')],
    expect: { value: 'a', focus: 'radio-a', events: [changed('a')] },
  },
  {
    name: 'the arrows skip a disabled radio',
    states: ['option-disabled', 'selected'],
    props: { label, options: options('b'), value: 'a' },
    steps: [press('ArrowDown', 'radio-a'), press('ArrowUp', 'radio-c')],
    expect: { value: 'a', focus: 'radio-a', events: [changed('c'), changed('a')] },
  },
  {
    name: 'Space selects the focused radio when none is selected',
    states: ['none-selected', 'selected', 'focused'],
    props: { ...group, value: null },
    steps: [press(' ', 'radio-b')],
    expect: { value: 'b', focus: 'radio-b', events: [changed('b')] },
  },
  {
    name: 'the owner changes and clears the value without an event',
    states: ['selected', 'none-selected'],
    props: { ...group, value: 'a' },
    steps: [
      { kind: 'setProps', props: { value: 'c' } },
      { kind: 'setProps', props: { value: null } },
      { kind: 'setProps', props: { value: 'b' } },
    ],
    expect: { value: 'b', events: [] },
  },
  {
    name: 'a disabled group has no focusable radio and ignores clicks and keys',
    states: ['disabled'],
    props: { ...group, value: 'a', disabled: true },
    steps: [
      { kind: 'focus', target: 'radio-a' },
      { kind: 'click', target: 'radio-b' },
      { kind: 'press', key: 'ArrowDown' },
    ],
    expect: { value: 'a', focus: null, aria: { root: { role: 'radiogroup', tabindex: null } }, events: [] },
  },
];

const field = { label, name: 'choice', options: options() };

const formScenarios: Scenario[] = [
  {
    name: 'required: a checked radio that becomes disabled still satisfies the group but is omitted from FormData',
    states: ['option-disabled', 'selected'],
    props: { ...field, required: true, value: 'a' },
    steps: [{ kind: 'setProps', props: { options: options('a') } }, { kind: 'submit' }],
    expect: { value: 'a', form: { valid: true, submitted: [] }, events: [] },
  },
  {
    name: 'required: removing the checked radio leaves the remaining enabled radio missing a selection',
    states: ['invalid', 'none-selected'],
    props: { ...field, required: true, value: 'a' },
    steps: [{ kind: 'setProps', props: { options: [{ value: 'b', label: 'Second' }] } }, { kind: 'submit' }],
    expect: { value: null, form: { valid: false, submitted: [] }, events: [] },
  },
  {
    name: 'required: removing all radios leaves no native control to validate or submit',
    states: ['none-selected'],
    props: { ...field, required: true, value: 'a' },
    steps: [{ kind: 'setProps', props: { options: [] } }, { kind: 'submit' }],
    expect: { value: null, form: { valid: true, submitted: [] }, events: [] },
  },
  {
    name: 'required: a group with only disabled options has no candidate for constraint validation',
    states: ['option-disabled', 'none-selected'],
    props: { ...field, required: true, value: null, options: [{ value: 'a', label: 'First', disabled: true }] },
    steps: [{ kind: 'submit' }],
    expect: { value: null, form: { valid: true, submitted: [] }, events: [] },
  },
  {
    name: 'required: an explicitly selected empty string is a submitted radio value',
    states: ['selected'],
    props: { ...field, required: true, value: '', options: [{ value: '', label: 'Empty' }, { value: 'a', label: 'First' }] },
    steps: [{ kind: 'submit' }],
    expect: { value: '', form: { valid: true, submitted: [['choice', '']] }, events: [] },
  },
  {
    name: 'value: the initial value is rendered and submitted',
    states: ['selected'],
    props: { ...field, value: 'b' },
    steps: [{ kind: 'submit' }],
    expect: { value: 'b', form: { submitted: [['choice', 'b']], touched: false, valid: true }, events: [] },
  },
  {
    name: 'value: a group with no selection is not submitted',
    states: ['none-selected'],
    props: { ...field, value: null },
    steps: [{ kind: 'submit' }],
    expect: { value: null, form: { submitted: [], valid: true }, events: [] },
  },
  {
    name: 'value: selecting a radio changes what is submitted',
    states: ['selected'],
    props: { ...field, value: 'a' },
    steps: [{ kind: 'click', target: 'radio-c' }, { kind: 'submit' }],
    expect: { value: 'c', form: { submitted: [['choice', 'c']] }, events: [changed('c')] },
  },
  {
    name: 'validation: a required group with no selection is invalid',
    states: ['invalid'],
    props: { ...field, value: null, required: true },
    steps: [{ kind: 'submit' }],
    expect: { aria: { root: { 'aria-required': 'true' } }, form: { valid: false, submitted: [] } },
  },
  {
    name: 'validation: selecting a radio of a required group makes it valid',
    states: ['selected'],
    props: { ...field, value: null, required: true },
    steps: [press(' ', 'radio-a')],
    expect: { value: 'a', form: { valid: true }, events: [changed('a')] },
  },
  {
    name: 'touched: moving focus inside the group does not touch it',
    states: ['focused'],
    props: { ...field, value: 'a' },
    steps: [press('ArrowDown', 'radio-a')],
    expect: { focus: 'radio-b', form: { touched: false }, events: [changed('b')] },
  },
  {
    name: 'touched: leaving the group touches it',
    states: ['touched'],
    props: { ...field, value: 'a' },
    steps: [
      { kind: 'focus', target: 'radio-a' },
      { kind: 'blur', target: 'radio-a' },
    ],
    expect: { focus: null, form: { touched: true }, events: [] },
  },
  {
    name: 'reset: restores the initial value and clears touched, without an event',
    states: ['selected', 'touched'],
    props: { ...field, value: 'a' },
    steps: [press('ArrowDown', 'radio-a'), { kind: 'blur', target: 'radio-b' }, { kind: 'reset' }, { kind: 'submit' }],
    expect: { value: 'a', form: { touched: false, valid: true, submitted: [['choice', 'a']] }, events: [changed('b')] },
  },
  {
    name: 'reset: a group with no initial selection is cleared again',
    states: ['none-selected'],
    props: { ...field, value: null },
    steps: [{ kind: 'click', target: 'radio-b' }, { kind: 'reset' }],
    expect: { value: null, form: { touched: false }, events: [changed('b')] },
  },
  {
    name: 'disabled: a disabled group is neither submitted nor validated',
    states: ['disabled'],
    props: { ...field, value: 'a', required: true, disabled: true },
    steps: [{ kind: 'submit' }],
    expect: { value: 'a', form: { submitted: [], valid: true }, events: [] },
  },
  {
    name: 'disabled: disabling the group later takes it out of the submit',
    states: ['disabled'],
    props: { ...field, value: 'a' },
    steps: [{ kind: 'setProps', props: { disabled: true } }, { kind: 'submit' }],
    expect: { value: 'a', form: { submitted: [] } },
  },
];

export const contract: ComponentContract = {
  name: 'radio-group',
  parts: ['root', 'label', 'radio-a', 'radio-b', 'radio-c'],
  props: [
    { name: 'label', type: 'string', required: true, description: 'Visible legend and accessible name of the group. The group has no built-in text.' },
    {
      name: 'value',
      type: 'string | null',
      required: false,
      description: 'Value of the checked radio (null: none). React: controlled with onChanged, or `defaultValue` uncontrolled. Angular: input that seeds the internal state; in a form, the form control value (ControlValueAccessor).',
    },
    { name: 'name', type: 'string', required: false, description: 'Native name of every radio; submitted as name=value. Generated when absent, so the radios always form one group.' },
    { name: 'disabled', type: 'boolean', required: false, default: false, description: 'Native disabled fieldset: no radio is focusable, submitted or validated. Angular forms: the disabled state of the control.' },
    { name: 'required', type: 'boolean', required: false, default: false, description: 'When any radio is enabled, one must be checked. A checked empty string is submitted as an empty value; a checked disabled radio satisfies required but is omitted from submission.' },
  ],
  fixtureProps: [
    {
      name: 'options',
      type: 'Array<{ value: string; label: string; disabled?: boolean }>',
      required: true,
      description: 'The Radio children of the group in the scenarios: each Radio has its own value, label (visible text) and disabled.',
    },
  ],
  events: [{ name: 'changed', payload: 'string', description: 'The user selected a radio; its value. Not emitted when the owner or the form sets the value.' }],
  states: [
    { name: 'none-selected', description: 'No radio is checked.' },
    { name: 'selected', description: 'One radio is checked: accent ring and dot.' },
    { name: 'focused', description: 'A radio has focus; the ring is drawn on :focus-visible inside .bds-focus-room.' },
    { name: 'disabled', description: 'Disabled fieldset: every radio is disabled.' },
    { name: 'option-disabled', description: 'One radio is disabled; the arrows skip it.' },
    { name: 'invalid', description: 'Required with no selection: the form reports a validation error.' },
    { name: 'touched', description: 'Focus left the group since mount or the last reset.' },
  ],
  keyboard: [
    { key: 'ArrowDown', target: 'radio-a', effect: 'Focuses and checks the next enabled radio, wrapping to the first (emits changed).', apg: 'APG Radio Group pattern' },
    { key: 'ArrowRight', target: 'radio-b', effect: 'Same as ArrowDown.', apg: 'APG Radio Group pattern' },
    { key: 'ArrowUp', target: 'radio-a', effect: 'Focuses and checks the previous enabled radio, wrapping to the last (emits changed).', apg: 'APG Radio Group pattern' },
    { key: 'ArrowLeft', target: 'radio-b', effect: 'Same as ArrowUp.', apg: 'APG Radio Group pattern' },
    { key: ' ', target: 'radio-b', effect: 'Checks the focused radio if it is not checked (emits changed).', apg: 'APG Radio Group pattern' },
  ],
  scenarios,
  formScenarios,
};
