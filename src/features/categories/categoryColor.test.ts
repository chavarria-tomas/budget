import { describe, expect, it } from 'vitest';
import { colorForCategory } from './categoryColor';

describe('colorForCategory', () => {
  it('is deterministic for the same id', () => {
    const id = 'cat-groceries-123';
    expect(colorForCategory(id)).toBe(colorForCategory(id));
  });

  it('returns a valid hex color', () => {
    expect(colorForCategory('any-id')).toMatch(/^#[0-9a-f]{6}$/i);
  });

  it('spreads different ids across more than one color', () => {
    const ids = Array.from({ length: 20 }, (_, i) => `category-${i}`);
    const colors = new Set(ids.map(colorForCategory));
    expect(colors.size).toBeGreaterThan(1);
  });
});
