import { OVERLAY_HOST_ATTRIBUTE } from '@/content/selection-overlay';
import type { PickerDirection } from '@/core/domain/elements/element-inspection';

/** Elements that never paint and therefore can never be picker candidates. */
export const NON_RENDERED_TAGS: ReadonlySet<string> = new Set([
  'head',
  'script',
  'style',
  'link',
  'meta',
  'title',
  'base',
  'noscript',
  'template',
]);

export function isCandidateElement(element: Element): boolean {
  if (element.hasAttribute(OVERLAY_HOST_ATTRIBUTE)) {
    return false;
  }
  return !NON_RENDERED_TAGS.has(element.tagName.toLowerCase());
}

/** Selected element when still live, otherwise the body or root element. */
export function resolveInitialCandidate(doc: Document, selected: Element | null): Element | null {
  if (selected !== null && selected.isConnected && isCandidateElement(selected)) {
    return selected;
  }
  const body = doc.body;
  if (body !== null && isCandidateElement(body)) {
    return body;
  }
  const root = doc.documentElement;
  if (root !== null && isCandidateElement(root)) {
    return root;
  }
  return null;
}

function firstCandidateChild(element: Element): Element | null {
  for (let child = element.firstElementChild; child !== null; child = child.nextElementSibling) {
    if (isCandidateElement(child)) {
      return child;
    }
  }
  return null;
}

function adjacentCandidateSibling(
  element: Element,
  direction: 'previous' | 'next',
): Element | null {
  const key = direction === 'previous' ? 'previousElementSibling' : 'nextElementSibling';
  for (let sibling = element[key]; sibling !== null; sibling = sibling[key]) {
    if (isCandidateElement(sibling)) {
      return sibling;
    }
  }
  return null;
}

/**
 * Moves the picker cursor one step in the requested DOM direction, skipping non-rendered
 * tags and the overlay host. Returns null when no move is possible so callers keep the
 * current candidate.
 */
export function stepCandidate(
  doc: Document,
  current: Element | null,
  direction: PickerDirection,
): Element | null {
  const liveCurrent =
    current !== null && current.isConnected && isCandidateElement(current) ? current : null;
  const base = liveCurrent ?? resolveInitialCandidate(doc, null);
  if (base === null) {
    return null;
  }

  switch (direction) {
    case 'parent': {
      for (let parent = base.parentElement; parent !== null; parent = parent.parentElement) {
        if (isCandidateElement(parent)) {
          return parent;
        }
      }
      return null;
    }
    case 'first-child':
      return firstCandidateChild(base);
    case 'previous-sibling':
      return adjacentCandidateSibling(base, 'previous');
    case 'next-sibling':
      return adjacentCandidateSibling(base, 'next');
  }
}
