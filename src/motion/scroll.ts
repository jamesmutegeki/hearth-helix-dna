import Lenis from 'lenis'
import gsap from 'gsap'
import { ScrollTrigger } from 'gsap/ScrollTrigger'

gsap.registerPlugin(ScrollTrigger)

export interface ScrollMotionOptions {
  reduced: boolean
  /** Called with the scrubbed stage progress (0 = hero, 1 = end of ancestry). */
  onProgress: (progress: number) => void
}

export interface ScrollMotion {
  /** Freeze or release page scrolling (menu overlay, video modal). */
  lock: (locked: boolean) => void
  dispose: () => void
}

const easeOutQuart = (t: number) => 1 - Math.pow(1 - t, 4)

/**
 * Motion engine for the page: Lenis supplies smooth inertia and GSAP
 * ScrollTrigger scrubs ONE stage timeline across the three-section hero →
 * change → ancestry run. The same scrubbed progress drives both the fixed
 * helix canvas and the copy cross-fades, so they can never drift apart.
 *
 * Under `prefers-reduced-motion` nothing is smoothed or scrubbed: the helix
 * renders a still frame, copy stays put and the browser handles the scroll.
 */
export function initScrollMotion({ reduced, onProgress }: ScrollMotionOptions): ScrollMotion {
  const stage = document.querySelector<HTMLElement>('[data-stage]')
  const heroCopy = document.querySelector<HTMLElement>('[data-stage-copy="hero"]')
  const changeCopy = document.querySelector<HTMLElement>('[data-stage-copy="change"]')
  const ancestryCopy = document.querySelector<HTMLElement>('[data-stage-copy="ancestry"]')
  if (!stage || !heroCopy || !changeCopy || !ancestryCopy) {
    throw new Error('The scroll stage markup is incomplete')
  }

  if (reduced) {
    onProgress(0)
    return { lock: () => undefined, dispose: () => undefined }
  }

  /* ------------------------------- Lenis -------------------------------- */

  const lenis = new Lenis({
    duration: 0.85,
    smoothWheel: true,
    wheelMultiplier: 0.92,
    autoRaf: false,
    anchors: false,
    autoToggle: false,
  })

  const raf = (time: number) => lenis.raf(time * 1000)
  const onLenisScroll = () => ScrollTrigger.update()
  lenis.on('scroll', onLenisScroll)
  gsap.ticker.add(raf)
  gsap.ticker.lagSmoothing(0)

  // In-page anchors: Lenis animates the page and the hash updates without a
  // native jump (native smooth scrolling would fight the inertia loop).
  const onAnchorClick = (event: MouseEvent) => {
    if (event.defaultPrevented || event.button !== 0) return
    if (event.metaKey || event.ctrlKey || event.shiftKey || event.altKey) return
    const target = event.target instanceof Element ? event.target.closest<HTMLAnchorElement>('a[href^="#"]') : null
    if (!target) return
    const href = target.getAttribute('href')
    if (!href || href === '#') return
    let id = href.slice(1)
    try {
      id = decodeURIComponent(id)
    } catch {
      /* keep the raw fragment */
    }
    const section = document.getElementById(id)
    if (!section) return
    event.preventDefault()
    if (location.hash !== href) history.pushState(null, '', href)
    lenis.scrollTo(section, { duration: 0.9, easing: easeOutQuart })
  }
  document.addEventListener('click', onAnchorClick)

  /* --------------------------- Stage timeline --------------------------- */

  const proxy = { progress: 0 }
  const timeline = gsap.timeline({
    defaults: { ease: 'none' },
    scrollTrigger: {
      trigger: stage,
      start: 'top top',
      end: 'bottom bottom',
      scrub: 1,
      invalidateOnRefresh: true,
    },
  })

  // 0 -> 1 across the whole stage. The helix reads this scrubbed value, so it
  // inherits the same smoothing as the copy transitions below.
  timeline.to(
    proxy,
    {
      progress: 1,
      duration: 1,
      ease: 'none',
      onUpdate: () => onProgress(proxy.progress),
    },
    0,
  )

  // 0.00-0.25  hero holds while the helix sways in the diagonal wide pose.
  // 0.25-0.55  hero lifts out, the camera zooms/rotates left and the change
  //            copy fades up on the right.
  // 0.55-0.85  change clears, the helix pushes into the glowing base-pair
  //            close-up and the ancestry copy slides in from the right.
  // 0.85-1.00  ancestry holds to the end of the stage.

  // Hero copy holds, then lifts out as the camera zooms in and shifts left.
  timeline.to(heroCopy, { opacity: 0, y: -56, duration: 0.11, ease: 'power1.in' }, 0.25)

  // "How will DNA testing change you?" fades up on the right, holds while the
  // helix parks left, then clears the frame before the macro push.
  timeline.fromTo(
    changeCopy,
    { opacity: 0, y: 40 },
    { opacity: 1, y: 0, duration: 0.12, ease: 'power2.out' },
    0.3,
  )
  timeline.to(changeCopy, { opacity: 0, y: -44, duration: 0.09, ease: 'power1.in' }, 0.56)

  // Ancestry copy slides in from the right as the helix pushes into the
  // glowing base-pair close-up, and stays for the rest of the stage.
  // Narrow screens have less room, so the slide starts closer to the edge to
  // keep the entering copy fully on-screen while it is already visible.
  const ancestrySlide = window.innerWidth < 768 ? 20 : 64
  timeline.fromTo(
    ancestryCopy,
    { opacity: 0, x: ancestrySlide },
    { opacity: 1, x: 0, duration: 0.16, ease: 'power2.out' },
    0.62,
  )

  timeline.scrollTrigger?.refresh()
  onProgress(proxy.progress)

  const onLoad = () => ScrollTrigger.refresh()
  window.addEventListener('load', onLoad)

  return {
    lock: (locked: boolean) => {
      if (locked) lenis.stop()
      else lenis.start()
    },
    dispose: () => {
      window.removeEventListener('load', onLoad)
      document.removeEventListener('click', onAnchorClick)
      timeline.scrollTrigger?.kill()
      timeline.kill()
      gsap.ticker.remove(raf)
      lenis.destroy()
    },
  }
}
