import type { Metadata } from "next";
import { requireRole } from "@/auth/require-role";
import { AppHeader } from "@/components/app-header";
import { ResetDemo } from "@/components/review/reset-demo";

export const metadata: Metadata = { title: "Review" };

export default async function ReviewLayout({ children }: LayoutProps<"/review">) {
  const account = await requireRole("reviewer");
  return (
    <>
      <AppHeader account={account} homeHref="/review">
        <ResetDemo />
      </AppHeader>
      <main className="mx-auto w-full max-w-6xl px-4 py-6 sm:px-6">{children}</main>
    </>
  );
}
