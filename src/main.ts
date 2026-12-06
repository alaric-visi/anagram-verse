import '@fontsource-variable/fraunces/wght.css';
import '@fontsource-variable/fraunces/wght-italic.css';
import './ui/styles.css';
import { App } from './app';
import { safeStorage } from './game/storage';
import { SettingsStore, applyVisualSettings } from './ui/settings';
import { mountView } from './ui/view';
import { loadDefinitions } from './ui/definitions';

const root = document.getElementById('app');
if (!root) throw new Error('#app element missing');

const store = safeStorage();
const settings = new SettingsStore(store);
settings.subscribe(applyVisualSettings);

mountView(root, new App(store, settings));

// Offline support: register the service worker in production, then warm the
// definitions chunk when the browser is idle so it is cached for offline play too.
if (import.meta.env.PROD && 'serviceWorker' in navigator) {
  window.addEventListener('load', () => {
    navigator.serviceWorker.register('./sw.js').catch(() => {});
  });
}
const idle = (window as Window & { requestIdleCallback?: (cb: () => void) => void }).requestIdleCallback ?? ((cb: () => void) => setTimeout(cb, 2000));
idle(() => void loadDefinitions());
