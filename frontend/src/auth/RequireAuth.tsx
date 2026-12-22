import { Navigate, Outlet } from "react-router";
import { useIsAuthenticated } from "./token";

export function RequireAuth() {
  const isAuthenticated = useIsAuthenticated();

  if (!isAuthenticated) {
    return <Navigate to="/login" replace />;
  }

  return <Outlet />;
}
