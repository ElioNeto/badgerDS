/**
 * Makes the page deterministic before a snapshot: animations, transitions and the caret are off, and the
 * given font faces ("400 16px Inter") are loaded, so no screenshot is taken mid-swap. Call it in a
 * `beforeAll` of a visual test, after the tokens and base css are imported.
 */
export async function prepareVisualPage(fonts: readonly string[] = ['400 16px Inter', '500 16px Inter', '600 16px Inter', '400 16px "JetBrains Mono"', '500 16px "JetBrains Mono"']): Promise<void> {
  const style = document.createElement('style');
  style.textContent = '*, *::before, *::after { animation: none !important; transition: none !important; caret-color: transparent !important; }';
  document.head.append(style);
  await Promise.all(fonts.map((font) => document.fonts.load(font)));
  await document.fonts.ready;
}
