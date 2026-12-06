/**
 * Pointer-event drag and drop for tiles (works for mouse, touch and pen).
 *
 *  - tray tile  → slot        : place there (replacing a player letter)
 *  - placed tile → other slot : swap / move
 *  - placed tile → tray area  : return it
 *
 * A press that moves less than DRAG_THRESHOLD px is left alone, so ordinary taps
 * still reach the click handlers in view.ts.
 */
export interface DragHandlers {
  dropSourceOnSlot(srcIdx: number, pos: number): void;
  moveTile(from: number, to: number): void;
  returnTile(pos: number): void;
  canDrag(): boolean;
}

const DRAG_THRESHOLD = 6;

type Origin = { kind: 'src'; idx: number } | { kind: 'slot'; idx: number };

export function enableDrag(
  answerRow: HTMLElement,
  sourceArea: HTMLElement,
  handlers: DragHandlers,
): () => void {
  let pointerId: number | null = null;
  let origin: Origin | null = null;
  let originEl: HTMLElement | null = null;
  let startX = 0;
  let startY = 0;
  let offsetX = 0;
  let offsetY = 0;
  let ghost: HTMLElement | null = null;
  let hover: HTMLElement | null = null;

  const originFrom = (target: EventTarget | null): [Origin, HTMLElement] | null => {
    const el = target instanceof Element ? target.closest<HTMLElement>('[data-src],[data-pos]') : null;
    if (!el) return null;
    if (el.dataset.src !== undefined && !el.classList.contains('used')) {
      return [{ kind: 'src', idx: Number(el.dataset.src) }, el];
    }
    if (el.dataset.pos !== undefined && el.classList.contains('placed')) {
      return [{ kind: 'slot', idx: Number(el.dataset.pos) }, el];
    }
    return null;
  };

  const dropTargetAt = (x: number, y: number): { slot: number } | { tray: true } | null => {
    const el = document.elementFromPoint(x, y);
    const slot = el?.closest<HTMLElement>('[data-pos]');
    if (slot && answerRow.contains(slot)) return { slot: Number(slot.dataset.pos) };
    if (el && sourceArea.contains(el)) return { tray: true };
    return null;
  };

  const setHover = (el: HTMLElement | null): void => {
    if (hover === el) return;
    hover?.classList.remove('drop-target');
    hover = el;
    hover?.classList.add('drop-target');
  };

  const startDrag = (): void => {
    if (!originEl) return;
    const r = originEl.getBoundingClientRect();
    offsetX = startX - r.left;
    offsetY = startY - r.top;
    ghost = originEl.cloneNode(true) as HTMLElement;
    ghost.classList.add('drag-ghost');
    ghost.classList.remove('pop', 'target', 'drop-target');
    ghost.removeAttribute('data-src');
    ghost.removeAttribute('data-pos');
    ghost.setAttribute('aria-hidden', 'true');
    ghost.style.width = `${r.width}px`;
    ghost.style.height = `${r.height}px`;
    ghost.style.fontSize = getComputedStyle(originEl).fontSize;
    document.body.append(ghost);
    originEl.classList.add('drag-origin');
    document.body.classList.add('dragging');
  };

  const moveGhost = (x: number, y: number): void => {
    if (!ghost) return;
    ghost.style.transform = `translate(${x - offsetX}px, ${y - offsetY}px) scale(1.08)`;
    const t = dropTargetAt(x, y);
    if (t && 'slot' in t) setHover(answerRow.querySelector<HTMLElement>(`[data-pos="${t.slot}"]`));
    else if (t && origin?.kind === 'slot') setHover(sourceArea);
    else setHover(null);
  };

  const cleanup = (): void => {
    ghost?.remove();
    ghost = null;
    originEl?.classList.remove('drag-origin');
    document.body.classList.remove('dragging');
    setHover(null);
    pointerId = null;
    origin = null;
    originEl = null;
    window.removeEventListener('pointermove', onMove);
    window.removeEventListener('pointerup', onUp);
    window.removeEventListener('pointercancel', onCancel);
  };

  const suppressNextClick = (): void => {
    const stop = (e: Event): void => {
      e.stopPropagation();
      e.preventDefault();
    };
    window.addEventListener('click', stop, { capture: true, once: true });
    // If no click follows (touch sometimes doesn't fire one), drop the guard.
    setTimeout(() => window.removeEventListener('click', stop, { capture: true }), 0);
  };

  function onMove(e: PointerEvent): void {
    if (e.pointerId !== pointerId) return;
    if (!ghost) {
      if (Math.hypot(e.clientX - startX, e.clientY - startY) < DRAG_THRESHOLD) return;
      startDrag();
    }
    e.preventDefault();
    moveGhost(e.clientX, e.clientY);
  }

  function onUp(e: PointerEvent): void {
    if (e.pointerId !== pointerId) return;
    const wasDragging = ghost !== null;
    const o = origin;
    const t = wasDragging ? dropTargetAt(e.clientX, e.clientY) : null;
    cleanup();
    if (!wasDragging || !o) return;
    suppressNextClick();
    if (!t) return;
    if ('slot' in t) {
      if (o.kind === 'src') handlers.dropSourceOnSlot(o.idx, t.slot);
      else handlers.moveTile(o.idx, t.slot);
    } else if (o.kind === 'slot') {
      handlers.returnTile(o.idx);
    }
  }

  function onCancel(e: PointerEvent): void {
    if (e.pointerId === pointerId) cleanup();
  }

  const onDown = (e: PointerEvent): void => {
    if (pointerId !== null || e.button !== 0 || !handlers.canDrag()) return;
    const found = originFrom(e.target);
    if (!found) return;
    [origin, originEl] = found;
    pointerId = e.pointerId;
    startX = e.clientX;
    startY = e.clientY;
    window.addEventListener('pointermove', onMove, { passive: false });
    window.addEventListener('pointerup', onUp);
    window.addEventListener('pointercancel', onCancel);
  };

  answerRow.addEventListener('pointerdown', onDown);
  sourceArea.addEventListener('pointerdown', onDown);
  return () => {
    cleanup();
    answerRow.removeEventListener('pointerdown', onDown);
    sourceArea.removeEventListener('pointerdown', onDown);
  };
}
