// One canvas atlas for every engraved label, scale plate, gauge face and sign in the cab (shared by both cabs).
import * as THREE from 'three'

const FONT = '"Helvetica Neue", "Arial Narrow", Arial, sans-serif'
export const PX_PER_MM = 4.6

export class Atlas {
  constructor(width = 4096, height = 2048) {
    this.size = width; this.height = height
    this.canvas = document.createElement('canvas'); this.canvas.width = width; this.canvas.height = height
    this.ctx = this.canvas.getContext('2d')
    this.x = 0; this.y = 0; this.rowH = 0
    this.cache = new Map()
    this.texture = new THREE.CanvasTexture(this.canvas)
    this.texture.colorSpace = THREE.SRGBColorSpace; this.texture.anisotropy = 16
    this.texture.minFilter = THREE.LinearMipmapLinearFilter
  }
  alloc(w, h) {
    w = Math.ceil(w) + 6; h = Math.ceil(h) + 6
    if (this.x + w > this.size) { this.x = 0; this.y += this.rowH; this.rowH = 0 }
    if (this.y + h > this.height) console.warn('cab label atlas is full')
    const r = { x: this.x + 3, y: this.y + 3, w: w - 6, h: h - 6 }
    this.x += w; this.rowH = Math.max(this.rowH, h)
    this.texture.needsUpdate = true
    return r
  }
  rect(r, mmPerPx = 1 / PX_PER_MM) {
    const s = this.size, t = this.height
    return { uv: [r.x / s, 1 - (r.y + r.h) / t, (r.x + r.w) / s, 1 - r.y / t], w: r.w * mmPerPx / 1000, h: r.h * mmPerPx / 1000 }
  }
  /**
   * Engraved text. lines: [[text, capHeightMm, colour?, weight?], ...]; opt.plate = a filled plate colour behind it.
   * Returns { uv, w, h } with w / h in metres.
   */
  text(lines, opt = {}) {
    const key = JSON.stringify([lines, opt])
    if (this.cache.has(key)) return this.cache.get(key)
    const g = this.ctx, pad = (opt.pad ?? 1.2) * PX_PER_MM
    const L = lines.map(l => {
      const px = Math.round((l[1] / 0.72) * PX_PER_MM)
      g.font = `${l[3] ?? 600} ${px}px ${FONT}`
      return { text: l[0], px, w: g.measureText(l[0]).width, color: l[2] ?? '#e9e9e4', weight: l[3] ?? 600 }
    })
    const w = Math.max(...L.map(l => l.w)) + pad * 2, h = L.reduce((a, l) => a + l.px * 1.12, 0) + pad * 2
    const r = this.alloc(w, h)
    if (opt.plate) { g.fillStyle = opt.plate; g.fillRect(r.x, r.y, r.w, r.h) }
    let y = r.y + pad
    g.textBaseline = 'alphabetic'; g.textAlign = opt.align === 'left' ? 'left' : 'center'
    for (const l of L) {
      g.font = `${l.weight} ${l.px}px ${FONT}`; g.fillStyle = l.color
      g.fillText(l.text, opt.align === 'left' ? r.x + pad : r.x + r.w / 2, y + l.px * 0.86)
      y += l.px * 1.12
    }
    const out = this.rect(r)
    this.cache.set(key, out)
    return out
  }
  /** A drawn picture wMm x hMm; fn(ctx, wPx, hPx, pxPerMm) draws with the origin at its top-left corner. */
  picture(key, wMm, hMm, fn, pxPerMm = PX_PER_MM) {
    if (this.cache.has(key)) return this.cache.get(key)
    const r = this.alloc(wMm * pxPerMm, hMm * pxPerMm), g = this.ctx
    g.save(); g.translate(r.x, r.y); g.beginPath(); g.rect(0, 0, r.w, r.h); g.clip()
    g.textBaseline = 'alphabetic'; g.textAlign = 'center'
    fn(g, r.w, r.h, pxPerMm, FONT)
    g.restore()
    const out = this.rect(r, 1 / pxPerMm)
    out.w = wMm / 1000; out.h = hMm / 1000
    this.cache.set(key, out)
    return out
  }
}

/** A quad carrying an atlas rect, in the panel frame (facing local +Z), lifted `lift` above the surface. */
export function decal(rc, x = 0, y = 0, lift = 0.0006, scale = 1, rot = 0) {
  const g = new THREE.PlaneGeometry(rc.w * scale, rc.h * scale), uv = g.attributes.uv, [u0, v0, u1, v1] = rc.uv
  uv.setXY(0, u0, v1); uv.setXY(1, u1, v1); uv.setXY(2, u0, v0); uv.setXY(3, u1, v0)
  if (rot) g.rotateZ(rot)
  g.translate(x, y, lift)
  return g
}
