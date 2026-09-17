/**
 * Minimal hardware-back dispatcher (P1, Capacitor shells only).
 *
 * Overlays register their dismiss callback while open; the single native
 * back-button listener pops the topmost one (LIFO: sheet → panel →
 * screen). Empty stack returns false so the host can preserve default
 * behavior (exit). Pure LIFO logic — unit-tested without Capacitor.
 * Web/PWA never registers (system back untouched).
 */

type Dismiss = () => void;

const stack: Dismiss[] = [];

export function pushHardwareBackHandler(dismiss: Dismiss): () => void {
  stack.push(dismiss);
  let removed = false;
  return () => {
    if (removed) return;
    removed = true;
    const i = stack.lastIndexOf(dismiss);
    if (i >= 0) stack.splice(i, 1);
  };
}

/** Run the topmost dismiss handler. Returns true when one ran. */
export function popHardwareBackHandler(): boolean {
  const top = stack.pop();
  if (!top) return false;
  try {
    top();
  } catch {
    /* a failing dismiss must never break the back chain */
  }
  return true;
}

/** Test/introspection only. */
export function hardwareBackDepth(): number {
  return stack.length;
}
