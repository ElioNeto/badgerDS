import { FakeHost } from '../fake-host';
import type { Host } from '../scenarios';

/**
 * Deliberately broken control: reset clears the value but retains `touched`. It exists only to prove
 * the `reset` scenario can fail, with the message `touched not cleared`.
 */
class BrokenTouchedHost extends FakeHost {
  protected override doReset(): void {
    this.value = '';
  }
}

export function createBrokenTouchedHost(): Host {
  return new BrokenTouchedHost();
}
