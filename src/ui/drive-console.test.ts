import assert from 'node:assert/strict';
import { describe, it } from 'node:test';

type Listener = (event: Event) => void;

class FakeEvent {
  type: string;
  bubbles: boolean;
  cancelable: boolean;
  defaultPrevented = false;
  target: FakeElement | FakeWindow | null = null;
  pointerId = 0;
  clientX = 0;
  clientY = 0;
  key = '';

  constructor(type: string, init: Record<string, unknown> = {}) {
    this.type = type;
    this.bubbles = Boolean(init.bubbles);
    this.cancelable = Boolean(init.cancelable);
    if (typeof init.pointerId === 'number') this.pointerId = init.pointerId;
    if (typeof init.clientX === 'number') this.clientX = init.clientX;
    if (typeof init.clientY === 'number') this.clientY = init.clientY;
    if (typeof init.key === 'string') this.key = init.key;
  }

  preventDefault(): void {
    this.defaultPrevented = true;
  }
}

class FakeEventTarget {
  private readonly listeners = new Map<string, Listener[]>();

  addEventListener(type: string, listener: EventListenerOrEventListenerObject, _options?: unknown): void {
    const fn = typeof listener === 'function' ? listener : (event: Event) => listener.handleEvent(event);
    const list = this.listeners.get(type) ?? [];
    list.push(fn as Listener);
    this.listeners.set(type, list);
  }

  dispatchEvent(event: FakeEvent): boolean {
    event.target = this as unknown as FakeElement;
    for (const listener of this.listeners.get(event.type) ?? []) listener(event as unknown as Event);
    return !event.defaultPrevented;
  }
}

class FakeElement extends FakeEventTarget {
  id = '';
  dataset: Record<string, string> = {};
  classList = {
    toggle: (_name: string, _force?: boolean) => false,
  };
  children: FakeElement[] = [];

  constructor(id = '') {
    super();
    this.id = id;
  }

  querySelector<T extends FakeElement>(selector: string): T | null {
    if (selector.startsWith('#')) {
      const id = selector.slice(1);
      if (this.id === id) return this as unknown as T;
      for (const child of this.children) {
        const match = child.querySelector<T>(selector);
        if (match) return match;
      }
    }
    return null;
  }

  setAttribute(name: string, value: string): void {
    if (name.startsWith('data-')) this.dataset[name.slice(5)] = value;
  }

  setPointerCapture(_pointerId: number): void {}
  releasePointerCapture(_pointerId: number): void {}
}

class FakeWindow extends FakeEventTarget {}

class FakeDocument extends FakeEventTarget {
  hidden = false;
}

function installDom(): {
  root: FakeElement;
  wheel: FakeElement;
  gas: FakeElement;
  brake: FakeElement;
  driveConsole: FakeElement;
  win: FakeWindow;
} {
  const win = new FakeWindow();
  const doc = new FakeDocument();
  const rotor = new FakeElement('steer-rotor');
  const wheel = new FakeElement('steer-wheel');
  const gas = new FakeElement('drive-gas');
  const brake = new FakeElement('drive-brake');
  const driveConsole = new FakeElement('drive-console');
  wheel.children.push(rotor);
  driveConsole.children.push(wheel, gas, brake);
  const root = new FakeElement('chrome-root');
  root.children.push(driveConsole);

  Object.assign(globalThis, {
    window: win,
    document: doc,
    HTMLElement: FakeElement,
    SVGGElement: FakeElement,
    PointerEvent: FakeEvent,
    requestAnimationFrame: (cb: FrameRequestCallback) =>
      setTimeout(() => cb(performance.now()), 0) as unknown as number,
    cancelAnimationFrame: (id: number) => clearTimeout(id),
  });

  return { root, wheel, gas, brake, driveConsole, win };
}

function pointer(
  type: string,
  pointerId: number,
  clientX: number,
  clientY: number,
): FakeEvent {
  return new FakeEvent(type, {
    bubbles: true,
    cancelable: true,
    pointerId,
    clientX,
    clientY,
  });
}

describe('drive console pointer ownership', () => {
  it('keeps wheel and pedal state after lostpointercapture', async () => {
    const { root, wheel, gas, brake, win } = installDom();
    const { bindDriveConsole, syncDriveConsole } = await import('./drive-console');

    let steer = 0;
    let throttle = 0;
    bindDriveConsole(root as unknown as HTMLElement, {
      onSteer: (value) => {
        steer = value;
      },
      onThrottle: (value) => {
        throttle = value;
      },
      onSteerDirect: () => {},
    });

    wheel.dispatchEvent(pointer('pointerdown', 1, 80, 120));
    win.dispatchEvent(pointer('pointermove', 1, 80 + 38, 120));
    assert.equal(wheel.dataset.wheelDeg, '120.00');
    assert.equal(steer, 1);

    wheel.dispatchEvent(pointer('lostpointercapture', 1, 140, 120));
    win.dispatchEvent(pointer('pointermove', 1, 80 + 10, 124));
    assert.equal(wheel.dataset.wheelDeg, `${((10 / 38) * 120).toFixed(2)}`);
    assert.ok(steer > 0);
    assert.ok(steer < 1);

    gas.dispatchEvent(pointer('pointerdown', 2, 300, 700));
    assert.equal(gas.dataset.pressed, 'true');
    assert.equal(throttle, 1);
    gas.dispatchEvent(pointer('lostpointercapture', 2, 300, 700));
    assert.equal(gas.dataset.pressed, 'true');
    assert.equal(throttle, 1);

    brake.dispatchEvent(pointer('pointerdown', 3, 250, 700));
    assert.equal(brake.dataset.pressed, 'true');
    assert.equal(throttle, -1);
    brake.dispatchEvent(pointer('lostpointercapture', 3, 250, 700));
    assert.equal(brake.dataset.pressed, 'true');
    assert.equal(throttle, -1);

    win.dispatchEvent(pointer('pointerup', 1, 90, 124));
    win.dispatchEvent(pointer('pointerup', 2, 300, 700));
    win.dispatchEvent(pointer('pointerup', 3, 250, 700));
    syncDriveConsole(root as unknown as HTMLElement, { steer: 0 }, { gas: false, brake: false });
    assert.equal(gas.dataset.pressed, 'false');
    assert.equal(brake.dataset.pressed, 'false');
    assert.equal(throttle, 0);
  });
});
