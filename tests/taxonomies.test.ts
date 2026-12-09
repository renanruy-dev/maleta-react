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
import {
  DEFAULT_USER_TAGS,
  buildProjectTree,
} from "../src/lib/tags";

describe("Unified Tags, Hierarchical Projects & Combined Catalog Filters", () => {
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

  it("seeds default tags once, keeps deleted default tags deleted, and blocks deleting stack tags", async () => {
    const logger = createLogger(logsDir);
    const vault = createVaultStorage(libraryDir, logger);

    const initialTax = vault.getTaxonomies();
    expect(initialTax.seededDefaultTags).toBe(true);
    for (const def of DEFAULT_USER_TAGS) {
      expect(initialTax.tags).toContain(def);
    }

    // Delete a default tag ("Sidebar") and restart storage
    const removeSidebar = await handleApiRequest({
      method: "PUT",
      url: "/api/taxonomies",
      body: { action: "remove", kind: "tag", name: "Sidebar" },
      vault,
      logger,
    });
    expect(removeSidebar?.status).toBe(200);
    expect(vault.getTaxonomies().tags).not.toContain("Sidebar");

    const vaultAfterRestart = createVaultStorage(libraryDir, logger);
    expect(vaultAfterRestart.getTaxonomies().tags).not.toContain("Sidebar");

    // Attempt to remove locked stack tags must return 400
    const removeTailwind = await handleApiRequest({
      method: "PUT",
      url: "/api/taxonomies",
      body: { action: "remove", kind: "tag", name: "Tailwind" },
      vault: vaultAfterRestart,
      logger,
    });
    expect(removeTailwind?.status).toBe(400);

    vaultAfterRestart.saveComponent({
      name: "Motion Box",
      tags: ["Hero", "tailwind"],
      files: {
        "Component.tsx":
          'import { motion } from "framer-motion"; export default function Box() { return <motion.div className="p-4" />; }',
      },
    });

    const removeDep = await handleApiRequest({
      method: "PUT",
      url: "/api/taxonomies",
      body: { action: "remove", kind: "tag", name: "framer-motion" },
      vault: vaultAfterRestart,
      logger,
    });
    expect(removeDep?.status).toBe(400);

    const facets = computeCatalogFacets(
      vaultAfterRestart.searchComponents(""),
      vaultAfterRestart.getTaxonomies()
    );
    const tailwindFacets = facets.tagFacets.filter(
      (f) => f.tag.toLowerCase() === "tailwind"
    );
    expect(tailwindFacets).toHaveLength(1);
    expect(tailwindFacets[0].locked).toBe(true);
    expect(tailwindFacets[0].count).toBe(1);
  });

  it("migrates legacy _taxonomies.json (categories/collections) and meta.category into unified tags and projects", () => {
    fs.writeFileSync(
      path.join(libraryDir, "_taxonomies.json"),
      JSON.stringify({
        categories: ["Pricing", "Botões"],
        collections: ["Cliente X", "Cliente X/Checkout"],
      }),
      "utf-8"
    );

    const compDir = path.join(libraryDir, "legacy-card");
    fs.mkdirSync(compDir, { recursive: true });
    fs.writeFileSync(
      path.join(compDir, "Component.tsx"),
      'export default function Legacy() { return <div className="p-4">Legacy</div>; }',
      "utf-8"
    );
    fs.writeFileSync(
      path.join(compDir, "meta.json"),
      JSON.stringify({
        slug: "legacy-card",
        name: "Legacy Card",
        description: "",
        category: "Pricing",
        tags: ["tailwind", "promo"],
        collections: ["Cliente X/Checkout"],
        favorite: false,
        entryFile: "Component.tsx",
        staticHoverOnly: false,
        defaultPreviewBg: "dark",
        defaultProps: {},
        dependencies: [],
        styling: ["tailwind"],
        createdAt: "2026-12-07T00:00:00.000Z",
        updatedAt: "2026-12-07T00:00:00.000Z",
      }),
      "utf-8"
    );

    // Broken meta.json must be preserved untouched during migration
    const brokenDir = path.join(libraryDir, "broken-item");
    fs.mkdirSync(brokenDir, { recursive: true });
    fs.writeFileSync(path.join(brokenDir, "meta.json"), "{ bad", "utf-8");
    fs.writeFileSync(
      path.join(brokenDir, "Component.tsx"),
      "export default function Broken() { return <div />; }",
      "utf-8"
    );

    const logger = createLogger(logsDir);
    const vault = createVaultStorage(libraryDir, logger);

    const tax = vault.getTaxonomies();
    expect(tax.tags).toContain("Pricing");
    expect(tax.tags).toContain("Botões");
    expect(tax.tags).toContain("Sidebar");
    expect(tax.tags).not.toContain("tailwind");
    expect(tax.projects).toContain("Cliente X");
    expect(tax.projects).toContain("Cliente X/Checkout");

    const migrated = vault.getComponent("legacy-card");
    expect(migrated?.meta.tags).toEqual(["promo", "Pricing"]);
    expect(migrated?.meta.collections).toEqual(["Cliente X/Checkout"]);

    expect(fs.readFileSync(path.join(brokenDir, "meta.json"), "utf-8")).toBe("{ bad");
  });

  it("creates, renames, and filters hierarchical projects/subfolders and multi-tag AND filters", async () => {
    const logger = createLogger(logsDir);
    const vault = createVaultStorage(libraryDir, logger);

    const recA = vault.saveComponent({
      name: "Zeta Hero",
      tags: ["Hero", "landing", "dark"],
      collections: ["SaaS/Landing"],
      favorite: false,
      files: {
        "Component.tsx":
          'import { motion } from "framer-motion"; export default function Zeta() { return <motion.div className="p-8 bg-zinc-950">Zeta</motion.div>; }',
      },
    });

    const recB = vault.saveComponent({
      name: "Alpha Hero",
      tags: ["Hero", "landing", "animado"],
      collections: ["SaaS", "SaaS/Auth"],
      favorite: true,
      files: {
        "Component.tsx":
          'import { motion } from "framer-motion"; export default function Alpha() { return <motion.div className="p-6 bg-indigo-500">Alpha</motion.div>; }',
      },
    });

    const recC = vault.saveComponent({
      name: "Beta Card",
      tags: ["Cards", "landing"],
      collections: ["Admin"],
      favorite: true,
      files: {
        "Component.tsx":
          'import styles from "./Card.module.css"; export default function Beta() { return <div className={styles.box}>Beta</div>; }',
        "Card.module.css": ".box { padding: 12px; }",
      },
    });

    // Rename root project "SaaS" -> "Platform" (must update subfolders too)
    const renameProj = await handleApiRequest({
      method: "PUT",
      url: "/api/taxonomies",
      body: { action: "rename", kind: "project", from: "SaaS", to: "Platform" },
      vault,
      logger,
    });
    expect(renameProj?.status).toBe(200);
    expect(vault.getComponent(recA.meta.slug)?.meta.collections).toEqual([
      "Platform/Landing",
    ]);
    expect(vault.getComponent(recB.meta.slug)?.meta.collections).toEqual([
      "Platform",
      "Platform/Auth",
    ]);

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
    const facets = computeCatalogFacets(all, vault.getTaxonomies());

    // Root "Platform" counts distinct components matching Platform or Platform/*
    expect(facets.projectCounts["Platform"]).toBe(2);
    expect(facets.projectCounts["Platform/Landing"]).toBe(1);
    expect(facets.projectCounts["Platform/Auth"]).toBe(1);
    expect(facets.projectCounts["Admin"]).toBe(1);

    // Filter by root project includes subfolder components
    const inPlatform = filterAndSortCatalog(all, {
      onlyFavorites: false,
      projectPath: "Platform",
      selectedTags: [],
      sortBy: "name",
    });
    expect(inPlatform.map((r) => r.component.meta.name)).toEqual([
      "Alpha Hero",
      "Zeta Hero",
    ]);

    // Filter by subfolder only includes exact subfolder matches
    const inLandingSub = filterAndSortCatalog(all, {
      onlyFavorites: false,
      projectPath: "Platform/Landing",
      selectedTags: [],
      sortBy: "recent",
    });
    expect(inLandingSub.map((r) => r.component.meta.name)).toEqual(["Zeta Hero"]);

    // Combined text search + Project + Multi-tag (User + Stack) + Favorites
    const searchResults = vault.searchComponents("motion.div");
    const combined = filterAndSortCatalog(searchResults, {
      onlyFavorites: true,
      projectPath: "Platform",
      selectedTags: ["Tailwind", "framer-motion", "animado"],
      sortBy: "recent",
    });
    expect(combined.map((r) => r.component.meta.name)).toEqual(["Alpha Hero"]);
  });

  it("preserves custom project/subfolder order on reorder and moves subfolders across projects", async () => {
    const logger = createLogger(logsDir);
    const vault = createVaultStorage(libraryDir, logger);

    const comp = vault.saveComponent({
      name: "Drag Card",
      collections: ["Alpha/Sub1"],
      files: { "Component.tsx": "export default function DragCard() { return <div />; }" },
    });

    await handleApiRequest({
      method: "PUT",
      url: "/api/taxonomies",
      body: { action: "add", kind: "project", name: "Alpha/Sub2" },
      vault,
      logger,
    });
    await handleApiRequest({
      method: "PUT",
      url: "/api/taxonomies",
      body: { action: "add", kind: "project", name: "Beta" },
      vault,
      logger,
    });

    // Reorder Beta above Alpha and Sub2 above Sub1
    const reorderRes = await handleApiRequest({
      method: "PUT",
      url: "/api/taxonomies",
      body: { projects: ["Beta", "Alpha", "Alpha/Sub2", "Alpha/Sub1"] },
      vault,
      logger,
    });
    expect(reorderRes?.status).toBe(200);

    const reloaded = createVaultStorage(libraryDir, logger);
    const tree1 = buildProjectTree(reloaded.getTaxonomies().projects);
    expect(tree1.map((n) => n.path)).toEqual(["Beta", "Alpha"]);
    expect(tree1[1].subfolders.map((s) => s.path)).toEqual([
      "Alpha/Sub2",
      "Alpha/Sub1",
    ]);

    // Move Alpha/Sub1 into Beta/Sub1
    const moveRes = await handleApiRequest({
      method: "PUT",
      url: "/api/taxonomies",
      body: {
        action: "move",
        kind: "project",
        from: "Alpha/Sub1",
        to: "Beta/Sub1",
        orderedProjects: ["Beta", "Beta/Sub1", "Alpha", "Alpha/Sub2"],
      },
      vault: reloaded,
      logger,
    });
    expect(moveRes?.status).toBe(200);
    expect(reloaded.getComponent(comp.meta.slug)?.meta.collections).toEqual(["Beta/Sub1"]);

    const tree2 = buildProjectTree(reloaded.getTaxonomies().projects);
    expect(tree2[0].subfolders.map((s) => s.path)).toEqual(["Beta/Sub1"]);
    expect(tree2[1].subfolders.map((s) => s.path)).toEqual(["Alpha/Sub2"]);
  });
});
