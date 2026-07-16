import React from "react";
import { createRoot } from "react-dom/client";
import OffScript from "./App.jsx";
import { AuthProvider } from "./features/auth/AuthProvider.jsx";

createRoot(document.getElementById("root")).render(
  <AuthProvider><OffScript /></AuthProvider>,
);
