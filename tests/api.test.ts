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
});
