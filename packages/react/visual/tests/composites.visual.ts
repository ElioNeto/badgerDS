import '@teamcode/badgerds-tokens/dist/tokens.css';
import '@teamcode/badgerds-tokens/dist/a11y.css';
import '../../src/base.css';
import { createElement } from 'react';
import { flushSync } from 'react-dom';
import { createRoot } from 'react-dom/client';
import { AccountChip, ApprovalCard, Diff, Kanban, LiveTerminal, SessionList, StateIndicator, Transcript } from '../../src';
import { compositeFixtures as fixture } from '../../../contract/visual/composite-fixtures';
import { compositeVisualSuite } from '../../../contract/visual/composite-suite';

const examples = {
  'session-list': () => createElement(SessionList, fixture['session-list']),
  transcript: () => createElement(Transcript, fixture.transcript),
  'account-chip': () => createElement(AccountChip, fixture['account-chip']),
  'approval-card': () => createElement(ApprovalCard, { ...fixture['approval-card'], onDecisionRequest: () => {} }),
  diff: () => createElement(Diff, fixture.diff),
  'live-terminal': () => createElement(LiveTerminal, fixture['live-terminal']),
  kanban: () => createElement(Kanban, fixture.kanban),
  'state-indicator': () => createElement(StateIndicator, fixture['state-indicator']),
};

compositeVisualSuite(async (host, kind) => {
  const root = createRoot(host);
  flushSync(() => root.render(examples[kind]()));
  return () => root.unmount();
});
