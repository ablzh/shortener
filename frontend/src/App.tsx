import { Link, NavLink, Outlet, useNavigate } from "react-router";
import { useQueryClient } from "@tanstack/react-query";
import { MotionConfig } from "motion/react";
import { LayoutDashboardIcon, Link2Icon, LogOutIcon } from "lucide-react";
import { cn } from "cn";
import { Button } from "@/components/ui/button";
import {
  Tooltip,
  TooltipContent,
  TooltipTrigger,
} from "@/components/ui/tooltip";
import { ThemeToggle } from "@/components/ThemeToggle";
import { legalPages } from "@/lib/legal";
import { clearToken, useIsAuthenticated } from "@/auth/token";

function navLinkClass({ isActive }: { isActive: boolean }) {
  return cn(
    "inline-flex min-h-10 sm:min-h-9 items-center gap-1 sm:gap-1.5 rounded-lg px-2 sm:px-3 text-sm font-medium transition-colors outline-none focus-visible:ring-3 focus-visible:ring-ring/50",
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
        <header className="sticky top-0 z-40 border-b border-border/80 bg-background/85 backdrop-blur-md">
          <div className="mx-auto flex h-14 max-w-6xl items-center justify-between gap-2 px-3 sm:h-15 sm:px-6">
            <Link
              to="/"
              className="inline-flex min-h-10 shrink-0 items-center gap-1.5 rounded-lg text-base font-semibold tracking-tight text-foreground transition-opacity hover:opacity-90 focus-visible:ring-3 focus-visible:ring-ring/50 focus-visible:outline-none sm:gap-2"
            >
              <span className="flex size-8 items-center justify-center rounded-lg bg-primary text-primary-foreground shadow-xs">
                <Link2Icon className="size-4" aria-hidden="true" />
              </span>
              <span>Shortener</span>
            </Link>

            <nav
              className="flex shrink-0 items-center gap-1 sm:gap-2"
              aria-label="Main navigation"
            >
              <NavLink
                to="/"
                end
                className={(props) =>
                  cn(navLinkClass(props), "hidden sm:inline-flex")
                }
              >
                Shorten
              </NavLink>
              {isAuthenticated ? (
                <>
                  <NavLink to="/dashboard" className={navLinkClass}>
                    <LayoutDashboardIcon
                      className="size-4 shrink-0"
                      aria-hidden="true"
                    />
                    <span>Dashboard</span>
                  </NavLink>
                  <Tooltip>
                    <TooltipTrigger asChild>
                      <Button
                        type="button"
                        variant="outline"
                        onClick={handleLogout}
                        aria-label="Log out"
                        className="size-10 px-0 sm:h-9 sm:w-auto sm:px-3"
                      >
                        <LogOutIcon className="size-4" aria-hidden="true" />
                        <span className="sr-only sm:not-sr-only">Log out</span>
                      </Button>
                    </TooltipTrigger>
                    <TooltipContent className="sm:hidden">Log out</TooltipContent>
                  </Tooltip>
                </>
              ) : (
                <>
                  <NavLink to="/login" className={navLinkClass}>
                    Log in
                  </NavLink>
                  <Button asChild className="h-10 px-3 sm:h-9 sm:px-3.5">
                    <NavLink to="/register">Sign up</NavLink>
                  </Button>
                </>
              )}
              <ThemeToggle />
            </nav>
          </div>
        </header>

        <main className="mx-auto w-full max-w-6xl flex-1 px-3 py-5 sm:px-6 sm:py-10">
          <Outlet />
        </main>

        <footer className="border-t border-border/70 bg-background/60 backdrop-blur-xs">
          <div className="mx-auto flex max-w-6xl flex-col items-center justify-between gap-3 px-3 py-5 text-sm text-muted-foreground sm:px-6 sm:py-6 lg:flex-row">
            <div className="flex flex-col items-center gap-1 text-center sm:flex-row sm:gap-2.5 sm:text-left">
              <div className="inline-flex items-center gap-2">
                <span className="flex size-6 items-center justify-center rounded-md bg-primary/12 text-primary">
                  <Link2Icon className="size-3.5" aria-hidden="true" />
                </span>
                <span className="font-medium text-foreground">Shortener</span>
              </div>
              <span aria-hidden="true" className="hidden text-border sm:inline">
                ·
              </span>
              <span className="text-xs">
                © {new Date().getFullYear()} Shortener. All rights reserved.
              </span>
            </div>

            <div className="flex flex-col items-center text-xs font-medium lg:items-end">
              <div className="flex flex-wrap items-center justify-center gap-1 sm:gap-2">
                <Link
                  to="/"
                  className="inline-flex min-h-10 items-center rounded-md px-2.5 transition-colors hover:text-foreground focus-visible:text-foreground sm:min-h-8"
                >
                  Shorten
                </Link>
                {isAuthenticated ? (
                  <Link
                    to="/dashboard"
                    className="inline-flex min-h-10 items-center rounded-md px-2.5 transition-colors hover:text-foreground focus-visible:text-foreground sm:min-h-8"
                  >
                    Dashboard
                  </Link>
                ) : (
                  <>
                    <Link
                      to="/login"
                      className="inline-flex min-h-10 items-center rounded-md px-2.5 transition-colors hover:text-foreground focus-visible:text-foreground sm:min-h-8"
                    >
                      Log in
                    </Link>
                    <Link
                      to="/register"
                      className="inline-flex min-h-10 items-center rounded-md px-2.5 transition-colors hover:text-foreground focus-visible:text-foreground sm:min-h-8"
                    >
                      Sign up
                    </Link>
                  </>
                )}
                <ThemeToggle />
              </div>
              <nav aria-label="Legal and support" className="flex flex-wrap justify-center gap-x-1 sm:gap-x-2">
                {legalPages.map(({ path, label }) => (
                  <NavLink
                    key={path}
                    to={path}
                    end
                    className="inline-flex min-h-10 items-center rounded-md px-2.5 transition-colors hover:text-foreground focus-visible:text-foreground aria-[current=page]:text-primary sm:min-h-8"
                  >
                    {label}
                  </NavLink>
                ))}
              </nav>
            </div>
          </div>
        </footer>
      </div>
    </MotionConfig>
  );
}
