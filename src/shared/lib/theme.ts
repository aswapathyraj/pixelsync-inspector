import type { Theme } from '@/core/contracts/settings';

/** Applies the validated theme to the document root; all colors flow from CSS variables. */
export function applyTheme(theme: Theme, root: HTMLElement): void {
  root.dataset.theme = theme;
  root.style.colorScheme = theme;
}
