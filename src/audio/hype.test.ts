import { describe, expect, it } from 'vitest';
import { createGame, type GameState } from '../game/rules';
import { hypeLine } from './hype';

const game = () => createGame([{ name: 'Ada', control: 'human' }, { name: 'Bo', control: 'easy' }], () => 0.3);

describe('mall radio interruptions', () => {
  it('cuts in when a shopper draws a mall moment card', () => {
    const before = game();
    const after: GameState = { ...structuredClone(before), phase: 'event', event: 'clearance' };
    const line = hypeLine(before, after, () => 0)!;
    expect(line).toContain('Ada just hit a mall moment: Clearance craze!');
    expect(line).toMatch(/^Cut the music!/);
  });

  it('cuts in once for the winner and stays quiet on ordinary turns', () => {
    const before = game();
    expect(hypeLine(before, { ...structuredClone(before), phase: 'move', spin: 3 })).toBeUndefined();
    const won: GameState = { ...structuredClone(before), phase: 'over', winner: 1 };
    expect(hypeLine(before, won)).toContain('Bo bagged all six finds');
    expect(hypeLine(won, won)).toBeUndefined();
    const resolving: GameState = { ...structuredClone(before), phase: 'event', event: 'sale' };
    expect(hypeLine(resolving, resolving)).toBeUndefined();
  });
});
