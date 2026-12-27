import { z } from 'zod';
import {
  MAX_ANCESTRY_DEPTH,
  MAX_ATTRIBUTE_NAME_LENGTH,
  MAX_ATTRIBUTE_VALUE_LENGTH,
  MAX_ATTRIBUTES,
  MAX_BOX_VALUE,
  MAX_CLASS_COUNT,
  MAX_CLASS_LENGTH,
  MAX_DISPLAY_LENGTH,
  MAX_DOM_ID_LENGTH,
  MAX_DOM_PATH_LENGTH,
  MAX_STYLE_COUNT,
  MAX_STYLE_PROPERTY_LENGTH,
  MAX_STYLE_VALUE_LENGTH,
  MAX_TAG_NAME_LENGTH,
  MAX_TEXT_PREVIEW_LENGTH,
} from '@/core/domain/elements/element-inspection';
import { ElementIdSchema } from '@/core/contracts/ids';

const boxNumber = z.number().min(-MAX_BOX_VALUE).max(MAX_BOX_VALUE);
const boxDimension = z.number().min(0).max(MAX_BOX_VALUE);

export const ElementRefSchema = z.strictObject({
  elementId: ElementIdSchema,
  tagName: z.string().min(1).max(MAX_TAG_NAME_LENGTH),
  domId: z.string().min(1).max(MAX_DOM_ID_LENGTH).nullable(),
  classNames: z.array(z.string().min(1).max(MAX_CLASS_LENGTH)).max(MAX_CLASS_COUNT),
});

export const ElementAttributeSchema = z.strictObject({
  name: z.string().min(1).max(MAX_ATTRIBUTE_NAME_LENGTH),
  value: z.string().max(MAX_ATTRIBUTE_VALUE_LENGTH),
  truncated: z.boolean(),
});

const BoxSidesShape = {
  top: boxNumber,
  right: boxNumber,
  bottom: boxNumber,
  left: boxNumber,
} as const;

const NonNegativeBoxSidesShape = {
  top: boxDimension,
  right: boxDimension,
  bottom: boxDimension,
  left: boxDimension,
} as const;

export const BoxSidesSchema = z.strictObject(BoxSidesShape);
export const NonNegativeBoxSidesSchema = z.strictObject(NonNegativeBoxSidesShape);

export const BoxModelSchema = z.strictObject({
  display: z.string().min(1).max(MAX_DISPLAY_LENGTH),
  boxSizing: z.enum(['border-box', 'content-box', 'other']),
  margin: BoxSidesSchema,
  border: NonNegativeBoxSidesSchema,
  padding: NonNegativeBoxSidesSchema,
  content: z.strictObject({ width: boxDimension, height: boxDimension }),
  rendered: z.strictObject({ width: boxDimension, height: boxDimension }),
});

export const ComputedStyleEntrySchema = z.strictObject({
  name: z.string().min(1).max(MAX_STYLE_PROPERTY_LENGTH),
  value: z.string().max(MAX_STYLE_VALUE_LENGTH),
  truncated: z.boolean(),
});

export const ElementRectSchema = z.strictObject({
  x: boxNumber,
  y: boxNumber,
  width: boxDimension,
  height: boxDimension,
});

export const ElementSnapshotSchema = z
  .strictObject({
    elementId: ElementIdSchema,
    tagName: z.string().min(1).max(MAX_TAG_NAME_LENGTH),
    domId: z.string().min(1).max(MAX_DOM_ID_LENGTH).nullable(),
    classNames: z.array(z.string().min(1).max(MAX_CLASS_LENGTH)).max(MAX_CLASS_COUNT),
    domPath: z.string().min(1).max(MAX_DOM_PATH_LENGTH),
    ancestry: z.array(ElementRefSchema).min(1).max(MAX_ANCESTRY_DEPTH),
    ancestryTruncated: z.boolean(),
    attributes: z.array(ElementAttributeSchema).max(MAX_ATTRIBUTES),
    attributesTruncated: z.boolean(),
    textPreview: z.string().max(MAX_TEXT_PREVIEW_LENGTH),
    textTruncated: z.boolean(),
    rect: ElementRectSchema,
    boxModel: BoxModelSchema,
    computedStyles: z.array(ComputedStyleEntrySchema).max(MAX_STYLE_COUNT),
  })
  .refine(
    (snapshot) => {
      const target = snapshot.ancestry.at(-1);
      return (
        target !== undefined &&
        target.elementId === snapshot.elementId &&
        target.tagName === snapshot.tagName &&
        target.domId === snapshot.domId &&
        target.classNames.length === snapshot.classNames.length &&
        target.classNames.every((name, index) => name === snapshot.classNames[index])
      );
    },
    { message: 'Element snapshot ancestry must end at the inspected element' },
  );
