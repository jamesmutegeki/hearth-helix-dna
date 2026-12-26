import { headerMark } from '../icons'

export type LockScroll = (locked: boolean) => void

/** Fixed top bar (centred H brand, menu trigger) and the full-screen menu overlay. */
export function navbarTemplate(): string {
  return `
<header class="site-header" data-header>
  <a class="brand brand--site" href="#top" data-brand aria-label="Hearth &amp; Helix home">
    <span class="brand__mark">${headerMark}</span>
  </a>
  <button class="menu-toggle" type="button" aria-expanded="false" aria-controls="site-menu" data-menu-toggle>menu</button>
</header>

<div class="menu-overlay" id="site-menu" data-menu hidden>
  <div class="menu-overlay__bar">
    <span class="menu-overlay__label">Explore</span>
    <button class="menu-toggle menu-toggle--close" type="button" data-menu-close>close</button>
  </div>
  <nav class="menu-nav" aria-label="Primary">
    <a href="#report"><span>01</span>Sample report</a>
    <a href="#privacy"><span>02</span>Privacy</a>
    <a href="#kit"><span>03</span>The kit</a>
    <a href="#faq"><span>04</span>Questions</a>
    <a href="#waitlist"><span>05</span>Waitlist</a>
  </nav>
  <p class="menu-overlay__note">An illustrative DNA-testing concept. Results, matches and prices on this page are samples.</p>
</div>`
}

/**
 * Menu overlay behaviour: disclosure attributes, focus handling, Escape to
 * close, and a simple focus trap while the overlay is open. Anchor scrolling
 * itself is owned by the motion layer (Lenis smooth scroll, or the browser
 * when motion is reduced).
 */
export function initNavigation(onLock: LockScroll): void {
  const html = document.documentElement
  const main = document.querySelector<HTMLElement>('[data-main]')
  const footer = document.querySelector<HTMLElement>('[data-footer]')
  const brand = document.querySelector<HTMLElement>('[data-brand]')
  const menuToggle = document.querySelector<HTMLButtonElement>('[data-menu-toggle]')
  const menuOverlay = document.querySelector<HTMLElement>('[data-menu]')
  const menuClose = document.querySelector<HTMLButtonElement>('[data-menu-close]')
  if (!main || !footer || !brand || !menuToggle || !menuOverlay || !menuClose) {
    throw new Error('Navigation markup is incomplete')
  }

  let menuOpen = false

  const focusables = () =>
    Array.from(menuOverlay.querySelectorAll<HTMLElement>('a[href], button:not([disabled])'))

  const openMenu = () => {
    if (menuOpen) return
    menuOpen = true
    menuOverlay.hidden = false
    menuToggle.setAttribute('aria-expanded', 'true')
    html.classList.add('menu-open')
    main.inert = true
    footer.inert = true
    brand.inert = true
    onLock(true)
    menuClose.focus()
  }

  const closeMenu = (restoreFocus = true) => {
    if (!menuOpen) return
    menuOpen = false
    menuOverlay.hidden = true
    menuToggle.setAttribute('aria-expanded', 'false')
    html.classList.remove('menu-open')
    main.inert = false
    footer.inert = false
    brand.inert = false
    onLock(false)
    if (restoreFocus) menuToggle.focus()
  }

  menuToggle.addEventListener('click', openMenu)
  menuClose.addEventListener('click', () => closeMenu(true))
  menuOverlay.querySelectorAll<HTMLAnchorElement>('a[href]').forEach((link) => {
    link.addEventListener('click', () => closeMenu(false))
  })

  document.addEventListener('keydown', (event) => {
    if (!menuOpen) return
    if (event.key === 'Escape') {
      event.preventDefault()
      closeMenu(true)
      return
    }
    if (event.key !== 'Tab') return
    const items = focusables()
    if (items.length === 0) return
    const first = items[0]!
    const last = items[items.length - 1]!
    const active = document.activeElement
    if (event.shiftKey) {
      if (active === first || !menuOverlay.contains(active)) {
        event.preventDefault()
        last.focus()
      }
    } else if (active === last || !menuOverlay.contains(active)) {
      event.preventDefault()
      first.focus()
    }
  })
}
