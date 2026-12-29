import type { ComponentContract, Scenario } from '../types';
import { agentStates } from './state-badge.contract';

const agent = { agentId: 'a-18', agentLabel: 'Builder' };
const ready = { kind: 'ready', state: 'running', label: 'Running' };
const live = { role: 'status', 'aria-atomic': 'true' };

export const contract: ComponentContract = {
  name: 'state-indicator',
  parts: ['root', 'status', 'action'],
  props: [
    { name: 'agentId', type: 'string', required: true, description: 'Stable identifier for a requested action.' },
    { name: 'agentLabel', type: 'string', required: true, description: 'Visible name included in the announcement.' },
    { name: 'data', type: 'StateIndicatorData', required: true, description: 'Ready carries an agent state and its visible label. Loading, empty, error and limit carry a message.' },
    { name: 'actionLabel', type: 'string', required: false, description: 'Visible label of the optional action outside the live region.' },
  ],
  events: [{ name: 'action', payload: 'StateIndicatorAction', description: 'Activation of the supplied action reports the currently displayed agent id.' }],
  states: [
    ...agentStates.map(name => ({ name, description: 'Ready data with the matching state glyph, fill and consumer label.' })),
    ...['loading', 'empty', 'error', 'limit'].map(name => ({ name, description: 'Announce the supplied message with the agent name.' })),
  ],
  keyboard: ['Enter', ' '].map(key => ({ key, target: 'action', effect: 'Activate the optional action.', apg: 'APG Button pattern' })),
  scenarios: [
    ...agentStates.map((state): Scenario => ({
      name: `show the ${state} agent`, states: [state], props: { ...agent, data: { kind: 'ready', state, label: state } }, steps: [],
      expect: { value: { name: agent.agentLabel, label: state, badge: state }, aria: { status: live }, events: [] },
    })),
    ...['loading', 'empty', 'error', 'limit'].map((kind): Scenario => ({
      name: `transition to ${kind}`, states: [kind], props: { ...agent, data: ready },
      steps: [{ kind: 'setProps', props: { data: { kind, label: kind } } }],
      expect: { value: { name: agent.agentLabel, label: kind, badge: kind === 'limit' ? 'limit-reached' : null }, aria: { status: live }, events: [] },
    })),
    ...['Enter', ' '].map((key): Scenario => ({
      name: `optional action with ${key === ' ' ? 'Space' : key} uses the current agent id`,
      states: ['running'], props: { ...agent, data: ready, actionLabel: 'Inspect' },
      steps: [{ kind: 'setProps', props: { agentId: 'a-42', agentLabel: 'Reviewer' } }, { kind: 'press', key, target: 'action' }],
      expect: { value: { name: 'Reviewer', label: ready.label, badge: ready.state }, events: [{ name: 'action', detail: { id: 'a-42' } }], focus: 'action' },
    })),
  ],
};
