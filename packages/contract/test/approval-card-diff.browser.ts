import '@angular/compiler';
import '@teamcode/badgerds-tokens/dist/tokens.css';
import '@teamcode/badgerds-tokens/dist/a11y.css';
import '../../react/src/base.css';
import { createComponent } from '@angular/core';
import { createApplication } from '@angular/platform-browser';
import { createElement } from 'react';
import { flushSync } from 'react-dom';
import { createRoot } from 'react-dom/client';
import { expect, it, onTestFinished } from 'vitest';
import { userEvent } from 'vitest/browser';
import { BdsApprovalCard, BdsDiff } from '../../angular/test/approval-card-diff-components';
import { ApprovalCard, type ApprovalDecisionRequest, type ApprovalRequest, type ApprovalView } from '../../react/src/approval-card';
import { Diff, type DiffView } from '../../react/src/diff';
import { expectNoViolations } from '../../react/test/axe';
import { approvalLabels, contract as approval } from '../src/components/approval-card.contract';
import { diffLabels, contract as diff } from '../src/components/diff.contract';
import { performDomStep } from '../src/dom';

type Framework = 'React' | 'Angular';
type View = ApprovalView | DiffView;

async function mount(framework: Framework, component: 'approval' | 'diff', view: View, label = 'Preview') {
  const host = document.body.appendChild(document.createElement('div'));
  const events: ApprovalDecisionRequest[] = [];
  let duringEvent: (() => void) | undefined;
  function onDecisionRequest(intent: ApprovalDecisionRequest) {
    events.push(intent);
    duringEvent?.();
  }
  let update: (next: View) => void;
  if (framework === 'React') {
    const root = createRoot(host);
    update = next => flushSync(() => root.render(component === 'approval'
      ? createElement(ApprovalCard, { view: next as ApprovalView, labels: approvalLabels, onDecisionRequest })
      : createElement(Diff, { view: next as DiffView, label, labels: diffLabels })));
    onTestFinished(() => { root.unmount(); host.remove(); });
  } else {
    const app = await createApplication();
    const options = { environmentInjector: app.injector, hostElement: host };
    const ref = component === 'approval' ? createComponent(BdsApprovalCard, options) : createComponent(BdsDiff, options);
    if (ref.instance instanceof BdsApprovalCard) ref.instance.decisionRequest.subscribe(onDecisionRequest);
    else ref.setInput('label', label);
    ref.setInput('labels', component === 'approval' ? approvalLabels : diffLabels);
    app.attachView(ref.hostView);
    update = next => { ref.setInput('view', next); app.tick(); };
    onTestFinished(() => { app.destroy(); host.remove(); });
  }
  const locate = (part: string) => {
    if (part === 'approve') return host.querySelectorAll('button')[0];
    if (part === 'deny') return host.querySelectorAll('button')[1];
    return host.querySelector(part === 'status' ? '[role="status"]' : 'section, figure');
  };
  update(view);
  return { host, update, events, locate, onEvent: (fn: () => void) => { duringEvent = fn; } };
}

const initial: ApprovalRequest = { id: 'req-7', version: 2, title: 'Update preview', state: 'pending' };
const ready = (overrides: Partial<ApprovalRequest> = {}): ApprovalView =>
  ({ state: 'ready', request: { ...initial, ...overrides } });
const hostile = '<img src=x onerror="document.title=1"><a href="javascript:void(0)">go</a>' +
  '\u001b]0;changed\u0007\u001b]52;c;YQ==\u0007\u001b]8;;javascript:void(0)\u0007link\u001b]8;;\u0007';

for (const framework of ['React', 'Angular'] as const) {
  for (const [component, contract] of [['approval', approval], ['diff', diff]] as const) {
    for (const scenario of contract.scenarios) {
      it(framework + ' ' + contract.name + ': ' + scenario.name, async () => {
        const fixture = await mount(framework, component, scenario.props.view as View);
        for (const step of scenario.steps) {
          if (step.kind === 'setProps') fixture.update(step.props.view as View);
          else await performDomStep(step, fixture.locate);
        }
        const status = fixture.locate('status');
        const value = fixture.host.querySelector('[data-status]')?.textContent ?? status?.textContent?.trim()
          ?? [...fixture.host.querySelectorAll('code')].map(code => code.textContent);
        expect(value).toEqual(scenario.expect.value);
        expect(fixture.events.map(detail => ({ name: 'decisionRequest', detail }))).toEqual(scenario.expect.events);
        for (const [part, attributes] of Object.entries(scenario.expect.aria ?? {})) {
          for (const [attr, expected] of Object.entries(attributes)) expect(fixture.locate(part)?.getAttribute(attr)).toBe(expected);
        }
        if (component === 'approval' && value !== 'Awaiting approval' && value !== 'Decision requested') {
          expect(fixture.host.querySelector('button')).toBeNull();
        }
      });
    }
  }

  it(framework + ' blocks reentrant and repeated intents, then accepts a new request by keyboard', async () => {
    const f = await mount(framework, 'approval', ready());
    const [approve, deny] = f.host.querySelectorAll('button');
    expect(approve.textContent).toBe(approvalLabels.approve);
    expect(deny.textContent).toBe(approvalLabels.deny);
    expect(f.locate('root')?.getAttribute('aria-label')).toBe(approvalLabels.region);
    await userEvent.tab();
    expect(document.activeElement).toBe(approve);
    f.onEvent(() => { deny.click(); });
    await userEvent.keyboard('{Enter}');
    approve.click();
    deny.click();
    expect(f.events).toEqual([{ requestId: initial.id, version: 2, state: 'pending', decision: 'approve' }]);
    expect(f.host.textContent).toContain('Decision requested');
    expect(f.host.textContent).not.toContain('Approved');
    f.update(ready({ id: 'req-8' }));
    expect(approve.isConnected).toBe(false);
    approve.click();
    const buttons = f.host.querySelectorAll('button');
    buttons[0].focus();
    await userEvent.tab();
    expect(document.activeElement).toBe(buttons[1]);
    await userEvent.keyboard(' ');
    expect(f.events[1]).toEqual({ requestId: 'req-8', version: 2, state: 'pending', decision: 'deny' });
    expect(f.events).toHaveLength(2);
  });

  it(framework + ' rejects superseded targets, replayed IDs and terminal requests', async () => {
    const f = await mount(framework, 'approval', ready());
    const original = f.host.querySelector('button')!;
    original.focus();
    await userEvent.keyboard('{Space>}');
    f.update(ready({ version: 3 }));
    await userEvent.keyboard('{/Space}');
    original.click();
    expect(original.isConnected).toBe(false);
    const newer = f.host.querySelector('button')!;
    f.update(ready({ version: 3, state: 'approved' }));
    newer.click();
    expect(f.host.querySelector('button')).toBeNull();
    f.update(ready({ version: 4 }));
    expect(f.host.textContent).toContain('Request out of date');
    f.update(ready({ id: 'req-8' }));
    const replacement = f.host.querySelector('button')!;
    f.update(ready());
    expect(f.host.textContent).toContain('Request out of date');
    replacement.click();
    expect(f.events).toEqual([]);
  });

  it(framework + ' remembers the highest confirmed terminal version', async () => {
    const f = await mount(framework, 'approval', ready({ state: 'approved', version: 2 }));
    f.update(ready({ state: 'approved', version: 4 }));
    expect(f.host.querySelector('[data-status]')?.textContent).toBe(approvalLabels.approved);
    f.update(ready({ state: 'approved', version: 3 }));
    expect(f.host.querySelector('[data-status]')?.textContent).toBe(approvalLabels.obsolete);
    expect(f.host.querySelector('button')).toBeNull();
    expect(f.events).toEqual([]);
  });

  it(framework + ' presents approval text and identifiers as inert text', async () => {
    const f = await mount(framework, 'approval', ready({ id: hostile, title: hostile, description: hostile }));
    expect(f.host.querySelector('strong')?.textContent).toBe(hostile);
    expect(f.host.querySelector('p')?.textContent).toBe(hostile);
    expect(f.locate('status')?.textContent).toContain(hostile);
    expect(f.host.querySelector('a,img,script,iframe')).toBeNull();
    await expectNoViolations(f.host, { theme: 'dark' });
  });

  it(framework + ' preserves hostile diff text, whitespace and group labels', async () => {
    const f = await mount(framework, 'diff', { state: 'ready', changes: [
      { value: 'unchanged\n' }, { removed: true, value: '  ' + hostile + '\r\n' }, { added: true, value: '\t' + hostile },
    ] }, hostile);
    expect(f.host.querySelector('figcaption')?.textContent).toBe(hostile);
    expect([...f.host.querySelectorAll('code')].map(el => el.textContent)).toEqual(['unchanged\n', '  ' + hostile + '\r\n', '\t' + hostile]);
    expect([...f.host.querySelectorAll('[data-change] > span')].map(el => el.textContent)).toEqual(['Unchanged', 'Removed', 'Added']);
    expect(f.host.querySelector('a,img,script,iframe')).toBeNull();
    await expectNoViolations(f.host, { theme: 'dark' });
    f.update({ state: 'error', message: hostile });
    expect(f.host.querySelector('code')).toBeNull();
    expect(f.locate('status')?.textContent?.trim()).toBe(hostile);
    expect(f.host.querySelector('a,img')).toBeNull();
  });
}
