import { defineConfig } from 'vitepress';

// Final URL once published: https://elioneto.github.io/badgerDS/ (not published yet).
export default defineConfig({
  lang: 'en-US',
  title: 'badgerDS',
  description: 'A dark-first design system for React and Angular, built for agent-orchestration interfaces.',
  base: '/badgerDS/',
  cleanUrls: true,
  lastUpdated: false,
  // Dark by default, with the manual toggle kept in the navigation bar.
  appearance: { initialValue: 'dark' },
  head: [['link', { rel: 'icon', type: 'image/svg+xml', href: '/badgerDS/favicon.svg' }]],
  themeConfig: {
    nav: [
      { text: 'Guide', link: '/guide/getting-started' },
      { text: 'Decisions', link: '/reference/decisions' },
      // The Storybook is a separate static app in the same artifact (/badgerDS/storybook/): target
      // makes the VitePress router leave the click to the browser instead of routing it client-side.
      { text: 'Components', link: '/storybook/', target: '_self' },
    ],
    sidebar: [
      {
        text: 'Guide',
        items: [
          { text: 'Getting started', link: '/guide/getting-started' },
          { text: 'Architecture', link: '/guide/architecture' },
          { text: 'Accessibility', link: '/guide/accessibility' },
          { text: 'Security', link: '/guide/security' },
          { text: 'Roadmap', link: '/guide/roadmap' },
        ],
      },
      {
        text: 'Reference',
        items: [
          { text: 'Decisions', link: '/reference/decisions' },
          { text: 'Components (Storybook)', link: '/storybook/', target: '_self' },
        ],
      },
    ],
    outline: { level: [2, 3] },
    footer: { message: 'Pre-alpha. Released under the MIT License.' },
  },
});
