// Leave time for the UI to render, even on platforms without an idle scheduler.
export function runWhenIdle(task: () => void) {
  if (typeof globalThis.requestIdleCallback === 'function') {
    globalThis.requestIdleCallback(task, { timeout: 500 });
  } else {
    setTimeout(task, 0);
  }
}

export const waitForIdle = () => new Promise<void>((resolve) => runWhenIdle(resolve));

export function runInBackground(fn: () => Promise<unknown> | void) {
  runWhenIdle(() => {
    Promise.resolve()
      .then(fn)
      .catch((error) => console.warn('background task error', error));
  });
}

export default runInBackground;
