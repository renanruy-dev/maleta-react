import { describe, expect, it } from "vitest";
import {
  hashScope,
  isCssModuleFile,
  isPlainCssFile,
  isTailwindCssBlock,
  prepareTailwindCssForBrowser,
  transformCssModule,
} from "../src/sandbox/css-modules";
import { sandboxCn, sortCx } from "../src/lib/utils";
import {
  buildExternalImportUrl,
  bundleComponentGraph,
  isLocalPackage,
  resolveRelativeFile,
  rewriteModuleSpecifiers,
} from "../src/sandbox/runtime-bundler";

describe("css-modules transformer", () => {
  it("identifies css module vs plain css files", () => {
    expect(isCssModuleFile("Card.module.css")).toBe(true);
    expect(isCssModuleFile("nested/Card.module.css")).toBe(true);
    expect(isCssModuleFile("theme.css")).toBe(false);
    expect(isPlainCssFile("theme.css")).toBe(true);
    expect(isPlainCssFile("Card.module.css")).toBe(false);
  });

  it("scopes class selectors deterministically while preserving keyframes, decimals, attributes, and :global", () => {
    const css = `
      /* .commented-out should not be scoped */
      .card, .card:hover .title {
        padding: 1.5rem;
        transition: all 0.5s ease;
        background: rgba(0, 0, 0, 0.4) url("bg.png");
      }
      .btn-primary[data-state="active.ok"] {
        color: #fff;
      }
      :global(.dark) .badge {
        opacity: 0.9;
      }
      @media (min-width: 768px) {
        .card {
          display: grid;
        }
      }
      @keyframes pulseGlow {
        0% { opacity: 0.4; }
        100% { opacity: 1; }
      }
    `;

    const expectedHash = hashScope("Card.module.css:test-scope");
    const result = transformCssModule(css, "Card.module.css", "test-scope");

    expect(result.classes).toEqual({
      card: `Card_card__${expectedHash}`,
      title: `Card_title__${expectedHash}`,
      "btn-primary": `Card_btn-primary__${expectedHash}`,
      badge: `Card_badge__${expectedHash}`,
    });

    expect(result.css).toContain(`.Card_card__${expectedHash}`);
    expect(result.css).toContain(`.Card_card__${expectedHash}:hover .Card_title__${expectedHash}`);
    expect(result.css).toContain(`.Card_btn-primary__${expectedHash}[data-state="active.ok"]`);
    expect(result.css).toContain(`.dark .Card_badge__${expectedHash}`);
    expect(result.css).toContain("0.5s ease");
    expect(result.css).toContain('rgba(0, 0, 0, 0.4) url("bg.png")');
    expect(result.css).toContain("@keyframes pulseGlow");
    expect(result.css).toContain("0% { opacity: 0.4; }");
    expect(result.css).toContain("/* .commented-out should not be scoped */");
  });
});

describe("runtime-bundler pure graph compiler", () => {
  it("resolves relative files across extensions and index files", () => {
    const files = {
      "Preview.tsx": "",
      "Component.tsx": "",
      "useHook.ts": "",
      "parts/Badge.tsx": "",
      "utils/index.ts": "",
      "Card.module.css": "",
    };

    expect(resolveRelativeFile("Preview.tsx", "./Component", files)).toBe("Component.tsx");
    expect(resolveRelativeFile("Component.tsx", "./useHook", files)).toBe("useHook.ts");
    expect(resolveRelativeFile("Component.tsx", "./parts/Badge", files)).toBe("parts/Badge.tsx");
    expect(resolveRelativeFile("parts/Badge.tsx", "../utils", files)).toBe("utils/index.ts");
    expect(resolveRelativeFile("Component.tsx", "./Card.module.css", files)).toBe("Card.module.css");

    expect(() => resolveRelativeFile("Component.tsx", "./MissingFile", files)).toThrow(
      /Arquivo relativo não encontrado/
    );
  });

  it("rewrites only real import/export/dynamic-import specifiers and ignores strings/comments", () => {
    const code = `
      import React from "react";
      import { motion } from 'framer-motion';
      import "./theme.css";
      export { helper } from "./data";
      export * as ns from "../shared";
      const msg = 'import fake from "should-not-change"';
      // import commented from "should-not-change"
      const lazyMod = () => import("canvas-confetti");
    `;

    const rewritten = rewriteModuleSpecifiers(code, (spec) => `mapped:${spec}`);

    expect(rewritten).toContain('import React from "mapped:react"');
    expect(rewritten).toContain("import { motion } from 'mapped:framer-motion'");
    expect(rewritten).toContain('import "mapped:./theme.css"');
    expect(rewritten).toContain('export { helper } from "mapped:./data"');
    expect(rewritten).toContain('export * as ns from "mapped:../shared"');
    expect(rewritten).toContain('import("mapped:canvas-confetti")');
    expect(rewritten).toContain(`const msg = 'import fake from "should-not-change"'`);
    expect(rewritten).toContain('// import commented from "should-not-change"');
  });

  it("compiles multi-file graph in topological order with CSS Modules, plain CSS, local shims, and external esm.sh imports", () => {
    const files: Record<string, string> = {
      "Preview.tsx": `
        import Component from "./Component";
        export default function Preview() {
          return <Component title="Demo" />;
        }
      `,
      "Component.tsx": `
        import type { MetricItem } from "./data";
        import { DEFAULT_METRIC } from "./data";
        import { useCounter } from "./useHook";
        import { MetricBadge } from "./parts/Badge";
        import styles from "./Card.module.css";
        import "./theme.css";
        import { Sparkles } from "lucide-react";
        import { motion } from "framer-motion";
        import { cn } from "@/lib/utils";
        import { cva } from "class-variance-authority";
        import confetti from "canvas-confetti";

        const badge = cva("px-2 py-1");
        export default function Component({ title }: { title: string }) {
          const count = useCounter(DEFAULT_METRIC.value);
          const item: MetricItem = { label: title, value: count };
          return (
            <motion.div className={cn(styles.card, badge())}>
              <Sparkles />
              <MetricBadge label={item.label} value={item.value} />
              <button onClick={() => confetti()}>Go</button>
            </motion.div>
          );
        }
      `,
      "parts/Badge.tsx": `
        import { format } from "date-fns/format";
        export function MetricBadge({ label, value }: { label: string; value: number }) {
          return <span>{label}: {value} ({format(new Date(), "yyyy")})</span>;
        }
      `,
      "useHook.ts": `
        import { useState } from "react";
        export function useCounter(initial: number): number {
          const [value] = useState(initial);
          return value;
        }
      `,
      "data.ts": `
        export interface MetricItem { label: string; value: number; }
        export const DEFAULT_METRIC: MetricItem = { label: "MRR", value: 42 };
      `,
      "Card.module.css": `
        .card { border-radius: 12px; }
        .card-header { font-weight: 600; }
      `,
      "theme.css": `:root { --accent: #6366f1; }`,
      "extra.css": `.extra-rule { display: block; }`,
    };

    const visitOrder: string[] = [];
    const result = bundleComponentGraph({
      files,
      entryFile: "Preview.tsx",
      resolveVirtualFileUrl: (fileName) => {
        visitOrder.push(fileName);
        return `blob:virtual/${fileName}`;
      },
      resolveLocalPackageUrl: (specifier) => `blob:local/${specifier}`,
    });

    // Dependencies compiled before dependents (post-order)
    expect(visitOrder.indexOf("data.ts")).toBeLessThan(visitOrder.indexOf("Component.tsx"));
    expect(visitOrder.indexOf("useHook.ts")).toBeLessThan(visitOrder.indexOf("Component.tsx"));
    expect(visitOrder.indexOf("parts/Badge.tsx")).toBeLessThan(visitOrder.indexOf("Component.tsx"));
    expect(visitOrder.indexOf("Card.module.css")).toBeLessThan(visitOrder.indexOf("Component.tsx"));
    expect(visitOrder.indexOf("Component.tsx")).toBeLessThan(visitOrder.indexOf("Preview.tsx"));

    // Automatic JSX runtime rewritten locally even when React wasn't explicitly imported
    expect(result.modules["Preview.tsx"]).toContain("blob:local/react/jsx-runtime");
    expect(result.modules["Preview.tsx"]).toContain("blob:virtual/Component.tsx");

    // Local packages resolved offline
    expect(isLocalPackage("lucide-react")).toBe(true);
    expect(isLocalPackage("framer-motion")).toBe(true);
    expect(isLocalPackage("@/lib/utils")).toBe(true);
    expect(result.localPackages).toContain("lucide-react");
    expect(result.localPackages).toContain("framer-motion");
    expect(result.localPackages).toContain("@/lib/utils");
    expect(result.localPackages).toContain("react/jsx-runtime");

    // External packages rewritten to esm.sh with external=react,react-dom
    expect(buildExternalImportUrl("canvas-confetti")).toBe(
      "https://esm.sh/canvas-confetti?external=react,react-dom"
    );
    expect(result.externalPackages).toEqual({
      "class-variance-authority":
        "https://esm.sh/class-variance-authority?external=react,react-dom",
      "canvas-confetti": "https://esm.sh/canvas-confetti?external=react,react-dom",
      "date-fns/format": "https://esm.sh/date-fns/format?external=react,react-dom",
    });
    expect(result.importMap.imports).toEqual(result.externalPackages);
    expect(result.modules["Component.tsx"]).toContain(
      "https://esm.sh/class-variance-authority?external=react,react-dom"
    );

    // CSS Modules generated default + valid JS named exports (skipping hyphenated keys)
    expect(result.modules["Card.module.css"]).toContain("export default classes;");
    expect(result.modules["Card.module.css"]).toContain("export const card =");
    expect(result.modules["Card.module.css"]).not.toContain("export const card-header");

    // Styles include module CSS, imported plain CSS, and standalone plain CSS
    expect(result.styles.map((s) => s.fileName)).toEqual([
      "Card.module.css",
      "theme.css",
      "extra.css",
    ]);
  });

  it("detects circular dependencies cleanly", () => {
    const files = {
      "A.tsx": `import B from "./B"; export default function A() { return <B />; }`,
      "B.tsx": `import A from "./A"; export default function B() { return <A />; }`,
    };

    expect(() =>
      bundleComponentGraph({
        files,
        entryFile: "A.tsx",
      })
    ).toThrow(/Importação circular detectada: A\.tsx -> B\.tsx -> A\.tsx/);
  });

  it("maps common cn/cx utility aliases locally without external esm.sh fallback", () => {
    const aliases = ["@/utils/cx", "@/utils/cn", "@/lib/cn", "~/lib/utils", "~/utils/cx"];
    for (const alias of aliases) {
      expect(isLocalPackage(alias)).toBe(true);
    }

    const result = bundleComponentGraph({
      files: {
        "Component.tsx": `
          import { cx } from "@/utils/cx";
          import { cn } from "~/lib/utils";
          export default function Demo() {
            return <div className={cx("p-2", cn("text-sm"))}>OK</div>;
          }
        `,
      },
      entryFile: "Component.tsx",
      resolveLocalPackageUrl: (spec) => `blob:local/${spec}`,
    });

    expect(result.localPackages).toContain("@/utils/cx");
    expect(result.localPackages).toContain("~/lib/utils");
    expect(result.externalPackages).toEqual({});
    expect(result.modules["Component.tsx"]).toContain("blob:local/@/utils/cx");
    expect(result.modules["Component.tsx"]).toContain("blob:local/~/lib/utils");
  });

  it("preserves color + custom font-size classes with sandboxCn and prepares Tailwind @theme blocks", () => {
    expect(sandboxCn("text-quaternary", "text-md font-semibold")).toBe(
      "text-quaternary text-md font-semibold"
    );
    expect(sandboxCn("text-quaternary", "text-display-xs font-semibold")).toBe(
      "text-quaternary text-display-xs font-semibold"
    );
    expect(sortCx({ root: "flex" })).toEqual({ root: "flex" });

    const rawTheme = `
      @import "tailwindcss";
      @import "./theme.css";
      @plugin "tailwindcss-animate";
      @theme {
        --text-md: 1rem;
        --color-bg-tertiary: #f5f5f5;
      }
    `;
    expect(isTailwindCssBlock(rawTheme)).toBe(true);
    expect(isTailwindCssBlock(".card { color: red; }")).toBe(false);

    const prepared = prepareTailwindCssForBrowser(rawTheme);
    expect(prepared).toContain('@import "tailwindcss";');
    expect(prepared).not.toContain('@import "./theme.css"');
    expect(prepared).not.toContain("@plugin");
    expect(prepared).toContain("--text-md: 1rem;");
  });
});
