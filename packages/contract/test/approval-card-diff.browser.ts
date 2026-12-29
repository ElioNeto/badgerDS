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
import { page, userEvent } from 'vitest/browser';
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
  let update: (next: View, labels?: typeof approvalLabels) => void;
  if (framework === 'React') {
    const root = createRoot(host);
    update = (next, labels = approvalLabels) => flushSync(() => root.render(component === 'approval'
      ? createElement(ApprovalCard, { view: next as ApprovalView, labels, onDecisionRequest })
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
    update = (next, labels) => {
      ref.setInput('view', next);
      if (labels) ref.setInput('labels', labels);
      app.tick();
    };
    onTestFinished(() => { app.destroy(); host.remove(); });
  }
  const locate = (part: string) => {
    if (part === 'approve') return host.querySelectorAll('button')[0];
    if (part === 'deny') return host.querySelectorAll('button')[1];
    if (part === 'status') return page.elementLocator(host).getByRole('status').elements()[0] ?? null;
    return host.querySelector('section, figure');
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
  it(framework + ' removes obsolete runs after a duplicate ID is dropped and the survivors reorder', async () => {
    const changes = [{ id: 'x', value: 'A' }, { id: 'x', value: 'B' }, { id: 'y', value: 'C' }];
    const fixture = await mount(framework, 'diff', { state: 'ready', changes });
    const values = () => [...fixture.host.querySelectorAll('code')].map(code => code.textContent);
    expect(values()).toEqual(['A', 'B', 'C']);
    fixture.update({ state: 'ready', changes: [changes[2], changes[1]] });
    expect(values()).toEqual(['C', 'B']);
    fixture.update({ state: 'ready', changes });
    expect(values()).toEqual(['A', 'B', 'C']);
  });

  it(framework + ' keeps a unique ID distinct from generated occurrence keys', async () => {
    const explicit = { id: '0:unchanged:A', value: 'explicit' };
    const changes = [{ id: 'x', value: 'X' }, { id: 'x', value: 'A' }, { value: 'A' }, explicit];
    const fixture = await mount(framework, 'diff', { state: 'ready', changes });
    const explicitNode = fixture.host.querySelectorAll('code')[3];
    fixture.update({ state: 'ready', changes: [explicit, { value: 'A' }] });
    const nodes = [...fixture.host.querySelectorAll('code')];
    expect(nodes.map(code => code.textContent)).toEqual(['explicit', 'A']);
    expect(nodes[0]).toBe(explicitNode);
  });

  it(framework + ' retains the selected duplicate when an identical run with its own ID is inserted', async () => {
    const changes = [{ id: 'first', value: 'same' }, { id: '<b>target</b>', value: 'same' }];
    const fixture = await mount(framework, 'diff', { state: 'ready', changes });
    const before = [...fixture.host.querySelectorAll('code')];
    const text = before[1].firstChild!;
    const selection = document.getSelection()!;
    selection.setBaseAndExtent(text, 1, text, 3);
    onTestFinished(() => selection.removeAllRanges());
    fixture.update({ state: 'ready', changes: [{ id: 'new', value: 'same' }, ...changes.map(run => ({ ...run }))] });
    const after = fixture.host.querySelectorAll('code');
    expect(after).toHaveLength(3);
    expect(after[1]).toBe(before[0]);
    expect(after[2]).toBe(before[1]);
    expect(selection.anchorNode).toBe(text);
    expect(selection.focusNode).toBe(text);
    expect(selection.toString()).toBe('am');
    expect(fixture.host.querySelector('b')).toBeNull();
  });

  it(framework + ' preserves repeated diff nodes and the selected text when a run is prepended', async () => {
    const changes = [{ value: 'repeated' }, { value: 'repeated', added: true }, { value: 'repeated' }];
    const fixture = await mount(framework, 'diff', { state: 'ready', changes });
    const before = [...fixture.host.querySelectorAll('[data-change]')];
    const text = before[2].querySelector('code')!.firstChild!;
    const selection = document.getSelection()!;
    selection.setBaseAndExtent(text, 2, text, 6);
    onTestFinished(() => selection.removeAllRanges());

    fixture.update({ state: 'ready', changes: [{ value: 'prefix' }, ...changes.map(run => ({ ...run }))] });
    const after = fixture.host.querySelectorAll('[data-change]');
    expect(after).toHaveLength(4);
    before.forEach((run, index) => expect(after[index + 1]).toBe(run));
    expect(selection.anchorNode).toBe(text);
    expect(selection.focusNode).toBe(text);
    expect(selection.toString()).toBe('peat');
  });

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
          for (const [attr, expected] of Object.entries(attributes)) {
            const el = fixture.locate(part)!;
            if (attr === 'role') await expect.element(page.elementLocator(el)).toHaveRole(expected!);
            else expect(el.getAttribute(attr)).toBe(expected);
          }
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

  it(framework + ' rejects reopening a terminal state on a reused request object', async () => {
    const request = { ...initial };
    const f = await mount(framework, 'approval', { state: 'ready', request });
    request.state = 'approved';
    f.update({ state: 'ready', request });
    expect(f.host.querySelector('[data-status]')?.textContent).toBe(approvalLabels.approved);
    request.state = 'pending';
    f.update({ state: 'ready', request });
    expect(f.host.querySelector('[data-status]')?.textContent).toBe(approvalLabels.obsolete);
    expect(f.host.querySelector('button')).toBeNull();
    expect(f.events).toEqual([]);
  });

  for (const change of ['version', 'id'] as const) {
    it(framework + ' discards a held Space after the ' + change + ' of a reused request changes', async () => {
      const request = { ...initial };
      const f = await mount(framework, 'approval', { state: 'ready', request });
      const previous = f.host.querySelector('button')!;
      previous.focus();
      await userEvent.keyboard('{Space>}');
      expect(f.events).toEqual([]);
      if (change === 'version') request.version++;
      else request.id = 'replacement';
      f.update({ state: 'ready', request });
      await userEvent.keyboard('{/Space}');
      expect(f.events).toEqual([]);
      expect(previous.isConnected).toBe(false);

      const [approve, deny] = f.host.querySelectorAll('button');
      f.onEvent(() => deny.click());
      approve.focus();
      await userEvent.keyboard(' ');
      expect(f.events).toEqual([{ requestId: request.id, version: request.version, state: 'pending', decision: 'approve' }]);
    });
  }

  it(framework + ' keeps a held Space on the same approval target across a refresh', async () => {
    const f = await mount(framework, 'approval', ready());
    const approve = f.host.querySelector('button')!;
    approve.focus();
    await userEvent.keyboard('{Space>}');
    f.update(ready());
    expect(f.host.querySelector('button')).toBe(approve);
    await userEvent.keyboard('{/Space}');
    expect(f.events).toEqual([{ requestId: initial.id, version: initial.version, state: 'pending', decision: 'approve' }]);
  });

  it(framework + ' commits the displayed revision and action together on a labels-only update', async () => {
    const request = { ...initial };
    const view = { state: 'ready', request } as const;
    const f = await mount(framework, 'approval', view);
    f.host.querySelector('button')!.focus();
    await userEvent.keyboard('{Space>}');
    request.version = 3;
    const labels = { ...approvalLabels, version: 'Version', approve: 'Approve revision' };
    f.update(view, labels);
    expect(f.locate('status')?.textContent).toContain('Version 3');
    await userEvent.keyboard('{/Space}');
    expect(f.events).toEqual([]);
    const [approve, deny] = f.host.querySelectorAll('button');
    expect(approve.textContent).toBe(labels.approve);
    f.onEvent(() => deny.click());
    approve.focus();
    await userEvent.keyboard(' ');
    expect(f.events).toEqual([{ requestId: request.id, version: 3, state: 'pending', decision: 'approve' }]);
  });

  it(framework + ' retires a replaced ID on a reused request object', async () => {
    const request = { ...initial };
    const f = await mount(framework, 'approval', { state: 'ready', request });
    request.id = 'replacement';
    f.update({ state: 'ready', request });
    const replacement = f.host.querySelector('button')!;
    request.id = initial.id;
    f.update({ state: 'ready', request });
    replacement.click();
    expect(f.host.querySelector('[data-status]')?.textContent).toBe(approvalLabels.obsolete);
    expect(f.host.querySelector('button')).toBeNull();
    expect(f.events).toEqual([]);
  });

  it(framework + ' accepts the newly rendered revision on a reused request object exactly once', async () => {
    const request = { ...initial };
    const f = await mount(framework, 'approval', { state: 'ready', request });
    const previous = f.host.querySelector('button')!;
    request.version++;
    previous.click();
    expect(f.events).toEqual([]);
    f.update({ state: 'ready', request });
    previous.click();
    const [approve, deny] = f.host.querySelectorAll('button');
    f.onEvent(() => deny.click());
    approve.click();
    expect(f.events).toEqual([{ requestId: initial.id, version: 3, state: 'pending', decision: 'approve' }]);
  });

  it(framework + ' retains a sent intent across interrupted views and allows the next revision once', async () => {
    const f = await mount(framework, 'approval', ready());
    const card = page.getByRole('region', { name: approvalLabels.region });
    const approve = card.getByRole('button', { name: approvalLabels.approve });
    const deny = card.getByRole('button', { name: approvalLabels.deny });
    await approve.click();
    f.update({ state: 'loading', message: 'Refreshing request' });
    f.update(ready({ id: 'invalid-revision', version: 1.5 }));
    expect(f.host.querySelector('[data-status]')?.textContent).toBe(approvalLabels.obsolete);
    f.update(ready({ version: 1 }));
    expect(f.host.querySelector('[data-status]')?.textContent).toBe(approvalLabels.obsolete);
    f.update(ready());
    await expect.element(deny).toBeDisabled();
    expect(f.host.querySelector('[data-status]')?.textContent).toBe(approvalLabels.sent);

    f.update(ready({ version: 3 }));
    await deny.click();
    await expect.element(approve).toBeDisabled();
    expect(f.events).toEqual([
      { requestId: initial.id, version: 2, state: 'pending', decision: 'approve' },
      { requestId: initial.id, version: 3, state: 'pending', decision: 'deny' },
    ]);
  });

  it(framework + ' ignores conflicting terminal updates without advancing the accepted revision', async () => {
    const f = await mount(framework, 'approval', ready({ state: 'denied' }));
    for (const state of ['approved', 'pending'] as const) {
      f.update(ready({ version: 9, state }));
      expect(f.host.querySelector('[data-status]')?.textContent).toBe(approvalLabels.obsolete);
      expect(f.host.querySelector('button')).toBeNull();
    }
    f.update(ready({ state: 'denied', version: 3 }));
    expect(f.host.querySelector('[data-status]')?.textContent).toBe(approvalLabels.denied);
    f.update(ready({ id: 'replacement', version: 1 }));
    f.update(ready({ state: 'denied', version: 10 }));
    expect(f.host.querySelector('[data-status]')?.textContent).toBe(approvalLabels.obsolete);
    f.update(ready({ id: 'replacement', version: 1 }));
    await page.elementLocator(f.host).getByRole('button', { name: approvalLabels.approve }).click();
    expect(f.events).toEqual([{ requestId: 'replacement', version: 1, state: 'pending', decision: 'approve' }]);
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
