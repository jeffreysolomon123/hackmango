// HackMango landing page: nav state, mobile menu, reveal on scroll, copy buttons.

const nav = document.getElementById('nav')
const menu = nav.querySelector('.menu-btn')

const onScroll = () => nav.classList.toggle('scrolled', window.scrollY > 8)
onScroll()
window.addEventListener('scroll', onScroll, { passive: true })

menu.addEventListener('click', () => {
  const open = nav.classList.toggle('open')
  menu.setAttribute('aria-expanded', String(open))
})
nav.querySelectorAll('.nav-links a, .nav-cta a').forEach((a) =>
  a.addEventListener('click', () => {
    nav.classList.remove('open')
    menu.setAttribute('aria-expanded', 'false')
  }),
)

// Fade sections in as they enter the viewport (everything shows at once without JS
// or with reduced motion; see styles.css).
const reveals = document.querySelectorAll('.reveal')
if ('IntersectionObserver' in window) {
  const io = new IntersectionObserver(
    (entries) => {
      for (const e of entries) {
        if (!e.isIntersecting) continue
        e.target.classList.add('in')
        io.unobserve(e.target)
      }
    },
    { rootMargin: '0px 0px -8% 0px', threshold: 0.08 },
  )
  reveals.forEach((el) => io.observe(el))
} else {
  reveals.forEach((el) => el.classList.add('in'))
}

document.querySelectorAll('.copy').forEach((b) =>
  b.addEventListener('click', async () => {
    try {
      await navigator.clipboard.writeText(b.dataset.copy)
      b.textContent = 'Copied'
    } catch {
      b.textContent = 'Press Ctrl+C'
    }
    setTimeout(() => (b.textContent = 'Copy'), 1400)
  }),
)

document.getElementById('year').textContent = String(new Date().getFullYear())

// Hero and closing backgrounds: the Grainient gradient in the mango palette (see
// grainient.js). The hero's light falls from the top, the closing one rises from the bottom.
const glow = (id, angle, colors) => {
  const el = document.getElementById(id)
  if (!el || !window.createGrainient) return
  window.createGrainient(el, {
    colors,
    angle,
    flow: 0.9,
    silk: 0.35,
    grainAmount: 0.07,
    speed: 0.8,
  })
}
glow('hero-bg', 10, ['#0c0c0a', '#0c0c0a', '#24150a', '#6a3a05', '#c46d08', '#fe9e15'])
glow('final-bg', 180, ['#0c0c0a', '#0c0c0a', '#3a2108', '#8a4b06', '#e07d0a', '#fe9e15'])
// once the light has bloomed in, the logo's headphones turn from brown to white
setTimeout(() => document.documentElement.classList.add('bg-on'), 1300)
