import { useEffect, useState } from "react";
import type { FormEvent } from "react";
import { Link, Navigate, useLocation, useNavigate } from "react-router";
import { useQueryClient } from "@tanstack/react-query";
import {
  AlertCircleIcon,
  ArrowLeftIcon,
  CheckCircle2Icon,
  Loader2Icon,
  MailCheckIcon,
  UserPlusIcon,
} from "lucide-react";
import { ApiClientError, post } from "@/api/client";
import { setToken, useIsAuthenticated } from "@/auth/token";
import { FormNotice, TermsCheckbox } from "@/components/FormNotice";
import { TERMS_VERSION } from "@/lib/legal";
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

interface RegisterLocationState {
  verifyEmail?: string;
}

const RESEND_COOLDOWN_SECONDS = 60;

export function Register() {
  const navigate = useNavigate();
  const location = useLocation();
  const queryClient = useQueryClient();
  const isAuthenticated = useIsAuthenticated();

  const initialVerifyEmail =
    (location.state as RegisterLocationState | null)?.verifyEmail?.trim() ?? "";

  const [step, setStep] = useState<"register" | "verify">(
    initialVerifyEmail ? "verify" : "register",
  );
  const [name, setName] = useState("");
  const [email, setEmail] = useState(initialVerifyEmail);
  const [password, setPassword] = useState("");
  const [accepted, setAccepted] = useState(false);
  const [otpCode, setOtpCode] = useState("");
  const [isPending, setIsPending] = useState(false);
  const [isResending, setIsResending] = useState(false);
  const [cooldown, setCooldown] = useState(0);
  const [error, setError] = useState<string | null>(null);
  const [info, setInfo] = useState<string | null>(null);

  useEffect(() => {
    if (cooldown <= 0) return;
    const timer = window.setInterval(() => {
      setCooldown((prev) => (prev > 1 ? prev - 1 : 0));
    }, 1000);
    return () => window.clearInterval(timer);
  }, [cooldown]);

  if (isAuthenticated) {
    return <Navigate to="/dashboard" replace />;
  }

  async function handleRegisterSubmit(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    if (!accepted || isPending) return;
    setError(null);
    setInfo(null);
    setIsPending(true);
    try {
      const normalizedEmail = email.trim();
      await post<null>("/api/auth/register", {
        name: name.trim(),
        email: normalizedEmail,
        password,
        accepted_terms_version: TERMS_VERSION,
      });
      setEmail(normalizedEmail);
      setOtpCode("");
      setCooldown(RESEND_COOLDOWN_SECONDS);
      setStep("verify");
    } catch (err) {
      setError(
        err instanceof ApiClientError ? err.message : "Failed to register.",
      );
    } finally {
      setIsPending(false);
    }
  }

  async function handleVerifySubmit(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    setError(null);
    setInfo(null);
    const cleanedCode = otpCode.replace(/\D/g, "");
    if (cleanedCode.length !== 6) {
      setError("Please enter the 6-digit verification code.");
      return;
    }

    setIsPending(true);
    try {
      const res = await post<LoginResponse>("/api/auth/verify", {
        email: email.trim(),
        code: cleanedCode,
      });
      queryClient.clear();
      setToken(res.token);
      navigate("/dashboard", { replace: true });
    } catch (err) {
      setError(
        err instanceof ApiClientError
          ? err.message
          : "Could not verify code. Please try again.",
      );
    } finally {
      setIsPending(false);
    }
  }

  async function handleResendCode() {
    setError(null);
    setInfo(null);
    setIsResending(true);
    try {
      await post<null>("/api/auth/resend-verification-mail", {
        email: email.trim(),
      });
      setOtpCode("");
      setCooldown(RESEND_COOLDOWN_SECONDS);
      setInfo("A fresh 6-digit verification code has been sent to your email.");
    } catch (err) {
      setError(
        err instanceof ApiClientError
          ? err.message
          : "Could not resend verification code.",
      );
    } finally {
      setIsResending(false);
    }
  }

  if (step === "verify") {
    return (
      <section
        className="mx-auto w-full max-w-md py-2 sm:py-8"
        aria-labelledby="verify-heading"
      >
        <Card className="shadow-sm [--card-spacing:--spacing(5)] sm:[--card-spacing:--spacing(6)]">
          <CardHeader className="gap-1.5">
            <div className="mb-1 flex size-10 items-center justify-center rounded-xl bg-primary/10 text-primary">
              <MailCheckIcon className="size-5" aria-hidden="true" />
            </div>
            <CardTitle>
              <h1 id="verify-heading" className="text-2xl font-semibold">
                Confirm your email
              </h1>
            </CardTitle>
            <CardDescription>
              Enter the 6-digit code we sent to{" "}
              <span className="font-medium text-foreground">{email}</span> to
              finish creating your account.
            </CardDescription>
          </CardHeader>

          <CardContent className="flex flex-col gap-4">
            <form
              onSubmit={handleVerifySubmit}
              className="flex flex-col gap-4"
              method="post"
            >
              <div className="flex flex-col gap-2">
                <Label htmlFor="otp-code">Verification code</Label>
                <Input
                  id="otp-code"
                  name="code"
                  type="text"
                  inputMode="numeric"
                  autoComplete="one-time-code"
                  autoCorrect="off"
                  autoCapitalize="none"
                  spellCheck={false}
                  pattern="[0-9]{6}"
                  maxLength={6}
                  placeholder="000000"
                  required
                  autoFocus
                  aria-describedby="otp-hint"
                  value={otpCode}
                  onChange={(e) => {
                    const digits = e.target.value.replace(/\D/g, "").slice(0, 6);
                    setOtpCode(digits);
                    if (error) setError(null);
                  }}
                  className="h-12 text-center font-mono text-2xl tracking-[0.4em]"
                />
                <span id="otp-hint" className="text-xs text-muted-foreground">
                  The code expires in 15 minutes. Check spam if you don&apos;t
                  see it right away.
                </span>
              </div>

              {info && (
                <Alert>
                  <CheckCircle2Icon className="size-4" aria-hidden="true" />
                  <AlertDescription>{info}</AlertDescription>
                </Alert>
              )}

              {error && (
                <Alert variant="destructive">
                  <AlertCircleIcon className="size-4" aria-hidden="true" />
                  <AlertDescription>{error}</AlertDescription>
                </Alert>
              )}

              <FormNotice>
                Shortener checks the code and limits verification attempts.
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
                    Verifying…
                  </>
                ) : (
                  "Verify & continue"
                )}
              </Button>
            </form>

            <div className="flex items-center justify-between gap-2 pt-1 text-sm">
              <Button
                type="button"
                variant="ghost"
                size="sm"
                className="h-10 px-2.5 text-muted-foreground sm:h-8"
                onClick={() => {
                  setStep("register");
                  setError(null);
                  setInfo(null);
                }}
              >
                <ArrowLeftIcon className="size-4" aria-hidden="true" />
                Change email
              </Button>

              <Button
                type="button"
                variant="link"
                size="sm"
                disabled={isResending || cooldown > 0}
                onClick={handleResendCode}
                className="h-10 px-2.5 sm:h-8"
              >
                {isResending
                  ? "Sending…"
                  : cooldown > 0
                    ? `Resend code (${cooldown}s)`
                    : "Resend code"}
              </Button>
            </div>
          </CardContent>

          <CardFooter className="justify-center text-sm text-muted-foreground">
            <span className="inline-flex flex-wrap items-center justify-center gap-1">
              Already verified?
              <Link
                to="/login"
                className="inline-flex min-h-10 items-center -my-2 px-1 font-medium text-primary underline-offset-4 hover:underline sm:min-h-0 sm:my-0"
              >
                Log in
              </Link>
            </span>
          </CardFooter>
        </Card>
      </section>
    );
  }

  return (
    <section
      className="mx-auto w-full max-w-md py-2 sm:py-8"
      aria-labelledby="register-heading"
    >
      <Card className="shadow-sm [--card-spacing:--spacing(5)] sm:[--card-spacing:--spacing(6)]">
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
            We&apos;ll send a 6-digit verification code to confirm your email
            before activating your account.
          </CardDescription>
        </CardHeader>

        <CardContent className="flex flex-col gap-4">
          <form
            onSubmit={handleRegisterSubmit}
            className="flex flex-col gap-4"
            method="post"
          >
            <div className="flex flex-col gap-2">
              <Label htmlFor="name">Name or nickname</Label>
              <Input
                id="name"
                name="name"
                type="text"
                placeholder="Ada"
                autoComplete="nickname"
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

            <p className="text-xs leading-5 text-muted-foreground">
              We use your name or nickname, email and password to create and
              protect your account. Brevo sends the verification email and may
              track opens and clicks.
            </p>
            <TermsCheckbox checked={accepted} onChange={setAccepted} />

            <Button
              type="submit"
              size="lg"
              disabled={!accepted || isPending}
              className="mt-1 h-10 w-full"
            >
              {isPending ? (
                <>
                  <Loader2Icon
                    className="size-4 animate-spin"
                    aria-hidden="true"
                  />
                  Sending code…
                </>
              ) : (
                "Continue"
              )}
            </Button>
          </form>
        </CardContent>

        <CardFooter className="justify-center text-sm text-muted-foreground">
          <span className="inline-flex flex-wrap items-center justify-center gap-1">
            Already have an account?
            <Link
              to="/login"
              className="inline-flex min-h-10 items-center -my-2 px-1 font-medium text-primary underline-offset-4 hover:underline sm:min-h-0 sm:my-0"
            >
              Log in
            </Link>
          </span>
        </CardFooter>
      </Card>
    </section>
  );
}
