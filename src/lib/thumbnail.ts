import type { ComponentRecord, PreviewBackground } from "../shared/types";

export const CAPTURE_WIDTH = 1280;
export const CAPTURE_HEIGHT = 800;
export const THUMBNAIL_LAYOUT_VERSION = 3;

export const CAPTURE_REQUEST_MSG = "vault:capture-thumbnail";
export const CAPTURE_RESULT_MSG = "vault:capture-result";
export const AUTO_CAPTURE_DONE_MSG = "vault:auto-capture-done";
export const AUTODEMO_READY_MSG = "vault:autodemo-ready";

export interface AutoDemoReadyMessage {
  type: typeof AUTODEMO_READY_MSG;
  slug: string;
  fitScale?: number;
}

export interface CaptureRequestMessage {
  type: typeof CAPTURE_REQUEST_MSG;
  requestId: string;
}

export interface CaptureResultMessage {
  type: typeof CAPTURE_RESULT_MSG;
  requestId: string;
  ok: boolean;
  slug: string;
  updatedAt?: string;
  thumbnailUpdatedAt?: string;
  thumbnailVersion?: number;
  capturedPreviewBg?: PreviewBackground;
  error?: string;
}

export interface AutoCaptureDoneMessage {
  type: typeof AUTO_CAPTURE_DONE_MSG;
  slug: string;
  ok: boolean;
  updatedAt?: string;
  thumbnailUpdatedAt?: string;
  thumbnailVersion?: number;
  capturedPreviewBg?: PreviewBackground;
  error?: string;
}

export interface UploadThumbnailResponse {
  saved: boolean;
  slug: string;
  hasThumbnail: boolean;
  updatedAt: string;
  thumbnailUpdatedAt?: string;
  component?: ComponentRecord;
}

export async function captureElementToWebp(
  element: HTMLElement,
  options?: {
    width?: number;
    height?: number;
    backgroundColor?: string;
    quality?: number;
  }
): Promise<string> {
  const { domToWebp } = await import("modern-screenshot");
  const dataUrl = await domToWebp(element, {
    width: options?.width ?? CAPTURE_WIDTH,
    height: options?.height ?? CAPTURE_HEIGHT,
    scale: 1,
    quality: options?.quality ?? 0.86,
    backgroundColor: options?.backgroundColor,
  });

  if (!dataUrl || !dataUrl.startsWith("data:image/webp")) {
    throw new Error("Falha ao gerar imagem WebP da capa.");
  }

  return dataUrl;
}

export async function uploadThumbnail(
  slug: string,
  dataUrl: string,
  bg?: PreviewBackground
): Promise<UploadThumbnailResponse> {
  const res = await fetch(`/api/components/${encodeURIComponent(slug)}/thumbnail`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ image: dataUrl, bg }),
  });

  const data = (await res.json()) as UploadThumbnailResponse & { error?: string };
  if (!res.ok) {
    throw new Error(data.error || `Falha ao salvar capa (HTTP ${res.status})`);
  }

  return data;
}
