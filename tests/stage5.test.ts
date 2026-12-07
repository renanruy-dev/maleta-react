import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { createLogger } from "../server/logger";
import { createVaultStorage } from "../server/vault";
import { handleApiRequest } from "../server/api-handler";
import {
  formatAllFilesForCopy,
  tokenizeCode,
} from "../src/ui/CodeViewer";

describe("Stage 5 — Shutdown, Syntax Highlighting, Multi-File Copy & PWA", () => {
  let rootDir: string;

  beforeEach(() => {
    rootDir = fs.mkdtempSync(path.join(os.tmpdir(), "vault-stage5-"));
  });

  afterEach(() => {
    fs.rmSync(rootDir, { recursive: true, force: true });
  });

  it("requires confirmation on POST /api/shutdown and invokes onShutdown when confirmed", async () => {
    const logger = createLogger(path.join(rootDir, "logs"));
    const vault = createVaultStorage(path.join(rootDir, "library"), logger);
    const onShutdown = vi.fn();

    const rejected = await handleApiRequest({
      method: "POST",
      url: "/api/shutdown",
      body: {},
      vault,
      logger,
      onShutdown,
    });
    expect(rejected?.status).toBe(400);
    expect(onShutdown).not.toHaveBeenCalled();

    const accepted = await handleApiRequest({
      method: "POST",
      url: "/api/shutdown",
      body: { confirm: true },
      vault,
      logger,
      onShutdown,
    });
    expect(accepted?.status).toBe(200);
    expect(accepted?.body).toEqual({ shuttingDown: true });
    expect(onShutdown).toHaveBeenCalledTimes(1);
  });

  it("formats all component files with headers in both TSX and JSX modes", () => {
    const files = {
      "Component.tsx": `export interface BoxProps { label: string }\nexport default function Box({ label }: BoxProps) { return <div>{label}</div>; }\n`,
      "styles.css": `.box { color: red; }\n`,
    };

    const tsxBundle = formatAllFilesForCopy(files, "tsx");
    expect(tsxBundle).toContain("// Arquivo: Component.tsx");
    expect(tsxBundle).toContain("interface BoxProps");
    expect(tsxBundle).toContain("// Arquivo: styles.css");

    const jsxBundle = formatAllFilesForCopy(files, "jsx");
    expect(jsxBundle).toContain("// Arquivo: Component.jsx");
    expect(jsxBundle).not.toContain("interface BoxProps");
    expect(jsxBundle).toContain("// Arquivo: styles.css");
    expect(jsxBundle).toContain(".box { color: red; }");
  });

  it("tokenizes TSX and CSS losslessly with semantic token kinds", () => {
    const tsxSource = `// comment\nimport React from "react";\nexport default function Demo() {\n  const count = 42;\n  return <Button label="ok">{count}</Button>;\n}`;
    const tsxLines = tokenizeCode(tsxSource, "tsx");
    expect(tsxLines.map((line) => line.map((t) => t.value).join("")).join("\n")).toBe(
      tsxSource
    );
    const flatTsx = tsxLines.flat();
    expect(flatTsx.some((t) => t.kind === "comment" && t.value === "// comment")).toBe(
      true
    );
    expect(flatTsx.some((t) => t.kind === "keyword" && t.value === "import")).toBe(true);
    expect(flatTsx.some((t) => t.kind === "string" && t.value === '"react"')).toBe(
      true
    );
    expect(flatTsx.some((t) => t.kind === "tag" && t.value === "<Button")).toBe(true);
    expect(flatTsx.some((t) => t.kind === "number" && t.value === "42")).toBe(true);

    const cssSource = `@media (min-width: 768px) {\n  .card { padding: 16px; color: #fff; }\n}`;
    const cssLines = tokenizeCode(cssSource, "css");
    expect(cssLines.map((line) => line.map((t) => t.value).join("")).join("\n")).toBe(
      cssSource
    );
    const flatCss = cssLines.flat();
    expect(flatCss.some((t) => t.kind === "atrule" && t.value === "@media")).toBe(true);
    expect(flatCss.some((t) => t.kind === "tag" && t.value === ".card")).toBe(true);
    expect(flatCss.some((t) => t.kind === "property" && t.value === "padding")).toBe(
      true
    );
  });

  it("provides a valid PWA manifest.webmanifest with existing icon files", () => {
    const projectRoot = path.resolve(__dirname, "..");
    const manifestPath = path.join(projectRoot, "public", "manifest.webmanifest");
    expect(fs.existsSync(manifestPath)).toBe(true);

    const manifest = JSON.parse(fs.readFileSync(manifestPath, "utf-8")) as {
      name: string;
      display: string;
      icons: Array<{ src: string }>;
    };
    expect(manifest.name).toBe("React Component Vault");
    expect(manifest.display).toBe("standalone");
    expect(manifest.icons.length).toBeGreaterThanOrEqual(2);

    for (const icon of manifest.icons) {
      const iconPath = path.join(projectRoot, "public", icon.src.replace(/^\//, ""));
      expect(fs.existsSync(iconPath)).toBe(true);
    }
  });
});
