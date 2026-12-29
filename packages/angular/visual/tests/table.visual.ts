import '@angular/compiler';
import '@teamcode/badgerds-tokens/dist/tokens.css';
import '@teamcode/badgerds-tokens/dist/a11y.css';
import '../../src/base.css';
import { createComponent } from '@angular/core';
import { createApplication } from '@angular/platform-browser';
import { BdsTable } from '@teamcode/badgerds-angular';
import { tableProps, tableVisualSuite } from '../../../contract/visual/table-suite';

tableVisualSuite(async host => {
  const app = await createApplication();
  const element = host.appendChild(document.createElement('div'));
  const ref = createComponent(BdsTable, { hostElement: element, environmentInjector: app.injector });
  for (const [name, value] of Object.entries(tableProps)) ref.setInput(name, value);
  app.attachView(ref.hostView); app.tick(); await app.whenStable();
  return () => app.destroy();
});
