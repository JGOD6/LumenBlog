import { describe, expect, it } from 'vitest';
import { isValidVisitorId, newVisitorId, resolveVisitor } from '@/lib/visitor';

describe('visitor id', () => {
  it('生成的是合法 UUID v4，且每次不同', () => {
    const a = newVisitorId();
    const b = newVisitorId();

    expect(isValidVisitorId(a)).toBe(true);
    expect(a).not.toBe(b);
  });

  it('只接受本系统的 UUID v4', () => {
    expect(isValidVisitorId('3f2504e0-4f89-41d3-9a0c-0305e82c3301')).toBe(true);
    // v1 UUID：第三段首位不是 4
    expect(isValidVisitorId('3f2504e0-4f89-11d3-9a0c-0305e82c3301')).toBe(false);
    expect(isValidVisitorId('随便写的')).toBe(false);
    expect(isValidVisitorId('')).toBe(false);
    expect(isValidVisitorId(undefined)).toBe(false);
    expect(isValidVisitorId(null)).toBe(false);
  });

  it('resolveVisitor：合法复用、非法换新', () => {
    const existing = '3f2504e0-4f89-41d3-9a0c-0305e82c3301';

    expect(resolveVisitor(existing)).toEqual({ id: existing, isNew: false });
    const fresh = resolveVisitor('被改过的值');
    expect(fresh.isNew).toBe(true);
    expect(isValidVisitorId(fresh.id)).toBe(true);
  });
});
