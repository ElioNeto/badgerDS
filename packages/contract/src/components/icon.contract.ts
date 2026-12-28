// Contract of the icon: an inline SVG glyph on a 24x24 grid, drawn with currentColor. With a non-empty `label` it is
// an image with that accessible name; without one it is decorative and hidden from assistive technology. It never
// takes focus, so it has no keyboard map.
import type { ComponentContract, Scenario } from '../types';

/**
 * The glyph of each agent state (ADR-0002). PROVISIONAL names, pending the author's confirmation: renaming a glyph is
 * its line here plus the same line in the glyphs.ts of packages/react and packages/angular (the icon suites and the
 * parity suite fail while they disagree).
 */
export const stateIconNames = {
  running: 'state-running',
  'awaiting-approval': 'state-awaiting-approval',
  denied: 'state-denied',
  'limit-reached': 'state-limit-reached',
  done: 'state-done',
  'account-switched': 'state-account-switched',
} as const;

/** Every glyph: the generic ones, then the agent-state ones. */
export const iconNames = [
  'check',
  'indeterminate',
  'chevron-down',
  'chevron-right',
  'close',
  'info',
  'warning',
  'error',
  'arrow-up',
  'arrow-down',
  'search',
  stateIconNames.running,
  stateIconNames['awaiting-approval'],
  stateIconNames.denied,
  stateIconNames['limit-reached'],
  stateIconNames.done,
  stateIconNames['account-switched'],
] as const;

export type IconName = (typeof iconNames)[number];

/** Sizes, each mapped to a step of the spacing scale of the tokens (sm 16px, md 24px, lg 32px). */
export const iconSizes = { sm: '--space-4', md: '--space-5', lg: '--space-6' } as const;

const decorative = { role: null, 'aria-label': null, 'aria-hidden': 'true' };
const image = (label: string) => ({ role: 'img', 'aria-label': label, 'aria-hidden': null });

const scenarios: Scenario[] = [
  {
    name: 'a labelled icon is an image named by its label',
    states: ['labelled', 'size-md'],
    props: { name: 'info', label: 'Information', size: 'md' },
    steps: [],
    expect: { value: null, focus: null, aria: { root: image('Information') }, events: [] },
  },
  {
    name: 'an icon without a label is decorative and hidden',
    states: ['decorative', 'size-md'],
    props: { name: 'check', size: 'md' },
    steps: [],
    expect: { value: null, focus: null, aria: { root: decorative }, events: [] },
  },
  {
    name: 'an empty label leaves the icon decorative',
    states: ['decorative', 'size-sm'],
    props: { name: 'search', label: '', size: 'sm' },
    steps: [],
    expect: { aria: { root: decorative } },
  },
  {
    name: 'adding a label later makes the icon an image',
    states: ['labelled', 'size-lg'],
    props: { name: 'warning', size: 'lg' },
    steps: [{ kind: 'setProps', props: { label: 'Warning' } }],
    expect: { aria: { root: image('Warning') } },
  },
  {
    name: 'clearing the label makes the icon decorative again',
    states: ['decorative'],
    props: { name: 'error', label: 'Error', size: 'md' },
    steps: [{ kind: 'setProps', props: { label: '' } }],
    expect: { aria: { root: decorative } },
  },
  {
    name: 'the icon never takes focus',
    states: ['labelled'],
    props: { name: 'close', label: 'Close', size: 'md' },
    steps: [
      { kind: 'focus', target: 'root' },
      { kind: 'click', target: 'root' },
    ],
    expect: { focus: null, aria: { root: image('Close') }, events: [] },
  },
];

export const contract: ComponentContract = {
  name: 'icon',
  parts: ['root'],
  props: [
    { name: 'name', type: 'IconName', required: true, description: 'Which glyph to draw.' },
    { name: 'label', type: 'string', required: false, description: 'Accessible name. Without it (or empty) the icon is decorative and aria-hidden.' },
    { name: 'size', type: '"sm" | "md" | "lg"', required: true, description: 'Rendered size: sm, md or lg, from the spacing tokens.' },
  ],
  events: [],
  states: [
    { name: 'decorative', description: 'No label: aria-hidden="true", no role, no name.' },
    { name: 'labelled', description: 'role="img" with the label as its accessible name.' },
    { name: 'size-sm', description: 'Small size (--space-4).' },
    { name: 'size-md', description: 'Medium size (--space-5).' },
    { name: 'size-lg', description: 'Large size (--space-6).' },
  ],
  keyboard: [],
  scenarios,
};
