// Tap = shove, swipe = dodge, pinch (or press and hold) = grab.
// Generous on purpose: there is no timing to get right.
const SWIPE = 40, HOLD = 420, PINCH = 16;

export function watchGestures(el, { onMove, onTouch, onHold, onEnd }) {
  const pts = new Map();
  let done = false, timer = 0, two = false, gap = 0;
  const fire = (move, x, y) => {
    if (done) return;
    done = true; clearTimeout(timer);
    onMove(move, x, y);
  };
  const spread = () => { const [a, b] = [...pts.values()]; return Math.hypot(a.x - b.x, a.y - b.y); };
  const centre = () => { const a = [...pts.values()]; return [a.reduce((s, p) => s + p.x, 0) / a.length, a.reduce((s, p) => s + p.y, 0) / a.length]; };

  el.addEventListener('pointerdown', e => {
    if (!pts.size) { done = false; two = false; }
    pts.set(e.pointerId, { x: e.clientX, y: e.clientY, x0: e.clientX, y0: e.clientY });
    try { el.setPointerCapture(e.pointerId); } catch {}
    onTouch?.(e.clientX, e.clientY);
    clearTimeout(timer);
    if (pts.size === 1) {
      onHold?.(e.clientX, e.clientY, HOLD);
      timer = setTimeout(() => fire('grab', e.clientX, e.clientY), HOLD);
    } else if (pts.size === 2) { two = true; gap = spread(); }
  });
  el.addEventListener('pointermove', e => {
    const p = pts.get(e.pointerId);
    if (!p) return;
    p.x = e.clientX; p.y = e.clientY;
    if (two) { if (pts.size === 2 && Math.abs(spread() - gap) > PINCH) fire('grab', ...centre()); }
    else if (Math.hypot(p.x - p.x0, p.y - p.y0) > SWIPE) fire('dodge', p.x, p.y);
  });
  const up = e => {
    const p = pts.get(e.pointerId);
    if (!p) return;
    clearTimeout(timer);
    if (e.type === 'pointerup') {
      if (two) fire('grab', ...centre());      // two fingers down always means grab
      else fire('shove', p.x, p.y);
    }
    pts.delete(e.pointerId);
    if (!pts.size) onEnd?.();
  };
  el.addEventListener('pointerup', up);
  el.addEventListener('pointercancel', up);
  for (const n of ['gesturestart', 'gesturechange', 'contextmenu', 'dblclick'])
    document.addEventListener(n, e => e.preventDefault(), { passive: false });
  document.addEventListener('touchmove', e => { if (e.touches.length > 1) e.preventDefault(); }, { passive: false });
}
