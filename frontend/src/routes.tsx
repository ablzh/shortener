import { createBrowserRouter } from "react-router";
import { App } from "./App";
import { ForgotPassword } from "./auth/ForgotPassword";
import { Login } from "./auth/Login";
import { Register } from "./auth/Register";
import { RequireAuth } from "./auth/RequireAuth";
import { ResetPassword } from "./auth/ResetPassword";
import { Dashboard } from "./pages/Dashboard";
import { Home } from "./pages/Home";
import { LinkAnalytics } from "./pages/LinkAnalytics";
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
      {
        element: <RequireAuth />,
        children: [
          { path: "dashboard", element: <Dashboard /> },
          { path: "links/:id", element: <LinkAnalytics /> },
          // scaffold:routes
        ],
      },
    ],
  },
]);
