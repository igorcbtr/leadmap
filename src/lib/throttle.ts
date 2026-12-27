// Очереди к чужим серверам: по одному запросу и с паузой между ними.

export const sleep = (ms: number, signal?: AbortSignal) =>
  new Promise<void>((resolve, reject) => {
    if (signal?.aborted) return reject(signal.reason);
    const done = () => {
      signal?.removeEventListener('abort', abort);
      resolve();
    };
    const timer = setTimeout(done, ms);
    const abort = () => {
      clearTimeout(timer);
      reject(signal!.reason);
    };
    signal?.addEventListener('abort', abort, { once: true });
  });

/** Выполняет задачи строго по одной; между началом соседних проходит не меньше intervalMs. */
export function createQueue(intervalMs: number) {
  let tail: Promise<unknown> = Promise.resolve();
  let lastStart = 0;
  return function run<T>(task: () => Promise<T>, signal?: AbortSignal): Promise<T> {
    const result = tail.then(async () => {
      signal?.throwIfAborted();
      const wait = lastStart + intervalMs - Date.now();
      if (wait > 0) await sleep(wait, signal);
      lastStart = Date.now();
      return task();
    });
    tail = result.catch(() => {});
    return result;
  };
}
