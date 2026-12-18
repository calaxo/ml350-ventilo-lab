import { StrictMode, Suspense } from "react";
import { createRoot } from "react-dom/client";
import { BrowserRouter, useRoutes } from "react-router-dom";
import routes from "~react-pages";

import Layout from "@layout/Layout";

import "@styles/theme.css";
import "@styles/layout.css";
import "@styles/components.css";

function AppRoutes() {
  return useRoutes(routes);
}

function App() {
  return (
    <BrowserRouter>
      <Layout>
        <Suspense fallback={<div className="page">Chargement...</div>}>
          <AppRoutes />
        </Suspense>
      </Layout>
    </BrowserRouter>
  );
}

createRoot(document.getElementById("root")).render(
  <StrictMode>
    <App />
  </StrictMode>
);
