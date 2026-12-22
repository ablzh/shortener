import { useState } from "react";
import type { FormEvent } from "react";
import { Link, Navigate, useNavigate } from "react-router";
import { useQueryClient } from "@tanstack/react-query";
import {
  AlertCircleIcon,
  CheckCircle2Icon,
  Loader2Icon,
  UserPlusIcon,
} from "lucide-react";
import { ApiClientError, post } from "@/api/client";
import { setToken, useIsAuthenticated } from "@/auth/token";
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

export function Register() {
  const navigate = useNavigate();
  const queryClient = useQueryClient();
  const isAuthenticated = useIsAuthenticated();
  const [name, setName] = useState("");
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [isPending, setIsPending] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [isDone, setIsDone] = useState(false);

  if (isAuthenticated) {
    return <Navigate to="/dashboard" replace />;
  }

  async function handleSubmit(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    setError(null);
    setIsPending(true);
    try {
      await post<null>("/api/auth/register", { name, email, password });
      try {
        const res = await post<LoginResponse>("/api/auth/login", {
          email,
          password,
        });
        queryClient.clear();
        setToken(res.token);
        navigate("/dashboard", { replace: true });
        return;
      } catch {
        setIsDone(true);
      }
    } catch (err) {
      setError(
        err instanceof ApiClientError ? err.message : "Failed to register",
      );
    } finally {
      setIsPending(false);
    }
  }

  if (isDone) {
    return (
      <section
        className="mx-auto w-full max-w-md py-4 sm:py-8"
        aria-labelledby="registered-heading"
      >
        <Card className="shadow-sm [--card-spacing:--spacing(6)]">
          <CardHeader className="gap-1.5">
            <div className="mb-1 flex size-10 items-center justify-center rounded-xl bg-emerald-500/12 text-emerald-600 dark:text-emerald-400">
              <CheckCircle2Icon className="size-5" aria-hidden="true" />
            </div>
            <CardTitle>
              <h1 id="registered-heading" className="text-2xl font-semibold">
                Account ready
              </h1>
            </CardTitle>
            <CardDescription>
              If that address was available, your account has been created. You
              can log in now.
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
      className="mx-auto w-full max-w-md py-4 sm:py-8"
      aria-labelledby="register-heading"
    >
      <Card className="shadow-sm [--card-spacing:--spacing(6)]">
        <CardHeader className="gap-1.5">
          <div className="mb-1 flex size-10 items-center justify-center rounded-xl bg-primary/10 text-primary">
            <UserPlusIcon className="size-5" aria-hidden="true" />
          </div>
          <CardTitle>
            <h1 id="register-heading" className="text-2xl font-semibold">
              Create an account
            </h1>
          </CardTitle>
          <CardDescription>
            Unlock custom slugs, expiration dates, click limits, and 30-day
            analytics.
          </CardDescription>
        </CardHeader>

        <CardContent className="flex flex-col gap-4">
          <form
            onSubmit={handleSubmit}
            className="flex flex-col gap-4"
            method="post"
          >
            <div className="flex flex-col gap-2">
              <Label htmlFor="name">Name</Label>
              <Input
                id="name"
                name="name"
                type="text"
                placeholder="Ada Lovelace"
                autoComplete="name"
                minLength={2}
                required
                value={name}
                onChange={(e) => {
                  setName(e.target.value);
                  if (error) setError(null);
                }}
                className="h-10"
              />
            </div>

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
                }}
                className="h-10"
              />
            </div>

            <div className="flex flex-col gap-2">
              <Label htmlFor="password">Password</Label>
              <Input
                id="password"
                name="password"
                type="password"
                autoComplete="new-password"
                minLength={6}
                required
                aria-describedby="password-hint"
                value={password}
                onChange={(e) => {
                  setPassword(e.target.value);
                  if (error) setError(null);
                }}
                className="h-10"
              />
              <span id="password-hint" className="text-xs text-muted-foreground">
                At least 6 characters.
              </span>
            </div>

            {error && (
              <Alert variant="destructive">
                <AlertCircleIcon className="size-4" aria-hidden="true" />
                <AlertDescription>{error}</AlertDescription>
              </Alert>
            )}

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
                  Creating account…
                </>
              ) : (
                "Sign up"
              )}
            </Button>
          </form>
        </CardContent>

        <CardFooter className="justify-center text-sm text-muted-foreground">
          <span>
            Already have an account?{" "}
            <Link
              to="/login"
              className="font-medium text-primary underline-offset-4 hover:underline"
            >
              Log in
            </Link>
            .
          </span>
        </CardFooter>
      </Card>
    </section>
  );
}
