// @vitest-environment jsdom
import { describe, expect, it } from 'vitest';
import { ElementRegistry } from '@/content/element-registry';

describe('ElementRegistry', () => {
  it('assigns a stable el_ identifier per element', () => {
    const registry = new ElementRegistry();
    const button = document.createElement('button');
    document.body.appendChild(button);

    const id = registry.getOrCreate(button);
    expect(id).toMatch(/^el_[0-9a-f]{24}$/);
    expect(registry.getOrCreate(button)).toBe(id);
    expect(registry.lookup(id)).toBe(button);
  });

  it('gives different elements different identifiers', () => {
    const registry = new ElementRegistry();
    const first = document.createElement('div');
    const second = document.createElement('div');
    document.body.append(first, second);
    expect(registry.getOrCreate(first)).not.toBe(registry.getOrCreate(second));
  });

  it('returns null for unknown or detached elements', () => {
    const registry = new ElementRegistry();
    expect(registry.lookup('el_000000000000000000000001')).toBeNull();

    const element = document.createElement('div');
    const id = registry.getOrCreate(element);
    expect(registry.lookup(id)).toBeNull();

    document.body.appendChild(element);
    expect(registry.lookup(id)).toBe(element);

    element.remove();
    expect(registry.lookup(id)).toBeNull();
  });

  it('clears every mapping on clear so identifiers are reissued', () => {
    const registry = new ElementRegistry();
    const element = document.createElement('div');
    document.body.appendChild(element);
    const first = registry.getOrCreate(element);

    registry.clear();
    expect(registry.lookup(first)).toBeNull();
    const second = registry.getOrCreate(element);
    expect(second).not.toBe(first);
    expect(registry.lookup(second)).toBe(element);
  });
});
