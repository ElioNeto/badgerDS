import '@teamcode/badgerds-tokens/dist/tokens.css';
import '@teamcode/badgerds-tokens/dist/a11y.css';
import '../../src/base.css';
import { comboboxVisual, selectionVisualSuite } from '../../../contract/visual/selection-suite';
import { comboboxAdapter } from '../../test/adapter';

selectionVisualSuite(comboboxVisual, comboboxAdapter);
