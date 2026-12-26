import * as THREE from 'three'

const TAU = Math.PI * 2
const FOV = 40
const LENGTH = 15
const TURNS = 2.55
const RADIUS = 1.22
const RUNGS = 54
const NODE_SIZE = 0.155
const TUBE_RADIUS = 0.15

/**
 * Camera / helix keyframes across the 3-screen stage. `sx` and `sy` are the
 * helix anchor's offset from the viewport centre as a fraction of the visible
 * width / height, so the composition holds at any aspect ratio.
 *
 * 0.00       hero: diagonal wide shot, centred
 * 0.16-0.36  zoom in, rotate and shift the helix left for "change you?"
 * 0.52       hold on the change pose
 * 0.72-1.00  push into a macro close-up of glowing base-pair nodes
 */
interface PoseKey {
  p: number
  z: number
  sx: number
  sy: number
  rx: number
  ry: number
  rz: number
}

const KEYS: PoseKey[] = [
  { p: 0.0, z: 11.8, sx: 0.05, sy: -0.01, rx: 0.1, ry: 0.3, rz: 0.62 },
  { p: 0.25, z: 11.5, sx: 0.045, sy: 0.0, rx: 0.08, ry: 0.7, rz: 0.58 },
  { p: 0.5, z: 7.6, sx: -0.19, sy: 0.02, rx: 0.03, ry: 2.0, rz: 0.42 },
  { p: 0.62, z: 7.1, sx: -0.2, sy: 0.03, rx: 0.05, ry: 2.4, rz: 0.38 },
  { p: 0.88, z: 4.3, sx: -0.15, sy: 0.08, rx: 0.18, ry: 3.3, rz: 0.5 },
  { p: 1.0, z: 4.0, sx: -0.14, sy: 0.11, rx: 0.22, ry: 3.6, rz: 0.54 },
]

const clamp01 = (value: number) => Math.min(1, Math.max(0, value))
const smooth = (value: number) => {
  const t = clamp01(value)
  return t * t * (3 - 2 * t)
}

function poseAt(progress: number): PoseKey {
  const p = clamp01(progress)
  let index = 1
  while (index < KEYS.length - 1 && p > KEYS[index]!.p) index += 1
  const from = KEYS[index - 1]!
  const to = KEYS[index]!
  const span = to.p - from.p || 1
  const t = smooth((p - from.p) / span)
  const mix = (a: number, b: number) => a + (b - a) * t
  return {
    p,
    z: mix(from.z, to.z),
    sx: mix(from.sx, to.sx),
    sy: mix(from.sy, to.sy),
    rx: mix(from.rx, to.rx),
    ry: mix(from.ry, to.ry),
    rz: mix(from.rz, to.rz),
  }
}

function makeGlowTexture(): THREE.CanvasTexture {
  const size = 128
  const surface = document.createElement('canvas')
  surface.width = size
  surface.height = size
  const context = surface.getContext('2d')
  if (context) {
    const gradient = context.createRadialGradient(size / 2, size / 2, 0, size / 2, size / 2, size / 2)
    gradient.addColorStop(0, 'rgba(255,255,255,1)')
    gradient.addColorStop(0.16, 'rgba(255,255,255,0.9)')
    gradient.addColorStop(0.42, 'rgba(255,255,255,0.34)')
    gradient.addColorStop(1, 'rgba(255,255,255,0)')
    context.fillStyle = gradient
    context.fillRect(0, 0, size, size)
  }
  const texture = new THREE.CanvasTexture(surface)
  texture.colorSpace = THREE.SRGBColorSpace
  return texture
}

const strandPoint = (strand: number, t: number, target = new THREE.Vector3()) => {
  const angle = t * TURNS * TAU + strand * Math.PI
  return target.set(Math.cos(angle) * RADIUS, (t - 0.5) * LENGTH, Math.sin(angle) * RADIUS)
}

/**
 * One continuous Three.js helix: two glossy backbone tubes joined by rungs,
 * with glowing amber and cyan base-pair nodes and additive halos. The scene is
 * the page's single WebGL canvas; `render()` places the camera and rotates the
 * helix for any scroll progress.
 */
export class HelixScene {
  private readonly renderer: THREE.WebGLRenderer
  private readonly scene = new THREE.Scene()
  private readonly camera = new THREE.PerspectiveCamera(FOV, 1, 0.1, 80)
  private readonly helix = new THREE.Group()
  private readonly dust: THREE.Points
  private readonly amberMaterial: THREE.MeshStandardMaterial
  private readonly cyanMaterial: THREE.MeshStandardMaterial
  private readonly haloMaterial: THREE.PointsMaterial
  private readonly rungMaterial: THREE.MeshStandardMaterial
  private readonly disposables: Array<{ dispose: () => void }> = []
  private width = 1
  private height = 1

  constructor(canvas: HTMLCanvasElement) {
    this.renderer = new THREE.WebGLRenderer({
      canvas,
      alpha: true,
      antialias: true,
      powerPreference: 'high-performance',
      preserveDrawingBuffer: true,
    })
    this.renderer.setClearColor(0x000000, 0)
    this.renderer.toneMapping = THREE.ACESFilmicToneMapping
    this.renderer.toneMappingExposure = 1.12
    this.scene.add(this.helix)

    const glow = makeGlowTexture()
    this.disposables.push(glow)

    /* ------------------------------ Materials ----------------------------- */

    const backboneMaterial = new THREE.MeshPhysicalMaterial({
      color: 0x1450a8,
      roughness: 0.2,
      metalness: 0.42,
      clearcoat: 1,
      clearcoatRoughness: 0.1,
      emissive: 0x0c46b4,
      emissiveIntensity: 0.95,
    })
    this.rungMaterial = new THREE.MeshStandardMaterial({
      color: 0x2f6db8,
      emissive: 0x1658b0,
      emissiveIntensity: 0.85,
      roughness: 0.32,
      metalness: 0.4,
    })
    this.amberMaterial = new THREE.MeshStandardMaterial({
      color: 0xffb347,
      emissive: 0xff8a22,
      emissiveIntensity: 2.5,
      roughness: 0.3,
      metalness: 0.05,
    })
    this.cyanMaterial = new THREE.MeshStandardMaterial({
      color: 0x8fe4ff,
      emissive: 0x24b4ff,
      emissiveIntensity: 2.2,
      roughness: 0.3,
      metalness: 0.05,
    })
    this.disposables.push(
      backboneMaterial,
      this.rungMaterial,
      this.amberMaterial,
      this.cyanMaterial,
    )

    /* ------------------------------- Strands ------------------------------ */

    const samples = 96
    for (let strand = 0; strand < 2; strand += 1) {
      const points: THREE.Vector3[] = []
      for (let index = 0; index <= samples; index += 1) {
        points.push(strandPoint(strand, index / samples))
      }
      const curve = new THREE.CatmullRomCurve3(points, false, 'catmullrom', 0.5)

      const backboneGeometry = new THREE.TubeGeometry(curve, 300, TUBE_RADIUS, 18, false)
      this.disposables.push(backboneGeometry)

      const backbone = new THREE.Mesh(backboneGeometry, backboneMaterial)
      this.helix.add(backbone)
    }

    /* ----------------------- Rungs, nodes and halos ----------------------- */

    const rungGeometry = new THREE.CylinderGeometry(0.048, 0.048, 1, 10, 1, false)
    const nodeGeometry = new THREE.SphereGeometry(NODE_SIZE, 18, 14)
    this.disposables.push(rungGeometry, nodeGeometry)

    const rungs = new THREE.InstancedMesh(rungGeometry, this.rungMaterial, RUNGS)
    const amberNodes = new THREE.InstancedMesh(nodeGeometry, this.amberMaterial, RUNGS)
    const cyanNodes = new THREE.InstancedMesh(nodeGeometry, this.cyanMaterial, RUNGS)
    this.disposables.push(rungs, amberNodes, cyanNodes)

    const haloPositions = new Float32Array(RUNGS * 2 * 3)
    const haloColors = new Float32Array(RUNGS * 2 * 3)
    const amberHalo = new THREE.Color(0xff9a30)
    const cyanHalo = new THREE.Color(0x38c0ff)

    const up = new THREE.Vector3(0, 1, 0)
    const matrix = new THREE.Matrix4()
    const quaternion = new THREE.Quaternion()
    const midpoint = new THREE.Vector3()
    const direction = new THREE.Vector3()
    const scale = new THREE.Vector3()
    const pointA = new THREE.Vector3()
    const pointB = new THREE.Vector3()
    const unit = new THREE.Vector3(1, 1, 1)

    for (let index = 0; index < RUNGS; index += 1) {
      const t = (index + 0.5) / RUNGS
      strandPoint(0, t, pointA)
      strandPoint(1, t, pointB)

      midpoint.addVectors(pointA, pointB).multiplyScalar(0.5)
      direction.subVectors(pointB, pointA)
      const rungLength = direction.length()
      direction.divideScalar(rungLength)
      quaternion.setFromUnitVectors(up, direction)
      scale.set(1, rungLength, 1)
      matrix.compose(midpoint, quaternion, scale)
      rungs.setMatrixAt(index, matrix)

      matrix.compose(pointA, quaternion.identity(), unit)
      amberNodes.setMatrixAt(index, matrix)
      matrix.compose(pointB, quaternion, unit)
      cyanNodes.setMatrixAt(index, matrix)

      const offset = index * 6
      haloPositions[offset] = pointA.x
      haloPositions[offset + 1] = pointA.y
      haloPositions[offset + 2] = pointA.z
      haloPositions[offset + 3] = pointB.x
      haloPositions[offset + 4] = pointB.y
      haloPositions[offset + 5] = pointB.z

      haloColors[offset] = amberHalo.r
      haloColors[offset + 1] = amberHalo.g
      haloColors[offset + 2] = amberHalo.b
      haloColors[offset + 3] = cyanHalo.r
      haloColors[offset + 4] = cyanHalo.g
      haloColors[offset + 5] = cyanHalo.b
    }
    rungs.instanceMatrix.needsUpdate = true
    amberNodes.instanceMatrix.needsUpdate = true
    cyanNodes.instanceMatrix.needsUpdate = true
    this.helix.add(rungs, amberNodes, cyanNodes)

    const haloGeometry = new THREE.BufferGeometry()
    haloGeometry.setAttribute('position', new THREE.BufferAttribute(haloPositions, 3))
    haloGeometry.setAttribute('color', new THREE.BufferAttribute(haloColors, 3))
    this.disposables.push(haloGeometry)
    this.haloMaterial = new THREE.PointsMaterial({
      size: 1.15,
      map: glow,
      vertexColors: true,
      transparent: true,
      opacity: 0.86,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
      sizeAttenuation: true,
      toneMapped: false,
    })
    this.disposables.push(this.haloMaterial)
    const halos = new THREE.Points(haloGeometry, this.haloMaterial)
    halos.renderOrder = 2
    this.helix.add(halos)

    /* -------------------------------- Dust -------------------------------- */

    const dustCount = 170
    const dustPositions = new Float32Array(dustCount * 3)
    const dustColors = new Float32Array(dustCount * 3)
    let seed = 1337
    const random = () => {
      seed = (seed * 1664525 + 1013904223) % 4294967296
      return seed / 4294967296
    }
    for (let index = 0; index < dustCount; index += 1) {
      dustPositions[index * 3] = (random() - 0.5) * 22
      dustPositions[index * 3 + 1] = (random() - 0.5) * 15
      dustPositions[index * 3 + 2] = -6 + random() * 11
      const warm = random() > 0.55
      const tint = warm ? amberHalo : cyanHalo
      const brightness = 0.35 + random() * 0.5
      dustColors[index * 3] = tint.r * brightness
      dustColors[index * 3 + 1] = tint.g * brightness
      dustColors[index * 3 + 2] = tint.b * brightness
    }
    const dustGeometry = new THREE.BufferGeometry()
    dustGeometry.setAttribute('position', new THREE.BufferAttribute(dustPositions, 3))
    dustGeometry.setAttribute('color', new THREE.BufferAttribute(dustColors, 3))
    const dustMaterial = new THREE.PointsMaterial({
      size: 0.11,
      map: glow,
      vertexColors: true,
      transparent: true,
      opacity: 0.55,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
      sizeAttenuation: true,
      toneMapped: false,
    })
    this.disposables.push(dustGeometry, dustMaterial)
    this.dust = new THREE.Points(dustGeometry, dustMaterial)
    this.scene.add(this.dust)

    /* ------------------------------- Lights ------------------------------- */

    this.scene.add(new THREE.HemisphereLight(0x8fd0ff, 0x030a16, 0.85))

    const key = new THREE.DirectionalLight(0xcfe9ff, 2.3)
    key.position.set(5, 7, 9)
    this.scene.add(key)

    const rim = new THREE.DirectionalLight(0x2a8dff, 1.6)
    rim.position.set(-7, -4, 4)
    this.scene.add(rim)

    const cyanLamp = new THREE.PointLight(0x2fb8ff, 110, 34, 2)
    cyanLamp.position.set(-5.5, 4, 6)
    this.scene.add(cyanLamp)

    const amberLamp = new THREE.PointLight(0xff8a2a, 95, 30, 2)
    amberLamp.position.set(5, -3.5, 5)
    this.scene.add(amberLamp)
  }

  setSize(width: number, height: number, pixelRatio: number): void {
    this.width = Math.max(1, width)
    this.height = Math.max(1, height)
    this.renderer.setPixelRatio(Math.min(Math.max(pixelRatio, 1), 2))
    this.renderer.setSize(this.width, this.height, false)
    this.camera.aspect = this.width / this.height
    this.camera.updateProjectionMatrix()
  }

  render(time: number, progress: number, parallaxX = 0, parallaxY = 0): void {
    const aspect = this.width / this.height
    const narrow = aspect < 0.85
    const pose = poseAt(progress)

    // On portrait screens pull the camera back so the diagonal still fits.
    const fit = Math.min(2.3, Math.max(1, 0.66 / aspect))
    const z = pose.z * fit
    const visibleHeight = 2 * Math.tan((FOV * Math.PI) / 360) * z
    const visibleWidth = visibleHeight * aspect

    const lift = narrow ? smooth((pose.p - 0.3) / 0.3) * 0.22 : 0
    const screenX = pose.sx * (narrow ? 0.6 : 1)
    const screenY = pose.sy + lift

    const idleYaw = Math.sin(time * 0.32) * 0.1
    const idleTilt = Math.sin(time * 0.26 + 0.8) * 0.018
    const idleBob = Math.sin(time * 0.45 + 0.4) * 0.02 * visibleHeight

    this.camera.position.set(0, 0, z)
    this.camera.lookAt(0, 0, 0)

    this.helix.position.set(
      screenX * visibleWidth + parallaxX * 0.12,
      screenY * visibleHeight + idleBob - parallaxY * 0.08,
      0,
    )
    this.helix.rotation.set(pose.rx + parallaxY * 0.05, pose.ry + idleYaw + parallaxX * 0.08, pose.rz + idleTilt)

    this.amberMaterial.emissiveIntensity = 2.5 + Math.sin(time * 1.7) * 0.45
    this.cyanMaterial.emissiveIntensity = 2.2 + Math.sin(time * 1.7 + 1.6) * 0.38
    this.rungMaterial.emissiveIntensity = 0.85 + Math.sin(time * 1.1) * 0.12
    this.haloMaterial.opacity = 0.84 + Math.sin(time * 1.3) * 0.05

    this.dust.rotation.y = time * 0.018
    this.dust.position.y = Math.sin(time * 0.12) * 0.25

    this.renderer.render(this.scene, this.camera)
  }

  dispose(): void {
    this.disposables.forEach((item) => item.dispose())
    this.renderer.dispose()
  }
}

/** Numeric export used by the scroll choreography for stage timing. */
export const STAGE_KEYFRAMES = KEYS.map((key) => key.p)
