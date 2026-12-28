import '@teamcode/badgerds-tokens/dist/tokens.css';
import '@teamcode/badgerds-tokens/dist/a11y.css';
import '../src/base.css';
import { radioGroupTests } from '../../contract/test/component-browser-suites';
import { radioGroupAdapter, radioGroupFormAdapter, formModes } from './adapter';
import { expectNoViolations } from './axe';

radioGroupTests({ createAdapter: radioGroupAdapter, createFormAdapter: radioGroupFormAdapter, formModes, expectNoViolations });
