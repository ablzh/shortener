import { Navigate, Outlet } from "react-router";
import { RealtimeProvider } from "@/realtime/RealtimeContext";
import { useIsAuthenticated } from "./token";

export function RequireAuth() {
  const isAuthenticated = useIsAuthenticated();

  if (!isAuthenticated) {
    return <Navigate to="/login" replace />;
  }

  return (
    <RealtimeProvider>
      <Outlet />
    </RealtimeProvider>
  );
}
