# Murmur

**▶ Live: https://birds.truyens.pro** (mirror: https://bokk3.github.io/murmur/)

A real-time bird flocking simulator for the browser. It's pure WebGL2 and vanilla JavaScript with no dependencies and no build step.

Four flocks, four kinds of flight:

| Preset | Scene | What's simulated |
|---|---|---|
| **Starlings** | Lake at dusk | A murmuration of thousands. Each bird tracks only its 7 nearest neighbours (topological, like real starlings), with a blind spot behind. A falcon hunts the flock, and alarm ripples outward from it as a wave. |
| **Gulls** | Amsterdam-style canal | Loose flocks soaring in thermal circles with long glides and lazy wingbeats. They land on the water, float and drift, and take off again. Click the water to throw bread and they mob it. |
| **Geese** | Patchwork farmland, golden hour | Skeins in V (and J) formation. Each goose holds a slot behind and beside the bird ahead (the wingtip upwash position) and matches its wingbeat phase. The tired leader drops back and is replaced. |
| **Goldfinches** | Woodland meadow | A tight, twitchy charm in *bounding* flight: bursts of flapping, then wings tucked, so the flock rises and dips. |

## Run it

ES modules don't load from `file://`, so serve the folder over HTTP:

```powershell
node serve.mjs
```

Then open <http://localhost:5730>. Any static server works as well (`npx serve`, `python -m http.server`, GitHub Pages, …).

You can link straight to a preset with `#starlings`, `#gulls`, `#geese` or `#finches`.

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
| `1`–`4` | switch species |
| `Space` | pause |
| `B` | startle / throw bread |
| `L` | cycle light (dawn, morning, day, golden, dusk, overcast) |
| `P` / `F` / `O` / `R` / `C` | predator, follow flock, auto-orbit, reflections, clouds |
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

**Rendering** (`src/render.js`, `src/shaders.js`):

- Birds are one instanced draw call. The low-poly mesh (`src/meshes.js`) has separately hinged inner and outer wing panels, which the vertex shader flaps, folds, banks and orients per instance.
- The sky is procedural, with clouds and the sun disc. Fog is aerial perspective using the sky colour in the view direction.
- Water uses a planar reflection. A stencil-masked pass draws the mirrored birds, houses and trees, and the water body is then blended over it using Fresnel.
- Houses, trees, quay walls and boats are instanced boxes, gables and icospheres. Windows, bricks and foliage are shaded procedurally.
- Resolution adapts on slow GPUs.

## Files

```
index.html       page shell
src/main.js      wiring, main loop, input
src/sim.js       flocking simulation
src/presets.js   species presets and sky palettes
src/render.js    WebGL2 renderer
src/shaders.js   GLSL
src/meshes.js    procedural bird / house / tree meshes
src/scene.js     scenery generators
src/camera.js    orbit / follow camera
src/ui.js        control panel
src/style.css    styles
serve.mjs        zero-dependency static server
wrangler.jsonc   Cloudflare deploy config (custom domain)
```

From the devtools console, `murmur.sim` exposes the live simulation.
