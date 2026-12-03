import Phaser from 'phaser';
import { board, nodes, route, type MallNode } from '../game/board';
import { currentPlayer, isClosed, price, type GameState } from '../game/rules';

export type FloorView = 'all' | '0' | '1';
export const playerColors = [0xff6ac1, 0x52e6d3, 0xffcb66, 0xa999ff];
const textStyle = { fontFamily: 'Arial, sans-serif', color: '#f5f2ff' };
const cardHeight = 88;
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
  private cardWidth() { return Math.min(290, (this.scale.width - 80) / 2); }
  private stopPoint(floor: number, index: number) {
    const left = index <= 5;
    const row = left ? index : 11 - index;
    const half = this.cardWidth() / 2;
    return {
      x: this.floorOffset(floor) + (left ? 16 + half : this.scale.width - 16 - half),
      y: 82 + row * ((this.scale.height - 164) / 5),
    };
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
    if (this.scale.width >= 700) {
      for (const floor of [0, 1]) {
        if (this.focus !== 'all' && String(floor) !== this.focus) continue;
        const x = this.floorOffset(floor) + this.scale.width / 2;
        const y = this.scale.height / 2;
        const guide = add(this.add.graphics());
        guide.fillStyle(0x19172c).fillRoundedRect(x - 100, y - 70, 200, 140, 14);
        guide.lineStyle(1, 0x514768).strokeRoundedRect(x - 100, y - 70, 200, 140, 14);
        add(this.add.text(x, y - 45, 'MALL GUIDE', { ...textStyle, color: '#66e8d2', fontSize: '14px', fontStyle: 'bold' }).setOrigin(0.5));
        add(this.add.text(x, y, 'Follow the connected path.\nEach circle is one step.\n\nMint = reachable\n! = on your list', {
          ...textStyle, color: '#d2c8e3', fontSize: '13px', align: 'center', lineSpacing: 4,
        }).setOrigin(0.5));
      }
    }
    const path = add(this.add.graphics());
    for (const node of visibleNodes) {
      for (const link of node.links) {
        const other = board.get(link)!;
        if (other.floor !== node.floor || node.id > other.id) continue;
        const a = this.point(node), b = this.point(other);
        path.lineStyle(10, 0x4b4269).lineBetween(a.x, a.y, b.x, b.y);
        path.lineStyle(2, 0x998bb8).lineBetween(a.x, a.y, b.x, b.y);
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
        g.fillStyle(chosen ? 0xffffff : canMove ? 0x66e8d2 : 0x37314d)
          .fillCircle(p.x, p.y, 18)
          .lineStyle(2, chosen ? 0xffffff : canMove ? 0xaffff0 : 0x988bae)
          .strokeCircle(p.x, p.y, 18);
        add(this.add.text(p.x, p.y, canMove ? String(steps) : '·', {
          ...textStyle, fontSize: canMove ? '15px' : '20px', fontStyle: 'bold',
          color: canMove || chosen ? '#102622' : '#d2c8e3',
        }).setOrigin(0.5));
        add(this.hit(node, p.x, p.y, 44, 44));
        continue;
      }
      const width = this.cardWidth();
      const x = p.x - width / 2, y = p.y - cardHeight / 2;
      const color = node.store?.color ?? (node.kind === 'atm' ? 0x66e8d2 : node.kind === 'event' ? 0xffcb66 : 0xb5a6ff);
      const closed = node.store && isClosed(state, node.store.id);
      g.fillStyle(0x08091a, 0.5).fillRoundedRect(x + 2, y + 5, width, cardHeight, 10);
      g.fillStyle(chosen ? 0x214746 : 0x24223c).fillRoundedRect(x, y, width, cardHeight, 10);
      g.lineStyle(chosen ? 3 : canMove ? 3 : 1.5, chosen ? 0xffffff : canMove ? 0x66e8d2 : color, chosen || canMove ? 1 : 0.65)
        .strokeRoundedRect(x, y, width, cardHeight, 10);
      g.fillStyle(color, closed ? 0.5 : 1).fillRoundedRect(x + 2, y + 2, 6, cardHeight - 4, 3);

      const title = node.store?.name ?? (node.kind === 'event' ? 'Mall moment' : node.kind === 'atm' ? 'Cash Flash ATM' : node.name);
      const detail = node.store
        ? closed ? 'CLOSED' : `${node.store.item}  ·  $${price(state, node.store)}`
        : node.kind === 'event' ? 'Draw an event'
          : node.kind === 'atm' ? 'Withdraw $100'
            : `To Level ${2 - node.floor} · 1 step`;
      const fontSize = width < 155 ? 13 : 15;
      add(this.add.text(x + 14, y + 13, title, {
        ...textStyle, fontSize: `${fontSize}px`, fontStyle: 'bold',
        wordWrap: { width: width - 27 }, maxLines: 2,
      }));
      add(this.add.text(x + 14, y + 55, detail, {
        ...textStyle, color: closed ? '#ff9ea9' : '#c8bfdc',
        fontSize: `${width < 155 ? 11 : 12}px`,
        wordWrap: { width: width - 25 }, maxLines: 2,
      }));
      if (node.store && needed.includes(node.store.id)) {
        g.fillStyle(0xffcb66).fillCircle(x + width - 10, y + 5, 8);
        add(this.add.text(x + width - 10, y + 5, '!', { ...textStyle, color: '#1b1529', fontSize: '12px', fontStyle: 'bold' }).setOrigin(0.5));
      }
      if (canMove) {
        g.fillStyle(0x66e8d2).fillCircle(x + width - 5, y + cardHeight - 5, 12);
        add(this.add.text(x + width - 5, y + cardHeight - 5, String(steps), { ...textStyle, color: '#102622', fontSize: '12px', fontStyle: 'bold' }).setOrigin(0.5));
      }
      add(this.hit(node, p.x, p.y, width, cardHeight));
    }

    for (const entry of state.players) {
      const p = this.point(board.get(entry.position)!);
      const token = this.add.container(p.x, p.y);
      token.setVisible(this.focus === 'all' || String(board.get(entry.position)!.floor) === this.focus);
      token.add(this.add.circle(0, 0, entry.id === state.current ? 12 : 10, playerColors[entry.id]).setStrokeStyle(2, 0xffffff));
      token.add(this.add.text(0, 0, String(entry.id + 1), { ...textStyle, color: '#151026', fontSize: '12px', fontStyle: 'bold' }).setOrigin(0.5));
      const node = board.get(entry.position)!;
      if (node.kind === 'walkway') {
        token.setPosition(p.x + (entry.id % 2 ? 14 : -14), p.y - 20 - Math.floor(entry.id / 2) * 20);
      } else {
        token.setPosition(p.x - this.cardWidth() / 2 + 20 + entry.id * 24, p.y - cardHeight / 2 - 7);
      }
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
