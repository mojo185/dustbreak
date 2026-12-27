// Dustbreak als app: installeren, offline bewaren en bijwerken.
export const installed = ['fullscreen', 'standalone'].some((m) => matchMedia(`(display-mode:${m})`).matches) && !document.fullscreenElement;
const android = /Android/.test(navigator.userAgent), webview = /; wv\)/.test(navigator.userAgent);
let ask = null, show = () => {};
addEventListener('beforeinstallprompt', (e) => { e.preventDefault(); ask = e; show(); });
addEventListener('appinstalled', () => { ask = null; show(true); });

// Knop in het menu. Kan de browser het zelf vragen, dan opent dat venster; anders legt `tell` uit waar het wel kan.
export function installButton(button, tell) {
  show = (done) => { button.hidden = installed || done === true || !(ask || android); }; show();
  button.onclick = async () => {
    button.blur();
    if (ask) { const a = ask; ask = null; a.prompt(); await a.userChoice; return; }
    tell(webview ? 'Installeren kan niet in dit venster. Open deze pagina in Chrome.' : 'Kies App installeren in het menu van Chrome (⋮). Al geïnstalleerd? Open Dustbreak dan vanaf je startscherm.');
  };
}

// Pas na het laden, zodat het bewaren de start niet vertraagt.
export async function keepOffline() {
  if (!navigator.serviceWorker) return;
  try { await navigator.serviceWorker.register('sw.js', { updateViaCache: 'none' }); (await navigator.serviceWorker.ready).active.postMessage('bewaar'); } catch (e) { console.warn('Offline bewaren lukt niet:', e.message); }
}

// Android houdt een app soms dagen open. Kom je na een tijd terug in het menu, laad dan opnieuw voor de nieuwste versie.
export function refreshOnReturn(idle, after = 10 * 60e3) {
  let away = 0;
  document.addEventListener('visibilitychange', () => { if (document.hidden) away = Date.now(); else if (installed && away && Date.now() - away > after && navigator.onLine && idle()) location.reload(); });
}
