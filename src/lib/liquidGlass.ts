const SELECTOR =
  '.liquid-glass, .liquid-glass-pill, .liquid-glass-btn, .liquid-glass-rail, .liquid-glass-logo';

function resetElement(el: HTMLElement) {
  el.style.setProperty('--lg-rx', '0deg');
  el.style.setProperty('--lg-ry', '0deg');
  el.style.setProperty('--lg-tx', '0px');
  el.style.setProperty('--lg-ty', '0px');
  el.style.setProperty('--lg-scale', '1');
}

function applyDeform(el: HTMLElement, clientX: number, clientY: number) {
  const rect = el.getBoundingClientRect();
  if (rect.width < 1 || rect.height < 1) return;

  const localX = clientX - rect.left;
  const localY = clientY - rect.top;
  const nx = Math.max(-1, Math.min(1, (localX / rect.width - 0.5) * 2));
  const ny = Math.max(-1, Math.min(1, (localY / rect.height - 0.5) * 2));

  const isRail = el.classList.contains('liquid-glass-rail');
  const isPill = el.classList.contains('liquid-glass-pill');
  const isSmall = !isRail && !isPill && Math.max(rect.width, rect.height) < 120;

  const maxTilt = isPill ? 0.65 : isRail ? 1.5 : isSmall ? 5.6 : rect.width > 420 ? 1.2 : 2.6;
  const maxShift = isPill ? 1.0 : isRail ? 1.2 : isSmall ? 1.8 : 1.2;
  const scale = isPill ? 1.004 : isRail ? 1.005 : isSmall ? 1.04 : rect.width > 420 ? 1.005 : 1.012;

  el.style.setProperty('--lg-rx', `${(-ny * maxTilt).toFixed(2)}deg`);
  el.style.setProperty('--lg-ry', `${(nx * maxTilt).toFixed(2)}deg`);
  el.style.setProperty('--lg-tx', `${(nx * maxShift).toFixed(2)}px`);
  el.style.setProperty('--lg-ty', `${(ny * maxShift).toFixed(2)}px`);
  el.style.setProperty('--lg-scale', `${scale}`);
}

/**
 * Applies subtle pure physical liquid-glass micro-deformation (no white glare)
 * across buttons, sidebar rail, prompt bar, and glass cards under the cursor.
 */
export function initLiquidGlassDeformation(): () => void {
  const prefersReduced =
    typeof window !== 'undefined' &&
    window.matchMedia?.('(prefers-reduced-motion: reduce)').matches;
  if (prefersReduced) {
    return () => undefined;
  }

  let activeSet = new Set<HTMLElement>();

  const onPointerMove = (e: PointerEvent) => {
    const nextSet = new Set<HTMLElement>();
    let node = e.target as HTMLElement | null;

    // Collect nested glass elements (e.g. hovered button AND its parent sidebar rail)
    while (node && node !== document.body) {
      if (node.matches?.(SELECTOR)) {
        nextSet.add(node);
      }
      node = node.parentElement;
    }

    // Reset elements no longer under cursor
    for (const prev of activeSet) {
      if (!nextSet.has(prev)) {
        resetElement(prev);
      }
    }

    // Apply subtle deformation to all active glass elements under cursor
    for (const el of nextSet) {
      applyDeform(el, e.clientX, e.clientY);
    }

    activeSet = nextSet;
  };

  const onClearAll = () => {
    for (const el of activeSet) {
      resetElement(el);
    }
    activeSet.clear();
  };

  window.addEventListener('pointermove', onPointerMove, { passive: true });
  window.addEventListener('pointerleave', onClearAll, { passive: true });
  window.addEventListener('blur', onClearAll, { passive: true });

  return () => {
    window.removeEventListener('pointermove', onPointerMove);
    window.removeEventListener('pointerleave', onClearAll);
    window.removeEventListener('blur', onClearAll);
    onClearAll();
  };
}
