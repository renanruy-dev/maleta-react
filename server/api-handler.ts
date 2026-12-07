import type { VaultLogger } from "./logger";
import {
  VaultValidationError,
  type SaveComponentInput,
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
  body: unknown;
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
      return {
        status: 200,
        body: { items: results, taxonomies },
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

    const thumbnailMatch = /^\/api\/components\/([a-z0-9-]+)\/thumbnail$/i.exec(pathname);
    if (thumbnailMatch && ctx.method === "POST") {
      const slug = thumbnailMatch[1];
      let webpBuffer: Buffer | null = null;

      if (Buffer.isBuffer(ctx.body)) {
        webpBuffer = ctx.body;
      } else if (ctx.body && typeof ctx.body === "object") {
        const payload = ctx.body as {
          image?: unknown;
          dataUrl?: unknown;
          base64?: unknown;
        };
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

      const updated = ctx.vault.saveThumbnail(slug, webpBuffer);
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
