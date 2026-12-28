import type { Meta, StoryObj } from '@storybook/react-vite';

// Foundation story: the focus room around a native control, with the tokens and the base style only.
const meta: Meta = { title: 'Foundations/Focus room' };
export default meta;

export const FocusRoom: StoryObj = {
  render: () => (
    <span className="bds-focus-room">
      <button type="button" className="bds-control bds-focus">
        Focus me
      </button>
    </span>
  ),
};
