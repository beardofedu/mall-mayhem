import { board, distance, nodes, stores, storeNode, type ShoppingItem, type Store } from './board';

export type Difficulty = 'human' | 'easy' | 'medium' | 'hard';
export type Phase = 'handoff' | 'spin' | 'move' | 'action' | 'event' | 'over';
export type EventKind = 'sale' | 'clearance' | 'bankClosed' | 'bankOpen' | 'teleport' | 'wallet' | 'closed' | 'swap';
export const eventKinds: EventKind[] = ['sale', 'clearance', 'bankClosed', 'bankOpen', 'teleport', 'wallet', 'closed', 'swap'];
export interface PlayerConfig { name: string; control: Difficulty }
export interface Player extends PlayerConfig { id: number; position: string; cash: number; list: string[]; bought: string[] }
export interface Offer { store: string; discount: number; until: number }
export interface GameState {
  players: Player[];
  inventory: Record<string, ShoppingItem>;
  current: number;
  turn: number;
  phase: Phase;
  spin: number;
  offers: Offer[];
  closed: Record<string, number>;
  bankUntil: number;
  deck: EventKind[];
  event?: EventKind;
  winner?: number;
  message: string;
  log: string[];
}
export type Action =
  | { type: 'ready' } | { type: 'spin' } | { type: 'move'; to: string }
  | { type: 'buy' } | { type: 'withdraw' } | { type: 'end' }
  | { type: 'event'; target?: string };
export type Random = () => number;

export function shuffled<T>(items: readonly T[], random: Random): T[] {
  const result = [...items];
  for (let i = result.length - 1; i > 0; i--) {
    const j = Math.floor(random() * (i + 1));
    [result[i], result[j]] = [result[j], result[i]];
  }
  return result;
}

export function createGame(config: PlayerConfig[], random: Random = Math.random, previousInventory?: GameState['inventory']): GameState {
  if (config.length < 2 || config.length > 4) throw new Error('Choose two to four players.');
  const players = config.map((entry, id): Player => {
    const pool = shuffled(stores, random);
    const list = [...pool.filter(s => storeNode(s.id).floor === 0).slice(0, 3),
      ...pool.filter(s => storeNode(s.id).floor === 1).slice(0, 3)].map(s => s.id);
    return { ...entry, name: entry.name.trim().slice(0, 20) || `Shopper ${id + 1}`, id, position: '0-0', cash: 200, list, bought: [] };
  });
  const inventory = Object.fromEntries(stores.map(store => {
    const choices = store.items.filter(item => item.name !== previousInventory?.[store.id]?.name);
    return [store.id, { ...choices[Math.floor(random() * choices.length)] }];
  }));
  return {
    players, inventory, current: 0, turn: 0, phase: players[0].control === 'human' ? 'handoff' : 'spin',
    spin: 0, offers: [], closed: {}, bankUntil: 0, deck: shuffled(eventKinds, random),
    message: 'Welcome to the neon shopping showdown. Six finds. One winner. Let it glow!',
    log: [],
  };
}

export const currentPlayer = (state: GameState) => state.players[state.current];
export const remaining = (state: GameState, until: number) => Math.max(0, until - state.turn);
export const isClosed = (state: GameState, store: string) => (state.closed[store] ?? 0) > state.turn;
export const bankClosed = (state: GameState) => state.bankUntil > state.turn;
export function price(state: GameState, store: Store): number {
  const discount = Math.max(0, ...state.offers.filter(o => o.store === store.id && o.until > state.turn).map(o => o.discount));
  return Math.max(1, Math.round(store.price * (1 - discount)));
}
export function purchaseProblem(state: GameState): string | undefined {
  const player = currentPlayer(state);
  const store = board.get(player.position)?.store;
  if (!store) return 'This is not a store.';
  if (isClosed(state, store.id)) return `Store closed for ${remaining(state, state.closed[store.id])} more turns.`;
  if (!player.list.includes(store.id)) return 'Not on your shopping list. Save that cash!';
  if (player.bought.includes(store.id)) return 'Already in your bag.';
  if (player.cash < price(state, store)) return 'Not enough cash. Visit a Cash Flash ATM.';
}

function say(state: GameState, message: string) {
  state.message = message;
  state.log = [message, ...state.log].slice(0, 20);
}
function finishTurn(state: GameState) {
  state.turn++;
  state.current = (state.current + 1) % state.players.length;
  state.spin = 0;
  state.event = undefined;
  state.offers = state.offers.filter(o => o.until > state.turn);
  state.closed = Object.fromEntries(Object.entries(state.closed).filter(([, until]) => until > state.turn));
  state.phase = currentPlayer(state).control === 'human' ? 'handoff' : 'spin';
}
export function eventTargets(state: GameState): { value: string; label: string }[] {
  if (state.event === 'teleport') return nodes.map(n => ({ value: n.id, label: `${n.name} · L${n.floor + 1}` }));
  if (state.event === 'swap') return state.players.filter(p => p.id !== state.current).map(p => ({ value: String(p.id), label: p.name }));
  return [];
}

// Returns a new state only on a legal transition. UI and AI share this boundary.
export function act(state: GameState, action: Action, random: Random = Math.random): GameState {
  if (state.phase === 'over') throw new Error('This race is already finished.');
  const next = structuredClone(state);
  const player = currentPlayer(next);
  const invalid = () => { throw new Error(`Action ${action.type} is not allowed during ${state.phase}.`); };
  switch (action.type) {
    case 'ready':
      if (state.phase !== 'handoff') return invalid();
      next.phase = 'spin';
      break;
    case 'spin':
      if (state.phase !== 'spin') return invalid();
      next.spin = 1 + Math.floor(random() * 6);
      next.phase = 'move';
      say(next, `${player.name}, you spun ${next.spin}! Pick your next stop.`);
      break;
    case 'move': {
      if (state.phase !== 'move') return invalid();
      if (!board.has(action.to) || distance(player.position, action.to) > state.spin) throw new Error('That destination is out of reach.');
      player.position = action.to;
      const node = board.get(action.to)!;
      if (node.kind === 'event') {
        if (!next.deck.length) next.deck = shuffled(eventKinds, random);
        next.event = next.deck.shift()!;
        next.phase = 'event';
        say(next, `Mall moment! ${eventTitle[next.event]}`);
      } else {
        next.phase = 'action';
        say(next, `${player.name} arrived at ${node.name}.`);
      }
      break;
    }
    case 'buy': {
      if (state.phase !== 'action') return invalid();
      const problem = purchaseProblem(next);
      if (problem) throw new Error(problem);
      const store = board.get(player.position)!.store!;
      const cost = price(next, store);
      player.cash -= cost;
      player.bought.push(store.id);
      next.offers = next.offers.filter(o => !(o.store === store.id && o.discount === 0.5));
      say(next, `${player.name} bagged ${next.inventory[store.id].name} for $${cost}. That's ${player.bought.length} of 6. Big bag energy!`);
      if (player.bought.length === 6) {
        next.winner = player.id;
        next.phase = 'over';
        say(next, `${player.name} wins! Six finds, zero chill. The mall is yours!`);
      } else finishTurn(next);
      break;
    }
    case 'withdraw':
      if (state.phase !== 'action' || board.get(player.position)!.kind !== 'atm') return invalid();
      if (bankClosed(next)) throw new Error('The bank is closed. Try again after it reopens.');
      player.cash += 100;
      say(next, `${player.name} flashed their card. $100 cash secured. Back to the bargains!`);
      finishTurn(next);
      break;
    case 'end':
      if (state.phase !== 'action') return invalid();
      say(next, `${player.name} is passing the shopping spotlight.`);
      finishTurn(next);
      break;
    case 'event': {
      if (state.phase !== 'event' || !next.event) return invalid();
      const targets = eventTargets(next);
      if (targets.length && !targets.some(t => t.value === action.target)) throw new Error('Choose a valid event target.');
      const store = stores[Math.floor(random() * stores.length)];
      const until = next.turn + next.players.length + 1;
      switch (next.event) {
        case 'sale':
        case 'clearance': {
          const clearance = next.event === 'clearance';
          next.offers.push({ store: store.id, discount: clearance ? 0.5 : 0.3, until: next.turn + next.players.length * 2 + 1 });
          say(next, `${store.name}: ${clearance ? '50% clearance! Next purchase only' : '30% sale for everyone'} for up to two rounds. Deal alert!`);
          break;
        }
        case 'bankClosed':
          next.bankUntil = until;
          say(next, 'Cash Flash is taking a breather. All ATMs closed for one round.');
          break;
        case 'bankOpen':
          next.bankUntil = 0;
          say(next, 'Cash Flash is back in business. All ATMs open!');
          break;
        case 'wallet': {
          const loss = Math.min(30, player.cash);
          player.cash -= loss;
          say(next, `Wallet wobble! ${player.name} lost $${loss}. The comeback starts now.`);
          break;
        }
        case 'closed':
          next.closed[store.id] = until;
          say(next, `${store.name} is resetting the racks. Closed for one round.`);
          break;
        case 'teleport':
          player.position = action.target!;
          say(next, `${player.name} caught the express. Free move to ${board.get(player.position)!.name}! No landing action.`);
          break;
        case 'swap': {
          const other = next.players[Number(action.target)];
          [player.position, other.position] = [other.position, player.position];
          say(next, `${player.name} and ${other.name} swapped spots. Plot twist! No landing actions.`);
          break;
        }
      }
      finishTurn(next);
      break;
    }
  }
  return next;
}

export const eventTitle: Record<EventKind, string> = {
  sale: 'Sale siren', clearance: 'Clearance craze', bankClosed: 'Bank break',
  bankOpen: 'Cash comeback', teleport: 'Express pass', wallet: 'Wallet wobble',
  closed: 'Rack reset', swap: 'Shopping shuffle',
};
export const eventDescription: Record<EventKind, string> = {
  sale: 'A random store gets a 30% sale for two rounds. Everyone can shop it.',
  clearance: 'A random store gets 50% off its next purchase, for up to two rounds.',
  bankClosed: 'All Cash Flash ATMs close for one round. Keep an eye on your cash.',
  bankOpen: 'All Cash Flash ATMs reopen immediately.',
  teleport: 'Choose any stop in the mall. Move there free, with no landing action.',
  wallet: 'Lose $30, or whatever cash you have left. Your card is safe.',
  closed: 'A random store temporarily closes for one round.',
  swap: 'Choose a rival and swap positions. No extra landing actions.',
};
