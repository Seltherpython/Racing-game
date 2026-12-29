# After Rain — Night Drive

A procedural Three.js night-driving game. Race a wet, neon-lit city in the browser with reactive rain, fog beams, traffic, Rapier crashes, Web Audio, and a full keyboard/mouse menu.

## Run

```bash
npm install
npm run dev
```

The Vite server binds to `0.0.0.0`, including Arena's proxied preview host.

## Controls

| Input | Action |
| --- | --- |
| Arrow keys | Drive / steer |
| Space | Drift / brake |
| `R` | Reset and repair the car |
| `G` | Toggle the cinematic grade |
| `Esc` | Pause / resume |

Use the **Garage** to choose paint and **Settings** to change graphics quality, volume, and camera shake. Audio starts after the first click, as required by browsers.

## Included systems

- Deterministic full-city generation: different blocks, PBR brick/concrete/glass façades, instanced windows, roads, pavements, street furniture, signs and traffic signals.
- Procedural color, normal and roughness maps for asphalt, cracked road surfaces, concrete, brick, metal scratches and rubber.
- Wet road surface with dry scars, puddles and a dynamic local reflection probe.
- Neon signs, head/tail lights, bloom, fog and volumetric-style light beams.
- ACES filmic tone mapping, cool-shadow/warm-highlight grade, vignette and film grain.
- Reusable rain, splash, tire-smoke, vent-steam and collision-spark particle pools.
- Speed-responsive camera FOV, blur and optional shake.
- Lane-following cars, trucks and buses with signals, headway/player avoidance, Rapier collision bodies, damage decals/glass cracks and reset.
- Synthesized spatial Web Audio for engine, gears, rain, wind, tire squeal, traffic and impacts.

## Checks

```bash
npm run build
npm run test:browser
```

`test:browser` runs a controlled Chromium pass against the dev server: it opens every menu, changes settings/paint, starts audio, drives, toggles grading, pauses/resumes, resets, and forces traffic/wall impact paths while collecting browser errors. It uses a software Chromium runtime in CI-like sandboxes, so its reported frame timings are not representative of GPU browser performance.
