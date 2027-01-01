import { InjectionToken } from '@angular/core';

let loadPromise: Promise<void> | undefined;

/**
 * Define `<altcha-widget>`. Loaded on demand, because only the register page
 * uses it.
 */
export function loadAltcha() {
  loadPromise ??= import('altcha/external').then(
    () => {
      globalThis.$altcha.algorithms.set(
        'PBKDF2/SHA-256',
        () =>
          new Worker(new URL('./altcha-pbkdf2.worker', import.meta.url), {
            type: 'module',
          }),
      );
    },
    (error: unknown) => {
      // let the next call try again
      loadPromise = undefined;
      throw error;
    },
  );
  return loadPromise;
}

/** A token, so that tests can do without the real widget */
export const LOAD_ALTCHA = new InjectionToken<() => Promise<void>>(
  'LOAD_ALTCHA',
  { providedIn: 'root', factory: () => loadAltcha },
);
