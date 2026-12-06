# Crown & Conquest

Grow a medieval kingdom into an empire across 900 irregular provinces. Develop markets, farms, and fortifications; raise, split, reinforce, combine, name, and color-code armies. Every army can cross three provinces each season.

## Multiplayer

1. Open **Multiplayer** and create a world with your kingdom name.
2. Select **Invite friends** and share the invitation link. Friends log in, choose a kingdom name, and join through that link.
3. The host starts once **2–4 players** have joined. Each kingdom begins with two contiguous provinces and its own army and resources.
4. Issue orders independently and fight other players or neighboring realms. Select **Ready for next season** after your orders; the season advances once every surviving player is ready. You can cancel ready while waiting.

Worlds save automatically on the server under each player’s login account. Open **My worlds** to resume on any device.

Only the host can start a campaign. New players join in the lobby; existing players can reconnect after the campaign starts. Defeated players spectate. The first kingdom to hold 72 provinces, or the last surviving kingdom, wins.

Single-player campaigns stay separate and save in your browser. **Single-player** returns to your local campaign; **Resume saved kingdom** reconnects your shared world later. Closing the page does not surrender your kingdom, so other players wait for your return before advancing seasons.

## Army colors and combat reports

Use **Color** on an army card to choose its banner color. Multiplayer validates ownership and saves colors with the shared world. New armies receive the lowest unused **Army N** name in that player's roster, independently of other players; existing names and army identities remain intact.

Player cards mark the territory leader and joint leaders. The finished campaign marks its winner. Battle previews show approximate win odds and attacker casualty ranges. Expand **How battles, casualties, and defenses work** in the province panel or field guide for the formulas: attack strength varies by ±15%; terrain multiplies defense, and forts add 30% per level up to 90%. Combat balance is unchanged.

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
- `src/worker.mjs`: authenticated world routing, durable state, revision checks, and retry deduplication. Only centrally verified login accounts can create, join, resume, or command kingdoms.
- `src/topology.json`: compact server map matching `dist/world.js`.
- `tests/`: local game, multiplayer engine, Worker/SQLite, HTTP, and client checks.
- `scripts/generate-world.py`: deterministic map generator (development dependencies: numpy, scipy, shapely).

After regenerating `dist/world.js`, run `node scripts/sync-topology.mjs` so the server uses the same province borders and terrain.

### Multiplayer accounts

Multiplayer requires login. Create a kingdom or join through an invitation link; your worlds save automatically to your account. Use **My worlds** on any device to resume. No private game credentials, recovery codes, or device-based multiplayer identities are available. Single-player remains available without login.

A new **The Battle** campaign is reserved for the verified **thegoodShaurya** account. It is provisioned once when that account next loads its world list. Other accounts cannot create or claim that reserved campaign. Existing campaigns remain stored; no older campaign is overwritten.

### Common platform login

Conquest uses the existing Shaurya's Websites authenticator and shared account widget at `auth.shauryaswebsites.com`, the same login capability used by other platform pages. It has no password, cookie, session-validation, token or login-endpoint implementation. The central authenticator validates once and supplies the stable platform user ID through the private `AuthenticatedGame` service entrypoint. Conquest maps that ID to its existing ownership records and enforces game permissions. The public HTTP API rejects identity headers from browsers. No account or world-data migration is required.

### Established Empires

Choose **Established Empires** in the Mode selector when creating a world. Exactly **3 players** are required. Each receives **300 connected provinces** in one of three pie-shaped sectors meeting near the map center, so every empire borders both rivals on the 900-province map; there are no AI kingdoms. The first player to reach **372 provinces** wins. New empires start with **6 level-one farms, 6 level-one markets, 3 armies of 150 troops, 1,200 gold, and 2,000 provisions**. Settlements are spread through the realm; one army starts at the capital and two on distinct frontier provinces, all with three moves. Provisions use the normal connected-territory supply system. The starting package is saved when the world is created, so existing campaigns and older lobbies retain their original resources; reconnecting never grants it again. The mode and victory target save with the world. Existing worlds, including partially filled lobbies, keep their saved borders, mode and starting conditions.

### Connected food supply (all modes)

Each army draws food only from adjacent, connected provinces belonging to its own country. Provinces hold local food stores; an encircled pocket keeps its own stores and harvest but cannot draw on distant friendly lands or enemy land. Marching and attacks also spend food from the army's connected territory.

At each season's harvest, every pocket pays its province upkeep (2 food per province), then feeds its armies at 1 food per 2 troops, rounded up for the pocket. If it cannot feed everyone, all armies in that pocket lose troops proportionally until the survivors can be fed. Reconnecting friendly territory reconnects supplies. Select an army to see its local supply and next-season starvation warning.

Older saves migrate their existing food reserves across currently owned provinces once; subsequent captures and encirclements keep stores local. The provisions header shows the total across the country, not the amount available to every individual army.

### Starting deployment and locating armies

In any multiplayer lobby, select an army and click an owned province, then **Place selected army here**. Placement costs no food, gold or movement and saves to your account world. Use **Confirm placement** when finished. Grand Strategy requires every player's confirmation before the host can start; the other modes retain the host's normal start control. Placement is unavailable once a campaign begins. Older worlds retain their saved rules and positions.

**Locate** centers the map and shades the army's actual province. The shade follows that army on subsequent updates and clears when you select another province.

### Grand Strategy (advanced multiplayer)

Select **Grand Strategy · Advanced** when creating a multiplayer world. Choose 2–8 players when creating the world. The 900 provinces are divided into connected pie sectors as evenly as possible; for example, five players receive 180 each. The shared victory target is 124% of the largest starting sector, rounded up (224 for five players). Each receives the Established Empires starting economy and three mixed armies: 80 infantry, 40 archers, 20 cavalry and 10 siege crew troops each.

The **Grand Strategy council** provides troop recruitment, four formations, rest, four research branches with ten named levels each, tax policy, unrest and treasury projections, mutually accepted trade agreements and truces, and adjacent wall-breaching sieges. Combat includes morale, fatigue and veteran experience as well as terrain, walls, research and ±15% luck. Food remains local to connected friendly territory. High taxes can cause provinces to rebel. All decisions, ownership checks, resources, treaties, research, combat and deployment are validated and saved by the server.

Expand **Grand Strategy rules and formulas** in the council or field guide for every modifier, price, timing and casualty rule. The client uses the same battle math as the server for forecasts. Classic and Established Empires retain their original combat and economy rules.

### Army naming styles

Use **Army names** beside the army management buttons to choose **Army 1**, **1st Army**, **1st Shock Army**, **1st Reserve Army**, or **1st Guards Army**. The choice updates automatically named armies and applies to future raised or split armies. Custom names set with **Rename** are preserved. Names use the lowest available number within your own roster, with correct ordinal suffixes; IDs, troops and army abilities stay the same. Preferences save with the solo campaign or your multiplayer kingdom, including cross-device multiplayer recovery. Naming styles can be set in the lobby, or while issuing orders during a campaign.

### Imperial research map

Open **Grand Strategy council → Open research map** for the scrollable technology tree. Each of Warfare, Commerce, Logistics and Engineering has **10 named levels**, giving 40 technologies. Select any node to inspect its total benefit, prerequisites, cost and duration; completed, researching, available and locked technologies have distinct states. Solid lines connect each branch; dashed lines show supporting technologies.

Research is sequential with one active project per kingdom. Levels 1–3 take 2 seasons, 4–6 take 3, 7–9 take 4, and level 10 takes 5. Early costs remain 250/500/750 gold; later costs scale to 6,875 gold for level 10. Levels 4, 7 and 10 unlock through supporting branches at levels 2, 4 and 6 respectively: Warfare needs Logistics, Logistics needs Commerce, Commerce needs Engineering, and Engineering needs Warfare.

Warfare grants +8% army power per level, Commerce +10% tax income per level, and Engineering +20% siege garrison damage per level. Logistics preserves the original 10 percentage points per level through level 3, then adds 4 points per level to reach 58% less march/attack food at level 10. Server and client use the same formula and round food costs up, so orders always consume food.

Existing research progress and saved in-progress project timers are retained.

### Grand Strategy player counts

Select **Grand Strategy · Advanced**, then choose **Players** (2–8) before creating the world. The lobby reserves exactly that number of kingdoms; all must join and confirm deployment before the host starts. The player count is saved with the world and cannot change after creation. Existing worlds and partially joined older lobbies retain their original three-player allocation.

| Players | Starting provinces each | Victory target |
| --- | --- | --- |
| 2 | 450 | 558 |
| 3 | 300 | 372 |
| 4 | 225 | 279 |
| 5 | 180 | 224 |
| 6 | 150 | 186 |
| 7 | 128–129 | 160 |
| 8 | 112–113 | 141 |

All 900 provinces are assigned, and no starting territory differs by more than one province. Each realm remains connected and receives the same farms, markets, mixed armies, gold and provisions as other players. Kingdom colors support all eight seats. Classic and Established Empires keep their existing player limits.

### Campaign results

When a multiplayer campaign ends, the winner receives a full-screen crown celebration with animated confetti, congratulations and a synthesized fanfare. Other players receive a gentler animated screen naming the winning kingdom and encouraging another campaign. **View final map** closes the screen; **Play again** opens multiplayer setup without deleting the finished world. Results appear once per campaign visit and can appear again when deliberately resuming a finished world. Reduced-motion preferences disable decorative animations. Browsers may require selecting **Play fanfare** before allowing sound; **Stop sound**, dismissal and leaving the world stop playback.

Border provinces can be reinforced from their province panel: 50 gold adds up to 25 garrison troops, capped at 250. A border touches land owned by another realm or neutral land. Interior garrisons contribute at most 5 defenders; their reserve is retained and returns when the province becomes a border again. Stationed armies always defend at full strength.
