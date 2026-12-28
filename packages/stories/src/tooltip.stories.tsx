import type { Meta, StoryObj } from '@storybook/react-vite';
import { OverlayExample } from './overlay-examples';
const meta: Meta = { title: 'Components/Tooltip' };
export default meta;
export const Default: StoryObj = { render: () => <OverlayExample kind="tooltip" /> };
export const Bottom: StoryObj = { render: () => <OverlayExample kind="tooltip" placement="bottom" /> };
export const Left: StoryObj = { render: () => <OverlayExample kind="tooltip" placement="left" /> };
export const Right: StoryObj = { render: () => <OverlayExample kind="tooltip" placement="right" /> };
