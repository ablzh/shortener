import { Link, NavLink, Outlet, useNavigate } from "react-router";
import { useQueryClient } from "@tanstack/react-query";
import { MotionConfig } from "motion/react";
import { LayoutDashboardIcon, Link2Icon, LogOutIcon } from "lucide-react";
import { cn } from "cn";
import { Button } from "@/components/ui/button";
import { ThemeToggle } from "@/components/ThemeToggle";
import { clearToken, useIsAuthenticated } from "@/auth/token";

function navLinkClass({ isActive }: { isActive: boolean }) {
  return cn(
    "inline-flex min-h-11 sm:min-h-9 items-center gap-1.5 rounded-lg px-3 text-sm font-medium transition-colors outline-none focus-visible:ring-3 focus-visible:ring-ring/50",
    isActive
      ? "bg-accent text-foreground font-semibold shadow-[inset_0_-2px_0_var(--primary)]"
      : "text-muted-foreground hover:bg-muted hover:text-foreground",
  );
}

export function App() {
  const navigate = useNavigate();
  const queryClient = useQueryClient();
  const isAuthenticated = useIsAuthenticated();

  function handleLogout() {
    clearToken();
    queryClient.clear();
    navigate("/login", { replace: true });
  }

  return (
    <MotionConfig reducedMotion="user">
      <div className="relative flex min-h-dvh flex-col bg-background text-foreground">
        <header className="sticky top-0 z-40 border-b border-border/80 bg-background/80 backdrop-blur-md">
          <div className="mx-auto flex max-w-6xl flex-wrap items-center justify-between gap-2 px-3 py-2.5 sm:px-6">
            <Link
              to="/"
              className="inline-flex min-h-10 items-center gap-2 rounded-lg text-base font-semibold tracking-tight text-foreground transition-opacity hover:opacity-90 focus-visible:ring-3 focus-visible:ring-ring/50 focus-visible:outline-none"
            >
              <span className="flex size-8 items-center justify-center rounded-lg bg-primary text-primary-foreground shadow-xs">
                <Link2Icon className="size-4" aria-hidden="true" />
              </span>
              <span>Shortener</span>
            </Link>

            <nav
              className="flex flex-wrap items-center gap-1.5 sm:gap-2"
              aria-label="Main navigation"
            >
              <NavLink to="/" end className={navLinkClass}>
                Shorten
              </NavLink>
              {isAuthenticated ? (
                <>
                  <NavLink to="/dashboard" className={navLinkClass}>
                    <LayoutDashboardIcon
                      className="size-4"
                      aria-hidden="true"
                    />
                    Dashboard
                  </NavLink>
                  <Button
                    type="button"
                    variant="outline"
                    onClick={handleLogout}
                    className="h-11 px-3 sm:h-9"
                  >
                    <LogOutIcon className="size-4" aria-hidden="true" />
                    Log out
                  </Button>
                </>
              ) : (
                <>
                  <NavLink to="/login" className={navLinkClass}>
                    Log in
                  </NavLink>
                  <Button asChild className="h-11 px-3.5 sm:h-9">
                    <NavLink to="/register">Sign up</NavLink>
                  </Button>
                </>
              )}
              <ThemeToggle />
            </nav>
          </div>
        </header>

        <main className="mx-auto w-full max-w-6xl flex-1 px-3 py-6 sm:px-6 sm:py-10">
          <Outlet />
        </main>

        <footer className="border-t border-border/70 bg-background/60 backdrop-blur-xs">
          <div className="mx-auto flex max-w-6xl flex-col items-center justify-between gap-4 px-3 py-6 text-sm text-muted-foreground sm:flex-row sm:px-6">
            <div className="flex items-center gap-2.5">
              <span className="flex size-6 items-center justify-center rounded-md bg-primary/12 text-primary">
                <Link2Icon className="size-3.5" aria-hidden="true" />
              </span>
              <span className="font-medium text-foreground">Shortener</span>
              <span aria-hidden="true" className="text-border">
                ·
              </span>
              <span className="text-xs">
                © {new Date().getFullYear()} Shortener. All rights reserved.
              </span>
            </div>

            <div className="flex flex-wrap items-center gap-4 text-xs font-medium">
              <Link
                to="/"
                className="transition-colors hover:text-foreground focus-visible:text-foreground"
              >
                Shorten
              </Link>
              {isAuthenticated ? (
                <Link
                  to="/dashboard"
                  className="transition-colors hover:text-foreground focus-visible:text-foreground"
                >
                  Dashboard
                </Link>
              ) : (
                <>
                  <Link
                    to="/login"
                    className="transition-colors hover:text-foreground focus-visible:text-foreground"
                  >
                    Log in
                  </Link>
                  <Link
                    to="/register"
                    className="transition-colors hover:text-foreground focus-visible:text-foreground"
                  >
                    Sign up
                  </Link>
                </>
              )}
              <ThemeToggle />
            </div>
          </div>
        </footer>
      </div>
    </MotionConfig>
  );
}
