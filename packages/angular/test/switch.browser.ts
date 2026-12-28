import '@teamcode/badgerds-tokens/dist/tokens.css';
import '@teamcode/badgerds-tokens/dist/a11y.css';
import '../src/base.css';
import { switchTests } from '../../contract/test/component-browser-suites';
import { switchAdapter, switchFormAdapter, formModes } from './adapter';
import { expectNoViolations } from './axe';

switchTests({ createAdapter: switchAdapter, createFormAdapter: switchFormAdapter, formModes, expectNoViolations });
