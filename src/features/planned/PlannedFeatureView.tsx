import { ArrowLeft, CircleDot, Route } from 'lucide-react';
import type { PlannedFeature } from '@/features/planned/plannedFeatures';
import { Button } from '@/shared/ui/Button';
import { ViewHeader } from '@/shared/ui/ViewHeader';

export interface PlannedFeatureViewProps {
  readonly feature: PlannedFeature;
  readonly onBackToOverview: () => void;
}

export function PlannedFeatureView({ feature, onBackToOverview }: PlannedFeatureViewProps) {
  return (
    <div>
      <ViewHeader
        eyebrow={`Phase ${feature.phase} · Planned`}
        title={feature.title}
        description={feature.detail}
      />

      <section
        aria-labelledby="planned-heading"
        className="rounded-2xl border border-line bg-elevated p-3.5 shadow-sm"
      >
        <div className="flex items-center gap-2">
          <span
            aria-hidden="true"
            className="flex h-7 w-7 flex-none items-center justify-center rounded-lg bg-accent-soft text-accent"
          >
            <Route className="h-3.5 w-3.5" />
          </span>
          <div className="min-w-0">
            <p className="ps-eyebrow">On the roadmap</p>
            <h2
              id="planned-heading"
              className="mt-0.5 font-display text-[15px] font-semibold leading-tight tracking-[-0.01em] text-text"
            >
              Lands in Phase {feature.phase}
            </h2>
          </div>
        </div>

        <p className="mt-3 text-[12.5px] leading-relaxed text-muted">{feature.summary}</p>

        <ul className="mt-3 space-y-2 border-t border-line pt-3">
          {feature.highlights.map((highlight) => (
            <li key={highlight} className="flex items-start gap-2 text-[12px] text-text">
              <CircleDot aria-hidden="true" className="mt-0.5 h-3.5 w-3.5 flex-none text-accent" />
              <span className="min-w-0 break-words leading-relaxed">{highlight}</span>
            </li>
          ))}
        </ul>

        <p className="mt-3 rounded-xl bg-raised px-3 py-2 text-[11.5px] leading-relaxed text-muted">
          Nothing here is simulated. This destination stays an honest empty state until the real
          implementation ships in Phase {feature.phase}.
        </p>

        <div className="mt-3.5">
          <Button variant="secondary" size="sm" onClick={onBackToOverview}>
            <ArrowLeft aria-hidden="true" className="h-3.5 w-3.5" />
            Back to overview
          </Button>
        </div>
      </section>
    </div>
  );
}
