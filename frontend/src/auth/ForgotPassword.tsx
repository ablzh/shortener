import { useState } from "react";
import type { FormEvent } from "react";
import { Link, Navigate } from "react-router";
import {
  AlertCircleIcon,
  CheckCircle2Icon,
  KeyRoundIcon,
  Loader2Icon,
} from "lucide-react";
import { ApiClientError, post } from "@/api/client";
import { useIsAuthenticated } from "@/auth/token";
import { FormNotice } from "@/components/FormNotice";
import { Alert, AlertDescription } from "@/components/ui/alert";
import { Button } from "@/components/ui/button";
import {
  Card,
  CardContent,
  CardDescription,
  CardFooter,
  CardHeader,
  CardTitle,
} from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";

export function ForgotPassword() {
  const isAuthenticated = useIsAuthenticated();
  const [email, setEmail] = useState("");
  const [isPending, setIsPending] = useState(false);
  const [isSent, setIsSent] = useState(false);
  const [error, setError] = useState<string | null>(null);

  if (isAuthenticated) {
    return <Navigate to="/dashboard" replace />;
  }

  async function handleSubmit(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    setError(null);
    setIsPending(true);
    try {
      await post<null>("/api/auth/forgot", { email: email.trim() });
      setIsSent(true);
    } catch (err) {
      setError(
        err instanceof ApiClientError
          ? err.message
          : "Could not send password reset email.",
      );
    } finally {
      setIsPending(false);
    }
  }

  if (isSent) {
    return (
      <section
        className="mx-auto w-full max-w-md py-2 sm:py-8"
        aria-labelledby="forgot-sent-heading"
      >
        <Card className="shadow-sm [--card-spacing:--spacing(5)] sm:[--card-spacing:--spacing(6)]">
          <CardHeader className="gap-1.5">
            <div className="mb-1 flex size-10 items-center justify-center rounded-xl bg-emerald-500/12 text-emerald-600 dark:text-emerald-400">
              <CheckCircle2Icon className="size-5" aria-hidden="true" />
            </div>
            <CardTitle>
              <h1 id="forgot-sent-heading" className="text-2xl font-semibold">
                Check your inbox
              </h1>
            </CardTitle>
            <CardDescription>
              If an account exists for{" "}
              <span className="font-medium text-foreground">{email.trim()}</span>
              , we&apos;ve sent a password reset link valid for 30 minutes.
            </CardDescription>
          </CardHeader>
          <CardContent>
            <Button asChild size="lg" className="h-10 w-full">
              <Link to="/login">Back to log in</Link>
            </Button>
          </CardContent>
        </Card>
      </section>
    );
  }

  return (
    <section
      className="mx-auto w-full max-w-md py-2 sm:py-8"
      aria-labelledby="forgot-heading"
    >
      <Card className="shadow-sm [--card-spacing:--spacing(5)] sm:[--card-spacing:--spacing(6)]">
        <CardHeader className="gap-1.5">
          <div className="mb-1 flex size-10 items-center justify-center rounded-xl bg-primary/10 text-primary">
            <KeyRoundIcon className="size-5" aria-hidden="true" />
          </div>
          <CardTitle>
            <h1 id="forgot-heading" className="text-2xl font-semibold">
              Forgot password
            </h1>
          </CardTitle>
          <CardDescription>
            Enter your account email and we&apos;ll send you a link to reset
            your password.
          </CardDescription>
        </CardHeader>

        <CardContent className="flex flex-col gap-4">
          <form
            onSubmit={handleSubmit}
            className="flex flex-col gap-4"
            method="post"
          >
            <div className="flex flex-col gap-2">
              <Label htmlFor="forgot-email">Email</Label>
              <Input
                id="forgot-email"
                name="email"
                type="email"
                placeholder="you@example.com"
                autoComplete="email"
                autoCorrect="off"
                autoCapitalize="none"
                spellCheck={false}
                required
                value={email}
                onChange={(e) => {
                  setEmail(e.target.value);
                  if (error) setError(null);
                }}
                className="h-10"
              />
            </div>

            {error && (
              <Alert variant="destructive">
                <AlertCircleIcon className="size-4" aria-hidden="true" />
                <AlertDescription>{error}</AlertDescription>
              </Alert>
            )}

            <FormNotice>
              Brevo delivers password reset emails and may track opens and clicks.
            </FormNotice>

            <Button
              type="submit"
              size="lg"
              disabled={isPending}
              className="mt-1 h-10 w-full"
            >
              {isPending ? (
                <>
                  <Loader2Icon
                    className="size-4 animate-spin"
                    aria-hidden="true"
                  />
                  Sending reset link…
                </>
              ) : (
                "Send reset link"
              )}
            </Button>
          </form>
        </CardContent>

        <CardFooter className="justify-center text-sm text-muted-foreground">
          <span className="inline-flex flex-wrap items-center justify-center gap-1">
            Remembered your password?
            <Link
              to="/login"
              className="inline-flex min-h-10 items-center -my-2 px-1 font-medium text-primary underline-offset-4 hover:underline sm:min-h-0 sm:my-0"
            >
              Back to log in
            </Link>
          </span>
        </CardFooter>
      </Card>
    </section>
  );
}
