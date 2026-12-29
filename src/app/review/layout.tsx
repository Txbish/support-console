import type { Metadata } from "next";
import { requireRole } from "@/auth/require-role";
import { ReviewerShell } from "@/components/review/reviewer-shell";

export const metadata: Metadata = { title: "Review" };

export default async function ReviewLayout({ children }: LayoutProps<"/review">) {
  const account = await requireRole("reviewer");
  return <ReviewerShell account={account}>{children}</ReviewerShell>;
}
