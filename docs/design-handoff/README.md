# Handoff: Common Room Games, theme 3a "Storybook" and suite screens

## Overview
Common Room Games turns WordShift into a suite of short party games for families (ages 4 to grandparents), played in one room across one evening ("game night"). This package holds the chosen visual theme (3a Storybook, with Light and Dark modes) and the screen designs for the first release: WordShift, Odd One Out and Spot the Missing Piece, plus the shared suite shell, Family Journey, family profiles, accounts and error states.

Read with `Common Room Games — Redesign Brief.md`. Where this README and the brief disagree on **visuals**, this README wins. On **behaviour**, the brief wins.

## About the design files
The `.dc.html` files are **design references made in HTML**. They show the intended look and behaviour; they are not production code. Rebuild them in the existing Next.js app (`src/ui-kit/`, `src/games/*/Controller.tsx` and `Tv.tsx`), following the app's patterns. Open any file in a browser, keeping `support.js` beside it. Use the floating "switch to Dark" button to see both modes; the choice is saved in `localStorage['crg-theme']`.

## Fidelity
**High fidelity** for colour, type, radii, borders, shadows, layout and copy. **Placeholders** (see ART_DIRECTION.md) for all pictures, avatars, stickers, award badges, the QR code and sign-in provider logos (striped boxes with a monospace label). Those come from the AI-generated art packs and the official Google and Facebook brand assets.

---

## Design tokens

### Colour
Put these in `globals.css` as CSS variables and in `src/ui-kit/tokens.ts`. Switch modes with `html[data-theme="dark"]`. `tokens.css` and `tokens.ts` in this folder are ready to drop in.

| Token | Light (Picture Book) | Dark (Night Light) | Use |
|---|---|---|---|
| `--bg` | `#F1E8D8` kraft | `#15142E` night | Screen background |
| `--card` | `#FFFCF5` paper | `#25234A` dusk | Cards, inputs, secondary buttons |
| `--ink` | `#2E2420` cocoa | `#F5F3FF` moon | Main text |
| `--muted` | `#6E5E52` | `#A9A4D3` | Secondary text |
| `--faint` | `#8E7D66` | `#8A85B8` | Placeholder text |
| `--line` | `#2E2420` | `#0B0A1A` | 2.5px outlines and solid "block" shadows |
| `--dash` | `#9C8B72` | `#4E4A80` | Dashed borders (empty slots, inputs) |
| `--track` | `#D9CCB5` | `#2E2B5A` | Progress tracks, timer ring track, dividers |
| `--chip` | `#EFE6D6` | `#2F2D58` | Neutral chips |
| `--inverse` | `#2E2420` | `#F5F3FF` | Strong buttons (Join, selected segment) |
| `--on-inverse` | `#FFFCF5` | `#15142E` | Text on inverse |
| `--on-accent` | `#FFFCF5` | `#15142E` | Text on game accents |

**Game accents** (one per game; used for its icon, header, highlight, timer ring and selected state):

| Game | Token | Light | Dark |
|---|---|---|---|
| WordShift | `--a-ws` | `#C8472A` tomato | `#F2805F` |
| Odd One Out | `--a-ooo` | `#3E7A3A` leaf | `#6CC062` |
| Spot the Missing Piece | `--a-spot` | `#E3A72F` mustard | `#F5C04F` |
| Color & Shape Hunt | `--a-hunt` | `#2F6FAE` sky | `#6FA5E0` |
| Finish the Doodle | `--a-doodle` | `#9A3F86` plum | `#D27BC0` |

Rule: text on `--a-spot` is **always** `#2E2420` in both modes; mustard is too light for paper-white text. The mode-independent pastels are avatar fills `#F2B9A5 #B8D2A8 #F3D48E #AFC8E2 #DDB3D2` and badge fills `#F7E3B4` (text `#6B4A0A`) and `#E3F0DE` (text `#2F6A2A`). They also always take `#2E2420` text.

**Picture cards stay cream in both modes.** The inner picture area is `#F3EBDD`/`#EADFCB`, so illustrations always sit on paper.

**TV** is always the dark night theme: background `radial-gradient(90% 70% at 50% 40%, #2A2760 0%, #15142E 70%)`, surfaces `#25234A`, text `#F5F3FF`, muted `#A9A4D3`, and the dark accent values.

**Contrast check still to do.** Before shipping, check every accent-plus-text pair for WCAG AA. The known risk is `--on-accent` `#FFFCF5` on light `--a-ooo` and `--a-ws`, which pass at large type only; keep that text 18px bold or larger.

### Type
- **Display:** Grandstander 700/800, from Google Fonts. Used for headings, button labels, names, numbers and letter tiles.
- **Body:** Andika 400/700, from Google Fonts. Used for body text, hints and labels. It was chosen for its school-style letterforms (single-storey a).

Phone scale (px): 46 handoff name · 34 hero · 28–30 screen title · 22–24 prompt and card title · 18–20 button and row title · 15–17 body · 12–13 meta. Nothing below 12px.

TV scale at 1920×1080 (px): 80–110 prompt and hero · 54 game name · 36–44 secondary headings · 26–34 labels. The prompt is never under 48px, picture choices are never under 200px, and nothing important goes in the outer 5% (padding is 72px top/bottom and 112px left/right).

### Shape, borders, shadows ("press-able blocks", taken from direction 1a)
- **Outline:** 2.5px solid `--line` on cards and buttons in Light mode. In Dark mode the same rule uses `--line` `#0B0A1A`.
- **Block shadow:** `0 5px 0 var(--line)` on cards; `0 6px 0 var(--line)` on primary buttons; `0 4px 0` on small tiles.
- **Pressed / selected:** `transform: translateY(4px)` and shadow drops to `0 1px 0`, plus the accent fill and a 40px tick badge in the top-right (`--a-spot` circle, ink tick).
- **Cut-paper radii:** use deliberately uneven radii, e.g. `20px 26px 18px 24px`, `22px 18px 24px 20px`. Cards may rotate ±0.5–2°. The primary button is `22px 26px 22px 28px`.
- **Pills:** radius 999px.
- **Glow (Dark only):** `0 0 18–40px rgba(accent, .35–.55)` on game icons, timer rings and the selected picture.

### Spacing and sizes
- Phone: 375px wide, 20px side padding, 12–16px between blocks.
- Tap targets: 64px minimum. Picture choices: 120px minimum (the 2×2 grid gives about 150px). Avatar picker: 92px.
- Primary button: 66px tall (80px on Pass to Ada). Secondary: 56–64px.
- TV avatars: 72–88px. TV picture choices: 340px.

---

## Shared components (build in `src/ui-kit/`)

| Component | Where it's seen | Notes |
|---|---|---|
| **GameHeader** | 3a phone, 3.x, 6.x, 7.x | 48px accent icon tile, game name 20/700, "Round 3 of 8" 14px, 58px timer ring (conic-gradient accent over `--track`, inner disc `--bg`, number 20/800). TV: 96px icon, 54px name, 128px ring. |
| **PlayerBanner** | 3a, 6.3, 7.1 | Avatar 44px, "Ada's go" 20/700, helper chip "Dad helps" (24px avatar + label) on the right. Fill = player's avatar pastel. |
| **PromptCard** | 3a, 6.3 | 64px accent speaker button + prompt 24/700. Spoken automatically; tap to repeat. |
| **PictureChoice** | 3a, 6.3 | Phone: 2×2 grid, or a stack of 3 for Little players. Each choice is a cream card with an 8px inner padding. Selected = accent fill, pressed state and tick. TV: a row of 340px cards; on reveal, the others drop to 35% opacity and the answer scales up with a glow. |
| **PlayerStrip (TV)** | 3a TV, 2.1, 3.2 | Pills with an avatar and name. Answered = a tick badge on the avatar. Not yet answered = dashed outline. Helper shown as "+ Dad helps". |
| **HandoffScreen** | 5.2 | Full-screen player pastel, avatar 200px, "Pass to Ada" 46/800, helper chip, "The clock waits…", button "I'm ready!" (`--a-ooo`, 80px). |
| **ResultReveal** | 3.2, 3.3 | TV reason line 68px with speaker, "Tell the room why! · 8" badge, avatars with "+14" points. Host phone: list of answers with an **Allow** button on the wrong ones. |
| **GameOver** | 3b.1, 3b.2 | Winner headline with a plain-words tie explanation, everyone's award, session points gained. |
| **ThemeToggle** | Home header, Settings | Sun/moon pill (72×40). Settings offers Light / Dark / Auto (follow the device). |
| **ReactionBar** | 2.4, 5.3 | Four 64px circular buttons with fixed reactions; no free text. |

## Screens
See the files listed below. Each screen has a label number (e.g. "3.2"):

- **Theme Directions.dc.html:** 1a–1c explorations, 2a, and **3a (final)** with the Light/Dark toggle. Home and the Odd One Out round on phone and TV.
- **Game Night Screens.dc.html**
  - **0 Home:** first visit as a guest (play now; sign-in is optional), and a family this device knows.
  - **1 Start a game night:** where, who and what. Defaults: TV + phones, the family picked, Party, Easy, Everyone for themselves.
  - **2 Lobby and join:** TV lobby (QR code, code tiles, players grouped by device, Up next), host console lobby, Who are you?, controller waiting.
  - **3 Odd One Out:** TV intro (3 pictured steps, 10s, skippable), TV reveal, host Allow. **3b Game over:** TV with tie, phone.
  - **4 Between games:** TV Tonight's Champions and awards; host console with Next game, a different game, play again, who's helping, end the night. Session end podium and stickers.
  - **5 One device and controller:** code entry, Pass to Ada, locked in / watch the TV, you're a helper.
  - **6 Spot the Missing Piece:** TV look phase, TV hide/return with a dashed "?" slot, Little phone with 3 choices.
  - **7 WordShift:** phone turn (tiles, letter grid, hint/pass) and TV word plus ladder.
- **Journey Family Settings.dc.html:** Journey map, level sheet, level result, Solo hub; family members, Hall of Fame / Sticker Book, history; parent settings; sign-in (Google, Facebook, email link, or keep playing as a guest); save-tonight prompt for a guest host; claim this device's players after sign-in; account and profile owner.
- **Screen States.dc.html:** loading, empty family, reconnecting, host left, paused (phone and TV), removed, locked, expired.

- **Remaining Designs.dc.html:**
  - **11 Wordmark and app icon:** three options. **B "The Doorway"** is recommended: an arched door in tomato with a mustard lamp glow, plus "Common / Room (tomato) / Games" in Grandstander 800.
  - **12 Picture art direction:** see `ART_DIRECTION.md`.
  - **13 Color and Shape Hunt:** the TV rule card is pictured and spoken, with a per-age rule ("Ada's rule: just BLUE") and a Finished list. The phone shows a 4×4 grid; every tile has both a colour **and** a shape, a found tile gets a green tick and sinks, and there's no penalty for Little and Junior players.
  - **14 Finish the Doodle:** the phone canvas shows a dashed starter outline, a 6-colour palette, undo and "I'm done!". The TV gallery reveals one drawing large with the others dimmed (the host can hide any drawing first). On the phone, players tap an award, then a drawing; drawings left without an award get "Brave Artist".
  - **15 Desktop host console (1280px):** three columns: players grouped by device | Up next and the playlist | tonight's settings and a TV preview.

## Accounts and guests (update to brief §3.1)
- **Guests can play everything, any time, with no time limit.** Nothing is stored server-side; the device keeps guest members in localStorage (`ProfileStore`).
- **Sign-in is for adults who want to own a family profile.** Providers: **Google, Facebook and email link** (Auth.js). Add the Facebook provider to the architecture spec.
- Prompt to sign in at these moments only: session end for a guest host (10.3 "Keep tonight's stickers?"), the Home "Sign in" pill, and Settings. Never interrupt play.
- After sign-in, offer to claim the device's local members (10.4); visiting guests are unticked by default.
- The account owner can connect a second provider, invite other adults as admins, download data and delete the family (10.5).


## Clickable prototype (Game Night Prototype.dc.html)
This shows the full game-night flow for **TV + phones**, with one phone shared by a Little player (Ada) and her Helper, who is also the host (Dad). The TV beside the phone renders from the **same state**, the way `hostView` and `playerView` both come from one engine state. The computer plays Mum, Tobi, Grandpa and Kemi with seeded, timed answers.

**Room lifecycle as prototyped** (it maps to brief §4):
`home → setup(1 where, 2 who, 3 what) → lobby → intro (6 s countdown, host can skip) → round ×3 → reveal ×3 → over (GAME_OVER) → between (BETWEEN_GAMES) → end (SESSION_END)`

- **Round:** 20 s. Ada sees 3 choices: `ageAdjust` for Little drops one wrong item that isn't the allowed alternative. The answer is recorded on tap with its time and can be changed until the reveal. The reveal fires when time runs out, or once everyone has answered.
- **Scoring:** correct = 10 + speed bonus by order among correct answers (5, 4, 3, 2, then 1 for everyone after). A host-allowed alternative = 10 with no bonus. Allow is a toggle, and points recompute live.
- **Session points:** placement → 10 / 7 / 5 / 3, and ties share the higher value. Helpers get none.
- **Awards:** everyone gets one. Best Argument goes to whoever had an allowed answer; Sharpest Eye goes to the most correct answers; the others get Great Teamwork or Never Gave Up.
- **Read-aloud:** Web Speech says the prompt when a round starts, and the reason plus "Tell the room why!" at the reveal. The speaker button repeats the prompt.
- **Session end for a guest host:** a bottom sheet asks "Keep tonight's stickers?" with Save with Google, Save with Facebook, or "Not now, we're guests".
- **Not in the prototype:** Spot the Missing Piece and WordShift gameplay. Their static designs are in Game Night Screens §6–7.

## Interactions
- **Theme:** default is Auto (follows the device's setting); the user can override with Light or Dark; persist per device. The TV is always Dark.
- **Selecting a picture** answers at once, with no confirm step. The player can change their answer until the timer ends ("Got it! Tap another to change").
- **Pressing a button:** 80ms ease-out to the pressed state (`translateY` plus shadow); release returns over 120ms.
- **Correct answer:** pop to scale 1.06 and back over 300ms with a spring, then confetti and a sound. Wrong answers get a gentle shake (3px, 2 cycles) and no buzzer.
- **Points:** "+N" floats up 40px and fades over 900ms.
- **Read-aloud:** every PromptCard, handoff, result and state line is spoken when read-aloud is on (default on with a Little or Junior player). The speaker button repeats it.

## Assets
Placeholders to replace:
- **Picture packs:** cow, dog, cat, bicycle; breakfast items including agege bread.
- **Avatars:** animal set.
- **Art:** sticker art, award badges, the "how to play" step illustrations, the Home hero and the sign-in hero.
- **Other:** the QR code, and the Google and Facebook marks (use the official assets and follow each provider's brand rules).

## Open questions for the product owner
1. Finish the Doodle and Tonight's Champions: should every artist get equal points (recommended), or should the game give no session points?
2. Which everyday Nigerian items should the first Naija picture pack include?
3. Rankings for under-10s: off by default (the design assumes off) or on?
4. Add Facebook to the Auth.js providers in the architecture spec.

## Suggested build order (matches brief §9)
Phase 1: ui-kit chrome (GameHeader, PromptCard, PlayerStrip, HandoffScreen, ResultReveal, GameOver), tokens, Home, Start, Lobby, Join, Controller, Between, Session end. Phase 2: Odd One Out using the prototype's rules. Phase 3: Spot the Missing Piece. Phase 6: Journey and stickers. Phase 7: accounts (Google, Facebook, email link) and claiming this device's players.

## Files
- `Game Night Prototype.dc.html` (clickable flow), `Theme Directions.dc.html`, `Game Night Screens.dc.html`, `Journey Family Settings.dc.html`, `Screen States.dc.html`, `Common Room Screens.dc.html` (index), `support.js` (needed to open them)
- `Remaining Designs.dc.html`, `ART_DIRECTION.md`
- `tokens.css`, `tokens.ts`
