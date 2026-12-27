// Holds the frame rate by trading resolution: when frames start arriving late the drawing buffer shrinks a step, and
// after a quiet spell it tries a step back up (waiting longer each time a step up has just failed).
//
// Why late frames and not a measured GPU time (both tried, 2026-12-27): the timer-query extension reads 1.5 - 2x too
// high in Chrome on Metal (it counts waiting), and timing a frame between two gl.finish() calls adds the submission
// time that normally runs alongside the GPU, so both called frames too slow that in fact arrived on time.
export function createGovernor({ min = 0.6, max = 1, step = 0.05, start = max, apply }) {
  let scale = Math.max(min, Math.min(max, start)), seen = 0, late = 0, sum = 0, quiet = 0, fails = 0, sinceUp = 99, hold = 2
  const set = k => { scale = g.scale = Math.max(min, Math.min(max, Math.round(k / step) * step)); hold = 1; seen = 0; late = 0; sum = 0; quiet = 0; apply(scale) }
  const g = {
    scale, enabled: true, changes: 0,
    /** once per drawn frame: dt = seconds since the last drawn frame, frameMs = the frame time aimed at */
    frame(dt, frameMs) {
      if (!g.enabled) return
      if (hold > 0) { hold -= dt; return }                     // just resized: new buffers cost a frame or two
      const ms = dt * 1000
      seen++; sum += ms; sinceUp += dt; quiet += dt
      if (ms > frameMs * 1.4) { late++; quiet = 0 }            // a missed refresh
      if (seen >= 45) {                                         // three quarters of a second
        // too slow = several missed refreshes, or (where frames are not tied to a refresh) under about 58 of 60 on average
        const slow = late >= 3 || sum / seen > frameMs * 1.035
        const mean = sum / seen; seen = 0; late = 0; sum = 0
        if (mean > frameMs * 1.012) quiet = 0
        if (slow && scale > min) {
          if (sinceUp < 5) fails = Math.min(fails + 1, 3)       // the last step up was too much: ask less often (8, 16, 32, 64 s)
          // far too slow (a 4K screen at full resolution): go straight to where the pixel count would fit
          g.changes++; set(mean > frameMs * 1.25 ? Math.min(scale - 2 * step, scale * Math.sqrt(frameMs / mean) * 0.97) : scale - step); return
        }
      }
      if (fails && sinceUp > 5 && sinceUp - dt <= 5) fails = 0   // a step up that held: back to asking every 8 s
      if (quiet > 8 * 2 ** fails && scale < max) { g.changes++; sinceUp = 0; set(scale + step) }
    },
  }
  return g
}
