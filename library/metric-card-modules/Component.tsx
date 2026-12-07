import React, { useState } from "react";
import "./theme.css";
import styles from "./Card.module.css";
import { METRIC_ENTRIES } from "./data";
import { MetricBadge } from "./MetricBadge";
import { useAnimatedCounter } from "./useAnimatedCounter";

export interface MetricCardModulesProps {
  selectedIndex?: number;
  animate?: boolean;
}

export default function MetricCardModules({
  selectedIndex,
  animate = true,
}: MetricCardModulesProps) {
  const [localIndex, setLocalIndex] = useState(0);
  const currentIdx = (selectedIndex ?? localIndex) % METRIC_ENTRIES.length;
  const activeMetric = METRIC_ENTRIES[currentIdx];
  const displayValue = useAnimatedCounter(activeMetric.target, animate);

  return (
    <article className={styles.card}>
      <header className={styles.header}>
        <span className={styles.label}>{activeMetric.label}</span>
        <MetricBadge delta={activeMetric.delta} positive />
      </header>

      <div className={styles.valueRow}>
        <strong className={styles.value}>
          {displayValue.toLocaleString("pt-BR")}
          {activeMetric.suffix}
        </strong>
      </div>

      <footer className={styles.footer}>
        {METRIC_ENTRIES.map((item, idx) => (
          <button
            key={item.id}
            type="button"
            onClick={() => setLocalIndex(idx)}
            className={`${styles.switchBtn} ${
              idx === currentIdx ? styles.switchBtnActive : ""
            }`}
          >
            {item.id.toUpperCase()}
          </button>
        ))}
      </footer>
    </article>
  );
}
