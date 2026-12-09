import fs from "node:fs";
import path from "node:path";
import type { IncomingMessage, ServerResponse } from "node:http";
import type { Plugin } from "vite";
import chokidar from "chokidar";
import { createLogger } from "./logger";
import { createVaultStorage } from "./vault";
import { handleApiRequest } from "./api-handler";

const MAX_RAW_BODY_BYTES = 50 * 1024 * 1024;

function readRawBody(req: IncomingMessage): Promise<Buffer> {
  return new Promise((resolve, reject) => {
    const chunks: Buffer[] = [];
    let total = 0;
    req.on("data", (chunk: Buffer) => {
      total += chunk.length;
      if (total > MAX_RAW_BODY_BYTES) {
        reject(new Error("Corpo da requisição excede 50MB"));
        req.destroy();
        return;
      }
      chunks.push(chunk);
    });
    req.on("end", () => resolve(Buffer.concat(chunks)));
    req.on("error", reject);
  });
}

function readJsonBody(req: IncomingMessage): Promise<unknown> {
  return new Promise((resolve, reject) => {
    const chunks: Buffer[] = [];
    req.on("data", (chunk: Buffer) => chunks.push(chunk));
    req.on("end", () => {
      if (chunks.length === 0) return resolve(undefined);
      try {
        resolve(JSON.parse(Buffer.concat(chunks).toString("utf-8")));
      } catch (err) {
        reject(err);
      }
    });
    req.on("error", reject);
  });
}

export function vaultApiPlugin(projectRoot: string): Plugin {
  const logsDir = path.join(projectRoot, "logs");
  const libraryDir = path.join(projectRoot, "library");
  const logger = createLogger(logsDir);
  const vault = createVaultStorage(libraryDir, logger);

  const attachMiddleware = (
    middlewares: {
      use: (fn: (req: IncomingMessage, res: ServerResponse, next: () => void) => void) => void;
    },
    httpServer?: {
      once: (event: string, listener: () => void) => void;
      close?: (cb?: () => void) => void;
    } | null
  ) => {
    const sseClients = new Set<ServerResponse>();
    const watcher = chokidar.watch(libraryDir, {
      ignoreInitial: true,
      ignored: /(^|[\\/])(_trash|_settings\.json)([\\/]|$)/,
      awaitWriteFinish: { stabilityThreshold: 150, pollInterval: 50 },
    });

    httpServer?.once("close", () => {
      void watcher.close();
    });

    watcher.on("all", (eventName, changedPath) => {
      const payload = JSON.stringify({
        event: eventName,
        path: path.relative(libraryDir, changedPath),
        ts: Date.now(),
      });
      for (const client of sseClients) {
        client.write(`data: ${payload}\n\n`);
      }
    });

    watcher.on("error", (err) => {
      logger.error("VAULT:watcher", "Erro no observador de arquivos", String(err));
    });

    middlewares.use(async (req, res, next) => {
      const url = req.url ?? "/";

      if (req.method === "GET" && url.startsWith("/api/events")) {
        res.writeHead(200, {
          "Content-Type": "text/event-stream",
          "Cache-Control": "no-cache",
          Connection: "keep-alive",
        });
        res.write("data: {\"connected\":true}\n\n");
        sseClients.add(res);
        req.on("close", () => sseClients.delete(res));
        return;
      }

      const thumbMatch = /^\/api\/thumbnails\/([a-z0-9-]+)$/i.exec(url.split("?")[0]);
      if (thumbMatch && req.method === "GET") {
        const thumbFile = path.join(libraryDir, path.basename(thumbMatch[1]), "thumbnail.webp");
        if (fs.existsSync(thumbFile)) {
          res.writeHead(200, { "Content-Type": "image/webp", "Cache-Control": "no-cache" });
          fs.createReadStream(thumbFile).pipe(res);
          return;
        }
        res.writeHead(404);
        res.end();
        return;
      }

      if (!url.startsWith("/api/")) {
        return next();
      }

      let body: unknown;
      if (req.method === "POST" || req.method === "PUT" || req.method === "PATCH") {
        const contentType = String(req.headers["content-type"] ?? "").toLowerCase();
        const isBinaryRoute =
          req.method === "POST" &&
          (contentType.startsWith("image/") ||
            contentType.startsWith("application/zip") ||
            contentType.startsWith("application/octet-stream") ||
            url.startsWith("/api/import"));

        if (isBinaryRoute) {
          try {
            body = await readRawBody(req);
          } catch (err) {
            logger.error("API:body", "Erro ao ler binario da requisicao", String(err));
            res.writeHead(400, { "Content-Type": "application/json" });
            res.end(JSON.stringify({ error: "Corpo binário inválido" }));
            return;
          }
        } else {
          try {
            body = await readJsonBody(req);
          } catch (err) {
            logger.error("API:body", "JSON invalido na requisicao", String(err));
            res.writeHead(400, { "Content-Type": "application/json" });
            res.end(JSON.stringify({ error: "Corpo JSON inválido" }));
            return;
          }
        }
      }

      const response = await handleApiRequest({
        method: req.method ?? "GET",
        url,
        body,
        vault,
        logger,
        onShutdown: () => {
          setTimeout(() => {
            void watcher.close().finally(() => {
              if (httpServer?.close) {
                httpServer.close(() => process.exit(0));
                setTimeout(() => process.exit(0), 300).unref();
              } else {
                process.exit(0);
              }
            });
          }, 150);
        },
      });

      if (!response) {
        return next();
      }

      if (response.rawBody !== undefined) {
        res.writeHead(response.status, {
          "Content-Type": "application/octet-stream",
          ...(response.headers ?? {}),
          "Content-Length": String(response.rawBody.length),
        });
        res.end(response.rawBody);
        return;
      }

      res.writeHead(response.status, {
        "Content-Type": "application/json; charset=utf-8",
        ...(response.headers ?? {}),
      });
      res.end(JSON.stringify(response.body));
    });
  };

  return {
    name: "react-component-vault-api",
    configureServer(server) {
      logger.info("SERVER:boot", "React Component Vault dev server iniciado na porta 5177");
      attachMiddleware(server.middlewares, server.httpServer);
    },
    configurePreviewServer(server) {
      logger.info("SERVER:preview", "React Component Vault preview server iniciado na porta 5177");
      attachMiddleware(server.middlewares, server.httpServer);
    },
  };
}
