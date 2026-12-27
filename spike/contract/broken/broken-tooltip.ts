import { FakeHost } from '../fake-host';
import type { Host } from '../scenarios';

/**
 * Deliberately broken control: Esc fires its event but the tooltip stays visible. Proves
 * `tooltip-keyboard` reads the effective visibility and not the event.
 */
class BrokenTooltipHost extends FakeHost {
  protected override hideTooltip(): void {}
}

export function createBrokenTooltipHost(): Host {
  return new BrokenTooltipHost();
}
