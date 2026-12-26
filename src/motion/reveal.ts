/**
 * Scroll reveal for the lower page sections. Each `.reveal` block keeps its
 * CSS entrance once; under reduced motion (or without IntersectionObserver)
 * everything is shown immediately and nothing observes the scroll position.
 */
export function initReveal(reducedMotion: boolean): void {
  const reveals = Array.from(document.querySelectorAll<HTMLElement>('.reveal'))
  if (reveals.length === 0) return

  if (reducedMotion || !('IntersectionObserver' in window)) {
    reveals.forEach((element) => element.classList.add('is-visible'))
    return
  }

  const observer = new IntersectionObserver(
    (entries, instance) => {
      entries.forEach((entry) => {
        if (!entry.isIntersecting) return
        entry.target.classList.add('is-visible')
        instance.unobserve(entry.target)
      })
    },
    { threshold: 0.12, rootMargin: '0px 0px -6% 0px' },
  )
  reveals.forEach((element) => observer.observe(element))
}
