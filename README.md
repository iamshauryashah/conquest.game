# Crown & Conquest

Grow a medieval kingdom into an empire across 900 irregular provinces. Develop markets, farms, and fortifications; raise, split, reinforce, combine, name, and color-code armies. Every army can cross three provinces each season.

## Multiplayer

1. Open **Multiplayer** and create a world with your kingdom name.
2. Share the eight-character **world code**. Friends select Multiplayer, enter their kingdom name and the code, and join.
3. The host starts once **2–4 players** have joined. Each kingdom begins with two contiguous provinces and its own army and resources.
4. Issue orders independently and fight other players or neighboring realms. Select **Ready for next season** after your orders; the season advances once every surviving player is ready. You can cancel ready while waiting.

Worlds save on the Cloudflare server and update automatically while open. Reloading reconnects your kingdom on the same browser. For another device, select **Kingdom key** and use that private key with the world code in **Rejoin a kingdom on another device**. Give friends the world code, not your kingdom key.

Only the host can start a campaign. New players join in the lobby; existing players can reconnect after the campaign starts. Defeated players spectate. The first kingdom to hold 72 provinces, or the last surviving kingdom, wins.

Single-player campaigns stay separate and save in your browser. **Single-player** returns to your local campaign; **Resume saved kingdom** reconnects your shared world later. Closing the page does not surrender your kingdom, so other players wait for your return before advancing seasons.

## Run locally

Use Node.js 22.13 or newer (Node.js 24 recommended):

```sh
npm ci
npm run dev
```

Open the localhost URL printed by Wrangler. This serves the actual Worker and local SQLite-backed Durable Objects. No separate database setup or application secret is required. The map is pre-generated; Python is not needed to run or deploy.

## Tests

```sh
npm test
```

Tests cover the single-player game, server ownership and movement rules, shared seasons, recovery, world persistence through SQLite, racing commands, idempotent retries, and independent client interfaces. The Worker harness uses real SQLite with a test-only Cloudflare adapter and recreates the world object between requests. Client tests use a DOM fixture, not a real browser.

With `npm run dev` running, this also checks the actual local Cloudflare HTTP runtime:

```sh
npm run test:integration
```

The integration command refuses production URLs. `CONQUEST_TEST_URL` can select another localhost port.

## Deploy to Cloudflare Workers

Connect this repository to the `conquest-game` Worker. Build command: `npm ci && npm test`. Deploy command: `npx wrangler deploy`.

The included `wrangler.jsonc` serves `dist/`, routes `/api/*` through `src/worker.mjs`, and creates the `WORLDS` SQLite-backed Durable Object binding automatically using the `v1` migration. Existing single-player saves migrate without being overwritten by multiplayer.

You can also deploy from an authenticated local terminal with `npm run deploy`. A static-only Cloudflare Pages deployment supports single-player but cannot host shared worlds; multiplayer needs this Worker and its Durable Object binding.

## Source

- `dist/game.js`, `armies.js`: local campaign, army rules, and map interface.
- `dist/multiplayer.js`: lobby, independent player views, polling, and validated server orders.
- `src/engine.mjs`: authoritative multiplayer rules.
- `src/worker.mjs`: authenticated world routing, durable state, revision checks, and retry deduplication. Kingdom keys are stored as hashes and are never included in world snapshots.
- `src/topology.json`: compact server map matching `dist/world.js`.
- `tests/`: local game, multiplayer engine, Worker/SQLite, HTTP, and client checks.
- `scripts/generate-world.py`: deterministic map generator (development dependencies: numpy, scipy, shapely).

After regenerating `dist/world.js`, run `node scripts/sync-topology.mjs` so the server uses the same province borders and terrain.

### Multiplayer worlds belong to your account

Log in before creating or joining a world to save your kingdom automatically. On any device, use **Multiplayer → My account worlds** to resume. Multiplayer identities and kingdom keys are never saved to browser storage. Logging out or changing accounts disconnects the active account kingdom, and old kingdom keys cannot bypass account ownership.

Guests can play for the current visit and log in to save their kingdom. Previously device-saved kingdoms are available only through **Move previous kingdom to account**, which requires login and clears the old device credentials after success. Shared progress remains on the server.

The game server verifies account identity against the central login service. Worlds store a hashed account identifier; the private account index contains only world codes and kingdom names. No new bindings or deployment migrations are required.
