import '@angular/compiler';
import '@teamcode/badgerds-tokens/dist/tokens.css';
import '@teamcode/badgerds-tokens/dist/a11y.css';
import '../../src/base.css';
import { Component, createComponent, signal, type Type } from '@angular/core';
import { createApplication } from '@angular/platform-browser';
import { BdsDialog, BdsTooltip } from '@teamcode/badgerds-angular';
import { overlayVisualSuite } from '../../../contract/visual/overlay-suite';

class TooltipExample { readonly content = 'Helpful text'; }
Component({ selector: 'visual-tooltip', imports: [BdsTooltip], template: `<bds-tooltip [content]="content"><button type="button">Help</button></bds-tooltip>` })(TooltipExample);
class DialogExample { readonly open = signal(false); }
Component({ selector: 'visual-dialog', imports: [BdsDialog], template: `<button type="button" (click)="open.set(true)">Open</button>
  <bds-dialog [open]="open()" labelledBy="visual-angular-title" (closeRequested)="open.set(false)"><div><h2 id="visual-angular-title">Example dialog</h2><button type="button" (click)="open.set(false)">Close</button></div></bds-dialog>` })(DialogExample);
overlayVisualSuite(async (host, kind) => {
  const app = await createApplication();
  const element = host.appendChild(document.createElement('div'));
  const component: Type<TooltipExample | DialogExample> = kind === 'tooltip' ? TooltipExample : DialogExample;
  const ref = createComponent(component, { hostElement: element, environmentInjector: app.injector });
  app.attachView(ref.hostView); app.tick(); await app.whenStable();
  return () => app.destroy();
});
