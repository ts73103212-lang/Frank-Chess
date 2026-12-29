// 画面側(client)と Worker のあいだの取り決め

import type { Engine } from './engine';

export type Method = keyof Engine;
export type RequestOf<M extends Method> = Parameters<Engine[M]>[0];
export type ResultOf<M extends Method> = ReturnType<Engine[M]>;

export interface EngineRequest<M extends Method = Method> {
  id: number;
  method: M;
  payload: RequestOf<M>;
}

export type EngineResponse =
  | { id: number; kind: 'result'; value: unknown }
  | { id: number; kind: 'error'; message: string }
  | { id: number; kind: 'progress'; done: number; total: number };
