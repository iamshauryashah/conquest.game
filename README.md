# Crown & Conquest

Grow a small medieval kingdom into an empire across 900 irregular provinces.

- Develop markets, farms, and fortifications.
- Raise, split, reinforce, combine, name, and color-code armies.
- Position armies on the map; each gets three province moves per season.
- Fight on multiple fronts, with local defense, retreats, and food upkeep.
- Campaign progress saves automatically in the browser, including army names, colors, locations, and remaining moves. Earlier saves migrate automatically.

## Run locally

Requires Node.js 18 or later. From the repository root:

```sh
npm run dev
```

Wrangler serves the static game in `dist/`. The game has no build step or runtime dependencies.

## Test

```sh
npm test
```

Checks cover world connectivity, army movement, battles, economy, saving, naming, and color assignment.

## Deploy to Cloudflare Workers

Connect this repository to a Cloudflare Worker. Leave the build command empty and set the deploy command to:

```sh
npx wrangler deploy
```

The included `wrangler.jsonc` serves `dist/` as static assets under the Worker name `conquest-game`. You can also deploy from an authenticated local terminal with `npm run deploy`.

For Cloudflare Pages, use `dist` as the output directory with no build command.

## Source layout

- `dist/index.html`, `style.css`: game interface.
- `dist/game.js`: campaign, province, and seasonal logic.
- `dist/armies.js`: army management, movement, naming, and colors.
- `dist/world.js`: pre-generated map; Python is not needed to play or deploy.
- `tests/world.cjs`: automated game checks.
- `scripts/generate-world.py`: deterministic map generator. To regenerate the map, install `numpy`, `scipy`, and `shapely`, then run it from the repository root.
