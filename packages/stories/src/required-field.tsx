import { Component } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { BdsCheckbox, BdsRadio, BdsRadioGroup, BdsSwitch } from '@teamcode/badgerds-angular';
import { Checkbox, Radio, RadioGroup, Switch } from '@teamcode/badgerds-react';
import { useState } from 'react';
import { AngularComponent } from './angular';

type Field = 'checkbox' | 'switch' | 'radio-group';

class AngularRequiredField {
  field!: Field;
}
Component({
  selector: 'bds-story-required-field',
  imports: [FormsModule, BdsCheckbox, BdsSwitch, BdsRadioGroup, BdsRadio],
  inputs: ['field'],
  template: `
    <form #form="ngForm" aria-label="Angular">
      @switch (field) {
        @case ('checkbox') { <bds-checkbox label="Option" name="option" ngModel required /> }
        @case ('switch') { <bds-switch label="Option" name="option" ngModel required /> }
        @case ('radio-group') {
          <bds-radio-group label="Choice" name="choice" ngModel required>
            <bds-radio value="a" label="First" />
            <bds-radio value="b" label="Second" />
          </bds-radio-group>
        }
      }
      <p><output>{{ form.invalid ? 'Invalid' : 'Valid' }} · {{ form.touched ? 'Touched' : 'Untouched' }}</output></p>
      <button type="reset">Reset</button>
    </form>
  `,
})(AngularRequiredField);

function ReactRequiredField({ field }: Readonly<{ field: Field }>) {
  const [valid, setValid] = useState(false);
  const [touched, setTouched] = useState(false);
  const onBlur = () => setTouched(true);
  return (
    <form
      aria-label="React"
      onChange={(event) => setValid(event.currentTarget.matches(':valid'))}
      onReset={() => {
        setValid(false);
        setTouched(false);
      }}
    >
      {field === 'checkbox' && <Checkbox label="Option" name="option" required onBlur={onBlur} />}
      {field === 'switch' && <Switch label="Option" name="option" required onBlur={onBlur} />}
      {field === 'radio-group' && (
        <RadioGroup label="Choice" name="choice" required onBlur={onBlur}>
          <Radio value="a" label="First" />
          <Radio value="b" label="Second" />
        </RadioGroup>
      )}
      <p><output>{valid ? 'Valid' : 'Invalid'} · {touched ? 'Touched' : 'Untouched'}</output></p>
      <button type="reset">Reset</button>
    </form>
  );
}

export function RequiredFieldExample({ field }: Readonly<{ field: Field }>) {
  return (
    <>
      <p>The field is required. Use Tab to leave it, or reset the form to start again.</p>
      <div style={{ display: 'flex', flexWrap: 'wrap', gap: 'var(--space-5)' }}>
        <section>
          <h3>React</h3>
          <ReactRequiredField field={field} />
        </section>
        <section>
          <h3>Angular</h3>
          <AngularComponent component={AngularRequiredField} inputs={{ field }} />
        </section>
      </div>
    </>
  );
}
