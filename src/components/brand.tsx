import Link from "next/link";
import { ReceiptIcon } from "@/components/icons";

export const Brand = ({ href, name = "Support Operations" }: { href?: "/review" | "/requests"; name?: string }) => {
  const content = (
    <>
      <ReceiptIcon aria-hidden weight="fill" className="size-7 shrink-0 text-mustard" />
      <span className="truncate">{name}</span>
    </>
  );
  const style = "inline-flex min-w-0 items-center gap-2.5 rounded-lg text-lg font-bold tracking-[-0.02em] text-white";
  return href ? (
    <Link href={href} className={style}>
      {content}
    </Link>
  ) : (
    <p className={style}>{content}</p>
  );
};
