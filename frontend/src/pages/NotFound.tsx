import { useEffect } from "react";
import { Link } from "react-router";
import { ArrowLeftIcon } from "lucide-react";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import {
  Card,
  CardDescription,
  CardFooter,
  CardHeader,
  CardTitle,
} from "@/components/ui/card";

export function NotFound() {
  useEffect(() => {
    const previousTitle = document.title;
    document.title = "Page not found — Shortener";
    return () => {
      document.title = previousTitle;
    };
  }, []);

  return (
    <section
      className="mx-auto max-w-lg py-10 sm:py-16"
      aria-labelledby="not-found-heading"
    >
      <Card className="text-center shadow-sm [--card-spacing:--spacing(6)] sm:[--card-spacing:--spacing(8)]">
        <CardHeader className="justify-items-center gap-2.5">
          <Badge variant="secondary" className="font-mono">
            404
          </Badge>
          <CardTitle>
            <h1
              id="not-found-heading"
              className="text-2xl font-semibold tracking-tight sm:text-3xl"
            >
              Page not found
            </h1>
          </CardTitle>
          <CardDescription className="max-w-sm text-sm leading-relaxed">
            Sorry, the page you&apos;re looking for doesn&apos;t exist or may
            have been moved.
          </CardDescription>
        </CardHeader>
        <CardFooter className="justify-center">
          <Button asChild>
            <Link to="/">
              <ArrowLeftIcon className="size-4" aria-hidden="true" />
              Back to Home
            </Link>
          </Button>
        </CardFooter>
      </Card>
    </section>
  );
}
