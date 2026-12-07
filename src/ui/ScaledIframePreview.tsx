import React, { useLayoutEffect, useRef, useState } from "react";

export interface ScaledIframePreviewProps {
  src: string;
  title: string;
  baseWidth?: number;
  baseHeight?: number;
  className?: string;
}

export function ScaledIframePreview({
  src,
  title,
  baseWidth = 1280,
  baseHeight = 800,
  className = "",
}: ScaledIframePreviewProps) {
  const containerRef = useRef<HTMLDivElement | null>(null);
  const [size, setSize] = useState<{ width: number; height: number }>({
    width: 0,
    height: 0,
  });

  useLayoutEffect(() => {
    const el = containerRef.current;
    if (!el) return;

    const updateSize = () => {
      const rect = el.getBoundingClientRect();
      setSize((prev) =>
        prev.width === rect.width && prev.height === rect.height
          ? prev
          : { width: rect.width, height: rect.height }
      );
    };

    updateSize();

    if (typeof ResizeObserver !== "undefined") {
      const observer = new ResizeObserver(() => updateSize());
      observer.observe(el);
      return () => observer.disconnect();
    }

    window.addEventListener("resize", updateSize);
    return () => window.removeEventListener("resize", updateSize);
  }, []);

  const scale =
    size.width > 0 && size.height > 0
      ? Math.min(size.width / baseWidth, size.height / baseHeight)
      : 0;
  const offsetX = scale > 0 ? (size.width - baseWidth * scale) / 2 : 0;
  const offsetY = scale > 0 ? (size.height - baseHeight * scale) / 2 : 0;

  return (
    <div
      ref={containerRef}
      className={`relative w-full h-full overflow-hidden pointer-events-none select-none ${className}`}
    >
      {scale > 0 && (
        <iframe
          title={title}
          src={src}
          scrolling="no"
          tabIndex={-1}
          className="border-0 pointer-events-none select-none"
          style={{
            width: `${baseWidth}px`,
            height: `${baseHeight}px`,
            position: "absolute",
            top: `${offsetY}px`,
            left: `${offsetX}px`,
            transform: `scale(${scale})`,
            transformOrigin: "top left",
          }}
        />
      )}
    </div>
  );
}
