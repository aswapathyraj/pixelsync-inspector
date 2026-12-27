import {
  Bookmark,
  Braces,
  Crosshair,
  Image as ImageIcon,
  LayoutDashboard,
  Palette,
  Ruler,
  Type as TypeIcon,
  type LucideIcon,
} from 'lucide-react';

export const NAV_VIEW_IDS = [
  'overview',
  'inspector',
  'colors',
  'typography',
  'spacing',
  'assets',
  'tokens',
  'collections',
] as const;

export type NavViewId = (typeof NAV_VIEW_IDS)[number];

export interface NavItem {
  readonly id: NavViewId;
  readonly label: string;
  readonly icon: LucideIcon;
}

export const NAV_ITEMS: readonly NavItem[] = [
  { id: 'overview', label: 'Overview', icon: LayoutDashboard },
  { id: 'inspector', label: 'Inspector', icon: Crosshair },
  { id: 'colors', label: 'Colors', icon: Palette },
  { id: 'typography', label: 'Typography', icon: TypeIcon },
  { id: 'spacing', label: 'Spacing', icon: Ruler },
  { id: 'assets', label: 'Assets', icon: ImageIcon },
  { id: 'tokens', label: 'Tokens', icon: Braces },
  { id: 'collections', label: 'Collections', icon: Bookmark },
];
