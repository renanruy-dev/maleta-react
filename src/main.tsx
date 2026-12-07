import React, { Suspense, lazy } from "react";
import ReactDOM from "react-dom/client";
import "./index.css";

const App = lazy(() => import("./App").then((m) => ({ default: m.App })));
const SandboxView = lazy(() =>
  import("./sandbox/SandboxView").then((m) => ({ default: m.SandboxView }))
);

const pathname = window.location.pathname;
const sandboxMatch = /^\/sandbox\/([a-z0-9-]+)$/i.exec(pathname);

ReactDOM.createRoot(document.getElementById("root")!).render(
  <React.StrictMode>
    <Suspense
      fallback={
        <div className="min-h-screen flex items-center justify-center text-xs text-zinc-500">
          Carregando...
        </div>
      }
    >
      {sandboxMatch ? <SandboxView slug={sandboxMatch[1]} /> : <App />}
    </Suspense>
  </React.StrictMode>
);
