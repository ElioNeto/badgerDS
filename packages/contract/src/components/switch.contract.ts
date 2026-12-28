// Contract of the switch: a native <input type="checkbox" role="switch"> drawn as a track and a thumb from the tokens,
// inside a <label> that holds the visible text (the `label` prop, no built-in text), with the track in
// .bds-focus-room. Click on the track or the label and Space toggle it (APG Switch pattern; Enter, optional there, is
// not bound, as on the native checkbox). The browser exposes the native checked state as the switch's on/off state, so
// no aria-checked is set. `changed` carries the new value. The form binding is the checkbox's (see
// checkbox.contract.ts): `checked` is the initial value of the form and `disabled` disables the form control. The
// observed value is the native `checked` of the input.
import type { ComponentContract, Scenario } from '../types';
import { keyBinding, nativeControlStates, state } from '../scenarios/descriptors';
import { checkableFormScenarios, checkedProp, disabledCheckableProp } from '../scenarios/checkable-form';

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

const formScenarios = checkableFormScenarios({
  field: { label, name: 'notify' },
  checkedState: 'on',
  uncheckedState: 'off',
  observe: (checked) => checked,
  titles: {
    uncheckedSubmit: 'value: an off switch is not submitted',
    changedSubmit: 'value: turning it on changes what is submitted',
    requiredUnchecked: 'validation: a required switch that is off is invalid',
    requiredChecked: 'validation: turning a required switch on makes it valid',
    checkedReset: 'reset: an initially on switch is on and submitted again',
    disabledSubmit: 'disabled: a disabled switch is neither submitted nor validated',
  },
});

export const contract: ComponentContract = {
  name: 'switch',
  parts: ['root', 'label'],
  props: [
    { name: 'label', type: 'string', required: true, description: 'Visible label and accessible name. The switch has no built-in text.' },
    checkedProp('On'),
    disabledCheckableProp(),
    { name: 'required', type: 'boolean', required: false, default: false, description: 'Must be on: native required (constraint validation); Angular forms: a required error while off.' },
    { name: 'name', type: 'string', required: false, description: 'Native name: with it an on switch is submitted as name=on.' },
  ],
  events: [{ name: 'changed', payload: 'boolean', description: 'The user toggled the switch; the new value. Not emitted when the owner or the form sets the value.' }],
  states: [
    state('off', 'Track with the control border, thumb at the start.'),
    state('on', 'Accent track, thumb at the end.'),
    ...nativeControlStates(),
    state('invalid', 'Required and off: the form reports a validation error.'),
    state('touched', 'Focus left the switch since mount or the last reset.'),
  ],
  keyboard: [keyBinding(' ', 'root', 'Toggles the switch (emits changed).', 'APG Switch pattern')],
  scenarios,
  formScenarios,
};
