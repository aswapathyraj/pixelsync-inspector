import { describe, expect, it } from 'vitest';
import {
  BoxModelSchema,
  ComputedStyleEntrySchema,
  ElementAttributeSchema,
  ElementRefSchema,
  ElementSnapshotSchema,
} from '@/core/contracts/element';
import {
  ClearSelectionResponseDataSchema,
  ConfirmPickerResponseDataSchema,
  ContentSelectionReportPayloadSchema,
  InspectElementResponseDataSchema,
  InspectorSelectionStateSchema,
  PickerDirectionSchema,
  PickerStateResponseDataSchema,
  PickerStepResponseDataSchema,
} from '@/core/contracts/inspector';
import {
  MAX_ANCESTRY_DEPTH,
  MAX_ATTRIBUTES,
  MAX_ATTRIBUTE_NAME_LENGTH,
  MAX_ATTRIBUTE_VALUE_LENGTH,
  MAX_BOX_VALUE,
  MAX_CLASS_COUNT,
  MAX_CLASS_LENGTH,
  MAX_DOM_ID_LENGTH,
  MAX_DOM_PATH_LENGTH,
  MAX_STYLE_COUNT,
  MAX_STYLE_PROPERTY_LENGTH,
  MAX_STYLE_VALUE_LENGTH,
  MAX_TAG_NAME_LENGTH,
  MAX_TEXT_PREVIEW_LENGTH,
} from '@/core/domain/elements/element-inspection';
import { BUTTON_REF, ELEMENT_ID, makeElementSnapshot, ROOT_REF } from '../../fixtures/element';

describe('element reference schema', () => {
  it('accepts a well-formed reference and rejects malformed shapes', () => {
    expect(ElementRefSchema.parse(BUTTON_REF)).toEqual(BUTTON_REF);
    expect(ElementRefSchema.safeParse({ ...BUTTON_REF, elementId: 'el_bad' }).success).toBe(false);
    expect(ElementRefSchema.safeParse({ ...BUTTON_REF, tagName: '' }).success).toBe(false);
    expect(ElementRefSchema.safeParse({ ...BUTTON_REF, domId: '' }).success).toBe(false);
    expect(ElementRefSchema.safeParse({ ...BUTTON_REF, extra: true }).success).toBe(false);
    expect(
      ElementRefSchema.safeParse({
        ...BUTTON_REF,
        classNames: Array.from({ length: MAX_CLASS_COUNT + 1 }, () => 'a'),
      }).success,
    ).toBe(false);
    expect(
      ElementRefSchema.safeParse({ ...BUTTON_REF, classNames: ['a'.repeat(MAX_CLASS_LENGTH + 1)] })
        .success,
    ).toBe(false);
    expect(
      ElementRefSchema.safeParse({ ...BUTTON_REF, domId: 'x'.repeat(MAX_DOM_ID_LENGTH + 1) })
        .success,
    ).toBe(false);
  });
});

describe('element snapshot schema', () => {
  it('accepts a consistent snapshot and rejects ancestry that does not end at the target', () => {
    const snapshot = makeElementSnapshot();
    expect(ElementSnapshotSchema.parse(snapshot)).toEqual(snapshot);

    expect(ElementSnapshotSchema.safeParse({ ...snapshot, ancestry: [ROOT_REF] }).success).toBe(
      false,
    );
    expect(
      ElementSnapshotSchema.safeParse({
        ...snapshot,
        ancestry: [
          ...snapshot.ancestry.slice(0, -1),
          { ...BUTTON_REF, elementId: ROOT_REF.elementId },
        ],
      }).success,
    ).toBe(false);
    expect(
      ElementSnapshotSchema.safeParse({
        ...snapshot,
        ancestry: [...snapshot.ancestry.slice(0, -1), { ...BUTTON_REF, classNames: [] }],
        classNames: [],
      }).success,
    ).toBe(true);
    expect(ElementSnapshotSchema.safeParse({ ...snapshot, ancestry: [] }).success).toBe(false);
    expect(ElementSnapshotSchema.safeParse({ ...snapshot, extra: true }).success).toBe(false);
  });

  it('enforces the domain bounds on every untrusted field', () => {
    const snapshot = makeElementSnapshot();
    const reject = (overrides: Record<string, unknown>): void => {
      expect(ElementSnapshotSchema.safeParse({ ...snapshot, ...overrides }).success).toBe(false);
    };

    reject({ tagName: 'x'.repeat(MAX_TAG_NAME_LENGTH + 1) });
    reject({ domPath: '' });
    reject({ domPath: 'x'.repeat(MAX_DOM_PATH_LENGTH + 1) });
    reject({ textPreview: 'x'.repeat(MAX_TEXT_PREVIEW_LENGTH + 1) });
    reject({
      attributes: Array.from({ length: MAX_ATTRIBUTES + 1 }, () => snapshot.attributes[0]),
    });
    reject({
      attributes: [
        { name: 'x'.repeat(MAX_ATTRIBUTE_NAME_LENGTH + 1), value: '', truncated: false },
      ],
    });
    reject({
      attributes: [
        { name: 'title', value: 'x'.repeat(MAX_ATTRIBUTE_VALUE_LENGTH + 1), truncated: true },
      ],
    });
    reject({
      computedStyles: Array.from({ length: MAX_STYLE_COUNT + 1 }, () => snapshot.computedStyles[0]),
    });
    reject({
      computedStyles: [
        { name: 'x'.repeat(MAX_STYLE_PROPERTY_LENGTH + 1), value: 'a', truncated: false },
      ],
    });
    reject({
      computedStyles: [
        { name: 'color', value: 'x'.repeat(MAX_STYLE_VALUE_LENGTH + 1), truncated: true },
      ],
    });
    reject({ rect: { x: MAX_BOX_VALUE + 1, y: 0, width: 10, height: 10 } });
    reject({ rect: { x: 0, y: 0, width: -1, height: 10 } });
    reject({
      ancestry: Array.from({ length: MAX_ANCESTRY_DEPTH + 1 }, () => ROOT_REF),
    });
    reject({ ancestryTruncated: 'no' });

    const withManyClasses = Array.from({ length: MAX_CLASS_COUNT }, () =>
      'x'.repeat(MAX_CLASS_LENGTH),
    );
    expect(
      ElementSnapshotSchema.safeParse({
        ...snapshot,
        classNames: withManyClasses,
        ancestry: [
          ...snapshot.ancestry.slice(0, -1),
          { ...BUTTON_REF, classNames: withManyClasses },
        ],
      }).success,
    ).toBe(true);
  });

  it('validates attribute, box-model, and style entry schemas directly', () => {
    expect(
      ElementAttributeSchema.safeParse({ name: 'data-note', value: 'hello', truncated: false })
        .success,
    ).toBe(true);
    expect(
      ElementAttributeSchema.safeParse({ name: '', value: 'hello', truncated: false }).success,
    ).toBe(false);
    expect(
      ComputedStyleEntrySchema.safeParse({ name: 'display', value: 'none', truncated: false })
        .success,
    ).toBe(true);
    expect(ComputedStyleEntrySchema.safeParse({ name: 'display', value: 4 }).success).toBe(false);

    const box = makeElementSnapshot().boxModel;
    expect(BoxModelSchema.safeParse(box).success).toBe(true);
    expect(
      BoxModelSchema.safeParse({
        ...box,
        padding: { ...box.padding, top: -1 },
      }).success,
    ).toBe(false);
    expect(
      BoxModelSchema.safeParse({
        ...box,
        margin: { ...box.margin, left: -MAX_BOX_VALUE },
      }).success,
    ).toBe(true);
    expect(
      BoxModelSchema.safeParse({
        ...box,
        boxSizing: 'padding-box',
      }).success,
    ).toBe(false);
  });
});

describe('inspector contract schemas', () => {
  it('validates picker enums and response payloads', () => {
    expect(PickerDirectionSchema.options).toEqual([
      'parent',
      'first-child',
      'previous-sibling',
      'next-sibling',
    ]);
    expect(PickerDirectionSchema.safeParse('parent').success).toBe(true);
    expect(PickerDirectionSchema.safeParse('child').success).toBe(false);

    expect(PickerStateResponseDataSchema.parse({ picking: true, candidate: BUTTON_REF })).toEqual({
      picking: true,
      candidate: BUTTON_REF,
    });
    expect(
      PickerStateResponseDataSchema.safeParse({ picking: false, candidate: null }).success,
    ).toBe(true);
    expect(PickerStateResponseDataSchema.safeParse({ picking: true }).success).toBe(false);
    expect(PickerStepResponseDataSchema.parse({ candidate: BUTTON_REF })).toEqual({
      candidate: BUTTON_REF,
    });
    expect(PickerStepResponseDataSchema.safeParse({ candidate: null }).success).toBe(true);
  });

  it('validates confirm, inspect, and clear responses', () => {
    const selection = makeElementSnapshot();
    expect(ConfirmPickerResponseDataSchema.parse({ picking: false, selection })).toEqual({
      picking: false,
      selection,
    });
    expect(
      ConfirmPickerResponseDataSchema.safeParse({ picking: false, selection: null }).success,
    ).toBe(false);
    expect(InspectElementResponseDataSchema.parse({ selection })).toEqual({ selection });
    expect(ClearSelectionResponseDataSchema.parse({ cleared: true })).toEqual({ cleared: true });
    expect(ClearSelectionResponseDataSchema.safeParse({ cleared: false }).success).toBe(false);
  });

  it('treats selection state and content reports as supersets of one another', () => {
    const selection = makeElementSnapshot({ elementId: ELEMENT_ID });
    expect(InspectorSelectionStateSchema.parse({ picking: true, selection })).toEqual({
      picking: true,
      selection,
    });
    expect(InspectorSelectionStateSchema.safeParse({ picking: true }).success).toBe(false);

    const report = {
      sessionId: 'sess_0123456789abcdef01234567',
      instanceId: 'inst_0123456789abcdef01234567',
      documentId: 'doc_0123456789abcdef01234567',
      picking: false,
      selection: null,
    };
    expect(ContentSelectionReportPayloadSchema.parse(report)).toEqual(report);
    expect(
      ContentSelectionReportPayloadSchema.safeParse({ ...report, documentId: 'inst_x' }).success,
    ).toBe(false);
  });
});
