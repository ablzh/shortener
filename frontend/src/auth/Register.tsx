import { useState } from "react";
import type { FormEvent } from "react";
import { Link, Navigate, useNavigate } from "react-router";
import { useQueryClient } from "@tanstack/react-query";
import { ApiClientError, post } from "../api/client";
import { setToken, useIsAuthenticated } from "./token";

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
      <section className="card auth-card" aria-labelledby="registered-heading">
        <h1 id="registered-heading">Account ready</h1>
        <p className="muted">
          If that address was available, your account has been created. You can
          log in now.
        </p>
        <p>
          <Link to="/login" className="btn primary">
            Continue to log in
          </Link>
        </p>
      </section>
    );
  }

  return (
    <section className="card auth-card" aria-labelledby="register-heading">
      <h1 id="register-heading">Create an account</h1>
      <p className="muted">
        Unlock custom slugs, expiration dates, click limits, and 30-day
        analytics.
      </p>
      <form onSubmit={handleSubmit} className="stack" method="post">
        <div className="field">
          <label htmlFor="name">Name</label>
          <input
            id="name"
            name="name"
            type="text"
            autoComplete="name"
            minLength={2}
            required
            value={name}
            onChange={(e) => {
              setName(e.target.value);
              if (error) setError(null);
            }}
          />
        </div>
        <div className="field">
          <label htmlFor="email">Email</label>
          <input
            id="email"
            name="email"
            type="email"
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
          />
        </div>
        <div className="field">
          <label htmlFor="password">Password</label>
          <input
            id="password"
            name="password"
            type="password"
            autoComplete="new-password"
            minLength={6}
            required
            value={password}
            onChange={(e) => {
              setPassword(e.target.value);
              if (error) setError(null);
            }}
          />
        </div>
        <button type="submit" className="btn primary" disabled={isPending}>
          {isPending ? "Creating account…" : "Sign up"}
        </button>
      </form>
      {error && (
        <p role="alert" className="alert error">
          {error}
        </p>
      )}
      <p className="muted">
        Already have an account? <Link to="/login">Log in</Link>.
      </p>
    </section>
  );
}
