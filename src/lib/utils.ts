import { clsx, type ClassValue } from "clsx";
import { extendTailwindMerge, twMerge } from "tailwind-merge";

export function cn(...inputs: ClassValue[]): string {
  return twMerge(clsx(inputs));
}

const sandboxTwMerge = extendTailwindMerge({
  extend: {
    theme: {
      text: [
        "md",
        "display-xs",
        "display-sm",
        "display-md",
        "display-lg",
        "display-xl",
        "display-2xl",
      ],
    },
  },
});

export function sandboxCn(...inputs: ClassValue[]): string {
  return sandboxTwMerge(clsx(inputs));
}

export function sortCx<T>(classes: T): T {
  return classes;
}
