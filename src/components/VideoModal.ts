import type { LockScroll } from './Navbar'

/** Accessible dialog that plays the bundled helix motion-study clip. */
export function videoModalTemplate(): string {
  return `
<div class="modal" id="video-modal" data-video-modal hidden>
  <div class="modal__backdrop" data-video-close></div>
  <div class="modal__dialog" role="dialog" aria-modal="true" aria-labelledby="video-title" tabindex="-1" data-video-dialog>
    <div class="modal__head">
      <div>
        <p class="eyebrow">Motion study</p>
        <h2 id="video-title">Inside the helix</h2>
      </div>
      <button class="modal__close" type="button" data-video-close aria-label="Close video">close</button>
    </div>
    <video class="modal__video" data-video src="/media/helix-reference.mp4" poster="/media/helix-reference-poster.jpg" controls playsinline preload="metadata" muted></video>
    <p class="modal__note">Reference clip supplied for this design, shown here as the helix motion study. It runs for about eight seconds and has no audio.</p>
  </div>
</div>`
}

export function initVideoModal(onLock: LockScroll): void {
  const html = document.documentElement
  const main = document.querySelector<HTMLElement>('[data-main]')
  const footer = document.querySelector<HTMLElement>('[data-footer]')
  const header = document.querySelector<HTMLElement>('[data-header]')
  const modal = document.querySelector<HTMLElement>('[data-video-modal]')
  const dialog = document.querySelector<HTMLElement>('[data-video-dialog]')
  const video = document.querySelector<HTMLVideoElement>('[data-video]')
  const videoOpen = document.querySelector<HTMLButtonElement>('[data-video-open]')
  if (!main || !footer || !header || !modal || !dialog || !video || !videoOpen) {
    throw new Error('Video modal markup is incomplete')
  }
  const closeButtons = Array.from(modal.querySelectorAll<HTMLElement>('[data-video-close]'))

  let modalOpen = false

  const focusables = () =>
    Array.from(
      dialog.querySelectorAll<HTMLElement>(
        'a[href], button:not([disabled]), video[controls], input:not([disabled]), [tabindex]:not([tabindex="-1"])',
      ),
    )

  const openModal = () => {
    if (modalOpen) return
    modalOpen = true
    modal.hidden = false
    html.classList.add('modal-open')
    main.inert = true
    footer.inert = true
    header.inert = true
    onLock(true)
    dialog.focus()
    if (video.readyState >= 1) video.currentTime = 0
    video.muted = true
    const playback = video.play()
    if (playback) playback.catch(() => undefined)
  }

  const closeModal = (restoreFocus = true) => {
    if (!modalOpen) return
    modalOpen = false
    modal.hidden = true
    html.classList.remove('modal-open')
    main.inert = false
    footer.inert = false
    header.inert = false
    onLock(false)
    video.pause()
    if (restoreFocus) videoOpen.focus()
  }

  videoOpen.addEventListener('click', openModal)
  closeButtons.forEach((button) => {
    button.addEventListener('click', () => closeModal(true))
  })

  document.addEventListener('keydown', (event) => {
    if (!modalOpen) return
    if (event.key === 'Escape') {
      event.preventDefault()
      closeModal(true)
      return
    }
    if (event.key !== 'Tab') return
    const items = focusables()
    if (items.length === 0) {
      event.preventDefault()
      dialog.focus()
      return
    }
    const first = items[0]!
    const last = items[items.length - 1]!
    const active = document.activeElement
    if (event.shiftKey) {
      if (active === first || !dialog.contains(active)) {
        event.preventDefault()
        last.focus()
      }
    } else if (active === last || !dialog.contains(active)) {
      event.preventDefault()
      first.focus()
    }
  })
}
