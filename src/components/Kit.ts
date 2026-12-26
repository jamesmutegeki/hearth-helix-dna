import { checkIcon } from '../icons'

/** The kit offer: one clear, illustrative £129 price and what would be inside. */
export function kitSection(): string {
  return `
<section class="section kit" id="kit" aria-labelledby="kit-title">
  <div class="container">
    <div class="kit__card reveal">
      <div class="kit__main">
        <p class="eyebrow">The kit</p>
        <h2 id="kit-title">One simple kit. One clear price.</h2>
        <p class="kit__lede">A saliva kit arrives at your door. Send it back in the prepaid mailer, and your online report unlocks when the lab is done.</p>
        <ul class="check-list">
          <li>${checkIcon}<span>Saliva collection tube and prepaid return mailer</span></li>
          <li>${checkIcon}<span>Lab analysis and ethnicity estimate</span></li>
          <li>${checkIcon}<span>Relative matching you choose to switch on</span></li>
          <li>${checkIcon}<span>A report you can download or delete at any time</span></li>
        </ul>
        <div class="kit__actions">
          <a class="button button--gold" href="#waitlist">Join the waitlist</a>
          <span class="kit__note">Illustrative price. No payment is taken.</span>
        </div>
      </div>
      <aside class="kit__price" aria-label="Illustrative kit price">
        <span class="tag tag--illustrative">Illustrative price</span>
        <p class="price"><span>£</span>129<small>one-time</small></p>
        <p>Sample kit price for this concept page. There is no checkout and no charge.</p>
        <dl class="kit__steps">
          <div><dt>01</dt><dd>Kit ships to you</dd></div>
          <div><dt>02</dt><dd>Lab reads your sample</dd></div>
          <div><dt>03</dt><dd>Report unlocks online</dd></div>
        </dl>
      </aside>
    </div>
  </div>
</section>`
}
