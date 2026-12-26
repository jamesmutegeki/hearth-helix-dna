import { spawn } from 'node:child_process'
import { existsSync } from 'node:fs'
import { mkdir, writeFile } from 'node:fs/promises'
import { createRequire } from 'node:module'
import path from 'node:path'
import process from 'node:process'
import { fileURLToPath } from 'node:url'
import { chromium } from 'playwright-core'

const require = createRequire(import.meta.url)
const axeSource = require('axe-core').source

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..')
const shotsDir = path.join(root, 'screenshots')
const port = process.env.CHECK_PORT || '4173'
const baseUrl = `http://127.0.0.1:${port}/`
const chromePath =
  process.env.CHROME_PATH ||
  'C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe'

if (!existsSync(chromePath)) {
  throw new Error(`Chrome was not found at ${chromePath}. Set CHROME_PATH to override.`)
}

await mkdir(shotsDir, { recursive: true })

const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms))

/* -------------------------------------------------------------------------- */
/*  Preview server                                                            */
/* -------------------------------------------------------------------------- */

const viteBin = path.join(root, 'node_modules', 'vite', 'bin', 'vite.js')
const server = spawn(
  process.execPath,
  [viteBin, 'preview', '--port', port, '--strictPort', '--host', '127.0.0.1'],
  { cwd: root, stdio: ['ignore', 'pipe', 'pipe'], windowsHide: true },
)

let serverLog = ''
server.stdout.on('data', (chunk) => {
  serverLog += chunk.toString()
})
server.stderr.on('data', (chunk) => {
  serverLog += chunk.toString()
})

async function waitForServer() {
  let lastError
  for (let attempt = 0; attempt < 60; attempt += 1) {
    if (server.exitCode !== null) {
      throw new Error(`Preview server exited early (${server.exitCode}).\n${serverLog}`)
    }
    try {
      const response = await fetch(baseUrl)
      if (response.ok) return
    } catch (error) {
      lastError = error
    }
    await sleep(250)
  }
  throw new Error(`Preview server did not answer at ${baseUrl}: ${lastError}\n${serverLog}`)
}

/* -------------------------------------------------------------------------- */
/*  Helpers                                                                   */
/* -------------------------------------------------------------------------- */

const report = {
  generatedAt: new Date().toISOString(),
  url: baseUrl,
  viewports: [],
  reducedMotion: null,
  screenshotFiles: [],
}

async function scrollTo(page, top) {
  await page.evaluate((value) => {
    window.scrollTo({ top: value, behavior: 'instant' })
  }, top)
  await page.waitForTimeout(120)
}

async function scrollThrough(page) {
  await page.evaluate(async () => {
    const root = document.documentElement
    const frame = () =>
      new Promise((resolve) => requestAnimationFrame(() => resolve()))
    // Small stops, each held for a rendered frame, so IntersectionObserver
    // judges every reveal block instead of a big jump skipping past it.
    const step = Math.max(240, Math.floor(window.innerHeight * 0.45))
    for (let y = 0; y <= root.scrollHeight; y += step) {
      window.scrollTo({ top: y, behavior: 'instant' })
      await frame()
      await frame()
      await new Promise((resolve) => setTimeout(resolve, 90))
    }
    window.scrollTo({ top: root.scrollHeight, behavior: 'instant' })
    await frame()
    await new Promise((resolve) => setTimeout(resolve, 700))
  })
}

async function scrollToSelector(page, selector, offset = 92) {
  await page.evaluate(
    ({ target, gap }) => {
      const element = document.querySelector(target)
      if (!element) return
      const top = element.getBoundingClientRect().top + window.scrollY - gap
      window.scrollTo({ top, behavior: 'instant' })
    },
    { target: selector, gap: offset },
  )
  await page.waitForTimeout(420)
}

async function takeShot(page, name, fullPage = false) {
  const file = path.join(shotsDir, name)
  await page.screenshot({ path: file, fullPage, animations: 'disabled', caret: 'hide' })
  report.screenshotFiles.push(name)
  return file
}

async function runAxe(page, label) {
  const result = await page.evaluate(async () => {
    const axeResult = await window.axe.run(document, {
      runOnly: {
        type: 'tag',
        values: ['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa', 'wcag22aa'],
      },
    })
    return {
      passes: axeResult.passes.length,
      incomplete: axeResult.incomplete.map((item) => ({
        id: item.id,
        nodes: item.nodes.length,
      })),
      violations: axeResult.violations.map((item) => ({
        id: item.id,
        impact: item.impact,
        help: item.help,
        nodes: item.nodes.slice(0, 6).map((node) => ({
          target: node.target.join(' '),
          summary: (node.failureSummary || '').replace(/\s+/g, ' ').slice(0, 260),
        })),
      })),
    }
  })
  return { label, ...result }
}

/* -------------------------------------------------------------------------- */
/*  Stage scroll sequence                                                      */
/* -------------------------------------------------------------------------- */

const STAGE_FRAMES = [0, 0.13, 0.25, 0.38, 0.5, 0.56, 0.63, 0.75, 0.85, 0.93, 1]

/**
 * Steps the three-section stage through keyframe percentages (plus in-between
 * frames for each transition), samples the single helix canvas and copy, and
 * stores one screenshot per frame. Filenames carry the viewport size so the
 * 1440x900 and 390x844 sets can be told apart at a glance.
 */
async function captureStageFrames(page, config, takeShot) {
  const label = `${config.context.viewport.width}x${config.context.viewport.height}`
  const frames = []
  for (const fraction of STAGE_FRAMES) {
    await page.evaluate((value) => {
      const stage = document.querySelector('[data-stage]')
      const top = stage.getBoundingClientRect().top + window.scrollY
      const max = Math.max(1, stage.offsetHeight - window.innerHeight)
      window.scrollTo({ top: top + max * value, behavior: 'instant' })
    }, fraction)
    // scrub: 1 eases the timeline toward the new scroll position; 1.75s lets
    // every tween settle before the frame is judged and captured.
    await page.waitForTimeout(1750)

    const snapshot = await page.evaluate(() => {
      const canvas = document.querySelector('canvas[data-helix]')
      let painted = 0
      let cyan = 0
      let gold = 0
      let signature = 0
      if (canvas) {
        const scratch = document.createElement('canvas')
        scratch.width = canvas.width
        scratch.height = canvas.height
        const context2d = scratch.getContext('2d', { willReadFrequently: true })
        if (context2d && canvas.width && canvas.height) {
          context2d.drawImage(canvas, 0, 0)
          const data = context2d.getImageData(0, 0, canvas.width, canvas.height).data
          const stride = Math.max(4, Math.floor(data.length / 120000) * 4)
          for (let index = 0; index < data.length; index += stride) {
            const r = data[index]
            const g = data[index + 1]
            const b = data[index + 2]
            const a = data[index + 3]
            if (a > 24) painted += 1
            if (a > 90 && b > 150 && b > r + 30) cyan += 1
            if (a > 90 && r > 150 && r > b + 40 && g > 70) gold += 1
            signature = (Math.imul(signature, 31) + r * 3 + g * 5 + b * 7 + a) >>> 0
          }
        }
      }
      const copy = {}
      for (const key of ['hero', 'change', 'ancestry']) {
        const element = document.querySelector(`[data-stage-copy="${key}"]`)
        const style = getComputedStyle(element)
        const rect = element.getBoundingClientRect()
        copy[key] = {
          opacity: Math.round(Number(style.opacity) * 1000) / 1000,
          transform: style.transform,
          top: Math.round(rect.top),
          left: Math.round(rect.left),
          right: Math.round(rect.right),
          bottom: Math.round(rect.bottom),
        }
      }
      const stage = document.querySelector('[data-stage]')
      const scroller = document.scrollingElement
      const progress = window.scrollY / Math.max(1, stage.offsetHeight - window.innerHeight)
      return {
        scrollY: Math.round(window.scrollY),
        progress: Math.round(progress * 1000) / 1000,
        viewportWidth: window.innerWidth,
        viewportHeight: window.innerHeight,
        scrollWidth: scroller.scrollWidth,
        canvasCount: document.querySelectorAll('canvas[data-helix]').length,
        canvas: {
          ready: canvas?.dataset.helixReady || '',
          motion: canvas?.dataset.motion || '',
          painted,
          cyan,
          gold,
          signature,
        },
        copy,
      }
    })

    const frame = { fraction, ...snapshot }
    frames.push(frame)
    await takeShot(page, `${config.name}-${label}-scroll-${String(Math.round(fraction * 100)).padStart(3, '0')}.png`)
  }
  return frames
}

/* -------------------------------------------------------------------------- */
/*  Viewport audit                                                            */
/* -------------------------------------------------------------------------- */

async function auditViewport(browser, config) {
  const context = await browser.newContext({
    ...config.context,
    locale: 'en-US',
    colorScheme: 'dark',
    reducedMotion: 'no-preference',
  })
  const page = await context.newPage()
  const consoleErrors = []
  const pageErrors = []
  const externalRequests = []
  const failedRequests = []
  const abortedMediaRequests = []
  const allRequests = []

  page.on('console', (message) => {
    if (message.type() === 'error') consoleErrors.push(message.text())
  })
  page.on('pageerror', (error) => pageErrors.push(error.message))
  page.on('request', (request) => {
    const url = request.url()
    allRequests.push(url)
    if (!url.startsWith(baseUrl) && !/^(data|blob):/.test(url)) externalRequests.push(url)
  })
  page.on('requestfailed', (request) => {
    const url = request.url()
    const errorText = request.failure()?.errorText || ''
    // Chrome routinely aborts media range requests when a clip is paused or
    // re-seeked. That is not a broken asset; the modal checks prove playback.
    if (url.startsWith(baseUrl) && /\/media\//.test(url) && errorText === 'net::ERR_ABORTED') {
      abortedMediaRequests.push(`${request.method()} ${url}`)
      return
    }
    failedRequests.push(`${request.method()} ${url} - ${errorText}`)
  })

  await page.goto(baseUrl, { waitUntil: 'networkidle' })
  await page.evaluate(async () => {
    await document.fonts.ready
    await new Promise((resolve) => requestAnimationFrame(() => requestAnimationFrame(resolve)))
  })
  await page.waitForTimeout(550)

  const checks = []
  const check = (name, pass, detail = '') => {
    checks.push({ name, pass: Boolean(pass), detail })
  }

  /* ----------------------------- Static checks ---------------------------- */

  const basics = await page.evaluate(() => {
    const ids = [...document.querySelectorAll('[id]')].map((node) => node.id)
    const duplicates = [...new Set(ids.filter((id, index) => ids.indexOf(id) !== index))]
    const anchorLinks = [...document.querySelectorAll('a[href^="#"]')]
      .map((link) => link.getAttribute('href'))
      .filter(Boolean)
    const brokenAnchors = anchorLinks.filter((href) => {
      if (href === '#') return true
      return !document.getElementById(decodeURIComponent(href.slice(1)))
    })
    // The helix lives on ONE fixed WebGL canvas. A WebGL context cannot hand
    // out a 2D context, so pixels are copied into a scratch 2D canvas first.
    const sampleCanvas = (canvas) => {
      let painted = 0
      let cyan = 0
      let gold = 0
      let signature = 0
      let rSum = 0
      let gSum = 0
      let bSum = 0
      if (!canvas) return { found: false, painted, cyan, gold }
      try {
        const scratch = document.createElement('canvas')
        scratch.width = canvas.width
        scratch.height = canvas.height
        const context2d = scratch.getContext('2d', { willReadFrequently: true })
        if (context2d && canvas.width && canvas.height) {
          context2d.drawImage(canvas, 0, 0)
          const data = context2d.getImageData(0, 0, canvas.width, canvas.height).data
          const stride = Math.max(4, Math.floor(data.length / 120000) * 4)
          for (let index = 0; index < data.length; index += stride) {
            const r = data[index]
            const g = data[index + 1]
            const b = data[index + 2]
            const a = data[index + 3]
            if (a > 24) painted += 1
            if (a > 90 && b > 150 && b > r + 30) cyan += 1
            if (a > 90 && r > 150 && r > b + 40 && g > 70) gold += 1
            signature = (Math.imul(signature, 31) + r * 3 + g * 5 + b * 7 + a) >>> 0
            rSum += r
            gSum += g
            bSum += b
          }
        }
      } catch (error) {
        return { found: true, error: String(error), painted, cyan, gold, signature }
      }
      return {
        found: true,
        painted,
        cyan,
        gold,
        signature,
        mean: [Math.round(rSum / 1000), Math.round(gSum / 1000), Math.round(bSum / 1000)],
        cssWidth: Math.round(canvas.getBoundingClientRect().width),
        cssHeight: Math.round(canvas.getBoundingClientRect().height),
        bitmapWidth: canvas.width,
        bitmapHeight: canvas.height,
        motion: canvas.dataset.motion || '',
        ready: canvas.dataset.helixReady || '',
        fallback: canvas.dataset.fallback || '',
      }
    }
    const canvases = [...document.querySelectorAll('canvas[data-helix]')].map((canvas) => ({
      variant: canvas.dataset.helix,
      ...sampleCanvas(canvas),
    }))
    const layerNode = document.querySelector('.helix-stage')
    const layerStyle = layerNode ? getComputedStyle(layerNode) : null
    const layerRect = layerNode?.getBoundingClientRect()
    const layerBg = document.querySelector('.helix-stage__bg')
    const stageLayer = layerNode
      ? {
          position: layerStyle.position,
          zIndex: layerStyle.zIndex,
          pointerEvents: layerStyle.pointerEvents,
          top: Math.round(layerRect.top),
          left: Math.round(layerRect.left),
          width: Math.round(layerRect.width),
          height: Math.round(layerRect.height),
          viewportWidth: window.innerWidth,
          viewportHeight: window.innerHeight,
          canvasCount: document.querySelectorAll('canvas[data-helix]').length,
          canvasParentIsLayer: document.querySelectorAll('canvas[data-helix]').length === 1 &&
            document.querySelector('canvas[data-helix]').parentElement === layerNode,
          veil: Boolean(document.querySelector('[data-helix-veil]')),
          gradient: layerBg ? getComputedStyle(layerBg).backgroundImage : '',
          stackedBackgrounds: document.querySelectorAll(
            '.hero__backdrop, .change__plate, .stage img, .hero canvas, .change canvas, .ancestry canvas',
          ).length,
        }
      : null
    const watch = document.querySelector('[data-video-open]')
    const video = document.querySelector('#video-modal video')
    const bodyStyle = getComputedStyle(document.body)
    const h1 = document.querySelector('h1')
    const rootStyle = getComputedStyle(document.documentElement)
    return {
      lang: document.documentElement.lang,
      title: document.title,
      h1: h1?.innerText.replace(/\s+/g, ' ').trim() || '',
      h1Count: document.querySelectorAll('h1').length,
      h1Font: h1 ? getComputedStyle(h1).fontFamily : '',
      h1Size: h1 ? parseFloat(getComputedStyle(h1).fontSize) : 0,
      screenReaderOnlyTitle: (() => {
        const heading = document.querySelector('h1')
        if (!heading) return false
        const rect = heading.getBoundingClientRect()
        return getComputedStyle(heading).visibility === 'hidden' || rect.width < 2
      })(),
      sectionIds: [...document.querySelectorAll('main section[id]')].map((node) => node.id),
      duplicates,
      brokenAnchors: [...new Set(brokenAnchors)],
      fonts: {
        status: document.fonts.status,
        bodyStack: bodyStyle.fontFamily,
        h1Stack: h1 ? getComputedStyle(h1).fontFamily : '',
        loadedFaces: [...document.fonts]
          .filter((face) => face.status === 'loaded')
          .map((face) => `${face.family}|${face.style}|${face.weight}`),
        anySerifInUse: [...document.querySelectorAll('h1, h2, h3, p, a, button, summary, input')]
          .filter((node) => /fraunces|georgia|times/i.test(getComputedStyle(node).fontFamily))
          .length,
      },
      theme: {
        bodyBg: bodyStyle.backgroundColor,
        bodyBgImage: bodyStyle.backgroundImage,
        bodyColor: bodyStyle.color,
        cyan: rootStyle.getPropertyValue('--cyan').trim(),
        gold: rootStyle.getPropertyValue('--gold').trim(),
      },
      canvases,
      stageLayer,
      watch: {
        present: Boolean(watch),
        text: watch?.innerText.replace(/\s+/g, ' ').trim() || '',
        label: watch?.getAttribute('aria-label') || '',
        hasPopup: watch?.getAttribute('aria-haspopup') || '',
        height: watch ? Math.round(watch.getBoundingClientRect().height) : 0,
      },
      orderNow: (() => {
        const hero = document.querySelector('.hero')
        const link = [...(hero?.querySelectorAll('a[href]') || [])].find((node) =>
          /order now/i.test(node.textContent || ''),
        )
        return { href: link?.getAttribute('href') || '', text: link?.innerText.trim() || '' }
      })(),
      learnMore: (() => {
        const section = document.querySelector('#ancestry')
        const link = [...(section?.querySelectorAll('a[href]') || [])].find((node) =>
          /learn more/i.test(node.textContent || ''),
        )
        return { href: link?.getAttribute('href') || '', text: link?.innerText.trim() || '' }
      })(),
      questionHeading: document.querySelector('#ancestry h2')?.innerText.replace(/\s+/g, ' ').trim() || '',
      modal: {
        hidden: !document.querySelector('#video-modal') || document.querySelector('#video-modal').hidden,
        videoSrc: video?.getAttribute('src') || '',
        controls: Boolean(video?.controls),
        autoplay: Boolean(video?.autoplay),
        muted: Boolean(video?.muted),
        poster: video?.getAttribute('poster') || '',
      },
      awaitVideoModal: (() => {
        // The waitlist form must not carry a real submission target.
        const form = document.querySelector('[data-waitlist]')
        return form ? Boolean(form.getAttribute('action')) : false
      })(),
      disclaimers: [...document.querySelectorAll('body *')]
        .filter(
          (node) =>
            node.children.length === 0 &&
            /illustrative|preview only|no payment|sample values|fictional|placeholder data/i.test(
              node.textContent || '',
            ),
        ).length,
      hasSkippedMarkup: /lorem ipsum|add to cart|buy now|testimonial from|trusted by/i.test(
        document.body.innerText,
      ),
    }
  })

  check('Document language is English', basics.lang === 'en', basics.lang)
  check(
    'Exactly one visible H1 with the hero promise',
    basics.h1Count === 1 &&
      !basics.screenReaderOnlyTitle &&
      /^Find out what your DNA says about you and your family\.?$/.test(basics.h1),
    basics.h1,
  )
  check('No duplicate element IDs', basics.duplicates.length === 0, basics.duplicates.join(', '))
  check('Every in-page anchor resolves', basics.brokenAnchors.length === 0, basics.brokenAnchors.join(', '))
  check('All seven page sections are rendered', basics.sectionIds.length >= 7, basics.sectionIds.join(', '))

  const loadedFaces = basics.fonts.loadedFaces
  check(
    'Manrope is the only family and is loaded',
    basics.fonts.status === 'loaded' &&
      /Manrope Variable/.test(basics.fonts.bodyStack) &&
      /Manrope Variable/.test(basics.fonts.h1Stack) &&
      basics.fonts.anySerifInUse === 0 &&
      loadedFaces.some((face) => face.startsWith('Manrope Variable|normal|')),
    JSON.stringify(basics.fonts),
  )
  check(
    'Theme is midnight navy with cyan and gold tokens',
    /rgb\(4,\s*11,\s*23\)|rgba\(4,\s*11,\s*23/.test(basics.theme.bodyBg) &&
      basics.theme.cyan.toLowerCase() === '#5bd6ff' &&
      basics.theme.gold.toLowerCase() === '#ffb347',
    JSON.stringify(basics.theme),
  )

  const helixCanvas = basics.canvases[0]
  const layer = basics.stageLayer
  check(
    'One fixed helix layer covers the viewport with a single canvas',
    Boolean(layer) &&
      layer.position === 'fixed' &&
      layer.zIndex === '0' &&
      layer.pointerEvents === 'none' &&
      layer.top === 0 &&
      layer.left === 0 &&
      layer.width === layer.viewportWidth &&
      layer.height === layer.viewportHeight &&
      layer.canvasCount === 1 &&
      layer.canvasParentIsLayer &&
      layer.veil &&
      /radial-gradient/.test(layer.gradient) &&
      layer.stackedBackgrounds === 0,
    JSON.stringify(layer),
  )
  check(
    'Helix scene canvas is sized, ready, animated and painted with cyan and gold',
    basics.canvases.length === 1 &&
      helixCanvas.variant === 'scene' &&
      helixCanvas.cssWidth === layer.viewportWidth &&
      helixCanvas.cssHeight === layer.viewportHeight &&
      helixCanvas.bitmapWidth >= helixCanvas.cssWidth &&
      helixCanvas.painted > 60 &&
      helixCanvas.cyan > 12 &&
      helixCanvas.gold > 8 &&
      helixCanvas.ready === 'true' &&
      helixCanvas.motion === 'animated' &&
      helixCanvas.fallback === '',
    JSON.stringify(helixCanvas),
  )

  check(
    'Watch video control is a labelled round play affordance',
    basics.watch.present &&
      /Watch video/i.test(`${basics.watch.text} ${basics.watch.label}`) &&
      basics.watch.height >= 44 &&
      basics.watch.hasPopup === 'dialog',
    JSON.stringify(basics.watch),
  )
  check(
    'Order now link points to the kit section',
    basics.orderNow.href === '#kit' && /Order now/i.test(basics.orderNow.text),
    JSON.stringify(basics.orderNow),
  )
  check(
    'Ancestry section asks the question and links Learn more to the report',
    /What part of the world do your ancestors come from\?/.test(basics.questionHeading) &&
      basics.learnMore.href === '#report' &&
      /Learn more/i.test(basics.learnMore.text),
    JSON.stringify({ heading: basics.questionHeading, learnMore: basics.learnMore }),
  )
  check(
    'Video modal starts hidden with the reference clip configured without autoplay',
    basics.modal.hidden &&
      basics.modal.videoSrc === '/media/helix-reference.mp4' &&
      basics.modal.controls &&
      !basics.modal.autoplay &&
      /helix-reference-poster\.jpg$/.test(basics.modal.poster),
    JSON.stringify(basics.modal),
  )
  check('Waitlist form has no submission target', !basics.awaitVideoModal)
  check('Sample / illustrative disclaimers are present', basics.disclaimers >= 8, `found ${basics.disclaimers}`)
  check('No leftover starter or fake-endorsement copy', !basics.hasSkippedMarkup)

  /* --------------------------- Scroll & overflow --------------------------- */

  await scrollThrough(page)
  // Let the final reveal transitions finish before judging their opacity.
  await page.waitForTimeout(1300)

  const layout = await page.evaluate(() => {
    const root = document.documentElement
    const viewport = window.innerWidth
    const offenders = []
    for (const element of document.querySelectorAll('body *')) {
      const style = getComputedStyle(element)
      if (style.position === 'fixed' || style.position === 'absolute') continue
      if (style.visibility === 'hidden' || style.display === 'none') continue
      if (element.closest('[hidden]')) continue
      const rect = element.getBoundingClientRect()
      if (rect.width > 0 && (rect.right > viewport + 1.5 || rect.left < -1.5)) {
        let clipped = false
        for (let ancestor = element.parentElement; ancestor; ancestor = ancestor.parentElement) {
          const ancestorStyle = getComputedStyle(ancestor)
          const clipsX =
            /hidden|clip/.test(ancestorStyle.overflowX) ||
            ancestorStyle.overflow === 'hidden' ||
            ancestorStyle.overflow === 'clip'
          if (clipsX) {
            clipped = true
            break
          }
        }
        if (!clipped) {
          offenders.push({
            tag: element.tagName.toLowerCase(),
            className: String(element.className).slice(0, 60),
            left: Math.round(rect.left),
            right: Math.round(rect.right),
          })
        }
      }
    }
    const revealNodes = [...document.querySelectorAll('.reveal')]
    const header = document.querySelector('[data-header]')
    return {
      viewport,
      scrollWidth: root.scrollWidth,
      bodyScrollWidth: document.body.scrollWidth,
      height: root.scrollHeight,
      reveals: revealNodes.length,
      unrevealedNodes: revealNodes
        .filter((node) => Number(getComputedStyle(node).opacity) < 0.99)
        .map((node) => `${node.tagName.toLowerCase()}.${String(node.className).replace('reveal', '').trim()}`),
      unrevealed: revealNodes.filter((node) => Number(getComputedStyle(node).opacity) < 0.99).length,
      offenders: offenders.slice(0, 8),
      headerScrolled: Boolean(header?.classList.contains('is-scrolled')),
    }
  })

  check(
    'No horizontal overflow',
    layout.scrollWidth <= layout.viewport + 1 && layout.offenders.length === 0,
    JSON.stringify({ scrollWidth: layout.scrollWidth, viewport: layout.viewport, offenders: layout.offenders }),
  )
  check(
    'All scroll-reveal elements become visible',
    layout.reveals > 0 && layout.unrevealed === 0,
    `${layout.reveals - layout.unrevealed}/${layout.reveals} revealed${layout.unrevealed ? ` (${layout.unrevealedNodes.join(', ')})` : ''}`,
  )
  check('Header gains its scrolled glass state', layout.headerScrolled)

  /* -------------------- Stage scroll sequence & screenshots ----------------- */

  const stageFrames = await captureStageFrames(page, config, takeShot)
  const frameAt = (fraction) =>
    stageFrames.find((frame) => Math.abs(frame.fraction - fraction) < 0.001)
  const f0 = frameAt(0)
  const f25 = frameAt(0.25)
  const f50 = frameAt(0.5)
  const f75 = frameAt(0.75)
  const f100 = frameAt(1)

  check(
    'Stage scroll maps 0-100% onto one continuous hero → change → ancestry run',
    stageFrames.every((frame) => Math.abs(frame.progress - frame.fraction) < 0.03) &&
      stageFrames.every((frame) => frame.scrollWidth <= frame.viewportWidth + 1),
    JSON.stringify(stageFrames.map((frame) => [frame.fraction, frame.progress, frame.scrollWidth])),
  )
  check(
    'One canvas is resampled across the whole stage and every frame is painted',
    stageFrames.every(
      (frame) =>
        frame.canvasCount === 1 &&
        frame.canvas.ready === 'true' &&
        frame.canvas.motion === 'animated' &&
        frame.canvas.painted > 40,
    ) && new Set(stageFrames.map((frame) => frame.canvas.signature)).size >= 8,
    JSON.stringify(
      stageFrames.map((frame) => [
        frame.fraction,
        frame.canvas.painted,
        frame.canvas.cyan,
        frame.canvas.gold,
        frame.canvas.signature,
      ]),
    ),
  )
  check(
    'The helix visibly moves and zooms between 0%, 50% and 100%',
    f0.canvas.signature !== f50.canvas.signature &&
      f50.canvas.signature !== f100.canvas.signature &&
      f0.canvas.signature !== f100.canvas.signature &&
      f100.canvas.gold > 8 &&
      f100.canvas.cyan > 6,
    JSON.stringify([f0.canvas, f50.canvas, f100.canvas].map((c) => [c.painted, c.cyan, c.gold, c.signature])),
  )
  check(
    'Copy cross-fades: hero at 0-25%, change at 50%, ancestry at 75-100%',
    f0.copy.hero.opacity >= 0.99 &&
      f0.copy.change.opacity <= 0.02 &&
      f0.copy.ancestry.opacity <= 0.02 &&
      f25.copy.hero.opacity >= 0.85 &&
      f25.copy.change.opacity <= 0.25 &&
      f50.copy.change.opacity >= 0.95 &&
      f50.copy.hero.opacity <= 0.05 &&
      f50.copy.ancestry.opacity <= 0.05 &&
      f75.copy.ancestry.opacity >= 0.5 &&
      f75.copy.change.opacity <= 0.12 &&
      f100.copy.ancestry.opacity >= 0.99 &&
      f100.copy.change.opacity <= 0.05 &&
      f100.copy.hero.opacity <= 0.05,
    JSON.stringify(
      stageFrames.map((frame) => [
        frame.fraction,
        frame.copy.hero.opacity,
        frame.copy.change.opacity,
        frame.copy.ancestry.opacity,
      ]),
    ),
  )
  let inFrameAtRest = true
  let horizontal = true
  let unclipped = true
  for (const frame of stageFrames) {
    for (const key of ['hero', 'change', 'ancestry']) {
      const box = frame.copy[key]
      if (box.opacity <= 0.15) continue
      if (box.left < -2 || box.right > frame.viewportWidth + 2) horizontal = false
      const restsHere =
        (frame.fraction === 0 && key === 'hero') ||
        (frame.fraction === 0.25 && key === 'hero') ||
        (frame.fraction === 0.5 && key === 'change') ||
        (frame.fraction === 1 && key === 'ancestry')
      if (
        restsHere &&
        (box.left < -2 ||
          box.right > frame.viewportWidth + 2 ||
          box.top < -2 ||
          box.bottom > frame.viewportHeight + 2)
      ) {
        inFrameAtRest = false
      }
    }
  }
  check(
    'Visible stage copy stays unclipped: inside the viewport at rest poses and never off-screen sideways',
    inFrameAtRest && horizontal && unclipped,
    JSON.stringify(
      stageFrames.map((frame) => [
        frame.fraction,
        ['hero', 'change', 'ancestry'].map((key) => [key, frame.copy[key].opacity, frame.copy[key].left, frame.copy[key].right, frame.copy[key].top, frame.copy[key].bottom]),
      ]),
    ).slice(0, 1800),
  )

  /* ------------------------------- Screenshots ------------------------------ */

  await scrollTo(page, 0)
  await page.waitForTimeout(550)
  await takeShot(page, `${config.name}-hero.png`)
  await takeShot(page, `${config.name}-full.png`, true)

  for (const [label, selector, offset] of [
    ['ancestry', '#ancestry', 0],
    ['report', '#report .section__head', 96],
    ['privacy', '#privacy', 88],
    ['kit', '#kit .kit__card', 96],
    ['faq', '#faq', 88],
    ['waitlist', '#waitlist .waitlist__card', 96],
    ['footer', '.site-footer', 40],
  ]) {
    await scrollToSelector(page, selector, offset)
    await page.waitForTimeout(350)
    await takeShot(page, `${config.name}-${label}.png`)
  }

  await scrollTo(page, 0)
  await page.waitForTimeout(400)

  /* ---------------------------------- Axe --------------------------------- */

  await page.addScriptTag({ content: axeSource })
  const axeResults = []
  axeResults.push(await runAxe(page, 'default'))

  /* ------------------------------ Interactions ----------------------------- */

  // Hero arrow link: smooth-scrolls to the kit section.
  await page.locator('.hero a[href="#kit"]').click()
  await page.waitForTimeout(1600)
  const afterOrderNow = await page.evaluate(() => {
    const kit = document.querySelector('#kit')
    return {
      scrollY: Math.round(window.scrollY),
      kitTop: Math.round(kit?.getBoundingClientRect().top ?? -999),
      hash: location.hash,
    }
  })
  check(
    'Order now scrolls to the kit section',
    afterOrderNow.hash === '#kit' &&
      afterOrderNow.scrollY > 300 &&
      afterOrderNow.kitTop > -10 &&
      afterOrderNow.kitTop < 160,
    JSON.stringify(afterOrderNow),
  )

  // Ancestry link: Learn more scrolls to the sample report.
  await scrollToSelector(page, '#ancestry', 0)
  await page.locator('#ancestry a[href="#report"]').click()
  await page.waitForTimeout(1600)
  const afterLearnMore = await page.evaluate(() => {
    const target = document.querySelector('#report')
    return {
      scrollY: Math.round(window.scrollY),
      reportTop: Math.round(target?.getBoundingClientRect().top ?? -999),
      hash: location.hash,
    }
  })
  check(
    'Learn more scrolls to the sample report',
    afterLearnMore.hash === '#report' &&
      afterLearnMore.reportTop > -10 &&
      afterLearnMore.reportTop < 170,
    JSON.stringify(afterLearnMore),
  )

  /* ------------------------------ Video modal ------------------------------ */

  await scrollTo(page, 0)
  await page.waitForTimeout(450)
  await page.locator('[data-video-open]').click()
  await page.waitForTimeout(900)

  const modalOpen = await page.evaluate(async () => {
    const modal = document.querySelector('#video-modal')
    const dialog = document.querySelector('[data-video-dialog]')
    const video = modal.querySelector('video')
    const main = document.querySelector('[data-main]')
    // Give the clip a moment to start decoding after play() was requested.
    const started = performance.now()
    while (performance.now() - started < 2500) {
      if (video.readyState >= 2 && !video.paused && video.currentTime > 0.02) break
      await new Promise((resolve) => setTimeout(resolve, 100))
    }
    const rect = dialog.getBoundingClientRect()
    return {
      hidden: modal.hidden,
      htmlOpen: document.documentElement.classList.contains('modal-open'),
      mainInert: main.inert,
      focusInside: dialog.contains(document.activeElement),
      activeLabel: document.activeElement?.getAttribute('aria-label') || document.activeElement?.tagName || '',
      dialogInViewport: rect.top >= -1 && rect.left >= -1 && rect.right <= window.innerWidth + 1 && rect.bottom <= window.innerHeight + 1,
      video: {
        src: video.currentSrc || video.src,
        readyState: video.readyState,
        paused: video.paused,
        currentTime: Number(video.currentTime.toFixed(2)),
        duration: Number.isFinite(video.duration) ? Number(video.duration.toFixed(2)) : null,
        videoWidth: video.videoWidth,
        videoHeight: video.videoHeight,
        muted: video.muted,
        controls: video.controls,
      },
    }
  })
  check(
    'Watch video opens an accessible modal and locks the page',
    !modalOpen.hidden && modalOpen.htmlOpen && modalOpen.mainInert && modalOpen.focusInside && modalOpen.dialogInViewport,
    JSON.stringify({ ...modalOpen, video: undefined }),
  )
  check(
    'Reference video metadata loads in the modal',
    /\/media\/helix-reference\.mp4/.test(modalOpen.video.src) &&
      modalOpen.video.readyState >= 2 &&
      modalOpen.video.videoWidth > 0 &&
      (modalOpen.video.duration ?? 0) > 3,
    JSON.stringify(modalOpen.video),
  )
  check(
    'Reference video plays after pressing Watch video',
    !modalOpen.video.paused && modalOpen.video.currentTime > 0.02,
    JSON.stringify(modalOpen.video),
  )
  await takeShot(page, `${config.name}-modal.png`)
  axeResults.push(await runAxe(page, 'video-modal-open'))

  await page.keyboard.press('Escape')
  await page.waitForTimeout(400)
  const modalAfterEscape = await page.evaluate(() => {
    const modal = document.querySelector('#video-modal')
    const video = modal.querySelector('video')
    return {
      hidden: modal.hidden,
      htmlOpen: document.documentElement.classList.contains('modal-open'),
      mainInert: document.querySelector('[data-main]').inert,
      videoPaused: video.paused,
      focusOnTrigger: document.activeElement === document.querySelector('[data-video-open]'),
    }
  })
  check(
    'Escape closes the video modal, pauses playback and returns focus',
    modalAfterEscape.hidden &&
      !modalAfterEscape.htmlOpen &&
      !modalAfterEscape.mainInert &&
      modalAfterEscape.videoPaused &&
      modalAfterEscape.focusOnTrigger,
    JSON.stringify(modalAfterEscape),
  )

  await page.locator('[data-video-open]').click()
  await page.waitForTimeout(450)
  await page.locator('.modal__close').click()
  await page.waitForTimeout(350)
  check(
    'Close button dismisses the video modal',
    await page.evaluate(() => {
      const modal = document.querySelector('#video-modal')
      return (
        modal.hidden &&
        !document.documentElement.classList.contains('modal-open') &&
        document.activeElement === document.querySelector('[data-video-open]')
      )
    }),
  )

  await page.locator('[data-video-open]').click()
  await page.waitForTimeout(450)
  await page.mouse.click(8, 8)
  await page.waitForTimeout(350)
  check(
    'Clicking the backdrop dismisses the video modal',
    await page.evaluate(() => {
      const modal = document.querySelector('#video-modal')
      return modal.hidden && !document.documentElement.classList.contains('modal-open')
    }),
  )

  /* ------------------------------ Report tabs ------------------------------ */

  await scrollToSelector(page, '.report__shell', 100)
  await page.locator('#tab-traits').click()
  check(
    'Report tab click shows Traits and hides Ancestry',
    (await page.locator('#tab-traits').getAttribute('aria-selected')) === 'true' &&
      (await page.locator('#panel-traits').isVisible()) &&
      !(await page.locator('#panel-ancestry').isVisible()),
  )
  axeResults.push(await runAxe(page, 'report-traits'))

  await page.locator('#tab-relatives').click()
  await page.waitForTimeout(250)
  await takeShot(page, `${config.name}-report-relatives.png`)
  check(
    'Relatives tab shows fictional sample matches only',
    (await page.locator('#panel-relatives').isVisible()) &&
      !(await page.locator('#panel-traits').isVisible()) &&
      /Fictional sample rows/i.test(await page.locator('#panel-relatives').innerText()) &&
      /Sample match 01/.test(await page.locator('#panel-relatives').innerText()),
  )

  await page.locator('#tab-relatives').focus()
  await page.keyboard.press('ArrowRight')
  check(
    'ArrowRight wraps from Relatives to Ancestry',
    (await page.evaluate(() => document.activeElement?.id)) === 'tab-ancestry' &&
      (await page.locator('#panel-ancestry').isVisible()) &&
      !(await page.locator('#panel-relatives').isVisible()),
  )
  await page.keyboard.press('ArrowRight')
  check(
    'ArrowRight moves to the Traits panel',
    (await page.evaluate(() => document.activeElement?.id)) === 'tab-traits' &&
      (await page.locator('#panel-traits').isVisible()),
  )
  await page.keyboard.press('End')
  check(
    'End key moves to the Relatives panel',
    (await page.evaluate(() => document.activeElement?.id)) === 'tab-relatives' &&
      (await page.locator('#panel-relatives').isVisible()),
  )
  await page.keyboard.press('Home')
  check(
    'Home key returns to the Ancestry panel',
    (await page.evaluate(() => document.activeElement?.id)) === 'tab-ancestry' &&
      (await page.locator('#panel-ancestry').isVisible()),
  )
  await page.keyboard.press('ArrowLeft')
  check(
    'ArrowLeft moves back to the Relatives panel',
    (await page.evaluate(() => document.activeElement?.id)) === 'tab-relatives' &&
      (await page.locator('#panel-relatives').isVisible()),
  )
  await page.locator('#tab-ancestry').click()

  /* --------------------------- Privacy preview ---------------------------- */

  await scrollToSelector(page, '.privacy__panel', 110)
  const privacyDefault = await page.locator('[data-privacy-summary]').innerText()
  check(
    'Privacy preview starts with matching and download on, research off',
    (await page.locator('[data-privacy="matches"]').isChecked()) &&
      (await page.locator('[data-privacy="download"]').isChecked()) &&
      !(await page.locator('[data-privacy="research"]').isChecked()) &&
      /relative matching on/.test(privacyDefault) &&
      /raw data download on/.test(privacyDefault) &&
      /research use off/.test(privacyDefault),
    privacyDefault,
  )
  await page.locator('[data-privacy="research"]').check({ force: true })
  const privacyResearch = await page.locator('[data-privacy-summary]').innerText()
  check('Research switch updates the summary', /research use on/.test(privacyResearch), privacyResearch)
  await page.locator('[data-privacy="matches"]').uncheck({ force: true })
  await page.locator('[data-privacy="download"]').uncheck({ force: true })
  const privacyOff = await page.locator('[data-privacy-summary]').innerText()
  check(
    'Matching and download switches can be turned off',
    /relative matching off/.test(privacyOff) && /raw data download off/.test(privacyOff),
    privacyOff,
  )
  await takeShot(page, `${config.name}-privacy-toggled.png`)
  await page.locator('[data-privacy="matches"]').check({ force: true })
  await page.locator('[data-privacy="download"]').check({ force: true })
  await page.locator('[data-privacy="research"]').uncheck({ force: true })

  /* --------------------------------- FAQ ---------------------------------- */

  await scrollToSelector(page, '.faq__list', 110)
  const faqItems = page.locator('.faq details')
  const secondFaq = faqItems.nth(1)
  const faqInitiallyClosed = !(await secondFaq.evaluate((node) => node.open))
  await secondFaq.locator('summary').click()
  await page.waitForTimeout(200)
  const faqOpen = await secondFaq.evaluate((node) => node.open)
  await secondFaq.locator('summary').click()
  await page.waitForTimeout(120)
  const faqClosedAgain = !(await secondFaq.evaluate((node) => node.open))
  check(
    'FAQ items open and close',
    (await faqItems.count()) >= 5 && faqInitiallyClosed && faqOpen && faqClosedAgain,
  )

  /* --------------------------- Waitlist no-op ----------------------------- */

  await scrollToSelector(page, '.waitlist__form', 150)
  const requestsBeforeForm = allRequests.length
  const resourceCountBefore = await page.evaluate(() => performance.getEntriesByType('resource').length)
  await page.locator('#waitlist-email').fill('not-an-email')
  await page.locator('.waitlist__form button[type="submit"]').click()
  await page.waitForTimeout(200)
  const invalidState = await page.evaluate(() => ({
    invalid: document.querySelector('#waitlist-email').getAttribute('aria-invalid'),
    status: document.querySelector('[data-waitlist-status]').innerText,
    state: document.querySelector('[data-waitlist-status]').dataset.state,
  }))
  check(
    'Invalid waitlist email is rejected accessibly',
    invalidState.invalid === 'true' && invalidState.state === 'error' && /email/i.test(invalidState.status),
    JSON.stringify(invalidState),
  )
  await page.locator('#waitlist-email').fill('sample@example.com')
  await page.locator('.waitlist__form button[type="submit"]').click()
  await page.waitForTimeout(500)
  const validState = await page.evaluate(() => ({
    invalid: document.querySelector('#waitlist-email').getAttribute('aria-invalid'),
    status: document.querySelector('[data-waitlist-status]').innerText,
    state: document.querySelector('[data-waitlist-status]').dataset.state,
    resources: performance.getEntriesByType('resource').length,
  }))
  check(
    'Valid waitlist email gets an honest no-op confirmation',
    validState.invalid === null &&
      validState.state === 'success' &&
      /nothing was sent/i.test(validState.status) &&
      /no email was stored/i.test(validState.status),
    JSON.stringify(validState),
  )
  check(
    'Waitlist submit makes no network requests',
    allRequests.length === requestsBeforeForm && validState.resources === resourceCountBefore,
    `requests ${requestsBeforeForm} -> ${allRequests.length}, resources ${resourceCountBefore} -> ${validState.resources}`,
  )
  await takeShot(page, `${config.name}-waitlist.png`)

  /* --------------------------------- Menu --------------------------------- */

  await scrollTo(page, 0)
  await page.waitForTimeout(450)
  check(
    'Menu starts closed with its toggle visible',
    (await page.locator('[data-menu-toggle]').isVisible()) &&
      (await page.locator('[data-menu-toggle]').getAttribute('aria-expanded')) === 'false' &&
      !(await page.locator('#site-menu').isVisible()),
  )
  await page.locator('[data-menu-toggle]').click()
  await page.waitForTimeout(450)
  const menuOpen = await page.evaluate(() => {
    const overlay = document.querySelector('#site-menu')
    const style = getComputedStyle(overlay)
    return {
      hidden: overlay.hidden,
      expanded: document.querySelector('[data-menu-toggle]').getAttribute('aria-expanded'),
      display: style.display,
      opacity: Number(style.opacity),
      htmlOpen: document.documentElement.classList.contains('menu-open'),
      mainInert: document.querySelector('[data-main]').inert,
      focusOnClose: document.activeElement === document.querySelector('[data-menu-close]'),
      links: [...overlay.querySelectorAll('a[href]')].map((link) => link.getAttribute('href')),
    }
  })
  check(
    'Menu overlay opens, locks the page and focuses the close control',
    !menuOpen.hidden &&
      menuOpen.expanded === 'true' &&
      menuOpen.display !== 'none' &&
      menuOpen.opacity > 0.9 &&
      menuOpen.htmlOpen &&
      menuOpen.mainInert &&
      menuOpen.focusOnClose &&
      menuOpen.links.length >= 5,
    JSON.stringify(menuOpen),
  )
  await page.waitForTimeout(200)
  await takeShot(page, `${config.name}-menu.png`)
  axeResults.push(await runAxe(page, 'menu-open'))

  await page.keyboard.press('Escape')
  await page.waitForTimeout(380)
  check(
    'Escape closes the menu and restores focus to its toggle',
    (await page.locator('[data-menu-toggle]').getAttribute('aria-expanded')) === 'false' &&
      (await page.evaluate(() => document.querySelector('#site-menu').hidden)) &&
      !(await page.evaluate(() => document.documentElement.classList.contains('menu-open'))) &&
      (await page.evaluate(() => document.activeElement === document.querySelector('[data-menu-toggle]'))),
  )

  await page.locator('[data-menu-toggle]').click()
  await page.waitForTimeout(380)
  await page.locator('#site-menu a[href="#faq"]').click()
  await page.waitForTimeout(1700)
  const menuAfterLink = await page.evaluate(() => {
    const faq = document.querySelector('#faq')
    return {
      expanded: document.querySelector('[data-menu-toggle]').getAttribute('aria-expanded'),
      hidden: document.querySelector('#site-menu').hidden,
      htmlOpen: document.documentElement.classList.contains('menu-open'),
      hash: location.hash,
      scrollY: Math.round(window.scrollY),
      faqTop: Math.round(faq?.getBoundingClientRect().top ?? -999),
    }
  })
  check(
    'Menu closes after choosing a link and navigates to that section',
    menuAfterLink.expanded === 'false' &&
      menuAfterLink.hidden &&
      !menuAfterLink.htmlOpen &&
      menuAfterLink.hash === '#faq' &&
      menuAfterLink.scrollY > 500 &&
      menuAfterLink.faqTop > -10 &&
      menuAfterLink.faqTop < 170,
    JSON.stringify(menuAfterLink),
  )

  await page.waitForTimeout(250)

  /* ------------------------------- Aggregate ------------------------------- */

  const violations = axeResults.flatMap((result) =>
    result.violations.map((violation) => ({ label: result.label, ...violation })),
  )
  check('No browser console errors', consoleErrors.length === 0, consoleErrors.join(' | ').slice(0, 500))
  check('No uncaught page errors', pageErrors.length === 0, pageErrors.join(' | ').slice(0, 500))
  check('No failed network requests', failedRequests.length === 0, failedRequests.join(' | ').slice(0, 500))
  check('No third-party requests', externalRequests.length === 0, externalRequests.join(', ').slice(0, 500))
  check(
    'No axe WCAG A/AA violations',
    violations.length === 0,
    violations.map((violation) => `${violation.id} (${violation.label})`).join(', '),
  )

  const result = {
    name: config.name,
    context: config.context,
    pageHeight: layout.height,
    basics,
    layout,
    stageFrames,
    axe: axeResults,
    checks,
    consoleErrors,
    pageErrors,
    failedRequests,
    abortedMediaRequests,
    externalRequests,
  }

  await context.close()
  return result
}

/* -------------------------------------------------------------------------- */
/*  Reduced-motion pass                                                       */
/* -------------------------------------------------------------------------- */

async function auditReducedMotion(browser) {
  const context = await browser.newContext({
    viewport: { width: 1280, height: 900 },
    deviceScaleFactor: 1,
    locale: 'en-US',
    colorScheme: 'dark',
    reducedMotion: 'reduce',
  })
  const page = await context.newPage()
  const consoleErrors = []
  page.on('console', (message) => {
    if (message.type() === 'error') consoleErrors.push(message.text())
  })
  page.on('pageerror', (error) => consoleErrors.push(error.message))

  await page.goto(baseUrl, { waitUntil: 'networkidle' })
  await page.evaluate(async () => {
    await document.fonts.ready
    await new Promise((resolve) => requestAnimationFrame(() => requestAnimationFrame(resolve)))
  })
  await page.waitForTimeout(650)

  const state = await page.evaluate(() => {
    const canvases = [...document.querySelectorAll('canvas[data-helix]')].map((canvas) => {
      let painted = 0
      let signature = 0
      try {
        const scratch = document.createElement('canvas')
        scratch.width = canvas.width
        scratch.height = canvas.height
        const context2d = scratch.getContext('2d', { willReadFrequently: true })
        if (context2d && canvas.width && canvas.height) {
          context2d.drawImage(canvas, 0, 0)
          const data = context2d.getImageData(0, 0, canvas.width, canvas.height).data
          const stride = Math.max(4, Math.floor(data.length / 40000) * 4)
          for (let index = 0; index < data.length; index += stride) {
            if (data[index + 3] > 24) painted += 1
            signature = (Math.imul(signature, 31) + data[index] + data[index + 1] * 3 + data[index + 2] * 7) >>> 0
          }
        }
      } catch (error) {
        return { variant: canvas.dataset.helix, motion: canvas.dataset.motion, painted, error: String(error) }
      }
      return { variant: canvas.dataset.helix, motion: canvas.dataset.motion, painted, signature }
    })
    const reveals = [...document.querySelectorAll('.reveal')]
    const copy = ['hero', 'change', 'ancestry'].map((key) => {
      const node = document.querySelector(`[data-stage-copy="${key}"]`)
      return { key, opacity: Number(getComputedStyle(node).opacity), transform: getComputedStyle(node).transform }
    })
    return {
      canvases,
      reveals: reveals.length,
      hiddenReveals: reveals.filter((node) => Number(getComputedStyle(node).opacity) < 0.99).length,
      scrollBehavior: getComputedStyle(document.documentElement).scrollBehavior,
      h1Opacity: Number(getComputedStyle(document.querySelector('h1')).opacity),
      stageCopy: copy,
      htmlClasses: document.documentElement.className,
    }
  })
  const frozenSignature = await page.evaluate(async () => {
    // Two frames apart the static canvas must not change under reduced motion.
    const sample = () => {
      const canvas = document.querySelector('canvas[data-helix]')
      const scratch = document.createElement('canvas')
      scratch.width = canvas.width
      scratch.height = canvas.height
      const context2d = scratch.getContext('2d', { willReadFrequently: true })
      context2d.drawImage(canvas, 0, 0)
      const data = context2d.getImageData(0, 0, canvas.width, canvas.height).data
      let signature = 0
      for (let index = 0; index < data.length; index += 4000) {
        signature = (Math.imul(signature, 31) + data[index] + data[index + 1] * 3 + data[index + 2] * 7) >>> 0
      }
      return signature
    }
    const first = sample()
    await new Promise((resolve) => setTimeout(resolve, 500))
    await new Promise((resolve) => requestAnimationFrame(() => requestAnimationFrame(resolve)))
    return { first, second: sample() }
  })
  await takeShot(page, 'desktop-reduced-motion.png')

  const checks = [
    {
      name: 'The single helix canvas draws a static frame under reduced motion',
      pass:
        state.canvases.length === 1 &&
        state.canvases[0].variant === 'scene' &&
        state.canvases[0].motion === 'reduced' &&
        state.canvases[0].painted > 40 &&
        frozenSignature.first === frozenSignature.second,
      detail: JSON.stringify({ canvases: state.canvases, frozenSignature }),
    },
    {
      name: 'Reveal content and all stage copy are visible immediately under reduced motion',
      pass:
        state.reveals > 0 &&
        state.hiddenReveals === 0 &&
        state.h1Opacity === 1 &&
        state.stageCopy.every((copy) => copy.opacity === 1 && copy.transform === 'none'),
      detail: JSON.stringify({ reveals: `${state.reveals - state.hiddenReveals}/${state.reveals}`, stageCopy: state.stageCopy }),
    },
    {
      name: 'Smooth scrolling is disabled under reduced motion',
      pass: state.scrollBehavior === 'auto' && !/lenis/.test(state.htmlClasses),
      detail: JSON.stringify({ scrollBehavior: state.scrollBehavior, htmlClasses: state.htmlClasses }),
    },
    {
      name: 'No console or page errors under reduced motion',
      pass: consoleErrors.length === 0,
      detail: consoleErrors.join(' | '),
    },
  ]

  await context.close()
  return { checks, state }
}

/* -------------------------------------------------------------------------- */
/*  Run                                                                       */
/* -------------------------------------------------------------------------- */

let browser
let failed = false
let failureMessage = ''

try {
  await waitForServer()

  browser = await chromium.launch({
    executablePath: chromePath,
    headless: true,
    args: [
      '--force-color-profile=srgb',
      '--autoplay-policy=no-user-gesture-required',
    ],
  })

  const configs = [
    {
      name: 'desktop',
      context: { viewport: { width: 1440, height: 900 }, deviceScaleFactor: 1 },
    },
    {
      name: 'mobile',
      context: {
        viewport: { width: 390, height: 844 },
        deviceScaleFactor: 1,
        isMobile: true,
        hasTouch: true,
      },
    },
  ]

  for (const config of configs) {
    const result = await auditViewport(browser, config)
    report.viewports.push(result)
    const passed = result.checks.filter((item) => item.pass).length
    const total = result.checks.length
    console.log(`\n${config.name.toUpperCase()} - ${passed}/${total} checks passed`)
    for (const item of result.checks) {
      console.log(`  ${item.pass ? 'PASS' : 'FAIL'}  ${item.name}${!item.pass && item.detail ? ` - ${item.detail}` : ''}`)
    }
    for (const axe of result.axe) {
      console.log(
        `  AXE   ${axe.label}: ${axe.violations.length} violations, ${axe.passes} passes, ${axe.incomplete.reduce((sum, item) => sum + item.nodes, 0)} incomplete`,
      )
      for (const violation of axe.violations) {
        console.log(`        - ${violation.id} [${violation.impact}]: ${violation.help}`)
        for (const node of violation.nodes) {
          console.log(`          ${node.target} :: ${node.summary}`)
        }
      }
    }
  }

  report.reducedMotion = await auditReducedMotion(browser)
  const rmPassed = report.reducedMotion.checks.filter((item) => item.pass).length
  console.log(`\nREDUCED MOTION - ${rmPassed}/${report.reducedMotion.checks.length} checks passed`)
  for (const item of report.reducedMotion.checks) {
    console.log(`  ${item.pass ? 'PASS' : 'FAIL'}  ${item.name}${!item.pass && item.detail ? ` - ${item.detail}` : ''}`)
  }
} catch (error) {
  failed = true
  failureMessage = String(error?.stack || error)
  console.error('\nCHECK SCRIPT ERROR:', failureMessage)
  if (serverLog.trim()) console.error('\nPreview server log:\n', serverLog.slice(-2500))
} finally {
  await browser?.close().catch(() => {})
  if (server.exitCode === null) {
    server.kill()
    await sleep(300)
  }
}

const hasFailure =
  failed ||
  report.viewports.length === 0 ||
  report.viewports.some((viewport) => viewport.checks.some((check) => !check.pass)) ||
  !report.reducedMotion ||
  report.reducedMotion.checks.some((check) => !check.pass)

report.ok = !hasFailure
if (failureMessage) report.error = failureMessage
await writeFile(path.join(shotsDir, 'audit-report.json'), JSON.stringify(report, null, 2))
console.log(`\nAudit written to screenshots/audit-report.json`)
console.log(`Screenshots: ${report.screenshotFiles.join(', ')}`)

if (hasFailure) {
  process.exitCode = 1
} else {
  console.log('\nAll page checks passed.')
}
