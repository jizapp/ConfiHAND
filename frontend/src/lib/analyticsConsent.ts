/**
 * Visitor's choice about Google Analytics, kept in localStorage.
 * null = not asked yet (the consent banner is shown). Nothing is sent to Google before "granted".
 */
export type AnalyticsConsent = "granted" | "denied";

export const CONSENT_KEY = "confihand.analytics-consent";
const CHANGE_EVENT = "confihand:analytics-consent";

export function readConsent(storage: Pick<Storage, "getItem">): AnalyticsConsent | null {
  try {
    const v = storage.getItem(CONSENT_KEY);
    return v === "granted" || v === "denied" ? v : null;
  } catch {
    return null; // storage blocked (private mode, strict settings): ask again
  }
}

/** Saves the choice (null = forget it and show the banner again) and notifies the open page. */
export function writeConsent(value: AnalyticsConsent | null): void {
  try {
    if (value === null) localStorage.removeItem(CONSENT_KEY);
    else localStorage.setItem(CONSENT_KEY, value);
  } catch {
    // storage blocked: the choice lasts for this page only
  }
  window.dispatchEvent(new Event(CHANGE_EVENT));
}

/** useSyncExternalStore subscription: this tab (CHANGE_EVENT) and other tabs (storage event). */
export function subscribeConsent(onChange: () => void): () => void {
  const onStorage = (e: StorageEvent) => {
    if (e.key === CONSENT_KEY || e.key === null) onChange();
  };
  window.addEventListener(CHANGE_EVENT, onChange);
  window.addEventListener("storage", onStorage);
  return () => {
    window.removeEventListener(CHANGE_EVENT, onChange);
    window.removeEventListener("storage", onStorage);
  };
}

/**
 * Stops Google Analytics on the open page after a refusal and deletes its cookies (_ga, _ga_<id>).
 * https://developers.google.com/analytics/devguides/collection/ga4/disable-analytics
 */
export function disableAnalytics(gaId: string): void {
  (window as unknown as Record<string, unknown>)[`ga-disable-${gaId}`] = true;
  const host = location.hostname;
  const domains = ["", host, `.${host}`, `.${host.replace(/^www\./, "")}`];
  for (const name of document.cookie.split(";").map((c) => c.split("=")[0].trim())) {
    if (name !== "_ga" && !name.startsWith("_ga_")) continue;
    for (const d of domains) {
      document.cookie = `${name}=; Max-Age=0; Path=/${d ? `; Domain=${d}` : ""}`;
    }
  }
}
