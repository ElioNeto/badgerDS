import type { JsonValue, PropSpec, Scenario } from '../types';

export function checkedProp(description: string): PropSpec {
  return {
    name: 'checked',
    type: 'boolean',
    required: false,
    default: false,
    description: `${description}. React: controlled with onChanged, or \`defaultChecked\` uncontrolled. Angular: input that seeds the internal state; in a form, the form control value (ControlValueAccessor).`,
  };
}

export function disabledCheckableProp(): PropSpec {
  return { name: 'disabled', type: 'boolean', required: false, default: false, description: 'Native disabled: not focusable, not submitted, not validated. Angular forms: the disabled state of the control.' };
}

interface CheckableForm {
  field: { label: string; name: string };
  checkedState: string;
  uncheckedState: string;
  observe(checked: boolean): JsonValue;
  titles: {
    uncheckedSubmit: string;
    changedSubmit: string;
    requiredUnchecked: string;
    requiredChecked: string;
    checkedReset: string;
    disabledSubmit: string;
  };
}

/** Both controls submit a native checkbox. Each contract supplies its own state names and observed value. */
export function checkableFormScenarios({ field, checkedState, uncheckedState, observe, titles }: CheckableForm): Scenario[] {
  const on: [string, string] = [field.name, 'on'];
  const changed = (detail: boolean) => ({ name: 'changed', detail });

  return [
    {
      name: 'value: the initial value is rendered and submitted',
      states: [checkedState],
      props: { ...field, checked: true },
      steps: [{ kind: 'submit' }],
      expect: { value: observe(true), form: { submitted: [on], touched: false, valid: true }, events: [] },
    },
    {
      name: titles.uncheckedSubmit,
      states: [uncheckedState],
      props: { ...field, checked: false },
      steps: [{ kind: 'submit' }],
      expect: { value: observe(false), form: { submitted: [], valid: true }, events: [] },
    },
    {
      name: titles.changedSubmit,
      states: [checkedState],
      props: { ...field, checked: false },
      steps: [{ kind: 'click', target: 'root' }, { kind: 'submit' }],
      expect: { value: observe(true), form: { submitted: [on] }, events: [changed(true)] },
    },
    {
      name: titles.requiredUnchecked,
      states: ['invalid'],
      props: { ...field, checked: false, required: true },
      steps: [{ kind: 'submit' }],
      expect: { form: { valid: false, submitted: [] } },
    },
    {
      name: titles.requiredChecked,
      states: [checkedState],
      props: { ...field, checked: false, required: true },
      steps: [{ kind: 'press', key: ' ', target: 'root' }],
      expect: { value: observe(true), form: { valid: true }, events: [changed(true)] },
    },
    {
      name: 'touched: focus alone does not touch it',
      states: ['focused'],
      props: { ...field, checked: false },
      steps: [{ kind: 'focus', target: 'root' }],
      expect: { focus: 'root', form: { touched: false } },
    },
    {
      name: 'touched: leaving it touches it',
      states: ['touched'],
      props: { ...field, checked: false },
      steps: [
        { kind: 'focus', target: 'root' },
        { kind: 'blur', target: 'root' },
      ],
      expect: { focus: null, form: { touched: true }, events: [] },
    },
    {
      name: 'reset: restores the initial value and clears touched, without an event',
      states: [uncheckedState, 'touched'],
      props: { ...field, checked: false },
      steps: [{ kind: 'click', target: 'root' }, { kind: 'blur', target: 'root' }, { kind: 'reset' }],
      expect: { value: observe(false), form: { touched: false, valid: true }, events: [changed(true)] },
    },
    {
      name: titles.checkedReset,
      states: [checkedState],
      props: { ...field, checked: true },
      steps: [{ kind: 'click', target: 'root' }, { kind: 'reset' }, { kind: 'submit' }],
      expect: { value: observe(true), form: { submitted: [on], touched: false }, events: [changed(false)] },
    },
    {
      name: titles.disabledSubmit,
      states: ['disabled'],
      props: { ...field, checked: true, required: true, disabled: true },
      steps: [{ kind: 'submit' }],
      expect: { value: observe(true), form: { submitted: [], valid: true }, events: [] },
    },
    {
      name: 'disabled: disabling it later takes it out of the submit',
      states: ['disabled'],
      props: { ...field, checked: true },
      steps: [{ kind: 'setProps', props: { disabled: true } }, { kind: 'submit' }],
      expect: { value: observe(true), form: { submitted: [] } },
    },
  ];
}
