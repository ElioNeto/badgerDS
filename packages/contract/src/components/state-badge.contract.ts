// Contract of the state badge: the state of an agent shown by a glyph of its own, a visible label and the state color
// (ADR-0002: color is never the only signal). The fill is the state color token, the glyph and the label are drawn in
// the on-state text color. The glyph is decorative (the label names the state), and the badge is not interactive: it
// never takes focus, so it has no keyboard map. Every visible text comes from the `label` prop. The observed value is
// the state, the glyph actually drawn (read back from its paths by the adapter) and the label text.
import type { ComponentContract, Scenario } from '../types';
import { stateIconNames } from './icon.contract';

/** The agent states, in the order of the tokens (color.state.*, agent-state.*). */
export const agentStates = ['running', 'awaiting-approval', 'denied', 'limit-reached', 'done', 'account-switched'] as const;

export type AgentState = (typeof agentStates)[number];

/** The glyph of each state (provisional names, see icon.contract.ts). */
export const stateGlyphs: { readonly [state in AgentState]: (typeof stateIconNames)[state] } = stateIconNames;

/** Neutral labels of the scenarios: plain test data, not interface text of the component. */
const labels: { readonly [state in AgentState]: string } = {
  running: 'State one',
  'awaiting-approval': 'State two',
  denied: 'State three',
  'limit-reached': 'State four',
  done: 'State five',
  'account-switched': 'State six',
};

const decorativeIcon = { role: null, 'aria-hidden': 'true' };
const plain = { role: null, tabindex: null };

const scenarios: Scenario[] = [
  ...agentStates.map(
    (state): Scenario => ({
      name: `the ${state} badge shows its state and its label`,
      states: [state],
      props: { state, label: labels[state] },
      steps: [],
      expect: { value: { state, glyph: stateGlyphs[state], label: labels[state] }, focus: null, aria: { root: plain, icon: decorativeIcon, label: plain }, events: [] },
    }),
  ),
  {
    name: 'changing the state and the label updates the glyph and the label',
    states: ['denied', 'limit-reached'],
    props: { state: 'denied', label: labels.denied },
    steps: [{ kind: 'setProps', props: { state: 'limit-reached', label: labels['limit-reached'] } }],
    expect: { value: { state: 'limit-reached', glyph: stateGlyphs['limit-reached'], label: labels['limit-reached'] }, aria: { icon: decorativeIcon } },
  },
  {
    name: 'the badge never takes focus',
    states: ['awaiting-approval'],
    props: { state: 'awaiting-approval', label: labels['awaiting-approval'] },
    steps: [
      { kind: 'focus', target: 'root' },
      { kind: 'click', target: 'root' },
    ],
    expect: { focus: null, aria: { root: plain }, events: [] },
  },
];

export const contract: ComponentContract = {
  name: 'state-badge',
  parts: ['root', 'icon', 'label'],
  props: [
    { name: 'state', type: '"running" | "awaiting-approval" | "denied" | "limit-reached" | "done" | "account-switched"', required: true, description: 'Agent state: picks the glyph and the state color.' },
    {
      name: 'label',
      type: 'string',
      required: true,
      description:
        'Visible label of the state; the badge has no built-in text. CONSUMER OBLIGATION: give each state a visible, non-empty label distinct from the labels of the other states (denied and limit-reached above all); the badge cannot check it.',
    },
  ],
  events: [],
  states: agentStates.map((state) => ({
    name: state,
    description: `data-state="${state}": the ${stateGlyphs[state]} glyph, the label and the color.state.${state} fill.`,
  })),
  keyboard: [],
  scenarios,
};
