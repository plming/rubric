import { StrictMode } from "react";
import { createRoot } from "react-dom/client";
import { createBrowserRouter, Navigate, RouterProvider } from "react-router";
import { App } from "./App.tsx";

const router = createBrowserRouter(
  [
    {
      path: "/",
      element: <Navigate to="/informatics-computer/2027/" replace />,
    },
    { path: "/informatics-computer/2027", element: <App /> },
  ],
  { basename: "/rubric/" },
);

createRoot(document.getElementById("root")!).render(
  <StrictMode>
    <RouterProvider router={router} />
  </StrictMode>,
);
