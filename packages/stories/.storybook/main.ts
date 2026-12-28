import type { StorybookConfig } from '@storybook/react-vite';

const config: StorybookConfig = {
  framework: '@storybook/react-vite',
  stories: ['../src/**/*.stories.tsx'],
  addons: [],
  core: { disableTelemetry: true },
  // The React preset turns the component manifest on (manifests/components.json and .html). It records
  // how long docgen took (meta.durationMs, "Generation took"), so the published build would differ from
  // run to run; the Docs tab and the stories do not use it.
  features: { componentsManifest: false },
};

export default config;
