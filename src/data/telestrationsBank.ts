import {
  TelestrationsDeckId,
  TelestrationsPrompt,
  TelestrationsTimerPreset,
} from '../types/swingset';

export interface TelestrationsDeckDefinition {
  id: TelestrationsDeckId;
  label: string;
  tag: string;
  isLifestyleOnly: boolean;
}

export interface TelestrationsTimerPresetDefinition {
  id: TelestrationsTimerPreset;
  label: string;
  drawSec: number;
  guessSec: number;
}

export const TELESTRATIONS_DECKS: TelestrationsDeckDefinition[] = [
  { id: 'mixed', label: 'Party Mix', tag: 'ALL', isLifestyleOnly: false },
  { id: 'standard', label: 'Classic', tag: 'FUN', isLifestyleOnly: false },
  { id: 'pop_culture', label: 'Pop Culture', tag: 'POP', isLifestyleOnly: false },
  { id: 'party', label: 'Nightlife', tag: 'BAR', isLifestyleOnly: false },
  { id: 'everyday', label: 'Everyday Chaos', tag: 'LIFE', isLifestyleOnly: false },
  { id: 'after_dark', label: 'After Dark', tag: 'VIP', isLifestyleOnly: true },
  { id: 'custom', label: 'Custom Prompts', tag: 'EDIT', isLifestyleOnly: false },
];

export const TELESTRATIONS_TIMER_PRESETS: TelestrationsTimerPresetDefinition[] = [
  { id: 'fast', label: 'Fast', drawSec: 35, guessSec: 20 },
  { id: 'classic', label: 'Classic', drawSec: 50, guessSec: 30 },
  { id: 'relaxed', label: 'Relaxed', drawSec: 75, guessSec: 40 },
];

export const TELESTRATIONS_PROMPTS: TelestrationsPrompt[] = [
  // Standard / Classic (25)
  { id: 'tp-std-01', deckName: 'standard', isLifestyleOnly: false, promptText: 'A giraffe wearing roller skates' },
  { id: 'tp-std-02', deckName: 'standard', isLifestyleOnly: false, promptText: 'Brain freeze' },
  { id: 'tp-std-03', deckName: 'standard', isLifestyleOnly: false, promptText: 'Walking a grumpy cat on a leash' },
  { id: 'tp-std-04', deckName: 'standard', isLifestyleOnly: false, promptText: 'Pirate losing his treasure map' },
  { id: 'tp-std-05', deckName: 'standard', isLifestyleOnly: false, promptText: 'Sleeping through the alarm' },
  { id: 'tp-std-06', deckName: 'standard', isLifestyleOnly: false, promptText: 'Penguin sunbathing at the beach' },
  { id: 'tp-std-07', deckName: 'standard', isLifestyleOnly: false, promptText: 'A T-Rex trying to make a bed' },
  { id: 'tp-std-08', deckName: 'standard', isLifestyleOnly: false, promptText: 'Alien abducting a slice of pizza' },
  { id: 'tp-std-09', deckName: 'standard', isLifestyleOnly: false, promptText: 'Spilling hot coffee on a laptop' },
  { id: 'tp-std-10', deckName: 'standard', isLifestyleOnly: false, promptText: 'Octopus juggling bowling pins' },
  { id: 'tp-std-11', deckName: 'standard', isLifestyleOnly: false, promptText: 'Grandma riding a skateboard' },
  { id: 'tp-std-12', deckName: 'standard', isLifestyleOnly: false, promptText: 'A snowman melting in a hot tub' },
  { id: 'tp-std-13', deckName: 'standard', isLifestyleOnly: false, promptText: 'Dog stealing a steak off the grill' },
  { id: 'tp-std-14', deckName: 'standard', isLifestyleOnly: false, promptText: 'Astronaut dropping an ice cream cone' },
  { id: 'tp-std-15', deckName: 'standard', isLifestyleOnly: false, promptText: 'Vampire scared of a garlic breadstick' },
  { id: 'tp-std-16', deckName: 'standard', isLifestyleOnly: false, promptText: 'Ninja tripping over a banana peel' },
  { id: 'tp-std-17', deckName: 'standard', isLifestyleOnly: false, promptText: 'Cowboy riding a giant flamingo' },
  { id: 'tp-std-18', deckName: 'standard', isLifestyleOnly: false, promptText: 'A shark at the dentist' },
  { id: 'tp-std-19', deckName: 'standard', isLifestyleOnly: false, promptText: 'Wizard forgetting his magic spell' },
  { id: 'tp-std-20', deckName: 'standard', isLifestyleOnly: false, promptText: 'Chasing a runaway grocery cart' },
  { id: 'tp-std-21', deckName: 'standard', isLifestyleOnly: false, promptText: 'A sloth winning a marathon' },
  { id: 'tp-std-22', deckName: 'standard', isLifestyleOnly: false, promptText: 'Mermaid stuck in a kiddie pool' },
  { id: 'tp-std-23', deckName: 'standard', isLifestyleOnly: false, promptText: 'Chef tossing pizza dough into a fan' },
  { id: 'tp-std-24', deckName: 'standard', isLifestyleOnly: false, promptText: 'Pigeon stealing a french fry' },
  { id: 'tp-std-25', deckName: 'standard', isLifestyleOnly: false, promptText: 'Robot trying to water a cactus' },

  // Pop Culture (25)
  { id: 'tp-pop-01', deckName: 'pop_culture', isLifestyleOnly: false, promptText: 'Taylor Swift dropping her microphone' },
  { id: 'tp-pop-02', deckName: 'pop_culture', isLifestyleOnly: false, promptText: 'Mario slipping on his own banana' },
  { id: 'tp-pop-03', deckName: 'pop_culture', isLifestyleOnly: false, promptText: 'Baby Yoda sipping soup' },
  { id: 'tp-pop-04', deckName: 'pop_culture', isLifestyleOnly: false, promptText: 'Spider-Man pointing at Spider-Man' },
  { id: 'tp-pop-05', deckName: 'pop_culture', isLifestyleOnly: false, promptText: 'Barbie stuck in traffic' },
  { id: 'tp-pop-06', deckName: 'pop_culture', isLifestyleOnly: false, promptText: 'Shrek taking a mirror selfie' },
  { id: 'tp-pop-07', deckName: 'pop_culture', isLifestyleOnly: false, promptText: 'Godzilla stepping on a Lego' },
  { id: 'tp-pop-08', deckName: 'pop_culture', isLifestyleOnly: false, promptText: 'Darth Vader grilling burgers' },
  { id: 'tp-pop-09', deckName: 'pop_culture', isLifestyleOnly: false, promptText: 'Harry Potter missing the train' },
  { id: 'tp-pop-10', deckName: 'pop_culture', isLifestyleOnly: false, promptText: 'Batman waiting at the DMV' },
  { id: 'tp-pop-11', deckName: 'pop_culture', isLifestyleOnly: false, promptText: 'Pikachu charging an iPhone' },
  { id: 'tp-pop-12', deckName: 'pop_culture', isLifestyleOnly: false, promptText: 'Gordon Ramsay yelling at toast' },
  { id: 'tp-pop-13', deckName: 'pop_culture', isLifestyleOnly: false, promptText: 'SpongeBob flipping a burned burger' },
  { id: 'tp-pop-14', deckName: 'pop_culture', isLifestyleOnly: false, promptText: 'Elvis at a karaoke bar' },
  { id: 'tp-pop-15', deckName: 'pop_culture', isLifestyleOnly: false, promptText: 'Titanic hitting an ice cube' },
  { id: 'tp-pop-16', deckName: 'pop_culture', isLifestyleOnly: false, promptText: 'Yoda parallel parking' },
  { id: 'tp-pop-17', deckName: 'pop_culture', isLifestyleOnly: false, promptText: 'Indiana Jones afraid of a tiny spider' },
  { id: 'tp-pop-18', deckName: 'pop_culture', isLifestyleOnly: false, promptText: 'Beyonce riding a disco horse' },
  { id: 'tp-pop-19', deckName: 'pop_culture', isLifestyleOnly: false, promptText: 'Gandalf stuck in an elevator' },
  { id: 'tp-pop-20', deckName: 'pop_culture', isLifestyleOnly: false, promptText: 'Homer Simpson chasing a giant donut' },
  { id: 'tp-pop-21', deckName: 'pop_culture', isLifestyleOnly: false, promptText: 'Jurassic Park golf cart chase' },
  { id: 'tp-pop-22', deckName: 'pop_culture', isLifestyleOnly: false, promptText: 'Sherlock Holmes looking for his glasses' },
  { id: 'tp-pop-23', deckName: 'pop_culture', isLifestyleOnly: false, promptText: 'Thor hammering a tiny nail' },
  { id: 'tp-pop-24', deckName: 'pop_culture', isLifestyleOnly: false, promptText: 'Minion stealing a traffic cone' },
  { id: 'tp-pop-25', deckName: 'pop_culture', isLifestyleOnly: false, promptText: 'Keanu Reeves dodging raindrops' },

  // Nightlife & Party (25)
  { id: 'tp-pty-01', deckName: 'party', isLifestyleOnly: false, promptText: 'Bad karaoke duet' },
  { id: 'tp-pty-02', deckName: 'party', isLifestyleOnly: false, promptText: 'Spilling a margarita on the dance floor' },
  { id: 'tp-pty-03', deckName: 'party', isLifestyleOnly: false, promptText: 'Bouncer checking an expired ID' },
  { id: 'tp-pty-04', deckName: 'party', isLifestyleOnly: false, promptText: 'Sneaking into a speakeasy' },
  { id: 'tp-pty-05', deckName: 'party', isLifestyleOnly: false, promptText: 'Waiting forever for an Uber' },
  { id: 'tp-pty-06', deckName: 'party', isLifestyleOnly: false, promptText: 'Bartender juggling flaming bottles' },
  { id: 'tp-pty-07', deckName: 'party', isLifestyleOnly: false, promptText: 'Eating late-night tacos in the rain' },
  { id: 'tp-pty-08', deckName: 'party', isLifestyleOnly: false, promptText: 'Photobombing a stranger selfie' },
  { id: 'tp-pty-09', deckName: 'party', isLifestyleOnly: false, promptText: 'Losing your friends at a concert' },
  { id: 'tp-pty-10', deckName: 'party', isLifestyleOnly: false, promptText: 'Rooftop cocktail in hurricane wind' },
  { id: 'tp-pty-11', deckName: 'party', isLifestyleOnly: false, promptText: 'DJ accidentally unplugging the speakers' },
  { id: 'tp-pty-12', deckName: 'party', isLifestyleOnly: false, promptText: 'Breaking the office piñata' },
  { id: 'tp-pty-13', deckName: 'party', isLifestyleOnly: false, promptText: 'Champagne cork hitting the ceiling fan' },
  { id: 'tp-pty-14', deckName: 'party', isLifestyleOnly: false, promptText: 'Singing along to the wrong lyrics' },
  { id: 'tp-pty-15', deckName: 'party', isLifestyleOnly: false, promptText: 'Dancing under a falling disco ball' },
  { id: 'tp-pty-16', deckName: 'party', isLifestyleOnly: false, promptText: 'Ordering mystery shots for the table' },
  { id: 'tp-pty-17', deckName: 'party', isLifestyleOnly: false, promptText: 'Awkward small talk by the snack bowl' },
  { id: 'tp-pty-18', deckName: 'party', isLifestyleOnly: false, promptText: 'Winning bar trivia by pure luck' },
  { id: 'tp-pty-19', deckName: 'party', isLifestyleOnly: false, promptText: 'Double-fisting espresso martinis' },
  { id: 'tp-pty-20', deckName: 'party', isLifestyleOnly: false, promptText: 'VIP rope snapping in half' },
  { id: 'tp-pty-21', deckName: 'party', isLifestyleOnly: false, promptText: 'Trying to split the group dinner bill' },
  { id: 'tp-pty-22', deckName: 'party', isLifestyleOnly: false, promptText: 'Silent disco with dead headphones' },
  { id: 'tp-pty-23', deckName: 'party', isLifestyleOnly: false, promptText: 'High heels sinking into wet grass' },
  { id: 'tp-pty-24', deckName: 'party', isLifestyleOnly: false, promptText: 'Confetti cannon misfiring indoors' },
  { id: 'tp-pty-25', deckName: 'party', isLifestyleOnly: false, promptText: 'Ordering brunch with huge sunglasses' },

  // Everyday Chaos (25)
  { id: 'tp-ev-01', deckName: 'everyday', isLifestyleOnly: false, promptText: 'Parallel parking with an audience' },
  { id: 'tp-ev-02', deckName: 'everyday', isLifestyleOnly: false, promptText: 'Stubbing your pinky toe at night' },
  { id: 'tp-ev-03', deckName: 'everyday', isLifestyleOnly: false, promptText: 'Assembling IKEA furniture backwards' },
  { id: 'tp-ev-04', deckName: 'everyday', isLifestyleOnly: false, promptText: 'Dropping your phone face down' },
  { id: 'tp-ev-05', deckName: 'everyday', isLifestyleOnly: false, promptText: 'Fighting with an automatic paper towel dispenser' },
  { id: 'tp-ev-06', deckName: 'everyday', isLifestyleOnly: false, promptText: 'Forgetting your umbrella in a downpour' },
  { id: 'tp-ev-07', deckName: 'everyday', isLifestyleOnly: false, promptText: 'Self-checkout yelling unexpected item' },
  { id: 'tp-ev-08', deckName: 'everyday', isLifestyleOnly: false, promptText: 'Chasing a hat in the wind' },
  { id: 'tp-ev-09', deckName: 'everyday', isLifestyleOnly: false, promptText: 'Waving back at someone waving behind you' },
  { id: 'tp-ev-10', deckName: 'everyday', isLifestyleOnly: false, promptText: 'Carrying 12 grocery bags in one trip' },
  { id: 'tp-ev-11', deckName: 'everyday', isLifestyleOnly: false, promptText: 'Getting tangled in wired headphones' },
  { id: 'tp-ev-12', deckName: 'everyday', isLifestyleOnly: false, promptText: 'Putting salt instead of sugar in coffee' },
  { id: 'tp-ev-13', deckName: 'everyday', isLifestyleOnly: false, promptText: 'Sitting on a freshly painted bench' },
  { id: 'tp-ev-14', deckName: 'everyday', isLifestyleOnly: false, promptText: 'Zipper getting stuck on a jacket' },
  { id: 'tp-ev-15', deckName: 'everyday', isLifestyleOnly: false, promptText: 'Stepping in a puddle with fresh socks' },
  { id: 'tp-ev-16', deckName: 'everyday', isLifestyleOnly: false, promptText: 'Trying to swat a mosquito in the dark' },
  { id: 'tp-ev-17', deckName: 'everyday', isLifestyleOnly: false, promptText: 'Running for a closing elevator door' },
  { id: 'tp-ev-18', deckName: 'everyday', isLifestyleOnly: false, promptText: 'Reading a tiny menu with a phone flashlight' },
  { id: 'tp-ev-19', deckName: 'everyday', isLifestyleOnly: false, promptText: 'Dog tangled around your ankles' },
  { id: 'tp-ev-20', deckName: 'everyday', isLifestyleOnly: false, promptText: 'Opening a shaken soda can' },
  { id: 'tp-ev-21', deckName: 'everyday', isLifestyleOnly: false, promptText: 'Microwaving soup that explodes' },
  { id: 'tp-ev-22', deckName: 'everyday', isLifestyleOnly: false, promptText: 'Dropping your keys down a storm drain' },
  { id: 'tp-ev-23', deckName: 'everyday', isLifestyleOnly: false, promptText: 'Forgetting where you parked at the mall' },
  { id: 'tp-ev-24', deckName: 'everyday', isLifestyleOnly: false, promptText: 'Getting brain freeze from an iced latte' },
  { id: 'tp-ev-25', deckName: 'everyday', isLifestyleOnly: false, promptText: 'Trying to fold a fitted bedsheet' },

  // After Dark (20, SwingSet Lifestyle-only — playful & tasteful, never explicit)
  { id: 'tp-ad-01', deckName: 'after_dark', isLifestyleOnly: true, promptText: 'Losing the hotel keycard in a bathrobe' },
  { id: 'tp-ad-02', deckName: 'after_dark', isLifestyleOnly: true, promptText: 'Whispering the secret speakeasy password' },
  { id: 'tp-ad-03', deckName: 'after_dark', isLifestyleOnly: true, promptText: 'Masquerade mask slipping at midnight' },
  { id: 'tp-ad-04', deckName: 'after_dark', isLifestyleOnly: true, promptText: 'Bubbles overflowing the hot tub' },
  { id: 'tp-ad-05', deckName: 'after_dark', isLifestyleOnly: true, promptText: 'Do Not Disturb sign spinning on the doorknob' },
  { id: 'tp-ad-06', deckName: 'after_dark', isLifestyleOnly: true, promptText: 'Truth or Dare gone slightly off-script' },
  { id: 'tp-ad-07', deckName: 'after_dark', isLifestyleOnly: true, promptText: 'Blindfolded taste-testing mystery cocktails' },
  { id: 'tp-ad-08', deckName: 'after_dark', isLifestyleOnly: true, promptText: 'Accidentally locking yourself on the balcony' },
  { id: 'tp-ad-09', deckName: 'after_dark', isLifestyleOnly: true, promptText: 'Spin the bottle landing on the host' },
  { id: 'tp-ad-10', deckName: 'after_dark', isLifestyleOnly: true, promptText: 'Champagne toast in fuzzy slippers' },
  { id: 'tp-ad-11', deckName: 'after_dark', isLifestyleOnly: true, promptText: 'Flirting across a crowded velvet lounge' },
  { id: 'tp-ad-12', deckName: 'after_dark', isLifestyleOnly: true, promptText: 'Late checkout panic at 12:05 PM' },
  { id: 'tp-ad-13', deckName: 'after_dark', isLifestyleOnly: true, promptText: 'Candlelight dinner setting off the smoke alarm' },
  { id: 'tp-ad-14', deckName: 'after_dark', isLifestyleOnly: true, promptText: 'Sneaking back from the midnight pool' },
  { id: 'tp-ad-15', deckName: 'after_dark', isLifestyleOnly: true, promptText: 'Penthouse elevator stopping on every floor' },
  { id: 'tp-ad-16', deckName: 'after_dark', isLifestyleOnly: true, promptText: 'Silk robe caught in the hotel door' },
  { id: 'tp-ad-17', deckName: 'after_dark', isLifestyleOnly: true, promptText: 'Slow dancing in the kitchen at 2 AM' },
  { id: 'tp-ad-18', deckName: 'after_dark', isLifestyleOnly: true, promptText: 'Body paint handprint on the mirror' },
  { id: 'tp-ad-19', deckName: 'after_dark', isLifestyleOnly: true, promptText: 'Speed dating bell ringing mid-sentence' },
  { id: 'tp-ad-20', deckName: 'after_dark', isLifestyleOnly: true, promptText: 'Mystery crush sending a sparkling drink' },
];

export function getAvailableTelestrationsDecks(
  isLifestyleEvent: boolean
): TelestrationsDeckDefinition[] {
  return TELESTRATIONS_DECKS.filter(
    (deck) => isLifestyleEvent || !deck.isLifestyleOnly
  );
}

export function getPromptsForDeck(
  deckId: TelestrationsDeckId,
  isLifestyleEvent: boolean,
  sourcePrompts: TelestrationsPrompt[] = TELESTRATIONS_PROMPTS
): TelestrationsPrompt[] {
  const safePool = sourcePrompts.filter(
    (prompt) => isLifestyleEvent || !prompt.isLifestyleOnly
  );
  if (deckId === 'mixed' || deckId === 'custom') {
    return safePool;
  }
  const filtered = safePool.filter((prompt) => prompt.deckName === deckId);
  return filtered.length > 0 ? filtered : safePool;
}

function shuffleStrings(items: string[]): string[] {
  const arr = [...items];
  for (let i = arr.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1));
    const tmp = arr[i];
    arr[i] = arr[j];
    arr[j] = tmp;
  }
  return arr;
}

export function pickUniqueSeedPrompts(
  count: number,
  deckId: TelestrationsDeckId,
  isLifestyleEvent: boolean,
  customPromptsText = '',
  sourcePrompts: TelestrationsPrompt[] = TELESTRATIONS_PROMPTS,
  usedPromptTexts: string[] = []
): { prompts: string[]; nextUsed: string[] } {
  const targetCount = Math.max(0, count);
  if (targetCount === 0) {
    return { prompts: [], nextUsed: usedPromptTexts };
  }

  const chosen: string[] = [];
  const chosenLower = new Set<string>();

  if (deckId === 'custom') {
    const customLines = customPromptsText
      .split(/\r?\n/)
      .map((line) => line.trim())
      .filter((line) => line.length > 0);
    const shuffledCustom = shuffleStrings(customLines);
    for (const line of shuffledCustom) {
      const key = line.toLowerCase();
      if (!chosenLower.has(key)) {
        chosen.push(line);
        chosenLower.add(key);
        if (chosen.length >= targetCount) break;
      }
    }
  }

  const poolPrompts = getPromptsForDeck(
    deckId === 'custom' ? 'standard' : deckId,
    isLifestyleEvent,
    sourcePrompts
  ).map((p) => p.promptText);

  const usedLower = new Set(usedPromptTexts.map((t) => t.trim().toLowerCase()));
  const freshCandidates = shuffleStrings(
    poolPrompts.filter((p) => !usedLower.has(p.trim().toLowerCase()) && !chosenLower.has(p.trim().toLowerCase()))
  );
  const recycledCandidates = shuffleStrings(
    poolPrompts.filter((p) => usedLower.has(p.trim().toLowerCase()) && !chosenLower.has(p.trim().toLowerCase()))
  );

  for (const candidate of [...freshCandidates, ...recycledCandidates]) {
    if (chosen.length >= targetCount) break;
    const key = candidate.trim().toLowerCase();
    if (!chosenLower.has(key)) {
      chosen.push(candidate);
      chosenLower.add(key);
    }
  }

  // Fallback if an extraordinary player count exceeds the deck size
  let safetyIndex = 1;
  while (chosen.length < targetCount) {
    const base = poolPrompts[safetyIndex % Math.max(1, poolPrompts.length)] || 'Mystery Sketch';
    chosen.push(`${base} #${safetyIndex}`);
    safetyIndex += 1;
  }

  const newlyUsed = chosen.filter((t) => !usedLower.has(t.trim().toLowerCase()));
  const nextUsed =
    freshCandidates.length >= targetCount
      ? [...usedPromptTexts, ...newlyUsed]
      : [...chosen];

  return { prompts: chosen, nextUsed };
}

/**
 * Computes deterministic ring sizing so every chain always starts on Draw (step 1)
 * and ends on Guess (even totalSteps) with zero repeat assignments per player.
 */
export function computeChainPlan(
  playerCount: number,
  lengthMode: 'auto' | 'full'
): { totalSteps: number; ringStartOffset: number } {
  if (playerCount < 2) {
    return { totalSteps: 0, ringStartOffset: 0 };
  }
  const ringStartOffset = playerCount % 2 === 1 ? 1 : 0;
  const maxEvenSteps = playerCount % 2 === 1 ? playerCount - 1 : playerCount;
  const totalSteps =
    lengthMode === 'auto' ? Math.min(6, maxEvenSteps) : maxEvenSteps;

  return {
    totalSteps: Math.max(2, totalSteps),
    ringStartOffset,
  };
}

/**
 * Given a chainIndex (0..N-1) and stepNumber (1..totalSteps), returns the playerIndex (0..N-1)
 * responsible for authoring that step.
 */
export function getAuthorIndex(
  chainIndex: number,
  stepNumber: number,
  playerCount: number,
  ringStartOffset: number
): number {
  if (playerCount <= 0) return 0;
  return (
    ((chainIndex + ringStartOffset + stepNumber - 1) % playerCount + playerCount) %
    playerCount
  );
}

/**
 * Exact inverse of getAuthorIndex: given a playerIndex (0..N-1) and stepNumber (1..totalSteps),
 * returns the chainIndex (0..N-1) assigned to that player on that step.
 */
export function getAssignedChainIndex(
  playerIndex: number,
  stepNumber: number,
  playerCount: number,
  ringStartOffset: number
): number {
  if (playerCount <= 0) return 0;
  return (
    ((playerIndex - ringStartOffset - stepNumber + 1) % playerCount + playerCount) %
    playerCount
  );
}

export function normalizeGuessComparison(a: string, b: string): boolean {
  const clean = (val: string) =>
    val
      .toLowerCase()
      .replace(/[^a-z0-9\s]/g, ' ')
      .replace(/\s+/g, ' ')
      .trim();

  const na = clean(a);
  const nb = clean(b);
  if (!na || !nb) return false;
  return na === nb;
}
