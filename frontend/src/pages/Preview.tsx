import { Link, useParams } from "react-router";
import { useQuery } from "@tanstack/react-query";
import {
  ArrowLeftIcon,
  ExternalLinkIcon,
  EyeIcon,
  ShieldAlertIcon,
} from "lucide-react";
import { ApiClientError } from "@/api/client";
import { getLinkPreview } from "@/api/links";
import { NoticeLink } from "@/components/FormNotice";
import { LinkStatusBadge } from "@/components/LinkStatusBadge";
import { Button } from "@/components/ui/button";
import {
  Card,
  CardAction,
  CardContent,
  CardDescription,
  CardFooter,
  CardHeader,
  CardTitle,
} from "@/components/ui/card";
import { Skeleton } from "@/components/ui/skeleton";

export function Preview() {
  const { slug = "" } = useParams();

  const { data, isLoading, error } = useQuery({
    queryKey: ["link-preview", slug],
    queryFn: () => getLinkPreview(slug),
    enabled: slug.length > 0,
    retry: false,
    staleTime: 0,
    gcTime: 0,
  });

  if (isLoading) {
    return (
      <section className="mx-auto max-w-2xl py-4">
        <Card className="[--card-spacing:--spacing(6)]">
          <CardHeader className="gap-2">
            <Skeleton className="h-6 w-48" />
            <Skeleton className="h-4 w-72" />
          </CardHeader>
          <CardContent className="flex flex-col gap-3">
            <Skeleton className="h-14 w-full rounded-lg" />
            <div className="flex gap-2">
              <Skeleton className="h-10 w-44" />
              <Skeleton className="h-10 w-24" />
            </div>
          </CardContent>
        </Card>
      </section>
    );
  }

  if (error || !data?.is_available) {
    const unavailable =
      data?.is_available === false ||
      (error instanceof ApiClientError && [404, 410].includes(error.status));
    return (
      <section
        className="mx-auto max-w-2xl py-4"
        aria-labelledby="preview-err"
      >
        <Card className="shadow-sm [--card-spacing:--spacing(6)]">
          <CardHeader className="gap-1.5">
            <div className="mb-1 flex size-10 items-center justify-center rounded-xl bg-destructive/10 text-destructive">
              <ShieldAlertIcon className="size-5" aria-hidden="true" />
            </div>
            <CardTitle>
              <h1 id="preview-err" className="text-2xl font-semibold">
                {unavailable ? "Link unavailable" : "Could not load preview"}
              </h1>
            </CardTitle>
            <CardDescription>
              {unavailable
                ? "This link is missing or inactive. Its destination cannot be previewed."
                : "Something went wrong while inspecting this short link."}
            </CardDescription>
          </CardHeader>
          <CardFooter className="flex flex-wrap items-center gap-4 text-sm">
            <Button asChild variant="outline">
              <Link to="/">
                <ArrowLeftIcon className="size-4" aria-hidden="true" />
                Back to Home
              </Link>
            </Button>
            <NoticeLink to="/abuse">Report a link</NoticeLink>
          </CardFooter>
        </Card>
      </section>
    );
  }

  return (
    <section
      className="mx-auto max-w-2xl py-4"
      aria-labelledby="preview-heading"
    >
      <Card className="shadow-sm [--card-spacing:--spacing(5)] sm:[--card-spacing:--spacing(6)]">
        <CardHeader className="gap-1.5">
          <div className="flex min-w-0 items-center gap-2.5">
            <div className="flex size-9 shrink-0 items-center justify-center rounded-lg bg-primary/10 text-primary">
              <EyeIcon className="size-5" aria-hidden="true" />
            </div>
            <div className="min-w-0">
              <CardTitle>
                <h1 id="preview-heading" className="text-lg font-semibold leading-tight sm:text-2xl">
                  Link preview
                </h1>
              </CardTitle>
              <CardDescription className="truncate font-mono text-xs">
                /s/{data.slug}
              </CardDescription>
            </div>
          </div>
          <CardAction>
            <LinkStatusBadge status={data.status} />
          </CardAction>
        </CardHeader>

        <CardContent className="flex flex-col gap-4">
          {data.title && (
            <div className="flex flex-col gap-1">
              <span className="text-xs font-medium tracking-wide text-muted-foreground uppercase">
                Title
              </span>
              <p className="text-sm font-semibold">{data.title}</p>
            </div>
          )}

          <div className="flex flex-col gap-1.5">
            <span className="text-xs font-medium tracking-wide text-muted-foreground uppercase">
              Destination URL
            </span>
            <div className="rounded-lg border bg-muted/50 px-3.5 py-3 font-mono text-sm break-all text-foreground">
              {data.original_url}
            </div>
          </div>

          <p className="text-sm text-muted-foreground">
            Check the address before continuing. Shortener does not verify the
            safety of external sites.
          </p>
          <p className="text-sm text-muted-foreground">
            Continuing counts a visit. For links created with an account,
            Shortener uses your IP address to estimate unique visitors.
            The owner can see the count change live.
          </p>
          <div className="flex flex-wrap gap-x-4 gap-y-2 text-sm">
            <NoticeLink to="/privacy">Privacy Notice</NoticeLink>
            <NoticeLink to="/privacy/young-visitors">For younger visitors</NoticeLink>
            <NoticeLink to="/abuse">Report a link</NoticeLink>
          </div>
        </CardContent>

        <CardFooter className="grid grid-cols-1 gap-2 sm:flex sm:flex-wrap sm:gap-2.5">
          <Button asChild size="lg" className="h-10 w-full sm:w-auto">
            <a href={`/s/${data.slug}`} rel="noreferrer">
              Continue to destination
              <ExternalLinkIcon className="size-4" aria-hidden="true" />
            </a>
          </Button>
          <Button asChild variant="outline" size="lg" className="h-10 w-full sm:w-auto">
            <Link to="/">Cancel</Link>
          </Button>
        </CardFooter>
      </Card>
    </section>
  );
}
