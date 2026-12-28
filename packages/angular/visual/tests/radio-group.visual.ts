import '@teamcode/badgerds-tokens/dist/tokens.css';
import '@teamcode/badgerds-tokens/dist/a11y.css';
import '../../src/base.css';
import { radioGroupVisual, controlVisualSuite } from '../../../contract/visual/control-suite';
import { radioGroupAdapter } from '../../test/adapter';

controlVisualSuite(radioGroupVisual, radioGroupAdapter);
