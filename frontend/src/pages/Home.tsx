import { useState } from "react";
import type { FormEvent } from "react";
import { Link } from "react-router";
import { useMutation, useQueryClient } from "@tanstack/react-query";
import { AnimatePresence, motion } from "motion/react";
import {
  AlertCircleIcon,
  ArrowRightIcon,
  BarChart3Icon,
  CheckIcon,
  CopyIcon,
  DownloadIcon,
  ExternalLinkIcon,
  Link2Icon,
  Loader2Icon,
  LockIcon,
  QrCodeIcon,
  ShieldCheckIcon,
  SlidersHorizontalIcon,
  SparklesIcon,
  TrendingUpIcon,
} from "lucide-react";
import { ApiClientError } from "@/api/client";
import { createLink } from "@/api/links";
import { useIsAuthenticated } from "@/auth/token";
import type { LinkResponse } from "@/bindings/LinkResponse";
import { LinkFormNotice, NoticeLink, TermsCheckbox } from "@/components/FormNotice";
import { BorderBeam } from "@/components/magicui/border-beam";
import { DotPattern } from "@/components/magicui/dot-pattern";
import { NumberTicker } from "@/components/magicui/number-ticker";
import { ShimmerButton } from "@/components/magicui/shimmer-button";
import { Alert, AlertDescription } from "@/components/ui/alert";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogClose,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { Separator } from "@/components/ui/separator";
import { TERMS_VERSION } from "@/lib/legal";

const ANALYTICS_SPARKLINE = [18, 26, 22, 35, 31, 46, 42, 58, 54, 71, 82, 100];

const HOW_IT_WORKS_STEPS = [
  {
    step: "01",
    title: "Paste",
    description:
      "Drop any long http:// or https:// destination URL into the command bar.",
    icon: Link2Icon,
  },
  {
    step: "02",
    title: "Customize",
    description:
      "Set branded slugs, expiration schedules, click caps, and vector QR codes.",
    icon: SlidersHorizontalIcon,
  },
  {
    step: "03",
    title: "Track",
    description:
      "See 30 days of clicks, estimated unique visitors, sources, and devices.",
    icon: TrendingUpIcon,
  },
] as const;

function StylizedMiniQr({ className }: { className?: string }) {
  return (
    <svg
      viewBox="0 0 29 29"
      aria-hidden="true"
      className={className}
      shapeRendering="crispEdges"
    >
      <rect width="29" height="29" fill="#ffffff" />
      <path
        fill="#0f172a"
        d="M2 2h7v7H2V2zm1 1v5h5V3H3zm1 1h3v3H4V4zm16-2h7v7h-7V2zm1 1v5h5V3h-5zm1 1h3v3h-3V4zM2 20h7v7H2v-7zm1 1v5h5v-5H3zm1 1h3v3H4v-3zm7-19h2v2h-2V3zm3 0h2v1h-2V3zm2 2h2v2h-2V5zm-5 2h2v3h-2V7zm3 2h2v2h-2V9zm-9 2h3v2H5v-2zm5 0h2v2h-2v-2zm4 0h3v2h-3v-2zm5 0h2v2h-2v-2zm3 0h2v3h-2v-3zM2 13h2v2H2v-2zm4 1h2v3H6v-3zm3 0h3v2H9v-2zm4 1h2v2h-2v-2zm3-1h2v3h-2v-3zm4 1h2v2h-2v-2zm4 1h3v2h-3v-2zM2 17h3v2H2v-2zm8 1h2v2h-2v-2zm3 0h3v2h-3v-2zm5 1h2v2h-2v-2zm4 0h2v3h-2v-3zm-11 2h2v3h-2v-3zm4 1h2v2h-2v-2zm3 1h3v2h-3v-2zm-5 2h2v2h-2v-2zm8-1h2v3h-2v-3zm-4 1h2v2h-2v-2z"
      />
    </svg>
  );
}

export function Home() {
  const queryClient = useQueryClient();
  const [originalUrl, setOriginalUrl] = useState("");
  const [created, setCreated] = useState<LinkResponse | null>(null);
  const [copied, setCopied] = useState(false);
  const [guestDialogOpen, setGuestDialogOpen] = useState(false);
  const [accepted, setAccepted] = useState(false);
  const isAuthenticated = useIsAuthenticated();
  const sampleShortLink =
    typeof window !== "undefined" && window.location.host
      ? `${window.location.host}/s/demo`
      : "ablzh.dev/s/demo";

  const shortenMutation = useMutation({
    mutationFn: createLink,
    onSuccess: (link) => {
      setCreated(link);
      setCopied(false);
      void queryClient.invalidateQueries({ queryKey: ["links"] });
    },
  });

  function handleSubmit(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    if (!originalUrl.trim() || shortenMutation.isPending) return;
    if (!isAuthenticated) {
      setAccepted(false);
      setGuestDialogOpen(true);
      return;
    }
    shorten();
  }

  function shorten() {
    if (!isAuthenticated && !accepted) return;
    setGuestDialogOpen(false);
    setCreated(null);
    setCopied(false);
    shortenMutation.mutate({
      original_url: originalUrl.trim(),
      accepted_terms_version: isAuthenticated ? undefined : TERMS_VERSION,
    });
  }

  async function handleCopy() {
    if (!created) return;
    try {
      await navigator.clipboard.writeText(created.short_url);
      setCopied(true);
      window.setTimeout(() => setCopied(false), 2000);
    } catch {
      setCopied(false);
    }
  }

  const errorMessage =
    shortenMutation.error instanceof ApiClientError
      ? shortenMutation.error.message
      : shortenMutation.error
        ? "Could not shorten this URL."
        : null;

  return (
    <div className="relative isolate flex flex-col gap-16 pb-8 sm:gap-20">
      {/* Ambient Background: Masked Dot Grid + Blue/Indigo Radial Glow */}
      <div
        aria-hidden="true"
        className="pointer-events-none absolute inset-x-0 -top-12 -z-10 h-[580px] overflow-hidden"
      >
        <DotPattern
          width={22}
          height={22}
          cr={1.05}
          className="[mask-image:radial-gradient(ellipse_75%_65%_at_50%_28%,#000_40%,transparent_100%)] opacity-85 dark:opacity-70"
        />
        <div className="absolute top-6 left-1/2 h-[360px] w-[min(780px,92vw)] -translate-x-1/2 rounded-full bg-[radial-gradient(circle_at_center,rgba(59,130,246,0.22),rgba(99,102,241,0.14)_45%,transparent_72%)] blur-3xl dark:bg-[radial-gradient(circle_at_center,rgba(59,130,246,0.24),rgba(99,102,241,0.14)_45%,transparent_72%)]" />
      </div>

      {/* Hero Section */}
      <section
        className="mx-auto flex w-full max-w-4xl flex-col items-center gap-7 pt-3 sm:pt-6"
        aria-labelledby="home-heading"
      >
        <motion.div
          initial={{ opacity: 0, y: 10 }}
          animate={{ opacity: 1, y: 0 }}
          transition={{ duration: 0.35, ease: "easeOut" }}
          className="flex flex-col items-center gap-5 text-center"
        >
          <div className="inline-flex items-center gap-2 rounded-full border border-zinc-200/80 bg-white/75 px-3.5 py-1.5 text-xs font-medium text-foreground shadow-xs backdrop-blur-sm dark:border-white/10 dark:bg-zinc-900/65">
            <SparklesIcon
              className="size-3.5 text-blue-600 dark:text-blue-400"
              aria-hidden="true"
            />
            <span>Instant short links &amp; dynamic SVG QR codes</span>
          </div>

          <h1
            id="home-heading"
            className="max-w-3xl text-4xl font-bold tracking-tight text-balance leading-[1.08] sm:text-5xl lg:text-6xl"
          >
            Shorten URLs &amp; generate{" "}
            <span className="bg-gradient-to-r from-blue-600 via-indigo-600 to-sky-500 bg-clip-text text-transparent dark:from-blue-400 dark:via-sky-300 dark:to-indigo-400">
              dynamic QR codes
            </span>
          </h1>

          <p className="max-w-2xl text-base leading-relaxed text-pretty text-muted-foreground sm:text-lg">
            Paste any http:// or https:// link to get a fast short URL, crisp
            scalable SVG QR code, and built-in destination preview.
          </p>
        </motion.div>

        {/* Glassmorphic Main URL Shortener Command Card */}
        <motion.div
          initial={{ opacity: 0, y: 14 }}
          animate={{ opacity: 1, y: 0 }}
          transition={{ duration: 0.4, delay: 0.08, ease: "easeOut" }}
          className="relative w-full max-w-3xl overflow-hidden rounded-2xl border border-zinc-200/80 bg-white/80 p-4 shadow-[0_14px_40px_-14px_rgba(15,23,42,0.14),0_2px_8px_-2px_rgba(15,23,42,0.06)] backdrop-blur-md sm:p-6 dark:border-white/10 dark:bg-zinc-900/60 dark:shadow-[0_20px_50px_-16px_rgba(0,0,0,0.7),0_2px_10px_-2px_rgba(0,0,0,0.45)]"
        >
          <BorderBeam
            size={120}
            duration={9}
            borderWidth={1.5}
            colorFrom="#3b82f6"
            colorTo="#818cf8"
          />

          <form
            onSubmit={handleSubmit}
            className="flex flex-col gap-3"
            method="post"
          >
            <label htmlFor="guest-url" className="sr-only">
              Destination URL
            </label>

            <div className="flex flex-col gap-2 rounded-xl border border-zinc-200/90 bg-background/95 p-1.5 shadow-xs transition-all focus-within:border-blue-500/70 focus-within:ring-3 focus-within:ring-blue-500/20 sm:flex-row sm:items-center dark:border-white/12 dark:bg-zinc-950/80 dark:focus-within:border-blue-400/70 dark:focus-within:ring-blue-400/25">
              <div className="relative flex flex-1 items-center">
                <Link2Icon
                  className="pointer-events-none absolute left-3 size-4 text-muted-foreground"
                  aria-hidden="true"
                />
                <input
                  id="guest-url"
                  name="original_url"
                  type="url"
                  placeholder="https://example.com/article"
                  autoCorrect="off"
                  autoCapitalize="none"
                  spellCheck={false}
                  required
                  aria-invalid={errorMessage ? "true" : undefined}
                  aria-describedby={
                    errorMessage ? "guest-url-error guest-url-helper" : "guest-url-helper"
                  }
                  value={originalUrl}
                  onChange={(e) => {
                    setOriginalUrl(e.target.value);
                    if (shortenMutation.isError) {
                      shortenMutation.reset();
                    }
                  }}
                  className="h-11 w-full min-w-0 bg-transparent pr-3 pl-9 text-base text-foreground outline-none placeholder:text-muted-foreground sm:h-10 sm:text-sm"
                />
              </div>

              <ShimmerButton
                type="submit"
                disabled={shortenMutation.isPending}
                className="h-11 w-full sm:h-10 sm:w-auto"
              >
                {shortenMutation.isPending ? (
                  <>
                    <Loader2Icon
                      className="size-4 animate-spin"
                      aria-hidden="true"
                    />
                    Shortening…
                  </>
                ) : (
                  <>
                    Shorten URL
                    <ArrowRightIcon
                      className="size-4 transition-transform group-hover:translate-x-0.5"
                      aria-hidden="true"
                    />
                  </>
                )}
              </ShimmerButton>
            </div>

            <div className="space-y-1.5 px-1 text-xs text-muted-foreground">
              <LinkFormNotice id="guest-url-helper" guest={!isAuthenticated} />
              <p>
                <Link
                  to={isAuthenticated ? "/dashboard" : "/register"}
                  className="font-medium text-primary underline underline-offset-4 hover:decoration-2"
                >
                  {isAuthenticated ? "Open your dashboard" : "Sign up free"}
                </Link>{" "}
                for custom slugs, expiration dates and 30-day analytics.
              </p>
            </div>
          </form>

          <Dialog
            open={guestDialogOpen && !isAuthenticated}
            onOpenChange={setGuestDialogOpen}
          >
            <DialogContent className="max-h-[90dvh] overflow-y-auto sm:max-w-md">
              <DialogHeader>
                <DialogTitle>Before you create a link</DialogTitle>
                <DialogDescription>
                  You’re responsible for what you share. We may disable links
                  that break these rules.
                </DialogDescription>
              </DialogHeader>
              <ul className="list-disc space-y-1.5 pl-5 text-sm leading-5 marker:text-muted-foreground">
                <li>No phishing, scams, malware or spam.</li>
                <li>No illegal, abusive or exploitative content.</li>
                <li>Keep private information out of links.</li>
                <li>Never use links to secretly track someone.</li>
                <li>
                  Tell recipients that Shortener counts visits and share the
                  privacy notice.
                </li>
              </ul>
              <TermsCheckbox checked={accepted} onChange={setAccepted} />
              <p className="text-sm text-muted-foreground">
                <NoticeLink to="/register">Sign up</NoticeLink> or{" "}
                <NoticeLink to="/login">log in</NoticeLink> to skip this step.
              </p>
              <DialogFooter>
                <DialogClose asChild>
                  <Button type="button" variant="outline" className="h-10 sm:h-9">
                    Cancel
                  </Button>
                </DialogClose>
                <Button
                  type="button"
                  className="h-10 sm:h-9"
                  disabled={!accepted || shortenMutation.isPending}
                  onClick={shorten}
                >
                  Agree &amp; Create Link
                </Button>
              </DialogFooter>
            </DialogContent>
          </Dialog>

          {errorMessage && (
            <Alert
              variant="destructive"
              id="guest-url-error"
              className="mt-4 border-destructive/30 bg-destructive/8 dark:bg-destructive/15"
            >
              <AlertCircleIcon className="size-4" aria-hidden="true" />
              <AlertDescription>{errorMessage}</AlertDescription>
            </Alert>
          )}

          <Separator className="my-4 bg-zinc-200/70 dark:bg-white/10" />

          <AnimatePresence mode="wait">
            {created ? (
              <motion.div
                key={created.slug}
                initial={{ opacity: 0, y: 6 }}
                animate={{ opacity: 1, y: 0 }}
                exit={{ opacity: 0, y: -4 }}
                transition={{ duration: 0.2 }}
                className="grid items-center gap-6 sm:grid-cols-[1fr_auto]"
                aria-live="polite"
              >
                <div className="flex min-w-0 flex-col gap-3">
                  <div className="flex flex-col gap-1">
                    <span className="text-xs font-medium tracking-wide text-muted-foreground uppercase">
                      Short link ready
                    </span>
                    <a
                      href={`/s/${created.slug}`}
                      target="_blank"
                      rel="noreferrer"
                      className="inline-flex w-fit max-w-full items-center gap-1.5 font-mono text-base font-semibold break-all text-primary underline-offset-4 hover:underline sm:text-lg"
                    >
                      <span>{created.short_url}</span>
                      <ExternalLinkIcon
                        className="size-4 shrink-0"
                        aria-hidden="true"
                      />
                    </a>
                  </div>

                  <p
                    className="truncate text-xs text-muted-foreground"
                    title={created.original_url}
                  >
                    Destination: {created.original_url}
                  </p>

                  <div className="grid grid-cols-2 gap-2 pt-0.5 sm:flex sm:flex-wrap sm:items-center">
                    <Button
                      type="button"
                      size="default"
                      onClick={handleCopy}
                      className="col-span-2 h-10 px-3.5 sm:col-span-1 sm:h-9"
                    >
                      {copied ? (
                        <>
                          <CheckIcon className="size-4" aria-hidden="true" />
                          Copied!
                        </>
                      ) : (
                        <>
                          <CopyIcon className="size-4" aria-hidden="true" />
                          Copy link
                        </>
                      )}
                    </Button>
                    <Button
                      asChild
                      variant="outline"
                      size="default"
                      className="h-10 px-3 sm:h-9 sm:px-3.5"
                    >
                      <a
                        href={`/qr/${created.slug}`}
                        download={`${created.slug}.svg`}
                      >
                        <DownloadIcon className="size-4" aria-hidden="true" />
                        Download SVG
                      </a>
                    </Button>
                    <Button
                      asChild
                      variant="outline"
                      size="default"
                      className="h-10 px-3 sm:h-9 sm:px-3.5"
                    >
                      <Link to={`/preview/${created.slug}`}>
                        <ShieldCheckIcon
                          className="size-4"
                          aria-hidden="true"
                        />
                        Link preview
                      </Link>
                    </Button>
                  </div>

                  {copied && (
                    <span role="status" className="text-xs text-muted-foreground">
                      Short URL copied to clipboard.
                    </span>
                  )}
                </div>

                <div className="mx-auto inline-flex items-center justify-center rounded-xl border border-zinc-200 bg-white p-3 shadow-xs sm:mx-0">
                  <img
                    src={`/qr/${created.slug}`}
                    alt={`QR code for ${created.short_url}`}
                    width={168}
                    height={168}
                    className="block size-[168px]"
                  />
                </div>
              </motion.div>
            ) : (
              <motion.div
                key="example-preview"
                initial={{ opacity: 0 }}
                animate={{ opacity: 1 }}
                exit={{ opacity: 0 }}
                transition={{ duration: 0.2 }}
                aria-label="Example shortened link preview"
                className="flex items-center justify-between gap-3 rounded-xl border border-zinc-200/75 bg-zinc-50/75 px-3 py-2.5 sm:px-3.5 dark:border-white/8 dark:bg-zinc-950/55"
              >
                <div className="flex min-w-0 flex-1 items-center gap-2.5 sm:gap-3">
                  <div className="hidden size-9 shrink-0 items-center justify-center rounded-lg border border-zinc-200/80 bg-white text-blue-600 shadow-2xs sm:flex dark:border-white/10 dark:bg-zinc-900 dark:text-blue-400">
                    <Link2Icon className="size-4" aria-hidden="true" />
                  </div>
                  <div className="min-w-0 flex-1">
                    <div className="flex flex-wrap items-center gap-1.5 sm:gap-2">
                      <span className="truncate font-mono text-xs font-semibold text-foreground sm:text-sm">
                        {sampleShortLink}
                      </span>
                      <span className="hidden items-center gap-1 rounded-full border border-zinc-200/80 bg-white px-2 py-0.5 text-[11px] font-medium text-muted-foreground sm:inline-flex dark:border-white/10 dark:bg-zinc-900">
                        <CopyIcon className="size-3" aria-hidden="true" />
                        Copy
                      </span>
                      <span className="inline-flex rounded-full border border-blue-500/20 bg-blue-500/10 px-2 py-0.5 text-[10px] font-medium text-blue-700 sm:text-[11px] dark:text-blue-300">
                        Example
                      </span>
                    </div>
                    <p className="mt-0.5 truncate text-xs text-muted-foreground">
                      https://example.com/product-launch
                    </p>
                    <div className="mt-1.5 flex items-center gap-2 sm:hidden">
                      <Badge
                        variant="outline"
                        className="gap-1 border-zinc-200/90 bg-white font-mono text-[11px] tabular-nums dark:border-white/10 dark:bg-zinc-900"
                      >
                        <BarChart3Icon
                          className="size-3 text-blue-600 dark:text-blue-400"
                          aria-hidden="true"
                        />
                        1,248 clicks
                      </Badge>
                    </div>
                  </div>
                </div>

                <div className="flex shrink-0 items-center gap-2.5">
                  <Badge
                    variant="outline"
                    className="hidden gap-1.5 border-zinc-200/90 bg-white font-mono text-xs tabular-nums sm:inline-flex dark:border-white/10 dark:bg-zinc-900"
                  >
                    <BarChart3Icon
                      className="size-3 text-blue-600 dark:text-blue-400"
                      aria-hidden="true"
                    />
                    1,248 clicks
                  </Badge>
                  <div className="rounded-lg border border-zinc-200 bg-white p-1 shadow-2xs">
                    <StylizedMiniQr className="block size-10 sm:size-9" />
                  </div>
                </div>
              </motion.div>
            )}
          </AnimatePresence>
        </motion.div>
      </section>

      {/* Visual Bento Grid */}
      <section
        className="mx-auto flex w-full max-w-5xl flex-col gap-5"
        aria-label="Core features"
      >
        <div className="grid grid-cols-1 gap-5 md:grid-cols-3">
          {/* Bento 1: Dynamic SVG QR */}
          <article className="group flex flex-col justify-between gap-5 rounded-2xl border border-zinc-200/80 bg-white/80 p-5 shadow-xs backdrop-blur-sm transition-colors duration-200 hover:border-blue-500/40 dark:border-white/10 dark:bg-zinc-900/55 dark:hover:border-blue-400/40">
            <div
              aria-hidden="true"
              className="flex h-36 items-center justify-between gap-3 rounded-xl border border-zinc-200/75 bg-zinc-50/85 p-3.5 dark:border-white/8 dark:bg-zinc-950/65"
            >
              <div className="rounded-xl border border-zinc-200 bg-white p-2 shadow-xs">
                <StylizedMiniQr className="block size-20" />
              </div>
              <div className="flex min-w-0 flex-1 flex-col items-start gap-2">
                <span className="inline-flex items-center gap-1.5 rounded-full border border-emerald-500/25 bg-emerald-500/12 px-2.5 py-0.5 text-xs font-medium text-emerald-700 dark:text-emerald-300">
                  <span className="size-1.5 rounded-full bg-emerald-500" />
                  Active
                </span>
                <span className="truncate font-mono text-xs text-muted-foreground">
                  /qr/launch
                </span>
                <span className="inline-flex items-center gap-1 rounded-md border border-zinc-200 bg-white px-2 py-1 text-[11px] font-medium text-foreground shadow-2xs dark:border-white/10 dark:bg-zinc-900">
                  <DownloadIcon
                    className="size-3 text-blue-600 dark:text-blue-400"
                    aria-hidden="true"
                  />
                  SVG
                </span>
              </div>
            </div>

            <div className="flex flex-col gap-1.5">
              <div className="flex items-center gap-2">
                <QrCodeIcon
                  className="size-4 text-blue-600 dark:text-blue-400"
                  aria-hidden="true"
                />
                <h2 className="text-base font-semibold tracking-tight">
                  Dynamic SVG QR
                </h2>
              </div>
              <p className="text-sm leading-relaxed text-muted-foreground">
                Print-ready vector QR codes that update destinations live and
                gracefully return 410 Gone when paused.
              </p>
            </div>
          </article>

          {/* Bento 2: Link previews */}
          <article className="group flex flex-col justify-between gap-5 rounded-2xl border border-zinc-200/80 bg-white/80 p-5 shadow-xs backdrop-blur-sm transition-colors duration-200 hover:border-blue-500/40 dark:border-white/10 dark:bg-zinc-900/55 dark:hover:border-blue-400/40">
            <div
              aria-hidden="true"
              className="flex h-36 flex-col justify-center gap-2.5 rounded-xl border border-zinc-200/75 bg-zinc-50/85 p-3.5 dark:border-white/8 dark:bg-zinc-950/65"
            >
              <div className="flex items-center justify-between gap-2">
                <span className="inline-flex items-center gap-1.5 rounded-full border border-emerald-500/25 bg-emerald-500/12 px-2.5 py-0.5 text-xs font-medium text-emerald-700 dark:text-emerald-300">
                  <ShieldCheckIcon className="size-3.5" aria-hidden="true" />
                  SSL Verified
                </span>
                <span className="font-mono text-[11px] text-muted-foreground">
                  /preview/docs
                </span>
              </div>
              <div className="flex items-center gap-2 rounded-lg border border-zinc-200/90 bg-white px-2.5 py-2 shadow-2xs dark:border-white/10 dark:bg-zinc-900">
                <LockIcon
                  className="size-3.5 shrink-0 text-emerald-600 dark:text-emerald-400"
                  aria-hidden="true"
                />
                <span className="truncate font-mono text-xs text-foreground">
                  https://docs.example.com/guide
                </span>
              </div>
              <div className="flex items-center justify-between px-0.5 text-[11px] text-muted-foreground">
                <span>Status: Active</span>
                <span className="font-medium text-emerald-700 dark:text-emerald-400">
                  0 clicks added
                </span>
              </div>
            </div>

            <div className="flex flex-col gap-1.5">
              <div className="flex items-center gap-2">
                <ShieldCheckIcon
                  className="size-4 text-blue-600 dark:text-blue-400"
                  aria-hidden="true"
                />
                <h2 className="text-base font-semibold tracking-tight">
                  Link Previews
                </h2>
              </div>
              <p className="text-sm leading-relaxed text-muted-foreground">
                Visitors can check an active link’s destination before opening
                it. Previews don’t count as visits.
              </p>
            </div>
          </article>

          {/* Bento 3: 30-Day Analytics */}
          <article className="group flex flex-col justify-between gap-5 rounded-2xl border border-zinc-200/80 bg-white/80 p-5 shadow-xs backdrop-blur-sm transition-colors duration-200 hover:border-blue-500/40 dark:border-white/10 dark:bg-zinc-900/55 dark:hover:border-blue-400/40">
            <div
              aria-hidden="true"
              className="flex h-36 flex-col justify-between rounded-xl border border-zinc-200/75 bg-zinc-50/85 p-3.5 dark:border-white/8 dark:bg-zinc-950/65"
            >
              <div className="flex items-baseline justify-between gap-2">
                <div className="font-mono text-sm font-semibold text-foreground">
                  +<NumberTicker value={1248} delay={0.15} />{" "}
                  <span className="font-sans text-xs font-normal text-muted-foreground">
                    clicks
                  </span>
                </div>
                <span className="inline-flex items-center gap-1 rounded-full bg-emerald-500/12 px-2 py-0.5 font-mono text-[11px] font-medium text-emerald-700 dark:text-emerald-300">
                  <TrendingUpIcon className="size-3" aria-hidden="true" />
                  +24.8%
                </span>
              </div>

              <div className="grid h-18 grid-cols-12 items-end gap-1.5 pt-2">
                {ANALYTICS_SPARKLINE.map((pct, index) => (
                  <div
                    key={index}
                    className="flex h-full items-end"
                  >
                    <div
                      style={{ height: `${pct}%` }}
                      className={
                        index === ANALYTICS_SPARKLINE.length - 1
                          ? "w-full rounded-t-sm bg-blue-600 shadow-xs shadow-blue-500/40 dark:bg-blue-400"
                          : "w-full rounded-t-sm bg-blue-500/35 transition-colors group-hover:bg-blue-500/55 dark:bg-blue-400/30 dark:group-hover:bg-blue-400/50"
                      }
                    />
                  </div>
                ))}
              </div>
            </div>

            <div className="flex flex-col gap-1.5">
              <div className="flex items-center gap-2">
                <BarChart3Icon
                  className="size-4 text-blue-600 dark:text-blue-400"
                  aria-hidden="true"
                />
                <h2 className="text-base font-semibold tracking-tight">
                  30-Day Analytics
                </h2>
              </div>
              <p className="text-sm leading-relaxed text-muted-foreground">
                Sign in before creating a link to see daily clicks, estimated
                unique visitors, referring sites, devices, and browsers.
              </p>
            </div>
          </article>
        </div>
      </section>

      {/* Minimal 3-Step "How it works" Strip */}
      <section
        className="mx-auto flex w-full max-w-5xl flex-col gap-6"
        aria-labelledby="how-it-works-heading"
      >
        <div className="flex flex-col items-center gap-1.5 text-center">
          <span className="text-xs font-semibold tracking-wider text-blue-600 uppercase dark:text-blue-400">
            How it works
          </span>
          <h2
            id="how-it-works-heading"
            className="text-xl font-semibold tracking-tight sm:text-2xl"
          >
            From long URL to tracked QR in seconds
          </h2>
        </div>

        <div className="relative">
          <div
            aria-hidden="true"
            className="pointer-events-none absolute top-9 right-16 left-16 hidden border-t border-dashed border-zinc-300/80 md:block dark:border-white/12"
          />
          <ol className="relative grid gap-4 md:grid-cols-3">
            {HOW_IT_WORKS_STEPS.map(({ step, title, description, icon: Icon }) => (
              <li
                key={step}
                className="relative flex flex-col gap-3 rounded-2xl border border-zinc-200/75 bg-white/70 p-5 backdrop-blur-xs dark:border-white/8 dark:bg-zinc-900/45"
              >
                <div className="flex items-center justify-between">
                  <span className="flex size-9 items-center justify-center rounded-xl border border-zinc-200/90 bg-background text-blue-600 shadow-2xs dark:border-white/10 dark:text-blue-400">
                    <Icon className="size-4" aria-hidden="true" />
                  </span>
                  <span className="font-mono text-xs font-medium text-muted-foreground">
                    {step}
                  </span>
                </div>
                <div className="flex flex-col gap-1">
                  <h3 className="text-base font-semibold tracking-tight">
                    {title}
                  </h3>
                  <p className="text-sm leading-relaxed text-muted-foreground">
                    {description}
                  </p>
                </div>
              </li>
            ))}
          </ol>
        </div>
      </section>
    </div>
  );
}
