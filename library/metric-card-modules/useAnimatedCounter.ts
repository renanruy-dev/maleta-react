import { useEffect, useState } from "react";

export function useAnimatedCounter(target: number, active: boolean): number {
  const [value, setValue] = useState<number>(target);

  useEffect(() => {
    if (!active) {
      setValue(target);
      return;
    }

    let frame = 0;
    const steps = 16;
    const start = Math.round(target * 0.65);
    setValue(start);

    const timer = setInterval(() => {
      frame += 1;
      const progress = Math.min(frame / steps, 1);
      setValue(Math.round(start + (target - start) * progress));
      if (progress >= 1) {
        clearInterval(timer);
      }
    }, 35);

    return () => clearInterval(timer);
  }, [target, active]);

  return value;
}
