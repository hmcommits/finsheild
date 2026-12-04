export interface OofMetrics {
  roc_auc: number;
  pr_auc: number;
  brier_score: number;
  f1: number;
  f1_smoothed: number;
  recall: number;
  precision: number;
}

export interface SubmissionValidationChecks {
  columns_ok: boolean;
  row_count_ok: boolean;
  id_order_ok: boolean;
  binary_only_ok: boolean;
  zero_nulls_ok: boolean;
  unique_ids_ok: boolean;
}

export interface EnsembleModelInfo {
  key: "xgboost" | "catboost" | "extratrees";
  name: string;
  weight: number;
}

export interface BlendWeights {
  xgboost: number;
  catboost: number;
  extratrees: number;
}

export interface MetaStats {
  train_rows: number;
  test_rows: number;
  train_fraud_count: number;
  train_fraud_rate: number;
  blend_weights: BlendWeights;
  ensemble_models: EnsembleModelInfo[];
  ensemble_label: string;
  xai_method: string;
  cv_config: {
    seeds: number;
    folds: number;
    total_models: number;
  };
  chosen_threshold: number;
  flag_rate: number;
  flagged_count_active: number;
  flagged_rate_active: number;
  flagged_count_topk: number;
  flagged_count_prob: number;
  rule_agreement: number;
  adversarial_auc: number;
  source_predictions_mode: string;
  oof_metrics: OofMetrics;
  validation_checks: SubmissionValidationChecks;
}

export interface ThresholdCurvePoint {
  thr: number;
  f1: number;
  f1_smooth: number;
  recall: number;
  precision: number;
  accuracy: number;
  tp: number;
  fp: number;
  fn: number;
  tn: number;
  oof_flag_rate: number;
  test_flagged: number;
}

export interface ModelComparisonRow {
  name: string;
  f1: number;
  auc: number;
  pr_auc: number;
  recall: number;
  precision: number;
  threshold: number;
  highlight: boolean;
}

export interface FeatureImportanceRow {
  feature: string;
  label: string;
  coef: number;
  abs_coef: number;
  direction: "risk_up" | "risk_down";
}

export interface HourlyFraudPoint {
  hour: number;
  label: string;
  fraud_rate: number;
  count: number;
  frauds: number;
  is_night: boolean;
}

export interface RatioBinPoint {
  bin: string;
  fraud_rate: number;
  count: number;
  frauds: number;
  is_spike: boolean;
}

export interface RiskHeatmapCell {
  loc_bin: string;
  merch_bin: string;
  fraud_rate: number;
  count: number;
  frauds: number;
}

export interface DriverLiftPoint {
  label: string;
  fraud_rate: number;
  count: number;
  lift: number;
  is_baseline: boolean;
}

export interface EdaForensics {
  baseline_fraud_rate: number;
  by_hour: HourlyFraudPoint[];
  by_ratio_bin: RatioBinPoint[];
  risk_heatmap: RiskHeatmapCell[];
  driver_lift: DriverLiftPoint[];
}

export interface RiskHistogramBin {
  bucket: string;
  min: number;
  max: number;
  count: number;
  flagged_count: number;
  legit_count: number;
  flagged: boolean;
}

export interface XaiContribution {
  feature: string;
  label: string;
  impact: number;
}

export interface TestTransaction {
  transaction_id: string;
  rank: number;
  fraud: number;
  p_blend: number;
  p_xgb: number;
  p_cat: number;
  p_et: number;
  model_gap: number;
  amount: number | null;
  average_transaction_amount: number | null;
  amt_ratio: number | null;
  transaction_hour: number;
  transaction_type: string;
  device_type: string;
  new_device: number;
  failed_attempts: number;
  location_risk: number | null;
  merchant_risk: number | null;
  account_age_days: number;
  previous_transactions: number;
  transactions_last_1h: number;
  international_transaction: number;
  triggers: string[];
  xai_contributions: XaiContribution[];
  risk_memo: string;
}

export interface DashboardData {
  meta: MetaStats;
  threshold_curve: ThresholdCurvePoint[];
  model_comparison: ModelComparisonRow[];
  feature_importance: FeatureImportanceRow[];
  eda_forensics: EdaForensics;
  risk_histogram: RiskHistogramBin[];
  test_transactions: TestTransaction[];
}

export interface HealthResponse {
  status: string;
  model_loaded: boolean;
  pipeline_version?: string;
  ensemble_label?: string;
  blend_weights?: BlendWeights;
  threshold: number;
  llm_provider: "gemini" | "openai" | "deterministic_fallback" | string;
  llm_model: string;
  llm_discovery_pending?: boolean;
}

export interface PredictRequest {
  amount: number;
  average_transaction_amount: number | null;
  transaction_hour: number;
  transaction_type: string;
  device_type: string | null;
  new_device: number;
  failed_attempts: number;
  location_risk: number | null;
  merchant_risk: number | null;
  account_age_days: number;
  previous_transactions: number;
  transactions_last_1h: number;
  international_transaction: number;
}

export interface CounterfactualItem {
  title: string;
  patch: Partial<PredictRequest>;
  new_p_blend: number;
  new_fraud: number;
}

export interface PredictResponse {
  p_blend: number;
  p_xgb: number;
  p_cat: number;
  p_et: number;
  weights: BlendWeights;
  fraud: number;
  threshold: number;
  triggers: string[];
  xai_contributions: XaiContribution[];
  risk_memo: string;
  counterfactuals: CounterfactualItem[];
}

export interface ScoreCsvPreviewRow {
  transaction_id: string;
  rank: number;
  fraud: number;
  p_blend: number;
  p_xgb: number;
  p_cat: number;
  p_et: number;
  amount: number | null;
  amt_ratio: number | null;
  transaction_hour: number | null;
  transaction_type: string;
  device_type: string;
  triggers: string[];
}

export interface ScoreCsvResponse {
  summary: {
    rows_scored: number;
    flagged_count: number;
    legit_count: number;
    flagged_rate: number;
    cutoff_rule: string;
    threshold: number;
    matches_sample_submission: boolean;
    all_checks_passed: boolean;
  };
  validation_checks: {
    columns_ok: boolean;
    row_count: boolean;
    zero_nulls_ok: boolean;
    binary_only_ok: boolean;
    unique_ids_ok: boolean;
    fraud_rate_sane: boolean;
  };
  preview_rows: ScoreCsvPreviewRow[];
  csv_content: string;
}

export interface CopilotMessage {
  role: "user" | "assistant" | "model";
  content: string;
}

export interface CopilotRequest {
  message: string;
  history: CopilotMessage[];
  context?: {
    active_screen?: string;
    selected_transaction_id?: string;
  };
}

export interface CopilotResponse {
  reply: string;
  provider: string;
  model: string;
  grounded_transaction_id: string | null;
}

export type BatchUploadStatus = "uploading" | "completed" | "error";

export interface ScoredBatchEntry {
  id: string;
  file: File;
  progress: number;
  status: BatchUploadStatus;
  summaryText?: string;
  errorText?: string;
  result?: ScoreCsvResponse;
}
