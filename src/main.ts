import Phaser from 'phaser';
import { Announcer } from './audio/announcer';
import { hypeLine } from './audio/hype';
import { MallRadio } from './audio/radio';
import { board, nodes, reachable, route, stores, type ShoppingItem } from './game/board';
import { chooseAction } from './game/ai';
import { act, bankClosed, createGame, currentPlayer, eventDescription, eventTargets, eventTitle, isClosed, price, purchaseProblem, remaining, type Action, type Difficulty, type GameState, type PlayerConfig } from './game/rules';
import { MallScene, type FloorView } from './scenes/MallScene';
import './style.css';

const $ = <T extends HTMLElement = HTMLElement>(id: string) => document.getElementById(id) as T;
const escape = (text: string) => text.replace(/[&<>"']/g, char => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[char]!);
const art = `${import.meta.env.BASE_URL}assets/neon-mall.png`;
document.documentElement.style.setProperty('--shopping-items-art', `url('${import.meta.env.BASE_URL}assets/shopping-items.webp')`);
const itemGraphic = (item: ShoppingItem) => `<span class="item-art" aria-hidden="true" style="--item-col:${item.artFrame % 6};--item-row:${Math.floor(item.artFrame / 6)}"></span>`;
const announcer = new Announcer();
const radio = new MallRadio();
const RADIO_PREF = 'mall-mayhem-radio';
const radioWanted = () => { try { return localStorage.getItem(RADIO_PREF) !== 'off'; } catch { return true; } };
let onAir = false;
let airSeq = 0;
let pendingLine: string | undefined;
let state: GameState | undefined;
let selected: string | undefined;
let busy = false;
let generation = 0;
let aiTimer: ReturnType<typeof setTimeout> | undefined;
let error = '';
let lastConfig: PlayerConfig[] = [
  { name: 'You', control: 'human' }, { name: 'Jade', control: 'medium' },
  { name: 'Sunny', control: 'medium' }, { name: 'Violet', control: 'medium' },
];

$('app').innerHTML = `
  <header class="site-header">
    <a class="brand" href="${import.meta.env.BASE_URL}" aria-label="Mall Mayhem home"><span class="brand-mark">m<span>m</span></span><span>MALL<span class="brand-accent">MAYHEM</span><small>THE SHOPPING SHOWDOWN</small></span></a>
    <div class="header-right"><span class="edition">EST. 1989 IN SPIRIT</span><button class="quiet" data-command="rules">How to play <span>↗</span></button><button class="quiet" id="voice" data-command="voice">Voice off</button></div>
  </header>
  <main>
    <section class="intro"><div><div class="eyebrow"><span class="live-dot"></span> THE MALL IS OPEN</div><h1>Big deals. <em>Bigger drama.</em></h1><p>Six finds. Two floors. One shopping legend.</p></div><div class="session-chip"><span>LOCAL SHOPPING CLUB</span><strong>2–4 shoppers <i> / </i> 10–15 min target</strong></div></section>
    <section id="scoreboard" class="scoreboard" aria-label="Player standings"></section>
    <div class="game-layout">
      <section class="mall-panel" aria-label="Interactive mall board">
        <div class="panel-top"><div><span class="live-dot"></span><strong>THE MALL DIRECTORY</strong><span class="muted small"> / LIVE</span></div><span class="muted small">SWITCH FLOORS TO EXPLORE</span></div>
        <div class="map-toolbar"><div class="floor-tabs" role="group" aria-label="Choose a floor"><button data-view="0" aria-label="Focus level 1" aria-pressed="true"><strong>Level 1</strong><span>The Neon Walk</span></button><button data-view="1" aria-label="Focus level 2" aria-pressed="false"><strong>Level 2</strong><span>The Upper Deck</span></button></div><div class="floor-controls" aria-label="Map controls"><button data-view="all" aria-label="Show both floors" aria-pressed="false">Overview</button><button data-zoom="-0.2" aria-label="Zoom out">−</button><button data-zoom="0.2" aria-label="Zoom in">+</button></div></div>
        <div class="map-status"><span id="floor-status" role="status">Viewing Level 1 · The Neon Walk</span><span id="shopper-location"></span></div>
        <div id="board"><p id="board-loading">Opening the mall…</p></div>
        <div class="board-bottom"><span><i class="legend-dot mint"></i> Reachable · number = steps <i class="legend-dot gold"></i> ! = on your list</span><span>Follow the path · tap a stop</span></div>
        <div class="announcer" id="radio-panel"><div class="announcer-icon">PA</div><div class="announcer-copy"><div class="eyebrow">DJ DAYGLOW <span> / MALL RADIO</span><b class="on-air-badge">● ON AIR</b></div><p id="on-air-line" class="on-air-line" role="alert" hidden></p><p id="announcement" role="status">Welcome to the neon shopping showdown. Your next great find is waiting.</p><small id="voice-status">${announcer.status}</small><small id="now-playing" class="now-playing">${radio.available ? 'Radio off' : 'Radio unavailable'}</small></div><div class="radio-controls"><div class="equalizer" id="equalizer" aria-hidden="true">${'<i></i>'.repeat(9)}</div><button class="quiet radio-toggle" id="radio" data-command="radio" aria-pressed="false" ${radio.available ? '' : 'disabled'}>Radio off</button></div></div>
      </section>
      <aside id="turn-panel" class="turn-panel" aria-label="Turn controls"></aside>
    </div>
    <section class="bottom-strip"><div><span class="eyebrow">SHOP SMART. MOVE FAST.</span><p>Chase the clearance. Dodge the drama. Make every stop count.</p></div><button class="quiet" data-command="new">New race ↗</button></section>
    <footer><span>MALL MAYHEM <span class="muted"> / An original neon shopping race</span></span><span>No real malls were harmed in the making of these deals.</span></footer>
  </main>
  <dialog id="setup-dialog" class="setup-dialog" aria-labelledby="setup-title"></dialog>
  <dialog id="rules-dialog" aria-labelledby="rules-title"><div class="dialog-body"><div class="eyebrow">YOUR QUICK-START DIRECTORY</div><h2 id="rules-title">Shop till you <em>win.</em></h2>
    <div class="rules-grid"><article><b>01 / Spin & stroll</b><p>Spin 1–6, then choose a stop up to that many steps away. You can stay put. Only your final stop triggers an action. Cross floors at the escalator or elevator for one step.</p></article><article><b>02 / Bag six finds</b><p>Each list has three items on each floor. Buy only what you need, with cash. Your sixth purchase wins immediately. No trip back to the entrance.</p></article><article><b>03 / Flash your card</b><p>Start with $200 and an ATM card. Each ATM visit can withdraw $100 with no limit or debt. A withdrawal ends your turn; closures last one round.</p></article><article><b>04 / Expect the unexpected</b><p>Stop on ? for a mall moment. Sales take 30% off; clearance takes 50% off the next purchase. Offers last up to two rounds and don't stack. Teleports/swaps don't trigger landing actions.</p></article></div>
    <p class="muted">One round is one turn per shopper. Effect counters show remaining player turns. AI difficulty changes planning, never luck or cash. Voice is optional and uses your browser's standard voice. Use the Level 1 / Level 2 buttons to explore one enlarged floor at a time, or Overview for both. Switching the view never moves your shopper; cross floors at the escalator or elevator. The map follows the active shopper at each turn and floor crossing. Drag to pan and use +/− to zoom. All destinations are also available in the keyboard-friendly turn selector.</p><button class="primary" data-command="close-rules">Let's shop</button></div></dialog>
  <dialog id="restart-dialog" aria-labelledby="restart-title"><div class="dialog-body"><h2 id="restart-title">Leave this race?</h2><p>Your current shopping progress will be lost.</p><div class="button-row"><button class="quiet" data-command="cancel-restart">Keep shopping</button><button class="primary" data-command="confirm-restart">New race</button></div></div></dialog>
`;

const scene = new MallScene(id => {
  if (!state || busy || state.phase !== 'move' || currentPlayer(state).control !== 'human') return;
  if (!reachable(currentPlayer(state).position, state.spin).some(n => n.id === id)) {
    error = 'That stop is too far. Choose a glowing stop or use the destination list.';
    renderPanel();
    return;
  }
  selected = id;
  error = '';
  renderPanel();
  scene.draw(state, selected);
  if (window.innerWidth <= 800) $('turn-panel').scrollIntoView({ behavior: window.matchMedia?.('(prefers-reduced-motion: reduce)').matches ? 'auto' : 'smooth', block: 'start' });
}, updateMapView);
const phaser = new Phaser.Game({
  type: Phaser.AUTO, parent: 'board', transparent: true, antialias: true,
  scale: { mode: Phaser.Scale.RESIZE, width: '100%', height: '100%' },
  scene: [scene], audio: { noAudio: true },
});
window.addEventListener('pagehide', () => { announcer.cancel(); radio.stop(); clearTimeout(aiTimer); phaser.destroy(true); }, { once: true });

function renderSetup() {
  $('setup-dialog').innerHTML = `<div class="setup-art" style="background-image:url('${art}')"><span class="art-badge">WELCOME TO YOUR NEW OBSESSION</span><div><span class="eyebrow">A LITTLE NOSTALGIA. A LOT OF NEON.</span><h2>Mall<br><em>Mayhem.</em></h2><p>Your shopping list is ready.<br>Your rivals? Not so much.</p></div></div><form id="setup-form" class="setup-form"><div class="eyebrow">LOCAL MULTIPLAYER + AI</div><h2 id="setup-title">Meet the shoppers.</h2><p class="muted">Pass the screen or race the bots. First to bag all six finds wins.</p><label class="count-label" for="player-count">Shopping party <select id="player-count"><option value="2">2 shoppers</option><option value="3">3 shoppers</option><option value="4" selected>4 shoppers</option></select></label><div id="player-inputs">${lastConfig.map((p, i) => `<div class="player-input" data-player="${i}"><span class="player-number p${i}">${i + 1}</span><input aria-label="Shopper ${i + 1} name" id="name-${i}" maxlength="20" value="${escape(p.name)}" required><select aria-label="Shopper ${i + 1} control" id="control-${i}">${(['human', 'easy', 'medium', 'hard'] as const).map(control => `<option value="${control}" ${control === p.control ? 'selected' : ''}>${control === 'human' ? 'Local human' : `${control[0].toUpperCase() + control.slice(1)} AI`}</option>`).join('')}</select></div>`).join('')}</div><div class="setup-note"><span>✦</span> $200 cash + ATM card each · 6 unique finds · 2 neon floors</div><button class="primary start-button" type="submit">Hit the mall <span>→</span></button><p class="setup-fine">Original stores. Original art. Maximum shopping drama.<br>No accounts, downloads, or real money required.</p></form>`;
  $('player-count').addEventListener('change', () => {
    const count = Number($<HTMLSelectElement>('player-count').value);
    document.querySelectorAll<HTMLElement>('[data-player]').forEach((row, i) => {
      row.hidden = i >= count;
      row.querySelectorAll('input,select').forEach(input => { (input as HTMLInputElement).disabled = i >= count; });
    });
  });
  $('setup-form').addEventListener('submit', event => {
    event.preventDefault();
    const count = Number($<HTMLSelectElement>('player-count').value);
    lastConfig = Array.from({ length: 4 }, (_, i) => ({ name: $<HTMLInputElement>(`name-${i}`).value, control: $<HTMLSelectElement>(`control-${i}`).value as Difficulty }));
    generation++;
    clearTimeout(aiTimer);
    announcer.cancel();
    scene.cancelAnimation();
    busy = false;
    selected = undefined;
    state = createGame(lastConfig.slice(0, count), Math.random, state?.inventory);
    scene.view('0');
    $<HTMLDialogElement>('setup-dialog').close();
    render();
    if (radioWanted()) void setRadio(true);
    void announcer.speak(state.message);
    scheduleAI();
  });
}

function showSetup() {
  generation++;
  clearTimeout(aiTimer);
  endOnAir();
  announcer.cancel();
  scene.cancelAnimation();
  renderSetup();
  $<HTMLDialogElement>('setup-dialog').showModal();
}

function render() {
  if (!state) return;
  const game = state;
  $('scoreboard').innerHTML = game.players.map(p => `<article class="player-card ${p.id === game.current ? 'active' : ''}"><div class="player-number p${p.id}">${p.id + 1}</div><div class="player-info"><strong>${escape(p.name)} ${p.id === game.current ? '<span class="your-turn">ON DECK</span>' : ''}</strong><span>${p.control === 'human' ? 'LOCAL HUMAN' : `${p.control.toUpperCase()} AI`} <i>·</i> $${p.cash}</span></div><div class="bag-count">${p.bought.length}<small>/ 6</small><span>FINDS</span></div></article>`).join('');
  $('announcement').textContent = game.message;
  $('voice-status').textContent = announcer.status;
  renderPanel();
  scene.draw(game, selected);
}

function renderPanel() {
  updateMapView();
  if (!state) {
    $('turn-panel').innerHTML = `<div class="eyebrow">YOUR NEXT GREAT FIND</div><h2>The mall awaits.</h2><p class="muted">Meet your rivals, grab your list, and chase the neon.</p>`;
    return;
  }
  const game = state;
  const player = currentPlayer(game);
  const human = player.control === 'human';
  const disabled = busy || !human ? 'disabled' : '';
  const location = board.get(player.position)!;
  let controls = '';
  if (game.phase === 'handoff') controls = `<div class="handoff"><span class="big-symbol">↗</span><h3>Pass to ${escape(player.name)}</h3><p>Your shopping spotlight starts now.</p></div><button class="primary" data-command="ready" ${disabled}>I'm ready →</button>`;
  if (game.phase === 'spin') controls = `<div class="spinner" aria-hidden="true"><div class="spinner-pointer">▼</div><div class="spinner-wheel ${busy ? 'spinning' : ''}"><b>1</b><b>2</b><b>3</b><b>4</b><b>5</b><b>6</b><span>GO</span></div></div><button class="primary" data-command="spin" ${disabled}>${!human ? 'Getting ready to spin…' : busy ? 'Spinning…' : 'Spin to shop ↻'}</button>`;
  if (game.phase === 'move') {
    const destinations = reachable(player.position, game.spin);
    controls = `<div class="move-banner"><strong>${game.spin}</strong><span>STEPS TO SPEND<small>Choose a mint-outlined stop. Numbers show steps from your position.</small></span></div><button class="quiet map-jump" data-command="show-map" ${disabled}>Choose on the map ↓</button><label for="destination">Your next stop</label><select id="destination" ${disabled}><option value="">Choose a destination…</option>${destinations.map(n => `<option value="${n.id}" ${selected === n.id ? 'selected' : ''}>L${n.floor + 1} · ${escape(n.name)} · ${route(player.position, n.id).length - 1} steps${n.store && player.list.includes(n.store.id) && !player.bought.includes(n.store.id) ? ' ★' : ''}</option>`).join('')}</select>${selected ? `<div class="route-preview">${route(player.position, selected).map(id => escape(board.get(id)!.name)).join(' → ')}</div>` : ''}<button class="primary" data-command="move" ${!selected || busy || !human ? 'disabled' : ''}>${busy ? 'On the move…' : 'Go to this stop →'}</button>`;
  }
  if (game.phase === 'action') {
    const problem = purchaseProblem(game);
    controls = `<div class="stop-card"><span class="eyebrow">YOU'VE ARRIVED · LEVEL ${location.floor + 1}</span><h3>${escape(location.name)}</h3>`;
    if (location.store) {
      const item = game.inventory[location.store.id];
      controls += `<p class="purchase-item">${itemGraphic(item)}<span>${escape(item.name)} <b class="mint-text purchase-price">$${price(game, location.store)}</b></span></p>${problem ? `<p class="muted">${escape(problem)}</p>` : ''}</div>${!problem ? `<button class="primary" data-command="buy" ${disabled}>Buy for $${price(game, location.store)} →</button>` : ''}`;
    } else if (location.kind === 'atm') {
      controls += `<p>${bankClosed(game) ? `Reopening in ${remaining(game, game.bankUntil)} turns.` : 'Flash your card for a fresh $100. No fees. No debt.'}</p></div><button class="primary" data-command="withdraw" ${bankClosed(game) ? 'disabled' : disabled}>Withdraw $100 →</button>`;
    } else controls += `<p>${location.kind === 'walkway' ? 'A quick breather. Spin again on your next turn to keep shopping.' : 'You can cross floors through this stop on a future move.'}</p></div>`;
    controls += `<button class="quiet full" data-command="end" ${disabled}>Skip / end turn</button>`;
  }
  if (game.phase === 'event' && game.event) {
    const targets = eventTargets(game);
    controls = `<div class="event-card"><span class="eyebrow">✦ MALL MOMENT</span><h3>${eventTitle[game.event]}</h3><p>${eventDescription[game.event]}</p></div>${targets.length ? `<label for="event-target">Choose ${game.event === 'swap' ? 'a rival' : 'a stop'}</label><select id="event-target" ${disabled}>${targets.map(t => `<option value="${t.value}">${escape(t.label)}</option>`).join('')}</select>` : ''}<button class="primary" data-command="event" ${disabled}>${targets.length ? 'Make it happen →' : 'Reveal the drama →'}</button>`;
  }
  if (game.phase === 'over') controls = `<div class="winner"><div class="eyebrow">✦ SHOPPING LEGEND ✦</div><h2>${escape(player.name)} wins!</h2><p>All six finds. One unbeatable haul.</p><strong>${game.turn + 1} turns · $${player.cash} left</strong></div><button class="primary" data-command="new">Run it back →</button>`;
  const offers = game.offers.filter(o => o.until > game.turn).map(o => `<li>${escape(stores.find(s => s.id === o.store)!.name)} <b>${o.discount * 100}% off</b> · ${remaining(game, o.until)} turns${o.discount === 0.5 ? ' / next buy' : ''}</li>`);
  const closures = Object.entries(game.closed).filter(([, until]) => until > game.turn).map(([id, until]) => `<li>${escape(stores.find(s => s.id === id)!.name)} closed · ${remaining(game, until)} turns</li>`);
  $('turn-panel').innerHTML = `<div class="turn-heading"><span class="eyebrow">ROUND ${Math.floor(game.turn / game.players.length) + 1} / ${game.phase === 'over' ? 'FINISHED' : human ? 'YOUR TURN' : 'AI TURN'}</span><span class="live-dot"></span></div><h2>${escape(player.name)}<span class="muted">'s haul</span></h2><div class="wallet"><span>IN YOUR WALLET <strong>$${player.cash}</strong></span><span class="atm-card">CASH FLASH<small>ATM MEMBER / ${player.id + 1}</small></span></div><div class="turn-controls" aria-busy="${busy}">${controls}</div><p class="error" role="alert">${escape(error)}</p><div class="list-heading"><h3>The shopping list</h3><span>${player.bought.length} / 6</span></div><ul class="shopping-list">${player.list.map(id => {
    const store = stores.find(s => s.id === id)!;
    const node = nodes.find(n => n.store?.id === id)!;
    const item = game.inventory[id];
    const done = player.bought.includes(id);
    return `<li class="${done ? 'done' : ''}" data-store="${store.id}"><span class="item-thumbnail">${itemGraphic(item)}<span class="item-check">${done ? '✓' : ''}</span></span><div><strong>${escape(item.name)}</strong><small>${escape(store.name)} · L${node.floor + 1}${isClosed(game, id) ? ' · CLOSED' : ''}</small></div><b>${done ? 'BAGGED' : `$${price(game, store)}`}</b></li>`;
  }).join('')}</ul><details class="deals" ${offers.length || closures.length || bankClosed(game) ? 'open' : ''}><summary>Live mall notices <span>${offers.length + closures.length + Number(bankClosed(game))}</span></summary>${bankClosed(game) ? `<p>ATMs closed · ${remaining(game, game.bankUntil)} turns</p>` : ''}<ul>${offers.join('')}${closures.join('')}</ul>${!offers.length && !closures.length && !bankClosed(game) ? '<p>All stores and ATMs open. Stop on ? to shake things up.</p>' : ''}</details><details class="deals"><summary>Recent mall radio</summary><ol>${game.log.slice(0, 8).map(line => `<li>${escape(line)}</li>`).join('')}</ol></details>`;
}

async function dispatch(action: Action) {
  if (!state || busy) return;
  const version = generation;
  const previous = state;
  let next: GameState;
  try { next = act(previous, action); } catch (problem) {
    error = problem instanceof Error ? problem.message : 'Something went wrong.';
    renderPanel();
    return;
  }
  busy = true;
  error = '';
  renderPanel();
  if (action.type === 'spin') {
    document.querySelector<HTMLElement>('.spinner-wheel')?.style.setProperty('--spin-angle', `${1080 - (next.spin - 0.5) * 60}deg`);
    await new Promise(resolve => setTimeout(resolve, 750));
  }
  if (action.type === 'move') await scene.animateMove(previous.current, currentPlayer(previous).position, action.to);
  if (version !== generation) return;
  state = next;
  busy = false;
  selected = undefined;
  render();
  const hype = radio.playing ? hypeLine(previous, next) : undefined;
  if (hype) void goOnAir(hype, next.message);
  else if (previous.message !== next.message) {
    if (onAir) pendingLine = next.message;
    else void announcer.speak(next.message);
  }
  scheduleAI();
}

/** DJ Dayglow cuts into the music: duck, air horn, hype line, then the music comes back. */
async function goOnAir(hype: string, message: string) {
  const id = ++airSeq;
  onAir = true;
  const version = generation;
  pendingLine = undefined;
  clearTimeout(aiTimer);
  $('radio-panel').classList.add('on-air');
  $('on-air-line').textContent = hype;
  $('on-air-line').hidden = false;
  announcer.cancel();
  radio.interrupt();
  await new Promise(resolve => setTimeout(resolve, 1100));
  if (id !== airSeq) return;
  const spoken = announcer.available && !announcer.broken;
  await (spoken ? announcer.speak(`${hype} ${message}`, { hype: true, force: true }) : new Promise(resolve => setTimeout(resolve, 2600)));
  if (id !== airSeq || version !== generation) return;
  endOnAir();
  if (pendingLine) void announcer.speak(pendingLine);
  pendingLine = undefined;
  scheduleAI();
}

function endOnAir() {
  airSeq++;
  onAir = false;
  radio.restore();
  $('radio-panel').classList.remove('on-air');
  $('on-air-line').hidden = true;
}

async function setRadio(on: boolean) {
  if (on) await radio.start();
  else { endOnAir(); announcer.cancel(); radio.stop(); scheduleAI(); }
  const playing = radio.playing;
  $('radio').textContent = playing ? 'Radio on' : 'Radio off';
  $('radio').setAttribute('aria-pressed', String(playing));
  $('now-playing').textContent = playing ? `♪ Now playing · ${radio.nowPlaying}` : 'Radio off';
  $('radio-panel').classList.toggle('radio-live', playing);
}

const eqBars = Array.from(document.querySelectorAll<HTMLElement>('#equalizer i'));
const reducedMotion = window.matchMedia?.('(prefers-reduced-motion: reduce)');
function animateEqualizer() {
  if (radio.playing && !reducedMotion?.matches) {
    radio.levels(eqBars.length).forEach((level, i) => eqBars[i].style.setProperty('--level', (0.12 + level * 0.88).toFixed(3)));
  }
  requestAnimationFrame(animateEqualizer);
}
requestAnimationFrame(animateEqualizer);
window.addEventListener('radio-track', event => {
  if (radio.playing) $('now-playing').textContent = `♪ Now playing · ${(event as CustomEvent<string>).detail}`;
});

function scheduleAI() {
  clearTimeout(aiTimer);
  if (!state || state.phase === 'over' || currentPlayer(state).control === 'human') return;
  const version = generation;
  if (onAir) return;
  aiTimer = setTimeout(() => {
    if (version !== generation || onAir || !state || $<HTMLDialogElement>('setup-dialog').open) return;
    void dispatch(chooseAction(state));
  }, 650);
}

$('app').addEventListener('click', event => {
  const button = (event.target as HTMLElement).closest<HTMLButtonElement>('button');
  if (!button || button.disabled) return;
  if (button.dataset.view) { scene.view(button.dataset.view as FloorView); return; }
  if (button.dataset.zoom) { scene.zoom(Number(button.dataset.zoom)); return; }
  const command = button.dataset.command;
  if (command === 'show-map') { document.querySelector('.mall-panel')?.scrollIntoView({ behavior: 'smooth', block: 'start' }); return; }
  if (command === 'rules') { $<HTMLDialogElement>('rules-dialog').showModal(); return; }
  if (command === 'close-rules') { $<HTMLDialogElement>('rules-dialog').close(); return; }
  if (command === 'voice') {
    announcer.toggle();
    $('voice').textContent = announcer.enabled ? 'Voice on' : 'Voice off';
    $('voice-status').textContent = announcer.status;
    $('voice').setAttribute('aria-pressed', String(announcer.enabled));
    if (state && !onAir) void announcer.speak(state.message);
    return;
  }
  if (command === 'radio') {
    const on = !radio.playing;
    try { localStorage.setItem(RADIO_PREF, on ? 'on' : 'off'); } catch { /* private mode */ }
    void setRadio(on);
    return;
  }
  if (command === 'new') {
    if (!state || state.phase === 'over') showSetup();
    else $<HTMLDialogElement>('restart-dialog').showModal();
    return;
  }
  if (command === 'cancel-restart') { $<HTMLDialogElement>('restart-dialog').close(); return; }
  if (command === 'confirm-restart') { $<HTMLDialogElement>('restart-dialog').close(); showSetup(); return; }
  if (!state || currentPlayer(state).control !== 'human') return;
  if (command === 'move' && selected) void dispatch({ type: 'move', to: selected });
  else if (command === 'event') void dispatch({ type: 'event', target: $<HTMLSelectElement>('event-target')?.value });
  else if (command === 'ready' || command === 'spin' || command === 'buy' || command === 'withdraw' || command === 'end') void dispatch({ type: command });
});
$('turn-panel').addEventListener('change', event => {
  if ((event.target as HTMLElement).id !== 'destination' || !state) return;
  selected = (event.target as HTMLSelectElement).value || undefined;
  renderPanel();
  if (selected) scene.view(String(board.get(selected)!.floor) as FloorView);
  scene.draw(state, selected);
  $<HTMLSelectElement>('destination').focus();
});
function updateMapView(view?: FloorView) {
  if (view) {
    document.querySelectorAll<HTMLButtonElement>('[data-view]').forEach(button => {
      button.setAttribute('aria-pressed', String(button.dataset.view === view));
    });
    $('floor-status').textContent = view === 'all' ? 'Overview · Both floors' : `Viewing Level ${Number(view) + 1} · ${view === '0' ? 'The Neon Walk' : 'The Upper Deck'}`;
  }
  document.querySelectorAll<HTMLButtonElement>('[data-view], [data-zoom]').forEach(button => { button.disabled = busy; });
  $('shopper-location').textContent = state ? `${currentPlayer(state).name} · Level ${board.get(currentPlayer(state).position)!.floor + 1}` : '';
}
window.addEventListener('announcer-error', event => {
  $('voice').textContent = 'Voice off';
  $('voice-status').textContent = (event as CustomEvent<string>).detail;
});
$('setup-dialog').addEventListener('cancel', event => event.preventDefault());
renderPanel();
showSetup();
