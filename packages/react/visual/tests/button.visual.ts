import '@teamcode/badgerds-tokens/dist/tokens.css';
import '@teamcode/badgerds-tokens/dist/a11y.css';
import '../../src/base.css';
import { buttonVisual, controlVisualSuite } from '../../../contract/visual/control-suite';
import { buttonAdapter } from '../../test/adapter';

controlVisualSuite(buttonVisual, buttonAdapter);
