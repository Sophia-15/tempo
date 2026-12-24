# Tempo — design implementation spec

24 December 2026

Open [the page reference](tempo-assets/Chess%20site%20design.html) and choose a screen and viewport. **Actual size** displays the capture at one CSS pixel per image pixel. The viewer works offline. Its controls change the reference image. To play, train or test interactions, open the React app.

The reference follows the current English interface in the Light theme with the Wood board. Desktop uses a 1440 × 1000 viewport and mobile uses 390 × 844. Full-page captures extend below the fold. Names, games, puzzle selections and profile statistics are examples. For other states, use the live components in `frontend/src`.

## Page inventory

| Area | Routes and captured states |
| --- | --- |
| Entry | Welcome and Home at `/` |
| Play | Setup and active game at `/play`, opponent roster at `/characters` |
| Review | Game list at `/review`, summary and move review at `/review/:gameId` |
| Puzzles | Hub at `/puzzles` and daily, rated, rush, custom and own modes |
| Learn | `/learn/openings`, `/learn/tactics`, `/learn/endgames`, `/learn/analysis` |
| Player | `/progress`, `/settings`, `/players`, `/u/:username` |

## Layout and components

The app uses Vite, React, TypeScript, React Router and Tailwind. Shared controls live in `components/ui.tsx`. Use `styles/tokens.css` for colors and typography, `styles/app.css` for layout and component rules, and `styles/comic.css` for Comic overrides.

| Element | Default appearance |
| --- | --- |
| Shell | At 900 px and above, a sticky 240 px sidebar and 48 px vertical, 56 px horizontal page padding. Below 900 px, a menu button and 24 px vertical, 16 px horizontal padding. The standard page caps at 1176 px. |
| Typography | Figtree 600 at 17 px and 1.45 line height for body copy. Bricolage Grotesque 800 for headings, 36–48 px for page titles and 26 px for secondary headings. DM Mono for monospaced text. Ratings use tabular Figtree digits. |
| Surfaces | Paper #F6F0E6, ink #221C18, white cards, border #EADFCF. The corner scale runs 4, 6, 8 and 12 px. Standard cards have 24 px padding, a 2 px border and 12 px corners. |
| Actions | Primary buttons have a 60 px minimum height, 10 px corners and a 6 px bottom shadow. Small primary and secondary buttons are at least 52 px tall. Option buttons use 8 px corners and a 48 px minimum height. Compact board layouts override these sizes. |
| Board | The square grid uses 4 px corners by default. Pieces fill the square. Board layouts can extend to the edges on mobile. The default light and dark squares are #F1DFC0 and #B98A5E. |
| Speech | Bubbles have 14 px vertical and 18 px horizontal padding. The upper left corner is 2 px and the other corners are 12 px. |

Settings offer System, Light, Dark, Midnight and Comic, with independent Wood, Green, Ocean, Slate, Lilac, Coral and Comic boards. The interface supports English and Portuguese.

## Artwork and regeneration

The kit includes the app’s CSS source files in `tempo-assets/styles` for inspection alongside the captures. It contains nine 420 × 420 portraits, six Tico SVGs and twelve 512 × 512 Pares pieces. The static pieces combine the HD bodies with resting faces. Use `PieceArt` in the app for blinking, reactions and the option to hide faces. The original artwork lives in `frontend/public` and face geometry in `frontend/src/lib/pieceFace.ts`.

With Node 22.18+ and frontend dependencies installed, run `npx playwright install chromium` in `frontend`. Start the local API and Vite with `make dev-back` and `make dev-front` in separate terminals. From the repository root run `node frontend/scripts/build-design.mjs`. The script uses fresh browser contexts, a local example game and sample API responses. The original root HTML stays intact.

<details>
<summary>Archived December 11 planning brief · superseded by the current reference above</summary>

# Tempo — design implementation spec

Dec 11, 2026 · @sophia

## How to use this spec

Tempo is a personal chess training site: play friendly characters, review your games with a coach, solve puzzles and learn openings. Give this whole document to Claude along with the asset files (`tempo-assets.zip`), then ask it to build one milestone at a time (last section). The design canvas "Chess site design" is the visual reference; when this text and the canvas disagree, this text wins.

**Product principles**

- **Personal, not social.** No feeds, friends, leagues, chat between players or leaderboards. Everything on screen is about the player's own games and growth.
- **Calm and focused.** Each screen has one main action. Prefer fewer, larger cards over many small widgets. When in doubt, remove.
- **Friendly characters.** Tico (a chess clock) is the brand mascot and host. Eight animal characters are the opponents, one per level. Otto the owl is the coach. Characters talk in short speech bubbles, never in long paragraphs.
- **Warm and colourful, light theme.** Cream paper background, white cards, a few bright accents. No dark mode in v1.
- **Big, readable text.** Body text 16–18 px, buttons at least 48 px tall.
- **English UI** for v1. Keep all copy in a single strings file so Portuguese can be added later.

## Tech stack and structure

Use this stack unless there is a strong reason not to. It keeps the chess logic in proven libraries and the UI in plain React components.

| Concern | Choice | Notes |
| --- | --- | --- |
| App framework | Next.js (App Router) + TypeScript | One route per screen |
| Styling | CSS variables for tokens + Tailwind or CSS modules | Tokens in one `tokens.css` file |
| Chess rules | `chess.js` | Legal moves, SAN, FEN, PGN, check and mate detection |
| Engine | Stockfish (WebAssembly build) in a Web Worker | Bots, evaluation bar, review, hints |
| Board UI | Own `<Board>` component (spec below) | Do not use a third-party board skin; the pieces are custom SVGs |
| State | React state + a small store (Zustand) | Current game, settings |
| Storage | Local first (IndexedDB via `idb`), optional Supabase later | Games, puzzle attempts, progress |
| Puzzles data | Lichess puzzle database (CC0), filtered to a few thousand | Has rating and themes per puzzle |
| Fonts | Google Fonts: Bricolage Grotesque, Figtree, DM Mono |  |

**Folder layout**

```
app/
  page.tsx                 Home
  play/page.tsx            Play (setup + game)
  review/[gameId]/page.tsx Game review
  puzzles/page.tsx         Puzzles hub
  puzzles/[mode]/page.tsx  Solving screen (rated, daily, rush, custom)
  learn/page.tsx           Lessons, courses, train tools
  learn/openings/page.tsx  Repertoire
  learn/scenarios/page.tsx Scenarios
  characters/page.tsx      Characters
  progress/page.tsx        Progress
components/   Board, Sidebar, MoveList, CoachBubble, EvalBar, EvalGraph, ui/*
lib/          engine.ts, classify.ts, bots.ts, rating.ts, points.ts, storage.ts
content/      characters.ts, courses.ts, scenarios.ts, openings.ts, strings.en.ts
public/       pieces/*.svg, characters/*.svg, tico/*.svg
```

## Design tokens

Put these in `tokens.css` as CSS variables and never hard-code other colours. Each main section has its own colour and a pale tint of it for card backgrounds.

```css
:root {
  /* surfaces */
  --paper: #F6F0E6;      /* page background */
  --card: #FFFFFF;
  --card-soft: #FBF7F1;  /* rows inside cards */
  --line: #EADFCF;       /* 2px borders */
  /* text */
  --ink: #221C18;
  --ink-2: #4A4039;
  --muted: #6B5F56;      /* min. contrast text colour */
  /* accents + tints */
  --coral: #E5553B;  --coral-btn: #D8452B; --coral-shadow: #A93119; --coral-tint: #FFE4DC;   /* Play */
  --sun: #F6B93B;    --sun-shadow: #C98B12; --sun-tint: #FFF0C2;                            /* Puzzles */
  --cobalt: #3559D6; --cobalt-shadow: #223E9E; --cobalt-tint: #DDE8FF;                      /* Learn, Review */
  --berry: #C93F79;  --berry-shadow: #8E2353; --berry-tint: #FBDDEA;                        /* Scenarios */
  --teal: #1BAFA6;   --teal-tint: #D4F2EE;
  --violet: #7B5CD6; --violet-tint: #EDE3FF;
  --good: #5BAE4C;   --good-tint: #E3F3DC;
  --bad: #D93A3A;    --bad-tint: #FDDCDC;
  /* board */
  --sq-light: #F1DFC0; --sq-dark: #B98A5E; --board-frame: #8E6440;
  --sq-last-light: #F7E27A; --sq-last-dark: #DDB948;
  --arrow-best: #5BAE4C; --arrow-hint: #F08A24;
  /* shape */
  --r-sm: 12px; --r-md: 16px; --r-lg: 24px; --r-xl: 32px;
  --font-display: 'Bricolage Grotesque', sans-serif;
  --font-body: 'Figtree', system-ui, sans-serif;
  --font-mono: 'DM Mono', monospace;
}
```

**Type scale**

| Use | Font | Size / weight |
| --- | --- | --- |
| Page title (h1) | Display | 44–48 px / 800, letter-spacing −0.03em |
| Card title (h2) | Display | 22–30 px / 800 |
| Big number (rating, accuracy) | Display | 44–64 px / 800 |
| Body, coach bubbles | Body | 16–18 px / 600, line-height 1.45 |
| Small labels | Body | 14–15 px / 700–800 |
| Moves, ratings, evals | Mono | 16–18 px / 500 |

**Components feel**

- Cards: white, 2 px `--line` border, radius 28–32 px, padding 22–32 px. Tinted cards (section colour tint) have no border.
- Primary buttons: solid section colour, white text, 56–68 px tall, radius 18–22 px, with a hard 5–6 px bottom shadow in the darker shade (`box-shadow: 0 6px 0 var(--coral-shadow)`). On press, translate down 4 px and shrink the shadow.
- Secondary buttons: white with 2 px `--line` border, ink text. Pills: radius 999 px, selected = ink background, white text.
- Speech bubbles: radius `4px 20px 20px 20px` (pointy corner towards the avatar), tinted background.
- Motion: 200–300 ms ease for colour and background; 600 ms `cubic-bezier(.2,.8,.2,1)` for the eval bar; pieces slide 150 ms when a move is played. Respect `prefers-reduced-motion`.

## Assets and characters

All artwork is SVG and ships in `tempo-assets.zip`. Copy it into `public/` as is.

- `pieces/` — 12 files named `wK wQ wR wB wN wP bK bQ bR bB bN bP .svg` (100×100 viewBox). Render each as an `<img>` filling 96% of its square.
- `characters/` — 9 round avatars (120×120, background colour baked in): `pip mo biscuit juniper rosa bruno sable sage otto .svg`.
- `tico/` — the mascot: `tico.svg` (default), `tico-cheer.svg`, `tico-think.svg`, `tico-oops.svg`, `tico-time.svg`, plus `tico-icon.svg` (app icon on a sunflower tile; use it as the favicon too).

**Logo.** Tico image followed by the word "tempo" in Bricolage Grotesque 800, lower case, letter-spacing −0.05em, ink colour. Tico's height is about 1.5× the cap height of the word.

**When Tico appears (mood → moment)**

| Mood | File | Use for |
| --- | --- | --- |
| Hi! | tico.svg | Home greeting, side menu logo, puzzle trail position |
| Yes! | tico-cheer.svg | Puzzle solved, brilliant move, streak kept |
| Hmm… | tico-think.svg | Hints, "focus next" suggestions |
| Oops! | tico-oops.svg | Blunder, time running out, empty states |
| Tick-tock | tico-time.svg | Clocks, Puzzle Rush, streak reminders |

**Characters** (opponents, one per level; keep this data in `content/characters.ts`)

| id | Name | Rating | Level | Tint / ink | Catchphrase | How the bot plays |
| --- | --- | --- | --- | --- | --- | --- |
| pip | Pip the Chick | 250 | New to chess | #D7EEF8 / #2B7FA3 | "I just learned how the horsey moves!" | Mostly random legal moves, captures when possible |
| mo | Mo the Frog | 400 | Beginner | #FFEBC6 / #A86A00 | "Ooh, a free pawn? Ribbit!" | Grabs any hanging material, even poisoned |
| biscuit | Biscuit the Pug | 600 | Novice | #DDE8FF / #2340A8 | "My queen goes everywhere with me." | Early queen sorties, chases the king |
| juniper | Juniper the Fox | 900 | Intermediate | #EDE3FF / #6A3FB5 | "Go on, take it. I dare you." | Prefers known opening traps and forks |
| rosa | Rosa the Cat | 1200 | Intermediate II | #FFDDE5 / #B0305F | "Patience, darling. Your weaknesses will wait." | Positional, few blunders |
| bruno | Bruno the Bear | 1600 | Advanced | #FFF0C2 / #8A5A00 | "Pawns forward. Kings out. Let's go!" | Aggressive, sacrifices for attack |
| sable | Sable the Raven | 2000 | Expert | #D4F2EE / #16786F | "Ah, move fourteen. I know this one." | Deep opening book, solid |
| sage | Sage the Tortoise | 2400 | Master | #F6E2D2 / #9A4E1C | "Slow and steady wins the endgame." | Strong, steers into endgames |
| otto | Otto the Owl | Coach | — | #FFDCC2 / #A93119 | — | Not a bot. Explains moves in Review, Learn and Scenarios |

## Shared components

Build these first; every screen is made of them.

**AppShell + Sidebar.** A row with a 264 px white side menu (2 px right border) and the content area (max 1176 px wide, padding 48/56 px). Below 900 px wide the menu becomes a top bar with a menu button.

- Menu top: logo (Tico 52 px + "tempo" 32 px).
- Five items, 52 px tall, icon + label: **Home, Play, Puzzles, Learn, Progress**. The active item has an ink background and white text.
- The active section shows its sub-links underneath, indented with a 2 px left line: Play → Play a character, Characters, Game review. Learn → Lessons, Openings, Scenarios. Puzzles, Home and Progress have none.
- Bottom: the player's avatar (initial on cobalt) and name, linking to Progress.

**Board** (`<Board>`), the most important component.

| Prop | Type | Behaviour |
| --- | --- | --- |
| `fen` | string | Position to draw |
| `orientation` | 'white' \| 'black' | Flip the board (Repertoire as Black) |
| `lastMove` | `{from,to}` | Both squares tinted yellow (`--sq-last-*`) |
| `selected` | square | Tinted yellow; show legal-move dots for it |
| `dots` | square\[\] | Empty square: centred dot 3.6% of board width. Occupied: ring |
| `arrows` | `{from,to,color}[]` | Thick arrow with head, 85% opacity (best = green, hint = orange) |
| `badge` | `{square, kind}` | Move-rating icon in the top-right corner of the square (see classification) |
| `check` | square | Red radial glow behind the king |
| `mate` | square | Check glow **plus a red "#" badge** on the mated king |
| `interactive` | boolean | Drag and click-to-move, promotion picker, premove off |
| `onMove` | (move) => void | Called with a legal move |

Draw it as an 8×8 CSS grid with `aspect-ratio: 1`, radius 2.4% of width, a 0.6% `--board-frame` ring and a soft shadow. Coordinates sit inside the edge squares (rank top-left of the a-file, file bottom-right of rank 1), 2.1% of the width, in the opposite square colour. Size everything with container-query units (`cqw`) so the board scales cleanly from 150 px thumbnails to 700 px.

**Other shared pieces**

- `PlayerBar`: avatar (52 px circle), name, rating in mono, optional clock box on the right (white box for the opponent, ink box for the player).
- `EvalBar`: 14 px vertical bar beside the board, white share = White's winning chance, animated.
- `EvalGraph`: 76 px tall area chart, white area above a dark background, a coral line at the current move.
- `MoveList`: rows of move number + white + black in mono 17–18 px; optional rating icon before each move; the active move has a coral-tint pill.
- `CoachBubble`: avatar 48–56 px + bubble. Variants: plain tint, or a header line with a rating icon, a title ("Nxe5 is brilliant") and an eval chip.
- `CharacterAvatar`, `Pill`, `PrimaryButton`, `SecondaryButton`, `Card`, `TintCard`, `ProgressBar` (10 px, rounded).

## Move ratings and engine rules

Every move in Review gets one rating from the table below, computed in `lib/classify.ts` from Stockfish evaluations before and after the move.

**Win chance.** Convert a centipawn score (from the mover's side) to a win chance with:

```latex
W(cp) = 50 + 50 \cdot \left( \frac{2}{1 + e^{-0.00368208 \cdot cp}} - 1 \right)
```

Mate scores count as ±1000 cp. **Loss** = W(best move) − W(played move), in percentage points.

| Rating | Icon | Colour | Rule |
| --- | --- | --- | --- |
| Book | ≡ | #B48A5C | Position after the move is in the opening book (first 12 moves, ECO data) |
| Forced | → | #9A8E84 | Only legal move |
| Brilliant | !! | #1BAFA6 | Best or loss ≤ 2, the move gives up material (net ≥ 2 pawns by static exchange), and W after it ≥ 50 |
| Great | ! | #3D7BE8 | Best, and the second-best move is ≥ 10 points worse (the only good move) |
| Best | ★ | #5BAE4C | Engine's top move |
| Excellent | ✓ | #8DB33C | Loss ≤ 2 |
| Good | ✓ | #8FA694 | Loss ≤ 5 |
| Inaccuracy | ?! | #F2C14E (ink text) | Loss ≤ 10 |
| Mistake | ? | #EE8333 | Loss ≤ 20 |
| Miss | × | #E8604E | Opponent's last move was a mistake or blunder, the best reply was winning (W ≥ 80) and the played move lets it go (W < 65) |
| Blunder | ?? | #D93A3A | Loss > 20 |

Check the rules top to bottom and take the first that fits. Show the icon in a circle on the board (top-right corner of the destination square), in the move list and in the coach bubble. Checkmate moves keep their SAN `#` and the mated king gets the red "#" badge on the board.

**Accuracy per game.** For each move: `acc = 103.1668 × e^(−0.04354 × loss) − 3.1669`, clamped to 0–100. Game accuracy = the average for that player, shown with one decimal (91.6).

**Analysis depth.** Review: depth 16, MultiPV 2. Live eval bar: depth 12. Hints: depth 14. Run Stockfish in a Web Worker and cache results by FEN.

**Bots.** Each character picks a move from Stockfish's MultiPV list with controlled mistakes:

| Character | Depth | MultiPV pool | Blunder chance | Personality bias |
| --- | --- | --- | --- | --- |
| Pip 250 | 1 | 8 | 40% random legal move | Prefers captures |
| Mo 400 | 2 | 6 | 25% | +200 cp bonus to captures |
| Biscuit 600 | 3 | 5 | 15% | Early queen moves +80 cp |
| Juniper 900 | 5 | 4 | 8% | Plays from a list of trap lines when possible |
| Rosa 1200 | 8 | 3 | 4% | Quiet moves +30 cp |
| Bruno 1600 | 10 | 3 | 2% | Checks and pawn storms +40 cp |
| Sable 2000 | 14 | 2 | 0.5% | Long opening book |
| Sage 2400 | 18 | 1 | 0% | Trades pieces when ahead |

Pick among the pool with a softmax over adjusted scores; a "blunder" picks uniformly from the bottom half of legal moves. Bots wait 0.6–2 s before moving so it feels human.

**Character and coach chat.** Short template lines picked by situation (start, capture, check, player blunder, player brilliant, bot losing, game end), written in each character's voice in `content/characters.ts`. Otto's lines in Review come from the move rating plus the best move, e.g. "{move} is a blunder. {best} was the way to keep the game." An LLM can rewrite these later; templates come first.

## Screens

Each screen below lists its layout top to bottom and what every control does. All screens use the AppShell.

### Home (`/`)

1. Greeting row: Tico (120 px) + "Good evening, {name}" (h1, by time of day) + one line "Day {streak} in a row. A game, a puzzle, or a lesson?"
2. Three equal cards in a row (stack on mobile):
   - **Play** (coral): recommended character avatar, name, one line why. Button "Play" → Play screen with that character selected. Recommend the lowest character rated above the player's rapid rating.
   - **Daily puzzle** (sun tint): 150 px board thumbnail, title ("White mates in 1"), button "Solve" → daily puzzle.
   - **Keep learning** (cobalt tint): Otto, next lesson title, progress bar, button "Continue".
3. One wide row: "Your last game: you beat {opponent}", accuracy and best rating, button "Review it".

Nothing else on Home. No stats grids, lists of games or leagues.

### Play (`/play`)

Two columns: board column (max 700 px) and a panel (380–470 px). Board column = opponent PlayerBar, EvalBar + Board, player PlayerBar.

**Setup state** (panel):

- Title "Who do you want to play?"
- 4×2 grid of the 8 character avatars with their rating; the selected one gets its tint background and a 3 px ink-colour border.
- Featured card for the selected character: big avatar, name, level · rating, catchphrase.
- Time pills: Casual (no clock), 10 min, 5 min, 3 min.
- Play as: White / Random / Black (with a king or pawn icon).
- Primary button "Play {name}" → game state.

**Game state** (panel):

- Header "vs {name}", opening name chip (sun tint, updated from ECO as moves are played), "New game" button.
- Character chat: bubbles in the character's tint, newest at the bottom, at most 3 visible.
- MoveList (newest move highlighted).
- Three buttons: Resign (secondary), **Hint** (sun primary: shows an orange arrow for the best move and a coach line), Undo (secondary, takes back one full move, only in Casual).
- Game end: modal card with result, Tico mood, "Review game" (primary) and "Play again".

### Game review (`/review/[gameId]`)

Same two-column layout. The coach is Otto.

- **Summary state:** Otto bubble with a one-line story of the game; two accuracy cards (player on cobalt tint, opponent on soft white); a table of move-rating counts per player (Brilliant, Great, Best, Book, Mistake, Blunder; zero counts greyed out); primary button "Start review" (cobalt). The board shows the final position (with the "#" badge if it was mate).
- **Step state:** walk through the key moments only (book moves skipped; moments = every move rated Brilliant, Great, Inaccuracy, Mistake, Miss or Blunder, plus the last move). For each: board at that position with the badge, coach bubble tinted by rating (title, eval chip, 1–2 sentence explanation), buttons "Show best" (green arrow toggle) and "Next" (primary; "Finish" on the last), MoveList with icons and the current move highlighted, EvalGraph with a marker, and four nav buttons (summary, previous, next, last). Arrow keys move through moments.

### Puzzles (`/puzzles`)

1. Main card: Tico thinking, rating (64 px) + "puzzle rating · {pct}% solved", difficulty pills (Standard, Hard, Extra hard, Random), big "Start" button → rated solving screen.
2. Three mode cards: **Daily** (one puzzle a day, same for everyone), **Rush** (solve as many as possible; 3 min, 5 min or Survival; three misses end it), **Custom** (pick themes and rating range, no rating change, option "only puzzles I got wrong").
3. Points trail: "{tier} · level {n}", points total, a row of 10 circles (the current block of levels): done = sun fill, current = Tico inside a coral ring, future = pale.
4. "Focus next" card (coral tint): weakest theme with its % and the best theme for contrast, button "Practise {theme}" → Custom with that theme.

**Solving screen:** board + panel with Otto's one-line goal ("White to move: find the mate"), timer (rated only), Hint button (shows the piece to move, then the arrow; any hint marks the puzzle as "with help"), result state with Tico cheer or oops, rating change (+12 / −8) and points earned, "Next puzzle".

### Learn (`/learn`)

1. Cobalt hero card: Otto + "Your path with Coach Otto", four step cards in a row (Learn to play, Beginner, Intermediate, Advanced) with progress bars; locked steps are translucent.
2. **Courses:** filter pills (All, Openings, Strategy, Tactics, Endgames); grid of course cards (topic chip, minutes, title, teacher avatar + "with {name} · {level}"). Each course is taught by a character.
3. **Train:** four tool cards: Scenarios, Endgames (play key endings vs. the engine), Analysis board (paste PGN/FEN, set up positions), Openings (→ Repertoire).

A lesson page = Otto bubble + interactive board + "Check" step at the end (one puzzle). Ten-minute courses are a sequence of such pages.

### Repertoire (`/learn/openings`)

Two states, never both at once.

- **List:** title "Your openings", line "3 lines are due today", filter pills (All, White, Black), "Add opening". Grid of opening cards, each with a tint, a board thumbnail of the key position (flipped for Black), name, side chip, progress bar with %.
- **Detail:** "← All openings" button; board (flipped for Black) on the left; on the right a tint card (Play as {side}, name, "{n} lines · you know {pct}%") and a "Pick a line" list. Each line shows only its name and a status dot (red = not learned, yellow = learning, green = known); the selected line expands to show its moves and updates the board. First option: "Mix all lines". Primary button "Start training" (sun).
- **Training:** the player makes their side's moves; wrong move = shake + show the right one; each line is scheduled with spaced repetition (see Progress systems).

### Scenarios (`/learn/scenarios`)

Three columns: set list (Opening traps, Tactics, Checkmates, Endgames, Defence, each with a piece icon and "{solved}/{total} solved"), board, and the scenario panel: berry tint card (category chip, level chip, title, 1–2 sentence story, goal line "Checkmate in 1"), Otto bubble that changes with state, buttons Reset / Hint (select the piece, show its legal dots) / Best (orange arrow), and the result row ("6. Nd6#", "Checkmate!") plus a link to the next scenario.

### Characters (`/characters`)

Title "Meet your opponents". Two banners: Tico (sun, "Your host") and Otto (coral, "Your coach", button "Review a game"). Then a grid of 8 character cards: avatar, rating chip in their tint, name, level, catchphrase bubble, one-line play style. Clicking a card opens Play with that character selected.

### Progress (`/progress`)

1. Three tint tiles: Rapid rating (+ change this month), Puzzle rating (+ best ever), Streak (+ games played).
2. Rapid rating line chart for the last 3 months, with won / drawn / lost totals.
3. Awards card with two tabs: Achievements and Openings played; a grid of round badges with a short label.

No leagues, friends or rankings against other players.

## Data model

One local player profile in v1. Store everything in IndexedDB; keep these TypeScript types in `lib/types.ts` so a backend can be added later without changes to the UI.

```ts
type MoveRating = 'book'|'forced'|'brilliant'|'great'|'best'|'excellent'|'good'|'inaccuracy'|'mistake'|'miss'|'blunder';

interface Player { id: string; name: string; createdAt: string;
  rapid: Rating; puzzle: Rating; streak: { current: number; best: number; lastDay: string };
  puzzlePoints: number; settings: { difficulty: 'standard'|'hard'|'extra'|'random'; sound: boolean } }
interface Rating { value: number; rd: number; vol: number; history: { date: string; value: number }[] }

interface Character { id: string; name: string; rating: number; level: string;
  tint: string; ink: string; avatar: string; quote: string; style: string;
  bot: { depth: number; pool: number; blunder: number; bias: string }; lines: Record<string, string[]> }

interface Game { id: string; opponentId: string; playerColor: 'w'|'b'; timeControl: string|null;
  pgn: string; result: '1-0'|'0-1'|'1/2-1/2'; endReason: 'mate'|'resign'|'time'|'stalemate'|'draw';
  opening?: { eco: string; name: string }; playedAt: string;
  review?: { moves: { san: string; fen: string; evalCp: number; best: string; rating: MoveRating }[];
             accuracy: { w: number; b: number } } }

interface Puzzle { id: string; fen: string; moves: string[]; rating: number; themes: string[] }
interface PuzzleAttempt { puzzleId: string; mode: 'rated'|'daily'|'rush'|'custom';
  solved: boolean; usedHint: boolean; seconds: number; ratingDelta: number; points: number; at: string }

interface Opening { id: string; name: string; side: 'w'|'b'; keyFen: string; lines: Line[] }
interface Line { id: string; name: string; moves: string[];   // SAN from move 1
  srs: { box: 0|1|2|3|4|5; due: string; lastResult?: 'pass'|'fail' } }

interface Course { id: string; title: string; topic: 'Openings'|'Strategy'|'Tactics'|'Endgames';
  minutes: number; teacherId: string; level: string; pages: LessonPage[] }
interface LessonPage { text: string; fen: string; task?: { moves: string[] } }
interface Scenario { id: string; set: string; title: string; story: string; goal: string;
  fen: string; solution: string[]; level: string }
interface Award { id: string; kind: 'achievement'|'opening'; label: string; mark: string; earnedAt?: string }
```

## Progress systems

There are four, kept separate: ratings measure skill, points reward effort, the streak rewards habit, awards mark milestones.

**Ratings (rapid and puzzle).** Glicko-2 in `lib/rating.ts`, starting at 800 (rapid) and 1000 (puzzle), RD 350. A game against a character uses the character's rating with RD 50. A puzzle uses its own rating. Difficulty setting picks puzzles at player rating +0 (Standard), +200 (Hard), +400 (Extra hard) or random within ±600. Daily, Rush and Custom never change the rating. A puzzle solved with a hint counts as a fail for rating.

**Puzzle Points and tiers.** Points are XP; they never go down.

- 8 tiers named after timepieces: **Sundial, Hourglass, Pendulum, Cuckoo, Stopwatch, Chronograph, Grandfather, Atomic.** 20 levels each.
- Points to finish level n of tier t: `100 × (1 + 0.15 × (n − 1)) × (1 + 0.5 × t)`, with t from 0.
- Points per solved puzzle: 15 (Standard) / 20 (Hard) / 26 (Extra hard), plus 2 per tier. Failed = 0. Hint used = 1 point per correct move.
- Bonuses: +20 for the 3rd puzzle of the day, +5 × (streak in a row − 1) up to +25, +50 for a new hardest puzzle, +100 at milestones (100, 200, 500, 1000 solved), +5 if solved in under 10 s.
- The trail on the Puzzles screen shows the 10-level block the player is in. Reaching level 20 of Atomic unlocks a new set of puzzles (call it a "new season") and restarts at Sundial with a gold Tico frame.

**Streak.** A day counts when the player finishes one game, three puzzles or one lesson. Show the number on Home and in Progress; Tico (tick-tock mood) reminds the player in the evening if today is not done yet. One free "freeze" per week keeps the streak if a day is missed.

**Opening training (spaced repetition).** Leitner boxes per line: a pass moves the line up one box, a fail sends it to box 0. Next review after 0, 1, 3, 7, 16, 35 days for boxes 0–5. A line counts as "known" (green dot) at box 3+, "learning" (yellow) at box 1–2, "not learned" (red) at box 0. Opening % = share of its lines that are known. "Due today" = lines whose due date has passed.

**Awards.** Earned once, shown in Progress.

- Achievements: first win, first checkmate, first brilliant move, 10/50/100 wins, puzzle rating 1000/1300/1600, 7/17/30/100-day streak, beat each character.
- Openings played: one badge per opening family the player has played at least 3 times (Italian, Spanish, Queen's Gambit, Caro-Kann and so on).

## Out of scope, accessibility, mobile

**Do not build** (on purpose, the site is personal): leagues, trophies, leaderboards, friends, clubs, chat, Puzzle Battle, live online matchmaking, tournaments, Watch / TV / streamers, country passports, public profiles. "Play online" can come later as a separate decision.

**Accessibility**

- Real `<button>` and `<a>` elements; every icon-only button has an `aria-label`.
- Text contrast at least 4.5:1 (use `--muted` #6B5F56 as the lightest text colour on white or paper).
- The board is keyboard playable: arrow keys move a focus ring over squares, Enter picks up and drops a piece. Each piece `<img>` has alt text ("White knight").
- Move ratings are never told by colour alone: the icon symbol (!!, ?, ??) is always shown.
- Respect `prefers-reduced-motion` (no piece slides, no bar animations).

**Mobile (under 900 px)**

- Side menu becomes a top bar: Tico logo + menu button opening a sheet with the five items.
- Two-column screens stack: board first, full width, then the panel.
- Card grids collapse to one column; the 4×2 character picker becomes a horizontal scroll row.
- Buttons stay at least 48 px tall.

## Build order

Ask Claude for one milestone at a time and check it in the browser before moving on. Each one ends with something you can click.

- [ ] **1. Foundation.** Next.js project, `tokens.css`, fonts, assets in `public/`, AppShell + Sidebar with the five routes as empty pages. *Done when:* you can click through all menu items.
- [ ] **2. The board.** `<Board>` with pieces, coordinates, last-move tint, legal dots, drag and click moves via `chess.js`, promotion picker, arrows, badges, check glow and the "#" mate badge. *Done when:* you can play both sides of a full game on one board.
- [ ] **3. Engine.** Stockfish worker, `evaluate(fen, depth)`, EvalBar. *Done when:* the bar moves as you play.
- [ ] **4. Play a character.** Characters data, Play setup state, bots with the table settings, PlayerBars, clocks, chat lines, game-end modal, games saved locally. *Done when:* you can beat Pip and lose to Sage.
- [ ] **5. Game review.** `classify.ts`, accuracy, summary state, step-through of key moments, EvalGraph, Show best. *Done when:* a finished game opens a review with the right icons.
- [ ] **6. Home and Characters.** Home cards wired to real data (recommended character, last game), Characters page. *Done when:* Home changes after you play.
- [ ] **7. Puzzles.** Import the puzzle set, solving screen, rated mode with Glicko-2, Daily, Rush, Custom, points, tiers and trail, "Focus next" from theme stats. *Done when:* solving a puzzle updates rating, points and the trail.
- [ ] **8. Openings.** Opening data (start with the Caro-Kann lines from the design), Repertoire list and detail, training mode with spaced repetition. *Done when:* a line you fail shows up as due tomorrow.
- [ ] **9. Learn and Scenarios.** Lesson path, course pages, Scenarios with Hint, Best and result. *Done when:* you can finish the first course and the smothered-mate scenario.
- [ ] **10. Progress and polish.** Streak, awards, Progress page with chart, mobile layout, keyboard play, reduced motion, empty states with Tico. *Done when:* everything works on a phone.

**Prompt to start each milestone:** "Read the Tempo implementation spec. Build milestone {n} only, following the tokens, components and screen descriptions exactly. Tell me what to check when you're done."

</details>
