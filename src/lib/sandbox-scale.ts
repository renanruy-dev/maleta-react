import { CAPTURE_HEIGHT, CAPTURE_WIDTH } from "./thumbnail";

export const FIT_MAX_WIDTH_RATIO = 0.84;
export const FIT_MAX_HEIGHT_RATIO = 0.82;
export const FIT_UP_WIDTH_RATIO = 0.56;
export const FIT_UP_HEIGHT_RATIO = 0.56;
export const FIT_MIN_SCALE = 0.35;
export const FIT_MAX_SCALE = 5.5;

const NON_VISUAL_TAGS = new Set([
  "STYLE",
  "SCRIPT",
  "LINK",
  "NOSCRIPT",
  "TEMPLATE",
  "META",
]);

export interface MeasuredDimensions {
  width: number;
  height: number;
}

/**
 * Pure scale computation used for both card cover capture and hover Auto-Demo:
 * - Oversized components (>84% width or >82% height) shrink smoothly to fit with margins.
 * - Medium/large components fitting comfortably (720px-1075px) stay at 1.0x.
 * - Small/micro components zoom up toward ~56% of the stage, capped at 5.5x.
 */
export function computeFitScale(
  naturalWidth: number,
  naturalHeight: number,
  stageWidth: number = CAPTURE_WIDTH,
  stageHeight: number = CAPTURE_HEIGHT
): number {
  if (
    !Number.isFinite(naturalWidth) ||
    !Number.isFinite(naturalHeight) ||
    naturalWidth <= 0 ||
    naturalHeight <= 0 ||
    stageWidth <= 0 ||
    stageHeight <= 0
  ) {
    return 1;
  }

  const maxFitW = stageWidth * FIT_MAX_WIDTH_RATIO;
  const maxFitH = stageHeight * FIT_MAX_HEIGHT_RATIO;
  const downScale = Math.min(maxFitW / naturalWidth, maxFitH / naturalHeight);

  if (downScale < 1) {
    const clampedDown = Math.max(FIT_MIN_SCALE, downScale);
    return Math.round(clampedDown * 1000) / 1000;
  }

  const upTargetW = stageWidth * FIT_UP_WIDTH_RATIO;
  const upTargetH = stageHeight * FIT_UP_HEIGHT_RATIO;
  const upScale = Math.min(upTargetW / naturalWidth, upTargetH / naturalHeight);
  const clampedUp = Math.min(FIT_MAX_SCALE, Math.max(1, upScale));
  return Math.round(clampedUp * 1000) / 1000;
}

function isTransparentBox(el: Element): boolean {
  if (!(el instanceof HTMLElement)) return false;
  const style = window.getComputedStyle(el);
  const bg = style.backgroundColor;
  const hasBg = Boolean(bg && bg !== "transparent" && bg !== "rgba(0, 0, 0, 0)");
  const hasBgImage = Boolean(style.backgroundImage && style.backgroundImage !== "none");
  const hasBorder =
    parseFloat(style.borderTopWidth) > 0 ||
    parseFloat(style.borderRightWidth) > 0 ||
    parseFloat(style.borderBottomWidth) > 0 ||
    parseFloat(style.borderLeftWidth) > 0;
  const hasShadow = Boolean(style.boxShadow && style.boxShadow !== "none");
  return !hasBg && !hasBgImage && !hasBorder && !hasShadow;
}

function hasDirectNonEmptyText(el: Element): boolean {
  return Array.from(el.childNodes).some(
    (n) => n.nodeType === Node.TEXT_NODE && (n.textContent?.trim().length ?? 0) > 0
  );
}

function getVisibleChildren(el: Element): Element[] {
  return Array.from(el.children).filter((child) => {
    if (NON_VISUAL_TAGS.has(child.tagName.toUpperCase())) {
      return false;
    }
    const rect = child.getBoundingClientRect();
    return rect.width > 0 || rect.height > 0;
  });
}

/**
 * Measures the natural (unscaled) bounding box of the rendered component inside
 * `container`, skipping non-visual siblings such as `<style>` injected by fragments
 * and computing the union bounds when multiple visual siblings exist at the root.
 */
export function measureVisualBounds(
  container: HTMLElement,
  appliedScale: number = 1
): MeasuredDimensions {
  const safeScale = appliedScale > 0 ? appliedScale : 1;
  let current: Element = container;

  while (!hasDirectNonEmptyText(current)) {
    const visibleChildren = getVisibleChildren(current);
    if (visibleChildren.length !== 1) break;
    if (current !== container && !isTransparentBox(current)) break;
    current = visibleChildren[0];
  }

  if (current === container && !hasDirectNonEmptyText(container)) {
    const visibleChildren = getVisibleChildren(container);
    if (visibleChildren.length > 0) {
      let minLeft = Infinity;
      let minTop = Infinity;
      let maxRight = -Infinity;
      let maxBottom = -Infinity;

      for (const child of visibleChildren) {
        const rect = child.getBoundingClientRect();
        minLeft = Math.min(minLeft, rect.left);
        minTop = Math.min(minTop, rect.top);
        maxRight = Math.max(maxRight, rect.right);
        maxBottom = Math.max(maxBottom, rect.bottom);
      }

      if (Number.isFinite(minLeft) && maxRight > minLeft && maxBottom > minTop) {
        return {
          width: (maxRight - minLeft) / safeScale,
          height: (maxBottom - minTop) / safeScale,
        };
      }
    }
  }

  const rect = current.getBoundingClientRect();
  return {
    width: rect.width / safeScale,
    height: rect.height / safeScale,
  };
}
