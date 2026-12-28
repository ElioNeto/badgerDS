import '@teamcode/badgerds-tokens/dist/tokens.css';
import '@teamcode/badgerds-tokens/dist/a11y.css';
import '../../src/base.css';
import { selectVisual, selectionVisualSuite } from '../../../contract/visual/selection-suite';
import { selectAdapter } from '../../test/adapter';

selectionVisualSuite(selectVisual, selectAdapter);
