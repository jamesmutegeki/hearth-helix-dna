/** Questions section. Native <details> elements: no script required. */
export function faqSection(): string {
  return `
<section class="section faq" id="faq" aria-labelledby="faq-title">
  <div class="container faq__grid">
    <div class="section__head reveal">
      <p class="eyebrow">Questions</p>
      <h2 id="faq-title">Before you swab.</h2>
      <p>Short answers about the kit, the report, and how this concept page works.</p>
    </div>
    <div class="faq__list reveal">
      <details open>
        <summary>Is Hearth &amp; Helix taking orders right now?</summary>
        <p>No. This is an illustrative concept page. The price and waitlist form are previews, and nothing is sold, charged or stored.</p>
      </details>
      <details>
        <summary>What would the kit include?</summary>
        <p>A saliva collection tube, a prepaid return mailer and clear instructions. Once the lab reads your sample, your report would unlock online.</p>
      </details>
      <details>
        <summary>How long would results take?</summary>
        <p>For a real service, a typical lab turnaround would be a few weeks. The sample report shown here is a layout preview, not a live result.</p>
      </details>
      <details>
        <summary>Can I keep my DNA private?</summary>
        <p>That is the goal of the privacy preview above. Real products should let you choose whether relatives can find you, whether raw data can be downloaded, and whether research use is allowed.</p>
      </details>
      <details>
        <summary>Does the report give medical advice?</summary>
        <p>No. The sample report describes ancestry and everyday traits for illustration only. It is not a diagnosis or medical advice.</p>
      </details>
    </div>
  </div>
</section>`
}
