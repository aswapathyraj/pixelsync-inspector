export const PRIMARY_VIEW_IDS = [
  'overview',
  'inspector',
  'colors',
  'typography',
  'spacing',
  'assets',
  'tokens',
  'collections',
] as const;

export type PrimaryViewId = (typeof PRIMARY_VIEW_IDS)[number];
export type ViewId = PrimaryViewId | 'settings';

export const DEFAULT_VIEW: ViewId = 'overview';

export const VIEW_TITLES: Record<ViewId, string> = {
  overview: 'Overview',
  inspector: 'Inspector',
  colors: 'Colors',
  typography: 'Typography',
  spacing: 'Spacing',
  assets: 'Assets',
  tokens: 'Tokens',
  collections: 'Collections',
  settings: 'Settings',
};
