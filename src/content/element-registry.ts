import { createRandomId } from '@/core/contracts/ids';

/**
 * Maps live DOM elements to opaque `el_…` identifiers for the duration of one inspection
 * session. Identifiers never leave the content runtime except embedded in snapshots, so a
 * `WeakMap` keeps element references collectable even before the next `clear()`.
 */
export class ElementRegistry {
  private readonly byElement = new WeakMap<Element, string>();
  private readonly byId = new Map<string, Element>();

  getOrCreate(element: Element): string {
    const existing = this.byElement.get(element);
    if (existing !== undefined) {
      return existing;
    }
    const id = createRandomId('el');
    this.byElement.set(element, id);
    this.byId.set(id, element);
    return id;
  }

  /** Returns the element only while it is still connected to its document. */
  lookup(elementId: string): Element | null {
    const element = this.byId.get(elementId);
    if (element === undefined || !element.isConnected) {
      return null;
    }
    return element;
  }

  clear(): void {
    for (const element of this.byId.values()) {
      this.byElement.delete(element);
    }
    this.byId.clear();
  }
}
