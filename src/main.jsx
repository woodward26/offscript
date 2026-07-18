import React from "react";
import { createRoot } from "react-dom/client";
import OffScript from "./App.jsx";
import { AuthProvider } from "./features/auth/AuthProvider.jsx";
import { createDevAuthClient, createDevFetch, isDevDiagnosticsUrl } from "./dev/devAuthClient.js";

const devMode = isDevDiagnosticsUrl(window.location.href);
const devClient = devMode ? createDevAuthClient() : undefined;
const devFetch = devMode ? createDevFetch({ origin: window.location.origin }) : undefined;

createRoot(document.getElementById("root")).render(
  <AuthProvider client={devClient} fetchImpl={devFetch}>
    <OffScript devMode={devMode} fetchImpl={devFetch} />
  </AuthProvider>,
);
