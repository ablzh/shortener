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

export function Login() {
  const navigate = useNavigate();
  const queryClient = useQueryClient();
  const isAuthenticated = useIsAuthenticated();
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [isPending, setIsPending] = useState(false);
  const [error, setError] = useState<string | null>(null);

  if (isAuthenticated) {
    return <Navigate to="/dashboard" replace />;
  }

  async function handleSubmit(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    setError(null);
    setIsPending(true);
    try {
      const res = await post<LoginResponse>("/api/auth/login", {
        email,
        password,
      });
      queryClient.clear();
      setToken(res.token);
      navigate("/dashboard", { replace: true });
    } catch (err) {
      setError(
        err instanceof ApiClientError
          ? err.status === 401
            ? "Invalid email or password."
            : err.message
          : "Failed to log in.",
      );
    } finally {
      setIsPending(false);
    }
  }

  return (
    <section className="card auth-card" aria-labelledby="login-heading">
      <h1 id="login-heading">Log in</h1>
      <p className="muted">
        Sign in to create custom slugs, set expiration limits, and inspect click
        analytics.
      </p>
      <form onSubmit={handleSubmit} className="stack" method="post">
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
            autoComplete="current-password"
            required
            value={password}
            onChange={(e) => {
              setPassword(e.target.value);
              if (error) setError(null);
            }}
          />
        </div>
        <button type="submit" className="btn primary" disabled={isPending}>
          {isPending ? "Logging in…" : "Log in"}
        </button>
      </form>
      {error && (
        <p role="alert" className="alert error">
          {error}
        </p>
      )}
      <p className="muted">
        Don&apos;t have an account? <Link to="/register">Sign up</Link>.
      </p>
    </section>
  );
}
