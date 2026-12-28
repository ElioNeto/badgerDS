// Contract of the button: a native <button> with a visible label (the `label` prop, no built-in text), two variants
// and two sizes from the tokens. Click, Enter and Space activate it (APG Button pattern). `disabled` is the native
// attribute, so a disabled button leaves the tab order and emits nothing. `loading` keeps the button focusable and its
// label in place, announces the busy state with aria-busy="true" and swallows activation (no `click`, no form submit).
// The `click` event is the DOM click (React `onClick`, Angular `(click)` on the host); its detail is not observed
// (null). The observed value is the label text.
import type { ComponentContract, Scenario } from '../types';

export const buttonVariants = ['primary', 'secondary'] as const;

/** Sizes: the minimum block and inline size of the button, from the spacing tokens (sm 24px, md 32px). */
export const buttonSizes = { sm: '--space-5', md: '--space-6' } as const;

const idle = { role: null, tabindex: null, 'aria-busy': null };
const busy = { role: null, tabindex: null, 'aria-busy': 'true' };
const click = { name: 'click', detail: null };

const scenarios: Scenario[] = [
  {
    name: 'a button is a native button with its label',
    states: ['primary', 'size-md'],
    props: { label: 'Save' },
    steps: [],
    expect: { value: 'Save', focus: null, aria: { root: idle }, events: [] },
  },
  {
    name: 'clicking activates the button and focuses it',
    states: ['primary', 'focused'],
    props: { label: 'Save', variant: 'primary', size: 'md' },
    steps: [{ kind: 'click', target: 'root' }],
    expect: { focus: 'root', events: [click] },
  },
  {
    name: 'Enter activates the focused button',
    states: ['focused'],
    props: { label: 'Save' },
    steps: [{ kind: 'press', key: 'Enter', target: 'root' }],
    expect: { focus: 'root', aria: { root: idle }, events: [click] },
  },
  {
    name: 'Space activates the focused button',
    states: ['focused'],
    props: { label: 'Save' },
    steps: [{ kind: 'press', key: ' ', target: 'root' }],
    expect: { focus: 'root', events: [click] },
  },
  {
    name: 'a small secondary button keeps its label',
    states: ['secondary', 'size-sm'],
    props: { label: 'Cancel', variant: 'secondary', size: 'sm' },
    steps: [{ kind: 'click', target: 'root' }],
    expect: { value: 'Cancel', aria: { root: idle }, events: [click] },
  },
  {
    name: 'a loading button stays focusable, announces busy, keeps its label and emits nothing',
    states: ['loading', 'focused'],
    props: { label: 'Save', loading: true },
    steps: [
      { kind: 'focus', target: 'root' },
      { kind: 'press', key: 'Enter' },
      { kind: 'press', key: ' ' },
      { kind: 'click', target: 'root' },
    ],
    expect: { value: 'Save', focus: 'root', aria: { root: busy }, events: [] },
  },
  {
    name: 'finishing loading lets activation through again',
    states: ['loading', 'primary'],
    props: { label: 'Save', loading: true },
    steps: [
      { kind: 'setProps', props: { loading: false } },
      { kind: 'click', target: 'root' },
    ],
    expect: { aria: { root: idle }, events: [click] },
  },
  {
    name: 'starting to load keeps focus on the button',
    states: ['loading'],
    props: { label: 'Save' },
    steps: [
      { kind: 'focus', target: 'root' },
      { kind: 'setProps', props: { loading: true } },
    ],
    expect: { focus: 'root', aria: { root: busy }, events: [] },
  },
  {
    name: 'a disabled button is not focusable and emits nothing',
    states: ['disabled'],
    props: { label: 'Save', disabled: true },
    steps: [
      { kind: 'focus', target: 'root' },
      { kind: 'press', key: 'Enter' },
    ],
    expect: { value: 'Save', focus: null, aria: { root: idle }, events: [] },
  },
];

export const contract: ComponentContract = {
  name: 'button',
  parts: ['root'],
  props: [
    { name: 'label', type: 'string', required: true, description: 'Visible label and accessible name. The button has no built-in text.' },
    { name: 'variant', type: '"primary" | "secondary"', required: false, default: 'primary', description: 'Visual emphasis, from the tokens.' },
    { name: 'size', type: '"sm" | "md"', required: false, default: 'md', description: 'Minimum size: sm 24px, md 32px (spacing tokens).' },
    { name: 'disabled', type: 'boolean', required: false, default: false, description: 'Native disabled: out of the tab order, no activation, not a form submitter.' },
    { name: 'loading', type: 'boolean', required: false, default: false, description: 'Busy: aria-busy="true", stays focusable with its label, activation is swallowed.' },
    { name: 'type', type: '"button" | "submit" | "reset"', required: false, default: 'button', description: 'Native type. The default is "button", so a button never submits a form by accident.' },
  ],
  events: [{ name: 'click', payload: 'MouseEvent', description: 'Activation (pointer, Enter or Space). Not emitted while disabled or loading.' }],
  states: [
    { name: 'primary', description: 'Accent fill (button.primary tokens).' },
    { name: 'secondary', description: 'Raised surface with the control border.' },
    { name: 'size-sm', description: 'Minimum size --space-5 (24px).' },
    { name: 'size-md', description: 'Minimum size --space-6 (32px).' },
    { name: 'focused', description: 'Has focus; the ring is drawn on :focus-visible inside .bds-focus-room.' },
    { name: 'disabled', description: 'Native disabled.' },
    { name: 'loading', description: 'aria-busy="true", a decorative spinner next to the label.' },
  ],
  keyboard: [
    { key: 'Enter', target: 'root', effect: 'Activates the button (emits click), unless loading.', apg: 'APG Button pattern' },
    { key: ' ', target: 'root', effect: 'Activates the button (emits click), unless loading.', apg: 'APG Button pattern' },
  ],
  scenarios,
};
