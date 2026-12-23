import { act, fireEvent, renderHook } from '@testing-library/preact';

import { usePlayerShortcuts } from '../usePlayerShortcuts';
import { createFakeAudio } from './fakeAudio';

const press = (target: Element | Document, key: string, init: KeyboardEventInit = {}): boolean =>
  fireEvent.keyDown(target, { key, bubbles: true, cancelable: true, ...init });

describe('usePlayerShortcuts', () => {
  let audio: ReturnType<typeof createFakeAudio>;

  beforeEach(() => {
    audio = createFakeAudio('https://a.example/1.mp3');
    audio.setDuration(3600);
    audio.currentTime = 600;
  });

  afterEach(() => {
    document.body.replaceChildren();
  });

  const setup = (enabled = true, onSpeedStep?: (direction: 1 | -1) => void) =>
    renderHook(() => usePlayerShortcuts({ current: audio }, enabled, onSpeedStep));

  it('plays and pauses with Space, without scrolling the page', () => {
    setup();

    expect(press(document.body, ' ')).toBe(false);
    expect(audio.paused).toBe(false);

    press(document.body, ' ');
    expect(audio.paused).toBe(true);
  });

  it('skips back 15 and forward 30 seconds with the arrow keys', () => {
    setup();

    expect(press(document.body, 'ArrowLeft')).toBe(false);
    expect(audio.currentTime).toBe(585);

    press(document.body, 'ArrowRight');
    expect(audio.currentTime).toBe(615);
  });

  it.each([
    ['the search field', '<input type="search" />', 'input'],
    ['a text area', '<textarea></textarea>', 'textarea'],
    ['editable text', '<div contenteditable="true"><b>x</b></div>', 'b'],
    ['the audio controls', '<audio controls></audio>', 'audio'],
    ['a slider', '<div role="slider" tabindex="0"></div>', 'div'],
  ])('leaves every key to %s', (_name, html, selector) => {
    document.body.innerHTML = html;
    const target = document.body.querySelector(selector) as HTMLElement;
    setup();

    expect(press(target, ' ')).toBe(true);
    expect(press(target, 'ArrowLeft')).toBe(true);
    expect(press(target, 'ArrowRight')).toBe(true);
    expect(press(target, '>', { shiftKey: true })).toBe(true);

    expect(audio.play).not.toHaveBeenCalled();
    expect(audio.currentTime).toBe(600);
  });

  it('leaves Space to a focused button or link, but still skips from one', () => {
    document.body.innerHTML =
      '<button type="button"><span>Play</span></button><a href="/">Home</a>';
    const label = document.body.querySelector('span') as HTMLElement;
    const link = document.body.querySelector('a') as HTMLElement;
    setup();

    expect(press(label, ' ')).toBe(true);
    expect(press(label, ' ', { repeat: true })).toBe(true);
    expect(press(link, ' ')).toBe(true);
    expect(audio.play).not.toHaveBeenCalled();

    press(label, 'ArrowRight');
    expect(audio.currentTime).toBe(630);
  });

  it.each([
    ['Ctrl', { ctrlKey: true }],
    ['Alt', { altKey: true }],
    ['Meta', { metaKey: true }],
    ['Shift', { shiftKey: true }],
  ])('leaves %s combinations to the browser', (_name, modifiers) => {
    setup();

    expect(press(document.body, 'ArrowLeft', modifiers)).toBe(true);
    expect(press(document.body, ' ', modifiers)).toBe(true);
    expect(audio.currentTime).toBe(600);
    expect(audio.play).not.toHaveBeenCalled();
  });

  it('slows down with < and speeds up with >, typed with Shift or without', () => {
    const onSpeedStep = jest.fn();
    setup(true, onSpeedStep);

    // US layout: Shift with the comma and period keys
    expect(press(document.body, '<', { shiftKey: true, code: 'Comma' })).toBe(false);
    expect(press(document.body, '>', { shiftKey: true, code: 'Period' })).toBe(false);
    // German layout: < has a key of its own
    expect(press(document.body, '<', { code: 'IntlBackslash' })).toBe(false);
    expect(onSpeedStep.mock.calls).toEqual([[-1], [1], [-1]]);

    // Comma and period themselves are not shortcuts
    expect(press(document.body, ',')).toBe(true);
    expect(press(document.body, '.')).toBe(true);
    // Neither is Shift with another key
    expect(press(document.body, 'ArrowRight', { shiftKey: true })).toBe(true);
    expect(onSpeedStep).toHaveBeenCalledTimes(3);
    expect(audio.currentTime).toBe(600);
  });

  it('leaves < and > to the page with Ctrl, Alt or Meta, while typing, or with no speed to change', async () => {
    const onSpeedStep = jest.fn();
    document.body.innerHTML = '<input type="search" />';
    const input = document.body.querySelector('input') as HTMLElement;
    const { unmount } = setup(true, onSpeedStep);

    expect(press(document.body, '>', { shiftKey: true, ctrlKey: true })).toBe(true);
    expect(press(document.body, '>', { shiftKey: true, altKey: true })).toBe(true);
    expect(press(document.body, '<', { metaKey: true })).toBe(true);
    expect(press(input, '<', { shiftKey: true })).toBe(true);
    expect(onSpeedStep).not.toHaveBeenCalled();

    await act(() => unmount());
    setup(true);
    expect(press(document.body, '>', { shiftKey: true })).toBe(true);
    expect(onSpeedStep).not.toHaveBeenCalled();
  });

  it('prevents scrolling on a held Space without toggling playback again', () => {
    setup();

    expect(press(document.body, ' ')).toBe(false);
    expect(press(document.body, ' ', { repeat: true })).toBe(false);
    expect(audio.paused).toBe(false);
    expect(audio.play).toHaveBeenCalledTimes(1);
    expect(audio.pause).not.toHaveBeenCalled();
  });

  it('ignores a key already handled and other keys', () => {
    setup();

    press(document.body, 'k');

    const handled = new KeyboardEvent('keydown', { key: ' ', bubbles: true, cancelable: true });
    handled.preventDefault();
    document.body.dispatchEvent(handled);

    expect(audio.play).not.toHaveBeenCalled();
  });

  it('does nothing before an episode is loaded', () => {
    audio.removeAttribute('src');
    setup();

    expect(press(document.body, ' ')).toBe(true);
    expect(audio.play).not.toHaveBeenCalled();
  });

  it('listens only while enabled, and stops on unmount', async () => {
    setup(false);
    expect(press(document.body, ' ')).toBe(true);

    const { unmount } = setup(true);
    // Preact runs an unmounted component's effect cleanups after paint; act flushes them
    await act(() => unmount());

    expect(press(document.body, ' ')).toBe(true);
    expect(audio.play).not.toHaveBeenCalled();
  });
});
