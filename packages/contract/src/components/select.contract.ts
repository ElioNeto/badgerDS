// Native single-select: the platform supplies the implicit combobox role, typeahead and keyboard navigation.
import type { ComponentContract, Scenario } from '../types';
import { keyBinding } from '../scenarios/descriptors';
import { changed, choice, press, selectionEvents, selectionForms, selectionProps, selectionStates } from '../scenarios/selection';

function move(key: string, from: string, to: string): Scenario {
  return {
    name: `native ${key} selects ${to} from ${from}`, states: ['selected', 'focused', 'option-disabled'],
    props: { ...choice, value: from }, steps: [press(key)],
    expect: { value: to, focus: 'root', events: [changed(to)] },
  };
}

export const contract: ComponentContract = {
  name: 'select', parts: ['root', 'label'],
  props: selectionProps, events: selectionEvents, states: selectionStates,
  keyboard: [
    ['ArrowDown', 'Move to the next enabled option.'], ['ArrowUp', 'Move to the previous enabled option.'],
    ['Home', 'Select the first available option.'], ['End', 'Select the last available option.'],
    ['Printable character', 'Find an enabled option by its label.'], ['Tab', 'Leave the select.'],
  ].map(([key, effect]) => keyBinding(key, 'root', effect, 'Native HTML single-select keyboard interface')),
  scenarios: [
    { name: 'an empty selection shows the placeholder', states: ['empty'],
      props: { ...choice, value: '' }, steps: [], expect: { value: '', events: [] } },
    { name: 'the associated label focuses the select', states: ['focused'],
      props: { ...choice, value: 'a' }, steps: [{ kind: 'click', target: 'label' }],
      expect: { focus: 'root', value: 'a', events: [] } },
    move('ArrowDown', 'a', 'c'), move('ArrowUp', 'c', 'a'), move('End', 'a', 'c'),
    // Without a placeholder, the first native option is Amber.
    { ...move('Home', 'c', 'a'), props: { label: choice.label, options: choice.options, value: 'c' } },
    move('g', 'a', 'c'),
    { name: 'typeahead does not select a disabled matching label', states: ['option-disabled'],
      props: { ...choice, value: 'a' }, steps: [press('b')], expect: { value: 'a', events: [] } },
    { name: 'an owner write selects silently', states: ['selected'], props: { ...choice, value: 'c' },
      steps: [{ kind: 'setProps', props: { value: 'a' } }], expect: { value: 'a', events: [] } },
    { name: 'a disabled select cannot receive focus or change', states: ['disabled'],
      props: { ...choice, value: 'a', disabled: true }, steps: [press('End')], expect: { value: 'a', focus: null, events: [] } },
  ],
  formScenarios: selectionForms(choice, [press('End')]),
};
