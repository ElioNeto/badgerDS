import '@angular/compiler';
import '@teamcode/badgerds-tokens/dist/tokens.css';
import '@teamcode/badgerds-tokens/dist/a11y.css';
import '../../src/base.css';
import { createComponent, type Type } from '@angular/core';
import { createApplication } from '@angular/platform-browser';
import { BdsAccountChip, BdsApprovalCard, BdsDiff, BdsKanban, BdsLiveTerminal, BdsSessionList, BdsStateIndicator, BdsTranscript } from '@teamcode/badgerds-angular';
import { compositeFixtures, type CompositeKind } from '../../../contract/visual/composite-fixtures';
import { compositeVisualSuite } from '../../../contract/visual/composite-suite';

const components: Record<CompositeKind, Type<unknown>> = {
  'session-list': BdsSessionList,
  transcript: BdsTranscript,
  'account-chip': BdsAccountChip,
  'approval-card': BdsApprovalCard,
  diff: BdsDiff,
  'live-terminal': BdsLiveTerminal,
  kanban: BdsKanban,
  'state-indicator': BdsStateIndicator,
};

compositeVisualSuite(async (host, kind) => {
  const app = await createApplication();
  const element = host.appendChild(document.createElement('div'));
  const ref = createComponent(components[kind], { environmentInjector: app.injector, hostElement: element });
  for (const [name, value] of Object.entries(compositeFixtures[kind])) ref.setInput(name, value);
  app.attachView(ref.hostView);
  app.tick();
  await app.whenStable();
  return () => app.destroy();
});
