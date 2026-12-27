import { z } from 'zod';

export type IdPrefix = 'req' | 'sess' | 'inst' | 'doc' | 'el';

const ID_BYTES = 12;
const ID_PATTERN = /^(?:req|sess|inst|doc|el)_[0-9a-f]{24}$/;

function randomHex(byteLength: number): string {
  const bytes = new Uint8Array(byteLength);
  globalThis.crypto.getRandomValues(bytes);
  let out = '';
  for (const byte of bytes) {
    out += byte.toString(16).padStart(2, '0');
  }
  return out;
}

export function createRandomId(prefix: IdPrefix): string {
  return `${prefix}_${randomHex(ID_BYTES)}`;
}

export const RequestIdSchema = z
  .string()
  .regex(ID_PATTERN, 'Invalid request identifier')
  .refine((value) => value.startsWith('req_'), 'Request IDs must use the req_ prefix');

export const SessionIdSchema = z
  .string()
  .regex(ID_PATTERN, 'Invalid session identifier')
  .refine((value) => value.startsWith('sess_'), 'Session IDs must use the sess_ prefix');

export const InstanceIdSchema = z
  .string()
  .regex(ID_PATTERN, 'Invalid runtime instance identifier')
  .refine((value) => value.startsWith('inst_'), 'Instance IDs must use the inst_ prefix');

export const DocumentIdSchema = z
  .string()
  .regex(ID_PATTERN, 'Invalid document identifier')
  .refine((value) => value.startsWith('doc_'), 'Document IDs must use the doc_ prefix');

/** Stable-per-document identifier for an element known to the content runtime. */
export const ElementIdSchema = z
  .string()
  .regex(ID_PATTERN, 'Invalid element identifier')
  .refine((value) => value.startsWith('el_'), 'Element IDs must use the el_ prefix');
