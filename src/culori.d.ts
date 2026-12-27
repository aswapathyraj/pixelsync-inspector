declare module 'culori' {
  export interface CuloriColor {
    mode: string;
    alpha?: number;
    [channel: string]: number | string | undefined;
  }

  export function parse(value: string): CuloriColor | undefined;
  export function formatHex8(color: CuloriColor | string): string;
}
