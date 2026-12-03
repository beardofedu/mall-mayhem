import { eventTitle, type EventKind, type GameState } from '../game/rules';

// Original DJ Dayglow lines. Loud, playful, and not modeled on any real person.
const breaks = [
  'Cut the music! Cut it!',
  'Hold the phone, hold the bags, hold EVERYTHING!',
  'Whoa whoa whoa, stop the escalators!',
  'Breaking news from the food court, people!',
  'Sirens up, shoppers! Code neon!',
];

const reactions: Record<EventKind, string[]> = {
  sale: ['Price tags are dropping like it is hot! Thirty percent off, go go go!', 'Sale alert! Wallets out, elbows in!'],
  clearance: ['Clearance craze! Half off! I am screaming, the mannequins are screaming!', 'Fifty percent off? Somebody fan me!'],
  bankClosed: ['The ATMs just clocked out! Hope you packed cash, babe!', 'Bank break! No card swipes! Pure chaos!'],
  bankOpen: ['The ATMs are BACK, baby! Cash is flowing like a fountain!', 'Card readers are glowing again! Go get that bread!'],
  teleport: ['Express pass! Zoom zoom, straight through the mall, no lines!', 'Somebody just unlocked warp speed shopping!'],
  wallet: ['Uh oh! Check your pockets, check your soul!', 'Somebody dropped some cash! Tragic! Iconic!'],
  closed: ['Rack reset! A store slammed its gate! The drama!', 'Closed for restock? In THIS economy?'],
  swap: ['Shopping shuffle! Switch it up! Total mall mayhem!', 'Places, everybody! Somebody is about to swap spots!'],
};

const pick = <T>(items: readonly T[], random: () => number) => items[Math.floor(random() * items.length) % items.length];

/** Returns an on-air interruption for big game moments, or undefined for ordinary turns. */
export function hypeLine(previous: GameState, next: GameState, random: () => number = Math.random): string | undefined {
  if (next.phase === 'over' && previous.phase !== 'over' && next.winner !== undefined) {
    const winner = next.players[next.winner].name;
    return `Stop the music! We have a champion! ${winner} bagged all six finds! Confetti! Fireworks! Somebody cue the fog machine!`;
  }
  if (next.phase === 'event' && previous.phase !== 'event' && next.event) {
    const shopper = next.players[next.current].name;
    return `${pick(breaks, random)} ${shopper} just hit a mall moment: ${eventTitle[next.event]}! ${pick(reactions[next.event], random)}`;
  }
}
