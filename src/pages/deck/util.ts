// Small helpers shared by the deck editor and the presentation.

export const mmss = (s: number) => `${Math.floor(s / 60)}:${String(Math.round(s) % 60).padStart(2, '0')}`

/** Opens the browser's print dialog with the deck title as the file name. */
export async function printDeck(title: string) {
  // The slides use web fonts and pictures: wait for them, or the PDF shows fallbacks.
  await document.fonts?.ready.catch(() => {})
  const before = document.title
  document.title = title
  window.addEventListener('afterprint', () => (document.title = before), { once: true })
  window.print()
}
