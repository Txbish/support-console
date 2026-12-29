import type { ReactNode } from "react";

export const CaseSection = ({ title, hint, icon, children }: {
  title: string;
  hint?: string;
  icon?: ReactNode;
  children: ReactNode;
}) => (
  <section className="border-t-2 border-line py-6">
    <div className="mb-3 flex flex-wrap items-center gap-x-2.5">
      {icon}
      <h2 className="text-lg font-bold tracking-[-0.01em]">{title}</h2>
      {hint && <p className="text-sm text-muted">{hint}</p>}
    </div>
    {children}
  </section>
);
