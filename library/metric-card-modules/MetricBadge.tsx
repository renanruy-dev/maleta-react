import React from "react";
import styles from "./Card.module.css";

export interface MetricBadgeProps {
  delta: string;
  positive?: boolean;
}

export function MetricBadge({ delta, positive = true }: MetricBadgeProps) {
  return (
    <span
      className={`${styles.badge} ${positive ? styles.badgePositive : styles.badgeNeutral}`}
    >
      {delta}
    </span>
  );
}
