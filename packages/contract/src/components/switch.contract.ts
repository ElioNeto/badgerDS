// Contract of the switch: a native <input type="checkbox" role="switch"> drawn as a track and a thumb from the tokens,
// inside a <label> that holds the visible text (the `label` prop, no built-in text), with the track in
// .bds-focus-room. Click on the track or the label and Space toggle it (APG Switch pattern; Enter, optional there, is
// not bound, as on the native checkbox). The browser exposes the native checked state as the switch's on/off state, so
// no aria-checked is set. `changed` carries the new value. The form binding is the checkbox's (see
// checkbox.contract.ts): `checked` is the initial value of the form and `disabled` disables the form control. The
// observed value is the native `checked` of the input.
import type { ComponentContract, Scenario } from '../types';

const plain = { role: null, tabindex: null };
const switchRole = { role: 'switch', tabindex: null };
const changed = (detail: boolean) => ({ name: 'changed', detail });
const label = 'Notifications';

const scenarios: Scenario[] = [
  {
    name: 'an off switch is a native checkbox with the switch role and its label',
    states: ['off'],
    props: { label },
    steps: [],
    expect: { value: false, focus: null, aria: { root: switchRole, label: plain }, events: [] },
  },
  {
    name: 'clicking the track turns it on, focuses it and emits changed',
    states: ['on', 'focused'],
    props: { label, checked: false },
    steps: [{ kind: 'click', target: 'root' }],
    expect: { value: true, focus: 'root', aria: { root: switchRole }, events: [changed(true)] },
  },
  {
    name: 'clicking the label toggles the switch',
    states: ['on'],
    props: { label, checked: false },
    steps: [{ kind: 'click', target: 'label' }],
    expect: { value: true, events: [changed(true)] },
  },
  {
    name: 'Space toggles the focused switch',
    states: ['on', 'focused'],
    props: { label },
    steps: [{ kind: 'press', key: ' ', target: 'root' }],
    expect: { value: true, focus: 'root', events: [changed(true)] },
  },
  {
    name: 'Space twice turns it off and on again',
    states: ['off', 'on'],
    props: { label, checked: true },
    steps: [
      { kind: 'press', key: ' ', target: 'root' },
      { kind: 'press', key: ' ' },
    ],
    expect: { value: true, events: [changed(false), changed(true)] },
  },
  {
    name: 'the owner turns it on and off without an event',
    states: ['on'],
    props: { label },
    steps: [
      { kind: 'setProps', props: { checked: true } },
      { kind: 'setProps', props: { checked: false } },
      { kind: 'setProps', props: { checked: true } },
    ],
    expect: { value: true, aria: { root: switchRole }, events: [] },
  },
  {
    name: 'a disabled switch is not focusable and ignores the label and Space',
    states: ['disabled'],
    props: { label, checked: true, disabled: true },
    steps: [
      { kind: 'focus', target: 'root' },
      { kind: 'click', target: 'label' },
      { kind: 'press', key: ' ' },
    ],
    expect: { value: true, focus: null, aria: { root: switchRole }, events: [] },
  },
];

const field = { label, name: 'notify' };
const on: [string, string] = ['notify', 'on'];

const formScenarios: Scenario[] = [
  {
    name: 'value: the initial value is rendered and submitted',
    states: ['on'],
    props: { ...field, checked: true },
    steps: [{ kind: 'submit' }],
    expect: { value: true, form: { submitted: [on], touched: false, valid: true }, events: [] },
  },
  {
    name: 'value: an off switch is not submitted',
    states: ['off'],
    props: { ...field, checked: false },
    steps: [{ kind: 'submit' }],
    expect: { value: false, form: { submitted: [], valid: true }, events: [] },
  },
  {
    name: 'value: turning it on changes what is submitted',
    states: ['on'],
    props: { ...field, checked: false },
    steps: [{ kind: 'click', target: 'root' }, { kind: 'submit' }],
    expect: { value: true, form: { submitted: [on] }, events: [changed(true)] },
  },
  {
    name: 'validation: a required switch that is off is invalid',
    states: ['invalid'],
    props: { ...field, checked: false, required: true },
    steps: [{ kind: 'submit' }],
    expect: { form: { valid: false, submitted: [] } },
  },
  {
    name: 'validation: turning a required switch on makes it valid',
    states: ['on'],
    props: { ...field, checked: false, required: true },
    steps: [{ kind: 'press', key: ' ', target: 'root' }],
    expect: { value: true, form: { valid: true }, events: [changed(true)] },
  },
  {
    name: 'touched: focus alone does not touch it',
    states: ['focused'],
    props: { ...field, checked: false },
    steps: [{ kind: 'focus', target: 'root' }],
    expect: { focus: 'root', form: { touched: false } },
  },
  {
    name: 'touched: leaving it touches it',
    states: ['touched'],
    props: { ...field, checked: false },
    steps: [
      { kind: 'focus', target: 'root' },
      { kind: 'blur', target: 'root' },
    ],
    expect: { focus: null, form: { touched: true }, events: [] },
  },
  {
    name: 'reset: restores the initial value and clears touched, without an event',
    states: ['off', 'touched'],
    props: { ...field, checked: false },
    steps: [{ kind: 'click', target: 'root' }, { kind: 'blur', target: 'root' }, { kind: 'reset' }],
    expect: { value: false, form: { touched: false, valid: true }, events: [changed(true)] },
  },
  {
    name: 'reset: an initially on switch is on and submitted again',
    states: ['on'],
    props: { ...field, checked: true },
    steps: [{ kind: 'click', target: 'root' }, { kind: 'reset' }, { kind: 'submit' }],
    expect: { value: true, form: { submitted: [on], touched: false }, events: [changed(false)] },
  },
  {
    name: 'disabled: a disabled switch is neither submitted nor validated',
    states: ['disabled'],
    props: { ...field, checked: true, required: true, disabled: true },
    steps: [{ kind: 'submit' }],
    expect: { value: true, form: { submitted: [], valid: true }, events: [] },
  },
  {
    name: 'disabled: disabling it later takes it out of the submit',
    states: ['disabled'],
    props: { ...field, checked: true },
    steps: [{ kind: 'setProps', props: { disabled: true } }, { kind: 'submit' }],
    expect: { value: true, form: { submitted: [] } },
  },
];

export const contract: ComponentContract = {
  name: 'switch',
  parts: ['root', 'label'],
  props: [
    { name: 'label', type: 'string', required: true, description: 'Visible label and accessible name. The switch has no built-in text.' },
    {
      name: 'checked',
      type: 'boolean',
      required: false,
      default: false,
      description: 'On. React: controlled with onChanged, or `defaultChecked` uncontrolled. Angular: input that seeds the internal state; in a form, the form control value (ControlValueAccessor).',
    },
    { name: 'disabled', type: 'boolean', required: false, default: false, description: 'Native disabled: not focusable, not submitted, not validated. Angular forms: the disabled state of the control.' },
    { name: 'required', type: 'boolean', required: false, default: false, description: 'Must be on: native required (constraint validation); Angular forms: a required error while off.' },
    { name: 'name', type: 'string', required: false, description: 'Native name: with it an on switch is submitted as name=on.' },
  ],
  events: [{ name: 'changed', payload: 'boolean', description: 'The user toggled the switch; the new value. Not emitted when the owner or the form sets the value.' }],
  states: [
    { name: 'off', description: 'Track with the control border, thumb at the start.' },
    { name: 'on', description: 'Accent track, thumb at the end.' },
    { name: 'focused', description: 'Has focus; the ring is drawn on :focus-visible inside .bds-focus-room.' },
    { name: 'disabled', description: 'Native disabled.' },
    { name: 'invalid', description: 'Required and off: the form reports a validation error.' },
    { name: 'touched', description: 'Focus left the switch since mount or the last reset.' },
  ],
  keyboard: [{ key: ' ', target: 'root', effect: 'Toggles the switch (emits changed).', apg: 'APG Switch pattern' }],
  scenarios,
  formScenarios,
};
