/**
 * One share panel for the whole site. Anything that shares calls openShare(); <SharePanel />
 * (mounted once, in App) shows it:
 *   openShare({ title, text, url, image, filename, qr, code })
 *     title    heading of the panel
 *     text     the message (the link is added to it where an app takes text only)
 *     url      the link
 *     image    a PNG Blob (result cards) — shown as a preview, shared as a file where possible
 *     qr       true → a QR code of the url (room invites: friends in the same room scan it)
 *     code     a room code, shown under the QR code
 */
let listener = null
export function onShare(fn) { listener = fn; return () => { if (listener === fn) listener = null } }
export function openShare(opts) {
  if (!listener) return false
  listener(opts)
  return true
}
/** The first link in a piece of text */
export const linkIn = (text) => String(text ?? '').match(/https?:\/\/\S+/)?.[0] ?? ''
