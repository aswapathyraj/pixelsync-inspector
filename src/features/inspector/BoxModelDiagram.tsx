import type { BoxModel } from '@/core/domain/elements/element-inspection';

interface BoxModelDiagramProps {
  readonly boxModel: BoxModel;
}

function formatPx(value: number): string {
  return Number.isInteger(value) ? `${value}` : value.toFixed(2).replace(/\.?0+$/, '');
}

function SideValue({ value, label }: { readonly value: number; readonly label: string }) {
  return (
    <span className="font-mono text-[10px] leading-none text-muted" aria-label={label}>
      {formatPx(value)}
    </span>
  );
}

export function BoxModelDiagram({ boxModel }: BoxModelDiagramProps) {
  const { margin, border, padding, content, rendered } = boxModel;
  const summary = `Content ${formatPx(content.width)} by ${formatPx(content.height)} pixels. Padding ${formatPx(padding.top)} ${formatPx(padding.right)} ${formatPx(padding.bottom)} ${formatPx(padding.left)}. Border ${formatPx(border.top)} ${formatPx(border.right)} ${formatPx(border.bottom)} ${formatPx(border.left)}. Margin ${formatPx(margin.top)} ${formatPx(margin.right)} ${formatPx(margin.bottom)} ${formatPx(margin.left)}. Rendered size ${formatPx(rendered.width)} by ${formatPx(rendered.height)}.`;

  return (
    <div className="space-y-2">
      <p className="sr-only" role="status">
        {summary}
      </p>
      <div className="overflow-x-auto">
        <div className="min-w-[176px] rounded-xl border border-line bg-bg p-1.5" aria-hidden="true">
          <div className="rounded-lg border border-warning/40 bg-warning/10 p-1.5">
            <div className="mb-1 flex items-center justify-between gap-2">
              <span className="text-[9px] font-semibold uppercase tracking-[0.1em] text-warning">
                Margin
              </span>
              <SideValue value={margin.top} label={`Margin top ${formatPx(margin.top)}`} />
            </div>
            <div className="flex items-center gap-1">
              <SideValue value={margin.left} label={`Margin left ${formatPx(margin.left)}`} />
              <div className="min-w-0 flex-1 rounded-md border border-violet/40 bg-violet/10 p-1.5">
                <div className="mb-1 flex items-center justify-between gap-2">
                  <span className="text-[9px] font-semibold uppercase tracking-[0.1em] text-violet">
                    Border
                  </span>
                  <SideValue value={border.top} label={`Border top ${formatPx(border.top)}`} />
                </div>
                <div className="flex items-center gap-1">
                  <SideValue value={border.left} label={`Border left ${formatPx(border.left)}`} />
                  <div className="min-w-0 flex-1 rounded-md border border-accent/40 bg-accent/10 p-1.5">
                    <div className="mb-1 flex items-center justify-between gap-2">
                      <span className="text-[9px] font-semibold uppercase tracking-[0.1em] text-accent">
                        Padding
                      </span>
                      <SideValue
                        value={padding.top}
                        label={`Padding top ${formatPx(padding.top)}`}
                      />
                    </div>
                    <div className="flex items-center gap-1">
                      <SideValue
                        value={padding.left}
                        label={`Padding left ${formatPx(padding.left)}`}
                      />
                      <div className="min-w-0 flex-1 rounded border border-info/40 bg-info/10 px-1 py-2 text-center">
                        <p className="text-[9px] font-semibold uppercase tracking-[0.1em] text-info">
                          Content
                        </p>
                        <p className="mt-1 font-mono text-[10px] text-text">
                          {formatPx(content.width)} × {formatPx(content.height)}
                        </p>
                      </div>
                      <SideValue
                        value={padding.right}
                        label={`Padding right ${formatPx(padding.right)}`}
                      />
                    </div>
                    <div className="mt-1 flex justify-center">
                      <SideValue
                        value={padding.bottom}
                        label={`Padding bottom ${formatPx(padding.bottom)}`}
                      />
                    </div>
                  </div>
                  <SideValue
                    value={border.right}
                    label={`Border right ${formatPx(border.right)}`}
                  />
                </div>
                <div className="mt-1 flex justify-center">
                  <SideValue
                    value={border.bottom}
                    label={`Border bottom ${formatPx(border.bottom)}`}
                  />
                </div>
              </div>
              <SideValue value={margin.right} label={`Margin right ${formatPx(margin.right)}`} />
            </div>
            <div className="mt-1 flex justify-center">
              <SideValue value={margin.bottom} label={`Margin bottom ${formatPx(margin.bottom)}`} />
            </div>
          </div>
        </div>
      </div>
      <dl className="grid grid-cols-2 gap-x-3 gap-y-1 text-[11px]">
        <div className="flex items-center justify-between gap-2">
          <dt className="text-muted">Rendered</dt>
          <dd className="font-mono text-text">
            {formatPx(rendered.width)} × {formatPx(rendered.height)}
          </dd>
        </div>
        <div className="flex items-center justify-between gap-2">
          <dt className="text-muted">Box sizing</dt>
          <dd className="font-mono text-text">{boxModel.boxSizing}</dd>
        </div>
        <div className="flex items-center justify-between gap-2">
          <dt className="text-muted">Display</dt>
          <dd className="font-mono text-text">{boxModel.display}</dd>
        </div>
      </dl>
    </div>
  );
}
