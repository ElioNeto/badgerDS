import { afterEach, beforeAll, describe, it } from 'vitest';
import { createDomHost, type DomHost } from '../contract/browser-host';
import { scenarios } from '../contract/scenarios';

function loadBundle(): Promise<void> {
  return new Promise((resolve, reject) => {
    const script = document.createElement('script');
    script.type = 'module';
    script.src = '/main.js';
    script.onload = () => resolve();
    script.onerror = () => reject(new Error('Failed to fetch dynamically imported module: /main.js'));
    document.head.append(script);
  });
}

let host: DomHost | undefined;
beforeAll(loadBundle);
afterEach(() => host?.dispose());

for (const mode of ['angular-reactive', 'angular-template'] as const) {
  describe(mode, () => {
    for (const scenario of scenarios.filter((s) => s.mode === mode)) {
      it(scenario.id, async () => {
        host = createDomHost((options, container) => window.__badger!.mount(options, container));
        await scenario.run(host);
      });
    }
  });
}
