import { Component } from '@angular/core';
import type { Meta, StoryObj } from '@storybook/react-vite';
import { BdsRadio, BdsRadioGroup } from '@teamcode/badgerds-angular';
import { Radio, RadioGroup, type RadioProps } from '@teamcode/badgerds-react';
import { AngularComponent } from './angular';
import { RequiredFieldExample } from './required-field';

// Radio group: one story per visual state of the contract (no selection, selected, a disabled radio, a disabled group;
// focus is shown by tabbing into any story; invalid and touched are form states with no look of their own), React and
// Angular side by side. The legend and labels are neutral story data: the group has no built-in text.
const meta: Meta = { title: 'Components/Radio group' };
export default meta;

const caption = { fontFamily: 'var(--font-family-code)', color: 'var(--color-text-secondary)' } as const;
const group = { display: 'grid', justifyItems: 'start', gap: 'var(--space-2)' } as const;

interface GroupStory {
  label: string;
  value?: string | null;
  disabled?: boolean;
  options: RadioProps[];
}

/** The Angular group with its <bds-radio> children: AngularComponent renders one component, so this wrapper projects them. */
class AngularGroup {
  label = '';
  value: string | null = null;
  disabled = false;
  options: RadioProps[] = [];
}
Component({
  selector: 'bds-story-radio-group',
  imports: [BdsRadioGroup, BdsRadio],
  inputs: ['label', 'value', 'disabled', 'options'],
  template: `<bds-radio-group [label]="label" [value]="value" [disabled]="disabled">@for (o of options; track o.value) {<bds-radio [value]="o.value" [label]="o.label" [disabled]="!!o.disabled" />}</bds-radio-group>`,
})(AngularGroup);

function Pair({ options, value, ...props }: Readonly<GroupStory>) {
  return (
    <div style={{ display: 'flex', alignItems: 'start', gap: 'var(--space-5)' }}>
      <div style={group}>
        <span style={caption}>React</span>
        <RadioGroup {...props} defaultValue={value}>
          {options.map((option) => (
            <Radio key={option.value} {...option} />
          ))}
        </RadioGroup>
      </div>
      <div style={group}>
        <span style={caption}>Angular</span>
        <AngularComponent component={AngularGroup} inputs={{ ...props, value, options }} />
      </div>
    </div>
  );
}

const options: RadioProps[] = [
  { value: 'a', label: 'First' },
  { value: 'b', label: 'Second' },
  { value: 'c', label: 'Third' },
];

const story = (props: GroupStory): StoryObj => ({ render: () => <Pair {...props} /> });

export const NoneSelected = story({ label: 'Choice', value: null, options });
export const Selected = story({ label: 'Choice', value: 'b', options });
export const OptionDisabled = story({ label: 'Choice', value: 'a', options: options.map((o) => (o.value === 'b' ? { ...o, disabled: true } : o)) });
export const Disabled = story({ label: 'Choice', value: 'a', disabled: true, options });

export const RequiredAndTouched: StoryObj = { render: () => <RequiredFieldExample field="radio-group" /> };
