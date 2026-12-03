import Phaser from 'phaser';
import { board, nodes, route, type MallNode } from '../game/board';
import { currentPlayer, isClosed, price, type GameState } from '../game/rules';

export type FloorView = 'all' | '0' | '1';
export const playerColors = [0xff6ac1, 0x52e6d3, 0xffcb66, 0xa999ff];
const textStyle = { fontFamily: 'Arial, sans-serif', color: '#f5f2ff' };
const cardHeight = 120;
const floorGap = 60;

export class MallScene extends Phaser.Scene {
  private layer?: Phaser.GameObjects.Container;
  private tokens: Phaser.GameObjects.Container[] = [];
  private state?: GameState;
  private selection?: string;
  private ready = false;
  private focus: FloorView = '0';
  private zoomFactor = 1;
  private animationGeneration = 0;
  private moving = false;
  private layoutWidth = 0;
  private layoutHeight = 0;
  private drag?: { x: number; y: number; scrollX: number; scrollY: number };

  constructor(
    private select: (id: string) => void,
    private onViewChange: (floor: FloorView) => void,
  ) { super('mall'); }

  create() {
    this.ready = true;
    this.layoutWidth = this.scale.width;
    this.layoutHeight = this.scale.height;
    this.scale.on('resize', () => {
      if (this.scale.width === this.layoutWidth && this.scale.height === this.layoutHeight) return;
      this.layoutWidth = this.scale.width;
      this.layoutHeight = this.scale.height;
      if (this.moving) this.tweens.getTweens().forEach(tween => tween.stop());
      this.fit();
      if (this.state) this.draw(this.state, this.selection);
    });
    this.input.on('pointerdown', (pointer: Phaser.Input.Pointer) => {
      this.drag = { x: pointer.x, y: pointer.y, scrollX: this.cameras.main.scrollX, scrollY: this.cameras.main.scrollY };
    });
    this.input.on('pointermove', (pointer: Phaser.Input.Pointer) => {
      if (!pointer.isDown || !this.drag) return;
      const camera = this.cameras.main;
      camera.scrollX = this.drag.scrollX - (pointer.x - this.drag.x) / camera.zoom;
      camera.scrollY = this.drag.scrollY - (pointer.y - this.drag.y) / camera.zoom;
    });
    this.input.on('wheel', (_pointer: unknown, _objects: unknown, _dx: number, dy: number) => this.zoom(dy > 0 ? -0.1 : 0.1));
    this.fit();
    this.onViewChange(this.focus);
    if (this.state) this.draw(this.state);
    document.getElementById('board-loading')?.remove();
  }

  private floorOffset(floor: number) { return floor * (this.scale.width + floorGap); }
  private cardWidth() { return Math.min(290, (this.scale.width - 96) / 2); }
  private facadePoint(floor: number, index: number) {
    const left = index <= 5;
    const row = left ? index : 11 - index;
    const half = this.cardWidth() / 2;
    return {
      x: this.floorOffset(floor) + (left ? 12 + half : this.scale.width - 12 - half),
      y: 82 + row * ((this.scale.height - 164) / 5),
    };
  }
  private stopPoint(floor: number, index: number) {
    const facade = this.facadePoint(floor, index);
    return { x: facade.x + (index <= 5 ? 1 : -1) * (this.cardWidth() / 2 + 12), y: facade.y };
  }
  private crossLaneSpacing(floor: number) {
    return (this.stopPoint(floor, 11).x - this.stopPoint(floor, 0).x) / 2;
  }
  private point(node: MallNode) {
    if (node.kind !== 'walkway') return this.stopPoint(node.floor, Number(node.id.split('-')[1]));
    const index = Number(node.id.split('-')[2]);
    const a = this.stopPoint(node.floor, index);
    const b = this.stopPoint(node.floor, (index + 1) % 12);
    return { x: (a.x + b.x) / 2, y: (a.y + b.y) / 2 };
  }
  private fit() {
    if (!this.ready) return;
    const width = this.scale.width;
    const camera = this.cameras.main;
    const baseZoom = this.focus === 'all' ? width / (width * 2 + floorGap) : 1;
    camera.setZoom(baseZoom * this.zoomFactor);
    camera.centerOn(this.focus === 'all' ? width + floorGap / 2 : this.floorOffset(Number(this.focus)) + width / 2, this.scale.height / 2);
  }
  view(floor: FloorView) {
    this.focus = floor;
    this.zoomFactor = 1;
    this.fit();
    this.onViewChange(floor);
    if (this.state) this.draw(this.state, this.selection);
  }
  zoom(amount: number) { this.zoomFactor = Phaser.Math.Clamp(this.zoomFactor + amount, 0.7, 2.2); this.fit(); }
  cancelAnimation() {
    this.animationGeneration++;
    this.moving = false;
    if (this.ready) this.tweens.getTweens().forEach(tween => tween.stop());
  }

  private hit(node: MallNode, x: number, y: number, width: number, height: number) {
    const zone = this.add.zone(x, y, width, height).setInteractive({ useHandCursor: true });
    zone.on('pointerup', (pointer: Phaser.Input.Pointer) => {
      if (this.drag && Phaser.Math.Distance.Between(this.drag.x, this.drag.y, pointer.x, pointer.y) > 10) return;
      this.select(node.id);
    });
    return zone;
  }

  draw(state: GameState, selection?: string) {
    const followPlayer = !this.state || this.state.current !== state.current
      || currentPlayer(this.state).position !== currentPlayer(state).position;
    this.state = state;
    this.selection = selection;
    if (followPlayer) {
      this.focus = String(board.get(currentPlayer(state).position)!.floor) as FloorView;
      this.zoomFactor = 1;
      this.fit();
    }
    this.onViewChange(this.focus);
    if (!this.ready) return;
    this.layer?.destroy(true);
    this.layer = this.add.container(0, 0);
    this.tokens = [];
    const add = <T extends Phaser.GameObjects.GameObject>(object: T): T => { this.layer!.add(object); return object; };
    const visibleNodes = nodes.filter(node => this.focus === 'all' || String(node.floor) === this.focus);
    const player = currentPlayer(state);
    const needed = player.list.filter(id => !player.bought.includes(id));
    const selectedPath = selection && state.phase === 'move' ? route(player.position, selection) : [];
    for (const floor of [0, 1]) {
      if (this.focus !== 'all' && String(floor) !== this.focus) continue;
      const offset = this.floorOffset(floor);
      const width = this.scale.width, height = this.scale.height;
      const corridorX = offset + 12 + this.cardWidth();
      const corridorWidth = width - 24 - this.cardWidth() * 2;
      const floorArt = add(this.add.graphics());
      floorArt.fillStyle(0x171629).fillRoundedRect(offset + 2, 4, width - 4, height - 8, 24);
      floorArt.lineStyle(4, floor ? 0x7d70b7 : 0xb3689c, 0.7).strokeRoundedRect(offset + 5, 7, width - 10, height - 14, 21);
      floorArt.fillStyle(0x302a3d).fillRoundedRect(offset + 12, 28, width - 24, height - 56, 12);
      for (let row = 0; row < 5; row++) {
        const y = 82 + (row + 0.5) * ((height - 164) / 5);
        floorArt.lineStyle(2, 0x655b6b).lineBetween(offset + 12, y, corridorX, y);
        floorArt.lineBetween(corridorX + corridorWidth, y, offset + width - 12, y);
      }
      floorArt.fillStyle(0x554c61).fillRoundedRect(corridorX, 28, corridorWidth, height - 56, Math.min(30, corridorWidth / 2));
      floorArt.fillStyle(0x3f3b50).fillRoundedRect(corridorX + 5, 33, corridorWidth - 10, height - 66, Math.min(25, corridorWidth / 2 - 5));
      for (let y = 52; y < height - 35; y += 34) {
        floorArt.lineStyle(1, 0xb9a7bc, 0.15).lineBetween(corridorX + 8, y, corridorX + corridorWidth - 8, y);
      }
      if (corridorWidth >= 120) {
        const x = offset + width / 2, y = height / 2;
        floorArt.fillStyle(0x252236).fillEllipse(x, y + 6, 116, 64);
        floorArt.fillStyle(0xc3acbb).fillEllipse(x, y, 108, 58);
        floorArt.fillStyle(0x256079).fillEllipse(x, y, 88, 42);
        floorArt.fillStyle(0x66e8d2, 0.8).fillEllipse(x, y - 3, 35, 14);
        floorArt.lineStyle(2, 0xb7fff2, 0.75).strokeEllipse(x, y - 2, 49, 18);
        for (const dy of [-185, 185]) {
          floorArt.fillStyle(0x252236).fillEllipse(x, y + dy + 5, 48, 23);
          floorArt.fillStyle(0xd0a8a0).fillEllipse(x, y + dy, 42, 20);
          floorArt.fillStyle(0x438e77).fillCircle(x - 6, y + dy - 1, 8).fillCircle(x + 6, y + dy - 3, 9);
          floorArt.fillStyle(0x7dc7a1).fillCircle(x, y + dy - 6, 7);
        }
      }
    }
    const path = add(this.add.graphics());
    for (const node of visibleNodes) {
      for (const link of node.links) {
        const other = board.get(link)!;
        if (other.floor !== node.floor || node.id > other.id) continue;
        const a = this.point(node), b = this.point(other);
        path.lineStyle(6, 0xe7d2c0, 0.7).lineBetween(a.x, a.y, b.x, b.y);
        path.lineStyle(2, 0xffffff, 0.45).lineBetween(a.x, a.y, b.x, b.y);
      }
    }
    for (let i = 1; i < selectedPath.length; i++) {
      const a = board.get(selectedPath[i - 1])!, b = board.get(selectedPath[i])!;
      if (a.floor !== b.floor || (this.focus !== 'all' && String(a.floor) !== this.focus)) continue;
      const from = this.point(a), to = this.point(b);
      path.lineStyle(6, 0x66e8d2).lineBetween(from.x, from.y, to.x, to.y);
    }

    for (const node of visibleNodes) {
      const p = this.point(node);
      const steps = route(player.position, node.id).length - 1;
      const canMove = state.phase === 'move' && steps <= state.spin;
      const chosen = selection === node.id;
      const g = add(this.add.graphics());
      if (node.kind === 'walkway') {
        const index = Number(node.id.split('-')[2]);
        const crossesConcourse = index === 5 || index === 11;
        const spacing = this.crossLaneSpacing(node.floor);
        const radius = crossesConcourse ? Math.min(18, Math.max(10, spacing - 14)) : 18;
        g.fillStyle(chosen ? 0xffffff : canMove ? 0x66e8d2 : 0x37314d)
          .fillCircle(p.x, p.y, radius)
          .lineStyle(2, chosen ? 0xffffff : canMove ? 0xaffff0 : 0x988bae)
          .strokeCircle(p.x, p.y, radius);
        add(this.add.text(p.x, p.y, canMove ? String(steps) : '·', {
          ...textStyle, fontSize: canMove ? '15px' : '20px', fontStyle: 'bold',
          color: canMove || chosen ? '#102622' : '#d2c8e3',
        }).setOrigin(0.5));
        add(this.hit(node, p.x, p.y, crossesConcourse ? Math.min(44, spacing) : 44, 44));
        continue;
      }
      const width = this.cardWidth();
      const index = Number(node.id.split('-')[1]);
      const facade = this.facadePoint(node.floor, index);
      const x = facade.x - width / 2, y = facade.y - cardHeight / 2;
      const color = node.store?.color ?? (node.kind === 'atm' ? 0x66e8d2 : node.kind === 'event' ? 0xffcb66 : 0xb5a6ff);
      const closed = node.store && isClosed(state, node.store.id);
      const title = node.store?.name ?? (node.kind === 'event' ? 'Mall moment' : node.kind === 'atm' ? 'Cash Flash ATM' : node.name);
      const detail = node.store
        ? closed ? 'CLOSED' : `${node.store.item}  ·  $${price(state, node.store)}`
        : node.kind === 'event' ? 'Draw an event'
          : node.kind === 'atm' ? 'Withdraw $100'
            : `To Level ${2 - node.floor} · 1 step`;
      const fontSize = width < 120 ? 12 : width < 155 ? 13 : 15;
      const fixtureY = y + cardHeight / 2;
      if (node.store) {
        g.fillStyle(0x100e20).fillRect(x + 2, y + 4, width - 4, cardHeight - 4);
        g.fillStyle(0x766479).fillRect(x + 4, y + 5, width - 8, cardHeight - 8);
        g.fillStyle(0x3a3149).fillRect(x + 7, y + 8, width - 14, cardHeight - 14);
        g.fillStyle(color, closed ? 0.3 : 0.7).fillRect(x + 7, y + 8, width - 14, 32);
        g.fillStyle(0x181528, 0.85).fillRect(x + 7, y + 42, width - 14, cardHeight - 78);
        g.fillStyle(0x99858e, 0.7).fillRect(x + 10, y + 47, 7, cardHeight - 88).fillRect(x + width - 17, y + 47, 7, cardHeight - 88);
        g.fillStyle(color, 0.65).fillRect(x + 22, fixtureY - 5, Math.max(10, width - 44), 5);
        g.fillRect(x + 22, fixtureY + 5, Math.max(10, width - 44), 5);
        const doorX = index <= 5 ? x + width - 4 : x;
        g.lineStyle(4, 0xcbb8ab).lineBetween(doorX, fixtureY - 18, doorX, fixtureY + 18);
      } else {
        if (node.kind === 'event') {
          g.fillStyle(0x9b713a).fillCircle(facade.x, fixtureY, 15);
          add(this.add.text(facade.x, fixtureY, '?', { ...textStyle, color: '#fff2bd', fontSize: '20px', fontStyle: 'bold' }).setOrigin(0.5));
        } else if (node.kind === 'atm') {
          g.fillStyle(0x377b70).fillRoundedRect(facade.x - 16, fixtureY - 13, 32, 26, 4);
          g.fillStyle(0xb7fff2).fillRect(facade.x - 10, fixtureY - 9, 20, 7);
          g.fillStyle(0x122b31).fillRect(facade.x - 8, fixtureY + 4, 16, 3);
        } else if (node.kind === 'escalator') {
          g.fillStyle(0x7e7793).fillRoundedRect(facade.x - 21, fixtureY - 15, 42, 30, 8);
          for (let step = 0; step < 4; step++) {
            g.lineStyle(2, 0xd8d1e4).lineBetween(facade.x - 14, fixtureY - 10 + step * 6, facade.x + 14, fixtureY - 10 + step * 6);
          }
        } else {
          g.fillStyle(0x7e7793).fillRoundedRect(facade.x - 19, fixtureY - 16, 38, 32, 4);
          g.lineStyle(2, 0xd8d1e4).strokeRect(facade.x - 13, fixtureY - 11, 26, 22);
          g.lineBetween(facade.x, fixtureY - 11, facade.x, fixtureY + 11);
        }
      }
      if (chosen || canMove) {
        g.lineStyle(3, chosen ? 0xffffff : 0x66e8d2).strokeRoundedRect(x + 2, y + 3, width - 4, cardHeight - 5, 7);
      }
      add(this.add.text(facade.x, y + (node.store ? 10 : 9), title, {
        ...textStyle, fontSize: `${fontSize}px`, fontStyle: 'bold', align: 'center',
        color: node.store && !closed ? '#161324' : '#f5f2ff',
        wordWrap: { width: width - 18 }, maxLines: 2,
      }).setOrigin(0.5, 0));
      add(this.add.text(facade.x, y + cardHeight - 30, detail, {
        ...textStyle, color: closed ? '#ffb2b9' : '#f5f2ff', align: 'center',
        fontSize: `${width < 155 ? 11 : 12}px`,
        wordWrap: { width: width - 15 }, maxLines: 2,
      }).setOrigin(0.5, 0));
      if (node.store && needed.includes(node.store.id)) {
        g.fillStyle(0xffcb66).fillCircle(x + width - 10, y + 5, 8);
        add(this.add.text(x + width - 10, y + 5, '!', { ...textStyle, color: '#1b1529', fontSize: '12px', fontStyle: 'bold' }).setOrigin(0.5));
      }
      g.fillStyle(chosen ? 0xffffff : canMove ? 0x66e8d2 : 0xc4b5a7).fillCircle(p.x, p.y, canMove ? 13 : 7);
      g.lineStyle(2, chosen ? 0xffffff : canMove ? 0xaffff0 : 0xf6e8d8).strokeCircle(p.x, p.y, canMove ? 13 : 7);
      if (canMove) add(this.add.text(p.x, p.y, String(steps), { ...textStyle, color: '#102622', fontSize: '12px', fontStyle: 'bold' }).setOrigin(0.5));
      add(this.hit(node, facade.x, facade.y, width, cardHeight));
      const endOfConcourse = index === 0 || index === 5 || index === 6 || index === 11;
      add(this.hit(node, p.x, p.y, endOfConcourse ? Math.min(30, this.crossLaneSpacing(node.floor)) : 30, 30));
    }

    for (const entry of state.players) {
      const p = this.point(board.get(entry.position)!);
      const token = this.add.container(p.x, p.y);
      token.setVisible(this.focus === 'all' || String(board.get(entry.position)!.floor) === this.focus);
      token.add(this.add.circle(0, 0, entry.id === state.current ? 12 : 10, playerColors[entry.id]).setStrokeStyle(2, 0xffffff));
      token.add(this.add.text(0, 0, String(entry.id + 1), { ...textStyle, color: '#151026', fontSize: '12px', fontStyle: 'bold' }).setOrigin(0.5));
      token.setPosition(p.x + (entry.id % 2 ? 12 : -12), p.y - 22 - Math.floor(entry.id / 2) * 19);
      add(token);
      this.tokens[entry.id] = token;
    }
  }

  async animateMove(player: number, from: string, to: string) {
    if (!this.ready || !this.tokens[player]) return;
    const generation = this.animationGeneration;
    this.moving = true;
    const steps = route(from, to).slice(1);
    try {
      if (this.focus !== 'all') this.view(String(board.get(from)!.floor) as FloorView);
      for (const id of steps) {
        if (generation !== this.animationGeneration) return;
        const floor = String(board.get(id)!.floor) as FloorView;
        const crossingFloors = this.focus !== 'all' && this.focus !== floor;
        if (crossingFloors) this.view(floor);
        const token = this.tokens[player];
        if (!token.active) return;
        const point = this.point(board.get(id)!);
        token.setVisible(true);
        if (crossingFloors) token.setPosition(point.x, point.y);
        await new Promise<void>(resolve => {
          this.tweens.add({ targets: token, x: point.x, y: point.y, duration: 130, ease: 'Sine.easeInOut', onComplete: () => resolve(), onStop: () => resolve() });
        });
      }
    } finally {
      if (generation === this.animationGeneration) this.moving = false;
    }
  }
}
