import type { Mode } from './app';

/** 台本だけが動く場面 */
export class SceneMode implements Mode {
  readonly name = 'scene';
  readonly plain = true;
  constructor(
    private f: (dt: number) => void = () => undefined,
    private off: () => void = () => undefined,
  ) {}
  update(dt: number): void {
    this.f(dt);
  }
  exit(): void {
    this.off();
  }
}
