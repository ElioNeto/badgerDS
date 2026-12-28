import '@teamcode/badgerds-tokens/dist/tokens.css';
import '@teamcode/badgerds-tokens/dist/a11y.css';
import '../../src/base.css';
import { createElement } from 'react';
import { flushSync } from 'react-dom';
import { createRoot } from 'react-dom/client';
import { feedbackVisualSuite } from '../../../contract/visual/feedback-suite';
import { Banner, Skeleton, ToastRegion } from '../../src';

feedbackVisualSuite(async (host, kind) => {
  const root = createRoot(host);
  flushSync(() => root.render(kind === 'banner' ? createElement(Banner, { message: 'Unable to save', tone: 'error', dismissible: true, dismissLabel: 'Dismiss' })
    : kind === 'skeleton' ? createElement(Skeleton, { label: 'Loading', shape: 'rectangle' })
      : createElement(ToastRegion, { toasts: [{ id: 'a', message: 'Changes saved', actionLabel: 'Undo' }, { id: 'b', message: 'Profile updated' }] })));
  return () => root.unmount();
});
