import { describe, expect, it } from 'vitest';
import * as fc from 'fast-check';
import { compareHLC, nextHLC, receiveHLC, EPOCH_HLC } from './hlc';
import type { HLC } from '../events/types';

describe('nextHLC', () => {
  it('advances wall time and resets the logical counter when the clock has moved forward', () => {
    const prev: HLC = { wallTime: 1000, logical: 5, deviceId: 'a' };
    const next = nextHLC(prev, 'a');
    expect(next.wallTime).toBeGreaterThan(prev.wallTime);
    expect(next.logical).toBe(0);
  });

  it('bumps the logical counter when the wall clock has not advanced past the previous event', () => {
    const future: HLC = { wallTime: Date.now() + 10_000, logical: 3, deviceId: 'a' };
    const next = nextHLC(future, 'a');
    expect(next.wallTime).toBe(future.wallTime);
    expect(next.logical).toBe(4);
  });
});

describe('receiveHLC', () => {
  it('takes the max of local, remote, and now, breaking ties by bumping the logical counter', () => {
    // wallTime set well into the future so "now" never dominates the merge being tested here
    const wallTime = Date.now() + 10_000;
    const local: HLC = { wallTime, logical: 2, deviceId: 'a' };
    const remote: HLC = { wallTime, logical: 5, deviceId: 'b' };
    const merged = receiveHLC(local, remote, 'a');
    expect(merged.wallTime).toBe(wallTime);
    expect(merged.logical).toBe(6);
  });

  it('is always greater than both inputs under compareHLC', () => {
    // domain spans both sides of Date.now() so the property exercises every branch of the max()
    const bound = Date.now() + 100_000;
    fc.assert(
      fc.property(
        fc.record({ wallTime: fc.nat(bound), logical: fc.nat(100), deviceId: fc.constantFrom('a', 'b') }),
        fc.record({ wallTime: fc.nat(bound), logical: fc.nat(100), deviceId: fc.constantFrom('a', 'b') }),
        (local, remote) => {
          const merged = receiveHLC(local, remote, 'a');
          expect(compareHLC(merged, local)).toBeGreaterThan(0);
          expect(compareHLC(merged, remote)).toBeGreaterThan(0);
        },
      ),
    );
  });
});

describe('compareHLC', () => {
  it('orders primarily by wall time, then logical counter, then device id', () => {
    expect(compareHLC({ wallTime: 1, logical: 0, deviceId: 'a' }, { wallTime: 2, logical: 0, deviceId: 'a' })).toBeLessThan(0);
    expect(compareHLC({ wallTime: 1, logical: 1, deviceId: 'a' }, { wallTime: 1, logical: 0, deviceId: 'a' })).toBeGreaterThan(0);
    expect(compareHLC({ wallTime: 1, logical: 0, deviceId: 'a' }, { wallTime: 1, logical: 0, deviceId: 'b' })).toBeLessThan(0);
    expect(compareHLC(EPOCH_HLC, EPOCH_HLC)).toBe(0);
  });

  it('is a total order: antisymmetric in sign and agrees on equality', () => {
    fc.assert(
      fc.property(
        fc.record({ wallTime: fc.nat(100), logical: fc.nat(10), deviceId: fc.constantFrom('a', 'b', 'c') }),
        fc.record({ wallTime: fc.nat(100), logical: fc.nat(10), deviceId: fc.constantFrom('a', 'b', 'c') }),
        (x, y) => {
          const a = compareHLC(x, y);
          const b = compareHLC(y, x);
          // avoid signed-zero (-0 vs 0) footguns from a direct `toBe(-a)` check
          expect(a > 0).toBe(b < 0);
          expect(a < 0).toBe(b > 0);
          expect(a === 0).toBe(b === 0);
        },
      ),
    );
  });
});
