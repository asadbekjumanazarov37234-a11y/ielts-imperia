export const SS_PENDING_PIN = 'ielts_pending_pin';
const SS_RELOADED_BUNDLE = 'ielts_reloaded_bundle';

/**
 * Checks whether a newer Vite production bundle is live on the server.
 * Triggers at most one reload per deployed bundle so students never enter
 * an exam using stale JavaScript from an idle tab.
 */
export async function reloadIfNewVersion(pendingPin?: string): Promise<boolean> {
  if (import.meta.env.DEV) return false;
  try {
    const currentScript = document
      .querySelector('script[type="module"][src*="/assets/index-"]')
      ?.getAttribute('src');
    if (!currentScript) return false;

    const controller = new AbortController();
    const timeout = setTimeout(() => controller.abort(), 3000);
    const res = await fetch(`/index.html?t=${Date.now()}`, {
      cache: 'no-store',
      signal: controller.signal,
    });
    clearTimeout(timeout);
    if (!res.ok) return false;

    const html = await res.text();
    const match = html.match(/src="(\/assets\/index-[^"]+\.js)"/);
    const latestScript = match?.[1];
    if (!latestScript || latestScript === currentScript) return false;

    if (sessionStorage.getItem(SS_RELOADED_BUNDLE) === latestScript) {
      return false;
    }

    sessionStorage.setItem(SS_RELOADED_BUNDLE, latestScript);
    if (pendingPin && /^\d{4}$/.test(pendingPin)) {
      sessionStorage.setItem(SS_PENDING_PIN, pendingPin);
    }
    window.location.reload();
    return true;
  } catch {
    return false;
  }
}
