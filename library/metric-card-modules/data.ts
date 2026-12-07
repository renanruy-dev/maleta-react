export interface MetricEntry {
  id: string;
  label: string;
  target: number;
  suffix: string;
  delta: string;
}

export const METRIC_ENTRIES: MetricEntry[] = [
  {
    id: "mrr",
    label: "Receita Recorrente",
    target: 48200,
    suffix: " R$",
    delta: "+18.4%",
  },
  {
    id: "latency",
    label: "Tempo de Resposta",
    target: 24,
    suffix: " ms",
    delta: "-32.0%",
  },
  {
    id: "retention",
    label: "Retenção Mensal",
    target: 96,
    suffix: "%",
    delta: "+4.2%",
  },
];
