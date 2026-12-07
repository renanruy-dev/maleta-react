import React, { useEffect, useState } from "react";
import MetricCardModules from "./Component";

export interface PreviewProps {
  isAutoDemo?: boolean;
}

export default function Preview({ isAutoDemo = false }: PreviewProps) {
  const [idx, setIdx] = useState(0);

  useEffect(() => {
    if (!isAutoDemo) return;
    const timer = setInterval(() => {
      setIdx((prev) => (prev + 1) % 3);
    }, 1200);
    return () => clearInterval(timer);
  }, [isAutoDemo]);

  return <MetricCardModules selectedIndex={isAutoDemo ? idx : undefined} animate />;
}
