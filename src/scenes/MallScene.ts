import Phaser from 'phaser';
import { board, nodes, route, type MallNode } from '../game/board';
import { currentPlayer, isClosed, price, type GameState } from '../game/rules';

export type FloorView = 'all' | '0' | '1';
export const playerColors = [0xff6ac1, 0x52e6d3, 0xffcb66, 0xa999ff];
const textStyle = { fontFamily: 'Arial, sans-serif', color: '#f5f2ff' };
const cardHeight = 156;
const floorGap = 60;
const placeArtFrames: Record<string, number> = {
  threads: 0, sole: 1, rewind: 2, pixel: 3,
  glow: 4, shade: 5, orbit: 6, snack: 7,
  charm: 8, kick: 9, pop: 10, paper: 11,
  atm: 12, event: 13, escalator: 14, elevator: 15,
};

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
  private sleepTimer?: number;

  constructor(
    private select: (id: string) => void,
    private onViewChange: (floor: FloorView) => void,
  ) { super('mall'); }

  /** The board is static most of the time, so only run Phaser's render loop while something changes. */
  private wakeRender(ms = 400) {
    if (!this.ready) return;
    if (!this.game.loop.running) this.game.loop.wake(true);
    window.clearTimeout(this.sleepTimer);
    this.sleepTimer = window.setTimeout(() => {
      if (this.moving || this.tweens.getTweens().length) this.wakeRender(ms);
      else this.game.loop.sleep();
    }, ms);
  }

  preload() {
    this.load.once('loaderror', (file: Phaser.Loader.File) => {
      console.error('Could not load mall artwork:', file.url);
      const notice = document.getElementById('board-loading');
      if (notice) {
        notice.textContent = 'Mall artwork could not load. Refresh to try again; the destination list still works.';
        notice.setAttribute('role', 'alert');
      }
    });
    this.load.spritesheet('mall-places', `${import.meta.env.BASE_URL}assets/mall-places.webp`, {
      frameWidth: 320, frameHeight: 240,
    });
    this.load.spritesheet('mall-atrium', `${import.meta.env.BASE_URL}assets/mall-atrium.webp`, {
      frameWidth: 256, frameHeight: 256,
    });
  }

  create() {
    if (!this.textures.exists('mall-places') || !this.textures.exists('mall-atrium')) return;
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
      this.wakeRender();
    });
    this.game.events.on(Phaser.Core.Events.VISIBLE, () => this.wakeRender());
    // A sleeping loop stops Phaser refreshing its cached canvas bounds, so refresh them before input lands.
    const refreshBounds = () => { this.scale.updateBounds(); this.wakeRender(); };
    window.addEventListener('scroll', refreshBounds, { passive: true, capture: true });
    this.game.canvas.addEventListener('pointerdown', refreshBounds, { capture: true });
    this.game.canvas.addEventListener('pointermove', () => this.scale.updateBounds(), { passive: true, capture: true });
    this.input.on('pointerdown', (pointer: Phaser.Input.Pointer) => {
      this.drag = { x: pointer.x, y: pointer.y, scrollX: this.cameras.main.scrollX, scrollY: this.cameras.main.scrollY };
    });
    this.input.on('pointermove', (pointer: Phaser.Input.Pointer) => {
      if (!pointer.isDown || !this.drag) return;
      const camera = this.cameras.main;
      camera.scrollX = this.drag.scrollX - (pointer.x - this.drag.x) / camera.zoom;
      camera.scrollY = this.drag.scrollY - (pointer.y - this.drag.y) / camera.zoom;
      this.wakeRender();
    });
    this.input.on('wheel', (_pointer: unknown, _objects: unknown, _dx: number, dy: number) => this.zoom(dy > 0 ? -0.1 : 0.1));
    this.fit();
    this.onViewChange(this.focus);
    if (this.state) this.draw(this.state);
    document.getElementById('board-loading')?.remove();
    this.wakeRender();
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
    this.wakeRender();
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
    this.wakeRender();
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
      for (let x = corridorX + 24; x < corridorX + corridorWidth - 8; x += 34) {
        floorArt.lineStyle(1, 0xb9a7bc, 0.1).lineBetween(x, 38, x, height - 38);
      }
      if (corridorWidth >= 120) {
        const x = offset + width / 2, rowGap = (height - 164) / 5;
        const inner = this.crossLaneSpacing(floor) * 2 - 28;
        const rowY = (row: number) => 82 + row * rowGap;
        const decor = (frame: number, dx: number, row: number, size: number, flip = false) => {
          const y = rowY(row);
          floorArt.fillStyle(0x15131f, 0.45).fillEllipse(x + dx, y + size * 0.36, size * 0.82, size * 0.24);
          add(this.add.image(x + dx, y, 'mall-atrium', frame).setScale(size / 256).setFlipX(flip));
        };
        decor(0, 0, 2.5, Math.min(inner * 0.9, rowGap * 1.6));
        for (const row of [1.55, 3.45]) decor(2, 0, row, Math.min(inner * 0.5, rowGap * 0.85));
        for (const row of [0.72, 4.28]) {
          const palm = Math.min(inner * 0.3, rowGap * 0.95);
          decor(1, -inner * 0.34, row, palm);
          decor(1, inner * 0.34, row, palm, true);
          decor(3, 0, row + (row < 2 ? 0.08 : -0.08), Math.min(inner * 0.42, rowGap * 0.75), floor === 1);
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
        const rim = chosen ? 0xffffff : canMove ? 0xaffff0 : 0xc9a784;
        g.lineStyle(5, rim, 0.14).strokeCircle(p.x, p.y, radius + 1);
        g.fillStyle(chosen ? 0xffffff : canMove ? 0x66e8d2 : 0x37314d)
          .fillCircle(p.x, p.y, radius)
          .lineStyle(2, rim)
          .strokeCircle(p.x, p.y, radius);
        if (canMove) {
          add(this.add.text(p.x, p.y, String(steps), {
            ...textStyle, fontSize: '15px', fontStyle: 'bold', color: '#102622',
          }).setOrigin(0.5));
        } else {
          const inset = radius * 0.45;
          g.lineStyle(1, rim, 0.5).strokeCircle(p.x, p.y, radius - 4);
          g.fillStyle(chosen ? 0x37314d : 0xc9a784).fillPoints([
            { x: p.x, y: p.y - inset }, { x: p.x + inset * 0.45, y: p.y },
            { x: p.x, y: p.y + inset }, { x: p.x - inset * 0.45, y: p.y },
          ], true);
        }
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
        ? closed ? 'CLOSED' : `${state.inventory[node.store.id].name}  ·  $${price(state, node.store)}`
        : node.kind === 'event' ? 'Draw an event'
          : node.kind === 'atm' ? 'Withdraw $100'
            : `To Level ${2 - node.floor} · 1 step`;
      const fontSize = width < 120 ? 12 : width < 155 ? 13 : 15;
      const wide = width >= 220;
      const labelX = wide ? x + width * 0.76 : facade.x;
      const labelWidth = wide ? width * 0.4 : width - 18;
      const artWidth = wide ? width * 0.55 : Math.min(width - 12, 116);
      const imageX = wide ? x + width * 0.3 : facade.x;
      g.fillStyle(node.store ? 0x241e35 : 0x2d263c).fillRoundedRect(x + 2, y + 3, width - 4, cardHeight - 6, node.store ? 8 : 18);
      g.lineStyle(1.5, color, 0.6).strokeRoundedRect(x + 2, y + 3, width - 4, cardHeight - 6, node.store ? 8 : 18);
      g.lineStyle(3, color, 0.8).lineBetween(labelX - 14, y + (wide ? 26 : 6), labelX + 14, y + (wide ? 26 : 6));
      const artwork = add(this.add.image(imageX, y + 79, 'mall-places', placeArtFrames[node.store?.id ?? node.kind])
        .setDisplaySize(artWidth, artWidth * 0.75));
      if (closed) artwork.setTint(0x8c7d9e).setAlpha(0.5);
      if (chosen || canMove) {
        g.lineStyle(3, chosen ? 0xffffff : 0x66e8d2).strokeRoundedRect(x + 2, y + 3, width - 4, cardHeight - 5, 7);
      }
      add(this.add.text(labelX, y + (wide ? 38 : 10), title, {
        ...textStyle, fontSize: `${fontSize}px`, fontStyle: 'bold', align: 'center',
        color: '#f5f2ff', wordWrap: { width: labelWidth }, maxLines: 2,
      }).setOrigin(0.5, 0));
      add(this.add.text(labelX, y + (wide ? 91 : cardHeight - 30), detail, {
        ...textStyle, color: closed ? '#ffb2b9' : '#f5f2ff', align: 'center',
        fontSize: `${width < 155 ? 11 : 12}px`,
        wordWrap: { width: labelWidth }, maxLines: 2,
      }).setOrigin(0.5, 0));
      if (node.store && needed.includes(node.store.id)) {
        g.fillStyle(0xffcb66).fillCircle(x + width - 10, y + 5, 8);
        add(this.add.text(x + width - 10, y + 5, '!', { ...textStyle, color: '#1b1529', fontSize: '12px', fontStyle: 'bold' }).setOrigin(0.5));
      }
      g.fillStyle(chosen ? 0xffffff : canMove ? 0x66e8d2 : 0xc4b5a7).fillCircle(p.x, p.y, canMove ? 13 : 7);
      g.lineStyle(2, chosen ? 0xffffff : canMove ? 0xaffff0 : 0xf6e8d8).strokeCircle(p.x, p.y, canMove ? 13 : 7);
      if (canMove) add(this.add.text(p.x, p.y, String(steps), { ...textStyle, color: '#102622', fontSize: '12px', fontStyle: 'bold' }).setOrigin(0.5));
      add(this.hit(node, facade.x, facade.y, width - 24, cardHeight));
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
        this.wakeRender();
        await new Promise<void>(resolve => {
          this.tweens.add({ targets: token, x: point.x, y: point.y, duration: 130, ease: 'Sine.easeInOut', onComplete: () => resolve(), onStop: () => resolve() });
        });
      }
    } finally {
      if (generation === this.animationGeneration) this.moving = false;
    }
  }
}
