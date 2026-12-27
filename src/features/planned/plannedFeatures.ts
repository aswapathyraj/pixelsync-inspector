export const PLANNED_FEATURE_IDS = [
  'inspector',
  'colors',
  'typography',
  'spacing',
  'assets',
  'tokens',
  'collections',
] as const;

export type PlannedFeatureId = (typeof PLANNED_FEATURE_IDS)[number];

export interface PlannedFeature {
  readonly id: PlannedFeatureId;
  readonly title: string;
  readonly phase: number;
  readonly summary: string;
  readonly detail: string;
  readonly highlights: readonly string[];
}

export const PLANNED_FEATURES: Record<PlannedFeatureId, PlannedFeature> = {
  inspector: {
    id: 'inspector',
    title: 'Inspector',
    phase: 2,
    summary: 'Element picker, DOM ancestry, computed styles, and box model.',
    detail:
      'Hover-highlight and select any element to inspect its DOM path, attributes, computed CSS, and box model using native browser APIs.',
    highlights: [
      'Hover highlighting and keyboard selection',
      'DOM ancestry, attributes, and text preview',
      'Computed styles and box model details',
    ],
  },
  colors: {
    id: 'colors',
    title: 'Colors',
    phase: 3,
    summary: 'Computed colors, CSS variables, and contrast at a glance.',
    detail:
      'Collect every color rendered on the page, resolve CSS custom properties, and group usage into a copy-ready palette.',
    highlights: [
      'Computed colors and resolved CSS variables',
      'Usage counts and sortable palette',
      'Copy-ready hex, RGB, and HSL values',
    ],
  },
  typography: {
    id: 'typography',
    title: 'Typography',
    phase: 3,
    summary: 'Font families, sizes, weights, and line heights actually rendered.',
    detail:
      'Map the type system a page really uses by grouping rendered text styles across families, sizes, weights, line heights, and tracking.',
    highlights: [
      'Type scale grouped by rendered style',
      'Font family and weight inventory',
      'Line height, tracking, and sample text',
    ],
  },
  spacing: {
    id: 'spacing',
    title: 'Spacing',
    phase: 3,
    summary: 'Margins, padding, gaps, and radii ranked by usage.',
    detail:
      'Surface the margin, padding, gap, and corner radius values behind a page so you can see its spacing system, not just individual declarations.',
    highlights: [
      'Margin, padding, and gap values',
      'Corner radius inventory',
      'Frequency-ranked spacing scale',
    ],
  },
  assets: {
    id: 'assets',
    title: 'Assets',
    phase: 5,
    summary: 'Images, icons, and visual assets referenced by the page.',
    detail:
      'Explore images, SVG icons, and background assets referenced by the inspected page, with dimensions and usage context kept local.',
    highlights: [
      'Images, SVGs, and background assets',
      'Natural dimensions and usage context',
      'Local-only asset metadata',
    ],
  },
  tokens: {
    id: 'tokens',
    title: 'Tokens',
    phase: 4,
    summary: 'Editable design tokens with CSS, JSON, and Tailwind export.',
    detail:
      'Turn extracted colors, typography, and spacing into versioned design tokens, then export clean CSS variables, JSON, or Tailwind theme code.',
    highlights: [
      'Editable token names, groups, and values',
      'CSS variables, JSON, and Tailwind exporters',
      'Deterministic, versioned output',
    ],
  },
  collections: {
    id: 'collections',
    title: 'Collections',
    phase: 5,
    summary: 'Saved palette, type, and token snapshots stored in this browser.',
    detail:
      'Save palette, typography, and token snapshots into named collections with versioned local storage and migrations. No account or cloud sync.',
    highlights: [
      'Named snapshots stored locally',
      'Versioned records with migrations',
      'No accounts, analytics, or cloud sync',
    ],
  },
};

export interface RoadmapPhase {
  readonly phase: number;
  readonly title: string;
  readonly detail: string;
  readonly status: 'current' | 'planned';
}

export const ROADMAP_PHASES: readonly RoadmapPhase[] = [
  {
    phase: 1,
    title: 'Foundation',
    detail: 'Runtime shell, typed messaging, local settings, and the branded side panel.',
    status: 'current',
  },
  {
    phase: 2,
    title: 'Element inspector',
    detail: 'Pick elements and inspect DOM ancestry, computed styles, and the box model.',
    status: 'planned',
  },
  {
    phase: 3,
    title: 'Design extraction',
    detail: 'Colors, typography, and spacing inventories from real page styles.',
    status: 'planned',
  },
  {
    phase: 4,
    title: 'Tokens & export',
    detail: 'Token engine with CSS variables, JSON, and Tailwind exporters.',
    status: 'planned',
  },
  {
    phase: 5,
    title: 'Assets & collections',
    detail: 'Local asset explorer and saved design collections.',
    status: 'planned',
  },
  {
    phase: 6,
    title: 'Hardening & release',
    detail: 'Edge-case coverage, accessibility polish, performance, and release checks.',
    status: 'planned',
  },
];
