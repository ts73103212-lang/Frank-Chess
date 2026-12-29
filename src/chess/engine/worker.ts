// Worker の入口。届いた依頼を順番にエンジンへ渡し、答えを番号つきで返すだけの薄い層。

import { type Engine, createEngine } from './engine';
import type { EngineRequest, EngineResponse } from './protocol';

const scope = self as unknown as DedicatedWorkerGlobalScope;
const reply = (message: EngineResponse): void => scope.postMessage(message);
const engine: Engine = createEngine();

scope.onmessage = (event: MessageEvent<EngineRequest>) => {
  const { id, method, payload } = event.data;
  try {
    const value =
      method === 'review'
        ? engine.review(payload as Parameters<Engine['review']>[0], (done, total) =>
            reply({ id, kind: 'progress', done, total }),
          )
        : (engine[method] as (p: typeof payload) => unknown)(payload);
    reply({ id, kind: 'result', value });
  } catch (error) {
    reply({ id, kind: 'error', message: error instanceof Error ? error.message : String(error) });
  }
};
