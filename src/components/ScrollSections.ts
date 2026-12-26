import { chevron, playIcon } from '../icons'

/**
 * The scroll-driven stage: hero, "How will DNA testing change you?" and the
 * ancestry question share ONE fixed helix canvas that lives behind the page
 * (see `helix-stage`). The three sections themselves are transparent so the
 * same scene reads continuously underneath them while the copy crosses over.
 */
export function stageMarkup(stageCopy: string): string {
  return `
<main id="main" data-main>
  <div class="stage" data-stage>
    <section class="hero" id="top" aria-labelledby="hero-title">
      <div class="hero__vignette" aria-hidden="true"></div>
      <div class="hero__inner">
        <button class="watch" type="button" data-video-open aria-haspopup="dialog">
          <span class="watch__disc" aria-hidden="true"><span class="watch__play">${playIcon}</span></span>
          <span class="watch__label">Watch video</span>
        </button>
        <div class="hero__copy" data-stage-copy="hero">
          <h1 id="hero-title">Find out what your<br />DNA says about you<br />and your family.</h1>
          <p class="hero__lede"><span>Discover your ethnicity and find new</span> <span>relatives with a simple DNA test.</span></p>
          <a class="arrow-link arrow-link--large" href="#kit">${chevron}Order now</a>
        </div>
      </div>
    </section>

    <section class="change" id="change" aria-labelledby="change-title">
      <div class="change__shade" aria-hidden="true"></div>
      <div class="change__copy" data-stage-copy="change">
        <h2 id="change-title">How will DNA testing<br />change you?</h2>
        <p><span>Testing your DNA offers you a powerful tool</span> <span>for researching what makes you unique.</span></p>
        <a class="arrow-link arrow-link--light" href="#report">${chevron}View success stories</a>
      </div>
    </section>

    <section class="ancestry" id="ancestry" aria-labelledby="ancestry-title">
      <div class="ancestry__shade" aria-hidden="true"></div>
      <div class="container ancestry__inner">
        <div class="ancestry__copy" data-stage-copy="ancestry">
          <h2 id="ancestry-title">What part of the<br />world do your<br />ancestors come from?</h2>
          <p><span>Trace your roots across regions and discover</span> <span>the people and places your DNA connects you to.</span></p>
          <a class="arrow-link arrow-link--light" href="#report">${chevron}Learn more</a>
        </div>
      </div>
    </section>
  </div>
  ${stageCopy}
</main>`
}

/** The single fixed background layer shared by every section on the page. */
export function backgroundMarkup(): string {
  return `
<div class="helix-stage" aria-hidden="true">
  <div class="helix-stage__bg"></div>
  <canvas class="helix-canvas" data-helix="scene"></canvas>
  <div class="helix-stage__veil" data-helix-veil></div>
</div>`
}
