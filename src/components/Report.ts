/** Sample report section, with accessible tabs over illustrative data. */
export function reportSection(): string {
  return `
<section class="section report" id="report" aria-labelledby="report-title">
  <div class="container">
    <div class="section__head reveal">
      <p class="eyebrow">Sample report</p>
      <h2 id="report-title">A clear report, from continent to family.</h2>
      <p>Explore a sample of what the Hearth &amp; Helix report could show. Every name, figure and match below is illustrative.</p>
    </div>

    <div class="report__shell reveal">
      <div class="tabs" role="tablist" aria-label="Sample report sections">
        <button id="tab-ancestry" role="tab" type="button" aria-selected="true" aria-controls="panel-ancestry" tabindex="0" data-tab="ancestry">Ancestry</button>
        <button id="tab-traits" role="tab" type="button" aria-selected="false" aria-controls="panel-traits" tabindex="-1" data-tab="traits">Traits</button>
        <button id="tab-relatives" role="tab" type="button" aria-selected="false" aria-controls="panel-relatives" tabindex="-1" data-tab="relatives">Relatives</button>
      </div>

      <div class="panel" id="panel-ancestry" role="tabpanel" aria-labelledby="tab-ancestry" tabindex="0" data-panel="ancestry">
        <div class="report-grid">
          <div class="report-card">
            <div class="report-card__top">
              <h3>Your ethnicity estimate</h3>
              <span class="tag tag--illustrative">Sample values</span>
            </div>
            <p class="report-card__note">Illustrative result. Real percentages would come from your own sample.</p>
            <ul class="regions">
              <li>
                <div class="regions__row"><span>West Africa</span><strong>34%</strong></div>
                <div class="bar"><span style="--value: 34%"></span></div>
              </li>
              <li>
                <div class="regions__row"><span>Northwest Europe</span><strong>28%</strong></div>
                <div class="bar"><span style="--value: 28%"></span></div>
              </li>
              <li>
                <div class="regions__row"><span>Andean Highlands</span><strong>21%</strong></div>
                <div class="bar"><span style="--value: 21%"></span></div>
              </li>
              <li>
                <div class="regions__row"><span>South Asia</span><strong>12%</strong></div>
                <div class="bar"><span style="--value: 12%"></span></div>
              </li>
              <li>
                <div class="regions__row"><span>Unassigned</span><strong>5%</strong></div>
                <div class="bar"><span style="--value: 5%"></span></div>
              </li>
            </ul>
          </div>
          <aside class="report-card report-card--summary" aria-label="How to read the sample report">
            <h3>How to read this</h3>
            <p class="report-card__note">An ethnicity estimate compares your DNA with reference groups from around the world. The closer the match, the more specific the region.</p>
            <dl class="mini-stats">
              <div><dt>Regions</dt><dd>12</dd></div>
              <div><dt>Communities</dt><dd>46</dd></div>
              <div><dt>Confidence</dt><dd>96%</dd></div>
              <div><dt>Updates</dt><dd>Included</dd></div>
            </dl>
            <p class="fine-print">Sample data for layout only. Nothing on this page comes from a real person.</p>
          </aside>
        </div>
      </div>

      <div class="panel" id="panel-traits" role="tabpanel" aria-labelledby="tab-traits" tabindex="0" data-panel="traits" hidden>
        <div class="report-card__top">
          <h3>Sample traits</h3>
          <span class="tag tag--illustrative">Illustrative</span>
        </div>
        <p class="report-card__note">A few of the everyday traits a report could describe. These sample results are not medical advice.</p>
        <ul class="trait-grid">
          <li class="trait-card">
            <span class="trait-card__label">Caffeine metabolism</span>
            <strong class="trait-card__result">Likely faster</strong>
            <p>A sample result suggesting you clear caffeine more quickly than average.</p>
          </li>
          <li class="trait-card">
            <span class="trait-card__label">Lactose digestion</span>
            <strong class="trait-card__result">Likely tolerant</strong>
            <p>A sample result suggesting lactase keeps working into adulthood.</p>
          </li>
          <li class="trait-card">
            <span class="trait-card__label">Sleep timing</span>
            <strong class="trait-card__result">Lean evening</strong>
            <p>A sample tendency toward staying up later and waking later.</p>
          </li>
          <li class="trait-card">
            <span class="trait-card__label">Muscle recovery</span>
            <strong class="trait-card__result">Typical</strong>
            <p>An average sample response for recovery between hard sessions.</p>
          </li>
        </ul>
      </div>

      <div class="panel" id="panel-relatives" role="tabpanel" aria-labelledby="tab-relatives" tabindex="0" data-panel="relatives" hidden>
        <div class="report-card__top">
          <h3>Sample relative matches</h3>
          <span class="tag tag--illustrative">Fictional sample rows</span>
        </div>
        <p class="report-card__note">When two people opt in, shared DNA can point to a cousin and a common region. These rows are placeholder data, not customers.</p>
        <ul class="match-list">
          <li class="match-row">
            <div class="match-row__id">
              <span class="match-avatar" aria-hidden="true">01</span>
              <div><strong>Sample match 01</strong><small>Second cousin · Northwestern Europe</small></div>
            </div>
            <span class="match-row__meta">3.1% shared DNA</span>
          </li>
          <li class="match-row">
            <div class="match-row__id">
              <span class="match-avatar" aria-hidden="true">02</span>
              <div><strong>Sample match 02</strong><small>Third cousin · West Africa</small></div>
            </div>
            <span class="match-row__meta">1.2% shared DNA</span>
          </li>
          <li class="match-row">
            <div class="match-row__id">
              <span class="match-avatar" aria-hidden="true">03</span>
              <div><strong>Sample match 03</strong><small>Fourth cousin · Andean Highlands</small></div>
            </div>
            <span class="match-row__meta">0.5% shared DNA</span>
          </li>
        </ul>
      </div>
    </div>
  </div>
</section>`
}

const tabList = () => Array.from(document.querySelectorAll<HTMLButtonElement>('[role="tab"]'))
const panelList = () => Array.from(document.querySelectorAll<HTMLElement>('[role="tabpanel"]'))

/** WAI-ARIA tabs: click or arrow keys switch the visible sample panel. */
export function initReportTabs(): void {
  const tabs = tabList()
  const panels = panelList()
  if (tabs.length === 0 || panels.length === 0) return

  const selectTab = (name: string, moveFocus = false) => {
    tabs.forEach((tab) => {
      const active = tab.dataset.tab === name
      tab.setAttribute('aria-selected', active ? 'true' : 'false')
      tab.tabIndex = active ? 0 : -1
      if (active && moveFocus) tab.focus()
    })
    panels.forEach((panel) => {
      panel.hidden = panel.dataset.panel !== name
    })
  }

  tabs.forEach((tab, index) => {
    tab.addEventListener('click', () => selectTab(tab.dataset.tab ?? ''))
    tab.addEventListener('keydown', (event) => {
      let nextIndex = -1
      if (event.key === 'ArrowRight') nextIndex = (index + 1) % tabs.length
      else if (event.key === 'ArrowLeft') nextIndex = (index - 1 + tabs.length) % tabs.length
      else if (event.key === 'Home') nextIndex = 0
      else if (event.key === 'End') nextIndex = tabs.length - 1
      if (nextIndex < 0) return
      event.preventDefault()
      const next = tabs[nextIndex]!
      selectTab(next.dataset.tab ?? '', true)
    })
  })
}
