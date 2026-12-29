import Link from "next/link";
import { StandalonePage } from "@/components/standalone-page";

export default function NotFound() {
  return (
    <StandalonePage title="Page not found" description="Check the address, or go back to where you were working.">
      <Link href="/" className="inline-flex min-h-11 items-center rounded-2xl bg-tomato px-5 font-bold text-white transition-colors hover:bg-tomato-deep">
        Go back
      </Link>
    </StandalonePage>
  );
}
