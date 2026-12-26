import { mkdir, writeFile } from 'node:fs/promises'
import path from 'node:path'
import process from 'node:process'
import { fileURLToPath } from 'node:url'
import { chromium } from 'playwright-core'

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..')
const shotsDir = path.join(root, 'screenshots')
const baseUrl = process.env.LIVE_URL || 'https://hearth-helix-dna.vercel.app/'
const chromePath =
  process.env.CHROME_PATH || 'C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe'

const STAGE_FRAMES = [0, 0.25, 0.5, 0.75, 1]

await mkdir(shotsDir, { recursive: true })

const browser = await chromium.launch({ executablePath: chromePath, headless: true })
const context = await browser.newContext({ viewport: { width: 1440, height: 900 }, deviceScaleFactor: 1 })
const page = await context.newPage()

const consoleErrors = []
const pageErrors = []
const failedRequests = []
const abortedMediaRequests = []
const thirdParty = []
const assetResponses = {}

page.on('console', (message) => {
  if (message.type() === 'error') consoleErrors.push(message.text())
})
page.on('pageerror', (error) => pageErrors.push(String(error)))
page.on('requestfailed', (request) => {
  const url = request.url()
  const errorText = request.failure()?.errorText || ''
  // Chrome routinely aborts media range requests when a paused clip buffers;
  // treat those as benign, exactly like the local page check does.
  if (url.startsWith(baseUrl) && /\/media\//.test(url) && errorText === 'net::ERR_ABORTED') {
    abortedMediaRequests.push(`${request.method()} ${url}`)
    return
  }
  failedRequests.push(`${url} ${errorText}`)
})
page.on('response', (response) => {
  const url = response.url()
  if (response.status() >= 400) failedRequests.push(`${url} HTTP ${response.status()}`)
  if (url.startsWith(baseUrl)) {
    const match = url.match(/\/(assets\/[^/?#]+\.(?:js|css))$/)
    if (match) assetResponses[match[1]] = response.status()
  } else if (!url.startsWith('data:') && !url.startsWith('blob:')) {
    thirdParty.push(url)
  }
})

await page.goto(baseUrl, { waitUntil: 'networkidle', timeout: 60000 })
await page.waitForTimeout(2500)

const boot = await page.evaluate(() => {
  const canvas = document.querySelector('canvas[data-helix]')
  return {
    title: document.title,
    canvasReady: canvas?.dataset.helixReady || '',
    canvasCount: document.querySelectorAll('canvas[data-helix]').length,
    scrollWidth: document.scrollingElement.scrollWidth,
    innerWidth: window.innerWidth,
    stageHeight: document.querySelector('[data-stage]')?.offsetHeight || 0,
  }
})

// Prove wheel scrolling is smooth (Lenis intercepts the wheel and animates).
const wheelBefore = await page.evaluate(() => window.scrollY)
await page.mouse.move(720, 450)
await page.mouse.wheel(0, 600)
await page.waitForTimeout(900)
const wheelAfter = await page.evaluate(() => window.scrollY)

const frames = []
for (const fraction of STAGE_FRAMES) {
  await page.evaluate((value) => {
    const stage = document.querySelector('[data-stage]')
    const top = stage.getBoundingClientRect().top + window.scrollY
    const max = Math.max(1, stage.offsetHeight - window.innerHeight)
    window.scrollTo({ top: top + max * value, behavior: 'instant' })
  }, fraction)
  await page.waitForTimeout(1750)

  const snapshot = await page.evaluate((value) => {
    const stage = document.querySelector('[data-stage]')
    const max = Math.max(1, stage.offsetHeight - window.innerHeight)
    const scrollTop = stage.getBoundingClientRect().top + window.scrollY
    const progress = (window.scrollY - scrollTop) / max
    const copy = {}
    for (const key of ['hero', 'change', 'ancestry']) {
      const element = document.querySelector(`[data-stage-copy="${key}"]`)
      const style = getComputedStyle(element)
      const scrollRect = element.getBoundingClientRect()
      copy[key] = {
        opacity: Math.round(Number(style.opacity) * 1000) / 1000,
        top: Math.round(scrollRect.top),
        left: Math.round(scrollRect.left),
        right: Math.round(scrollRect.right),
        bottom: Math.round(scrollRect.bottom),
      }
    }
    return {
      fraction: value,
      progress: Math.round(progress * 1000) / 1000,
      scrollY: Math.round(window.scrollY),
      scrollWidth: document.scrollingElement.scrollWidth,
      innerWidth: window.innerWidth,
      copy,
    }
  }, fraction)

  frames.push(snapshot)
  await page.screenshot({
    path: path.join(shotsDir, `live-desktop-1440x900-scroll-${String(Math.round(fraction * 100)).padStart(3, '0')}.png`),
  })
}

// Rest poses: hero at 0%, change at 50%, ancestry at 100% must be on-screen.
const restPoses = { '0': 'hero', '0.5': 'change', '1': 'ancestry' }
const scrollMapsToStage = frames.every((frame) => Math.abs(frame.progress - frame.fraction) < 0.03)
const restFrames = frames.filter((frame) => String(frame.fraction) in restPoses)
const copyInPlace = restFrames.length === 3 && restFrames.every((frame) => {
  const key = restPoses[String(frame.fraction)]
  const box = frame.copy[key]
  return box.opacity > 0.9 && box.left >= 0 && box.right <= frame.innerWidth && box.top >= 0 && box.bottom <= 900
})
const noOverflow = frames.every((frame) => frame.scrollWidth <= frame.innerWidth + 1)
const oneCanvas = boot.canvasCount === 1 && boot.canvasReady !== ''

const report = {
  url: baseUrl,
  checkedAt: new Date().toISOString(),
  ok: false,
  boot,
  assets: assetResponses,
  wheelScroll: { before: wheelBefore, after: wheelAfter, moved: wheelAfter > wheelBefore },
  frames,
  checks: {
    canvasReady: oneCanvas,
    wheelScrolled: wheelAfter > wheelBefore,
    scrollMapsToStage,
    copyInPlace,
    noHorizontalOverflow: noOverflow,
    noConsoleErrors: consoleErrors.length === 0,
    noPageErrors: pageErrors.length === 0,
    noFailedRequests: failedRequests.length === 0,
    noThirdPartyRequests: thirdParty.length === 0,
  },
  consoleErrors,
  pageErrors,
  failedRequests,
  abortedMediaRequests,
  thirdParty,
}

report.ok = Object.values(report.checks).every(Boolean)
await writeFile(path.join(shotsDir, 'live-verify-report.json'), JSON.stringify(report, null, 2))
await browser.close()

console.log(JSON.stringify({ ok: report.ok, checks: report.checks, assets: assetResponses, wheelScroll: report.wheelScroll }, null, 2))
if (!report.ok) {
  console.log('consoleErrors', consoleErrors)
  console.log('pageErrors', pageErrors)
  console.log('failedRequests', failedRequests)
  process.exitCode = 1
}
