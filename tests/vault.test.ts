import { describe, it, expect, beforeEach, afterEach } from "vitest";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { createLogger } from "../server/logger";
import { createVaultStorage } from "../server/vault";

describe("Vault File-System Storage", () => {
  let rootDir: string;
  let libraryDir: string;
  let logsDir: string;

  beforeEach(() => {
    rootDir = fs.mkdtempSync(path.join(os.tmpdir(), "vault-storage-"));
    libraryDir = path.join(rootDir, "library");
    logsDir = path.join(rootDir, "logs");
    fs.mkdirSync(libraryDir, { recursive: true });
    fs.mkdirSync(logsDir, { recursive: true });
  });

  afterEach(() => {
    fs.rmSync(rootDir, { recursive: true, force: true });
  });

  it("saves and lists multi-file components with prompt and analyzed dependencies", () => {
    const logger = createLogger(logsDir);
    const vault = createVaultStorage(libraryDir, logger);

    const saved = vault.saveComponent({
      name: "Hero SaaS Dark",
      description: "Hero section com CTA duplo",
      category: "Hero",
      tags: ["dark", "landing"],
      collections: ["Projeto Alpha"],
      favorite: true,
      staticHoverOnly: false,
      defaultPreviewBg: "dark",
      prompt: "Crie uma hero section dark mode moderna com Tailwind e icone.",
      files: {
        "Component.tsx": `import { Rocket } from "lucide-react";\nexport default function Hero() { return <div className="p-8 bg-zinc-950 text-white"><Rocket /></div>; }`,
        "extra.css": `.hero-glow { opacity: 0.8; }`,
      },
    });

    expect(saved.meta.slug).toBe("hero-saas-dark");
    expect(saved.meta.dependencies).toEqual(["lucide-react"]);
    expect(saved.meta.styling).toEqual(["tailwind", "css"]);
    expect(fs.existsSync(path.join(libraryDir, "hero-saas-dark", "meta.json"))).toBe(true);
    expect(fs.existsSync(path.join(libraryDir, "hero-saas-dark", "prompt.md"))).toBe(true);

    const list = vault.listComponents();
    expect(list).toHaveLength(1);
    expect(list[0].prompt).toContain("hero section dark mode");
  });

  it("auto-hydrates a component folder dropped manually via VS Code without meta.json", () => {
    const manualDir = path.join(libraryDir, "pricing-card");
    fs.mkdirSync(manualDir, { recursive: true });
    fs.writeFileSync(
      path.join(manualDir, "PricingCard.tsx"),
      `export default function PricingCard() { return <section className="p-6 rounded-2xl">R$ 99</section>; }`,
      "utf-8"
    );

    const logger = createLogger(logsDir);
    const vault = createVaultStorage(libraryDir, logger);
    const list = vault.listComponents();

    expect(list).toHaveLength(1);
    expect(list[0].meta.slug).toBe("pricing-card");
    expect(list[0].meta.entryFile).toBe("PricingCard.tsx");
    expect(fs.existsSync(path.join(manualDir, "meta.json"))).toBe(true);
  });

  it("preserves malformed meta.json without overwriting and logs a timestamped error", () => {
    const brokenDir = path.join(libraryDir, "broken-item");
    fs.mkdirSync(brokenDir, { recursive: true });
    fs.writeFileSync(path.join(brokenDir, "meta.json"), "{ invalid json", "utf-8");
    fs.writeFileSync(
      path.join(brokenDir, "Component.tsx"),
      `export default function Broken() { return <div>Ok</div>; }`,
      "utf-8"
    );

    const logger = createLogger(logsDir);
    const vault = createVaultStorage(libraryDir, logger);
    const list = vault.listComponents();

    expect(list).toHaveLength(1);
    expect(list[0].metaWarning).toBeDefined();
    expect(fs.readFileSync(path.join(brokenDir, "meta.json"), "utf-8")).toBe("{ invalid json");
    expect(logger.readRecentErrors(5)[0]).toContain("broken-item");
  });

  it("searches across metadata, code files, and prompt text reporting match locations", () => {
    const logger = createLogger(logsDir);
    const vault = createVaultStorage(libraryDir, logger);

    vault.saveComponent({
      name: "Glass Button",
      description: "Botao translúcido",
      category: "Botões",
      tags: ["ui"],
      collections: [],
      prompt: "Crie um botão com efeito glassmorphism intenso e borda sutil.",
      files: {
        "Component.tsx": `export default function GlassButton() { return <button className="backdrop-blur-xl">Enviar</button>; }`,
      },
    });

    const byCode = vault.searchComponents("backdrop-blur-xl");
    expect(byCode).toHaveLength(1);
    expect(byCode[0].matchedIn).toContain("code");

    const byPrompt = vault.searchComponents("glassmorphism intenso");
    expect(byPrompt).toHaveLength(1);
    expect(byPrompt[0].matchedIn).toContain("prompt");
  });

  it("removes orphaned auxiliary files and clears previewFile on multi-file edit", () => {
    const logger = createLogger(logsDir);
    const vault = createVaultStorage(libraryDir, logger);

    vault.saveComponent({
      name: "Multi Card",
      category: "Cards",
      prompt: "Prompt original",
      files: {
        "Component.tsx": `export default function MultiCard() { return <div />; }`,
        "Preview.tsx": `import Component from "./Component"; export default function Preview() { return <Component />; }`,
        "extra.css": `.card { color: red; }`,
      },
    });

    const slugDir = path.join(libraryDir, "multi-card");
    expect(fs.existsSync(path.join(slugDir, "extra.css"))).toBe(true);
    expect(fs.existsSync(path.join(slugDir, "Preview.tsx"))).toBe(true);

    const updated = vault.saveComponent({
      slug: "multi-card",
      name: "Multi Card Updated",
      category: "Cards",
      entryFile: "Main.tsx",
      previewFile: "",
      prompt: "Prompt atualizado",
      files: {
        "Main.tsx": `export default function MultiCardUpdated() { return <section />; }`,
      },
    });

    expect(updated.meta.entryFile).toBe("Main.tsx");
    expect(updated.meta.previewFile).toBeUndefined();
    expect(Object.keys(updated.files)).toEqual(["Main.tsx"]);
    expect(fs.existsSync(path.join(slugDir, "Component.tsx"))).toBe(false);
    expect(fs.existsSync(path.join(slugDir, "Preview.tsx"))).toBe(false);
    expect(fs.existsSync(path.join(slugDir, "extra.css"))).toBe(false);
    expect(fs.existsSync(path.join(slugDir, "meta.json"))).toBe(true);
    expect(fs.existsSync(path.join(slugDir, "prompt.md"))).toBe(true);
  });

  it("toggles favorite state without altering code files and deletes component folder", () => {
    const logger = createLogger(logsDir);
    const vault = createVaultStorage(libraryDir, logger);

    vault.saveComponent({
      name: "Fav Box",
      category: "Cards",
      favorite: false,
      files: {
        "Component.tsx": `export default function FavBox() { return <div>Fav</div>; }`,
      },
    });

    const toggledOn = vault.toggleFavorite("fav-box");
    expect(toggledOn?.meta.favorite).toBe(true);
    expect(toggledOn?.files["Component.tsx"]).toContain("Fav");

    const toggledOff = vault.toggleFavorite("fav-box", false);
    expect(toggledOff?.meta.favorite).toBe(false);

    expect(vault.toggleFavorite("missing-slug")).toBeNull();
    expect(vault.deleteComponent("fav-box")).toBe(true);
    expect(vault.deleteComponent("fav-box")).toBe(false);
    expect(fs.existsSync(path.join(libraryDir, "fav-box"))).toBe(false);
  });
});
