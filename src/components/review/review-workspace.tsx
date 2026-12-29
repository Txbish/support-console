"use client";

import { useParams } from "next/navigation";
import type { ReactNode } from "react";
import { QueueList } from "./queue-list";

/** Keeps the queue beside an open request, so the next one is a click away. */
export function ReviewWorkspace({ children }: { children: ReactNode }) {
  const { id } = useParams<{ id?: string }>();
  return (
    <div className={`min-h-0 flex-1 ${id ? "xl:grid xl:grid-cols-[21.5rem_minmax(0,1fr)]" : ""}`}>
      {id && <QueueList currentId={id} />}
      <main className="min-w-0 lg:h-full lg:overflow-y-auto">{children}</main>
    </div>
  );
}
