import { describe, expect, it } from 'vitest';
import { entranceFrames, entrancePlan } from './entrances';
import { morphPlan } from './morph';

const box = (x: number) => ({ x, y: 0.1, w: 0.2, h: 0.2 });
const at = (id: string, x: number, more: object = {}) => ({ id, bbox: box(x), ...more });

describe('morphPlan', () => {
  it('glides elements met by key, fades out the left ones and in the new ones, pasted twice met in order', () => {
    const plan = morphPlan('a', [at('t', 0.1), at('gone', 0.5), at('dup', 0.3)], 'b', [
      at('new', 0.7),
      at('t2', 0.6, { morphKey: 't' }),
      at('dup2', 0.2, { morphKey: 'dup' }),
      at('dup3', 0.4, { morphKey: 'dup' }),
    ]);
    // The composed slides' own pieces (`MorphStage`): the slides by id, each element by its id.
    expect([plan.from, plan.to]).toEqual(['a', 'b']);
    expect(plan.leaving.map((part) => [part.key, part.from?.id])).toEqual([['gone', 'gone']]);
    expect(
      plan.coming.map((part) => [part.key, part.from?.box.x ?? null, part.to?.box.x, part.to?.id]),
    ).toEqual([
      ['new', null, 0.7, 'new'],
      ['t', 0.1, 0.6, 't2'],
      ['dup', 0.3, 0.2, 'dup2'],
      ['dup', null, 0.4, 'dup3'],
    ]);

    // Without keys (a slide made anew, the text typed or pasted before keys): the same text,
    // else the same name, in the same kind of element.
    const loose = morphPlan(
      'a',
      [
        at('shape', 0.1, { kind: 'shape', name: 'Rechteck 1', paragraphs: null }),
        at('title', 0.2, { kind: 'text', name: 'Textfeld 1', paragraphs: ['Slider'] }),
        at('box', 0.3, { kind: 'text', name: 'Textfeld 2', paragraphs: ['alt'] }),
      ],
      'b',
      [
        at('title2', 0.5, { kind: 'text', name: 'Textfeld 9', paragraphs: ['Slider'] }),
        at('box2', 0.6, { kind: 'text', name: 'Textfeld 2', paragraphs: ['neu'] }),
      ],
    );
    expect(loose.coming.map((part) => part.from?.box.x)).toEqual([0.2, 0.3]);
    expect(loose.leaving.map((part) => part.key)).toEqual(['shape']);

    // Entrances in the show: hidden until their turn, after the one before or with it, by order.
    const comes = entrancePlan([
      at('ground', 0.1),
      at('second', 0.2, { entrance: { effect: 'fly', start: 'after', from: 'left', order: 1 } }),
      at('first', 0.3, { entrance: { effect: 'rise', start: 'after', order: 0 } }),
      at('together', 0.4, { entrance: { effect: 'zoom', start: 'with', order: 2 } }),
    ])!;
    expect(comes.items.map((item) => [item.id, item.entrance.delay])).toEqual([
      ['first', 0],
      ['second', 0.5],
      ['together', 0.5],
    ]);
    expect(comes.seconds).toBe(1);
    // The composed element moved in a wrapper the size of the slide: off it by its right edge.
    expect(entranceFrames(comes.items[1]!.entrance, comes.items[1]!.box)[0]).toEqual({
      transform: 'translateX(-40%)',
    });
    expect(entranceFrames(comes.items[2]!.entrance, comes.items[2]!.box)[0]).toMatchObject({
      transformOrigin: '50% 20%',
    });
    expect(entrancePlan([at('ground', 0.1)])).toBeNull();
  });
});
