import type { Meta, StoryObj } from '@storybook/react-vite';
import { FeedbackExample } from './feedback-examples';
const meta: Meta = { title: 'Components/Toast' };
export default meta;
export const Notifications: StoryObj = { render: () => <FeedbackExample kind="toast" /> };
