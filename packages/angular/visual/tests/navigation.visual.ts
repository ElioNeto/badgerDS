import '@angular/compiler';
import '@teamcode/badgerds-tokens/dist/tokens.css';
import '@teamcode/badgerds-tokens/dist/a11y.css';
import '../../src/base.css';
import { createComponent, type Type } from '@angular/core';
import { createApplication } from '@angular/platform-browser';
import { BdsMenu, BdsTabs } from '@teamcode/badgerds-angular';
import { items, navigationVisualSuite, tabs } from '../../../contract/visual/navigation-suite';

navigationVisualSuite(async (host, kind) => {
  const app = await createApplication();
  const component = (kind === 'tabs' ? BdsTabs : BdsMenu) as Type<BdsTabs | BdsMenu>;
  const element = host.appendChild(document.createElement('div'));
  const ref = createComponent(component, { hostElement: element, environmentInjector: app.injector });
  for (const [name, value] of Object.entries(kind === 'tabs' ? { label: 'Sections', tabs } : { label: 'Actions', items })) ref.setInput(name, value);
  app.attachView(ref.hostView);
  app.tick();
  await app.whenStable();
  return () => app.destroy();
});
