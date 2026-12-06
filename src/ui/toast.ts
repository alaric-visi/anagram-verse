import { el } from './dom';

let host: HTMLElement | null = null;

export function toast(message: string, ms = 1800): void {
  if (!host) {
    host = el('div', 'toast-host');
    host.setAttribute('role', 'status');
    host.setAttribute('aria-live', 'polite');
    document.body.append(host);
  }
  const t = el('div', 'toast', message);
  host.append(t);
  setTimeout(() => {
    t.classList.add('out');
    setTimeout(() => t.remove(), 250);
  }, ms);
}
