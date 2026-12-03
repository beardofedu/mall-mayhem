import { board, distance, nodes, reachable, storeNode } from './board';
import { bankClosed, currentPlayer, eventTargets, isClosed, price, purchaseProblem, type Action, type GameState, type Random } from './rules';

function utility(state: GameState, position: string): number {
  const player = currentPlayer(state);
  const outstanding = player.list.filter(id => !player.bought.includes(id));
  const needed = outstanding.map(storeNode);
  const costLeft = needed.reduce((sum, n) => sum + price(state, n.store!), 0);
  const affordable = needed.filter(n => price(state, n.store!) <= player.cash);
  const short = affordable.length === 0;
  const goals = short ? nodes.filter(n => n.kind === 'atm') : affordable;
  let score = -Math.min(...goals.map(n => {
    const closure = n.store && isClosed(state, n.store.id) ? 2 : 0;
    return distance(position, n.id) + closure;
  })) * 12;
  const node = board.get(position)!;
  if (node.store && outstanding.includes(node.store.id)) {
    if (!isClosed(state, node.store.id) && player.cash >= price(state, node.store)) {
      score += 100 + (node.store.price - price(state, node.store)) / 2;
      if (player.control === 'hard') {
        const rest = needed.filter(n => n.id !== position);
        if (rest.length) score -= Math.min(...rest.map(n => distance(position, n.id))) * 3;
        const offer = state.offers.find(o => o.store === node.store!.id);
        if (offer && offer.until - state.turn <= state.players.length) score += 10;
      }
    }
  }
  if (node.kind === 'atm' && !bankClosed(state) && costLeft > player.cash) score += short ? 130 : 40;
  if (node.kind === 'event') score -= 2;
  return score;
}

export function chooseAction(state: GameState, random: Random = Math.random): Action {
  const player = currentPlayer(state);
  switch (state.phase) {
    case 'handoff': return { type: 'ready' };
    case 'spin': return { type: 'spin' };
    case 'move': {
      const destinations = reachable(player.position, state.spin);
      const ranked = destinations.map(n => ({ id: n.id, score: utility(state, n.id) })).sort((a, b) => b.score - a.score);
      const useful = ranked.filter(n => n.score >= ranked[0].score - 20);
      const choice = player.control === 'easy' ? useful[Math.floor(random() * useful.length)] : ranked[0];
      return { type: 'move', to: choice.id };
    }
    case 'action':
      if (!purchaseProblem(state)) return { type: 'buy' };
      if (board.get(player.position)!.kind === 'atm' && !bankClosed(state)) return { type: 'withdraw' };
      return { type: 'end' };
    case 'event': {
      const targets = eventTargets(state);
      if (state.event === 'teleport') targets.sort((a, b) => utility(state, b.value) - utility(state, a.value));
      if (state.event === 'swap') targets.sort((a, b) =>
        utility(state, state.players[Number(b.value)].position) - utility(state, state.players[Number(a.value)].position));
      return { type: 'event', target: targets[0]?.value };
    }
    case 'over': throw new Error('AI cannot act after the race.');
  }
}
