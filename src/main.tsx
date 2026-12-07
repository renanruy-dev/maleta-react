import React from "react";
import ReactDOM from "react-dom/client";
import "./index.css";
import { App } from "./App";
import { SandboxView } from "./sandbox/SandboxView";

const pathname = window.location.pathname;
const sandboxMatch = /^\/sandbox\/([a-z0-9-]+)$/i.exec(pathname);

ReactDOM.createRoot(document.getElementById("root")!).render(
  <React.StrictMode>
    {sandboxMatch ? <SandboxView slug={sandboxMatch[1]} /> : <App />}
  </React.StrictMode>
);
