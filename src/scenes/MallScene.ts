import Phaser from 'phaser';
import { board, nodes, route, type MallNode } from '../game/board';
import { currentPlayer, isClosed, price, type GameState } from '../game/rules';

export type FloorView = 'all' | '0' | '1';
export const playerColors = [0xff6ac1, 0x52e6d3, 0xffcb66, 0xa999ff];
const centers = [{ x: 290, y: 270 }, { x: 820, y: 270 }];
const textStyle = { fontFamily: 'Arial, sans-serif', color: '#f5f2ff', fontSize: '13px' };

export class MallScene extends Phaser.Scene {
  private layer?: Phaser.GameObjects.Container;
  private tokens: Phaser.GameObjects.Container[] = [];
  private state?: GameState;
  private select: (id: string) => void;
  private onViewChange: (floor: FloorView) => void;
  private selection?: string;
  private ready = false;
  private focus: FloorView = '0';
  private zoomFactor = 1;
  private drag?: { x: number; y: number; scrollX: number; scrollY: number };
  constructor(select: (id: string) => void, onViewChange: (floor: FloorView) => void) {
    super('mall');
    this.select = select;
    this.onViewChange = onViewChange;
  }
  preload() { this.load.image('mall-art', `${import.meta.env.BASE_URL}assets/neon-mall.png`); }
  create() {
    this.ready = true;
    this.scale.on('resize', () => this.fit());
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
  private point(node: MallNode) {
    const center = centers[node.floor];
    return { x: center.x + (node.x - node.y) * 67, y: center.y + (node.x + node.y) * 34 - 85 };
  }
  private fit() {
    if (!this.ready) return;
    const camera = this.cameras.main;
    const width = this.scale.width;
    const height = this.scale.height;
    const single = this.focus !== 'all';
    const baseZoom = Math.min(width / (single ? 560 : 1130), height / 530);
    camera.setZoom(baseZoom * this.zoomFactor);
    camera.centerOn(single ? centers[Number(this.focus)].x : 555, 300);
  }
  view(floor: FloorView) {
    this.focus = floor;
    this.zoomFactor = 1;
    this.fit();
    this.onViewChange(floor);
    if (this.state) this.draw(this.state, this.selection);
  }
  zoom(amount: number) { this.zoomFactor = Phaser.Math.Clamp(this.zoomFactor + amount, 0.7, 2.2); this.fit(); }
  cancelAnimation() { if (this.ready) this.tweens.killAll(); }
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
    for (const [floor, center] of centers.entries()) {
      if (this.focus !== 'all' && String(floor) !== this.focus) continue;
      const deck = add(this.add.graphics());
      const corners = [
        new Phaser.Geom.Point(center.x, center.y - 145),
        new Phaser.Geom.Point(center.x + 267, center.y - 10),
        new Phaser.Geom.Point(center.x, center.y + 215),
        new Phaser.Geom.Point(center.x - 267, center.y - 10),
      ];
      deck.fillStyle(0x030615, 0.5).fillEllipse(center.x, center.y + 177, 530, 145);
      deck.fillStyle(0x241d49).fillPoints(corners, true);
      deck.lineStyle(2, floor ? 0x8b7bfd : 0xff63c5, 0.65).strokePoints(corners, true);
      add(this.add.image(center.x, center.y + 22, 'mall-art').setDisplaySize(215, 143).setAlpha(0.7));
      add(this.add.text(center.x, 70, `0${floor + 1}  /  ${floor ? 'THE UPPER DECK' : 'THE NEON WALK'}`, {
        ...textStyle, fontSize: '17px', fontStyle: 'bold', color: floor ? '#bcb1ff' : '#ff9fd7',
      }).setOrigin(0.5));
      add(this.add.text(center.x, 96, '6 BOUTIQUES  ·  ATM  ·  MALL MOMENTS', { ...textStyle, fontSize: '10px', color: '#8f8ba9' }).setOrigin(0.5));
    }
    const paths = add(this.add.graphics());
    for (const node of visibleNodes) {
      for (const link of node.links) {
        const other = board.get(link)!;
        if (other.floor !== node.floor || node.id > other.id) continue;
        const a = this.point(node), b = this.point(other);
        paths.lineStyle(12, 0x373453, 1).lineBetween(a.x, a.y, b.x, b.y);
        paths.lineStyle(1, 0x66617c, 0.7).lineBetween(a.x, a.y, b.x, b.y);
      }
    }
    if (selection && state.phase === 'move') {
      const path = route(currentPlayer(state).position, selection);
      for (let i = 1; i < path.length; i++) {
        const a = this.point(board.get(path[i - 1])!), b = this.point(board.get(path[i])!);
        if (this.focus !== 'all' && (String(board.get(path[i - 1])!.floor) !== this.focus || String(board.get(path[i])!.floor) !== this.focus)) continue;
        paths.lineStyle(4, 0x5be5d5, 0.95).lineBetween(a.x, a.y, b.x, b.y);
      }
    }
    const player = currentPlayer(state);
    const needed = player.list.filter(id => !player.bought.includes(id));
    const sorted = [...visibleNodes].sort((a, b) => this.point(a).y - this.point(b).y);
    for (const node of sorted) {
      const pathPoint = this.point(node);
      const p = { ...pathPoint };
      if (node.store) {
        p.x += (pathPoint.x - centers[node.floor].x) / 201 * 70;
        p.y += (pathPoint.y - (centers[node.floor].y + 17)) / 102 * 55;
      }
      const reachable = state.phase === 'move' && route(player.position, node.id).length - 1 <= state.spin;
      const selected = this.selection === node.id;
      const store = node.store;
      const closed = store && isClosed(state, store.id);
      const color = store?.color ?? (node.kind === 'atm' ? 0x5be5d5 : node.kind === 'event' ? 0xffcb66 : 0x9b8cff);
      const g = add(this.add.graphics());
      if (node.kind === 'walkway') {
        g.fillStyle(selected ? 0xffffff : reachable ? 0x5be5d5 : 0x817590, 1).fillCircle(p.x, p.y, selected ? 7 : 5);
        const hit = add(this.add.zone(p.x, p.y, 22, 22).setInteractive({ useHandCursor: true }));
        hit.on('pointerup', (pointer: Phaser.Input.Pointer) => {
          if (this.drag && Phaser.Math.Distance.Between(this.drag.x, this.drag.y, pointer.x, pointer.y) > 10) return;
          this.select(node.id);
        });
        continue;
      }
      const w = store ? 98 : 72;
      if (store) {
        g.lineStyle(3, color, 0.45).lineBetween(pathPoint.x, pathPoint.y, p.x, p.y);
        g.fillStyle(color, 0.9).fillCircle(pathPoint.x, pathPoint.y, 5);
        g.fillStyle(0x171427, 1).fillPoints([
          new Phaser.Geom.Point(p.x + w / 2, p.y - 25),
          new Phaser.Geom.Point(p.x + w / 2 + 11, p.y - 33),
          new Phaser.Geom.Point(p.x + w / 2 + 11, p.y + 17),
          new Phaser.Geom.Point(p.x + w / 2, p.y + 25),
        ], true);
      }
      g.fillStyle(0x050615, 0.6).fillEllipse(p.x + 5, p.y + 14, w + 10, 32);
      g.fillStyle(selected ? 0x25515b : 0x25233d).fillRoundedRect(p.x - w / 2, p.y - 25, w, 51, 8);
      g.lineStyle(selected ? 3 : 1.5, selected ? 0xffffff : reachable ? 0x5be5d5 : color, reachable ? 1 : 0.5)
        .strokeRoundedRect(p.x - w / 2, p.y - 25, w, 51, 8);
      if (store) {
        // A raised facade and striped canopy keep shops distinct from walkway stops.
        g.fillStyle(closed ? 0x514b64 : color, closed ? 0.45 : 0.9).fillRoundedRect(p.x - 48, p.y - 48, 96, 27, 4);
        for (let i = 0; i < 6; i++) {
          g.fillStyle(i % 2 ? 0xffffff : color, 0.3).fillRect(p.x - 48 + i * 16, p.y - 28, 16, 8);
        }
        add(this.add.text(p.x, p.y - 36, store.name, { ...textStyle, color: '#111128', fontStyle: 'bold', fontSize: store.name.length > 16 ? '9px' : '11px' }).setOrigin(0.5));
        add(this.add.text(p.x, p.y - 5, closed ? 'CLOSED' : `$${price(state, store)}  ${store.icon}`, {
          ...textStyle, color: closed ? '#ff8d97' : '#ffffff', fontStyle: 'bold', fontSize: '14px',
        }).setOrigin(0.5));
        if (needed.includes(store.id)) {
          add(this.add.circle(p.x + 43, p.y - 43, 8, 0xffcb66));
          add(this.add.text(p.x + 43, p.y - 43, '!', { ...textStyle, color: '#14122a', fontStyle: 'bold' }).setOrigin(0.5));
        }
      } else {
        const label = node.kind === 'atm' ? 'ATM' : node.kind === 'event' ? '?' : node.kind === 'elevator' ? 'LIFT' : 'ESC';
        add(this.add.text(p.x, p.y - 7, label, { ...textStyle, fontSize: '15px', fontStyle: 'bold', color: Phaser.Display.Color.IntegerToColor(color).rgba }).setOrigin(0.5));
        add(this.add.text(p.x, p.y + 13, node.kind === 'elevator' || node.kind === 'escalator' ? `to L${2 - node.floor}` : node.kind === 'atm' ? '+ $100' : 'EVENT', { ...textStyle, fontSize: '9px', color: '#aaa6c1' }).setOrigin(0.5));
      }
      const hit = add(this.add.zone(p.x, p.y - 10, w + 6, 73).setInteractive({ useHandCursor: true }));
      hit.on('pointerup', (pointer: Phaser.Input.Pointer) => {
        if (this.drag && Phaser.Math.Distance.Between(this.drag.x, this.drag.y, pointer.x, pointer.y) > 10) return;
        this.select(node.id);
      });
    }
    for (const entry of state.players) {
      const p = this.point(board.get(entry.position)!);
      const token = this.add.container(p.x + (entry.id % 2 ? 13 : -13), p.y + 10 + Math.floor(entry.id / 2) * 14);
      token.setVisible(this.focus === 'all' || String(board.get(entry.position)!.floor) === this.focus);
      token.add(this.add.ellipse(0, 7, 22, 9, 0x000000, 0.5));
      token.add(this.add.circle(0, 0, entry.id === state.current ? 13 : 10, playerColors[entry.id]).setStrokeStyle(2, 0xffffff));
      token.add(this.add.text(0, 0, String(entry.id + 1), { ...textStyle, color: '#151026', fontSize: '12px', fontStyle: 'bold' }).setOrigin(0.5));
      add(token);
      this.tokens[entry.id] = token;
    }
    for (const [floor, center] of centers.entries()) {
      if (this.focus !== 'all' && String(floor) !== this.focus) continue;
      add(this.add.text(center.x, 550, 'ESC / LIFT: 1 STEP   ·   ! ON YOUR LIST', { ...textStyle, fontSize: '11px', color: '#b0aac7' }).setOrigin(0.5));
    }
  }
  async animateMove(player: number, from: string, to: string) {
    if (!this.ready || !this.tokens[player]) return;
    const steps = route(from, to).slice(1);
    if (this.focus !== 'all') this.view(String(board.get(from)!.floor) as FloorView);
    for (const id of steps) {
      const floor = String(board.get(id)!.floor) as FloorView;
      const crossingFloors = this.focus !== 'all' && this.focus !== floor;
      if (crossingFloors) this.view(floor);
      const token = this.tokens[player];
      if (!token.active) return;
      const point = this.point(board.get(id)!);
      token.setVisible(true);
      if (crossingFloors) token.setPosition(point.x, point.y + 10);
      await new Promise<void>(resolve => {
        this.tweens.add({ targets: token, x: point.x, y: point.y + 10, duration: 130, ease: 'Sine.easeInOut', onComplete: () => resolve(), onStop: () => resolve() });
      });
    }
  }
}
