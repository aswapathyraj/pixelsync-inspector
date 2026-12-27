// @vitest-environment jsdom
import { beforeEach, describe, expect, it } from 'vitest';
import {
  isCandidateElement,
  NON_RENDERED_TAGS,
  resolveInitialCandidate,
  stepCandidate,
} from '@/content/dom-candidates';
import { OVERLAY_HOST_ATTRIBUTE } from '@/content/selection-overlay';

function buildFixture(): void {
  document.head.innerHTML = '<title>Fixture</title><style>.x{}</style>';
  document.body.innerHTML = `
    <script type="application/json"></script>
    <header id="header"><nav id="nav"><a id="link-a">A</a><a id="link-b">B</a></nav></header>
    <main id="main">
      <section id="hero">
        <p id="eyebrow">Eyebrow</p>
        <button id="cta" type="button">Go</button>
      </section>
      <template><span id="templated">Hidden</span></template>
      <div id="empty"></div>
    </main>
  `;
}

describe('isCandidateElement', () => {
  it('rejects non-rendered tags and the overlay host', () => {
    for (const tag of NON_RENDERED_TAGS) {
      expect(isCandidateElement(document.createElement(tag))).toBe(false);
    }
    const host = document.createElement('div');
    host.setAttribute(OVERLAY_HOST_ATTRIBUTE, '');
    expect(isCandidateElement(host)).toBe(false);

    expect(isCandidateElement(document.createElement('div'))).toBe(true);
    expect(isCandidateElement(document.createElement('button'))).toBe(true);
    expect(isCandidateElement(document.documentElement)).toBe(true);
  });

  it('does not require the element to be connected', () => {
    expect(isCandidateElement(document.createElement('span'))).toBe(true);
  });
});

describe('resolveInitialCandidate', () => {
  beforeEach(() => {
    buildFixture();
  });

  it('prefers a live selected element, then body, then the root element', () => {
    const selected = document.getElementById('cta');
    expect(resolveInitialCandidate(document, selected)).toBe(selected);
    expect(resolveInitialCandidate(document, null)).toBe(document.body);

    const detached = document.createElement('div');
    expect(resolveInitialCandidate(document, detached)).toBe(document.body);

    const selectedScript = document.createElement('script');
    document.body.appendChild(selectedScript);
    expect(resolveInitialCandidate(document, selectedScript)).toBe(document.body);
  });

  it('falls back to the root element when there is no body', () => {
    const doc = document.implementation.createHTMLDocument('Empty');
    doc.body.remove();
    expect(resolveInitialCandidate(doc, null)).toBe(doc.documentElement);
  });

  it('returns null when the document has no element at all', () => {
    const doc = document.implementation.createHTMLDocument('Empty');
    doc.documentElement.remove();
    expect(resolveInitialCandidate(doc, null)).toBeNull();
  });
});

describe('stepCandidate', () => {
  beforeEach(() => {
    buildFixture();
  });

  const byId = (id: string): Element => {
    const element = document.getElementById(id);
    if (element === null) {
      throw new Error(`Missing fixture element #${id}`);
    }
    return element;
  };

  it('moves to parent and first-child candidates', () => {
    const link = byId('link-a');
    expect(stepCandidate(document, link, 'parent')).toBe(byId('nav'));
    expect(stepCandidate(document, byId('header'), 'parent')).toBe(document.body);
    expect(stepCandidate(document, byId('header'), 'first-child')).toBe(byId('nav'));
  });

  it('skips non-rendered children when stepping down', () => {
    // The first child of body is a <script>; the first candidate child is the header.
    expect(stepCandidate(document, document.body, 'first-child')).toBe(byId('header'));
    // Inside main the first candidate child is the hero section, not the template.
    expect(stepCandidate(document, byId('main'), 'first-child')).toBe(byId('hero'));
    // The template has no candidate children.
    expect(stepCandidate(document, byId('main'), 'next-sibling')).toBeNull();
  });

  it('moves between adjacent candidate siblings and stops at the edges', () => {
    const linkA = byId('link-a');
    const linkB = byId('link-b');
    expect(stepCandidate(document, linkA, 'next-sibling')).toBe(linkB);
    expect(stepCandidate(document, linkB, 'previous-sibling')).toBe(linkA);
    expect(stepCandidate(document, linkA, 'previous-sibling')).toBeNull();
    expect(stepCandidate(document, linkB, 'next-sibling')).toBeNull();
    expect(stepCandidate(document, byId('eyebrow'), 'next-sibling')).toBe(byId('cta'));
    expect(stepCandidate(document, byId('cta'), 'previous-sibling')).toBe(byId('eyebrow'));
    // main's candidate siblings end at the header (template is skipped).
    expect(stepCandidate(document, byId('main'), 'previous-sibling')).toBe(byId('header'));
  });

  it('skips the overlay host among siblings and children', () => {
    const host = document.createElement('div');
    host.setAttribute(OVERLAY_HOST_ATTRIBUTE, '');
    document.body.appendChild(host);
    expect(stepCandidate(document, byId('main'), 'next-sibling')).toBeNull();
    expect(stepCandidate(document, document.body, 'first-child')).toBe(byId('header'));
  });

  it('returns null when stepping above the root element', () => {
    expect(stepCandidate(document, document.documentElement, 'parent')).toBeNull();
  });

  it('re-resolves a detached or non-candidate cursor before stepping', () => {
    const hero = byId('hero');
    hero.remove();
    // Detached cursor falls back to body, whose first candidate child is the header.
    expect(stepCandidate(document, hero, 'first-child')).toBe(byId('header'));
    // A non-candidate cursor behaves the same way.
    const script = document.createElement('script');
    expect(stepCandidate(document, script, 'parent')).toBe(document.documentElement);
  });

  it('returns null when the document has no candidate at all', () => {
    const doc = document.implementation.createHTMLDocument('Empty');
    doc.documentElement.remove();
    expect(stepCandidate(doc, null, 'parent')).toBeNull();
  });
});
