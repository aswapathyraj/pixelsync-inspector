// @vitest-environment jsdom
import { describe, expect, it } from 'vitest';
import { buildElementSnapshot, createElementRef } from '@/content/dom-snapshot';
import { ElementRegistry } from '@/content/element-registry';
import { MAX_DOM_PATH_LENGTH } from '@/core/domain/elements/element-inspection';

describe('createElementRef', () => {
  it('returns a stable ref for the same element and sanitizes id/class tokens', () => {
    const registry = new ElementRegistry();
    const button = document.createElement('button');
    button.setAttribute('id', '  primary action  ');
    button.className = '  button-primary   button-primary  secondary\u0000  ';
    document.body.appendChild(button);

    const ref = createElementRef(button, registry);
    expect(ref.elementId).toMatch(/^el_/);
    expect(ref.tagName).toBe('button');
    expect(ref.domId).toBe('primary action');
    expect(ref.classNames).toEqual(['button-primary', 'secondary']);
    expect(createElementRef(button, registry)).toEqual(ref);
  });
});

describe('buildElementSnapshot', () => {
  it('captures ancestry, attributes, text preview, rect, box model, and computed styles', () => {
    document.head.innerHTML = '';
    document.body.innerHTML = `
      <main id="main">
        <section class="hero">
          <button id="primary-action" class="button-primary" data-variant="signal" aria-label="Launch">
            Primary action
          </button>
        </section>
      </main>
    `;
    const button = document.getElementById('primary-action');
    if (button === null) {
      throw new Error('button missing');
    }
    button.getBoundingClientRect = () => ({
      x: 10.126,
      y: 20.5,
      width: 148.4,
      height: 44.2,
      top: 20.5,
      left: 10.126,
      right: 0,
      bottom: 0,
      toJSON: () => ({}),
    });

    const registry = new ElementRegistry();
    const snapshot = buildElementSnapshot(button, registry);

    expect(snapshot.tagName).toBe('button');
    expect(snapshot.domId).toBe('primary-action');
    expect(snapshot.classNames).toEqual(['button-primary']);
    expect(snapshot.domPath).toContain('button#primary-action.button-primary');
    expect(snapshot.ancestry.at(-1)?.elementId).toBe(snapshot.elementId);
    expect(snapshot.ancestry.map((node) => node.tagName)).toEqual([
      'html',
      'body',
      'main',
      'section',
      'button',
    ]);
    expect(snapshot.ancestryTruncated).toBe(false);
    expect(snapshot.attributes).toEqual(
      expect.arrayContaining([
        { name: 'id', value: 'primary-action', truncated: false },
        { name: 'data-variant', value: 'signal', truncated: false },
      ]),
    );
    expect(snapshot.textPreview).toBe('Primary action');
    expect(snapshot.textTruncated).toBe(false);
    expect(snapshot.rect).toEqual({ x: 10.13, y: 20.5, width: 148.4, height: 44.2 });
    expect(snapshot.boxModel.rendered).toEqual({ width: 148.4, height: 44.2 });
    expect(snapshot.boxModel.display.length).toBeGreaterThan(0);
    expect(snapshot.computedStyles.some((entry) => entry.name === 'display')).toBe(true);
  });

  it('truncates oversized attributes/text and bounds the DOM path', () => {
    document.body.innerHTML = '';
    let current: HTMLElement = document.body;
    for (let index = 0; index < 80; index += 1) {
      const next = document.createElement('div');
      next.id = `n${index}`;
      current.appendChild(next);
      current = next;
    }
    const target = document.createElement('button');
    target.id = 'deep-target';
    target.setAttribute('data-long', 'x'.repeat(1205));
    target.textContent = `  hello   ${'world '.repeat(80)}  `;
    current.appendChild(target);

    const snapshot = buildElementSnapshot(target, new ElementRegistry());
    expect(snapshot.ancestryTruncated).toBe(true);
    expect(snapshot.ancestry).toHaveLength(64);
    expect(snapshot.ancestry.at(-1)?.domId).toBe('deep-target');
    expect(snapshot.domPath.length).toBeLessThanOrEqual(MAX_DOM_PATH_LENGTH);
    expect(snapshot.attributes.find((a) => a.name === 'data-long')?.truncated).toBe(true);
    expect(snapshot.textTruncated).toBe(true);
    expect(snapshot.textPreview.endsWith('…')).toBe(true);
  });
});
