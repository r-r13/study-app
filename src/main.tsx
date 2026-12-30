import { lazy, StrictMode, Suspense } from "react";
import { createRoot } from "react-dom/client";
import "katex/dist/katex.min.css";
import "./index.css";

// Loaded separately so the public demo never loads the sign-in or database code.
const isDemo = /^\/demo\/?$/.test(window.location.pathname);
const Page = lazy(() => (isDemo ? import("./Demo.tsx") : import("./Gate.tsx")));

createRoot(document.getElementById("root")!).render(
  <StrictMode>
    <Suspense fallback={<div className="lock-screen" />}>
      <Page />
    </Suspense>
  </StrictMode>
);
