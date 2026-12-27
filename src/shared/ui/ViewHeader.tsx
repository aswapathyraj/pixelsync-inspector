import type { ReactNode } from 'react';

export interface ViewHeaderProps {
  readonly eyebrow: string;
  readonly title: string;
  readonly description?: string;
  readonly children?: ReactNode;
}

export function ViewHeader({ eyebrow, title, description, children }: ViewHeaderProps) {
  return (
    <header className="mb-4">
      <p className="ps-eyebrow">{eyebrow}</p>
      <h1
        id="view-title"
        className="mt-1.5 font-display text-[22px] font-semibold leading-[1.1] tracking-[-0.02em] text-text"
      >
        {title}
      </h1>
      {description !== undefined ? (
        <p className="mt-1.5 max-w-[54ch] text-[12.5px] leading-relaxed text-muted">
          {description}
        </p>
      ) : null}
      {children}
    </header>
  );
}
