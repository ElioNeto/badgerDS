import type { Mounted } from '../contract/browser-host';
import type { MountOptions } from '../contract/scenarios';

declare global {
  interface Window {
    __badger?: { mount(options: MountOptions, container: HTMLElement): Promise<Mounted> };
  }
}
