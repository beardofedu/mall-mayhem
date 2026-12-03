export type Floor = 0 | 1;
export interface ShoppingItem {
  name: string;
  artFrame: number;
}
export interface Store {
  id: string;
  name: string;
  items: readonly [ShoppingItem, ShoppingItem, ...ShoppingItem[]];
  price: number;
  color: number;
  icon: string;
}

export const stores: Store[] = [
  { id: 'threads', name: 'Neon Threads', price: 55, color: 0xff63c5, icon: 'NT', items: [
    { name: 'Windbreaker', artFrame: 0 }, { name: 'Bucket hat', artFrame: 1 }, { name: 'Lightning tee', artFrame: 2 },
  ] },
  { id: 'sole', name: 'Sole Search', price: 65, color: 0x5be5d5, icon: 'SS', items: [
    { name: 'High-tops', artFrame: 3 }, { name: 'Roller skates', artFrame: 4 }, { name: 'Platform sneakers', artFrame: 5 },
  ] },
  { id: 'rewind', name: 'Rewind Records', price: 25, color: 0xffc857, icon: 'RR', items: [
    { name: 'Mixtape', artFrame: 6 }, { name: 'Vinyl single', artFrame: 7 }, { name: 'Music poster', artFrame: 8 },
  ] },
  { id: 'pixel', name: 'Pixel Palace', price: 60, color: 0x9b8cff, icon: 'PP', items: [
    { name: 'Pocket console', artFrame: 9 }, { name: 'Arcade joystick', artFrame: 10 }, { name: 'Game cartridge', artFrame: 11 },
  ] },
  { id: 'glow', name: 'Glow Getter', price: 35, color: 0xff91a9, icon: 'GG', items: [
    { name: 'Glitter kit', artFrame: 12 }, { name: 'Nail polish set', artFrame: 13 }, { name: 'Lip gloss trio', artFrame: 14 },
  ] },
  { id: 'shade', name: 'Shade Parade', price: 30, color: 0x66ccff, icon: 'SP', items: [
    { name: 'Neon shades', artFrame: 15 }, { name: 'Star shades', artFrame: 16 }, { name: 'Visor shades', artFrame: 17 },
  ] },
  { id: 'orbit', name: 'Orbit Outfitters', price: 50, color: 0xa39aff, icon: 'OO', items: [
    { name: 'Moon bag', artFrame: 18 }, { name: 'Star backpack', artFrame: 19 }, { name: 'Galaxy cap', artFrame: 20 },
  ] },
  { id: 'snack', name: 'Snack to the Future', price: 30, color: 0xffa45b, icon: 'SF', items: [
    { name: 'Snack hamper', artFrame: 21 }, { name: 'Pretzel box', artFrame: 22 }, { name: 'Candy jar', artFrame: 23 },
  ] },
  { id: 'charm', name: 'Charm School', price: 45, color: 0xff73c9, icon: 'CS', items: [
    { name: 'Charm bracelet', artFrame: 24 }, { name: 'Pendant necklace', artFrame: 25 }, { name: 'Mood ring', artFrame: 26 },
  ] },
  { id: 'kick', name: 'Kickflip Club', price: 60, color: 0x8de09a, icon: 'KC', items: [
    { name: 'Skate deck', artFrame: 27 }, { name: 'Knee pads', artFrame: 28 }, { name: 'Skate helmet', artFrame: 29 },
  ] },
  { id: 'pop', name: 'Pop & Lock', price: 65, color: 0x64d4ec, icon: 'PL', items: [
    { name: 'Boombox', artFrame: 30 }, { name: 'Cassette player', artFrame: 31 }, { name: 'Headphones', artFrame: 32 },
  ] },
  { id: 'paper', name: 'Paper Moon', price: 25, color: 0xe7bdff, icon: 'PM', items: [
    { name: 'Dream journal', artFrame: 33 }, { name: 'Sticker pack', artFrame: 34 }, { name: 'Gel pen set', artFrame: 35 },
  ] },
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
