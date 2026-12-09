import type { PreviewBackground, VaultSettings } from "../src/shared/types";
import type { VaultLogger } from "./logger";
import {
  VaultValidationError,
  type BulkUpdateInput,
  type SaveComponentInput,
  type StageDeleteInput,
  type TaxonomyUpdateInput,
  type VaultStorage,
} from "./vault";

export interface ApiRequestContext {
  method: string;
  url: string;
  body?: unknown;
  vault: VaultStorage;
  logger: VaultLogger;
  onShutdown?: () => void;
}

export interface ApiResponsePayload {
  status: number;
  body?: unknown;
  rawBody?: Buffer;
  headers?: Record<string, string>;
}

export async function handleApiRequest(
  ctx: ApiRequestContext
): Promise<ApiResponsePayload | null> {
  const parsed = new URL(ctx.url, "http://localhost:5177");
  const pathname = parsed.pathname;

  if (!pathname.startsWith("/api/")) {
    return null;
  }

  try {
    if (ctx.method === "GET" && pathname === "/api/health") {
      return {
        status: 200,
        body: { ok: true, service: "react-component-vault", port: 5177 },
      };
    }

    if (ctx.method === "GET" && pathname === "/api/components") {
      const q = parsed.searchParams.get("q") ?? "";
      const results = ctx.vault.searchComponents(q);
      const taxonomies = ctx.vault.getTaxonomies();
      const settings = ctx.vault.getSettings();
      return {
        status: 200,
        body: { items: results, taxonomies, settings },
      };
    }

    if (ctx.method === "POST" && pathname === "/api/components/bulk") {
      const payload = (ctx.body ?? {}) as BulkUpdateInput;
      const result = ctx.vault.bulkUpdateComponents(payload);
      return {
        status: 200,
        body: result,
      };
    }

    if (ctx.method === "GET" && pathname === "/api/taxonomies") {
      return {
        status: 200,
        body: ctx.vault.getTaxonomies(),
      };
    }

    if (ctx.method === "PUT" && pathname === "/api/taxonomies") {
      const payload = (ctx.body ?? {}) as TaxonomyUpdateInput;
      const taxonomies = ctx.vault.updateTaxonomies(payload);
      return {
        status: 200,
        body: {
          taxonomies,
          items: ctx.vault.searchComponents(""),
        },
      };
    }

    if (ctx.method === "GET" && pathname === "/api/settings") {
      return {
        status: 200,
        body: ctx.vault.getSettings(),
      };
    }

    if (ctx.method === "PUT" && pathname === "/api/settings") {
      const payload = (ctx.body ?? {}) as Partial<VaultSettings> & {
        applyPreviewBgToAll?: boolean;
      };
      return {
        status: 200,
        body: ctx.vault.updateSettings(payload),
      };
    }

    if (ctx.method === "POST" && pathname === "/api/trash") {
      const payload = (ctx.body ?? {}) as StageDeleteInput;
      if (!payload || typeof payload !== "object" || !("kind" in payload)) {
        return {
          status: 400,
          body: { error: "Tipo de exclusão ausente na requisição." },
        };
      }
      const result = ctx.vault.stageDelete(payload);
      return {
        status: 200,
        body: result,
      };
    }

    const trashRestoreMatch = /^\/api\/trash\/([a-z0-9-]+)\/restore$/i.exec(pathname);
    if (trashRestoreMatch && ctx.method === "POST") {
      const restored = ctx.vault.restoreTrash(trashRestoreMatch[1]);
      if (!restored) {
        return {
          status: 404,
          body: { error: "Item de lixeira não encontrado ou já expurgado." },
        };
      }
      return {
        status: 200,
        body: restored,
      };
    }

    const trashSingleMatch = /^\/api\/trash\/([a-z0-9-]+)$/i.exec(pathname);
    if (trashSingleMatch && ctx.method === "DELETE") {
      const purged = ctx.vault.purgeTrash(trashSingleMatch[1]);
      return {
        status: 200,
        body: { purged },
      };
    }

    if (ctx.method === "GET" && pathname === "/api/backup") {
      const zipBuf = ctx.vault.createBackupZip();
      return {
        status: 200,
        rawBody: zipBuf,
        headers: {
          "Content-Type": "application/zip",
          "Content-Disposition": 'attachment; filename="vault-backup.zip"',
        },
      };
    }

    if (ctx.method === "POST" && pathname === "/api/export") {
      const payload = (ctx.body ?? {}) as { slugs?: string[] };
      const slugs = Array.isArray(payload.slugs) ? payload.slugs : [];
      const zipBuf = ctx.vault.createExportZip(slugs);
      return {
        status: 200,
        rawBody: zipBuf,
        headers: {
          "Content-Type": "application/zip",
          "Content-Disposition": 'attachment; filename="vault-export.zip"',
        },
      };
    }

    if (ctx.method === "POST" && pathname === "/api/import") {
      let zipBuffer: Buffer | null = null;
      if (Buffer.isBuffer(ctx.body)) {
        zipBuffer = ctx.body;
      } else if (ctx.body && typeof ctx.body === "object") {
        const payload = ctx.body as { base64?: unknown };
        if (typeof payload.base64 === "string" && payload.base64.trim()) {
          zipBuffer = Buffer.from(payload.base64.trim(), "base64");
        }
      }

      if (!zipBuffer || zipBuffer.length === 0) {
        return {
          status: 400,
          body: { error: "Arquivo ZIP ausente no corpo da requisição." },
        };
      }

      const conflictParam = parsed.searchParams.get("conflict");
      const conflictMode = conflictParam === "overwrite" ? "overwrite" : "rename";
      const result = ctx.vault.importZip(zipBuffer, conflictMode);
      return {
        status: 200,
        body: result,
      };
    }

    const thumbnailMatch = /^\/api\/components\/([a-z0-9-]+)\/thumbnail$/i.exec(pathname);
    if (thumbnailMatch && ctx.method === "POST") {
      const slug = thumbnailMatch[1];
      let webpBuffer: Buffer | null = null;

      let capturedBg: PreviewBackground | undefined;
      if (Buffer.isBuffer(ctx.body)) {
        webpBuffer = ctx.body;
      } else if (ctx.body && typeof ctx.body === "object") {
        const payload = ctx.body as {
          image?: unknown;
          dataUrl?: unknown;
          base64?: unknown;
          bg?: unknown;
        };
        if (payload.bg === "dark" || payload.bg === "light") {
          capturedBg = payload.bg;
        }
        const raw =
          typeof payload.image === "string"
            ? payload.image
            : typeof payload.dataUrl === "string"
              ? payload.dataUrl
              : typeof payload.base64 === "string"
                ? payload.base64
                : "";
        if (raw.trim()) {
          const cleaned = raw.trim().replace(/^data:image\/webp;base64,/i, "");
          webpBuffer = Buffer.from(cleaned, "base64");
        }
      }

      if (!webpBuffer || webpBuffer.length === 0) {
        return {
          status: 400,
          body: { error: "Imagem WebP ausente no corpo da requisição" },
        };
      }

      const updated = ctx.vault.saveThumbnail(slug, webpBuffer, capturedBg);
      if (!updated) {
        return { status: 404, body: { error: "Componente não encontrado" } };
      }

      return {
        status: 200,
        body: {
          saved: true,
          slug: updated.meta.slug,
          hasThumbnail: updated.hasThumbnail,
          updatedAt: updated.meta.updatedAt,
          thumbnailUpdatedAt:
            updated.meta.thumbnailUpdatedAt ?? updated.meta.updatedAt,
          component: updated,
        },
      };
    }

    const singleMatch = /^\/api\/components\/([a-z0-9-]+)$/i.exec(pathname);
    if (singleMatch && ctx.method === "GET") {
      const item = ctx.vault.getComponent(singleMatch[1]);
      if (!item) {
        return { status: 404, body: { error: "Componente não encontrado" } };
      }
      return { status: 200, body: item };
    }

    if (singleMatch && ctx.method === "PUT") {
      const slug = singleMatch[1];
      const existing = ctx.vault.getComponent(slug);
      if (!existing) {
        return { status: 404, body: { error: "Componente não encontrado" } };
      }
      const payload = (ctx.body ?? {}) as SaveComponentInput;
      if (!payload.name?.trim() || !payload.files || Object.keys(payload.files).length === 0) {
        return {
          status: 400,
          body: { error: "Campos obrigatórios ausentes: name e files" },
        };
      }
      const saved = ctx.vault.saveComponent({ ...payload, slug });
      return { status: 200, body: saved };
    }

    const favoriteMatch = /^\/api\/components\/([a-z0-9-]+)\/favorite$/i.exec(pathname);
    if ((favoriteMatch || singleMatch) && ctx.method === "PATCH") {
      const slug = (favoriteMatch ?? singleMatch)![1];
      const payload = (ctx.body ?? {}) as { favorite?: unknown };
      const favorite =
        typeof payload.favorite === "boolean" ? payload.favorite : undefined;
      const updated = ctx.vault.toggleFavorite(slug, favorite);
      if (!updated) {
        return { status: 404, body: { error: "Componente não encontrado" } };
      }
      return { status: 200, body: updated };
    }

    if (singleMatch && ctx.method === "DELETE") {
      const removed = ctx.vault.deleteComponent(singleMatch[1]);
      return { status: removed ? 200 : 404, body: { removed } };
    }

    if (ctx.method === "POST" && pathname === "/api/components") {
      const payload = (ctx.body ?? {}) as SaveComponentInput;
      if (!payload.name?.trim() || !payload.files || Object.keys(payload.files).length === 0) {
        return {
          status: 400,
          body: { error: "Campos obrigatórios ausentes: name e files" },
        };
      }
      const saved = ctx.vault.saveComponent(payload);
      return { status: 201, body: saved };
    }

    if (ctx.method === "GET" && pathname === "/api/logs/errors") {
      return {
        status: 200,
        body: { lines: ctx.logger.readRecentErrors(50) },
      };
    }

    if (ctx.method === "POST" && pathname === "/api/logs/client-error") {
      const payload = (ctx.body ?? {}) as { source?: string; message?: string; details?: string };
      ctx.logger.error(
        payload.source || "CLIENT:sandbox",
        payload.message || "Erro reportado pelo cliente",
        payload.details
      );
      return { status: 200, body: { logged: true } };
    }

    if (ctx.method === "POST" && pathname === "/api/shutdown") {
      const payload = (ctx.body ?? {}) as { confirm?: unknown };
      if (payload.confirm !== true) {
        return {
          status: 400,
          body: {
            error: "Confirmação obrigatória (confirm: true) para encerrar o servidor.",
          },
        };
      }
      ctx.logger.info(
        "SERVER:shutdown",
        "Encerramento do servidor solicitado pela interface web"
      );
      ctx.onShutdown?.();
      return { status: 200, body: { shuttingDown: true } };
    }

    return { status: 404, body: { error: `Rota não encontrada: ${pathname}` } };
  } catch (err) {
    if (err instanceof VaultValidationError) {
      return { status: 400, body: { error: err.message } };
    }
    const details = err instanceof Error ? err.stack ?? err.message : String(err);
    ctx.logger.error("API:unhandled", `Erro em ${ctx.method} ${pathname}`, details);
    return { status: 500, body: { error: "Erro interno no servidor local" } };
  }
}
