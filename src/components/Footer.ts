import { brandMark } from '../icons'

/** Footer: brand, illustrative-content note and in-page links. */
export function footerMarkup(): string {
  return `
<footer class="site-footer" data-footer>
  <div class="container site-footer__inner">
    <a class="brand brand--footer" href="#top">
      <span class="brand__mark">${brandMark}</span>
      <span class="brand__name">Hearth &amp; Helix</span>
    </a>
    <p>An illustrative DNA-testing concept. Results, matches and prices on this page are samples, and nothing here is medical advice.</p>
    <nav aria-label="Footer">
      <a href="#report">Sample report</a>
      <a href="#privacy">Privacy</a>
      <a href="#kit">Kit</a>
      <a href="#faq">FAQ</a>
    </nav>
  </div>
</footer>`
}
