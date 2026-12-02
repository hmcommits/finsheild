import type { PredictRequest, TestTransaction } from "./types";

export const TRANSACTION_TYPES = ["Card", "UPI", "NetBanking", "Wallet"] as const;
export const DEVICE_TYPES = ["Android", "iOS", "Windows", "Mac", "Other"] as const;

export function fmtPct(value: number, digits = 1): string {
  return `${(value * 100).toFixed(digits)}%`;
}

export function fmtCurrency(value: number | null | undefined): string {
  if (value === null || value === undefined || Number.isNaN(value)) {
    return "Missing";
  }
  return `$${value.toLocaleString("en-US", {
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
  })}`;
}

export function fmtHour(hour: number | null | undefined): string {
  if (hour === null || hour === undefined) return "--:--";
  return `${String(hour).padStart(2, "0")}:00`;
}

export function isBorderlineRisk(p: number): boolean {
  return p >= 0.14 && p <= 0.22;
}

export function getRiskTone(p: number, threshold = 0.18): "fraud" | "borderline" | "safe" {
  if (p >= threshold) return isBorderlineRisk(p) ? "borderline" : "fraud";
  if (isBorderlineRisk(p)) return "borderline";
  return "safe";
}

export function transactionToPredictRequest(tx: TestTransaction): PredictRequest {
  return {
    amount: tx.amount ?? 410.57,
    average_transaction_amount: tx.average_transaction_amount,
    transaction_hour: tx.transaction_hour,
    transaction_type: tx.transaction_type || "Card",
    device_type:
      tx.device_type && tx.device_type !== "Missing" ? tx.device_type : null,
    new_device: tx.new_device,
    failed_attempts: tx.failed_attempts,
    location_risk: tx.location_risk,
    merchant_risk: tx.merchant_risk,
    account_age_days: tx.account_age_days,
    previous_transactions: tx.previous_transactions,
    transactions_last_1h: tx.transactions_last_1h,
    international_transaction: tx.international_transaction,
  };
}

export interface SandboxPreset {
  id: string;
  label: string;
  subtitle: string;
  tone: "safe" | "borderline" | "fraud";
  payload: PredictRequest;
}

export const SANDBOX_PRESETS: SandboxPreset[] = [
  {
    id: "routine_upi",
    label: "Routine Daytime UPI",
    subtitle: "Trusted Android, 0.7× avg spend, 14:00",
    tone: "safe",
    payload: {
      amount: 145.0,
      average_transaction_amount: 210.0,
      transaction_hour: 14,
      transaction_type: "UPI",
      device_type: "Android",
      new_device: 0,
      failed_attempts: 0,
      location_risk: 18,
      merchant_risk: 22,
      account_age_days: 1450,
      previous_transactions: 320,
      transactions_last_1h: 1,
      international_transaction: 0,
    },
  },
  {
    id: "borderline_edge",
    label: "Borderline Edge Case",
    subtitle: "Near 0.180 cutoff — single edit flips verdict",
    tone: "borderline",
    payload: {
      amount: 650.0,
      average_transaction_amount: 200.0,
      transaction_hour: 14,
      transaction_type: "UPI",
      device_type: "Android",
      new_device: 1,
      failed_attempts: 1,
      location_risk: 65,
      merchant_risk: 55,
      account_age_days: 400,
      previous_transactions: 100,
      transactions_last_1h: 2,
      international_transaction: 0,
    },
  },
  {
    id: "top_risk_zd00811",
    label: "Top-Risk Takeover — ZD00811",
    subtitle: "High-Risk Account Takeover (9.3× spend, 02:00, Intl)",
    tone: "fraud",
    payload: {
      amount: 1595.97,
      average_transaction_amount: 171.46,
      transaction_hour: 2,
      transaction_type: "Card",
      device_type: "Android",
      new_device: 0,
      failed_attempts: 2,
      location_risk: 91,
      merchant_risk: 54,
      account_age_days: 1283,
      previous_transactions: 264,
      transactions_last_1h: 2,
      international_transaction: 1,
    },
  },
];

export function buildStressBatchCsv(transactions: TestTransaction[]): string {
  // Build a representative 25-row stress batch (~16% flagged: top risks, borderline edge, and safe rows)
  const sorted = [...transactions].sort((a, b) => a.rank - b.rank);
  const topFrauds = sorted.slice(0, 3);
  const borderlineLow = sorted
    .filter((t) => t.p_blend >= 0.15 && t.p_blend < 0.18)
    .slice(0, 2);
  const borderlineHigh = sorted
    .filter((t) => t.p_blend >= 0.18 && t.p_blend <= 0.22)
    .slice(0, 1);
  const safeTail = sorted.filter((t) => t.p_blend < 0.1).slice(0, 19);

  const seen = new Set<string>();
  const batch: TestTransaction[] = [];
  for (const row of [
    ...topFrauds,
    ...borderlineHigh,
    ...borderlineLow,
    ...safeTail,
    ...sorted.slice().reverse(),
  ]) {
    if (!seen.has(row.transaction_id)) {
      seen.add(row.transaction_id);
      batch.push(row);
    }
    if (batch.length >= 25) break;
  }

  const header = [
    "transaction_id",
    "amount",
    "transaction_hour",
    "transaction_type",
    "device_type",
    "new_device",
    "failed_attempts",
    "location_risk",
    "merchant_risk",
    "account_age_days",
    "previous_transactions",
    "average_transaction_amount",
    "transactions_last_1h",
    "international_transaction",
  ].join(",");

  const rows = batch.map((t) => {
    const dev = t.device_type === "Missing" ? "" : t.device_type;
    return [
      t.transaction_id,
      t.amount ?? "",
      t.transaction_hour,
      t.transaction_type,
      dev,
      t.new_device,
      t.failed_attempts,
      t.location_risk ?? "",
      t.merchant_risk ?? "",
      t.account_age_days,
      t.previous_transactions,
      t.average_transaction_amount ?? "",
      t.transactions_last_1h,
      t.international_transaction,
    ].join(",");
  });

  return [header, ...rows].join("\n");
}
