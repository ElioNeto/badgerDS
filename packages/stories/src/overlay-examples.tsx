import { Component, signal } from '@angular/core';
import { BdsDialog, BdsTooltip } from '@teamcode/badgerds-angular';
import { Dialog, Tooltip, type TooltipProps } from '@teamcode/badgerds-react';
import { useId, useState } from 'react';
import { AngularComponent } from './angular';

class AngularTooltipExample { placement: TooltipProps['placement'] = 'top'; }
Component({ selector: 'bds-story-tooltip', imports: [BdsTooltip], inputs: ['placement'], template: `
  <bds-tooltip content="Additional information" [placement]="placement ?? 'top'"><button type="button">More information</button></bds-tooltip>
` })(AngularTooltipExample);

class AngularDialogExample { readonly open = signal(false); }
Component({ selector: 'bds-story-dialog', imports: [BdsDialog, BdsTooltip], template: `
  <button type="button" (click)="open.set(true)">Open dialog</button>
  <bds-dialog [open]="open()" labelledBy="angular-story-dialog-title" (closeRequested)="open.set(false)">
    <h2 id="angular-story-dialog-title">Example dialog</h2>
    <p>Use Escape to request closing, or use the button below.</p>
    <bds-tooltip content="This stays within the dialog"><button type="button">More information</button></bds-tooltip>
    <button type="button" (click)="open.set(false)">Close</button>
  </bds-dialog>
` })(AngularDialogExample);

function ReactDialogExample() {
  const [open, setOpen] = useState(false);
  const title = useId();
  return <><button type="button" onClick={() => setOpen(true)}>Open dialog</button>
    <Dialog open={open} labelledBy={title} onCloseRequested={() => setOpen(false)}>
      <h2 id={title}>Example dialog</h2><p>Use Escape to request closing, or use the button below.</p>
      <Tooltip content="This stays within the dialog"><button type="button">More information</button></Tooltip>
      <button type="button" onClick={() => setOpen(false)}>Close</button>
    </Dialog></>;
}

export function OverlayExample({ kind, placement = 'top' }: Readonly<{ kind: 'tooltip' | 'dialog'; placement?: TooltipProps['placement'] }>) {
  return <div style={{ display: 'flex', flexWrap: 'wrap', gap: 'var(--space-5)', padding: 'var(--space-6)' }}>
    <section><h3>React</h3>{kind === 'tooltip'
      ? <Tooltip content="Additional information" placement={placement}><button type="button">More information</button></Tooltip>
      : <ReactDialogExample />}</section>
    <section><h3>Angular</h3><AngularComponent component={kind === 'tooltip' ? AngularTooltipExample : AngularDialogExample} inputs={kind === 'tooltip' ? { placement } : {}} /></section>
  </div>;
}
