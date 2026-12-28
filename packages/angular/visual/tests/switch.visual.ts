import '@teamcode/badgerds-tokens/dist/tokens.css';
import '@teamcode/badgerds-tokens/dist/a11y.css';
import '../../src/base.css';
import { switchVisual, controlVisualSuite } from '../../../contract/visual/control-suite';
import { switchAdapter } from '../../test/adapter';

controlVisualSuite(switchVisual, switchAdapter);
