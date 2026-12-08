import type { DemoRepository } from '../repositories/demo.repository';

/** Replay support for the demo: restores the seeded day after "Simulate Parts Delay". */
export class DemoService {
  constructor(private readonly demo: DemoRepository) {}

  reset() {
    return this.demo.resetToBaseline();
  }
}
