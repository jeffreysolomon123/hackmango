// Loads the deck fonts from Google Fonts, once. One <link> per family, so a family
// that fails to load never takes the others down with it.

import { FONTS } from '../../shared/deck/themes'

/** The axes each family really has (asking Google for a missing weight or italic fails the request). */
const AXES: Record<string, string> = {
  Inter: 'ital,wght@0,300..900;1,300..900',
  'Space Grotesk': 'wght@300..700',
  Poppins: 'ital,wght@0,300;0,400;0,500;0,600;0,700;0,800;0,900;1,400;1,700',
  Montserrat: 'ital,wght@0,300..900;1,300..900',
  Outfit: 'wght@300..900',
  'Bricolage Grotesque': 'wght@300..800',
  'IBM Plex Sans': 'ital,wght@0,300;0,400;0,500;0,600;0,700;1,400;1,700',
  'DM Sans': 'ital,wght@0,300;0,400;0,500;0,600;0,700;0,800;0,900;1,400;1,700',
  Sora: 'wght@300..800',
  'Playfair Display': 'ital,wght@0,400..900;1,400..900',
  'DM Serif Display': 'ital@0;1',
  Fraunces: 'ital,wght@0,300..900;1,300..900',
  Lora: 'ital,wght@0,400..700;1,400..700',
  'JetBrains Mono': 'ital,wght@0,300..800;1,300..800',
  'Space Mono': 'ital,wght@0,400;0,700;1,400;1,700',
}

let loaded = false

export function loadDeckFonts() {
  if (loaded || typeof document === 'undefined') return
  loaded = true
  for (const f of FONTS) {
    const link = document.createElement('link')
    link.rel = 'stylesheet'
    link.href = `https://fonts.googleapis.com/css2?family=${encodeURIComponent(f.family).replace(/%20/g, '+')}:${AXES[f.family] ?? 'wght@400;700'}&display=swap`
    link.dataset.deckFont = f.family
    document.head.appendChild(link)
  }
}
