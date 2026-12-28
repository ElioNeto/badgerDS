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
  const component: Type<BdsBanner | BdsSkeleton | BdsToastRegion> = kind === 'banner' ? BdsBanner : kind === 'skeleton' ? BdsSkeleton : BdsToastRegion;
  const props = kind === 'banner' ? { message: 'Unable to save', tone: 'error', dismissible: true, dismissLabel: 'Dismiss' }
    : kind === 'skeleton' ? { label: 'Loading', shape: 'rectangle' }
      : { toasts: [{ id: 'a', message: 'Changes saved', actionLabel: 'Undo' }, { id: 'b', message: 'Profile updated' }] };
  const ref = createComponent(component, { hostElement: element, environmentInjector: app.injector });
  for (const [name, value] of Object.entries(props)) ref.setInput(name, value);
  app.attachView(ref.hostView); app.tick(); await app.whenStable();
  return () => app.destroy();
});
