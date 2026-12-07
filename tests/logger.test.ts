import { describe, it, expect, beforeEach, afterEach } from "vitest";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { createLogger, formatTimestamp } from "../server/logger";

describe("Timestamped Logger", () => {
  let tempDir: string;

  beforeEach(() => {
    tempDir = fs.mkdtempSync(path.join(os.tmpdir(), "vault-logger-"));
  });

  afterEach(() => {
    fs.rmSync(tempDir, { recursive: true, force: true });
  });

  it("formats local date and time as YYYY-MM-DD HH:mm:ss", () => {
    const fixed = new Date(2026, 11, 7, 10, 58, 14);
    expect(formatTimestamp(fixed)).toBe("2026-12-07 10:58:14");
  });

  it("writes errors to both error.log and daily server-YYYY-MM-DD.log with timestamp and source", () => {
    const fixed = new Date(2026, 11, 7, 11, 2, 3);
    const logger = createLogger(tempDir, () => fixed);

    logger.error("VAULT:watcher", "Falha ao ler meta.json", "SyntaxError: Unexpected end");

    const errorLog = fs.readFileSync(path.join(tempDir, "error.log"), "utf-8");
    const dailyLog = fs.readFileSync(path.join(tempDir, "server-2026-12-07.log"), "utf-8");

    expect(errorLog).toContain("[2026-12-07 11:02:03] [ERROR] [VAULT:watcher] Falha ao ler meta.json");
    expect(errorLog).toContain("SyntaxError: Unexpected end");
    expect(dailyLog).toContain("[2026-12-07 11:02:03] [ERROR] [VAULT:watcher] Falha ao ler meta.json");
  });

  it("writes info entries only to daily server log and returns recent error lines", () => {
    const fixed = new Date(2026, 11, 7, 9, 15, 0);
    const logger = createLogger(tempDir, () => fixed);

    logger.info("SERVER:boot", "Servidor iniciado na porta 5177");
    logger.error("SANDBOX:hero", "Erro de compilacao TSX");

    expect(fs.existsSync(path.join(tempDir, "server-2026-12-07.log"))).toBe(true);
    const recentErrors = logger.readRecentErrors(10);
    expect(recentErrors).toHaveLength(1);
    expect(recentErrors[0]).toContain("[SANDBOX:hero] Erro de compilacao TSX");
  });
});
