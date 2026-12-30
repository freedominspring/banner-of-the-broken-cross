// Fixed-timestep loop (60 Hz sim, interpolated render).
export const SIM_HZ = 60, DT = 1 / SIM_HZ, MAX_STEPS = 5;
export interface LoopHooks { poll(): void; step(dt: number): void; render(alpha: number, frameDt: number): void; }
export class FixedLoop {
  private acc = 0; private last = 0; private raf = 0; running = false; paused = false;
  constructor(private hooks: LoopHooks) {}
  start() {
    if (this.running) return; this.running = true; this.last = performance.now();
    const frame = (now: number) => {
      if (!this.running) return;
      const frameDt = Math.min((now - this.last) / 1000, 0.25); this.last = now;
      this.hooks.poll();
      if (!this.paused) { this.acc += frameDt; let steps = 0; while (this.acc >= DT && steps++ < MAX_STEPS) { this.hooks.step(DT); this.acc -= DT; } if (steps >= MAX_STEPS) this.acc = 0; }
      this.hooks.render(this.acc / DT, frameDt);
      this.raf = requestAnimationFrame(frame);
    };
    this.raf = requestAnimationFrame(frame);
  }
  stop() { this.running = false; cancelAnimationFrame(this.raf); }
}
/** pure accumulator helper for tests */
export function stepsFor(acc: number, frameDt: number) { acc += Math.min(frameDt, 0.25); let n = 0; while (acc >= DT && n < MAX_STEPS) { acc -= DT; n++; } return { steps: n, acc }; }
