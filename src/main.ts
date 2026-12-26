import '@fontsource-variable/manrope'
import './style.css'
import { initNavigation, navbarTemplate } from './components/Navbar'
import { initVideoModal, videoModalTemplate } from './components/VideoModal'
import { backgroundMarkup, stageMarkup } from './components/ScrollSections'
import { initReportTabs, reportSection } from './components/Report'
import { initPrivacyPreview, privacySection } from './components/Privacy'
import { kitSection } from './components/Kit'
import { faqSection } from './components/Faq'
import { initWaitlistForm, waitlistSection } from './components/Waitlist'
import { footerMarkup } from './components/Footer'
import { initHelixCanvas } from './components/HelixCanvas'
import { initReveal } from './motion/reveal'
import { initScrollMotion } from './motion/scroll'

const app = document.querySelector<HTMLDivElement>('#app')
if (!app) throw new Error('The #app root is missing')

const prefersReducedMotion = window.matchMedia('(prefers-reduced-motion: reduce)').matches

/*
 * Page shell. The single fixed helix stage sits behind <main>; the first three
 * sections (hero, #change, #ancestry) are transparent so the same WebGL scene
 * carries straight through them, and the lower sections fade in over it with
 * a soft navy tint and their own card surfaces.
 */
app.innerHTML = `
<a class="skip-link" href="#main">Skip to content</a>
${navbarTemplate()}
${backgroundMarkup()}
${stageMarkup(`
  ${reportSection()}
  ${privacySection()}
  ${kitSection()}
  ${faqSection()}
  ${waitlistSection()}
`)}
${footerMarkup()}
${videoModalTemplate()}
`

/* --------------------------- Header glass state --------------------------- */

const header = document.querySelector<HTMLElement>('[data-header]')
const syncHeader = () => {
  header?.classList.toggle('is-scrolled', window.scrollY > 24)
}
syncHeader()
window.addEventListener('scroll', syncHeader, { passive: true })

/* ---------------------------- Scroll & helix ----------------------------- */

const helix = initHelixCanvas({ reduced: prefersReducedMotion })
const motion = initScrollMotion({
  reduced: prefersReducedMotion,
  onProgress: (progress) => helix.setProgress(progress),
})

/* ------------------------------- Controls -------------------------------- */

initNavigation((locked) => motion.lock(locked))
initVideoModal((locked) => motion.lock(locked))
initReportTabs()
initPrivacyPreview()
initWaitlistForm()
initReveal(prefersReducedMotion)

// Tear down on HMR / page unload so the renderer and tickers never multiply.
window.addEventListener('pagehide', () => {
  motion.dispose()
  helix.dispose()
})
