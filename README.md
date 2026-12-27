# Loco

A walkable, first-person model of a modern electric locomotive (Siemens Vectron AC type, 15 kV 16.7 Hz) with a train
of five Austrian-style long-distance coaches (of an operator that does not exist, the Firntalbahn), at a remote depot on a single-track mountain line in autumn. You start it up
the way a driver does and work a passenger service round a 15 km loop that never ends: four stations, two tunnels
(one of them a turning tunnel inside the mountain), a steel bridge, a stone viaduct, a rock ledge with a rockfall
gallery, a lake, a village, farms and a sawmill. Each main system of the locomotive can be shown in a see-through view
that follows its live state.

**Play it in the browser: <https://essildoor.github.io/loco/>** (Chrome on a computer with a decent graphics chip,
keyboard and mouse; the first visit downloads tens of MB).

## Run it

```sh
npm install        # once
npm run dev        # then open http://127.0.0.1:5180 in Chrome
```

`npm run build && npm run preview` serves the built version on http://127.0.0.1:5181.

Options in the address: `?q=med` or `?q=low` if it does not run smoothly (default `high`), `?nohints` to start without
the tutorial hints. The picture is locked to 60 frames a second: a frame is drawn on every refresh of a 60 Hz screen, every second one at
120 Hz (and at 144 Hz, 72 a second, since 60 does not divide 144 evenly), and the drawing resolution drops a little
by itself where the scene is too heavy to hold that, and comes back when it can (`?scale=1` fixes it at full
resolution, `?fps=<n>` sets a plain cap, `?fps=0` none). On a 4K television it draws at about 1080p - 1440p and the
on-screen cards are enlarged to match (`?ui=<factor>` sets their size by hand).

## Play

Click **Start**. The mouse looks around; aim the dot at a control and click it (shift-click or right-click moves it the
other way, the wheel moves levers finely).

| Key | |
|---|---|
| `W A S D`, `Shift` | walk, run |
| `E` | climb into the cab / climb down / stand up from the seat |
| `Esc` | menu: resume, restart |
| `Z` | hold to look closer (read the displays and labels) |
| `H` | checklist card; `N` next checklist; `J` tutorial hints on / off |
| `Tab` or `V` | system views; `Esc` leaves one |
| `O` | line map: small / large / off |
| `I` | status strip; `F1` all keys |

Seated at the desk: `W / S` power lever (back past 0 is the electric brake, `Q` puts it at 0), `D / A` driver's brake
valve (`Shift+D` emergency), `T / G` direct brake, `R / F` direction switch, `P` pantograph, `M` main circuit breaker,
`U` parking brake, `Space` Sifa pedal, `C / B` horns, `X` sand,
`L` signal lights, `K` cab light, `Y` wiper, `Backspace` emergency stop, `1 / 2 / 3` coach doors: release left /
close / release right.

The Sifa (vigilance device) starts **isolated**. To drive with it as a real driver does, switch it on with the Sifa
isolating switch on the cab rear wall behind the driver's seat (or open the page with `?sifa=on`): then tap `Space` at
least every 30 s while moving, or the lamp, the warning tone and finally the brakes come on.

The checklist walks through the real order: battery, desk key, displays, pantograph (the auxiliary compressor fills
first), main circuit breaker, wait for air, brake test, lights, points, direction, parking brake, brakes off, power.
With the hints on, a ring marks the control to use next. The checklists follow one another by themselves: start-up,
departure, then a station stop at each station (`N` picks another: stopping, changing ends, coupling, shutting down).

**The train.** The locomotive starts coupled to the five coaches on the depot road. At a station, stop with the front
of the train at the **H** board, release the doors on the platform side, wait, close them: traction stays locked until
every door is shut. To run light, stand still with the brake applied, get down, aim at the coupling between the
locomotive and the first coach and click; to couple up again, buffer up below 5 km/h and click it again, then wait for
the brake pipe to fill through the train. After any traction lock the power lever has to go back to 0 before power
returns, as on the real locomotive.

**In the coaches.** With the doors released at a platform, walk in through any open door (or `E`); the sliding doors
inside open as you come near, and the gangways take you from coach to coach. Aim at a seat and click to sit (`E`
stands up); tables fold, each coach has a toilet (door, lock, flush, tap, hand dryer), the ceiling displays show the
next stop and the speed, and the red handle in each vestibule is the passenger emergency brake. Coach 24 has the bar:
pour a glass of white wine and take an ice cream, and carry them next door to coach 25, where a mother, a boy and two
cats are sitting.

The points at the junction are worked from push-button posts: one on the depot apron, one beside the main line east of
the points. Set them for the depot road before you leave, or the train runs through them and stops. They go back to
the main line by themselves once the train is clear, so a lap brings you past the depot without touching them; to go
home, stop east of the junction, set them for the depot, change ends and drive in.

## For developers and agents

`CLAUDE.md` is the engineering contract (frames, dimensions, the simulation's controls and state, who owns which
file). `npm test` runs the simulation tests. `node scripts/shot.mjs <path> <out.png>` takes a screenshot of a page of the
running dev server in headless Chrome; the main page takes `?cam=x,y,z&look=x,y,z`, `?seat=1`, `?scenario=live|ready|run`, `?at=<s>` (start on the main line at that chainage),
`?view=hv|traction|air|cooling|aux|mech`.

Trees: [ProcThreeTree](https://github.com/SamG-Coder/ProcThreeTree) (MIT). Textures: Poly Haven (CC0), listed in
`public/tex/CREDITS.md`.
