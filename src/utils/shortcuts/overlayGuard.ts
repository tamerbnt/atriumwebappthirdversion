/**
 * Detects whether a genuinely active, visible, interactive blocking overlay
 * (modal dialog, drawer, menu, listbox, or open popover) is currently open.
 *
 * Ignores hidden/inactive/aria-hidden containers (such as idle Guide overlay,
 * closed slide-over inspectors, keep-mounted modal shells, or exiting popovers)
 * so global/toolbar/category shortcuts are never falsely suppressed.
 */
const OVERLAY_CANDIDATE_SELECTOR =
  '[data-atr-popover-open="true"], [role="dialog"], [aria-modal="true"], [role="menu"], [role="listbox"], .pnl-inspector[data-open="true"]';

function isElementBlockingOverlay(el: HTMLElement): boolean {
  if (el.hasAttribute('hidden')) return false;
  if (el.getAttribute('aria-hidden') === 'true') return false;
  if (el.closest('[aria-hidden="true"], [inert], [data-exiting="true"]')) return false;

  // Popover/menu/listbox panels created by LiquidPanel/LivePopoverPanel stay mounted
  // briefly during exit animations with pointerEvents: 'none' and without data-atr-popover-open="true".
  if (
    el.getAttribute('data-atr-popover-open') !== 'true' &&
    el.style &&
    el.style.pointerEvents === 'none'
  ) {
    return false;
  }

  if (el.style) {
    if (el.style.visibility === 'hidden' || el.style.display === 'none') return false;
  }

  const win = el.ownerDocument?.defaultView;
  if (win && typeof win.getComputedStyle === 'function') {
    const cs = win.getComputedStyle(el);
    if (cs.display === 'none' || cs.visibility === 'hidden') return false;
    if (cs.pointerEvents === 'none' && el.getAttribute('data-atr-popover-open') !== 'true') {
      return false;
    }
  }

  return true;
}

export function hasActiveBlockingOverlay(doc: Document | undefined = typeof document !== 'undefined' ? document : undefined): boolean {
  if (!doc) return false;
  const candidates = doc.querySelectorAll<HTMLElement>(OVERLAY_CANDIDATE_SELECTOR);
  for (let i = 0; i < candidates.length; i += 1) {
    if (isElementBlockingOverlay(candidates[i])) {
      return true;
    }
  }
  return false;
}
