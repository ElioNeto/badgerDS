import '@teamcode/badgerds-tokens/dist/tokens.css';
import '@teamcode/badgerds-tokens/dist/a11y.css';
import '../../src/base.css';
import { controlVisualSuite, inputVisual } from '../../../contract/visual/control-suite';
import { inputAdapter } from '../../test/adapter';

controlVisualSuite(inputVisual, inputAdapter);
