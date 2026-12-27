// The line map of the HUD: the closed main loop and the depot spur drawn to scale, north up (-Z up, +X right), with
// stations, tunnels, bridges, level crossings, the lake and the river, the points and the train.
// The static part is drawn once into an offscreen canvas (again only when the size, the next station or the points
// change); the train is redrawn over a copy of it a few times a second, and only when it has moved on the map.
//
//   const map = createMiniMap({ text })       // text = TEXT[lang].map of hud.js
//   map.dom                                    // the panel (the HUD places it)
//   map.setSize('small' | 'large')             // large: about 60 % of the window wide
//   map.setPlan(PLAN)                          // optional, src/world/plan.js: lake, river, named sites
//   map.update(state, dt, nextStationId)       // call every frame while shown; cheap when nothing moved
//
// ASSUMPTION: state.speed > 0 moves the locomotive towards increasing s (cab 1 faces that way), so the direction of
//   travel along the track is sign(state.speed), or state.direction at a stand.
// ASSUMPTION: state.rake = { coupled, pos: { edge, s } (its east buffer face) }: the coaches lie from pos towards
//   decreasing s for RAKE.length, along the route the points give.
// The depot road is only 15 m from the main line (half a pixel on the small map), so its offset from the main line is
// drawn enlarged, like the sidings on a railway route map. Everything else is true to scale.

import {
  sampleEdge, trackPose, advance, MAIN_LENGTH, SPUR_LENGTH, JUNCTION_S, STATIONS, TUNNELS, BRIDGES, CROSSINGS, SPEED_LIMITS,
  PLACES, RAKE,
} from '../sim/track.js'

const COL = {
  track: '#d6dce0', dim: 'rgba(214,220,224,.5)', faint: 'rgba(214,220,224,.72)', label: '#eef1f3', text: '#aab3ba',
  water: 'rgba(92,140,178,.42)', waterText: '#9fbdd4', acc: '#f0b23e', ink: 'rgba(8,10,12,.85)', coach: '#ffffff',
}
const DIN = '"DIN Alternate","Bahnschrift","Roboto Condensed","Arial Narrow",-apple-system,"Segoe UI",Arial,sans-serif'

export function createMiniMap({ text }) {
  const dom = document.createElement('div')
  dom.className = 'lh-map lh-panel'
  const head = document.createElement('div')
  head.className = 'lh-map-head'
  const eyebrow = document.createElement('span'); eyebrow.className = 'lh-eyebrow'; eyebrow.textContent = text.eyebrow
  const title = document.createElement('span'); title.className = 'lh-map-title'; title.textContent = text.title
  const hint = document.createElement('span'); hint.className = 'lh-map-hint'
  const kbd = document.createElement('kbd'); kbd.textContent = 'O'
  hint.append(kbd, ' ' + text.hint)
  head.append(eyebrow, title, hint)
  const canvas = document.createElement('canvas')
  canvas.className = 'lh-map-canvas'
  dom.append(head, canvas)
  const ctx = canvas.getContext('2d')
  const still = document.createElement('canvas'), sctx = still.getContext('2d')

  // ---- geometry, once ----------------------------------------------------------------------------------------------
  const main = sampleEdge('main', 25), spur = sampleEdge('spur', 10)
  let x0 = Infinity, x1 = -Infinity, z0 = Infinity, z1 = -Infinity
  for (const p of main) { x0 = Math.min(x0, p.x); x1 = Math.max(x1, p.x); z0 = Math.min(z0, p.z); z1 = Math.max(z1, p.z) }
  const spanX = x1 - x0, spanZ = z1 - z0, xc = (x0 + x1) / 2, zc = (z0 + z1) / 2
  const spurOff = Math.max(...spur.map(p => Math.abs(p.z))) || 15

  let size = 'small', W = 0, H = 0, k = 1, dpr = 1, spurGain = 1, large = false
  let plan = null, stillKey = '', stillNext = null, stillPoints = '', trainKey = '', timer = 0, layoutDirty = true

  const X = x => W / 2 + (x - xc) * k
  const Y = z => H / 2 + (z - zc) * k
  const out = { x: 0, y: 0, a: 0 }
  /** Screen point and screen heading of a track position (the spur with its enlarged offset). */
  function at(edge, s) {
    const p = trackPose(edge, s), d = 4
    const q = trackPose(edge, edge === 'spur' ? Math.min(SPUR_LENGTH, s + d) : s + d)
    const g = edge === 'spur' ? spurGain : 1
    out.x = X(p.x); out.y = Y(p.z * g)
    const dx = q.x - p.x, dz = (q.z - p.z) * g
    out.a = dx || dz ? Math.atan2(dz, dx) : p.h
    return out
  }

  function layout() {
    layoutDirty = false
    large = size === 'large'
    dpr = Math.min(2, window.devicePixelRatio || 1)
    const padX = large ? 46 : 14, padY = large ? 70 : 30
    W = large ? Math.round(Math.max(560, Math.min(innerWidth * 0.7, innerWidth - 48))) : 300
    k = (W - 2 * padX) / spanX
    H = Math.round(spanZ * k + 2 * padY)
    if (large && H > innerHeight * 0.7) { H = Math.round(innerHeight * 0.7); k = Math.min(k, (H - 2 * padY) / spanZ) }
    spurGain = Math.max(1, (large ? 9 : 6) / (spurOff * k))
    for (const c of [canvas, still]) { c.width = Math.round(W * dpr); c.height = Math.round(H * dpr) }
    canvas.style.width = W + 'px'; canvas.style.height = H + 'px'
    dom.classList.toggle('large', large)
    stillKey = ''; trainKey = ''
  }

  // ---- the static layer --------------------------------------------------------------------------------------------
  function stretch(c, edge, a, b, step) {
    c.beginPath()
    for (let s = a, first = true; ; s = Math.min(b, s + step)) {
      const p = at(edge, s)
      if (first) { c.moveTo(p.x, p.y); first = false } else c.lineTo(p.x, p.y)
      if (s >= b) break
    }
  }
  /** A point beside the track in screen space: n pixels to the right of increasing s (negative = left). */
  function side(edge, s, n) { const p = at(edge, s), a = p.a; out.x = p.x - Math.sin(a) * n; out.y = p.y + Math.cos(a) * n; out.a = a; return out }
  function tick(c, s, half) {
    const a = side('main', s, -half), ax = a.x, ay = a.y, b = side('main', s, half)
    c.beginPath(); c.moveTo(ax, ay); c.lineTo(b.x, b.y); c.stroke()
  }
  function label(c, str, x, y, font, colour, align = 'center', halo = true) {
    c.font = font; c.textAlign = align; c.textBaseline = 'middle'
    const w = c.measureText(str).width, m = 4
    if (align === 'center') x = Math.max(m + w / 2, Math.min(W - m - w / 2, x))
    if (halo) { c.lineWidth = 3; c.strokeStyle = COL.ink; c.lineJoin = 'round'; c.strokeText(str, x, y) }
    c.fillStyle = colour; c.fillText(str, x, y)
  }
  const outward = y => (y < H / 2 ? -1 : 1) // labels go outside the loop: above the north side, below the south side

  function drawStill(nextId, points) {
    const c = sctx
    c.setTransform(dpr, 0, 0, dpr, 0, 0)
    c.clearRect(0, 0, W, H)
    c.lineCap = 'butt'; c.lineJoin = 'round'
    const small = !large, f12 = `600 12px ${DIN}`, f13 = `700 13px ${DIN}`, fName = small ? `700 13px ${DIN}` : `700 15px ${DIN}`

    // water
    if (plan?.lake) {
      const L = plan.lake
      c.fillStyle = COL.water; c.beginPath(); c.arc(X(L.x), Y(L.z), L.radius * k, 0, Math.PI * 2); c.fill()
    }
    if (plan?.river?.path?.length) {
      c.save(); c.beginPath(); c.rect(0, 0, W, H); c.clip()
      c.strokeStyle = COL.water; c.lineWidth = Math.max(1.4, 25 * k); c.lineCap = 'round'
      c.beginPath(); plan.river.path.forEach(([x, z], i) => (i ? c.lineTo(X(x), Y(z)) : c.moveTo(X(x), Y(z)))); c.stroke()
      c.restore()
    }

    // the main loop: open line solid, tunnels dashed and dim with portal ticks
    const cuts = TUNNELS.map(t => [t.s0, t.s1]).sort((a, b) => a[0] - b[0])
    c.strokeStyle = COL.track; c.lineWidth = small ? 1.6 : 2.2
    let from = 0
    for (const [a, b] of cuts) { if (a > from) { stretch(c, 'main', from, a, 25); c.stroke() } from = b }
    if (from < MAIN_LENGTH) { stretch(c, 'main', from, MAIN_LENGTH, 25); c.stroke() }
    c.strokeStyle = COL.dim; c.setLineDash(small ? [3, 2.5] : [5, 4])
    for (const [a, b] of cuts) { stretch(c, 'main', a, b, 25); c.stroke() }
    c.setLineDash([])
    c.strokeStyle = COL.track; c.lineWidth = small ? 1.2 : 1.6
    for (const [a, b] of cuts) { tick(c, a, small ? 3.5 : 5); tick(c, b, small ? 3.5 : 5) }

    // the depot road and the shed
    c.strokeStyle = COL.track; c.lineWidth = small ? 1.2 : 1.6
    stretch(c, 'spur', 0, SPUR_LENGTH, 10); c.stroke()
    {
      const sh = PLACES.shed, m = at('spur', (sh.s0 + sh.s1) / 2), w = Math.max(small ? 5 : 8, (sh.s1 - sh.s0) * k), h = small ? 4 : 6
      c.fillStyle = COL.track; c.fillRect(m.x - w / 2, m.y - h / 2, w, h)
    }

    // the points: the branch they are set for, drawn in the accent colour from the junction
    c.strokeStyle = COL.acc; c.lineWidth = small ? 2 : 2.6
    if (points === 'spur') stretch(c, 'spur', SPUR_LENGTH - 150, SPUR_LENGTH, 10); else stretch(c, 'main', JUNCTION_S - 150, JUNCTION_S, 25)
    c.stroke()
    { const j = at('main', JUNCTION_S); c.fillStyle = COL.acc; c.beginPath(); c.arc(j.x, j.y, small ? 2 : 2.8, 0, Math.PI * 2); c.fill() }

    // bridges: a parapet line each side with turned-out ends
    c.strokeStyle = COL.track; c.lineWidth = 1.1
    for (const b of BRIDGES) {
      const o = small ? 3 : 4.5, fl = small ? 2.5 : 3.5
      for (const sgn of [-1, 1]) {
        c.beginPath()
        let p = side('main', b.s0, sgn * (o + fl)); c.moveTo(p.x - Math.cos(p.a) * fl, p.y - Math.sin(p.a) * fl)
        for (let s = b.s0; ; s = Math.min(b.s1, s + 20)) { p = side('main', s, sgn * o); c.lineTo(p.x, p.y); if (s >= b.s1) break }
        p = side('main', b.s1, sgn * (o + fl)); c.lineTo(p.x + Math.cos(p.a) * fl, p.y + Math.sin(p.a) * fl)
        c.stroke()
      }
    }
    // level crossings: the road across the line
    c.strokeStyle = COL.faint; c.lineWidth = small ? 1.3 : 1.6
    for (const x of CROSSINGS) tick(c, x.s, small ? 5 : 8)

    // Names and figures. Each is placed at the first of its candidate spots that is free of what was placed before
    // it (stations first, then the depot and the points, limits, km figures, structures, places beside the line);
    // one that finds no free spot is left out, except the stations and the depot.
    boxes.length = 0
    const put = (str, cands, font, colour, must = false, align = 'center') => {
      c.font = font
      const w = c.measureText(str).width, h = 13
      for (let i = 0; i < cands.length + (must ? 1 : 0); i++) {
        const forced = i === cands.length, q = cands[forced ? 0 : i]
        let x = q[0]
        if (align === 'center') x = Math.max(4 + w / 2, Math.min(W - 4 - w / 2, x))
        const bx = align === 'center' ? x - w / 2 : x, by = q[1] - h / 2
        if (!forced && !free(bx - 2, by - 1, bx + w + 2, by + h + 1)) continue
        boxes.push([bx - 2, by - 1, bx + w + 2, by + h + 1])
        label(c, str, x, q[1], font, colour, align)
        return true
      }
      return false
    }
    const beside = (s, ...ns) => ns.map(n => { const p = side('main', s, n); return [p.x, p.y] })
    const updown = (s, d1, d2) => { const p = at('main', s), o = outward(p.y); return d2 ? [[p.x, p.y + o * d1], [p.x, p.y - o * d1], [p.x, p.y + o * d2]] : [[p.x, p.y + o * d1], [p.x, p.y - o * d1]] }

    // stations: the platform on its side of the line, the name outside the loop; the next stop in the accent colour
    for (const t of STATIONS) {
      const isNext = t.id === nextId, o = (small ? 3.2 : 4.5) * t.side
      c.strokeStyle = isNext ? COL.acc : COL.label; c.lineWidth = small ? 2.6 : 3.4
      c.beginPath()
      for (let s = t.s0, first = true; ; s = Math.min(t.s1, s + 30)) {
        const p = side('main', s, o)
        if (first) { c.moveTo(p.x, p.y); first = false } else c.lineTo(p.x, p.y)
        if (s >= t.s1) break
      }
      c.stroke()
      put(t.name, updown((t.s0 + t.s1) / 2, small ? 14 : 19), fName, isNext ? COL.acc : COL.label, true)
    }
    {
      const sh = PLACES.shed, m = at('spur', (sh.s0 + sh.s1) / 2 + (small ? 110 : 30))
      put(text.depot, [[m.x, m.y + (small ? 9.5 : 15)]], small ? f12 : f13, COL.text, true)
    }

    if (large) {
      const j = at('main', JUNCTION_S)
      put(points === 'spur' ? text.pointsSpur : text.pointsMain, [[j.x + 8, j.y - 13], [j.x + 8, j.y - 27]], f12, COL.acc, true, 'left')
      for (const t of TUNNELS) {
        const m = (t.s0 + t.s1) / 2
        put(t.name, t.id === 'kehr' ? beside(m, 40, -18) : [...updown(m, 16, 30), ...updown(m + 170, 16), ...updown(m - 170, 16), ...updown(m + 300, 16)], f12, COL.text)
      }
      for (const br of BRIDGES) put(br.name, updown((br.s0 + br.s1) / 2, 17, 31), f12, COL.text)
      // speed limits: a ring with the figure, beside the middle of each stretch (inside the loop if there is room);
      // the short stretches first, they have the fewest places to go
      for (const [a, b, v] of [...SPEED_LIMITS.main].sort((p, q) => (p[1] - p[0]) - (q[1] - q[0]))) {
        const mid = (a + b) / 2, R = 10.5
        search: for (const ds of [0, 220, -220, 440, -440]) {
          const s = mid + ds
          if (ds && (s < a + 20 || s > b - 20)) continue
          for (const n of [17, -17, 31, -31, 45, -45]) {
            const p = side('main', s, n), px = p.x, py = p.y
            if (!free(px - R - 1, py - R - 1, px + R + 1, py + R + 1)) continue
            boxes.push([px - R - 1, py - R - 1, px + R + 1, py + R + 1])
            c.strokeStyle = COL.faint; c.lineWidth = 1; c.fillStyle = COL.ink
            c.beginPath(); c.arc(px, py, R, 0, Math.PI * 2); c.fill(); c.stroke()
            label(c, String(v), px, py + 0.5, `700 ${v >= 100 ? 11 : 12}px ${DIN}`, COL.label, 'center', false)
            break search
          }
        }
      }
      // km figures every kilometre
      c.strokeStyle = COL.faint; c.lineWidth = 1
      for (let km = 0; km * 1000 < MAIN_LENGTH - 300; km++) { tick(c, km * 1000, 3.5); put(String(km), beside(km * 1000, 13, -13), f12, COL.text) }
      // the water, the structures, the places beside the line
      if (plan?.lake) put(plan.lake.name, [[X(plan.lake.x), Y(plan.lake.z)]], `italic 600 13px ${DIN}`, COL.waterText)
      if (plan?.river?.path?.length) { const [x, z] = plan.river.path[1]; put(plan.river.name, [[X(x) + 8, Y(z)], [X(x) + 8, Y(z) + 16]], `italic 600 12px ${DIN}`, COL.waterText, false, 'left') }
      for (const site of plan?.sites || []) {
        if (STATIONS.some(t => t.name === site.name) || site.x === undefined) continue
        const px = X(site.x), py = Y(site.z)
        let below = py > H / 2
        if (site.s !== undefined) { const p = at('main', site.s); below = py > p.y }
        const d = below ? 11 : -11
        if (put(site.name, [[px, py + d], [px, py - d]], f12, COL.text)) { c.fillStyle = COL.faint; c.fillRect(px - 2, py - 2, 4, 4) }
      }
      for (const x of CROSSINGS) put(text.crossing, updown(x.s, 18, 32), f12, COL.text)
      // scale bar and north mark
      const bar = 1000 * k, bx = 18, by = H - 18
      c.strokeStyle = COL.track; c.lineWidth = 1.2
      c.beginPath(); c.moveTo(bx, by - 4); c.lineTo(bx, by); c.lineTo(bx + bar, by); c.lineTo(bx + bar, by - 4); c.stroke()
      label(c, text.scale, bx + bar + 8, by - 3, f12, COL.text, 'left', false)
      c.fillStyle = COL.track; c.beginPath(); c.moveTo(W - 24, 30); c.lineTo(W - 19, 44); c.lineTo(W - 24, 40.5); c.lineTo(W - 29, 44); c.closePath(); c.fill()
      label(c, text.north, W - 24, 20, f13, COL.label, 'center', false)
    }
  }
  const boxes = []
  function free(ax, ay, bx, by) {
    if (ax < 2 || ay < 2 || bx > W - 2 || by > H - 2) return false
    for (const b of boxes) if (ax < b[2] && bx > b[0] && ay < b[3] && by > b[1]) return false
    return true
  }

  // ---- the train ---------------------------------------------------------------------------------------------------
  const rakeTip = { edge: 'main', s: 0 }
  function drawTrain(state) {
    const c = ctx
    c.setTransform(1, 0, 0, 1, 0, 0)
    c.clearRect(0, 0, canvas.width, canvas.height)
    c.drawImage(still, 0, 0)
    c.setTransform(dpr, 0, 0, dpr, 0, 0)
    c.lineJoin = 'round'
    const rake = state.rake
    if (rake?.pos && typeof rake.pos.s === 'number') {
      // the coaches: from the east buffer face back along the route
      const n = 6, L = RAKE.length
      for (let pass = 0; pass < 2; pass++) {
        c.beginPath()
        for (let i = 0; i <= n; i++) {
          const q = i === 0 ? rake.pos : advance(rake.pos, -L * i / n, state.points)
          const p = at(q.edge, q.s)
          if (i) c.lineTo(p.x, p.y); else c.moveTo(p.x, p.y)
        }
        c.lineCap = 'butt'
        c.strokeStyle = pass ? COL.coach : COL.ink; c.lineWidth = (large ? 4 : 3) + (pass ? 0 : 2.4)
        c.stroke()
      }
    }
    const pos = state.pos
    if (!pos) return
    const p = at(pos.edge, pos.s), sp = +state.speed || 0, dir = Math.abs(sp) > 0.05 ? Math.sign(sp) : (state.direction || 0)
    const r = large ? 8 : 6.5
    c.save()
    c.translate(p.x, p.y); c.rotate(p.a + (dir < 0 ? Math.PI : 0))
    c.beginPath()
    if (dir) { c.moveTo(r * 1.25, 0); c.lineTo(-r * 0.85, r * 0.82); c.lineTo(-r * 0.4, 0); c.lineTo(-r * 0.85, -r * 0.82) } else c.rect(-r * 0.75, -r * 0.5, r * 1.5, r)
    c.closePath()
    c.lineWidth = 3; c.strokeStyle = COL.ink; c.stroke()
    c.fillStyle = COL.acc; c.fill()
    c.restore()
  }

  function update(state, dt, nextId) {
    if (layoutDirty) layout()
    const points = state?.points === 'spur' ? 'spur' : 'main'
    nextId = nextId || null
    let redraw = false
    if (stillKey === '' || nextId !== stillNext || points !== stillPoints) { stillKey = 'drawn'; stillNext = nextId; stillPoints = points; drawStill(nextId, points); redraw = true }
    timer -= dt
    if (!redraw && timer > 0) return
    timer = 0.25
    if (!state) { if (redraw) { ctx.setTransform(1, 0, 0, 1, 0, 0); ctx.clearRect(0, 0, canvas.width, canvas.height); ctx.drawImage(still, 0, 0) } return }
    // has anything moved by half a pixel on the map?
    const q = 2 * k, pos = state.pos, rp = state.rake?.pos
    const sp = +state.speed || 0, dir = Math.abs(sp) > 0.05 ? Math.sign(sp) : (state.direction || 0)
    const a = pos ? Math.round(pos.s * q) : 0, b = rp ? Math.round(rp.s * q) : 0
    const tk = a * 4 + (dir + 1) + (pos?.edge === 'spur' ? 0.5 : 0) + b * 1e-7 + (rp?.edge === 'spur' ? 0.25 : 0) + (rp ? 0.125 : 0)
    if (!redraw && tk === trainKey) return
    trainKey = tk
    drawTrain(state)
  }

  return {
    dom,
    update,
    get size() { return size },
    setSize(s) { size = s === 'large' ? 'large' : 'small'; layoutDirty = true },
    setPlan(p) { plan = p || null; stillKey = '' },
    resize() { layoutDirty = true },
  }
}
