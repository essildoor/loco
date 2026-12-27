# Loco: guide and engineering contract for AI agents

An interactive, walkable, first-person model of a modern electric locomotive for a young train enthusiast, who
knows trains very well. **Owner, 2026-12-27: "it shouldn't be a toy like thing, it has to be realistic."** So:
real dimensions and proportions, real equipment in its real place, the real order of the start-up procedure, real
behaviour (pressures, voltages, interlocks, forces). Simplify by leaving a thing out, never by inventing a fake one.
Graphics: as close to photoreal as real-time three.js allows; no cartoon colours, no chunky toy shapes.

Prototype: **Siemens Vectron AC type** (15 kV 16.7 Hz, Bo'Bo', 6,400 kW, 300 kN, 160 km/h, ~87 t, 18.98 m over
buffers), German-style operation. No real operator logos or names on it. Setting: a remote depot beside a single-track
electrified branch in wild country, autumn forest, distant mountains, low afternoon sun.

## Stack and commands
- three.js **0.187** (WebGLRenderer, not WebGPU), plain ES modules, Vite. Trees: `threejs-tree-gen` 2.27 (ProcThreeTree,
  MIT), its docs are in `vendor/ptt/docs/` (git-ignored reference clone: read `reference/threejs.md`, `guides/forest.md`).
- **A dev server is already running on http://127.0.0.1:5180 (the coordinator's). Do not start another, do not stop it.**
  It serves the project root: `dev/<name>.html` pages, `src/`, `public/` (as `/`).
- `node scripts/shot.mjs <path> <out.png> [--wait ms] [--eval "js"] [--size WxH]` : a screenshot of a page in headless
  Chrome (Metal). The page must set `window.__ready = true` when loaded. Shots are serialised machine-wide by a lock,
  so keep them few and purposeful (each ~4-8 s). Then **open the PNG with the Read tool and look at it**: your claim is
  not proof, the picture is. Page errors are printed (`PAGEERROR`): fix them.
- `npm test` : node unit tests in `test/*.test.js` (sim only).
- No other tooling. No new npm packages without a strong reason (say so in your report).

## Working rules (several agents share this folder at the same time)
- **Edit only the files your brief names.** Other modules are someone else's, being written right now: code against the
  contract below, not against their current contents. If the contract is not enough, make the smallest assumption,
  write it at the top of your file as `// ASSUMPTION:` and list it in your report.
- Your screenshots and scratch files go to `out/<your-name>/` only. Delete nothing you did not create. Stop only
  processes you started, by PID.
- Commit after every working piece: `git add <your files> && git commit -m "<area>: <what>"` (only your paths; if
  `index.lock` exists, wait a second and retry). Never `git add -A`, never amend or rebase.
- Build your module behind its own dev page `dev/<name>.html` (neutral sky, a light, an orbit camera, your module) so
  you never depend on `src/main.js`.
- Textures: procedural (canvas) or CC0 from Poly Haven (`https://api.polyhaven.com/files/<asset>`), 1k or 2k JPG, saved
  to `public/tex/<asset>/`, each listed in `public/tex/CREDITS.md` (asset, URL, CC0). Nothing else from the internet.
- Performance: the whole thing must hold 60 fps on an M4 Pro at about 1728 x 1117. Instance repeated things. Budgets
  are in each brief. No per-frame allocations in `update`.
- Final report: at most 20 lines: what exists, the files, the screenshots to look at, deviations and assumptions,
  what is weak or missing.

## Frames and units
- Metres, kilograms, seconds, bar (gauge) for air. Y up.
- **World:** +X east, +Z south, rail top y = 0 on every track (the line is level). Track layout and topology:
  `src/sim/track.js` (read it: `trackPose`, `sampleEdge`, `nearestTrack`, `PLACES`, `SPEED_LIMITS`, `TURNOUT`).
  **The main line is a closed loop of 15,190 m** (owner, 2026-12-27): s = 0 at the north tunnel portal (-600, 0),
  east past the junction J = world origin (s = 600) and the halt (platform s = 5,783 ... 6,013, now a through
  station), round the east curve, back west along the south side of the valley (z about +430 ... +770), into the
  **turning tunnel** at the south portal (-600, +600) (s = `TUNNEL_S0` = 14,008): 120 m straight west, a half circle
  of 300 m radius about (-720, +300), 120 m straight east, out of the north portal at s = MAIN_LENGTH = s 0. s wraps
  (`trackPose` and `advance` take any s; `inTunnel(edge, s)`; `PLACES.tunnel`). Line bounding box: x -1,020 ... 5,915,
  z -428 ... +767. Depot spur 374 m joining at J; the depot road is parallel to the main line 15.2 m south of it,
  x from -373 (buffer stop) to -143. Sun: low in the south-west.
- **Locomotive frame** (the loco root group): origin on the track centre line at rail top, at the middle of the loco.
  **+Z = towards cab 1 (front), +Y up, +X = the left side when facing +Z.** Length along Z.

### Locomotive dimensions (binding, so parts by different agents fit)
| | |
|---|---|
| Length over buffers | 18.98 m: buffer faces at z = +-9.49 |
| Body shell | z = -9.30 ... +9.30 at the nose tip, width 3.01 m (x = +-1.505), body side walls vertical from y = 1.10 to 3.45, roof shoulder radius to roof top y = 3.86 |
| Underframe bottom / floor top | y = 1.05 / **y = 1.50** (cab and machine room floor) |
| Bogie pivots | z = +-4.95 (bogie centres 9.90 m), bogie wheelbase 3.00 m: axles at z = +-3.45 and +-6.45 |
| Wheels | diameter 1.25 m (new), gauge 1.435 m, wheelsets numbered 1..4 from the cab 1 end |
| Pantographs | two single-arm, bases on the roof at z = +-6.60 (panto 1 at the cab 1 end), knuckle towards the middle; folded top y = 4.25; contact wire at y = 5.50 (range 4.95 - 6.20) |
| Roof equipment | main circuit breaker (vacuum, VCB) at z = +2.2, voltage transformer at z = +3.4, surge arrester z = +1.2, roof line (bus bar on insulators) between the pantographs, roof top between z = +-5.8 is a recessed equipment well (floor y = 3.55) with side skirts up to 3.86 |
| Nose profile, cab 1, centre line (z, y) | (9.18, 1.05) (9.30, 1.35) (9.30, 1.95) (9.22, 2.20) windscreen bottom, (8.55, 3.42) windscreen top, (8.25, 3.80), then roof 3.86. Cab 2 is the mirror image |
| Cab interior envelope (cab 1) | x = +-1.38, floor y = 1.50, ceiling y = 3.50, rear bulkhead z = 6.90, desk front edge about z = 8.10, windscreen base inside z = 9.05 |
| Cab side doors | both sides, opening z = 6.98 ... 7.62, y = 1.50 ... 3.40, steps and handrails below (hinged inward-opening, hinge at the z = 6.98 edge) |
| Cab side windows | z = 7.75 ... 8.55, y = 2.35 ... 3.20 |
| Machine room | z = -6.90 ... +6.90, **centre aisle** x = +-0.36 (walkable from cab to cab), bulkhead doors at z = +-6.90 (x = +-0.33, y = 1.50 ... 3.40), equipment cabinets both sides up to y = 3.45 |
| Underfloor between the bogies | z = -2.9 ... +2.9, y = 0.20 ... 1.05: main transformer (centre), battery boxes, main air reservoirs |

## Modules, owners, APIs
| Path | Owner | Exports |
|---|---|---|
| `src/sim/track.js` | coordinator | layout and topology (pure) |
| `src/sim/loco.js`, `src/sim/procedures.js`, `test/` | **sim** | `LocoSim`, `PROCEDURES` |
| `src/world/landscape.js` (+ `src/world/landscape/*`) | **landscape** | `groundHeight(x,z)`, `createLandscape(ctx)` |
| `src/world/railway.js` (+ `src/world/railway/*`) | **railway** | `createRailway(ctx)` |
| `src/loco/exterior.js` (+ `src/loco/exterior/*`) | **exterior** | `createExterior()` |
| `src/loco/cab.js` (+ `src/loco/cab/*`) | **cab** | `createCab(cabNo)` |
| `src/loco/systems.js`, `src/view/xray.js` (+ `src/loco/systems/*`) | **systems** | `createSystems()`, `createXray(ctx)` |
| `src/audio/*`, `src/ui/*` | **audio-ui** | `createAudio()`, `createHud(ctx)` |
| `src/world/scenery.js` (+ `src/world/scenery/*`) | **scenery** | `createScenery(ctx)`, pure `layout.js` |
| `src/train/coaches.js` (+ `src/train/coaches/*`) | **coaches** | `createCoaches()` |
| `src/train/people.js` (+ `src/train/people/*`) | **people** | `createPeople()` |
| `src/main.js`, `src/render/*`, `src/view/*` (except `xray.js`), `src/world/plan.js`, `index.html` | coordinator | |

All `create*` may be async. All return `{ group, update(state, dt, ctx), ... }` where `state` is `sim.state`.

### `LocoSim` (src/sim/loco.js): the single source of truth
```js
const sim = new LocoSim()
sim.state            // plain object, READ ONLY for everyone else (fields below)
sim.controls         // desk control positions as set (READ ONLY): { battery, deskKey, reverser, panto, mcb, throttle, ... }
sim.set(id, value, cab)      // move a control; cab = 1|2 = which cab the hand is in. -> { ok, reason }
sim.press(id, cab) / sim.release(id, cab)   // momentary controls
sim.setPoints('main'|'spur') // -> { ok, reason }  (refused while a vehicle is within track.POINTS_ZONE)
sim.step(dt)                 // advance; substeps internally
sim.on(type, fn)             // events for sound and messages (list below)
```
Controls (`id`: values). Desk controls work only from the active cab; `battery`, `deskKey`, `emergencyStop`,
`cabLight`, `sifaIsolate` work from anywhere.
| id | values | what it is |
|---|---|---|
| `battery` | 0 / 1 | battery main switch (rear wall of cab 1): 110 V DC bus |
| `deskKey` | 0 / 1 | driver's key switch of the cab it is in: activates that desk (only one cab at a time, only at standstill) |
| `reverser` | -1 / 0 / 1 | direction switch R / 0 / V, relative to the active cab; moves only with the throttle at 0 and at standstill |
| `panto` | 0 / 1 | pantograph down / up (the sim raises the rear one in the direction of travel; before a direction is chosen, panto 2) |
| `mcb` | 0 / 1 | main circuit breaker off / on |
| `throttle` | -1 ... 1 | combined power / electric-brake lever: + = tractive effort demand, - = regenerative brake demand |
| `trainBrake` | 0 ... 1, 1.25 | driver's brake valve (automatic brake): 0 = release / running (brake pipe 5.0 bar), 1 = full service (3.5 bar), 1.25 = emergency (pipe vented) |
| `locoBrake` | 0 ... 1 | direct (independent) brake: brake cylinders straight to 0 ... 3.8 bar |
| `parkingBrake` | 0 / 1 | spring-applied parking brake: 1 = applied |
| `sifaPedal` | momentary | vigilance (Sifa) pedal |
| `sifaIsolate` | 0 / 1 | Sifa isolating switch (1 = isolated). Default 0 |
| `headlights` | 0 / 1 / 2 | off / signal lights (3 white ahead, 2 red behind) / + full beam |
| `cabLight`, `deskLight` | 0 / 1 | |
| `hornHigh`, `hornLow` | momentary | |
| `sander` | momentary | |
| `wiper` | 0 / 1 / 2 | off / interval / continuous |
| `emergencyStop` | 0 / 1 | mushroom button (latching): emergency brake + MCB off |
| `afbSpeed` | 0 ... 160 | AFB (speed control) set speed, km/h; 0 = off |

State (`sim.state`), all numbers in SI unless said:
```
t, batteryOn, busVoltage (V), batteryCharge (0..1), displaysUp (0..1, boot progress), activeCab (0|1|2)
reverser (-1|0|1), direction (+1 = towards cab 1, -1 = towards cab 2, 0)
panto: [{cmd, h (0 folded .. 1 on the wire), contact}, {...}]   // [0] = panto 1 (cab 1 end)
pantoAir (bar), auxCompressorOn
lineVoltage (kV, at the wire), primaryVoltage (kV, what the cab voltmeter shows), mcbClosed, mcbTrip (reason|null)
transformerOn, auxConverterOn, batteryCharging
compressorOn, mainRes (bar), brakePipe (bar), brakeCyl (bar), parkingBrakeApplied
tractionReady, tractionInhibit (reason string|null)
te (kN delivered: + traction, - electric brake), teMax (kN available now), power (kW at the rail, signed),
lineCurrent (A, signed: negative = feeding back), brakeForce (kN friction brake)
speed (m/s, + = towards cab 1), speedKmh (>= 0), accel (m/s2), odometer (m)
pos: {edge, s}  (loco centre), points ('main'|'spur'), pointsLocked, speedLimit (km/h)
wheelAngle (rad, accumulates), wheelSlip (0..1), sanding
temps: {transformerOil, converter, motors} (deg C), fans: {cooling (0..1), motorBlowers (0..1)}
sifa: {isolated, timer (s), stage (0 ok | 1 lamp | 2 horn | 3 brake applied)}
emergency (bool), emergencyReason
lights: {head, cab, desk}, wiper, horn: {high, low}
messages: [{t, level: 'info'|'warn'|'fault', code, text}]   // newest first, at most 8
```
Events (`sim.on`): `relay` (any contactor: {what}), `displayBoot`, `auxCompressor` ({on}), `pantoUp` / `pantoDown`
({index}), `pantoContact` ({index}), `mcbClose`, `mcbOpen` ({reason}), `compressor` ({on}), `brakeApply` / `brakeRelease`
({kind}), `parkingBrake` ({applied}), `sifa` ({stage}), `emergency` ({reason}), `points` ({to}), `buffer` ({speed}),
`message` ({level, code, text}), `control` ({id, value, cab}).

### Interaction contract (cab, railway, exterior doors)
Anything the player can operate is an `Object3D` with
`userData.control = { id, kind: 'toggle'|'multi'|'lever'|'momentary', label, values?, min?, max?, step? }` and, in a
cab, `userData.cab = 1|2`. `label` is the real name of the control, in English. The coordinator's `interact.js`
raycasts from the crosshair, shows the label, and calls `sim.set / press / release` (click = next value or press,
shift-click / right-click = previous, wheel = move a lever by `step`). The owner of the object animates it in its
`update` from `sim.controls` and `sim.state`, so keyboard and procedure changes show too. World-side ids:
`points` (toggle; handled through `sim.setPoints`), `door:<cab>:<L|R>` (toggle; coordinator handles), `seat:<cab>`.

### Systems contract (for the see-through system views)
Every piece of equipment anyone builds carries `userData.system` and `userData.part` on its top object:
systems `hv` (pantographs, roof line, VCB, voltage transformer, surge arrester, main transformer, earth return
brushes), `traction` (traction converters, DC link, 4 traction motors, gearboxes, wheelsets), `air` (main compressor,
air dryer, main reservoirs, auxiliary compressor, brake rack, brake cylinders / calipers and discs, sanders, horns,
brake pipe and main reservoir pipe with their end cocks and hoses), `cooling` (cooling towers, radiators, fans, motor
blowers, oil and coolant pumps), `aux` (auxiliary converter, battery, charger, 110 V cabinet, cab equipment, air
conditioning), `mech` (bogie frames, suspension, traction links, couplers, buffers). Parts are named with stable ids
(`panto1`, `panto2`, `vcb`, `roofLine`, `motor1..4`, `gearbox1..4`, `wheelset1..4`, `brakeDisc1..8`, `sandbox1..8`,
`transformer`, `compressor`, `mainRes1..2`, `battery`, ...) and `Object3D.name` = the part id. Body panels, glazing,
roof and interior linings carry `userData.shell = true` (they fade in a system view).

## The passenger train, stations and the map (owner, 2026-12-27; contract v2)
- **Stations:** `STATIONS` in track.js (Tannwald by the depot, Hirschbach, Hirschsee, Rabenhalde): platform s0 ... s1, side,
  stop boards 5 m inside each end. `stationAt`, `loopDistance`.
- **The rake:** five Austrian (OeBB) long-distance coaches, `RAKE` in track.js (26.4 m each, bogie centres 19.0 m, 52 t).
  Their lettering is that of a made-up operator (`BRAND` in `src/train/coaches/kit.js`): no real names or logos.
  Module `src/train/coaches.js` (owner: **coaches**): `createCoaches()` -> `{ group, coaches: [{ group, bogies: [a, b] }],
  update(state, dt, ctx) }`, each coach built in its own frame like the locomotive's (origin track centre at rail top,
  middle of the coach, +Z towards the east end of the rake). The coordinator poses each coach and bogie on the track.
- **Sim state for the train:** `state.rake = { coupled: false | 'east' | 'west' (which end of the RAKE the locomotive is on),
  pos: {edge, s} (the east buffer face of the rake), speed, brakeCyl (bar), brakePipe (bar) }`; the coaches extend from
  `pos` towards decreasing s for `RAKE.length`. Start: the rake stands on the depot road with the locomotive coupled at
  its east end. Uncoupling and coupling: control `coupling` (toggle; an object at each end of the rake and on the
  locomotive's buffer beams; only at standstill, buffers touching). `state.buffered` = true when they touch.
- **Doors:** control `doors` (multi: -1 release left, 0 close, 1 release right; left / right as seen from the active
  cab looking forward). `state.doors = { left (0..1 open), right (0..1), closed (bool: all shut and locked) }`. Release
  only below 3 km/h; traction is locked until `closed`.
- **Stations in the state:** `state.station = { id, name, side (the door side to release, from the active cab), distance
  (m from the train's front to its stop board, in the direction of travel), atPlatform (bool) } | null` (the next one
  ahead), `state.tunnel` (m to the nearer portal, 0 outside), `state.onBridge` (id | null).
- **Mini map** in the HUD (audio-ui): the loop from `sampleEdge`, stations, depot, tunnels, bridges, the train.

## Walking through the train (owner, 2026-12-27; contract v3)
The player boards a coach from a platform through any released door, walks the whole rake through the gangways, sits
down, and operates what a passenger can. (No way through between locomotive and coaches: the rake ends are shut.)
- **Each coach** (`rake.coaches[i]`, coach frame: origin track centre at rail top at the middle of the coach, **+Z towards
  the east end of the rake** whatever way round the coach body is fitted) gives the coordinator:
  `walk = { floorY, rects: [{ min: [x, z], max: [x, z] }], doors: [{ side: +1 | -1 (sign of x), z, width }],
  barriers: [{ a: [x, z], b: [x, z], open: 0..1, label }] }`. `rects` is everything one can stand on at floor level:
  vestibules, aisle, the space in front of seats is not needed, toilet cubicle, bistro, and at an inner end the gangway
  out to the coupling plane z = +-13.2 (not at the two rake ends). `doors` are the outside doors (centre of the
  threshold; they follow `state.doors.trackLeft` for side +1 and `trackRight` for side -1). `barriers` are inner doors
  as line segments the player cannot cross while `open < 0.8` (the objects stay the same; `open` is kept current).
- `rake.update(state, dt, ctx)`: `ctx.player = { coach: index | -1, x, z, seated: bool }` (coach frame) so that
  automatic doors, lights and detail follow the person; `ctx.camera`, `ctx.daylight` as before.
- **Seats:** an object with `userData.control = { id: 'seat:coach', kind: 'toggle', label }` and
  `userData.seat = { coach: index, eye: [x, y, z], yaw }` (coach frame, yaw 0 = looking towards -Z as the player's yaw
  is defined: forward = (-sin yaw, -cos yaw)). The coordinator seats the player there; `E` stands up.
- **Everything else a passenger operates** carries `userData.control = { id: 'coach:<what>', kind, label }`; the
  coordinator calls `rake.operate(object, dir)` (dir +1 click, -1 shift-click) and the coaches module does the rest.
- **Passenger emergency brake:** sim control `passengerAlarm` (0 / 1, works from anywhere): handles in the coaches carry
  `userData.control = { id: 'passengerAlarm', kind: 'toggle', label }`.
- **Sound:** the coaches module calls `rake.onEvent?.(type, data)` (set by the coordinator, forwarded to
  `audio.event(type, data)`): `coachDoor` ({ open, kind: 'saloon' | 'gangway' | 'toilet' }), `toiletLock` ({ locked }),
  `toiletFlush`, `tap` ({ on }), `handDryer` ({ on }), `seat` ({ sit }), `tableFold`. `audio.update` gets
  `ctx.inside = 'coach'` when the player is in one.

### The bar and the family (owner, 2026-12-27)
A mother, a boy and their two cats ride in the train, and there is a bar to fetch them something from.
- **coaches** gives the places: `rake.bar = { coach, wine: Object3D, iceCream: Object3D }` (anchors on the bistro counter:
  origin on the surface, +Y up, +Z towards the customer, about 0.35 x 0.35 m kept free at each) and
  `rake.family = { coach, seats: { mum, boy, catBlack, catTabby }, table }` (anchors in a facing bay of four with a
  table, in the coach next to the bistro: a seat anchor has its origin on the cushion top where it meets the backrest,
  on the seat's centre line, +Z the way the sitter faces, +Y up; `table` is the centre of the table top, +Y up).
- **people** (`src/train/people.js` + `src/train/people/*`, owner **people**): `createPeople()` ->
  `{ mum, boy, catBlack, catTabby, barWine, barIceCream (Object3D, each built in its anchor's frame; the coordinator
  adds each to its anchor), operate(object, dir), update(state, dt, { camera, daylight, inCoach: index | -1 }), onEvent }`.
  Its controls carry ids starting `family:`; the coordinator forwards them to `people.operate`. Things in the hand are
  drawn by the people module itself, following `camera`. Sounds through `people.onEvent?.(type, data)` ->
  `audio.event`: `pour`, `glass`, `freezer`, `purr` ({ on }), `meow`, `thanks` ({ who }).

## Where things stand
The coordinator keeps this section current.
- 2026-12-27: project start; contract v1. By the evening every module exists and runs together in `src/main.js`
  (sim with 46 tests, landscape, railway, exterior, two cabs, machine room and six system views, sound, checklist with
  tutorial hints, first-person walking and boarding). Additions to the contract since v1: `src/view/guide.js`
  (coordinator: the tutorial ring and hint line), procedure steps carry `watch`, `where`, `value`; the HUD has
  `procedure`, `hintsOn`, `setSystemView`; `createXray` takes `onEnter` / `onExit`; horn keys are C / B; the depot road
  limit is 20 km/h; emergency brake cylinder pressure is 4.9 bar; `LIMITS` are buffer-face positions.
- The post chain (`src/render/post.js`) leaves alpha-tested, transparent and shader-material meshes out of the ambient
  occlusion pass (`post.scan()`); mark a solid custom-shader mesh with `material.userData.solid = true` to keep it in.
- Later the same day: the exterior was rebuilt from Wikimedia Commons reference photos (smooth side wall, intakes in
  an inclined cant rail from (1.505, 3.45) to (1.265, 3.80), stacked lamp clusters, no cab side windows); the cab was
  mirrored so **the driver sits on the right (seat eye (-0.45, 2.75, 7.74))**, desk moulding blue as in the photos,
  machine-room doors are controls (`door:bulkhead:<cab>`); the machine room was refitted and relit in the main page.
  The dimension table's "cab side windows" row and its side-wall / roof-shoulder wording are superseded by this.
- Known deviations from the real locomotive, for a later round: the cab door sits about 0.4 m too far back and the cab
  is shorter than the real one; lamp clusters sit on a 45 degree corner facet; four displays where the photographed
  desks have two plus lamps; no gradients, signals or train protection beyond Sifa.
- 2026-12-27, second round (owner's requests): the main line is a closed loop with two tunnels, two bridges, a rock
  passage and gallery, two level crossings, four stations (`STATIONS`), a village, farms and a sawmill
  (`src/world/scenery.js`, owner **scenery**: `createScenery({ scene, renderer, groundHeight, onProgress })`; its
  `src/world/scenery/layout.js` is pure and gives `roadDistance`, `builtDistance`, `CLEARINGS` to the landscape), the
  five-coach rake (`src/train/coaches.js`), coupling, doors, station stops, a line map in the HUD. Sim: 67 tests.
  Additions to the contract: `state.rake.gap`, `state.doors.trackLeft / trackRight / openFor` (physical sides: coaches
  animate from these), events `couple`, `uncouple`, `doorsRelease`, `doorsClosing`, `doorsClosed`, `points` with
  `auto` / `forced`; procedures `coupleTrain`, `stationStop`, `PROCEDURE_NEXT`, `stepValue` (a step's `value` may be a
  function of the state); `hud.setProcedure(name)`; `landscape.setDaylight(k)` (tunnels); `audio.update` takes
  `tunnel` (0..1), `bridge` ('truss' | 'arch' | null), `crossing` (0..1); the points return to 'main' by themselves;
  the locomotive starts at spur s = 215 with the rake behind it; `PLAN` in `src/world/plan.js` (coordinator) places
  the river, lake, sites and open country for landscape, railway and scenery.
- **Every dev page and the main page import `src/render/canvas2d.js` first** (it keeps 2D canvases in main memory):
  without it Chrome loses the WebGL context during loading about every second time.
- **Frame rate (owner: locked to 60; his screen is 2560 x 1440).** Budgets must be checked at that size
  (`--size 2560x1440`), not at the default shot size: the frame is fill-bound and cost goes with the pixel count.
  `src/render/post.js` draws only the scene multisampled and runs ambient occlusion at half resolution;
  `src/render/governor.js` scales the drawing buffer (0.6 ... 1) when frames run late; `window.__info` has `scale`
  and `pace`. Measured 2026-12-27 at 2560 x 1440: depot and lake 60 fps at full scale, the densest forest (s 12,500)
  60 fps at scale 0.85; a lap averages 16.7 ms. **He also wants to show it on a 4K television** (3840 x 2160): full
  resolution costs 37 - 53 ms there, so the governor's floor and start follow the pixel count (4K: starts at 0.6,
  settles at 0.5 - 0.7, i.e. 1080p - 1512p, at 60 fps) and the HUD is zoomed with the picture height (`?ui=`). The costliest things left: the sun's 4096 shadow map (about 5 ms
  in forest), ambient occlusion (3 - 7 ms), bloom (1 - 3 ms).
- 2026-12-27, third round (owner's requests): the coaches have walkable interiors (contract v3: `walk`, seats,
  toilets, tables, displays, `passengerAlarm` handles; detail follows the player's coach +-1), the bistro bar is in
  coach index 3 (`rake.bar`) and the family bay in coach index 4 (`rake.family`), `src/train/people.js` gives a mother,
  a boy and two cats and the wine / ice cream errand (`family:` controls; events `pour`, `glass`, `freezer`,
  `purr`, `meow`, `thanks`, `hello`). The player slides along walls into aisles and doorways (the walk rects are
  narrow strips for the body's centre). Landscape: impostor and mesh trees share one lighting model and dissolve
  into each other over the outer quarter of the switch radius (70 x height / 22 m); the sun's shadow map is 3072
  over 180 m; the forest is drawn after everything else. Test views: `?coach=<i>,<x>,<z>,<yaw>,<pitch>`.
  Measured at 2560 x 1440, a lap at 160 km/h: mean 16.7 ms, scale 0.8 ... 1 (average 0.93).
- Frame-rate readings are only good on a quiet GPU: the owner's own browser with the page open halves them.
- `governor.frame()` runs before `post.render()`, never after: resizing a canvas wipes it, and a black frame was seen at
  every change of scale. The Esc menu (`hud.showPause`) offers resume and restart (a page reload).
- The Wildbach fills its valley floor (`riverInfo(...).half` = half width of the water there); nothing grows in its bed.
- Not yet done by anybody: listening to the sound.
