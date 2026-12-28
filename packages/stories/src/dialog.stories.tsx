import type { Meta, StoryObj } from '@storybook/react-vite';
import { OverlayExample } from './overlay-examples';
const meta: Meta = { title: 'Components/Dialog' };
export default meta;
export const Modal: StoryObj = { render: () => <OverlayExample kind="dialog" /> };
