import { afterEach, describe, it } from 'vitest';
import { createDomHost, type DomHost } from '../contract/browser-host';
import { scenarios } from '../contract/scenarios';
import { mountHarness } from '../src/harness';

let host: DomHost | undefined;
afterEach(() => host?.dispose());

for (const mode of ['react-controlled', 'react-uncontrolled'] as const) {
  describe(mode, () => {
    for (const scenario of scenarios.filter((s) => s.mode === mode)) {
      it(scenario.id, async () => {
        host = createDomHost(mountHarness);
        await scenario.run(host);
      });
    }
  });
}
