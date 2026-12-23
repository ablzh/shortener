import { useState } from "react";
import type { FormEvent } from "react";
import { Link, Navigate, useNavigate } from "react-router";
import { useQueryClient } from "@tanstack/react-query";
import { AlertCircleIcon, Loader2Icon, LogInIcon } from "lucide-react";
import { ApiClientError, post } from "@/api/client";
import { setToken, useIsAuthenticated } from "@/auth/token";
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

interface LoginResponse {
  token: string;
  pid: string;
  name: string;
  is_verified: boolean;
}

export function Login() {
  const navigate = useNavigate();
  const queryClient = useQueryClient();
  const isAuthenticated = useIsAuthenticated();
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [isPending, setIsPending] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [needsVerification, setNeedsVerification] = useState(false);

  if (isAuthenticated) {
    return <Navigate to="/dashboard" replace />;
  }

  async function handleSubmit(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    setError(null);
    setNeedsVerification(false);
    setIsPending(true);
    try {
      const res = await post<LoginResponse>("/api/auth/login", {
        email: email.trim(),
        password,
      });
      queryClient.clear();
      setToken(res.token);
      navigate("/dashboard", { replace: true });
    } catch (err) {
      if (err instanceof ApiClientError) {
        if (err.status === 403 && err.body?.code === "email_not_verified") {
          setNeedsVerification(true);
          setError(err.message);
        } else if (err.status === 401) {
          setError("Invalid email or password.");
        } else {
          setError(err.message);
        }
      } else {
        setError("Failed to log in.");
      }
    } finally {
      setIsPending(false);
    }
  }

  return (
    <section
      className="mx-auto w-full max-w-md py-2 sm:py-8"
      aria-labelledby="login-heading"
    >
      <Card className="shadow-sm [--card-spacing:--spacing(5)] sm:[--card-spacing:--spacing(6)]">
        <CardHeader className="gap-1.5">
          <div className="mb-1 flex size-10 items-center justify-center rounded-xl bg-primary/10 text-primary">
            <LogInIcon className="size-5" aria-hidden="true" />
          </div>
          <CardTitle className="text-2xl font-semibold tracking-tight">
            <h1 id="login-heading" className="text-2xl font-semibold">
              Log in
            </h1>
          </CardTitle>
          <CardDescription>
            Sign in to create custom slugs, set expiration limits, and inspect
            click analytics.
          </CardDescription>
        </CardHeader>

        <CardContent className="flex flex-col gap-4">
          <form
            onSubmit={handleSubmit}
            className="flex flex-col gap-4"
            method="post"
          >
            <div className="flex flex-col gap-2">
              <Label htmlFor="email">Email</Label>
              <Input
                id="email"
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
                  if (needsVerification) setNeedsVerification(false);
                }}
                className="h-10"
              />
            </div>

            <div className="flex flex-col gap-2">
              <div className="flex items-center justify-between gap-2">
                <Label htmlFor="password">Password</Label>
                <Link
                  to="/forgot-password"
                  className="inline-flex min-h-10 items-center -my-2.5 px-1 text-xs font-medium text-primary underline-offset-4 hover:underline sm:min-h-0 sm:my-0"
                >
                  Forgot password?
                </Link>
              </div>
              <Input
                id="password"
                name="password"
                type="password"
                autoComplete="current-password"
                required
                value={password}
                onChange={(e) => {
                  setPassword(e.target.value);
                  if (error) setError(null);
                }}
                className="h-10"
              />
            </div>

            {error && (
              <Alert variant="destructive">
                <AlertCircleIcon className="size-4" aria-hidden="true" />
                <AlertDescription className="flex flex-col gap-2">
                  <span>{error}</span>
                  {needsVerification && (
                    <Button
                      type="button"
                      variant="outline"
                      size="sm"
                      className="w-fit"
                      onClick={() =>
                        navigate("/register", {
                          state: { verifyEmail: email.trim() },
                        })
                      }
                    >
                      Enter verification code
                    </Button>
                  )}
                </AlertDescription>
              </Alert>
            )}

            <FormNotice>
              We use these details to sign you in and store a sign-in token
              in this browser.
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
                  Logging in…
                </>
              ) : (
                "Log in"
              )}
            </Button>
          </form>
        </CardContent>

        <CardFooter className="justify-center text-sm text-muted-foreground">
          <span className="inline-flex flex-wrap items-center justify-center gap-1">
            Don&apos;t have an account?
            <Link
              to="/register"
              className="inline-flex min-h-10 items-center -my-2 px-1 font-medium text-primary underline-offset-4 hover:underline sm:min-h-0 sm:my-0"
            >
              Sign up
            </Link>
          </span>
        </CardFooter>
      </Card>
    </section>
  );
}
