import { afterEach, beforeEach, describe, expect, it } from "vitest";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { createLogger } from "../server/logger";
import { createVaultStorage } from "../server/vault";
import { handleApiRequest } from "../server/api-handler";
import {
  computeCatalogFacets,
  filterAndSortCatalog,
} from "../src/lib/catalog-filters";

describe("Taxonomies CRUD & Combined Catalog Filters", () => {
  let rootDir: string;
  let libraryDir: string;
  let logsDir: string;

  beforeEach(() => {
    rootDir = fs.mkdtempSync(path.join(os.tmpdir(), "vault-tax-"));
    libraryDir = path.join(rootDir, "library");
    logsDir = path.join(rootDir, "logs");
    fs.mkdirSync(libraryDir, { recursive: true });
    fs.mkdirSync(logsDir, { recursive: true });
  });

  afterEach(() => {
    fs.rmSync(rootDir, { recursive: true, force: true });
  });

  it("creates, renames, and removes categories and collections via PUT /api/taxonomies updating linked components", async () => {
    const logger = createLogger(logsDir);
    const vault = createVaultStorage(libraryDir, logger);

    vault.saveComponent({
      name: "Pricing Tier",
      category: "Pricing",
      collections: ["Projeto A", "Sistema UI"],
      files: { "Component.tsx": "export default function Pricing() { return <div />; }" },
    });

    // Broken meta.json must be preserved untouched during taxonomy rename/remove
    const brokenDir = path.join(libraryDir, "broken-item");
    fs.mkdirSync(brokenDir, { recursive: true });
    fs.writeFileSync(path.join(brokenDir, "meta.json"), "{ bad", "utf-8");
    fs.writeFileSync(
      path.join(brokenDir, "Component.tsx"),
      "export default function Broken() { return <div />; }",
      "utf-8"
    );

    // Add empty category & collection
    const addCat = await handleApiRequest({
      method: "PUT",
      url: "/api/taxonomies",
      body: { action: "add", kind: "category", name: "Modais" },
      vault,
      logger,
    });
    expect(addCat?.status).toBe(200);
    expect((addCat?.body as { taxonomies: { categories: string[] } }).taxonomies.categories).toContain("Modais");

    const addCol = await handleApiRequest({
      method: "PUT",
      url: "/api/taxonomies",
      body: { action: "add", kind: "collection", name: "Cliente Z" },
      vault,
      logger,
    });
    expect(addCol?.status).toBe(200);
    expect((addCol?.body as { taxonomies: { collections: string[] } }).taxonomies.collections).toContain("Cliente Z");

    // Rename category "Pricing" -> "Planos"
    const renameCat = await handleApiRequest({
      method: "PUT",
      url: "/api/taxonomies",
      body: { action: "rename", kind: "category", from: "Pricing", to: "Planos" },
      vault,
      logger,
    });
    expect(renameCat?.status).toBe(200);
    expect(vault.getComponent("pricing-tier")?.meta.category).toBe("Planos");
    expect(vault.getTaxonomies().categories).not.toContain("Pricing");
    expect(vault.getTaxonomies().categories).toContain("Planos");

    // Rename collection "Projeto A" -> "Projeto Alpha"
    const renameCol = await handleApiRequest({
      method: "PUT",
      url: "/api/taxonomies",
      body: {
        action: "rename",
        kind: "collection",
        from: "Projeto A",
        to: "Projeto Alpha",
      },
      vault,
      logger,
    });
    expect(renameCol?.status).toBe(200);
    expect(vault.getComponent("pricing-tier")?.meta.collections).toEqual([
      "Projeto Alpha",
      "Sistema UI",
    ]);

    // Remove category "Planos" -> moves linked components to "Geral"
    const removeCat = await handleApiRequest({
      method: "PUT",
      url: "/api/taxonomies",
      body: { action: "remove", kind: "category", name: "Planos" },
      vault,
      logger,
    });
    expect(removeCat?.status).toBe(200);
    expect(vault.getComponent("pricing-tier")?.meta.category).toBe("Geral");
    expect(vault.getTaxonomies().categories).not.toContain("Planos");

    // Remove collection "Projeto Alpha"
    const removeCol = await handleApiRequest({
      method: "PUT",
      url: "/api/taxonomies",
      body: { action: "remove", kind: "collection", name: "Projeto Alpha" },
      vault,
      logger,
    });
    expect(removeCol?.status).toBe(200);
    expect(vault.getComponent("pricing-tier")?.meta.collections).toEqual(["Sistema UI"]);

    // Verify broken meta.json remained intact
    expect(fs.readFileSync(path.join(brokenDir, "meta.json"), "utf-8")).toBe("{ bad");
  });

  it("filters by combined Category + Collection + Stack + Tag + Text Search and sorts accurately", () => {
    const logger = createLogger(logsDir);
    const vault = createVaultStorage(libraryDir, logger);

    const recA = vault.saveComponent({
      name: "Zeta Hero",
      category: "Hero",
      tags: ["landing", "dark"],
      collections: ["SaaS"],
      favorite: false,
      files: {
        "Component.tsx":
          'import { motion } from "framer-motion"; export default function Zeta() { return <motion.div className="p-8 bg-zinc-950">Zeta</motion.div>; }',
      },
    });

    const recB = vault.saveComponent({
      name: "Alpha Hero",
      category: "Hero",
      tags: ["landing", "animado"],
      collections: ["SaaS"],
      favorite: true,
      files: {
        "Component.tsx":
          'import { motion } from "framer-motion"; export default function Alpha() { return <motion.div className="p-6 bg-indigo-500">Alpha</motion.div>; }',
      },
    });

    const recC = vault.saveComponent({
      name: "Beta Card",
      category: "Cards",
      tags: ["landing"],
      collections: ["Admin"],
      favorite: true,
      files: {
        "Component.tsx":
          'import styles from "./Card.module.css"; export default function Beta() { return <div className={styles.box}>Beta</div>; }',
        "Card.module.css": ".box { padding: 12px; }",
      },
    });

    // Adjust updatedAt manually to test deterministic "recent" ordering
    const updateTimestamp = (slug: string, iso: string) => {
      const metaPath = path.join(libraryDir, slug, "meta.json");
      const meta = JSON.parse(fs.readFileSync(metaPath, "utf-8")) as { updatedAt: string };
      meta.updatedAt = iso;
      fs.writeFileSync(metaPath, JSON.stringify(meta, null, 2), "utf-8");
    };
    updateTimestamp(recA.meta.slug, "2026-12-07T10:00:00.000Z");
    updateTimestamp(recB.meta.slug, "2026-12-07T12:00:00.000Z");
    updateTimestamp(recC.meta.slug, "2026-12-07T11:00:00.000Z");

    const all = vault.searchComponents("");
    const facets = computeCatalogFacets(all);

    expect(facets.categoryCounts).toEqual({ Hero: 2, Cards: 1 });
    expect(facets.collectionCounts).toEqual({ SaaS: 2, Admin: 1 });
    expect(facets.stackOptions.map((s) => `${s.key}:${s.count}`)).toEqual([
      "tailwind:2",
      "css-modules:1",
      "framer-motion:2",
    ]);
    expect(facets.tagOptions[0]).toEqual({ tag: "landing", count: 3 });

    // Combined text search + Category + Collection + Stack(dependency) + Tag
    const searchResults = vault.searchComponents("motion.div");
    const combined = filterAndSortCatalog(searchResults, {
      onlyFavorites: true,
      category: "Hero",
      collection: "SaaS",
      stack: "framer-motion",
      tag: "animado",
      sortBy: "recent",
    });
    expect(combined.map((r) => r.component.meta.name)).toEqual(["Alpha Hero"]);

    // Sort by name A-Z
    const byName = filterAndSortCatalog(all, {
      onlyFavorites: false,
      category: null,
      collection: null,
      stack: null,
      tag: null,
      sortBy: "name",
    });
    expect(byName.map((r) => r.component.meta.name)).toEqual([
      "Alpha Hero",
      "Beta Card",
      "Zeta Hero",
    ]);

    // Sort favorites first (then recent)
    const byFavorites = filterAndSortCatalog(all, {
      onlyFavorites: false,
      category: null,
      collection: null,
      stack: null,
      tag: null,
      sortBy: "favorites",
    });
    expect(byFavorites.map((r) => r.component.meta.name)).toEqual([
      "Alpha Hero",
      "Beta Card",
      "Zeta Hero",
    ]);

    // Sort recent
    const byRecent = filterAndSortCatalog(all, {
      onlyFavorites: false,
      category: null,
      collection: null,
      stack: null,
      tag: null,
      sortBy: "recent",
    });
    expect(byRecent.map((r) => r.component.meta.name)).toEqual([
      "Alpha Hero",
      "Beta Card",
      "Zeta Hero",
    ]);
  });
});
