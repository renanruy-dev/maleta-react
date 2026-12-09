import { useRef } from "react";
import { AnimatedBeam } from "./Component";

export default function Preview() {
  const containerRef = useRef<HTMLDivElement>(null);
  const fromRef = useRef<HTMLDivElement>(null);
  const toRef = useRef<HTMLDivElement>(null);

  return (
    <div
      ref={containerRef}
      className="relative flex h-64 w-full max-w-md items-center justify-between rounded-2xl border border-zinc-800 bg-zinc-950/60 p-10"
    >
      <div
        ref={fromRef}
        className="z-10 flex size-12 items-center justify-center rounded-full border border-zinc-700 bg-zinc-900 text-xs font-semibold text-zinc-100 shadow-md"
      >
        A
      </div>

      <div
        ref={toRef}
        className="z-10 flex size-12 items-center justify-center rounded-full border border-zinc-700 bg-zinc-900 text-xs font-semibold text-zinc-100 shadow-md"
      >
        B
      </div>

      <AnimatedBeam
        containerRef={containerRef}
        fromRef={fromRef}
        toRef={toRef}
        curvature={-30}
      />
    </div>
  );
}