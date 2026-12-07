import { afterEach, beforeEach, describe, expect, it } from "vitest";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { createLogger } from "../server/logger";
import { createVaultStorage } from "../server/vault";
import { handleApiRequest } from "../server/api-handler";

function makeFakeWebpBuffer(payloadText = "VP8 "): Buffer {
  const payload = Buffer.from(payloadText, "ascii");
  const buf = Buffer.alloc(12 + payload.length);
  buf.write("RIFF", 0, "ascii");
  buf.writeUInt32LE(4 + payload.length, 4);
  buf.write("WEBP", 8, "ascii");
  payload.copy(buf, 12);
  return buf;
}

describe("Thumbnail API & Vault Storage", () => {
  let rootDir: string;
  let libraryDir: string;
  let logsDir: string;

  beforeEach(() => {
    rootDir = fs.mkdtempSync(path.join(os.tmpdir(), "vault-thumb-"));
    libraryDir = path.join(rootDir, "library");
    logsDir = path.join(rootDir, "logs");
    fs.mkdirSync(libraryDir, { recursive: true });
    fs.mkdirSync(logsDir, { recursive: true });
  });

  afterEach(() => {
    fs.rmSync(rootDir, { recursive: true, force: true });
  });

  it("saves thumbnail.webp from dataUrl JSON and updates hasThumbnail and updatedAt", async () => {
    const logger = createLogger(logsDir);
    const vault = createVaultStorage(libraryDir, logger);
    const created = vault.saveComponent({
      name: "Thumb Card",
      category: "Cards",
      files: {
        "Component.tsx": "export default function ThumbCard() { return <div />; }",
      },
    });

    expect(created.hasThumbnail).toBe(false);
    const webp = makeFakeWebpBuffer("VP8 TEST");
    const dataUrl = `data:image/webp;base64,${webp.toString("base64")}`;

    const res = await handleApiRequest({
      method: "POST",
      url: "/api/components/thumb-card/thumbnail",
      body: { image: dataUrl },
      vault,
      logger,
    });

    expect(res?.status).toBe(200);
    expect(res?.body).toMatchObject({
      saved: true,
      slug: "thumb-card",
      hasThumbnail: true,
    });

    const thumbPath = path.join(libraryDir, "thumb-card", "thumbnail.webp");
    expect(fs.existsSync(thumbPath)).toBe(true);
    expect(fs.readFileSync(thumbPath).equals(webp)).toBe(true);

    const fetched = await handleApiRequest({
      method: "GET",
      url: "/api/components/thumb-card",
      vault,
      logger,
    });
    expect(fetched?.status).toBe(200);
    expect((fetched?.body as { hasThumbnail: boolean }).hasThumbnail).toBe(true);
  });

  it("saves thumbnail.webp from raw binary Buffer", async () => {
    const logger = createLogger(logsDir);
    const vault = createVaultStorage(libraryDir, logger);
    vault.saveComponent({
      name: "Raw Thumb",
      category: "Cards",
      files: {
        "Component.tsx": "export default function RawThumb() { return <div />; }",
      },
    });

    const webp = makeFakeWebpBuffer("VP8 RAW");
    const res = await handleApiRequest({
      method: "POST",
      url: "/api/components/raw-thumb/thumbnail",
      body: webp,
      vault,
      logger,
    });

    expect(res?.status).toBe(200);
    expect(
      fs.readFileSync(path.join(libraryDir, "raw-thumb", "thumbnail.webp")).equals(webp)
    ).toBe(true);
  });

  it("rejects empty or non-WebP payloads with 400 and returns 404 for missing slug", async () => {
    const logger = createLogger(logsDir);
    const vault = createVaultStorage(libraryDir, logger);
    vault.saveComponent({
      name: "Valid Target",
      category: "Cards",
      files: {
        "Component.tsx": "export default function ValidTarget() { return <div />; }",
      },
    });

    const emptyRes = await handleApiRequest({
      method: "POST",
      url: "/api/components/valid-target/thumbnail",
      body: {},
      vault,
      logger,
    });
    expect(emptyRes?.status).toBe(400);

    const invalidRes = await handleApiRequest({
      method: "POST",
      url: "/api/components/valid-target/thumbnail",
      body: { image: `data:image/png;base64,${Buffer.from("PNGDATA").toString("base64")}` },
      vault,
      logger,
    });
    expect(invalidRes?.status).toBe(400);

    const missingRes = await handleApiRequest({
      method: "POST",
      url: "/api/components/missing-slug/thumbnail",
      body: { image: `data:image/webp;base64,${makeFakeWebpBuffer().toString("base64")}` },
      vault,
      logger,
    });
    expect(missingRes?.status).toBe(404);
  });

  it("preserves corrupted meta.json untouched when saving thumbnail.webp", () => {
    const brokenDir = path.join(libraryDir, "broken-meta");
    fs.mkdirSync(brokenDir, { recursive: true });
    fs.writeFileSync(path.join(brokenDir, "meta.json"), "{ invalid json", "utf-8");
    fs.writeFileSync(
      path.join(brokenDir, "Component.tsx"),
      "export default function Broken() { return <div />; }",
      "utf-8"
    );

    const logger = createLogger(logsDir);
    const vault = createVaultStorage(libraryDir, logger);
    const webp = makeFakeWebpBuffer();
    const record = vault.saveThumbnail("broken-meta", webp);

    expect(record?.hasThumbnail).toBe(true);
    expect(record?.metaWarning).toBeDefined();
    expect(fs.readFileSync(path.join(brokenDir, "meta.json"), "utf-8")).toBe(
      "{ invalid json"
    );
  });
});
