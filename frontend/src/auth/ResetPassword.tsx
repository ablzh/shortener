import { useState } from "react";
import type { FormEvent } from "react";
import { Link, useSearchParams } from "react-router";
import {
  AlertCircleIcon,
  CheckCircle2Icon,
  KeyRoundIcon,
  Loader2Icon,
} from "lucide-react";
import { ApiClientError, post } from "@/api/client";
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

export function ResetPassword() {
  const [searchParams] = useSearchParams();
  const queryToken = searchParams.get("token")?.trim() ?? "";
  const hashToken =
    typeof window !== "undefined" ? window.location.hash.replace(/^#/, "").trim() : "";
  const token = queryToken || hashToken;

  const [password, setPassword] = useState("");
  const [confirmPassword, setConfirmPassword] = useState("");
  const [isPending, setIsPending] = useState(false);
  const [isDone, setIsDone] = useState(false);
  const [error, setError] = useState<string | null>(null);

  if (!token) {
    return (
      <section
        className="mx-auto w-full max-w-md py-2 sm:py-8"
        aria-labelledby="reset-missing-heading"
      >
        <Card className="shadow-sm [--card-spacing:--spacing(5)] sm:[--card-spacing:--spacing(6)]">
          <CardHeader className="gap-1.5">
            <CardTitle>
              <h1 id="reset-missing-heading" className="text-2xl font-semibold">
                Invalid reset link
              </h1>
            </CardTitle>
            <CardDescription>
              This password reset link is missing a token. Request a fresh link
              to continue.
            </CardDescription>
          </CardHeader>
          <CardContent>
            <Button asChild size="lg" className="h-10 w-full">
              <Link to="/forgot-password">Request a new reset link</Link>
            </Button>
          </CardContent>
        </Card>
      </section>
    );
  }

  async function handleSubmit(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    setError(null);

    if (password.length < 6) {
      setError("Password must be at least 6 characters.");
      return;
    }
    if (password !== confirmPassword) {
      setError("Passwords do not match.");
      return;
    }

    setIsPending(true);
    try {
      await post<null>("/api/auth/reset", { token, password });
      setIsDone(true);
    } catch (err) {
      setError(
        err instanceof ApiClientError
          ? err.message
          : "Could not reset password.",
      );
    } finally {
      setIsPending(false);
    }
  }

  if (isDone) {
    return (
      <section
        className="mx-auto w-full max-w-md py-2 sm:py-8"
        aria-labelledby="reset-done-heading"
      >
        <Card className="shadow-sm [--card-spacing:--spacing(5)] sm:[--card-spacing:--spacing(6)]">
          <CardHeader className="gap-1.5">
            <div className="mb-1 flex size-10 items-center justify-center rounded-xl bg-emerald-500/12 text-emerald-600 dark:text-emerald-400">
              <CheckCircle2Icon className="size-5" aria-hidden="true" />
            </div>
            <CardTitle>
              <h1 id="reset-done-heading" className="text-2xl font-semibold">
                Password updated
              </h1>
            </CardTitle>
            <CardDescription>
              Your password has been reset. You can now log in with your new
              password.
            </CardDescription>
          </CardHeader>
          <CardContent>
            <Button asChild size="lg" className="h-10 w-full">
              <Link to="/login">Continue to log in</Link>
            </Button>
          </CardContent>
        </Card>
      </section>
    );
  }

  return (
    <section
      className="mx-auto w-full max-w-md py-2 sm:py-8"
      aria-labelledby="reset-heading"
    >
      <Card className="shadow-sm [--card-spacing:--spacing(5)] sm:[--card-spacing:--spacing(6)]">
        <CardHeader className="gap-1.5">
          <div className="mb-1 flex size-10 items-center justify-center rounded-xl bg-primary/10 text-primary">
            <KeyRoundIcon className="size-5" aria-hidden="true" />
          </div>
          <CardTitle>
            <h1 id="reset-heading" className="text-2xl font-semibold">
              Set a new password
            </h1>
          </CardTitle>
          <CardDescription>
            Choose a new password for your account.
          </CardDescription>
        </CardHeader>

        <CardContent className="flex flex-col gap-4">
          <form
            onSubmit={handleSubmit}
            className="flex flex-col gap-4"
            method="post"
          >
            <div className="flex flex-col gap-2">
              <Label htmlFor="new-password">New password</Label>
              <Input
                id="new-password"
                name="password"
                type="password"
                autoComplete="new-password"
                minLength={6}
                required
                aria-describedby="reset-password-hint"
                value={password}
                onChange={(e) => {
                  setPassword(e.target.value);
                  if (error) setError(null);
                }}
                className="h-10"
              />
              <span
                id="reset-password-hint"
                className="text-xs text-muted-foreground"
              >
                At least 6 characters.
              </span>
            </div>

            <div className="flex flex-col gap-2">
              <Label htmlFor="confirm-password">Confirm new password</Label>
              <Input
                id="confirm-password"
                name="confirm_password"
                type="password"
                autoComplete="new-password"
                minLength={6}
                required
                value={confirmPassword}
                onChange={(e) => {
                  setConfirmPassword(e.target.value);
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
              Shortener saves a hash of your new password to protect your account.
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
                  Updating password…
                </>
              ) : (
                "Update password"
              )}
            </Button>
          </form>
        </CardContent>

        <CardFooter className="justify-center text-sm text-muted-foreground">
          <span className="inline-flex flex-wrap items-center justify-center gap-1">
            Need a fresh link?
            <Link
              to="/forgot-password"
              className="inline-flex min-h-10 items-center -my-2 px-1 font-medium text-primary underline-offset-4 hover:underline sm:min-h-0 sm:my-0"
            >
              Request another reset email
            </Link>
          </span>
        </CardFooter>
      </Card>
    </section>
  );
}
