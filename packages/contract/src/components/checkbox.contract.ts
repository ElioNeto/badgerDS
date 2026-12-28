// Contract of the checkbox: a native <input type="checkbox"> drawn from the tokens, inside a <label> that holds the
// visible text (the `label` prop, no built-in text), with the box in .bds-focus-room. Click on the box or the label and
// Space toggle it (APG Checkbox pattern). `indeterminate` is the native mixed state (exposed as aria-checked="mixed" by
// the browser); the user toggling the box clears it. `changed` carries the new checked value.
//
// The plain scenarios mount the checkbox alone, with an owner that keeps `checked` in step with `changed` (React
// controlled, Angular input plus internal state). The form scenarios mount it in a native form, once per binding:
// React controlled (`checked` + `onChanged`) and uncontrolled (`defaultChecked`), Angular reactive (`formControlName`)
// and template-driven (`ngModel`); there `checked` is the initial value of the form and `disabled` disables the form
// control. The observed value is the native `checked` and `indeterminate` of the input.
import type { ComponentContract, Scenario } from '../types';

const plain = { role: null, tabindex: null };
const value = (checked: boolean, indeterminate = false) => ({ checked, indeterminate });
const changed = (detail: boolean) => ({ name: 'changed', detail });
const label = 'Accept the terms';

const scenarios: Scenario[] = [
  {
    name: 'an unchecked checkbox is a native checkbox with its label',
    states: ['unchecked'],
    props: { label },
    steps: [],
    expect: { value: value(false), focus: null, aria: { root: plain, label: plain }, events: [] },
  },
  {
    name: 'clicking the box checks it, focuses it and emits changed',
    states: ['checked', 'focused'],
    props: { label, checked: false },
    steps: [{ kind: 'click', target: 'root' }],
    expect: { value: value(true), focus: 'root', aria: { root: plain }, events: [changed(true)] },
  },
  {
    name: 'clicking the label toggles the box',
    states: ['checked'],
    props: { label, checked: false },
    steps: [{ kind: 'click', target: 'label' }],
    expect: { value: value(true), events: [changed(true)] },
  },
  {
    name: 'Space toggles the focused checkbox',
    states: ['checked', 'focused'],
    props: { label },
    steps: [{ kind: 'press', key: ' ', target: 'root' }],
    expect: { value: value(true), focus: 'root', events: [changed(true)] },
  },
  {
    name: 'Space twice unchecks and checks again',
    states: ['unchecked', 'checked'],
    props: { label, checked: true },
    steps: [
      { kind: 'press', key: ' ', target: 'root' },
      { kind: 'press', key: ' ' },
    ],
    expect: { value: value(true), events: [changed(false), changed(true)] },
  },
  {
    name: 'the owner checks and unchecks it without an event',
    states: ['checked'],
    props: { label },
    steps: [
      { kind: 'setProps', props: { checked: true } },
      { kind: 'setProps', props: { checked: false } },
      { kind: 'setProps', props: { checked: true } },
    ],
    expect: { value: value(true), events: [] },
  },
  {
    name: 'indeterminate shows the mixed state',
    states: ['indeterminate'],
    props: { label, checked: false, indeterminate: true },
    steps: [],
    expect: { value: value(false, true), aria: { root: plain }, events: [] },
  },
  {
    name: 'toggling an indeterminate checkbox clears the mixed state',
    states: ['indeterminate', 'checked'],
    props: { label, checked: false, indeterminate: true },
    steps: [{ kind: 'press', key: ' ', target: 'root' }],
    expect: { value: value(true, false), events: [changed(true)] },
  },
  {
    name: 'the owner sets indeterminate later',
    states: ['indeterminate'],
    props: { label, checked: true },
    steps: [{ kind: 'setProps', props: { indeterminate: true } }],
    expect: { value: value(true, true), events: [] },
  },
  {
    name: 'a disabled checkbox is not focusable and ignores the label and Space',
    states: ['disabled'],
    props: { label, checked: true, disabled: true },
    steps: [
      { kind: 'focus', target: 'root' },
      { kind: 'click', target: 'label' },
      { kind: 'press', key: ' ' },
    ],
    expect: { value: value(true), focus: null, aria: { root: plain }, events: [] },
  },
];

const field = { label, name: 'accept' };
const on: [string, string] = ['accept', 'on'];

const formScenarios: Scenario[] = [
  {
    name: 'value: the initial value is rendered and submitted',
    states: ['checked'],
    props: { ...field, checked: true },
    steps: [{ kind: 'submit' }],
    expect: { value: value(true), form: { submitted: [on], touched: false, valid: true }, events: [] },
  },
  {
    name: 'value: an unchecked checkbox is not submitted',
    states: ['unchecked'],
    props: { ...field, checked: false },
    steps: [{ kind: 'submit' }],
    expect: { value: value(false), form: { submitted: [], valid: true }, events: [] },
  },
  {
    name: 'value: checking it changes what is submitted',
    states: ['checked'],
    props: { ...field, checked: false },
    steps: [{ kind: 'click', target: 'root' }, { kind: 'submit' }],
    expect: { value: value(true), form: { submitted: [on] }, events: [changed(true)] },
  },
  {
    name: 'validation: a required unchecked checkbox is invalid, and is still submitted without it',
    states: ['invalid'],
    props: { ...field, checked: false, required: true },
    steps: [{ kind: 'submit' }],
    expect: { form: { valid: false, submitted: [] } },
  },
  {
    name: 'validation: checking a required checkbox makes it valid',
    states: ['checked'],
    props: { ...field, checked: false, required: true },
    steps: [{ kind: 'press', key: ' ', target: 'root' }],
    expect: { value: value(true), form: { valid: true }, events: [changed(true)] },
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
    states: ['unchecked', 'touched'],
    props: { ...field, checked: false },
    steps: [{ kind: 'click', target: 'root' }, { kind: 'blur', target: 'root' }, { kind: 'reset' }],
    expect: { value: value(false), form: { touched: false, valid: true }, events: [changed(true)] },
  },
  {
    name: 'reset: an initially checked checkbox is checked and submitted again',
    states: ['checked'],
    props: { ...field, checked: true },
    steps: [{ kind: 'click', target: 'root' }, { kind: 'reset' }, { kind: 'submit' }],
    expect: { value: value(true), form: { submitted: [on], touched: false }, events: [changed(false)] },
  },
  {
    name: 'disabled: a disabled checkbox is neither submitted nor validated',
    states: ['disabled'],
    props: { ...field, checked: true, required: true, disabled: true },
    steps: [{ kind: 'submit' }],
    expect: { value: value(true), form: { submitted: [], valid: true }, events: [] },
  },
  {
    name: 'disabled: disabling it later takes it out of the submit',
    states: ['disabled'],
    props: { ...field, checked: true },
    steps: [{ kind: 'setProps', props: { disabled: true } }, { kind: 'submit' }],
    expect: { value: value(true), form: { submitted: [] } },
  },
];

export const contract: ComponentContract = {
  name: 'checkbox',
  parts: ['root', 'label'],
  props: [
    { name: 'label', type: 'string', required: true, description: 'Visible label and accessible name. The checkbox has no built-in text.' },
    {
      name: 'checked',
      type: 'boolean',
      required: false,
      default: false,
      description: 'Checked. React: controlled with onChanged, or `defaultChecked` uncontrolled. Angular: input that seeds the internal state; in a form, the form control value (ControlValueAccessor).',
    },
    { name: 'indeterminate', type: 'boolean', required: false, default: false, description: 'Native mixed state; cleared when the user toggles the box.' },
    { name: 'disabled', type: 'boolean', required: false, default: false, description: 'Native disabled: not focusable, not submitted, not validated. Angular forms: the disabled state of the control.' },
    { name: 'required', type: 'boolean', required: false, default: false, description: 'Must be checked: native required (constraint validation); Angular forms: a required error while unchecked.' },
    { name: 'name', type: 'string', required: false, description: 'Native name: with it the checked box is submitted as name=on.' },
  ],
  events: [{ name: 'changed', payload: 'boolean', description: 'The user toggled the box; the new checked value. Not emitted when the owner or the form sets the value.' }],
  states: [
    { name: 'unchecked', description: 'Empty box with the control border.' },
    { name: 'checked', description: 'Accent fill with the check glyph.' },
    { name: 'indeterminate', description: 'Accent fill with the indeterminate glyph; native mixed state.' },
    { name: 'focused', description: 'Has focus; the ring is drawn on :focus-visible inside .bds-focus-room.' },
    { name: 'disabled', description: 'Native disabled.' },
    { name: 'invalid', description: 'Required and unchecked: the form reports a validation error.' },
    { name: 'touched', description: 'Focus left the box since mount or the last reset.' },
  ],
  keyboard: [{ key: ' ', target: 'root', effect: 'Toggles the checked state (emits changed) and clears indeterminate.', apg: 'APG Checkbox pattern' }],
  scenarios,
  formScenarios,
};
