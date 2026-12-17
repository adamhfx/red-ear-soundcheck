/** Call from a browser script, including on the return visit of a consenting visitor. */
export function setConsent(granted: boolean) {
  (window as Window & { reeAnalyticsConsent?: boolean }).reeAnalyticsConsent = granted === true;
  window.dispatchEvent(new CustomEvent('ree:consent', { detail: granted === true }));
}

/** Call only after confirmed success. The matching experiment must use goal="custom". */
export function convert(id: string) {
  window.dispatchEvent(new CustomEvent('ree:convert', { detail: { id } }));
}
