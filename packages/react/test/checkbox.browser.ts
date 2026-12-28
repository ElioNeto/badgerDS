import '@teamcode/badgerds-tokens/dist/tokens.css';
import '@teamcode/badgerds-tokens/dist/a11y.css';
import '../src/base.css';
import { checkboxTests } from '../../contract/test/component-browser-suites';
import { checkboxAdapter, checkboxFormAdapter, formModes } from './adapter';
import { expectNoViolations } from './axe';

checkboxTests({ createAdapter: checkboxAdapter, createFormAdapter: checkboxFormAdapter, formModes, expectNoViolations });
