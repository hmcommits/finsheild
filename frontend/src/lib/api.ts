import type {
  CopilotRequest,
  CopilotResponse,
  DashboardData,
  HealthResponse,
  PredictRequest,
  PredictResponse,
  ScoreCsvResponse,
} from "./types";

export const API_BASE = (
  process.env.NEXT_PUBLIC_API_URL || "http://127.0.0.1:8000"
)
  .trim()
  .replace(/\/+$/, "");

let cachedDashboardPromise: Promise<DashboardData> | null = null;

export function fetchDashboardData(): Promise<DashboardData> {
  if (!cachedDashboardPromise) {
    cachedDashboardPromise = fetch("/data/dashboard_data.json", {
      cache: "no-store",
    }).then(async (res) => {
      if (!res.ok) {
        cachedDashboardPromise = null;
        throw new Error(
          `Failed to load dashboard_data.json (${res.status} ${res.statusText})`
        );
      }
      const data = (await res.json()) as DashboardData;
      return {
        ...data,
        model_comparison: data.model_comparison.map((row) => ({
          ...row,
          name: row.name
            .replace(/Zero Day\s*v2/gi, "FINSHEILD")
            .replace(/\bv2\s+/gi, "")
            .replace(/\s+\bv2\b/gi, ""),
        })),
      };
    });
  }
  return cachedDashboardPromise;
}

export async function fetchHealth(): Promise<HealthResponse> {
  const res = await fetch(`${API_BASE}/api/health`, {
    cache: "no-store",
  });
  if (!res.ok) {
    throw new Error(`Health check failed (${res.status})`);
  }
  return (await res.json()) as HealthResponse;
}

export async function predictTransaction(
  payload: PredictRequest,
  signal?: AbortSignal
): Promise<PredictResponse> {
  const res = await fetch(`${API_BASE}/api/predict`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(payload),
    signal,
  });
  if (!res.ok) {
    const errText = await res.text().catch(() => "");
    throw new Error(
      `Prediction failed (${res.status})${errText ? `: ${errText}` : ""}`
    );
  }
  return (await res.json()) as PredictResponse;
}

export async function scoreCsvFile(file: File): Promise<ScoreCsvResponse> {
  const form = new FormData();
  form.append("file", file);
  const res = await fetch(`${API_BASE}/api/score-csv`, {
    method: "POST",
    body: form,
  });
  if (!res.ok) {
    let message = `CSV scoring failed (${res.status})`;
    try {
      const errJson = (await res.json()) as { detail?: string };
      if (errJson.detail) {
        message = errJson.detail;
      }
    } catch {
      // keep generic error
    }
    throw new Error(message);
  }
  return (await res.json()) as ScoreCsvResponse;
}

export async function askCopilot(
  payload: CopilotRequest
): Promise<CopilotResponse> {
  const res = await fetch(`${API_BASE}/api/copilot`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(payload),
  });
  if (!res.ok) {
    const errText = await res.text().catch(() => "");
    throw new Error(
      `Copilot error (${res.status})${errText ? `: ${errText}` : ""}`
    );
  }
  return (await res.json()) as CopilotResponse;
}

export function getDownloadPredictionsUrl(): string {
  return `${API_BASE}/api/download-predictions`;
}

export function getDownloadTestCsvUrl(): string {
  return `${API_BASE}/api/download-test-csv`;
}

export async function fetchRawTestCsvText(): Promise<string> {
  const res = await fetch(getDownloadTestCsvUrl(), { cache: "no-store" });
  if (!res.ok) {
    throw new Error(`Failed to load test.csv (${res.status})`);
  }
  return res.text();
}
