/** Privacy section: in-tab preview switches and a live text summary. */
export function privacySection(): string {
  return `
<section class="section privacy" id="privacy" aria-labelledby="privacy-title">
  <div class="container privacy__grid">
    <div class="section__head reveal">
      <p class="eyebrow">Privacy</p>
      <h2 id="privacy-title">Your DNA is personal. The controls should be too.</h2>
      <p>A DNA result can reveal things about you and your family. Here is a preview of the choices you would hold.</p>
      <p class="privacy__summary" data-privacy-summary aria-live="polite"></p>
    </div>
    <div class="privacy__panel reveal">
      <label class="switch-row">
        <span class="switch-row__text">
          <strong>Show me to new relatives</strong>
          <span>Let people who share DNA with you see your profile.</span>
        </span>
        <input class="switch" type="checkbox" role="switch" data-privacy="matches" checked />
      </label>
      <label class="switch-row">
        <span class="switch-row__text">
          <strong>Keep raw data downloadable</strong>
          <span>Leave the option to export your raw DNA file open.</span>
        </span>
        <input class="switch" type="checkbox" role="switch" data-privacy="download" checked />
      </label>
      <label class="switch-row">
        <span class="switch-row__text">
          <strong>Help with research</strong>
          <span>Allow de-identified data to be used in approved studies.</span>
        </span>
        <input class="switch" type="checkbox" role="switch" data-privacy="research" />
      </label>
      <p class="fine-print">Preview controls only. Changes stay in this browser tab and are not sent or saved.</p>
    </div>
  </div>
</section>`
}

/**
 * Preview switches: the state lives only in memory for this tab. Nothing is
 * sent anywhere, stored, or read back on reload.
 */
export function initPrivacyPreview(): void {
  const inputs = Array.from(document.querySelectorAll<HTMLInputElement>('[data-privacy]'))
  const summary = document.querySelector<HTMLElement>('[data-privacy-summary]')
  if (inputs.length === 0 || !summary) return

  const sync = () => {
    const states = new Map(inputs.map((input) => [input.dataset.privacy, input.checked]))
    const phrase = (text: string, key: string) => `${text} ${states.get(key) ? 'on' : 'off'}`
    summary.textContent = `Preview settings: ${phrase('relative matching', 'matches')} · ${phrase('raw data download', 'download')} · ${phrase('research use', 'research')}.`
  }

  inputs.forEach((input) => input.addEventListener('change', sync))
  sync()
}
