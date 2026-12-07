import fs from "node:fs";
import path from "node:path";

export interface VaultLogger {
  info(source: string, message: string): void;
  error(source: string, message: string, details?: string): void;
  readRecentErrors(limit?: number): string[];
}

function pad2(n: number): string {
  return String(n).padStart(2, "0");
}

export function formatDateOnly(date: Date): string {
  return `${date.getFullYear()}-${pad2(date.getMonth() + 1)}-${pad2(date.getDate())}`;
}

export function formatTimestamp(date: Date): string {
  return `${formatDateOnly(date)} ${pad2(date.getHours())}:${pad2(date.getMinutes())}:${pad2(date.getSeconds())}`;
}

export function createLogger(
  logsDir: string,
  nowProvider: () => Date = () => new Date()
): VaultLogger {
  fs.mkdirSync(logsDir, { recursive: true });
  const errorLogPath = path.join(logsDir, "error.log");

  function pruneOldDailyLogs(currentDate: Date): void {
    try {
      const cutoff = currentDate.getTime() - 14 * 24 * 60 * 60 * 1000;
      for (const entry of fs.readdirSync(logsDir)) {
        const match = /^server-(\d{4}-\d{2}-\d{2})\.log$/.exec(entry);
        if (!match) continue;
        const parsed = new Date(`${match[1]}T00:00:00`);
        if (!Number.isNaN(parsed.getTime()) && parsed.getTime() < cutoff) {
          fs.rmSync(path.join(logsDir, entry), { force: true });
        }
      }
    } catch {
      // Non-fatal cleanup
    }
  }

  function writeLine(level: "INFO" | "ERROR", source: string, message: string, details?: string): void {
    const now = nowProvider();
    const ts = formatTimestamp(now);
    const dailyPath = path.join(logsDir, `server-${formatDateOnly(now)}.log`);
    const suffix = details ? ` | ${details.replace(/\r?\n/g, " ")}` : "";
    const line = `[${ts}] [${level}] [${source}] ${message}${suffix}\n`;

    fs.appendFileSync(dailyPath, line, "utf-8");
    if (level === "ERROR") {
      fs.appendFileSync(errorLogPath, line, "utf-8");
    }
    pruneOldDailyLogs(now);
  }

  return {
    info(source: string, message: string) {
      writeLine("INFO", source, message);
    },
    error(source: string, message: string, details?: string) {
      writeLine("ERROR", source, message, details);
    },
    readRecentErrors(limit = 30): string[] {
      if (!fs.existsSync(errorLogPath)) return [];
      const lines = fs
        .readFileSync(errorLogPath, "utf-8")
        .split(/\r?\n/)
        .filter((l) => l.trim().length > 0);
      return lines.slice(-limit);
    },
  };
}
