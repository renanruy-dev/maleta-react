import { describe, it, expect, beforeEach, afterEach } from "vitest";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { createLogger } from "../server/logger";
import { createVaultStorage } from "../server/vault";
import { handleApiRequest } from "../server/api-handler";

describe("Local API Handler", () => {
  let rootDir: string;

  beforeEach(() => {
    rootDir = fs.mkdtempSync(path.join(os.tmpdir(), "vault-api-"));
  });

  afterEach(() => {
    fs.rmSync(rootDir, { recursive: true, force: true });
  });

  it("responds 200 ok on GET /api/health and lists components on GET /api/components", async () => {
    const logger = createLogger(path.join(rootDir, "logs"));
    const vault = createVaultStorage(path.join(rootDir, "library"), logger);
    vault.saveComponent({
      name: "Sample Card",
      category: "Cards",
      files: { "Component.tsx": "export default function Sample() { return <div />; }" },
    });

    const health = await handleApiRequest({
      method: "GET",
      url: "/api/health",
      vault,
      logger,
    });
    expect(health?.status).toBe(200);
    expect(health?.body).toMatchObject({ ok: true });

    const list = await handleApiRequest({
      method: "GET",
      url: "/api/components",
      vault,
      logger,
    });
    expect(list?.status).toBe(200);
    expect((list?.body as { items: unknown[] }).items).toHaveLength(1);
  });

  it("supports POST, PUT (removing orphan files), PATCH favorite, and DELETE lifecycle", async () => {
    const logger = createLogger(path.join(rootDir, "logs"));
    const libraryDir = path.join(rootDir, "library");
    const vault = createVaultStorage(libraryDir, logger);

    const created = await handleApiRequest({
      method: "POST",
      url: "/api/components",
      vault,
      logger,
      body: {
        name: "API Card",
        category: "Cards",
        tags: ["api", "test"],
        prompt: "Prompt inicial",
        files: {
          "Component.tsx": "export default function ApiCard() { return <div>V1</div>; }",
          "styles.css": ".v1 { color: red; }",
        },
      },
    });
    expect(created?.status).toBe(201);
    expect((created?.body as { meta: { slug: string } }).meta.slug).toBe("api-card");

    const updated = await handleApiRequest({
      method: "PUT",
      url: "/api/components/api-card",
      vault,
      logger,
      body: {
        name: "API Card V2",
        category: "Hero",
        tags: ["updated"],
        prompt: "Prompt V2",
        files: {
          "Component.tsx": "export default function ApiCard() { return <div>V2</div>; }",
        },
      },
    });
    expect(updated?.status).toBe(200);
    expect(fs.existsSync(path.join(libraryDir, "api-card", "styles.css"))).toBe(false);

    const missingPut = await handleApiRequest({
      method: "PUT",
      url: "/api/components/does-not-exist",
      vault,
      logger,
      body: {
        name: "Missing",
        files: { "Component.tsx": "export default function X() { return <div />; }" },
      },
    });
    expect(missingPut?.status).toBe(404);

    const favRes = await handleApiRequest({
      method: "PATCH",
      url: "/api/components/api-card/favorite",
      vault,
      logger,
      body: {},
    });
    expect(favRes?.status).toBe(200);
    expect((favRes?.body as { meta: { favorite: boolean } }).meta.favorite).toBe(true);

    const missingFav = await handleApiRequest({
      method: "PATCH",
      url: "/api/components/does-not-exist/favorite",
      vault,
      logger,
      body: {},
    });
    expect(missingFav?.status).toBe(404);

    const del1 = await handleApiRequest({
      method: "DELETE",
      url: "/api/components/api-card",
      vault,
      logger,
    });
    expect(del1?.status).toBe(200);
    expect(del1?.body).toEqual({ removed: true });

    const del2 = await handleApiRequest({
      method: "DELETE",
      url: "/api/components/api-card",
      vault,
      logger,
    });
    expect(del2?.status).toBe(404);
  });
});
