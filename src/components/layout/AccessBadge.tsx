import { Link } from "@tanstack/react-router";
import { useAuth } from "@/lib/auth";

/** Free / Full marker shown next to the signed-in user's name. */
export function AccessBadge({ className = "" }: { className?: string }) {
  const { user, profile, tier, isAdmin, isSuperuser } = useAuth();
  if (!user || !profile) return null;
  const full = tier === "full";
  const label = full ? "Full" : "Free";
  const title = full
    ? isAdmin || isSuperuser
      ? "Full access (staff account)"
      : "Full access"
    : "Free access — limited calculator and 3 scans. Full access unlocks everything.";
  const cls = `inline-flex h-5 items-center rounded px-1.5 text-[10px] font-bold uppercase tracking-wide ${
    full ? "bg-up/15 text-up" : "bg-gold/25 text-secondary-foreground"
  } ${className}`;
  return full ? (
    <span title={title} className={cls}>
      {label}
    </span>
  ) : (
    <Link to="/sample" title={title} className={`${cls} hover:bg-gold/40`}>
      {label}
    </Link>
  );
}
