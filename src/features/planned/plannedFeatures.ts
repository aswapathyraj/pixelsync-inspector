export const PLANNED_FEATURE_IDS = ['assets', 'collections'] as const;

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
  readonly status: 'done' | 'current' | 'planned';
}

export const ROADMAP_PHASES: readonly RoadmapPhase[] = [
  {
    phase: 1,
    title: 'Foundation',
    detail: 'Runtime shell, typed messaging, local settings, and the branded side panel.',
    status: 'done',
  },
  {
    phase: 2,
    title: 'Element inspector',
    detail: 'Pick elements and inspect DOM ancestry, computed styles, and the box model.',
    status: 'done',
  },
  {
    phase: 3,
    title: 'Design extraction',
    detail: 'Colors, typography, and spacing inventories from real page styles.',
    status: 'done',
  },
  {
    phase: 4,
    title: 'Tokens & export',
    detail: 'Token engine with CSS variables, JSON, and Tailwind exporters.',
    status: 'current',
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
