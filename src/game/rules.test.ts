import { describe, expect, it } from 'vitest';
import { board, distance, nodes, reachable, route, stores, storeNode } from './board';
import { chooseAction } from './ai';
import { act, bankClosed, createGame, currentPlayer, eventKinds, isClosed, price, purchaseProblem, type Difficulty, type EventKind, type GameState } from './rules';

function seeded(seed: number) {
  return () => {
    seed = (seed * 1664525 + 1013904223) >>> 0;
    return seed / 4294967296;
  };
}
const setup = (control: Difficulty = 'human', count = 2, seed = 42) =>
  createGame(Array.from({ length: count }, (_, i) => ({ name: `Shopper ${i + 1}`, control })), seeded(seed));
function atStore(): GameState {
  const state = setup();
  const player = currentPlayer(state);
  player.position = storeNode(player.list[0]).id;
  state.phase = 'action';
  return state;
}
function eventState(event: EventKind): GameState {
  const state = setup();
  state.phase = 'event';
  state.event = event;
  return state;
}
function pass(state: GameState) {
  return act({ ...state, phase: 'action' }, { type: 'end' });
}

describe('mall graph and list generation', () => {
  it('connects every stop in both directions, including one-step floor links', () => {
    for (const node of nodes) {
      for (const link of node.links) expect(board.get(link)!.links).toContain(node.id);
      for (const other of nodes) {
        const path = route(node.id, other.id);
        expect(path[0]).toBe(node.id);
        expect(path.at(-1)).toBe(other.id);
        expect(distance(node.id, other.id)).toBeLessThan(28);
      }
    }
    expect(distance('0-0', '1-0')).toBe(1);
    expect(distance('0-5', '1-5')).toBe(1);
    expect(reachable('0-0', 0).map(n => n.id)).toEqual(['0-0']);
    expect(route('missing', '0-0')).toEqual([]);
  });
  it('deals six distinct items across both floors, with $200 and no shared arrays', () => {
    for (let seed = 1; seed <= 25; seed++) {
      const state = setup('medium', 4, seed);
      for (const player of state.players) {
        expect(player.cash).toBe(200);
        expect(new Set(player.list).size).toBe(6);
        expect(player.list.filter(id => storeNode(id).floor === 0)).toHaveLength(3);
        expect(player.list.filter(id => storeNode(id).floor === 1)).toHaveLength(3);
      }
      expect(state.players[0].list).not.toBe(state.players[1].list);
    }
    expect(() => createGame([{ name: 'solo', control: 'human' }])).toThrow('two to four');
  });
  it('chooses products from each store catalog and keeps them fixed throughout a race', () => {
    const catalogs = structuredClone(stores);
    for (let seed = 1; seed <= 25; seed++) {
      const state = setup('human', 4, seed);
      for (const store of stores) {
        expect(store.items).toContainEqual(state.inventory[store.id]);
        expect(store.items).not.toContain(state.inventory[store.id]);
      }
      const spun = act(act(state, { type: 'ready' }), { type: 'spin' }, seeded(seed));
      expect(spun.inventory).toEqual(state.inventory);
    }
    expect(stores).toEqual(catalogs);
  });
  it('changes every store product on consecutive races, even with identical random draws', () => {
    const config = [{ name: 'One', control: 'human' as const }, { name: 'Two', control: 'human' as const }];
    let previous = createGame(config, seeded(42));
    for (let race = 0; race < 12; race++) {
      const previousInventory = structuredClone(previous.inventory);
      const next = createGame(config, seeded(42), previous.inventory);
      for (const store of stores) {
        expect(next.inventory[store.id].name).not.toBe(previous.inventory[store.id].name);
        expect(next.inventory[store.id].artFrame).not.toBe(previous.inventory[store.id].artFrame);
        expect(store.items).toContainEqual(next.inventory[store.id]);
      }
      expect(previous.inventory).toEqual(previousInventory);
      previous = next;
    }
  });
});

describe('legal turns and purchases', () => {
  it('requires a handoff, spins 1–6, stops early, and rejects repeated or unreachable actions', () => {
    let state = setup();
    expect(() => act(state, { type: 'spin' })).toThrow();
    state = act(state, { type: 'ready' });
    const minSpin = act(state, { type: 'spin' }, () => 0);
    expect(minSpin.spin).toBe(1);
    const spun = act(state, { type: 'spin' }, () => 0.99999);
    expect(spun.spin).toBe(6);
    expect(() => act(spun, { type: 'spin' })).toThrow();
    expect(() => act(minSpin, { type: 'move', to: '1-6' })).toThrow('out of reach');
    expect(() => act(minSpin, { type: 'move', to: 'not-a-stop' })).toThrow();
    expect(act(spun, { type: 'move', to: '0-0' }).phase).toBe('action');
    expect(state.phase).toBe('spin');
  });
  it('only triggers the final stop, drawing and reshuffling event cards there', () => {
    const state = { ...setup(), phase: 'move' as const, spin: 6, deck: ['wallet' as const] };
    currentPlayer(state).position = '0-2';
    const shop = act(state, { type: 'move', to: '0-4' });
    expect(shop.phase).toBe('action');
    expect(shop.deck).toEqual(['wallet']);
    const event = act(state, { type: 'move', to: '0-3' });
    expect(event.phase).toBe('event');
    expect(event.event).toBe('wallet');
    const reshuffle = act({ ...state, deck: [] }, { type: 'move', to: '0-3' }, seeded(2));
    expect(reshuffle.deck).toHaveLength(7);
    expect(eventKinds).toContain(reshuffle.event);
  });
  it('purchases only outstanding items and cash never goes negative', () => {
    const state = atStore();
    const player = currentPlayer(state);
    const store = board.get(player.position)!.store!;
    const next = act(state, { type: 'buy' });
    expect(next.players[0].cash).toBe(200 - store.price);
    expect(next.players[0].bought).toEqual([store.id]);
    expect(next.message).toContain(state.inventory[store.id].name);
    expect(next.inventory).toEqual(state.inventory);
    expect(state.players[0].bought).toEqual([]);
    expect(next.current).toBe(1);
    expect(() => act(next, { type: 'buy' })).toThrow();
    expect(() => act({ ...next, current: 0, phase: 'action' }, { type: 'buy' })).toThrow('Already');
    player.cash = 0;
    expect(() => act(state, { type: 'buy' })).toThrow('Not enough cash');
    expect(player.cash).toBe(0);
    player.cash = 200;
    player.position = storeNode(stores.find(s => !player.list.includes(s.id))!.id).id;
    expect(purchaseProblem(state)).toContain('Not on your');
  });
  it('wins immediately on the sixth item, without advancing to another player', () => {
    const state = atStore();
    const player = currentPlayer(state);
    player.bought = player.list.slice(1);
    const next = act(state, { type: 'buy' });
    expect(next.winner).toBe(0);
    expect(next.phase).toBe('over');
    expect(next.current).toBe(0);
    expect(next.players[0].bought).toHaveLength(6);
    expect(() => act(next, { type: 'end' })).toThrow('already finished');
  });
  it('uses the best discount, rounds to dollars, and consumes only the clearance', () => {
    const state = atStore();
    const store = board.get(currentPlayer(state).position)!.store!;
    state.offers = [
      { store: store.id, discount: 0.3, until: 10 },
      { store: store.id, discount: 0.5, until: 10 },
    ];
    expect(price(state, store)).toBe(Math.round(store.price * 0.5));
    const next = act(state, { type: 'buy' });
    expect(next.offers).toHaveLength(1);
    expect(next.offers[0].discount).toBe(0.3);
    expect(price({ ...state, turn: 10 }, store)).toBe(store.price);
  });
  it('offers repeated $100 card withdrawals but not during bank closures', () => {
    const state = setup();
    state.phase = 'action';
    currentPlayer(state).position = '0-9';
    const next = act(state, { type: 'withdraw' });
    expect(next.players[0].cash).toBe(300);
    expect(next.turn).toBe(1);
    const again = act({ ...next, current: 0, phase: 'action' }, { type: 'withdraw' });
    expect(again.players[0].cash).toBe(400);
    expect(() => act({ ...state, bankUntil: 3 }, { type: 'withdraw' })).toThrow('bank is closed');
    currentPlayer(state).position = '0-0';
    expect(() => act(state, { type: 'withdraw' })).toThrow();
  });
});

describe('mall moments', () => {
  it.each(['sale', 'clearance'] as const)('creates a two-round %s and expires at the exact boundary', event => {
    let state = act(eventState(event), { type: 'event' }, () => 0);
    expect(state.offers[0]).toMatchObject({ store: stores[0].id, discount: event === 'sale' ? 0.3 : 0.5, until: 5 });
    expect(state.turn).toBe(1);
    while (state.turn < 4) state = pass(state);
    expect(state.offers).toHaveLength(1);
    state = pass(state);
    expect(state.offers).toHaveLength(0);
  });
  it('closes stores and ATMs for a full round, then reopens them', () => {
    let state = act(eventState('closed'), { type: 'event' }, () => 0);
    expect(isClosed(state, stores[0].id)).toBe(true);
    expect(isClosed(pass(state), stores[0].id)).toBe(true);
    state = pass(pass(state));
    expect(isClosed(state, stores[0].id)).toBe(false);
    let bank = act(eventState('bankClosed'), { type: 'event' });
    expect(bankClosed(bank)).toBe(true);
    bank = pass(pass(bank));
    expect(bankClosed(bank)).toBe(false);
    const closed = { ...eventState('bankOpen'), bankUntil: 90 };
    expect(bankClosed(act(closed, { type: 'event' }))).toBe(false);
  });
  it('prevents purchases during a temporary store closure', () => {
    const state = atStore();
    const store = board.get(currentPlayer(state).position)!.store!;
    state.closed[store.id] = 3;
    expect(() => act(state, { type: 'buy' })).toThrow('Store closed');
  });
  it.each([0, 10, 200])('caps a wallet loss at available cash (%s)', cash => {
    const state = eventState('wallet');
    currentPlayer(state).cash = cash;
    const next = act(state, { type: 'event' });
    expect(next.players[0].cash).toBe(Math.max(0, cash - 30));
  });
  it('validates teleport targets without triggering another landing event or purchase', () => {
    const state = eventState('teleport');
    expect(() => act(state, { type: 'event', target: 'bogus' })).toThrow('valid event target');
    expect(() => act(state, { type: 'event' })).toThrow();
    const next = act(state, { type: 'event', target: '1-3' });
    expect(next.players[0].position).toBe('1-3');
    expect(next.phase).toBe('handoff');
    expect(next.event).toBeUndefined();
    expect(next.deck).toEqual(state.deck);
  });
  it('swaps with another player without triggering landing actions', () => {
    const state = eventState('swap');
    state.players[1].position = '1-9';
    expect(() => act(state, { type: 'event', target: '0' })).toThrow('valid event target');
    const next = act(state, { type: 'event', target: '1' });
    expect(next.players[0].position).toBe('1-9');
    expect(next.players[1].position).toBe('0-0');
    expect(next.players[0].cash).toBe(200);
    expect(next.phase).toBe('handoff');
  });
});

describe('fair and terminating AI', () => {
  it('does not get stuck at an unaffordable shop when another item is affordable', () => {
    const state = setup('medium');
    const player = currentPlayer(state);
    player.list = ['sole', 'paper', 'threads', 'pop', 'charm', 'orbit'];
    player.bought = ['threads', 'pop', 'charm', 'orbit'];
    player.cash = 25;
    player.position = storeNode('sole').id;
    state.phase = 'move';
    state.spin = 1;
    const choice = chooseAction(state);
    expect(choice.type).toBe('move');
    if (choice.type === 'move') {
      expect(distance(choice.to, storeNode('paper').id)).toBeLessThan(distance(player.position, storeNode('paper').id));
    }
  });
  it.each(['easy', 'medium', 'hard'] as const)('finishes fixed-seed %s races for 2–4 shoppers', difficulty => {
    const turnCounts: number[] = [];
    for (const count of [2, 3, 4]) {
      for (let seed = 1; seed <= 20; seed++) {
        const random = seeded(seed * 97);
        let state = createGame(Array.from({ length: count }, (_, i) => ({ name: `Bot ${i}`, control: difficulty })), random);
        for (let actions = 0; state.phase !== 'over' && actions < 5000; actions++) {
          state = act(state, chooseAction(state, random), random);
          for (const player of state.players) {
            expect(player.cash).toBeGreaterThanOrEqual(0);
            expect(new Set(player.bought).size).toBe(player.bought.length);
          }
        }
        expect(state.phase, `seed ${seed}, players ${count}`).toBe('over');
        expect(state.players[state.winner!].bought).toHaveLength(6);
        turnCounts.push(state.turn + 1);
      }
    }
    console.info(`${difficulty}: ${turnCounts.length} completed races; turns ${Math.min(...turnCounts)}–${Math.max(...turnCounts)}, mean ${Math.round(turnCounts.reduce((a, b) => a + b) / turnCounts.length)}`);
  }, 30000);
});
