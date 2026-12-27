# Loco

A walkable, first-person model of a modern electric locomotive (Siemens Vectron AC type, 15 kV 16.7 Hz) at a remote
depot on a single-track mountain branch line in autumn. You start it up the way a driver does, drive it to the halt at
the end of the line, change cabs and bring it back. Each main system can be shown in a see-through view that follows
the live state of the locomotive.

## Run it

```sh
npm install        # once
npm run dev        # then open http://127.0.0.1:5180 in Chrome
```

`npm run build && npm run preview` serves the built version on http://127.0.0.1:5181.

Options in the address: `?q=med` or `?q=low` if it does not run smoothly (default `high`), `?nohints` to start without
the tutorial hints.

## Play

Click **Start**. The mouse looks around; aim the dot at a control and click it (shift-click or right-click moves it the
other way, the wheel moves levers finely).

| Key | |
|---|---|
| `W A S D`, `Shift` | walk, run |
| `E` | climb into the cab / climb down / stand up from the seat |
| `Z` | hold to look closer (read the displays and labels) |
| `H` | checklist card; `N` next checklist; `J` tutorial hints on / off |
| `Tab` or `V` | system views; `Esc` leaves one |
| `I` | status strip; `F1` all keys |

Seated at the desk: `W / S` power lever (back past 0 is the electric brake, `Q` puts it at 0), `D / A` driver's brake
valve (`Shift+D` emergency), `T / G` direct brake, `R / F` direction switch, `P` pantograph, `M` main circuit breaker,
`U` parking brake, `Space` Sifa pedal, `C / B` horns, `X` sand,
`L` signal lights, `K` cab light, `Y` wiper, `Backspace` emergency stop.

The Sifa (vigilance device) starts **isolated**. To drive with it as a real driver does, switch it on with the Sifa
isolating switch on the cab rear wall behind the driver's seat (or open the page with `?sifa=on`): then tap `Space` at
least every 30 s while moving, or the lamp, the warning tone and finally the brakes come on.

The checklist walks through the real order: battery, desk key, displays, pantograph (the auxiliary compressor fills
first), main circuit breaker, wait for air, brake test, lights, points, direction, parking brake, brakes off, power.
With the hints on, a ring marks the control to use next.

The points at the junction are worked from push-button posts: one on the depot apron, one beside the main line east of
the points. Set them for the depot road before you leave, or the locomotive runs through them and stops.

## For developers and agents

`CLAUDE.md` is the engineering contract (frames, dimensions, the simulation's controls and state, who owns which
file). `npm test` runs the simulation tests. `node scripts/shot.mjs <path> <out.png>` takes a screenshot of a page of the
running dev server in headless Chrome; the main page takes `?cam=x,y,z&look=x,y,z`, `?seat=1`, `?scenario=live|ready|run`,
`?view=hv|traction|air|cooling|aux|mech`.

Trees: [ProcThreeTree](https://github.com/SamG-Coder/ProcThreeTree) (MIT). Textures: Poly Haven (CC0), listed in
`public/tex/CREDITS.md`.
