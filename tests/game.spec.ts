import { test, expect, type Page } from '@playwright/test';

async function newRace(page: Page, controls: string[]) {
  await page.goto('./');
  await expect(page.getByRole('heading', { name: 'Meet the shoppers.' })).toBeVisible();
  await page.locator('#player-count').selectOption(String(controls.length));
  for (let i = 0; i < controls.length; i++) await page.locator(`#control-${i}`).selectOption(controls[i]);
  await page.getByRole('button', { name: 'Hit the mall' }).click();
  await expect(page.locator('#setup-dialog')).not.toBeVisible();
  await expect(page.locator('#board-loading')).toHaveCount(0);
}

test('default setup, human turn, spin, destination, rules and restart', async ({ page }) => {
  const errors: string[] = [];
  page.on('pageerror', error => errors.push(error.message));
  await page.goto('./');
  await expect(page.locator('#control-0')).toHaveValue('human');
  await expect(page.locator('#control-3')).toHaveValue('medium');
  await page.getByRole('button', { name: 'Hit the mall' }).click();
  await expect(page.locator('canvas')).toBeVisible();
  await expect(page.locator('#board-loading')).toHaveCount(0);
  await page.getByRole('button', { name: "I'm ready" }).click();
  await page.getByRole('button', { name: 'Spin to shop' }).click();
  await expect(page.locator('#destination')).toBeVisible();
  await page.locator('#destination').selectOption('0-0');
  await page.getByRole('button', { name: 'Go to this stop' }).click();
  await expect(page.getByText("YOU'VE ARRIVED · LEVEL 1", { exact: true })).toBeVisible();
  await page.getByRole('button', { name: 'How to play' }).click();
  await expect(page.locator('#rules-dialog')).toBeVisible();
  await page.getByRole('button', { name: "Let's shop" }).click();
  await page.getByRole('button', { name: 'New race' }).click();
  await page.getByRole('button', { name: 'Keep shopping' }).click();
  await expect(page.locator('#destination')).toHaveCount(0);
  await page.getByRole('button', { name: 'New race' }).click();
  await page.locator('#restart-dialog').getByRole('button', { name: 'New race' }).click();
  await expect(page.locator('#setup-dialog')).toBeVisible();
  expect(errors).toEqual([]);
});

test('artwork loading failures are visible and the destination list stays playable', async ({ page }) => {
  await page.route('**/assets/mall-places.webp', route => route.abort());
  await page.goto('./');
  await page.getByRole('button', { name: 'Hit the mall' }).click();
  await expect(page.locator('#board-loading')).toHaveAttribute('role', 'alert');
  await expect(page.locator('#board-loading')).toContainText('Mall artwork could not load');
  await page.getByRole('button', { name: "I'm ready" }).click();
  await page.getByRole('button', { name: 'Spin to shop' }).click();
  await page.locator('#destination').selectOption('0-0');
  await page.getByRole('button', { name: 'Go to this stop' }).click();
  await expect(page.getByText("YOU'VE ARRIVED · LEVEL 1", { exact: true })).toBeVisible();
});

test('shopping items have graphics and all selected products rotate on a new race', async ({ page }) => {
  const artResponse = page.waitForResponse(response => response.url().endsWith('/assets/shopping-items.webp'));
  await newRace(page, ['human', 'human']);
  expect((await artResponse).ok()).toBe(true);
  const names = page.locator('.shopping-list strong');
  const icons = page.locator('.shopping-list .item-art');
  const before = await names.allTextContents();
  await expect(icons).toHaveCount(6);
  for (const icon of await icons.all()) {
    await expect(icon).toBeVisible();
    await expect(icon).toHaveAttribute('aria-hidden', 'true');
    const size = await icon.boundingBox();
    expect(size!.width).toBeGreaterThanOrEqual(40);
    expect(size!.height).toBeGreaterThanOrEqual(40);
  }
  await page.getByRole('button', { name: 'New race' }).click();
  await page.getByRole('button', { name: 'Keep shopping' }).click();
  await expect(names).toHaveText(before);
  await page.getByRole('button', { name: 'New race' }).click();
  await page.locator('#restart-dialog').getByRole('button', { name: 'New race' }).click();
  await page.getByRole('button', { name: 'Hit the mall' }).click();
  await expect(icons).toHaveCount(6);
  const after = await names.allTextContents();
  expect(after).toHaveLength(6);
  expect(after.every(name => !before.includes(name))).toBe(true);
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth)).toBe(true);
});

test('two humans hand off cleanly with keyboard-accessible destinations and no overflow', async ({ page }) => {
  await newRace(page, ['human', 'human']);
  await page.getByRole('button', { name: "I'm ready" }).click();
  await page.getByRole('button', { name: 'Spin to shop' }).click();
  await page.locator('#destination').selectOption('0-0');
  await page.getByRole('button', { name: 'Go to this stop' }).click();
  await expect(page.getByRole('button', { name: 'Skip / end turn' })).toBeVisible();
  await page.getByRole('button', { name: 'Skip / end turn' }).click();
  await expect(page.getByRole('heading', { name: 'Pass to Jade' })).toBeVisible();
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth)).toBe(true);
  await page.getByRole('button', { name: 'Focus level 2' }).click();
  await expect(page.locator('canvas')).toBeVisible();
});

test('enlarged floor views switch without moving the shopper and follow cross-floor moves', async ({ page, isMobile }) => {
  const errors: string[] = [];
  page.on('pageerror', error => errors.push(error.message));
  await newRace(page, ['human', 'human']);
  const level1 = page.getByRole('button', { name: 'Focus level 1' });
  const level2 = page.getByRole('button', { name: 'Focus level 2' });
  await expect(level1).toHaveAttribute('aria-pressed', 'true');
  await expect(page.locator('#floor-status')).toContainText('Viewing Level 1');
  const bounds = await page.locator('#board').boundingBox();
  expect(bounds!.height).toBeGreaterThanOrEqual(isMobile ? 400 : 600);
  const firstFloor = await page.locator('canvas').screenshot();
  await level2.click();
  await expect(level2).toHaveAttribute('aria-pressed', 'true');
  await expect(level1).toHaveAttribute('aria-pressed', 'false');
  await expect(page.locator('#floor-status')).toContainText('Viewing Level 2');
  await expect(page.locator('#shopper-location')).toHaveText('You · Level 1');
  expect(firstFloor.equals(await page.locator('canvas').screenshot())).toBe(false);
  await page.getByRole('button', { name: 'Show both floors' }).click();
  await expect(page.locator('#floor-status')).toContainText('Both floors');
  await level1.click();
  await page.getByRole('button', { name: "I'm ready" }).click();
  await page.getByRole('button', { name: 'Spin to shop' }).click();
  await page.locator('#destination').selectOption('1-0');
  await expect(level2).toHaveAttribute('aria-pressed', 'true');
  await expect(page.locator('#shopper-location')).toHaveText('You · Level 1');
  await page.getByRole('button', { name: 'Go to this stop' }).click();
  await expect(page.locator('#shopper-location')).toHaveText('You · Level 2');
  await expect(level2).toHaveAttribute('aria-pressed', 'true');
  await page.getByRole('button', { name: 'Skip / end turn' }).click();
  await expect(level1).toHaveAttribute('aria-pressed', 'true');
  await expect(page.locator('#shopper-location')).toHaveText('Jade · Level 1');
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth)).toBe(true);
  expect(errors).toEqual([]);
});

test('map cards and walkway spaces select their real legal destinations', async ({ page, isMobile }) => {
  await newRace(page, ['human', 'human']);
  await page.getByRole('button', { name: "I'm ready" }).click();
  await page.evaluate(() => {
    const random = Math.random;
    Math.random = () => 0.99;
    document.querySelector<HTMLButtonElement>('[data-command="spin"]')!.click();
    Math.random = random;
  });
  await expect(page.locator('#destination')).toBeVisible();
  if (isMobile) {
    await expect(page.getByRole('button', { name: 'Choose on the map' })).toBeVisible();
    await page.getByRole('button', { name: 'Choose on the map' }).click();
  }
  const canvas = page.locator('canvas');
  const size = await canvas.boundingBox();
  const width = Math.min(290, (size!.width - 96) / 2);
  const leftX = 12 + width / 2;
  const walkwayX = 12 + width + 12;
  const rowGap = (size!.height - 164) / 5;
  await canvas.click({ position: { x: walkwayX, y: 82 + rowGap / 2 } });
  await expect(page.locator('#destination')).toHaveValue('0-walk-0');
  await canvas.click({ position: { x: leftX, y: 82 + rowGap } });
  await expect(page.locator('#destination')).toHaveValue('0-1');
  await page.getByRole('button', { name: 'Focus level 2' }).click();
  await canvas.click({ position: { x: leftX, y: 82 } });
  await expect(page.locator('#destination')).toHaveValue('1-0');
  await page.getByRole('button', { name: 'Go to this stop' }).click();
  await expect(page.locator('#shopper-location')).toHaveText('You · Level 2');
});

test('the map remains usable at narrow phone widths', async ({ page }) => {
  await page.emulateMedia({ reducedMotion: 'reduce' });
  await page.setViewportSize({ width: 320, height: 700 });
  await newRace(page, ['human', 'human']);
  await page.getByRole('button', { name: "I'm ready" }).click();
  await page.evaluate(() => {
    const random = Math.random;
    Math.random = () => 0.99;
    document.querySelector<HTMLButtonElement>('[data-command="spin"]')!.click();
    Math.random = random;
  });
  await expect(page.locator('#destination')).toBeVisible();
  const canvas = page.locator('canvas');
  const size = await canvas.boundingBox();
  const cardWidth = Math.min(290, (size!.width - 96) / 2);
  expect(cardWidth).toBeGreaterThanOrEqual(95);
  const tap = async (x: number, y: number) => {
    await canvas.evaluate(element => element.scrollIntoView({ block: 'start' }));
    await canvas.click({ position: { x, y } });
  };
  await tap(size!.width / 2, 82);
  await expect(page.locator('#destination')).toHaveValue('0-walk-11');
  await tap(12 + cardWidth + 12, 82);
  await expect(page.locator('#destination')).toHaveValue('0-0');
  await tap(12 + cardWidth / 2, 82 + (size!.height - 164) / 5);
  await expect(page.locator('#destination')).toHaveValue('0-1');
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth)).toBe(true);
});

test('resizing during a move does not stall the turn', async ({ page }) => {
  await newRace(page, ['human', 'human']);
  await page.getByRole('button', { name: "I'm ready" }).click();
  await page.evaluate(() => {
    const random = Math.random;
    Math.random = () => 0.99;
    document.querySelector<HTMLButtonElement>('[data-command="spin"]')!.click();
    Math.random = random;
  });
  await page.locator('#destination').selectOption('0-3');
  await page.getByRole('button', { name: 'Go to this stop' }).click();
  await page.setViewportSize({ width: 620, height: 800 });
  await expect(page.locator('.event-card')).toBeVisible();
});

test('restarting during a multi-step move cancels the old animation', async ({ page }) => {
  await newRace(page, ['human', 'human']);
  await page.getByRole('button', { name: "I'm ready" }).click();
  await page.evaluate(() => {
    const random = Math.random;
    Math.random = () => 0.99;
    document.querySelector<HTMLButtonElement>('[data-command="spin"]')!.click();
    Math.random = random;
  });
  await page.locator('#destination').selectOption('0-3');
  await page.evaluate(() => {
    document.querySelector<HTMLButtonElement>('[data-command="move"]')!.click();
    document.querySelector<HTMLButtonElement>('.bottom-strip [data-command="new"]')!.click();
    document.querySelector<HTMLButtonElement>('[data-command="confirm-restart"]')!.click();
  });
  await expect(page.locator('#setup-dialog')).toBeVisible();
  await page.getByRole('button', { name: 'Hit the mall' }).click();
  await expect(page.getByRole('heading', { name: 'Pass to You' })).toBeVisible();
  await expect(page.locator('#shopper-location')).toHaveText('You · Level 1');
  await expect(page.locator('.event-card')).toHaveCount(0);
});

test('all-AI race reaches a winner through the live turn flow', async ({ page }) => {
  test.setTimeout(240000);
  await page.clock.install();
  await newRace(page, ['hard', 'medium']);
  for (let i = 0; i < 2600; i++) {
    if (await page.getByRole('button', { name: 'Run it back' }).count()) break;
    // Let each movement tween complete without rendering every idle animation frame.
    await page.clock.fastForward(250);
  }
  await expect(page.getByRole('button', { name: 'Run it back' })).toBeVisible();
  await expect(page.locator('#turn-panel h2').last()).toContainText('wins!');
  await page.getByRole('button', { name: 'Run it back' }).click();
  await expect(page.locator('#setup-dialog')).toBeVisible();
});

test('missing speech support stays playable in text mode', async ({ page }) => {
  await page.addInitScript(() => {
    Object.defineProperty(window, 'speechSynthesis', { value: undefined, configurable: true });
    Reflect.deleteProperty(window, 'speechSynthesis');
    Object.defineProperty(window, 'SpeechSynthesisUtterance', { value: undefined, configurable: true });
    Reflect.deleteProperty(window, 'SpeechSynthesisUtterance');
  });
  await newRace(page, ['human', 'human']);
  await page.getByRole('button', { name: 'Voice off' }).click();
  await expect(page.locator('#voice-status')).toContainText('text mode');
  await page.getByRole('button', { name: "I'm ready" }).click();
  await expect(page.getByRole('button', { name: 'Spin to shop' })).toBeEnabled();
});

test('humans can land on an event and resolve its choice through the UI', async ({ page }) => {
  await newRace(page, ['human', 'human']);
  for (let turn = 0; turn < 3; turn++) {
    await page.getByRole('button', { name: "I'm ready" }).click();
    await page.getByRole('button', { name: 'Spin to shop' }).click();
    const destinations = page.locator('#destination');
    await expect(destinations).toBeVisible();
    const canReachEvent = await destinations.locator('option[value="0-11"]').count();
    await destinations.selectOption(canReachEvent ? '0-11' : '0-walk-11');
    await page.getByRole('button', { name: 'Go to this stop' }).click();
    if (canReachEvent) break;
    await page.getByRole('button', { name: 'Skip / end turn' }).click();
  }
  await expect(page.locator('.event-card')).toBeVisible();
  await expect(page.locator('#radio-panel')).toHaveClass(/on-air/);
  await expect(page.locator('#on-air-line')).toContainText('mall moment');
  if (await page.locator('#event-target').count()) {
    const value = await page.locator('#event-target option').last().getAttribute('value');
    await page.locator('#event-target').selectOption(value!);
  }
  await page.locator('.turn-controls .primary').click();
  await expect(page.getByRole('button', { name: "I'm ready" })).toBeVisible();
  await expect(page.locator('#announcement')).not.toContainText('Mall moment!');
});

test('restarting cancels an in-flight spin and queued AI work', async ({ page }) => {
  await page.clock.install();
  await newRace(page, ['human', 'hard']);
  await page.getByRole('button', { name: "I'm ready" }).click();
  await page.getByRole('button', { name: 'Spin to shop' }).click();
  await page.getByRole('button', { name: 'New race' }).click();
  await page.locator('#restart-dialog').getByRole('button', { name: 'New race' }).click();
  await page.clock.runFor(2000);
  await page.getByRole('button', { name: 'Hit the mall' }).click();
  await page.clock.runFor(2000);
  await expect(page.getByRole('heading', { name: 'Pass to You' })).toBeVisible();
  await expect(page.locator('#destination')).toHaveCount(0);
  await expect(page.locator('#scoreboard .bag-count').first()).toContainText('0');
});

test('mall radio plays with a live equalizer and remembers being switched off', async ({ page }) => {
  await newRace(page, ['human', 'human']);
  const toggle = page.locator('#radio');
  await expect(toggle).toHaveAttribute('aria-pressed', 'true');
  await expect(page.locator('#now-playing')).toContainText('Now playing');
  const levels = () => page.locator('#equalizer i').evaluateAll(bars => bars.map(bar => (bar as HTMLElement).style.getPropertyValue('--level')).join(','));
  await expect.poll(async () => new Set([await levels(), await levels(), await levels()]).size, { timeout: 5000 }).toBeGreaterThan(1);
  await toggle.click();
  await expect(toggle).toHaveText('Radio off');
  await newRace(page, ['human', 'human']);
  await expect(toggle).toHaveAttribute('aria-pressed', 'false');
});
