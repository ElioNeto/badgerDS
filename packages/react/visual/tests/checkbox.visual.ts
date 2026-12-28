import '@teamcode/badgerds-tokens/dist/tokens.css';
import '@teamcode/badgerds-tokens/dist/a11y.css';
import '../../src/base.css';
import { checkboxVisual, controlVisualSuite } from '../../../contract/visual/control-suite';
import { checkboxAdapter } from '../../test/adapter';

controlVisualSuite(checkboxVisual, checkboxAdapter);
