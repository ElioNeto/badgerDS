import '@angular/compiler';
import '@teamcode/badgerds-tokens/dist/tokens.css';
import '@teamcode/badgerds-tokens/dist/a11y.css';
import '../../src/base.css';
import { createComponent, type Type } from '@angular/core';
import { createApplication } from '@angular/platform-browser';
import { BdsBanner, BdsSkeleton, BdsToastRegion } from '@teamcode/badgerds-angular';
import { feedbackVisualSuite } from '../../../contract/visual/feedback-suite';

feedbackVisualSuite(async (host, kind) => {
  const app = await createApplication();
  const element = host.appendChild(document.createElement('div'));
  const components: Record<typeof kind, Type<BdsBanner | BdsSkeleton | BdsToastRegion>> = { banner: BdsBanner, skeleton: BdsSkeleton, toast: BdsToastRegion };
  const options = {
    banner: { message: 'Unable to save', tone: 'error', dismissible: true, dismissLabel: 'Dismiss' },
    skeleton: { label: 'Loading', shape: 'rectangle' },
    toast: { toasts: [{ id: 'a', message: 'Changes saved', actionLabel: 'Undo' }, { id: 'b', message: 'Profile updated' }] },
  };
  const component = components[kind];
  const props = options[kind];
  const ref = createComponent(component, { hostElement: element, environmentInjector: app.injector });
  for (const [name, value] of Object.entries(props)) ref.setInput(name, value);
  app.attachView(ref.hostView); app.tick(); await app.whenStable();
  return () => app.destroy();
});
