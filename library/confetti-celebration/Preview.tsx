import React, { useEffect, useState } from "react";
import ConfettiCelebration from "./Component";

export interface PreviewProps {
  isAutoDemo?: boolean;
  customProps?: {
    label?: string;
    intent?: "celebrate" | "subtle";
  };
}

export default function Preview({ isAutoDemo = false, customProps }: PreviewProps) {
  const [ticks, setTicks] = useState(0);

  useEffect(() => {
    if (!isAutoDemo) return;
    const timer = setInterval(() => {
      setTicks((t) => t + 1);
    }, 1500);
    return () => clearInterval(timer);
  }, [isAutoDemo]);

  return (
    <ConfettiCelebration
      label={customProps?.label ?? "Disparar Celebração"}
      intent={customProps?.intent ?? "celebrate"}
      externalTriggers={isAutoDemo ? ticks : 0}
    />
  );
}
