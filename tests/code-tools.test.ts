import { describe, it, expect } from "vitest";
import {
  convertTsxToJsx,
  analyzeComponentFiles,
  buildInstallCommand,
} from "../src/lib/code-tools";

describe("Code Tools (TSX -> JSX & Dependency Analyzer)", () => {
  it("strips TypeScript interfaces and prop annotations while keeping JSX intact", () => {
    const tsx = `import React, { useState } from "react";

export interface BadgeProps {
  label: string;
  count?: number;
}

export function Badge({ label, count = 0 }: BadgeProps): React.ReactElement {
  const [active, setActive] = useState<boolean>(false);
  return (
    <button onClick={() => setActive(!active)} className="px-3 py-1 rounded">
      {label} ({count})
    </button>
  );
}
`;

    const jsx = convertTsxToJsx(tsx);

    expect(jsx).not.toContain("interface BadgeProps");
    expect(jsx).not.toContain(": BadgeProps");
    expect(jsx).not.toContain("<boolean>");
    expect(jsx).toContain('<button onClick={() => setActive(!active)} className="px-3 py-1 rounded">');
    expect(jsx).toContain("export function Badge({ label, count = 0 })");
  });

  it("detects external npm packages and styling types across multi-file components", () => {
    const files: Record<string, string> = {
      "Component.tsx": `
        import React from "react";
        import { Sparkles } from "lucide-react";
        import { motion } from "framer-motion";
        import { cn } from "@/lib/utils";
        import { helper } from "./helper";
        import styles from "./Card.module.css";
        export default function Card() {
          return <motion.div className={cn("p-4 bg-zinc-900 rounded-xl", styles.card)}><Sparkles /></motion.div>;
        }
      `,
      "helper.ts": `import clsx from "clsx"; export const helper = clsx;`,
      "Card.module.css": `.card { border: 1px solid rgba(255,255,255,0.1); }`,
      "extra.css": `.glow { box-shadow: 0 0 20px cyan; }`,
    };

    const analysis = analyzeComponentFiles(files);

    expect(analysis.dependencies).toEqual(["clsx", "framer-motion", "lucide-react"]);
    expect(analysis.styling).toEqual(["tailwind", "css", "css-modules"]);
    expect(buildInstallCommand(analysis.dependencies)).toBe("npm install clsx framer-motion lucide-react");
  });
});
