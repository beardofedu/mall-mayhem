# Mall Mayhem

**Big deals. Bigger drama.** An original neon 80s/90s mall shopping race,
built with Phaser, TypeScript, and Vite for GitHub Pages.

## Play

Choose **2–4 shoppers**, with any mix of local hot-seat humans and Easy,
Medium, or Hard AI. Defaults to one human and three Medium AI opponents.
The first shopper to buy all six items on their randomized list wins.
Aim for a 10–15 minute session; actual length depends on decisions and luck.

Each store has three themed products, with a matching illustrated shopping-list
icon. One product per store is picked when a race starts and stays the same for
all shoppers until that race ends. **New race** changes every store's product
from the previous race, not just the stores on your list. A fresh page load
randomizes the products without retaining the previous race. Store prices and
discount rules are unchanged.

1. Start with **$200 cash** and a Cash Flash ATM card.
2. Spin **1–6**, then choose a stop reachable in up to that many steps.
   Staying put is allowed. Only the final stop triggers an action.
3. Use the **Escalator** or **Elevator** to cross between floors for one step.
4. Buy an outstanding list item with cash. Buying ends your turn.
5. Visit an ATM for **$100 per visit**, repeatable without debt or a limit.
   Withdrawing ends your turn. Bank closures temporarily block withdrawals.
6. Land on **?** for a mall moment: sales, clearance, bank opening/closure,
   express moves, lost cash, store closure, or a position swap.

Sales take 30% off a store for two rounds. Clearance takes 50% off its next
purchase, expiring after two rounds if unused. Discounts do not stack; use the
best offer, rounded to the nearest dollar. Store/bank closures last one round.
A round is one turn per shopper; counters show remaining individual turns.
Express moves and swaps do not trigger extra landing actions. Lost cash never
takes your balance below zero. No return to parking is required to win.

### Controls and accessibility

- Select a highlighted board stop, then confirm **Go to this stop**.
- The top-down mall map shows each floor as a loop: follow the connecting
  paths and circular walkway spaces. Reachable stops are outlined in mint;
  their numbers show how many steps they cost. **!** marks an item on your list.
- On a narrow screen, **Choose on the map** jumps from the turn controls to
  the map; selecting a stop returns to the confirmation controls.
- The destination selector offers the same legal moves using keyboard controls.
  A star marks a missing list item.
- The larger map shows **one floor at a time** by default. Switch between
  **Level 1 / Level 2** to explore, or use **Overview** to see both.
  Switching the view does not move your shopper or spend movement.
- The map follows the active shopper at turn changes and floor crossings.
  Selecting a destination from the dropdown reveals its floor automatically.
  Drag to pan, use **+ / −** or the mouse wheel to zoom, and click a floor
  button again to refit it.
- **How to play** opens the rules. **New race** asks before discarding progress.
- DJ Dayglow's announcements always appear as text. **Voice on** opts into
  your browser's Web Speech voice. Voice support varies; text-only play is
  fully supported. No external speech service or real-person voice imitation.
- **Mall radio** starts with each race and plays original synth-pop generated
  live with the Web Audio API (no music files). The equalizer reacts to the
  actual audio. When a shopper draws a mall moment card or wins, DJ Dayglow cuts
  in: the music ducks, an air horn blasts, and an over-the-top hype line is
  shown and spoken, then the music comes back. AI turns pause until the break
  ends. Use **Radio on/off** in the DJ panel; the choice is remembered.

Easy AI picks among useful moves. Medium plans affordable routes and ATM visits.
Hard adds short lookahead and expiring-offer priorities. All use identical
cash, movement, purchase rules, and random odds. All-AI spectator races work too.

## Develop

Requires Node.js 22+ and npm.

```sh
npm ci
npm run dev
```

Open the displayed URL at `/mall-mayhem/`.

```sh
npm test                          # rules, events, and fixed-seed AI races
npm run build                     # strict TypeScript + production bundle
npx playwright install chromium   # one-time browser setup
npm run test:browser               # desktop + mobile browser smoke checks
npm run preview                   # serve the production bundle
```

`src/game/` contains the pure rules, board graph, and AI. All human and AI
actions pass through the same validated state transition function.
`src/scenes/` renders the board in Phaser; `src/main.ts` provides accessible
DOM controls and the turn scheduler. `src/audio/` isolates Web Speech.

## GitHub Pages

The workflow in `.github/workflows/pages.yml` checks pull requests and deploys
successful `main` builds using the official Pages artifact flow.
In repository **Settings → Pages**, select **GitHub Actions** as the source.
After the implementation is merged to `main` and its deployment succeeds, the
project site is served at `https://beardofedu.github.io/mall-mayhem/`.
That address is the deployment target, not a claim that deployment is live.
Vite's base is `/mall-mayhem/`; change it if hosting at a different path.

## Art and originality

Mall Mayhem has original stores, item names, layout, announcer writing, and
branding. It is inspired by the shopping-race genre and is not affiliated with
or endorsed by the creators or publishers of Mall Madness. It contains no
Hasbro or Milton Bradley logos, game art, or other supplied assets.

`public/assets/neon-mall.png` was generated with Copilot image generation for
this game and appears in the welcome screen.
The art prompt requested an original isometric two-floor neon 80s/90s mall
diorama with boutique storefronts, colorful awnings, palms, a fountain,
escalators, magenta/cyan lighting, and a midnight background, with **no text,
logos, real brands, or recognizable existing board layout**.

`public/assets/mall-places.webp` is an optimized, original Copilot-generated
art atlas: twelve individually themed shop interiors plus ATM, event kiosk,
escalator, and elevator illustrations. Its sixteen 320 × 240 frames are arranged
in four columns, in the order mapped by `placeArtFrames` in `MallScene.ts`.
The prompt requested colorful overhead cartoon mall art with distinctive
merchandise, no brands, and no text. Phaser draws the floor, mosaic walkway
markers, readable labels, prices, selection highlights, and shopper tokens
separately, so the illustrations never determine movement or tap targets.

`public/assets/shopping-items.webp` is a second original Copilot-generated atlas
with 36 item illustrations in a six-column grid of 192 × 192 frames. The
`artFrame` on each store's catalog item selects its matching graphic. Shopping
list icons are decorative; product names, prices, and bought indicators remain
separate accessible text.

UI fonts are DM Sans and Outfit, loaded from Google Fonts when available,
with local sans-serif fallbacks. The game has no backend, accounts, real-money
transactions, saved games, or online multiplayer. Refreshing clears the race.
