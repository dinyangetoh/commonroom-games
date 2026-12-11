import type { GameCatalogEntry } from "./catalog";

export interface GameSettingGuide {
  name: string;
  options: string;
  where: string;
  detail: string;
}

export interface GamePresetRow {
  preset: "Easy" | "Normal" | "Hard";
  summary: string;
}

export interface GameGuide {
  id: GameCatalogEntry["id"];
  summary: string;
  patternLabel: string;
  /** How a full round unfolds */
  howToPlay: ReadonlyArray<{ title: string; detail: string }>;
  /** How the game adapts across setups */
  setups: ReadonlyArray<{ mode: string; detail: string }>;
  /** Suite-wide difficulty presets */
  presets: ReadonlyArray<GamePresetRow>;
  /** Where to find and adjust host settings */
  whereToSet: string;
  /** Individual configurable options */
  settings: ReadonlyArray<GameSettingGuide>;
  /** Automatic age handicaps, read-aloud, safety and accessibility */
  fairness: ReadonlyArray<string>;
  /** Scoring & end-of-game awards */
  scoring: string;
  /** Fun living-room tips */
  tips: ReadonlyArray<string>;
  /** Optional extra CTA (e.g. Solo mode for WordShift) */
  extraCta?: { label: string; href: string };
}

export const GAME_GUIDES: Readonly<Record<string, GameGuide>> = {
  wordshift: {
    id: "wordshift",
    summary:
      "A tactile word-ladder game where everyone builds one chain together — change a single letter to make a brand-new word, score points for speed and rare letters, and pass it on.",
    patternLabel: "Turn-by-turn (or Arena race in Fastest Fingers)",
    howToPlay: [
      {
        title: "Look at the current word",
        detail: "Every round starts from a seed word (like COLD). Everyone sees the live ladder on their phone or the TV.",
      },
      {
        title: "Change one letter to make a real word",
        detail: "Tap a tile and pick, type, or hand-write a new letter (COLD → GOLD → GOLF). No word can be repeated in the same chain.",
      },
      {
        title: "Score & pass the turn",
        detail: "Valid words score base points plus speed, streak, and rare-letter bonuses. After a brief turn recap, the next player is up.",
      },
      {
        title: "Challenge house words",
        detail: "If a family word isn't in the dictionary, the player can challenge it and the host can approve it for the rest of the room.",
      },
    ],
    setups: [
      { mode: "One phone", detail: "Pass the device around — a handoff screen pauses the clock until the next player taps Ready." },
      { mode: "Phones only", detail: "Every phone shows the live chain; the active player's screen unlocks the letter input." },
      { mode: "TV + phones", detail: "The TV shows the giant word ladder, timer, and read-aloud announcements while everyone plays on their phone (up to 100 players in Arena)." },
      { mode: "Solo", detail: "Play Daily Ladder, Journey Worlds, Endless Chain, or relaxed Practice any time without a room." },
    ],
    presets: [
      { preset: "Easy", summary: "3–4 letter Kids/Everyday words, generous timer, unlimited or extra hints, friendly handicaps." },
      { preset: "Normal", summary: "4-letter Everyday dictionary, classic turn clock, balanced scoring and hints." },
      { preset: "Hard", summary: "5–6 letter words, tighter turn timer, tougher position rules, and full dictionary." },
    ],
    whereToSet:
      "Pick Easy / Normal / Hard under Setup → More options → How hard?, then fine-tune every rule in the host Lobby (or between games) by opening WordShift rules.",
    settings: [
      {
        name: "Game mode",
        options: "Classic · Target Ladder · Pass the Bomb · Sprint · Survival · Fastest Fingers",
        where: "Host lobby → WordShift rules",
        detail: "Switch from classic points to racing to a target word, beating a ticking fuse, surviving eliminations, or all-at-once Arena speed.",
      },
      {
        name: "Word length & letters per turn",
        options: "3, 4, 5, or 6 letters · Change 1 or 2 letters",
        where: "Host lobby → WordShift rules",
        detail: "3-letter words are great for early readers (6+); 5–6 letters stretch teens and adults.",
      },
      {
        name: "Position rule",
        options: "Any letter · First · Last · First or Last · Not same as last",
        where: "Host lobby → WordShift rules",
        detail: "Add a twist by restricting which tile slot may be changed.",
      },
      {
        name: "Dictionary",
        options: "Kids · Everyday · Full",
        where: "Host lobby → WordShift rules",
        detail: "Curated family-safe word lists with an always-on profanity blocklist.",
      },
      {
        name: "Timer, tries & hints",
        options: "5–180 s (or untimed) · 1–10 tries · 0–10 hints",
        where: "Host lobby → WordShift rules",
        detail: "Turn timers off completely for relaxed table play, or tighten them for high-energy rounds.",
      },
      {
        name: "Input methods",
        options: "Letter grid · Keyboard · Handwriting draw pad",
        where: "Host lobby → WordShift rules",
        detail: "Kids can trace letters on-screen alongside tap tiles and typing.",
      },
      {
        name: "Handicaps & Co-op",
        options: "Age handicaps On/Off · Modifier cards · Co-op mode",
        where: "Setup → More options & Host lobby → WordShift rules",
        detail: "Levels the playing field so a 7-year-old and a Scrabble pro can compete on the exact same word chain.",
      },
    ],
    fairness: [
      "Age handicaps automatically give younger players extra time (up to 2×) and extra hints while giving Pros tighter timers.",
      "Read-aloud announces words and turns automatically when Little or Junior players are in the room.",
      "Curated Kids / Everyday / Full dictionaries with an always-on profanity filter and no free-text chat.",
    ],
    scoring:
      "Points come from valid words, speed, streaks, and rare letters — then convert into session Champions points at the end of the game (or shared stars in Co-op).",
    tips: [
      "Try 3-letter words + Kids dictionary when playing with 6–8 year olds.",
      "Use Pass the Bomb on a TV for loud Friday-night energy.",
      "Play today's Solo Daily Ladder and paste your emoji grid into the family chat.",
    ],
    extraCta: { label: "Play Solo & Daily Ladder", href: "/solo" },
  },

  "odd-one-out": {
    id: "odd-one-out",
    summary:
      "Spot which picture doesn't belong in the set — then the best part happens off-screen: everyone tells the room why, and creative reasons spark the biggest laughs.",
    patternLabel: "Everyone answers at once (or quick turns on one phone)",
    howToPlay: [
      {
        title: "Look at the picture cards",
        detail: "Each round shows 3 to 6 everyday pictures (animals, kitchen items, vehicles, toys, Naija market scenes, and more).",
      },
      {
        title: "Tap the picture that doesn't belong",
        detail: "Everyone taps quietly on their own phone before the timer runs out — no spoilers until reveal!",
      },
      {
        title: "Reveal & tell the room why",
        detail: "The TV and phones reveal the answer and reason, with a built-in pause so kids can explain their pick out loud.",
      },
    ],
    setups: [
      { mode: "One phone", detail: "Pass the phone round. Choose whether each player gets their own pictures, the same board, or retry-until-found." },
      { mode: "Phones only", detail: "Everyone sees the same round's pictures in their own shuffled order, then compares picks together." },
      { mode: "TV + phones", detail: "The TV displays the big shared board and the 'Tell the room why!' reveal while each phone taps secretly." },
      { mode: "Remote", detail: "Works smoothly over a video call — read the reason aloud and debate alternative answers!" },
    ],
    presets: [
      { preset: "Easy", summary: "6 rounds · 4 pictures · 25 s to pick · concrete everyday sets (Level 1)." },
      { preset: "Normal", summary: "8 rounds · 4 pictures · 20 s to pick · everyday + trickier category sets (Levels 1–2)." },
      { preset: "Hard", summary: "8 rounds · 6 pictures · 15 s to pick · includes abstract sets like 'things that float' (Levels 1–3)." },
    ],
    whereToSet:
      "Pick Easy / Normal / Hard in Setup → More options → How hard?, then customize deal style, rounds, and board size in the host Lobby → Odd One Out rules.",
    settings: [
      {
        name: "Pictures each turn (One device)",
        options: "Different for everyone · Same for everyone · Same until someone gets it",
        where: "Host lobby → Odd One Out rules (One device mode)",
        detail: "Use 'Different for everyone' so nobody peeks, or 'Same for everyone' to debate the exact same puzzle together.",
      },
      {
        name: "Rounds",
        options: "4 · 6 · 8 rounds",
        where: "Host lobby → Odd One Out rules",
        detail: "Shorter 4-round games take ~3 minutes; 8 rounds make a fuller 6-minute match.",
      },
      {
        name: "Pictures to choose from",
        options: "4 · 5 · 6 pictures",
        where: "Host lobby → Odd One Out rules",
        detail: "Sets the board size for Teens & Adults. Little players always see 3 pictures and Juniors up to 4.",
      },
      {
        name: "Who answers on shared phones",
        options: "Pick active answerer per shared phone",
        where: "Host lobby → Who's helping?",
        detail: "When a parent and 4-year-old share one phone, the child answers and the parent helps (helpers never steal points).",
      },
    ],
    fairness: [
      "Little players (4–5) automatically get 3 choices and +10 extra seconds on every round.",
      "Junior players (6–8) see at most 4 choices even when adults play a 6-picture board.",
      "Many sets accept clever alternative answers with their own playful explanations.",
      "Read-aloud speaks the instructions and reveals automatically for younger groups.",
    ],
    scoring:
      "Correct picks (including valid alternative reasons) earn round points and playful awards, which roll into the session Champions board.",
    tips: [
      "Always pause during the reveal to ask the youngest player why they picked their picture — their logic is half the fun.",
      "On one phone at a restaurant table, 'Same until someone gets it' turns it into a tense pass-the-baton round.",
    ],
  },

  "spot-the-missing": {
    id: "spot-the-missing",
    summary:
      "A sharp-eyed memory game: study a picture scene together for a few seconds, blink, and one item vanishes into a '?' box — who remembers what disappeared?",
    patternLabel: "Show → Hide → Answer",
    howToPlay: [
      {
        title: "Study the scene closely",
        detail: "A themed scene (Breakfast table, Animal farm, Saturday market, Toy box, Vehicles…) appears for 5–10 seconds.",
      },
      {
        title: "Something disappears!",
        detail: "The scene shuffles or hides one object behind a big '?' card.",
      },
      {
        title: "Tap what went missing",
        detail: "Pick the missing item from 3 to 6 picture choices before the answer timer runs out.",
      },
    ],
    setups: [
      { mode: "One phone", detail: "Pass the phone for each player's own scene, or look at one scene together and answer in turn." },
      { mode: "Phones only", detail: "Everyone gets the look timer simultaneously, then taps their answer privately." },
      { mode: "TV + phones", detail: "Everyone stares at the TV scene together, then looks down at their phone to tap the missing piece!" },
      { mode: "Remote", detail: "Great over video calls — every screen stays synced on the exact same countdown." },
    ],
    presets: [
      { preset: "Easy", summary: "5 rounds · 5 items in the scene · 10 s to look · 20 s to answer · 4 choices." },
      { preset: "Normal", summary: "6 rounds · 6 items in the scene · 8 s to look · 15 s to answer · 4 choices." },
      { preset: "Hard", summary: "6 rounds · 8 items in the scene · 5 s to look · 12 s to answer · 6 choices." },
    ],
    whereToSet:
      "Pick Easy / Normal / Hard in Setup → More options → How hard?, then adjust scene dealing, rounds, and item count in the host Lobby → Spot the Missing Piece rules.",
    settings: [
      {
        name: "Scenes each turn (One device)",
        options: "Different for everyone · Same for everyone · Same until someone gets it",
        where: "Host lobby → Spot the Missing Piece rules (One device mode)",
        detail: "Give every player their own private scene or let everyone stare at the same table together.",
      },
      {
        name: "Rounds",
        options: "4 · 6 · 8 rounds",
        where: "Host lobby → Spot the Missing Piece rules",
        detail: "Quick 4-round warm-up or an 8-round memory showdown.",
      },
      {
        name: "Pictures in the scene",
        options: "5 (Easier) · 6 · 8 (Harder)",
        where: "Host lobby → Spot the Missing Piece rules",
        detail: "Controls how crowded the table is during the memory countdown.",
      },
    ],
    fairness: [
      "The scene is shared, while Little players (4–5) get just 3 answer choices and +5 extra seconds to tap.",
      "Junior players (6–8) see at most 4 answer choices even on Hard.",
      "No reading required — every item is pictured clearly and spoken aloud when younger players join.",
    ],
    scoring:
      "Fast, accurate spots earn points and awards like Eagle Eye, feeding into the overall Champions leaderboard.",
    tips: [
      "Try saying the items out loud together as a silly story during the look phase — kids beat adults at this surprisingly often!",
      "Bump scenes up to 8 items on Hard for a real challenge with teens and grandparents.",
    ],
  },

  "color-hunt": {
    id: "color-hunt",
    summary:
      "Fast fingers and sharp eyes! Hear a rule — like 'Every BLUE tile' or 'Every RED STAR' — and tap every matching tile on your board before time runs out.",
    patternLabel: "Everyone plays at once (speed board)",
    howToPlay: [
      {
        title: "Hear or read your rule",
        detail: "Each round gives a clear rule (a colour, a shape, or both combined for older players).",
      },
      {
        title: "Tap every matching tile",
        detail: "Scan your colourful shape grid and tap every match. When you think you got them all, tap 'I'm done!' (or clear the last match).",
      },
      {
        title: "Grab the speed bonus",
        detail: "Clear every match accurately — the fastest clean board grabs an extra speed bonus.",
      },
    ],
    setups: [
      { mode: "One phone", detail: "Each player gets their own quick timed board in turn with a handoff screen between players." },
      { mode: "Phones only", detail: "Everyone races on their own grid at the same time — fast and frantic!" },
      { mode: "TV + phones", detail: "The TV announces the round rule and tracks live progress while players race on their phones." },
      { mode: "Remote", detail: "Works effortlessly on video calls since each player taps their own synchronized board." },
    ],
    presets: [
      { preset: "Easy", summary: "4 rounds · 4×4 grid · 25 s · single-attribute rules (colour OR shape)." },
      { preset: "Normal", summary: "5 rounds · 4×4 grid · 20 s · combined rules (e.g. Blue Triangles) for teens & adults." },
      { preset: "Hard", summary: "6 rounds · 5×5 grid · 15 s · combined rules on a dense 25-tile grid." },
    ],
    whereToSet:
      "Choose Easy / Normal / Hard in Setup → More options → How hard? before starting. Age adjustments happen automatically based on each player's age group.",
    settings: [
      {
        name: "Difficulty preset",
        options: "Easy (4 rounds, 4×4, 25 s) · Normal (5 rounds, 4×4, 20 s) · Hard (6 rounds, 5×5, 15 s)",
        where: "Setup → More options → How hard?",
        detail: "Controls round count, grid density, timer, and whether Teens/Adults get combined colour + shape rules.",
      },
      {
        name: "Who answers on shared phones",
        options: "Pick active answerer per shared phone",
        where: "Host lobby → Who's helping?",
        detail: "Ensure the youngest player on a shared phone gets the tap controls.",
      },
    ],
    fairness: [
      "Little players (4–5) automatically play on a simpler 3×3 grid with single-cue rules (just colour or just shape).",
      "Junior players (6–8) play on a 4×4 grid with single-cue rules, while Teens & Adults tackle combined rules like 'Green Stars'.",
      "Every tile carries both colour AND shape (circle, square, triangle, star, heart) with clear icons and read-aloud rules.",
    ],
    scoring:
      "Points are awarded for each correct tile found, accuracy, and a speed bonus for finishing first — rolling up into the session Champions board.",
    tips: [
      "Tap 'I'm done!' as soon as you've checked your board so nobody has to wait out the rest of the clock.",
      "Great as the high-energy warm-up game in a 3-game playlist.",
    ],
  },

  "finish-the-doodle": {
    id: "finish-the-doodle",
    summary:
      "Everyone starts from the exact same quirky squiggle or shape and turns it into whatever their imagination sees — then the room tours the gallery and hands out awards. Every drawing wins!",
    patternLabel: "Draw → Gallery reveal → Awards",
    howToPlay: [
      {
        title: "Finish the starter outline",
        detail: "Use 6 warm crayon colours, brush sizes, and undo to turn the dashed prompt (ears, wheels, a cloud, a zigzag…) into anything you like.",
      },
      {
        title: "Walk the gallery",
        detail: "Everyone's drawing is unveiled one by one on the TV and phones. Laugh, guess what it is, and cheer!",
      },
      {
        title: "Hand out awards",
        detail: "Give awards like Funniest 😂, Most Colourful 🌈, Wildest 🤪, Best Animal 🐾, Most Creative 💡, and Cutest 🥰. Any drawing left without one automatically wins Brave Artist 🎨!",
      },
    ],
    setups: [
      { mode: "One phone", detail: "Pass the phone so each artist draws in turn behind a handoff screen, then enjoy the gallery and award ceremony together." },
      { mode: "Phones only", detail: "Everyone draws simultaneously on their own phone, then tours the gallery and gives out 2 awards each." },
      { mode: "TV + phones", detail: "The TV becomes an art gallery — unveiling each masterpiece big on screen while the host can preview and hide any drawing before it appears." },
      { mode: "Remote", detail: "Huge hit with distant grandparents and cousins — kids love showing off what they drew!" },
    ],
    presets: [
      { preset: "Easy", summary: "90 s to draw · 7 s per gallery reveal · 60 s for awards · simple starter shapes (Level 1)." },
      { preset: "Normal", summary: "75 s to draw · 6 s per gallery reveal · 45 s for awards · classic + creative outlines (Levels 1–2)." },
      { preset: "Hard", summary: "60 s to draw · 5 s per gallery reveal · 40 s for awards · wilder abstract prompts (Levels 1–3)." },
    ],
    whereToSet:
      "Pick Easy / Normal / Hard in Setup → More options → How hard? to control drawing time and prompt complexity. During the gallery, the host phone shows Next and Hide controls.",
    settings: [
      {
        name: "Drawing time & prompt level",
        options: "Easy (90 s, Level 1) · Normal (75 s, Levels 1–2) · Hard (60 s, Levels 1–3)",
        where: "Setup → More options → How hard?",
        detail: "Gives younger kids a relaxed 90 seconds on Easy, or ramps up the chaos with 60-second sketches on Hard.",
      },
      {
        name: "Host gallery moderation",
        options: "Preview upcoming drawings · Hide before TV reveal · Advance to next",
        where: "Host phone during Gallery phase",
        detail: "Built-in family safety: the host sees upcoming drawings first and can hide one with a tap before it ever hits the TV.",
      },
    ],
    fairness: [
      "Zero reading or typing needed — 4-year-olds and grandparents draw side by side with big crayon buttons.",
      "Every single artist receives equal session points and at least one award (Brave Artist 🎨 if none were assigned).",
      "Host preview + Hide keeps the big screen family-safe at all times, and drawings are never saved to our servers.",
    ],
    scoring:
      "Pure celebration: every artist gets equal session points plus their top crowd awards (Funniest, Most Colourful, Wildest, Best Animal, Most Creative, Cutest, or Brave Artist).",
    tips: [
      "Put Finish the Doodle at the end of a playlist — it's the best cool-down and guarantees everyone ends laughing.",
      "On TV + phones, let each artist introduce their drawing during the gallery before tapping Next.",
    ],
  },
};

export function getGameGuide(id: string): GameGuide | undefined {
  return GAME_GUIDES[id];
}
