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
import { keyBinding, nativeControlStates, state } from '../scenarios/descriptors';
import { checkableFormScenarios, checkedProp, disabledCheckableProp } from '../scenarios/checkable-form';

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

const formScenarios = checkableFormScenarios({
  field: { label, name: 'accept' },
  checkedState: 'checked',
  uncheckedState: 'unchecked',
  observe: value,
  titles: {
    uncheckedSubmit: 'value: an unchecked checkbox is not submitted',
    changedSubmit: 'value: checking it changes what is submitted',
    requiredUnchecked: 'validation: a required unchecked checkbox is invalid, and is still submitted without it',
    requiredChecked: 'validation: checking a required checkbox makes it valid',
    checkedReset: 'reset: an initially checked checkbox is checked and submitted again',
    disabledSubmit: 'disabled: a disabled checkbox is neither submitted nor validated',
  },
});

export const contract: ComponentContract = {
  name: 'checkbox',
  parts: ['root', 'label'],
  props: [
    { name: 'label', type: 'string', required: true, description: 'Visible label and accessible name. The checkbox has no built-in text.' },
    checkedProp('Checked'),
    { name: 'indeterminate', type: 'boolean', required: false, default: false, description: 'Native mixed state; cleared when the user toggles the box.' },
    disabledCheckableProp(),
    { name: 'required', type: 'boolean', required: false, default: false, description: 'Must be checked: native required (constraint validation); Angular forms: a required error while unchecked.' },
    { name: 'name', type: 'string', required: false, description: 'Native name: with it the checked box is submitted as name=on.' },
  ],
  events: [{ name: 'changed', payload: 'boolean', description: 'The user toggled the box; the new checked value. Not emitted when the owner or the form sets the value.' }],
  states: [
    state('unchecked', 'Empty box with the control border.'),
    state('checked', 'Accent fill with the check glyph.'),
    state('indeterminate', 'Accent fill with the indeterminate glyph; native mixed state.'),
    ...nativeControlStates(),
    state('invalid', 'Required and unchecked: the form reports a validation error.'),
    state('touched', 'Focus left the box since mount or the last reset.'),
  ],
  keyboard: [keyBinding(' ', 'root', 'Toggles the checked state (emits changed) and clears indeterminate.', 'APG Checkbox pattern')],
  scenarios,
  formScenarios,
};
