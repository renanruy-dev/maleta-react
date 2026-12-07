import React, { useEffect, useState } from "react";
import HeroSaasMotion from "./Component";

export interface PreviewProps {
  isAutoDemo?: boolean;
  customProps?: {
    badge?: string;
    headline?: string;
  };
}

export default function Preview({ isAutoDemo = false, customProps }: PreviewProps) {
  const [tabIdx, setTabIdx] = useState(0);

  useEffect(() => {
    if (!isAutoDemo) return;
    const id = setInterval(() => {
      setTabIdx((prev) => (prev + 1) % 2);
    }, 1400);
    return () => clearInterval(id);
  }, [isAutoDemo]);

  return (
    <div className="w-full flex items-center justify-center p-4">
      <HeroSaasMotion
        badge={customProps?.badge}
        headline={customProps?.headline}
        activeTab={isAutoDemo ? tabIdx : undefined}
      />
    </div>
  );
}
