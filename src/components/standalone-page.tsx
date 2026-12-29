import type { ReactNode } from "react";
import { Brand } from "./brand";
import { PrintedSlip } from "./receipt";

/** Sign-in, errors and missing pages: one slip, printed in the middle of the page. */
export const StandalonePage = ({ title, description, children }: {
  title: string;
  description: string;
  children: ReactNode;
}) => (
  <div className="flex min-h-dvh flex-col items-center bg-ox px-3 py-8 sm:py-12">
    <Brand />
    <main className="my-auto w-full max-w-lg pt-8">
      <div aria-hidden className="relative z-10 h-3.5 rounded-full bg-ox-deep" />
      <PrintedSlip className="mx-4">
        <div className="serrated bg-paper px-6 pt-10 pb-12 sm:px-9">
          <h1 className="text-3xl font-bold tracking-[-0.04em]">{title}</h1>
          <p className="mt-2.5 mb-7 text-pretty text-muted">{description}</p>
          {children}
        </div>
      </PrintedSlip>
    </main>
  </div>
);
