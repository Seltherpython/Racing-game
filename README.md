# Nightshift — Blackwater City

Single-player Three.js driving game. WASD or arrows to drive, Space for handbrake, Esc for the garage. Touch controls appear on coarse-pointer devices. Garage lets you choose a car and spawn. Jobs are available from the title or the driving HUD; stop at taxi and getaway markers, and drive through race checkpoints before time expires. Money is saved locally in the browser, not in an online account.

```sh
npm ci
npm run dev
npm run build
```

The build produces a static site under `dist/` and a self-contained `dist/nightshift-realistic.html` for offline play. Vercel uses the Vite preset with `dist` as output. A WebGL 2 browser is required.

The repository started without a playable game. In-game geometry is authored procedurally (including sculpted longitudinal car profiles), not imported from a separate modeling app. The title image is separate artwork, not an in-game screenshot. Car selections include two real-car-inspired interpretations and two fictional designs, with no manufacturer logos. The parking garage has an accessible ground floor; its upper deck is scenery.

Guides used from `awesome-gamedev-agent-skills`: Three.js scene setup, materials and lighting, browser playtesting, and level design. The supplied realism brief informed lighting, sky/haze, asphalt, car paint/glass and sculpting, roadside detail, chase camera, adaptive resolution, audio, and HUD. No external scan downloads or runtime asset calls are required.
