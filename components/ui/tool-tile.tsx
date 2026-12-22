import Link from "next/link";
import type { LucideIcon } from "lucide-react";

/** A round-square icon with a short label under it. Used for quick actions and the More page. */
export function ToolTile({ href, label, icon: Icon, tint }: { href: string; label: string; icon: LucideIcon; tint?: string }) {
  return (
    <Link href={href} className="tile press">
      <span className="tile-icon" style={tint ? { color: tint } : undefined}>
        <Icon size={24} strokeWidth={2} aria-hidden="true" />
      </span>
      <span>{label}</span>
    </Link>
  );
}
