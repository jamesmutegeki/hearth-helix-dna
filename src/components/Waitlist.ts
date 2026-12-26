/** Waitlist preview: a form that validates locally and never sends or stores anything. */
export function waitlistSection(): string {
  return `
<section class="section waitlist" id="waitlist" aria-labelledby="waitlist-title">
  <div class="container">
    <div class="waitlist__card reveal">
      <div class="waitlist__copy">
        <p class="eyebrow">Waitlist</p>
        <h2 id="waitlist-title">Be first in line when the kit is real.</h2>
        <p>Try the form below to see how it would feel. It is a preview: nothing is sent and no email is stored.</p>
      </div>
      <form class="waitlist__form" data-waitlist novalidate>
        <div class="field-row">
          <label class="visually-hidden" for="waitlist-email">Email address</label>
          <input id="waitlist-email" name="email" type="email" inputmode="email" autocomplete="email" placeholder="you@example.com" required aria-describedby="waitlist-help waitlist-status" />
          <button class="button button--gold" type="submit">Join waitlist</button>
        </div>
        <p class="waitlist__status" id="waitlist-status" data-waitlist-status role="status" aria-live="polite"></p>
        <p class="fine-print" id="waitlist-help">Preview form only. Submitting sends nothing and stores nothing.</p>
      </form>
    </div>
  </div>
</section>`
}

/**
 * The form has no action, no method and no fetch/XHR call behind it: submit
 * is cancelled, the value is validated in memory and announced, then dropped.
 */
export function initWaitlistForm(): void {
  const form = document.querySelector<HTMLFormElement>('[data-waitlist]')
  const email = document.querySelector<HTMLInputElement>('#waitlist-email')
  const status = document.querySelector<HTMLElement>('[data-waitlist-status]')
  if (!form || !email || !status) return

  form.addEventListener('submit', (event) => {
    event.preventDefault()
    const value = email.value.trim()
    if (!value || !email.checkValidity()) {
      status.dataset.state = 'error'
      status.textContent = 'Enter an email address like you@example.com. Nothing was sent.'
      email.setAttribute('aria-invalid', 'true')
      email.focus()
      return
    }
    email.removeAttribute('aria-invalid')
    status.dataset.state = 'success'
    status.textContent = 'Preview only: nothing was sent and no email was stored.'
  })

  email.addEventListener('input', () => {
    if (email.getAttribute('aria-invalid') !== 'true') return
    email.removeAttribute('aria-invalid')
    status.dataset.state = ''
    status.textContent = ''
  })
}
