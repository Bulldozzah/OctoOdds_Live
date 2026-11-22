import { useEffect, type ReactNode } from "react";
import { Link, useNavigate } from "@tanstack/react-router";
import { Lock } from "lucide-react";
import { useAuth } from "@/lib/auth";
import { SALE_PLAN } from "@/lib/supabase";
import { FREE_LIMITS } from "@/lib/access";

/**
 * Gates a page by auth state and paid access (same rules as OctoOdds):
 *   1. still loading     -> spinner, decide nothing
 *   2. no signed-in user -> /login
 *   3. profile failed    -> retry / sign out
 *   4. no paid access    -> the page greyed out under a Pay banner (unless allowFree)
 *
 * The redirect runs in an effect because the app is server-rendered: the
 * server has no session, and redirecting during render would bounce every
 * visitor before the browser restores theirs.
 */
export function ProtectedRoute({
  children,
  requireAdmin = false,
  allowFree = false,
}: {
  children: ReactNode;
  /** Open to free-tier accounts too (the page limits them itself). */
  allowFree?: boolean;
  /** Admin-only page: everyone else is sent to the Calculator. */
  requireAdmin?: boolean;
}) {
  const { user, profile, loading, profileError, hasAccess, isAdmin, refreshProfile, signOut } =
    useAuth();
  const navigate = useNavigate();

  useEffect(() => {
    if (loading) return;
    if (!user) void navigate({ to: "/login", replace: true });
    else if (requireAdmin && profile && !isAdmin)
      void navigate({ to: "/calculator", replace: true });
  }, [loading, user, profile, isAdmin, requireAdmin, navigate]);

  if (loading || !user) return <RouteSpinner />;
  if (requireAdmin && profile && !isAdmin) return <RouteSpinner />;
  if (profileError) {
    return (
      <Notice
        title="Couldn't load your account"
        text="You're signed in, but your profile didn't load."
        detail={profileError}
        onPrimary={() => void refreshProfile()}
        primary="Try again"
        onSecondary={() => void signOut()}
      />
    );
  }
  if (!profile) return <RouteSpinner />;
  if (!hasAccess && !allowFree) return <LockedPreview>{children}</LockedPreview>;
  return <>{children}</>;
}

/**
 * A full-access page shown to a free account: visible so people can see what
 * they would get, but greyed out and inert (no clicks, no focus) under a banner
 * with the Pay button.
 */
function LockedPreview({ children }: { children: ReactNode }) {
  return (
    <div className="relative">
      <div className="mx-auto max-w-[1600px] px-2 pt-3 sm:px-3">
        <div className="flex flex-wrap items-center gap-3 rounded-md border border-gold bg-gold/15 px-4 py-3">
          <Lock className="h-5 w-5 shrink-0 text-gold" />
          <p className="mr-auto min-w-0 text-sm text-secondary-foreground">
            <b>This tool is part of full access.</b> Free accounts get the Calculator (
            {FREE_LIMITS.calcsPer24h} calculations every 24 hours) and {FREE_LIMITS.scansTotal}{" "}
            Scanner scans. Full access is {SALE_PLAN.name.toLowerCase()} for ${SALE_PLAN.price},
            paid once, never auto-renewed.
          </p>
          <Link to="/pay" className="btn-cta h-9 px-4 text-xs">
            Pay · ${SALE_PLAN.price}
          </Link>
        </div>
      </div>
      <div inert aria-hidden className="pointer-events-none select-none opacity-45 grayscale">
        {children}
      </div>
    </div>
  );
}

export function RouteSpinner() {
  return (
    <div className="grid min-h-[60vh] place-items-center">
      <div className="flex items-center gap-3 text-sm text-muted-foreground">
        <span className="h-5 w-5 animate-spin rounded-full border-2 border-border border-t-primary" />
        Loading…
      </div>
    </div>
  );
}

function Notice({
  title,
  text,
  detail,
  primary,
  onPrimary,
  onSecondary,
  footer,
}: {
  title: string;
  text: string;
  detail?: string;
  primary: string;
  onPrimary: () => void;
  onSecondary: () => void;
  footer?: ReactNode;
}) {
  return (
    <div className="grid min-h-[60vh] place-items-center px-4">
      <div className="w-full max-w-sm overflow-hidden rounded-md bg-card text-center shadow-card">
        <div className="flex items-center justify-center gap-2 bg-gradient-header px-4 py-3 text-header-foreground">
          <Lock className="h-4 w-4 text-cta" />
          <h1 className="font-display text-sm font-bold uppercase tracking-wide">{title}</h1>
        </div>
        <div className="space-y-3 p-5">
          <p className="text-sm text-muted-foreground">{text}</p>
          {detail && (
            <p className="break-words rounded bg-muted px-3 py-2 text-xs text-muted-foreground">
              {detail}
            </p>
          )}
          <div className="flex justify-center gap-2">
            <button onClick={onPrimary} className="btn-cta h-9 px-4 text-xs">
              {primary}
            </button>
            <button
              onClick={onSecondary}
              className="h-9 rounded-md bg-muted px-4 text-xs font-semibold"
            >
              Sign out
            </button>
          </div>
          {footer}
        </div>
      </div>
    </div>
  );
}
