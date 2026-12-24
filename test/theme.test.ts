import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { test } from 'node:test';
import { runInThisContext } from 'node:vm';
import { getTheme, setTheme } from '../src/theme.ts';

/** Runs the inline script of `index.html` on small stand-ins for the browser. */
function load(dark: boolean) {
  const store = new Map<string, string>();
  const page = new Set<string>();
  const system = { matches: dark, listeners: [] as (() => void)[] };
  const windowListeners: Record<string, (() => void)[]> = {};
  Object.assign(globalThis, {
    localStorage: {
      getItem: (key: string) => store.get(key) ?? null,
      setItem: (key: string, value: string) => store.set(key, value),
      removeItem: (key: string) => store.delete(key),
    },
    matchMedia: (query: string) => ({
      get matches() {
        return query === '(prefers-color-scheme: dark)' && system.matches;
      },
      addEventListener: (type: string, listener: () => void) => {
        if (type === 'change') system.listeners.push(listener);
      },
    }),
    document: {
      documentElement: {
        classList: {
          toggle: (name: string, on: boolean) =>
            on ? page.add(name) : page.delete(name),
        },
      },
    },
    addEventListener: (type: string, listener: () => void) =>
      (windowListeners[type] ??= []).push(listener),
    dispatchEvent: (event: Event) =>
      windowListeners[event.type]?.forEach((listener) => listener()),
  });
  const html = readFileSync(new URL('../index.html', import.meta.url), 'utf8');
  const [, script = ''] = /<script>([\s\S]*?)<\/script>/.exec(html) ?? [];
  runInThisContext(script);
  return {
    isDark: () => page.has('dark'),
    setSystem(next: boolean) {
      system.matches = next;
      system.listeners.forEach((listener) => listener());
    },
    store,
  };
}

test('with no choice, the page follows the system', () => {
  const page = load(true);
  assert.ok(page.isDark());
  page.setSystem(false);
  assert.ok(!page.isDark());
  page.setSystem(true);
  assert.ok(page.isDark());
});

test('a chosen theme wins over the system', () => {
  const dark = load(true);
  setTheme('light');
  assert.equal(getTheme(), 'light');
  assert.ok(!dark.isDark());
  const light = load(false);
  setTheme('dark');
  assert.equal(getTheme(), 'dark');
  assert.ok(light.isDark());
});

test('the system theme follows the system again', () => {
  const page = load(true);
  setTheme('light');
  setTheme('system');
  assert.equal(getTheme(), 'system');
  assert.ok(page.isDark());
  page.store.set('theme', 'blue');
  assert.equal(getTheme(), 'system');
});
