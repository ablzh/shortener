import { createBrowserRouter } from "react-router";
import { App } from "./App";
import { ForgotPassword } from "./auth/ForgotPassword";
import { Login } from "./auth/Login";
import { Register } from "./auth/Register";
import { RequireAuth } from "./auth/RequireAuth";
import { ResetPassword } from "./auth/ResetPassword";
import { legalPages } from "./lib/legal";
import { Dashboard } from "./pages/Dashboard";
import { Home } from "./pages/Home";
import { LinkAnalytics } from "./pages/LinkAnalytics";
import { NotFound } from "./pages/NotFound";
import { Preview } from "./pages/Preview";
// scaffold:imports

export const router = createBrowserRouter([
  {
    path: "/",
    element: <App />,
    children: [
      { index: true, element: <Home /> },
      { path: "login", element: <Login /> },
      { path: "register", element: <Register /> },
      { path: "forgot-password", element: <ForgotPassword /> },
      { path: "reset-password", element: <ResetPassword /> },
      { path: "preview/:slug", element: <Preview /> },
      ...legalPages.map((page) => ({
        path: page.path,
        hydrateFallbackElement: (
          <p role="status" className="py-8 text-center text-sm text-muted-foreground">
            Loading {page.label}…
          </p>
        ),
        lazy: async () => {
          const { LegalPage } = await import("./pages/LegalPage");
          return { element: <LegalPage page={page} /> };
        },
      })),
      {
        element: <RequireAuth />,
        children: [
          { path: "dashboard", element: <Dashboard /> },
          { path: "links/:id", element: <LinkAnalytics /> },
          // scaffold:routes
        ],
      },
      { path: "*", element: <NotFound /> },
    ],
  },
]);
