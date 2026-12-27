import type { ElementRef, ElementSnapshot } from '@/core/domain/elements/element-inspection';

export const ELEMENT_ID = 'el_0123456789abcdef01234567';
export const PARENT_ELEMENT_ID = 'el_89abcdef0123456789abcdef';
export const ROOT_ELEMENT_ID = 'el_fedcba9876543210fedcba98';

export const ROOT_REF: ElementRef = {
  elementId: ROOT_ELEMENT_ID,
  tagName: 'html',
  domId: null,
  classNames: [],
};

export const BODY_REF: ElementRef = {
  elementId: PARENT_ELEMENT_ID,
  tagName: 'body',
  domId: null,
  classNames: ['page-body'],
};

export const BUTTON_REF: ElementRef = {
  elementId: ELEMENT_ID,
  tagName: 'button',
  domId: 'primary-action',
  classNames: ['button-primary'],
};

export function makeElementSnapshot(overrides: Partial<ElementSnapshot> = {}): ElementSnapshot {
  return {
    elementId: BUTTON_REF.elementId,
    tagName: BUTTON_REF.tagName,
    domId: BUTTON_REF.domId,
    classNames: [...BUTTON_REF.classNames],
    domPath: 'html > body.page-body > button#primary-action.button-primary',
    ancestry: [ROOT_REF, BODY_REF, BUTTON_REF],
    ancestryTruncated: false,
    attributes: [{ name: 'type', value: 'button', truncated: false }],
    attributesTruncated: false,
    textPreview: 'Primary action',
    textTruncated: false,
    rect: { x: 32, y: 240, width: 148, height: 44 },
    boxModel: {
      display: 'inline-flex',
      boxSizing: 'border-box',
      margin: { top: 0, right: 0, bottom: 0, left: 0 },
      border: { top: 1, right: 1, bottom: 1, left: 1 },
      padding: { top: 10, right: 18, bottom: 10, left: 18 },
      content: { width: 110, height: 22 },
      rendered: { width: 148, height: 44 },
    },
    computedStyles: [
      { name: 'display', value: 'inline-flex', truncated: false },
      { name: 'background-color', value: 'rgb(0, 229, 160)', truncated: false },
    ],
    ...overrides,
  };
}
