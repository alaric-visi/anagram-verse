import { toast } from './toast';

/** Native share sheet on phones; clipboard elsewhere. */
export async function shareResult(text: string): Promise<void> {
  const nav = navigator as Navigator & { share?: (d: ShareData) => Promise<void>; canShare?: (d: ShareData) => boolean };
  const mobile = matchMedia('(pointer: coarse)').matches;
  if (mobile && nav.share && (!nav.canShare || nav.canShare({ text }))) {
    try {
      await nav.share({ text });
      return;
    } catch (e) {
      if ((e as DOMException)?.name === 'AbortError') return;
    }
  }
  try {
    await navigator.clipboard.writeText(text);
    toast('Result copied to clipboard');
  } catch {
    toast('Couldn’t copy. Your browser blocked the clipboard');
  }
}

export function shareUrl(): string | undefined {
  return /^https?:$/.test(location.protocol) && !/^(localhost|127\.|\[::1\])/.test(location.hostname)
    ? location.origin + location.pathname
    : undefined;
}
