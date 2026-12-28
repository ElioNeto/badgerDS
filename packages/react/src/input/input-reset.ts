export const inputResetTag = 'bds-input-reset';
const resetEvent = inputResetTag;

/** The marker follows the input in tree order so it runs after the browser clears the input. */
export function onInputReset(marker: HTMLElement, restoreValue: () => void): (() => void) | undefined {
  const view = marker.ownerDocument.defaultView;
  if (!view) return undefined;

  if (!view.customElements.get(inputResetTag)) {
    view.customElements.define(inputResetTag, class extends view.HTMLElement {
      static readonly formAssociated = true;

      formResetCallback(): void {
        this.dispatchEvent(new view.Event(resetEvent));
      }
    });
  }

  marker.addEventListener(resetEvent, restoreValue);
  return () => marker.removeEventListener(resetEvent, restoreValue);
}
