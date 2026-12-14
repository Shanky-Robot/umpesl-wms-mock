// BA prompt v1.6 §9 / §12.9 (D-111): @medusajs/ui renders the Drawer and FocusModal header close button as an icon with
// no accessible name. Rather than wrap every Drawer, give any unnamed icon-only button inside a dialog the name "Close"
// when it closes the dialog (Radix marks it with data-state on the dialog; the button is the header's last control).
const named = (b: Element) => !!((b.textContent || '').trim() || b.getAttribute('aria-label') || b.getAttribute('aria-labelledby') || b.getAttribute('title'))
function patch(root: ParentNode) {
  root.querySelectorAll?.('[role=dialog] button').forEach(b => {
    if (named(b) || !b.querySelector('svg')) return
    const dialog = b.closest('[role=dialog]'); const header = dialog?.firstElementChild
    if (header && header.contains(b)) b.setAttribute('aria-label', 'Close')
  })
}
export function installA11yNames() {
  if (typeof document === 'undefined' || typeof MutationObserver === 'undefined') return
  let queued = false
  new MutationObserver(() => { if (queued) return; queued = true; requestAnimationFrame(() => { queued = false; patch(document) }) }).observe(document.body, { childList: true, subtree: true })
}
