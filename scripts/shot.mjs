// Screenshot a page of the running dev server in headless Chrome (Metal).
// usage: node scripts/shot.mjs <url-path-or-url> <out.png> [--wait ms] [--eval "js"] [--size WxH] [--ready expr]
// One shot at a time machine-wide (lock dir) so several agents don't pile up GPUs.
import { chromium } from 'playwright-core'
import fs from 'node:fs'
import path from 'node:path'
const a = process.argv.slice(2)
const opt = (k, d) => { const i = a.indexOf(k); if (i < 0) return d; const v = a[i + 1]; a.splice(i, 2); return v }
const wait = +opt('--wait', 1500), ev = opt('--eval', ''), size = opt('--size', '1280x720'), ready = opt('--ready', 'window.__ready')
const base = process.env.LOCO_URL || 'http://127.0.0.1:5180'
const [target, out] = a
if (!target || !out) { console.error('usage: shot.mjs <path> <out.png> [--wait ms] [--eval js] [--size WxH] [--ready expr]'); process.exit(2) }
const url = target.startsWith('http') ? target : base + (target.startsWith('/') ? '' : '/') + target
const lock = path.join(process.env.TMPDIR || '/tmp', 'loco-shot.lock')
const t0 = Date.now()
for (;;) {
  try { fs.mkdirSync(lock); break } catch {
    try { if (Date.now() - fs.statSync(lock).mtimeMs > 90000) fs.rmdirSync(lock) } catch {}
    if (Date.now() - t0 > 240000) { console.error('shot: lock timeout'); process.exit(3) }
    await new Promise(r => setTimeout(r, 400))
  }
}
// a long evaluation keeps its lock: without this a shot over 90 s was taken for dead and a second browser started beside it
const keep = setInterval(() => { try { const n = new Date(); fs.utimesSync(lock, n, n) } catch {} }, 20000)
let code = 0, b
try {
  const [w, h] = size.split('x').map(Number)
  b = await chromium.launch({ channel: 'chrome', headless: true, args: ['--use-angle=metal', '--autoplay-policy=no-user-gesture-required', '--mute-audio', ...(process.env.SHOT_ARGS ? process.env.SHOT_ARGS.split(' ') : [])] })
  const p = await b.newPage({ viewport: { width: w, height: h } })
  p.on('console', m => { if (m.type() === 'error' || m.type() === 'warning') console.log(m.type().toUpperCase(), m.text().slice(0, 400)) })
  p.on('pageerror', e => { console.log('PAGEERROR', e.message.slice(0, 600)); code = 1 })
  await p.goto(url, { waitUntil: 'load', timeout: 60000 })
  if (ready !== 'none') await p.waitForFunction(ready, null, { timeout: 90000 })
  if (ev) { const r = await p.evaluate(ev); if (r !== undefined) console.log('EVAL', JSON.stringify(r)) }
  await p.waitForTimeout(wait)
  fs.mkdirSync(path.dirname(path.resolve(out)), { recursive: true })
  await p.screenshot({ path: out })
  console.log('shot', out, `${Date.now() - t0} ms`)
} catch (e) { console.log('SHOT FAIL', String(e.message).slice(0, 600)); code = 1 } finally { clearInterval(keep); await b?.close(); try { fs.rmdirSync(lock) } catch {} }
process.exit(code)
