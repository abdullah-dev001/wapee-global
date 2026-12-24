import { describe, expect, it } from 'vitest';

import { createEscapeHandlers, createOverlayStack } from './overlayStack';

function setup() {
  const log: string[] = [];
  const stack = createOverlayStack({
    lock: () => log.push('lock'),
    unlock: () => log.push('unlock'),
  });
  const open = (name: string, lockScroll = true) =>
    stack.push({ dismiss: () => log.push(`dismiss ${name}`), lockScroll });
  return { log, stack, open };
}

describe('overlay stack', () => {
  it('dismisses only the newest, then the one under it', () => {
    const { log, stack, open } = setup();
    open('page', false);
    const closeDialog = open('dialog', false);
    stack.dismissTop();
    closeDialog();
    stack.dismissTop();
    expect(log).toEqual(['dismiss dialog', 'dismiss page']);
  });

  it('releases the lock once, whatever order they close in', () => {
    const { log, stack, open } = setup();
    const first = open('first');
    const second = open('second');
    first();
    expect(log).toEqual(['lock']);
    second();
    second(); // a repeated removal is harmless
    expect(log).toEqual(['lock', 'unlock']);
    expect(stack.size()).toBe(0);
  });

  it('does not lock for an overlay that asks not to', () => {
    const { log, open } = setup();
    open('panel', false)();
    expect(log).toEqual([]);
  });
});

describe('createEscapeHandlers', () => {
  const press = (key: string, isComposing = false) => {
    let stopped = false;
    return { key, isComposing, stopPropagation: () => (stopped = true), stopped: () => stopped };
  };

  it('dismisses on keydown and swallows the matching keyup only', () => {
    let dismissed = 0;
    const handlers = createEscapeHandlers({ size: () => 2, dismissTop: () => void dismissed++ });
    handlers.keydown(press('a'));
    handlers.keydown(press('Escape', true));
    expect(dismissed).toBe(0);
    handlers.keydown(press('Escape'));
    expect(dismissed).toBe(1);
    const up = press('Escape');
    handlers.keyup(up);
    expect(up.stopped()).toBe(true);
    const stray = press('Escape');
    handlers.keyup(stray);
    expect(stray.stopped()).toBe(false);
  });
});
