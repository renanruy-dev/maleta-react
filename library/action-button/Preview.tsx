import React, { useEffect, useState } from "react";
import ActionButton from "./Component";

export interface PreviewWrapperProps {
  isAutoDemo?: boolean;
  customProps?: {
    label?: string;
    variant?: "primary" | "secondary";
  };
}

export default function Preview({ isAutoDemo = false, customProps }: PreviewWrapperProps) {
  const [demoCount, setDemoCount] = useState(0);

  useEffect(() => {
    if (!isAutoDemo) return;
    const timer = setInterval(() => {
      setDemoCount((prev) => (prev + 1) % 10);
    }, 900);
    return () => clearInterval(timer);
  }, [isAutoDemo]);

  return (
    <div className="min-h-[220px] flex items-center justify-center p-6">
      <ActionButton
        label={customProps?.label ?? "Testar Componente"}
        variant={customProps?.variant ?? "primary"}
        externalClicks={isAutoDemo ? demoCount : undefined}
      />
    </div>
  );
}
