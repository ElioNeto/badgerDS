import { createApplication } from '@angular/platform-browser';
import { createComponent } from '@angular/core';
import type { Mounted } from '../contract/browser-host';
import type { MountOptions } from '../contract/scenarios';
import { HarnessComponent } from './harness';

// Side effect on purpose: the Vitest page loads this bundle and calls window.__badger.mount.
window.__badger = {
  async mount(options: MountOptions, container: HTMLElement): Promise<Mounted> {
    const app = await createApplication();
    const host = document.createElement('div');
    container.append(host);
    const ref = createComponent(HarnessComponent, { environmentInjector: app.injector, hostElement: host });
    ref.setInput('options', options);
    app.attachView(ref.hostView);
    await app.whenStable();
    return {
      form: () => {
        app.tick();
        return ref.instance.formModel();
      },
      ui: () => ({ dialogOpen: ref.instance.dialogOpen(), tooltipVisible: ref.instance.tooltipVisible() }),
      unmount: () => {
        ref.destroy();
        app.destroy();
        host.remove();
      },
    };
  },
};
