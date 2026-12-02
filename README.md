# Murmur

**▶ Live: https://birds.truyens.pro** (mirror: https://bokk3.github.io/murmur/)

A real-time simulator of bird flocks and fish schools for the browser. It's pure WebGL2 and vanilla JavaScript with no dependencies and no build step.

The **Birds | Fish** switch at the top left (or `M`) changes worlds. Sky and sea each have their own species, light palettes and accent colour.

### Birds

| Preset | Scene | What's simulated |
|---|---|---|
| **Starlings** | Lake at dusk | A murmuration of thousands. Each bird tracks only its 7 nearest neighbours (topological, like real starlings), with a blind spot behind. A falcon hunts the flock, and alarm ripples outward from it as a wave. |
| **Gulls** | Amsterdam-style canal | Loose flocks soaring in thermal circles with long glides and lazy wingbeats. They land on the water, float and drift, and take off again. Click the water to throw bread and they mob it. |
| **Geese** | Patchwork farmland, golden hour | Skeins in V (and J) formation. Each goose holds a slot behind and beside the bird ahead (the wingtip upwash position) and matches its wingbeat phase. The tired leader drops back and is replaced. |
| **Goldfinches** | Woodland meadow | A tight, twitchy charm in *bounding* flight: bursts of flapping, then wings tucked, so the flock rises and dips. |
| **Jackdaws** | Harvest farmland, golden hour | A loose flock over the stubble. Most birds fly in pairs, wing to wing. This year's young start single, court in tail chases and pair up. |
| **Crows** | Harvest farmland, dusk | A mixed roost of rooks and jackdaws (smaller, faster wingbeats, grey nape) swirling over a copse of tall trees. They settle into the crowns in waves, pairs side by side. Every minute or so, or when you click the trees, the whole roost erupts. |

### Fish

| Preset | Scene | What's simulated |
|---|---|---|
| **Sardines** | Open ocean | A bait ball of thousands, packed round. A tuna hunts it and the school splits around it like a fountain. |
| **Barracuda** | Coral reef | A milling tornado: each fish circles the school's axis and keeps to its own layer, so the ring stacks into a column. |
| **Anthias** | Coral reef | Small orange fish hovering loosely above a coral head. When startled they dive into the coral and drift back up. |
| **Mackerel** | Cold green water | A fast, fully polarised school that stretches and folds, flashing silver as it turns. |

## Soundtrack

The button next to the switch (or `N`) plays a generative ambient soundtrack written in [Strudel](https://strudel.cc), with no drums. Every species has its own mood: a mode, a slow chord cycle on a supersaw pad, a sine drone, a sparse melody that picks random scale degrees (glassy, plucked or FM bells), a high shimmer now and then, and an air texture: filtered pink noise as wind in the sky, a low brown-noise rumble under water. Switching species changes the mood. The panel links each mood to the strudel.cc REPL, so you can open it there and change it live.

Strudel (`@strudel/web` 1.3.0, AGPL-3.0) is loaded from unpkg only when you turn the music on.

## Lighting and wallpaper mode

The **Lighting** section of the panel tweaks the chosen palette: sun height and direction, clouds (light rays under water: more and brighter shafts), caustics, haze (murkiness under water) and exposure. Tweaks are kept per world in your browser, and **Reset** puts the palette back.

**Wallpaper mode** (`W`, the toggle at the bottom of the panel, or by itself after a few idle minutes) hides the interface. The title shrinks to a faint line in the corner, the music keeps playing (or stays off) with a tiny speaker in the other corner to switch it, and every few minutes the view drifts to the next species of the same world through a slow fade. Both timings are set in the panel. Click or press `Esc` to come back.

## Run it

ES modules don't load from `file://`, so serve the folder over HTTP:

```powershell
node serve.mjs
```

Then open <http://localhost:5730>. Any static server works as well (`npx serve`, `python -m http.server`, GitHub Pages, …).

You can link straight to a preset with `#starlings`, `#gulls`, `#geese`, `#finches`, `#jackdaws`, `#roost`, `#sardines`, `#barracuda`, `#anthias` or `#mackerel`.

## Deploy

The site runs on Cloudflare (Workers static assets) at `birds.truyens.pro`, configured in `wrangler.jsonc`. Only `index.html` and `src/` are uploaded (see `.assetsignore`). After `wrangler login` once:

```powershell
npm run deploy
```

GitHub Pages also serves `main` as a mirror and updates on every push.

## Controls

| | |
|---|---|
| Drag | orbit |
| Scroll / pinch | zoom |
| Shift + drag, right-drag | pan |
| Click | startle the flock (or throw bread on the canal) |
| `M` | switch between birds and fish |
| `1`–`6` | switch species |
| `Space` | pause |
| `N` | music on / off |
| `W` | wallpaper mode (`Esc` or a click to leave) |
| `B` | startle / throw bread |
| `L` | cycle light (sky: dawn … overcast; sea: tropical, lagoon, ocean, kelp, dusk, moonlit) |
| `P` / `F` / `O` / `R` / `C` | predator, follow flock, auto-orbit, reflections, clouds (light rays underwater) |
| `H` | hide the panel |

The panel exposes the flocking rules directly: separation, alignment, cohesion, personal space, vision radius, number of neighbours watched, turbulence, speed and size. It also has wind and time scale controls. For geese there are V spacing and geese per skein, and for gulls a soaring control.

## How it works

**Simulation** (`src/sim.js`). All bird state lives in flat typed arrays. Every step:

1. A spatial hash is rebuilt with a counting sort. Birds are then processed in that sorted order, so neighbours sit next to each other in memory.
2. Each bird scans the 27 cells around it, starting with its own cell and rotating the order of the rest so a candidate cap never biases one side. It keeps the *k* nearest visible birds using a small insertion sort. Separation uses everyone inside personal space. Alignment and cohesion use the *k* nearest.
3. Extra forces: a soft ellipsoidal home range, a faint pull towards the flock centre, a per-bird wander vector, cruise-speed holding, wind, and the hawk.
4. Alarm is a scalar plus an escape direction. Birds near the hawk set it, and each step it spreads to neighbours with decay, which produces the dark waves that run across a murmuration.
5. Bank angle comes from lateral acceleration (a coordinated turn). Flapping is a per-bird state machine: flap-glide, bounding (wings folded) or continuous.
6. In very large flocks, social forces are recomputed for half or a third of the birds each step, and the rest reuse their previous steering.

Gulls add a small state machine (flying, landing, sitting, taking off) and food seeking. Geese replace alignment and cohesion with formation slots and leader rotation.

Corvids add pair bonds (partners hold a slot beside each other, and are exempt from each other's personal space), courtship between singles, a swirl around the roost, and perching: birds pick a perch in a tree crown (next to their partner if it is already there), land, sit for a while and take off again. Settling rises and falls in slow waves, and roost-wide eruptions send everyone up at once.

Fish use the same boids engine with forces scaled down to fish speeds, a strong preference for swimming level, a ceiling below the surface and a tail beat instead of wingbeats. Barracuda add milling around the school's axis. Anthias flee downwards into the coral instead of up and away.

**Rendering** (`src/render.js`, `src/shaders.js`):

- Birds are one instanced draw call. The low-poly mesh (`src/meshes.js`) has separately hinged inner and outer wing panels, which the vertex shader flaps, folds, banks and orients per instance.
- The sky is procedural, with clouds and the sun disc. Fog is aerial perspective using the sky colour in the view direction.
- Water uses a planar reflection. A stencil-masked pass draws the mirrored birds, houses and trees, and the water body is then blended over it using Fresnel.
- Houses, trees, quay walls and boats are instanced boxes, gables and icospheres. Windows, bricks and foliage are shaded procedurally.
- Fish are drawn from a separate low-poly mesh (`buildFishMesh`) with a forked tail, dorsal, anal and pectoral fins. The vertex shader bends the body with a travelling wave that grows towards the tail, and curls it into a C when turning. Countershading, species markings, and silver flanks that mirror the water around them, which makes them flash as they turn.
- Underwater, the background is the water column: a bright Snell's window overhead, the rippled underside of the surface, and light shafts radiating from the sun. Fog and depth absorption (red goes first) replace aerial perspective, and caustics play over sand, coral and the backs of fish.
- Resolution adapts on slow GPUs.

## Files

```
index.html       page shell
src/main.js      wiring, main loop, input
src/sim.js       flocking simulation
src/presets.js   species presets and sky palettes
src/render.js    WebGL2 renderer
src/shaders.js   GLSL
src/meshes.js    procedural bird / fish / house / tree meshes
src/scene.js     scenery generators (lake, canal, fields, meadow, farmland, ocean, reef)
src/camera.js    orbit / follow camera
src/ui.js        control panel
src/music.js     generative Strudel soundtrack
src/settings.js  saved lighting tweaks and wallpaper preferences
src/style.css    styles
serve.mjs        zero-dependency static server
wrangler.jsonc   Cloudflare deploy config (custom domain)
```

From the devtools console, `murmur.sim` exposes the live simulation.
