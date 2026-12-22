import { createBrowserRouter } from "react-router";
import { App } from "./App";
import { Login } from "./auth/Login";
import { Register } from "./auth/Register";
import { RequireAuth } from "./auth/RequireAuth";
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
