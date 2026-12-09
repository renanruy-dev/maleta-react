import { afterEach, beforeEach, describe, expect, it } from "vitest";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { createLogger } from "../server/logger";
import { createVaultStorage } from "../server/vault";
import { handleApiRequest } from "../server/api-handler";

describe("Trash/Undo 10s, Bulk Operations, Settings & ZIP Backup/Export/Import", () => {
  let rootDir: string;
  let libraryDir: string;
  let logsDir: string;

  beforeEach(() => {
    rootDir = fs.mkdtempSync(path.join(os.tmpdir(), "vault-features-"));
    libraryDir = path.join(rootDir, "library");
    logsDir = path.join(rootDir, "logs");
    fs.mkdirSync(libraryDir, { recursive: true });
    fs.mkdirSync(logsDir, { recursive: true });
  });

  afterEach(() => {
    fs.rmSync(rootDir, { recursive: true, force: true });
  });

  it("supports bulk multi-project/subfolder/tag assignment and editing once reflects across projects", async () => {
    const logger = createLogger(logsDir);
    const vault = createVaultStorage(libraryDir, logger);

    const a = vault.saveComponent({
      name: "Btn One",
      tags: ["Botões"],
      collections: ["ProjA"],
      files: { "Component.tsx": "export default function BtnOne() { return <button>1</button>; }" },
    });
    const b = vault.saveComponent({
      name: "Card Two",
      tags: ["Cards"],
      collections: [],
      files: { "Component.tsx": "export default function CardTwo() { return <div>2</div>; }" },
    });

    // Bulk link both to ProjA/UI and ProjB, plus tag "Destaque"
    const bulkRes = await handleApiRequest({
      method: "POST",
      url: "/api/components/bulk",
      vault,
      logger,
      body: {
        slugs: [a.meta.slug, b.meta.slug],
        addProjects: ["ProjA/UI", "ProjB"],
        addTags: ["Destaque"],
      },
    });
    expect(bulkRes?.status).toBe(200);
    expect(vault.getComponent(a.meta.slug)?.meta.collections).toEqual([
      "ProjA",
      "ProjA/UI",
      "ProjB",
    ]);
    expect(vault.getComponent(b.meta.slug)?.meta.collections).toEqual([
      "ProjA/UI",
      "ProjB",
    ]);
    expect(vault.getComponent(b.meta.slug)?.meta.tags).toContain("Destaque");

    // Unlink a from ProjA/UI without deleting component or ProjB link
    const unlinkRes = await handleApiRequest({
      method: "POST",
      url: "/api/components/bulk",
      vault,
      logger,
      body: {
        slugs: [a.meta.slug],
        removeProjects: ["ProjA/UI"],
      },
    });
    expect(unlinkRes?.status).toBe(200);
    expect(vault.getComponent(a.meta.slug)?.meta.collections).toEqual(["ProjA", "ProjB"]);

    // Edit once -> reflects in all projects
    vault.saveComponent({
      slug: a.meta.slug,
      name: "Btn One Edited",
      files: { "Component.tsx": "export default function BtnOne() { return <button>Edited</button>; }" },
    });
    const updatedA = vault.getComponent(a.meta.slug);
    expect(updatedA?.meta.name).toBe("Btn One Edited");
    expect(updatedA?.meta.collections).toEqual(["ProjA", "ProjB"]);
  });

  it("stages deletes in _trash with unlink vs deleteLinkedComponents, restores on undo, and purges permanently", async () => {
    const logger = createLogger(logsDir);
    const vault = createVaultStorage(libraryDir, logger);

    vault.saveComponent({
      name: "Shared Card",
      tags: ["Hero"],
      collections: ["ClientA", "ClientA/Sub1", "ClientB"],
      files: { "Component.tsx": "export default function Shared() { return <div />; }" },
    });

    // 1. Delete project ClientA WITHOUT deleting linked components
    const stageProjUnlink = await handleApiRequest({
      method: "POST",
      url: "/api/trash",
      vault,
      logger,
      body: { kind: "project", name: "ClientA", deleteLinkedComponents: false },
    });
    expect(stageProjUnlink?.status).toBe(200);
    const trash1 = (stageProjUnlink?.body as { trash: { trashId: string; unlinkedComponentsCount: number; deletedComponentsCount: number } }).trash;
    expect(trash1.unlinkedComponentsCount).toBe(1);
    expect(trash1.deletedComponentsCount).toBe(0);
    expect(vault.getComponent("shared-card")?.meta.collections).toEqual(["ClientB"]);
    expect(vault.getTaxonomies().projects).not.toContain("ClientA");
    expect(vault.getTaxonomies().projects).not.toContain("ClientA/Sub1");

    // Restore project ClientA
    const restoreProj = await handleApiRequest({
      method: "POST",
      url: `/api/trash/${trash1.trashId}/restore`,
      vault,
      logger,
    });
    expect(restoreProj?.status).toBe(200);
    expect(vault.getComponent("shared-card")?.meta.collections).toEqual([
      "ClientA",
      "ClientA/Sub1",
      "ClientB",
    ]);
    expect(vault.getTaxonomies().projects).toContain("ClientA/Sub1");

    // 2. Delete tag "Hero" WITH deleteLinkedComponents = true, then restore, then purge
    const stageTagDelete = await handleApiRequest({
      method: "POST",
      url: "/api/trash",
      vault,
      logger,
      body: { kind: "tag", name: "Hero", deleteLinkedComponents: true },
    });
    expect(stageTagDelete?.status).toBe(200);
    const trash2 = (stageTagDelete?.body as { trash: { trashId: string; deletedComponentsCount: number } }).trash;
    expect(trash2.deletedComponentsCount).toBe(1);
    expect(vault.getComponent("shared-card")).toBeNull();
    expect(vault.getTaxonomies().tags).not.toContain("Hero");

    // Undo restores component and tag
    const restoreTag = await handleApiRequest({
      method: "POST",
      url: `/api/trash/${trash2.trashId}/restore`,
      vault,
      logger,
    });
    expect(restoreTag?.status).toBe(200);
    expect(vault.getComponent("shared-card")).not.toBeNull();
    expect(vault.getTaxonomies().tags).toContain("Hero");

    // 3. Stage component delete and purge permanently
    const stageComp = await handleApiRequest({
      method: "POST",
      url: "/api/trash",
      vault,
      logger,
      body: { kind: "components", slugs: ["shared-card"] },
    });
    expect(stageComp?.status).toBe(200);
    const trash3Id = (stageComp?.body as { trash: { trashId: string } }).trash.trashId;
    expect(fs.existsSync(path.join(libraryDir, "shared-card"))).toBe(false);

    const purge = await handleApiRequest({
      method: "DELETE",
      url: `/api/trash/${trash3Id}`,
      vault,
      logger,
    });
    expect(purge?.status).toBe(200);
    expect(fs.existsSync(path.join(libraryDir, "_trash", trash3Id))).toBe(false);

    const restoreAfterPurge = await handleApiRequest({
      method: "POST",
      url: `/api/trash/${trash3Id}/restore`,
      vault,
      logger,
    });
    expect(restoreAfterPurge?.status).toBe(404);
  });

  it("persists _settings.json, applies defaultPreviewBg to existing components, and clears defaultTag when deleted", async () => {
    const logger = createLogger(logsDir);
    const vault = createVaultStorage(libraryDir, logger);

    const createdCard = vault.saveComponent({
      name: "Existing Dark Card",
      defaultPreviewBg: "dark",
      files: { "Component.tsx": "export default function C() { return <div />; }" },
    });
    const originalUpdatedAt = createdCard.meta.updatedAt;
    await new Promise((r) => setTimeout(r, 15));

    const putSettings = await handleApiRequest({
      method: "PUT",
      url: "/api/settings",
      vault,
      logger,
      body: {
        theme: "system",
        defaultSortBy: "favorites",
        defaultTag: "Hero",
        defaultPreviewBg: "light",
        applyPreviewBgToAll: true,
        optimizedMode: true,
      },
    });
    expect(putSettings?.status).toBe(200);

    const webp = Buffer.from([
      0x52, 0x49, 0x46, 0x46, 0x10, 0x00, 0x00, 0x00, 0x57, 0x45, 0x42, 0x50,
      0x56, 0x50, 0x38, 0x20,
    ]);
    vault.saveThumbnail("existing-dark-card", webp, "light");

    const reloadedVault = createVaultStorage(libraryDir, logger);
    expect(reloadedVault.getSettings()).toEqual({
      theme: "system",
      defaultSortBy: "favorites",
      defaultTag: "Hero",
      defaultPreviewBg: "light",
      optimizedMode: true,
    });
    const reloadedCard = reloadedVault.getComponent("existing-dark-card");
    expect(reloadedCard?.meta.defaultPreviewBg).toBe("light");
    expect(reloadedCard?.meta.capturedPreviewBg).toBe("light");
    expect(reloadedCard?.meta.updatedAt).toBe(originalUpdatedAt);

    await handleApiRequest({
      method: "POST",
      url: "/api/trash",
      vault: reloadedVault,
      logger,
      body: { kind: "tag", name: "Hero", deleteLinkedComponents: false },
    });

    expect(reloadedVault.getSettings().defaultTag).toBeNull();
  });

  it("creates ZIP backup and exports/imports components across vaults with rename and overwrite modes", async () => {
    const logger = createLogger(logsDir);
    const sourceVault = createVaultStorage(libraryDir, logger);

    const webpHeader = Buffer.from([
      0x52, 0x49, 0x46, 0x46, 0x10, 0x00, 0x00, 0x00, 0x57, 0x45, 0x42, 0x50,
      0x56, 0x50, 0x38, 0x20,
    ]);

    sourceVault.saveComponent({
      name: "Exportable Hero",
      tags: ["Hero", "CustomTag"],
      collections: ["WebSite/Top"],
      prompt: "Prompt exportado",
      files: {
        "Component.tsx": "export default function ExportHero() { return <section>Hi</section>; }",
        "styles.css": ".hero { color: white; }",
      },
    });
    sourceVault.saveThumbnail("exportable-hero", webpHeader);

    const backupRes = await handleApiRequest({
      method: "GET",
      url: "/api/backup",
      vault: sourceVault,
      logger,
    });
    expect(backupRes?.status).toBe(200);
    expect(Buffer.isBuffer(backupRes?.rawBody)).toBe(true);

    const exportRes = await handleApiRequest({
      method: "POST",
      url: "/api/export",
      vault: sourceVault,
      logger,
      body: { slugs: ["exportable-hero"] },
    });
    expect(exportRes?.status).toBe(200);
    const zipBuffer = exportRes?.rawBody as Buffer;

    // Import into a clean second machine vault
    const targetRoot = fs.mkdtempSync(path.join(os.tmpdir(), "vault-target-"));
    try {
      const targetVault = createVaultStorage(
        path.join(targetRoot, "library"),
        createLogger(path.join(targetRoot, "logs"))
      );

      const firstImport = await handleApiRequest({
        method: "POST",
        url: "/api/import?conflict=rename",
        vault: targetVault,
        logger,
        body: zipBuffer,
      });
      expect(firstImport?.status).toBe(200);
      expect((firstImport?.body as { importedSlugs: string[] }).importedSlugs).toEqual([
        "exportable-hero",
      ]);

      const imported = targetVault.getComponent("exportable-hero");
      expect(imported?.hasThumbnail).toBe(true);
      expect(imported?.prompt).toBe("Prompt exportado");
      expect(imported?.files["styles.css"]).toContain("color: white");
      expect(imported?.meta.collections).toEqual(["WebSite/Top"]);
      expect(imported?.meta.tags).toContain("CustomTag");
      expect(targetVault.getTaxonomies().projects).toContain("WebSite");
      expect(targetVault.getTaxonomies().projects).toContain("WebSite/Top");

      // Conflict = rename creates "-2"
      const secondImport = await handleApiRequest({
        method: "POST",
        url: "/api/import?conflict=rename",
        vault: targetVault,
        logger,
        body: zipBuffer,
      });
      expect(secondImport?.status).toBe(200);
      expect((secondImport?.body as { importedSlugs: string[] }).importedSlugs).toEqual([
        "exportable-hero-2",
      ]);

      // Conflict = overwrite replaces existing slug
      const overwriteImport = await handleApiRequest({
        method: "POST",
        url: "/api/import?conflict=overwrite",
        vault: targetVault,
        logger,
        body: zipBuffer,
      });
      expect(overwriteImport?.status).toBe(200);
      expect((overwriteImport?.body as { importedSlugs: string[] }).importedSlugs).toEqual([
        "exportable-hero",
      ]);
    } finally {
      fs.rmSync(targetRoot, { recursive: true, force: true });
    }
  });
});
