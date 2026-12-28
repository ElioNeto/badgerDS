// Renders a standalone Angular component inside a React story, so each story can show the Angular implementation next
// to the React one in the same Storybook (React-vite framework). The Angular package is the built one (partial
// compilation), linked at run time by @angular/compiler, which .storybook/preview.ts loads first.
import { createComponent, reflectComponentType, type ApplicationRef, type Type } from '@angular/core';
import { createApplication } from '@angular/platform-browser';
import { useEffect, useRef } from 'react';

export function AngularComponent({ component, inputs }: { component: Type<unknown>; inputs: Record<string, unknown> }) {
  const container = useRef<HTMLSpanElement>(null);
  const key = JSON.stringify(inputs);

  useEffect(() => {
    const selector = reflectComponentType(component)?.selector;
    if (!container.current || !selector) return;
    const host = container.current.appendChild(document.createElement(selector));
    let app: ApplicationRef | undefined;
    let cancelled = false;
    void createApplication().then((created) => {
      app = created;
      if (cancelled) return app.destroy();
      const ref = createComponent(component, { environmentInjector: app.injector, hostElement: host });
      for (const [name, value] of Object.entries(inputs)) ref.setInput(name, value);
      app.attachView(ref.hostView);
      app.tick();
    });
    return () => {
      cancelled = true;
      app?.destroy();
      host.remove();
    };
    // `key` stands for `inputs`: remount only when their values change.
  }, [component, key]);

  return <span ref={container} style={{ display: 'contents' }} />;
}
