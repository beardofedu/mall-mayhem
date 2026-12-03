export type Floor = 0 | 1;
export interface Store {
  id: string;
  name: string;
  item: string;
  price: number;
  color: number;
  icon: string;
}

export const stores: Store[] = [
  { id: 'threads', name: 'Neon Threads', item: 'Windbreaker', price: 55, color: 0xff63c5, icon: 'NT' },
  { id: 'sole', name: 'Sole Search', item: 'High-tops', price: 65, color: 0x5be5d5, icon: 'SS' },
  { id: 'rewind', name: 'Rewind Records', item: 'Mixtape', price: 25, color: 0xffc857, icon: 'RR' },
  { id: 'pixel', name: 'Pixel Palace', item: 'Pocket console', price: 60, color: 0x9b8cff, icon: 'PP' },
  { id: 'glow', name: 'Glow Getter', item: 'Glitter kit', price: 35, color: 0xff91a9, icon: 'GG' },
  { id: 'shade', name: 'Shade Parade', item: 'Neon shades', price: 30, color: 0x66ccff, icon: 'SP' },
  { id: 'orbit', name: 'Orbit Outfitters', item: 'Moon bag', price: 50, color: 0xa39aff, icon: 'OO' },
  { id: 'snack', name: 'Snack to the Future', item: 'Snack hamper', price: 30, color: 0xffa45b, icon: 'SF' },
  { id: 'charm', name: 'Charm School', item: 'Charm bracelet', price: 45, color: 0xff73c9, icon: 'CS' },
  { id: 'kick', name: 'Kickflip Club', item: 'Skate deck', price: 60, color: 0x8de09a, icon: 'KC' },
  { id: 'pop', name: 'Pop & Lock', item: 'Boombox', price: 65, color: 0x64d4ec, icon: 'PL' },
  { id: 'paper', name: 'Paper Moon', item: 'Dream journal', price: 25, color: 0xe7bdff, icon: 'PM' },
];

export interface MallNode {
  id: string;
  name: string;
  floor: Floor;
  x: number;
  y: number;
  kind: 'store' | 'event' | 'atm' | 'escalator' | 'elevator' | 'walkway';
  store?: Store;
  links: string[];
}

// Each floor is a loop. Two opposite connectors create useful cross-floor routes.
const positions = [
  [0, 0], [1, 0], [2, 0], [3, 0], [3, 1],
  [3, 2], [3, 3], [2, 3], [1, 3], [0, 3], [0, 2], [0, 1],
];
const storePositions = [1, 2, 4, 6, 8, 10];
export const nodes: MallNode[] = [];
for (const floor of [0, 1] as const) {
  for (let i = 0; i < 12; i++) {
    const storeIndex = storePositions.indexOf(i);
    const store = storeIndex >= 0 ? stores[floor * 6 + storeIndex] : undefined;
    const kind = store ? 'store' : i === 0 ? 'escalator' : i === 5 ? 'elevator' : i === 9 ? 'atm' : 'event';
    nodes.push({
      id: `${floor}-${i}`, floor, x: positions[i][0], y: positions[i][1], kind, store,
      name: store?.name ?? (kind === 'atm' ? 'Cash Flash ATM' : kind === 'escalator' ? 'Escalator' : kind === 'elevator' ? 'Elevator' : 'Mall moment'),
      links: [`${floor}-${(i + 11) % 12}`, `${floor}-${(i + 1) % 12}`, ...([0, 5].includes(i) ? [`${1 - floor}-${i}`] : [])],
    });
  }
}
// In-between spaces make spinner distance matter without crowding the directory.
for (const floor of [0, 1] as const) {
  for (let i = 0; i < 12; i++) {
    const from = nodes.find(n => n.id === `${floor}-${i}`)!;
    const to = nodes.find(n => n.id === `${floor}-${(i + 1) % 12}`)!;
    const id = `${floor}-walk-${i}`;
    from.links = from.links.map(link => link === to.id ? id : link);
    to.links = to.links.map(link => link === from.id ? id : link);
    nodes.push({
      id, name: `Walkway ${i + 1}`, floor, kind: 'walkway',
      x: (from.x + to.x) / 2, y: (from.y + to.y) / 2, links: [from.id, to.id],
    });
  }
}
export const board = new Map(nodes.map(node => [node.id, node]));
export const storeNode = (id: string) => nodes.find(node => node.store?.id === id)!;

export function route(from: string, to: string): string[] {
  if (!board.has(from) || !board.has(to)) return [];
  const queue = [[from]];
  const seen = new Set([from]);
  for (let i = 0; i < queue.length; i++) {
    const path = queue[i];
    const last = path[path.length - 1];
    if (last === to) return path;
    for (const next of board.get(last)!.links) {
      if (!seen.has(next)) {
        seen.add(next);
        queue.push([...path, next]);
      }
    }
  }
  return [];
}

export const distance = (from: string, to: string) => route(from, to).length - 1;
export const reachable = (from: string, steps: number) => nodes.filter(node => distance(from, node.id) <= steps);
