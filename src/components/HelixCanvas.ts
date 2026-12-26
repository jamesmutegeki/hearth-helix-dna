import { HelixScene } from '../helix/HelixScene'

/** Handle returned by `initHelixCanvas`; the scroll choreography owns the pose. */
export interface HelixController {
  setProgress: (progress: number) => void
  dispose: () => void
}

const clamp01 = (value: number) => Math.min(1, Math.max(0, value))
const smooth = (value: number) => {
  const t = clamp01(value)
  return t * t * (3 - 2 * t)
}

/**
 * Emergency 2D painter used only when WebGL is unavailable. It draws the same
 * idea (two strand colours joined by amber rungs, on transparent) so the stage
 * never turns into an empty rectangle.
 */
function paintFallback(
  canvas: HTMLCanvasElement,
  seconds: number,
  progress: number,
  parallaxX: number,
  parallaxY: number,
): void {
  const context = canvas.getContext('2d')
  if (!context) return
  const width = canvas.width
  const height = canvas.height
  context.clearRect(0, 0, width, height)

  const unit = Math.min(width, height) / 900
  const zoom = 1 + smooth((progress - 0.5) / 0.35) * 1.9
  const shiftX = ((progress - 0.25) / 0.75) * 0.2 + parallaxX * 0.012
  const shiftY = -((progress - 0.3) / 0.7) * 0.05 + parallaxY * 0.01
  const span = Math.min(width, height) * 1.25
  const twist = seconds * 0.5 + progress * 3.2

  context.save()
  context.translate(width / 2 + shiftX * width, height / 2 + shiftY * height)
  context.rotate(-Math.PI / 4.4 + progress * 0.22 + Math.sin(twist * 0.5) * 0.015)
  context.scale(zoom, zoom)

  const tone = (warm: boolean) =>
    warm ? 'rgba(255, 179, 71, 0.95)' : 'rgba(91, 214, 255, 0.95)'

  for (let strand = 0; strand < 2; strand += 1) {
    context.beginPath()
    for (let step = 0; step <= 90; step += 1) {
      const t = step / 90
      const x = (t - 0.5) * span
      const phase = t * Math.PI * 5.1 + twist + strand * Math.PI
      const y = Math.sin(phase) * unit * 92
      if (step === 0) context.moveTo(x, y)
      else context.lineTo(x, y)
    }
    context.strokeStyle = strand === 0 ? 'rgba(76, 168, 255, 0.85)' : 'rgba(38, 110, 204, 0.85)'
    context.lineWidth = unit * 22
    context.lineCap = 'round'
    context.shadowColor = strand === 0 ? 'rgba(60, 170, 255, 0.8)' : 'rgba(20, 90, 190, 0.6)'
    context.shadowBlur = unit * 26
    context.stroke()
    context.shadowBlur = 0
    context.strokeStyle = 'rgba(166, 226, 255, 0.55)'
    context.lineWidth = unit * 5
    context.stroke()
  }

  const rungs = 34
  for (let index = 0; index < rungs; index += 1) {
    const t = (index + 0.5) / rungs
    const x = (t - 0.5) * span
    const phase = t * Math.PI * 5.1 + twist
    const yA = Math.sin(phase) * unit * 92
    const yB = Math.sin(phase + Math.PI) * unit * 92
    context.beginPath()
    context.moveTo(x, yA)
    context.lineTo(x, yB)
    context.strokeStyle = 'rgba(96, 160, 230, 0.4)'
    context.lineWidth = unit * 5
    context.stroke()

    for (const [y, warm] of [
      [yA, index % 2 === 0],
      [yB, index % 2 !== 0],
    ] as Array<[number, boolean]>) {
      context.beginPath()
      context.arc(x, y, unit * (index % 5 === 0 ? 11 : 8), 0, Math.PI * 2)
      context.fillStyle = tone(warm)
      context.shadowColor = tone(warm)
      context.shadowBlur = unit * 28
      context.fill()
      context.shadowBlur = 0
    }
  }
  context.restore()
}

/**
 * Mounts the page's single fixed helix canvas. The same renderer serves the
 * whole scroll: it is created once, resized with the viewport and rendered
 * every animation frame so the helix always carries a little idle sway and
 * light breathing even when the scroll is still.
 */
export function initHelixCanvas(options: { reduced: boolean }): HelixController {
  let canvas = document.querySelector<HTMLCanvasElement>('canvas[data-helix="scene"]')
  if (!canvas) throw new Error('The helix canvas is missing from the page')

  let scene: HelixScene | null = null
  try {
    scene = new HelixScene(canvas)
  } catch (error) {
    console.warn('WebGL helix unavailable; painting the 2D fallback instead.', error)
    // A canvas that already holds a failed WebGL context cannot give out a 2D
    // context, so swap in a clean canvas before falling back.
    const fresh = canvas.cloneNode(false) as HTMLCanvasElement
    canvas.replaceWith(fresh)
    canvas = fresh
    canvas.dataset.fallback = '2d'
  }

  const canvasEl = canvas
  const reduced = options.reduced
  canvasEl.dataset.motion = reduced ? 'reduced' : 'animated'
  canvasEl.dataset.helixReady = 'false'

  let progress = 0
  let pointerTargetX = 0
  let pointerTargetY = 0
  let pointerX = 0
  let pointerY = 0
  let width = 1
  let height = 1
  let raf = 0
  let visible = !document.hidden

  const draw = (seconds: number) => {
    pointerX += (pointerTargetX - pointerX) * 0.06
    pointerY += (pointerTargetY - pointerY) * 0.06
    const pose = reduced ? 0 : progress
    if (scene) scene.render(seconds, pose, pointerX, pointerY)
    else paintFallback(canvasEl, seconds, pose, pointerX, pointerY)
    if (canvasEl.dataset.helixReady !== 'true') canvasEl.dataset.helixReady = 'true'
  }

  const resize = () => {
    width = Math.max(1, window.innerWidth)
    height = Math.max(1, window.innerHeight)
    const pixelRatio = Math.min(window.devicePixelRatio || 1, 2)
    if (scene) {
      scene.setSize(width, height, pixelRatio)
    } else {
      canvasEl.width = Math.round(width * pixelRatio)
      canvasEl.height = Math.round(height * pixelRatio)
    }
    if (reduced) draw(0)
  }

  const loop = (now: number) => {
    raf = 0
    if (!visible) return
    draw(now / 1000)
    raf = requestAnimationFrame(loop)
  }

  const start = () => {
    if (raf || reduced || !visible) return
    raf = requestAnimationFrame(loop)
  }

  const stop = () => {
    if (!raf) return
    cancelAnimationFrame(raf)
    raf = 0
  }

  const onPointerMove = (event: PointerEvent) => {
    pointerTargetX = (event.clientX / width - 0.5) * 2
    pointerTargetY = (event.clientY / height - 0.5) * 2
  }

  const onPointerLeave = () => {
    pointerTargetX = 0
    pointerTargetY = 0
  }

  const onVisibility = () => {
    visible = !document.hidden
    if (visible) {
      draw(performance.now() / 1000)
      start()
    } else {
      stop()
    }
  }

  resize()
  // Paint one frame synchronously so the layer is never blank on first paint.
  draw(0)
  window.addEventListener('resize', resize, { passive: true })
  document.addEventListener('visibilitychange', onVisibility)
  if (!reduced) {
    window.addEventListener('pointermove', onPointerMove, { passive: true })
    document.documentElement.addEventListener('pointerleave', onPointerLeave)
    start()
  }

  return {
    setProgress: (next: number) => {
      progress = clamp01(next)
      if (reduced) draw(0)
    },
    dispose: () => {
      stop()
      window.removeEventListener('resize', resize)
      document.removeEventListener('visibilitychange', onVisibility)
      window.removeEventListener('pointermove', onPointerMove)
      document.documentElement.removeEventListener('pointerleave', onPointerLeave)
      scene?.dispose()
    },
  }
}
