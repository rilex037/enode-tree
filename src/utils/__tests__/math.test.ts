import { describe, it, expect } from 'vitest';
import { clamp, sm, lerpR, smoothR, shelf, rng } from '@/utils/math';

describe('math utils', () => {
  it('clamp bounds values', () => {
    expect(clamp(5)).toBe(1);
    expect(clamp(-5)).toBe(0);
    expect(clamp(5, 1, 10)).toBe(5);
    expect(clamp(-5, 1, 10)).toBe(1);
    expect(clamp(50, 1, 10)).toBe(10);
  });

  it('sm is a smoothstep', () => {
    expect(sm(0, 1, -1)).toBe(0);
    expect(sm(0, 1, 0)).toBe(0);
    expect(sm(0, 1, 0.5)).toBeCloseTo(0.5);
    expect(sm(0, 1, 1)).toBe(1);
    expect(sm(0, 1, 2)).toBe(1);
  });

  it('lerpR interpolates radius arrays', () => {
    expect(lerpR([1, 2], 0)).toBe(1);
    expect(lerpR([1, 2], 0.5)).toBe(1.5);
    expect(lerpR([1, 2], 1)).toBe(2);
    expect(lerpR([1, 2, 4], 1.5)).toBe(3);
    // out-of-range f extrapolates (index clamped, fraction not) - matches the POC
    expect(lerpR([1, 2], -1)).toBe(0);
    expect(lerpR([1, 2], 2)).toBe(3);
  });

  it('smoothR matches catmull-rom endpoints', () => {
    const rs = [0.1, 0.05, 0.08, 0.02];
    expect(smoothR(rs, 0)).toBeCloseTo(0.1);
    expect(smoothR(rs, 3)).toBeCloseTo(0.02);
    // never below the floor
    expect(smoothR([0.001, 0.001], 0.5)).toBeGreaterThanOrEqual(0.002);
  });

  it('rng is deterministic', () => {
    const a = rng(42);
    const b = rng(42);
    expect([a(), a(), a()]).toEqual([b(), b(), b()]);
  });

  it('shelf packs simple boxes', () => {
    const r = shelf(
      [
        { w: 10, h: 10 },
        { w: 10, h: 10 },
      ],
      20,
    );
    expect(r).not.toBeNull();
    expect(r!.pos[0]).toEqual([0, 0]);
    expect(r!.pos[1]).toEqual([10, 0]);
    expect(r!.h).toBe(10);
  });

  it('shelf wraps to a new row', () => {
    const r = shelf(
      [
        { w: 15, h: 5 },
        { w: 15, h: 5 },
      ],
      20,
    );
    expect(r!.pos[1]).toEqual([0, 5]);
    expect(r!.h).toBe(10);
  });

  it('shelf returns null when it does not fit', () => {
    expect(shelf([{ w: 30, h: 30 }], 20)).toBeNull();
  });
});
