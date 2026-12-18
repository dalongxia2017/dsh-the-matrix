// Navigates to the host's standard Chat view by activating its real tab button.
// The host exposes no public API to switch views (openView('chat', …) is a no-op because the
// chat view declares no focus targets), so the only honest fallback is a user-equivalent click.
// When the Chat tab is not rendered (narrow layout hides it in the overflow menu) we report
// `false` and the panel tells the user to switch manually — never a fake button.

/**
 * From an element inside our view, find the nearest host tab strip and click the first tab
 * (the fixed `chat` view). Returns true when a real tab button was clicked or already active.
 */
export function goToHostChat(from: HTMLElement | null): boolean {
  if (from === null) return false
  let node: HTMLElement | null = from
  while (node !== null) {
    let tabs: Element | null = null
    try {
      tabs = node.querySelector('[data-conversation-tabs]')
    } catch {
      tabs = null
    }
    if (tabs !== null) {
      const buttons = tabs.querySelectorAll('button[role="tab"]')
      const first = buttons[0]
      if (first === undefined || !(first instanceof HTMLElement)) return false
      if (first.getAttribute('aria-selected') === 'true') return true
      first.click()
      return true
    }
    node = node.parentElement
  }
  return false
}
