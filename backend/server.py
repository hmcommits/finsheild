"""
FINSHEILD — Fraud Intelligence | FastAPI Live Scoring, TreeSHAP XAI, Counterfactual & Copilot Backend
====================================================================================================
Runs the `solution_v2.py` CPU ensemble (XGBoost + CatBoost + ExtraTrees) with native TreeSHAP XAI.
Run from project root:
  uvicorn backend.server:app --host 127.0.0.1 --port 8000 --reload
"""

from __future__ import annotations

import io
import json
import logging
import math
import os
import sys
from contextlib import asynccontextmanager
from itertools import combinations
from pathlib import Path
from typing import Any, Literal, Optional

import joblib
import numpy as np
import pandas as pd
from dotenv import load_dotenv
from fastapi import FastAPI, File, HTTPException, UploadFile
from fastapi.middleware.cors import CORSMiddleware
from fastapi.responses import FileResponse
from pydantic import BaseModel, Field

BACKEND_DIR = Path(__file__).resolve().parent
PROJECT_ROOT = BACKEND_DIR.parent
if str(PROJECT_ROOT) not in sys.path:
    sys.path.insert(0, str(PROJECT_ROOT))
if str(BACKEND_DIR) not in sys.path:
    sys.path.insert(0, str(BACKEND_DIR))

from backend.export_artifacts import (  # noqa: E402
    build_risk_memo,
    compute_treeshap_matrix,
    extract_triggers,
    feats_cat,
    feats_onehot,
    format_xai_top_k,
)
from backend.llm_copilot import FraudCopilot  # noqa: E402

logging.basicConfig(
    level=logging.INFO,
    format="%(asctime)s [%(levelname)s] %(name)s: %(message)s",
)
logger = logging.getLogger("finsheild.server")

load_dotenv(PROJECT_ROOT / ".env")
load_dotenv(BACKEND_DIR / ".env")

BUNDLE_PATH = BACKEND_DIR / "model_bundle.joblib"
DASHBOARD_JSON_PATH = PROJECT_ROOT / "frontend" / "public" / "data" / "dashboard_data.json"
PREDICTIONS_CSV_PATH = PROJECT_ROOT / "data" / "predictions.csv"
TEST_CSV_PATH = PROJECT_ROOT / "data" / "test.csv"
SAMPLE_SUB_CSV_PATH = PROJECT_ROOT / "data" / "sample_submission.csv"

REQUIRED_RAW_FEATURE_COLS = [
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
]
REQUIRED_TEST_CSV_COLS = ["transaction_id", *REQUIRED_RAW_FEATURE_COLS]
NUMERIC_COLS = [
    "amount",
    "average_transaction_amount",
    "transaction_hour",
    "new_device",
    "failed_attempts",
    "location_risk",
    "merchant_risk",
    "account_age_days",
    "previous_transactions",
    "transactions_last_1h",
    "international_transaction",
]


class AppState:
    bundle: dict[str, Any] = {}
    dashboard_data: dict[str, Any] = {}
    ref_test_scores: np.ndarray = np.array([], dtype=float)
    sample_submission_ids: list[str] = []
    copilot: FraudCopilot | None = None


state = AppState()


@asynccontextmanager
async def lifespan(_app: FastAPI):
    if not BUNDLE_PATH.exists():
        raise RuntimeError(f"Model bundle not found at {BUNDLE_PATH}. Run export_artifacts.py first.")
    if not DASHBOARD_JSON_PATH.exists():
        raise RuntimeError(f"Dashboard JSON not found at {DASHBOARD_JSON_PATH}. Run export_artifacts.py first.")

    bundle = joblib.load(BUNDLE_PATH)
    # Enforce single-process CPU inference for minimal latency on small batches
    for m in bundle.get("et_models", []):
        if hasattr(m, "named_steps") and "extratreesclassifier" in m.named_steps:
            m.named_steps["extratreesclassifier"].n_jobs = 1
        if hasattr(m, "named_steps") and "simpleimputer" in m.named_steps:
            imp = m.named_steps["simpleimputer"]
            if not hasattr(imp, "_fill_dtype") and hasattr(imp, "_fit_dtype"):
                imp._fill_dtype = imp._fit_dtype
    for m in bundle.get("xgb_models", []):
        m.set_params(device="cpu", n_jobs=1)

    state.bundle = bundle
    with open(DASHBOARD_JSON_PATH, "r", encoding="utf-8") as f:
        state.dashboard_data = json.load(f)

    test_txs = state.dashboard_data.get("test_transactions", [])
    state.ref_test_scores = np.array([float(t["p_blend"]) for t in test_txs], dtype=float)

    if SAMPLE_SUB_CSV_PATH.exists():
        ss_df = pd.read_csv(SAMPLE_SUB_CSV_PATH)
        state.sample_submission_ids = ss_df["transaction_id"].astype(str).tolist()

    state.copilot = FraudCopilot(state.dashboard_data, background_discovery=True)
    logger.info(
        "Loaded model bundle (%s, thr=%.3f, flag_rate=%.4f) & dashboard_data.json (%d test rows).",
        state.dashboard_data.get("meta", {}).get("ensemble_label", "XGB+Cat+ET"),
        float(state.bundle["chosen_threshold"]),
        float(state.bundle["flag_rate"]),
        len(test_txs),
    )
    yield


def _build_allowed_origins() -> list[str]:
    origins = ["http://localhost:3000", "http://127.0.0.1:3000"]
    raw_extra = ",".join(
        val for val in (os.getenv("ALLOWED_ORIGINS", ""), os.getenv("FRONTEND_URL", "")) if val
    )
    for item in raw_extra.split(","):
        cleaned = item.strip().rstrip("/")
        if cleaned and cleaned not in origins:
            origins.append(cleaned)
    return origins


app = FastAPI(
    title="FINSHEILD Fraud Intelligence & Model-Defense API",
    version="2.0.0",
    lifespan=lifespan,
)

_origin_regex = os.getenv("ALLOWED_ORIGIN_REGEX", r"https://.*\.vercel\.app").strip() or None

app.add_middleware(
    CORSMiddleware,
    allow_origins=_build_allowed_origins(),
    allow_origin_regex=_origin_regex,
    allow_credentials=False,
    allow_methods=["*"],
    allow_headers=["*"],
)


class PredictRequest(BaseModel):
    amount: float = Field(..., ge=0.0)
    average_transaction_amount: Optional[float] = Field(default=None, ge=0.0)
    transaction_hour: int = Field(..., ge=0, le=23)
    transaction_type: str = Field(..., min_length=1)
    device_type: Optional[str] = Field(default=None)
    new_device: int = Field(..., ge=0, le=1)
    failed_attempts: int = Field(..., ge=0)
    location_risk: Optional[float] = Field(default=None, ge=0.0, le=100.0)
    merchant_risk: Optional[float] = Field(default=None, ge=0.0, le=100.0)
    account_age_days: int = Field(..., ge=0)
    previous_transactions: int = Field(..., ge=0)
    transactions_last_1h: int = Field(..., ge=0)
    international_transaction: int = Field(..., ge=0, le=1)


class CopilotHistoryItem(BaseModel):
    role: Literal["user", "assistant", "model"]
    content: str


class CopilotContext(BaseModel):
    active_screen: Optional[str] = None
    selected_transaction_id: Optional[str] = None


class CopilotRequest(BaseModel):
    message: str = Field(..., min_length=1)
    history: list[CopilotHistoryItem] = Field(default_factory=list)
    context: Optional[CopilotContext] = None


def _clean_row_dict(raw: dict[str, Any]) -> dict[str, Any]:
    """Normalize nullable values so 1-row DataFrames match pd.read_csv behavior."""
    cleaned = dict(raw)
    for col in ("average_transaction_amount", "location_risk", "merchant_risk"):
        val = cleaned.get(col)
        if val is None or (isinstance(val, float) and math.isnan(val)):
            cleaned[col] = np.nan
        else:
            fval = float(val)
            if col == "average_transaction_amount" and fval <= 0.0:
                fval = 1.0
            cleaned[col] = fval

    dev = cleaned.get("device_type")
    if dev is None or str(dev).strip() in ("", "Missing", "None", "nan"):
        cleaned["device_type"] = np.nan
    else:
        cleaned["device_type"] = str(dev).strip()

    cleaned["transaction_type"] = str(cleaned["transaction_type"]).strip()
    return cleaned


def _build_feature_df(rows: list[dict[str, Any]]) -> pd.DataFrame:
    normalized = [_clean_row_dict(r) for r in rows]
    df = pd.DataFrame(normalized)
    for col in NUMERIC_COLS:
        df[col] = pd.to_numeric(df[col], errors="coerce").astype(float)
    return df


def _score_dataframe(
    df: pd.DataFrame,
) -> tuple[np.ndarray, np.ndarray, np.ndarray, np.ndarray, pd.DataFrame, pd.DataFrame]:
    bundle = state.bundle
    xg = feats_onehot(df, columns=bundle["onehot_feature_names"])
    xc = feats_cat(df, columns=bundle["cat_feature_names"])

    p_xgb = np.mean([m.predict_proba(xg)[:, 1] for m in bundle["xgb_models"]], axis=0)
    p_cat = np.mean([m.predict_proba(xc)[:, 1] for m in bundle["cat_models"]], axis=0)
    p_et = np.mean([m.predict_proba(xg)[:, 1] for m in bundle["et_models"]], axis=0)

    weights = bundle["weights"]
    w_xgb = float(weights["xgboost"])
    w_cat = float(weights["catboost"])
    w_et = float(weights["extratrees"])

    p_blend = w_xgb * p_xgb + w_cat * p_cat + w_et * p_et
    return p_blend, p_xgb, p_cat, p_et, xg, xc


def _safe_extract_triggers(row: pd.Series) -> list[str]:
    patched = row.copy()
    defaults = {
        "new_device": 0,
        "international_transaction": 0,
        "transaction_hour": 12,
        "failed_attempts": 0,
        "transactions_last_1h": 0,
        "account_age_days": 365,
        "amount": 0.0,
    }
    for col, default_val in defaults.items():
        if pd.isna(patched.get(col)):
            patched[col] = default_val
    return extract_triggers(patched)


def _generate_counterfactuals(
    base_row: dict[str, Any],
    base_p_blend: float,
    base_fraud: int,
    threshold: float,
) -> list[dict[str, Any]]:
    medians = state.bundle.get("train_medians", {})
    avg_ref = base_row.get("average_transaction_amount")
    if avg_ref is None or (isinstance(avg_ref, float) and math.isnan(avg_ref)) or float(avg_ref) <= 0:
        avg_ref = float(medians.get("average_transaction_amount", 295.87))
    else:
        avg_ref = float(avg_ref)

    amount = float(base_row["amount"])
    hour = int(base_row["transaction_hour"])
    new_dev = int(base_row["new_device"])
    intl = int(base_row["international_transaction"])
    fa = int(base_row["failed_attempts"])
    tx_1h = int(base_row["transactions_last_1h"])
    acct_age = int(base_row["account_age_days"])
    tx_type = str(base_row["transaction_type"])
    dev_type = base_row.get("device_type")
    loc_risk = base_row.get("location_risk")
    mer_risk = base_row.get("merchant_risk")

    loc_str = "Null" if loc_risk is None or (isinstance(loc_risk, float) and math.isnan(loc_risk)) else f"{float(loc_risk):.0f}"
    mer_str = "Null" if mer_risk is None or (isinstance(mer_risk, float) and math.isnan(mer_risk)) else f"{float(mer_risk):.0f}"
    dev_str = "Missing" if not dev_type or (isinstance(dev_type, float) and math.isnan(dev_type)) else str(dev_type)

    candidates: list[tuple[str, str, str, dict[str, Any]]] = []

    if base_fraud == 1:
        if new_dev == 1:
            candidates.append(("new_device", "Known Device", "Switch to Known Device (new_device: 1 → 0)", {"new_device": 0}))
        if intl == 1:
            candidates.append(("international_transaction", "Domestic Tx", "Make Domestic Transaction (international_transaction: 1 → 0)", {"international_transaction": 0}))
        if hour <= 4 or hour >= 23:
            candidates.append(("transaction_hour", "Daytime Hour (14:00)", f"Shift to Daytime Window (transaction_hour: {hour:02d} → 14)", {"transaction_hour": 14}))
        if fa > 0:
            candidates.append(("failed_attempts", "0 Failed Logins", f"Clear Failed Auth Attempts (failed_attempts: {fa} → 0)", {"failed_attempts": 0}))
        if amount > avg_ref * 1.1:
            norm_amt = round(avg_ref, 2)
            candidates.append(("amount", "1.0× Avg Spend", f"Normalize Spend to 1.0× Avg (amount: ${amount:,.0f} → ${norm_amt:,.0f})", {"amount": norm_amt}))
        if loc_risk is None or (isinstance(loc_risk, float) and math.isnan(loc_risk)) or float(loc_risk) > 25.0:
            candidates.append(("location_risk", "Location Risk → 25", f"Lower Location Risk to Safe Baseline (location_risk: {loc_str} → 25)", {"location_risk": 25.0}))
        if mer_risk is None or (isinstance(mer_risk, float) and math.isnan(mer_risk)) or float(mer_risk) > 25.0:
            candidates.append(("merchant_risk", "Merchant Risk → 25", f"Lower Merchant Risk to Safe Baseline (merchant_risk: {mer_str} → 25)", {"merchant_risk": 25.0}))
        if tx_1h > 0:
            candidates.append(("transactions_last_1h", "Zero 1h Burst", f"Clear 1h Velocity Burst (transactions_last_1h: {tx_1h} → 0)", {"transactions_last_1h": 0}))
        if acct_age < 365:
            candidates.append(("account_age_days", "Mature Account (730d)", f"Mature Account History (account_age_days: {acct_age} → 730)", {"account_age_days": 730}))
        if tx_type == "Wallet":
            candidates.append(("transaction_type", "Card Channel", "Switch Channel to Card (transaction_type: Wallet → Card)", {"transaction_type": "Card"}))
        if dev_str in ("Other", "Mac", "Missing"):
            candidates.append(("device_type", "Trusted Android", f"Switch to Standard Mobile Device (device_type: {dev_str} → Android)", {"device_type": "Android"}))
    else:
        if new_dev == 0:
            candidates.append(("new_device", "New Device (1)", "Simulate Unrecognized Device (new_device: 0 → 1)", {"new_device": 1}))
        if intl == 0:
            candidates.append(("international_transaction", "International (1)", "Simulate Cross-Border Tx (international_transaction: 0 → 1)", {"international_transaction": 1}))
        if not (hour <= 4 or hour >= 23):
            candidates.append(("transaction_hour", "Late Night (02:00)", f"Shift to Late-Night Window (transaction_hour: {hour:02d} → 02)", {"transaction_hour": 2}))
        if fa < 2:
            candidates.append(("failed_attempts", "Failed Auth (2)", f"Simulate Failed Auth Attempts (failed_attempts: {fa} → 2)", {"failed_attempts": 2}))
        if amount < avg_ref * 3.8:
            spike_amt = round(avg_ref * 4.0, 2)
            candidates.append(("amount", "4.0× Avg Spend", f"Spike Spend to 4.0× Avg (amount: ${amount:,.0f} → ${spike_amt:,.0f})", {"amount": spike_amt}))
        if loc_risk is None or (isinstance(loc_risk, float) and math.isnan(loc_risk)) or float(loc_risk) < 85.0:
            candidates.append(("location_risk", "Location Risk → 85", f"Elevate Location Risk (location_risk: {loc_str} → 85)", {"location_risk": 85.0}))
        if mer_risk is None or (isinstance(mer_risk, float) and math.isnan(mer_risk)) or float(mer_risk) < 85.0:
            candidates.append(("merchant_risk", "Merchant Risk → 85", f"Elevate Merchant Risk (merchant_risk: {mer_str} → 85)", {"merchant_risk": 85.0}))
        if tx_1h < 4:
            candidates.append(("transactions_last_1h", "4 Tx / 1h Burst", f"Simulate 1h Velocity Burst (transactions_last_1h: {tx_1h} → 4)", {"transactions_last_1h": 4}))
        if acct_age >= 90:
            candidates.append(("account_age_days", "New Account (30d)", f"Simulate New Account (account_age_days: {acct_age} → 30)", {"account_age_days": 30}))
        if tx_type != "Wallet":
            candidates.append(("transaction_type", "Wallet Channel", f"Switch Channel to Wallet (transaction_type: {tx_type} → Wallet)", {"transaction_type": "Wallet"}))

    if not candidates:
        return []

    single_rows = [{**base_row, **patch} for _, _, _, patch in candidates]
    p_singles, _, _, _, _, _ = _score_dataframe(_build_feature_df(single_rows))

    single_flips: list[dict[str, Any]] = []
    scored_singles: list[tuple[float, str, str, dict[str, Any]]] = []

    for idx, (field_key, short_lbl, title, patch) in enumerate(candidates):
        new_p = float(p_singles[idx])
        new_f = int(new_p >= threshold)
        gain = (base_p_blend - new_p) if base_fraud == 1 else (new_p - base_p_blend)
        scored_singles.append((gain, field_key, short_lbl, patch))
        if new_f != base_fraud:
            single_flips.append(
                {
                    "title": title,
                    "patch": patch,
                    "new_p_blend": round(new_p, 4),
                    "new_fraud": new_f,
                    "_delta": abs(new_p - base_p_blend),
                }
            )

    single_flips.sort(key=lambda item: item["_delta"])
    selected: list[dict[str, Any]] = [
        {k: v for k, v in item.items() if k != "_delta"} for item in single_flips[:3]
    ]
    if len(selected) >= 3:
        return selected

    top_drivers = sorted(scored_singles, key=lambda x: -x[0])[:5]
    pair_specs: list[tuple[str, dict[str, Any]]] = []
    for (_g1, k1, lbl1, p1), (_g2, k2, lbl2, p2) in combinations(top_drivers, 2):
        if k1 == k2:
            continue
        merged_patch = {**p1, **p2}
        pair_title = (
            f"Combined 2-Step Fix: {lbl1} + {lbl2}"
            if base_fraud == 1
            else f"Combined 2-Factor Escalation: {lbl1} + {lbl2}"
        )
        pair_specs.append((pair_title, merged_patch))

    if pair_specs:
        pair_rows = [{**base_row, **patch} for _, patch in pair_specs]
        p_pairs, _, _, _, _, _ = _score_dataframe(_build_feature_df(pair_rows))
        pair_flips: list[dict[str, Any]] = []
        for idx, (title, patch) in enumerate(pair_specs):
            new_p = float(p_pairs[idx])
            new_f = int(new_p >= threshold)
            if new_f != base_fraud:
                pair_flips.append(
                    {
                        "title": title,
                        "patch": patch,
                        "new_p_blend": round(new_p, 4),
                        "new_fraud": new_f,
                        "_delta": abs(new_p - base_p_blend),
                    }
                )
        pair_flips.sort(key=lambda item: item["_delta"])
        for item in pair_flips:
            if len(selected) >= 3:
                break
            selected.append({k: v for k, v in item.items() if k != "_delta"})

    if len(selected) < 3 and len(top_drivers) >= 3:
        triple_specs: list[tuple[str, dict[str, Any]]] = []
        for combo in combinations(top_drivers[:4], 3):
            merged_patch: dict[str, Any] = {}
            labels: list[str] = []
            for _, _, lbl, p in combo:
                merged_patch.update(p)
                labels.append(lbl)
            triple_specs.append((f"Multi-Factor Shift: {' + '.join(labels)}", merged_patch))

        triple_rows = [{**base_row, **patch} for _, patch in triple_specs]
        p_triples, _, _, _, _, _ = _score_dataframe(_build_feature_df(triple_rows))
        triple_flips: list[dict[str, Any]] = []
        for idx, (title, patch) in enumerate(triple_specs):
            new_p = float(p_triples[idx])
            new_f = int(new_p >= threshold)
            if new_f != base_fraud:
                triple_flips.append(
                    {
                        "title": title,
                        "patch": patch,
                        "new_p_blend": round(new_p, 4),
                        "new_fraud": new_f,
                        "_delta": abs(new_p - base_p_blend),
                    }
                )
        triple_flips.sort(key=lambda item: item["_delta"])
        for item in triple_flips:
            if len(selected) >= 3:
                break
            selected.append({k: v for k, v in item.items() if k != "_delta"})

    return selected


# ---------------------------------------------------------------------------
# API Endpoints
# ---------------------------------------------------------------------------
@app.get("/")
def root() -> dict[str, str]:
    return {
        "service": "FINSHEILD Fraud Intelligence & Model-Defense API",
        "status": "ok",
        "health": "/api/health",
    }


@app.get("/api/health")
def health() -> dict[str, Any]:
    model_loaded = bool(
        state.bundle
        and "xgb_models" in state.bundle
        and "cat_models" in state.bundle
        and "et_models" in state.bundle
    )
    threshold = float(state.bundle.get("chosen_threshold", 0.172))
    meta = state.dashboard_data.get("meta", {})
    status_snapshot = (
        state.copilot.status_snapshot()
        if state.copilot
        else {
            "provider": "deterministic_fallback",
            "model": "finsheild-grounded-rules-v1",
            "discovery_pending": False,
        }
    )
    return {
        "status": "ok",
        "model_loaded": model_loaded,
        "pipeline_version": state.bundle.get("pipeline_version", "solution_v2"),
        "ensemble_label": meta.get("ensemble_label", "XGBoost + CatBoost + ExtraTrees"),
        "blend_weights": state.bundle.get("weights", {}),
        "threshold": round(threshold, 4),
        "llm_provider": status_snapshot["provider"],
        "llm_model": status_snapshot["model"],
        "llm_discovery_pending": status_snapshot["discovery_pending"],
    }


@app.post("/api/predict")
def predict(req: PredictRequest) -> dict[str, Any]:
    if not state.bundle:
        raise HTTPException(status_code=503, detail="Model bundle is not loaded.")

    raw_row = req.model_dump()
    df = _build_feature_df([raw_row])
    p_blend_arr, p_xgb_arr, p_cat_arr, p_et_arr, xg, xc = _score_dataframe(df)

    p_blend = float(p_blend_arr[0])
    p_xgb = float(p_xgb_arr[0])
    p_cat = float(p_cat_arr[0])
    p_et = float(p_et_arr[0])
    threshold = float(state.bundle["chosen_threshold"])
    fraud = int(p_blend >= threshold)

    weights = state.bundle["weights"]
    shap_matrix = compute_treeshap_matrix(
        xgb_models=state.bundle["xgb_models"],
        cat_models=state.bundle["cat_models"],
        xg_df=xg,
        xc_df=xc,
        canonical_features=state.bundle["canonical_feature_names"],
        w_xgb=float(weights["xgboost"]),
        w_cat=float(weights["catboost"]),
    )
    xai_contributions = format_xai_top_k(
        shap_matrix[0],
        list(state.bundle["canonical_feature_names"]),
        top_k=8,
    )

    triggers = _safe_extract_triggers(df.iloc[0])
    ref_total = max(len(state.ref_test_scores), 1)
    virtual_rank = min(1 + int(np.sum(state.ref_test_scores > p_blend)), ref_total)
    risk_memo = build_risk_memo(fraud, p_blend, virtual_rank, ref_total, xai_contributions)
    counterfactuals = _generate_counterfactuals(raw_row, p_blend, fraud, threshold)

    return {
        "p_blend": round(p_blend, 4),
        "p_xgb": round(p_xgb, 4),
        "p_cat": round(p_cat, 4),
        "p_et": round(p_et, 4),
        "weights": weights,
        "fraud": fraud,
        "threshold": round(threshold, 4),
        "triggers": triggers,
        "xai_contributions": xai_contributions,
        "risk_memo": risk_memo,
        "counterfactuals": counterfactuals,
    }


@app.post("/api/score-csv")
async def score_csv(file: UploadFile = File(...)) -> dict[str, Any]:
    if not state.bundle:
        raise HTTPException(status_code=503, detail="Model bundle is not loaded.")

    raw_bytes = await file.read()
    if not raw_bytes:
        raise HTTPException(status_code=400, detail="Uploaded CSV file is empty.")

    try:
        df = pd.read_csv(io.BytesIO(raw_bytes))
    except Exception as exc:
        raise HTTPException(status_code=400, detail=f"Failed to parse CSV: {exc}") from exc

    missing_cols = [c for c in REQUIRED_TEST_CSV_COLS if c not in df.columns]
    if missing_cols:
        raise HTTPException(
            status_code=400,
            detail=f"Missing required column(s): {', '.join(missing_cols)}. Expected test.csv schema.",
        )

    if len(df) == 0:
        raise HTTPException(status_code=400, detail="Uploaded CSV contains 0 data rows.")

    score_df = df.copy()
    for col in NUMERIC_COLS:
        score_df[col] = pd.to_numeric(score_df[col], errors="coerce").astype(float)
    zero_avg = score_df["average_transaction_amount"] <= 0
    if zero_avg.any():
        score_df.loc[zero_avg, "average_transaction_amount"] = 1.0

    p_blend, p_xgb, p_cat, p_et, _, _ = _score_dataframe(score_df)
    threshold = float(state.bundle["chosen_threshold"])
    flag_rate = float(state.bundle["flag_rate"])

    if len(score_df) >= 100:
        k_topk = int(round(flag_rate * len(score_df)))
        preds = np.zeros(len(score_df), dtype=int)
        if k_topk > 0:
            preds[np.argsort(-p_blend)[:k_topk]] = 1
        cutoff_rule = f"top_k ({k_topk}/{len(score_df)} @ {flag_rate * 100:.2f}%)"
    else:
        preds = (p_blend >= threshold).astype(int)
        cutoff_rule = f"probability_threshold (>= {threshold:.3f})"

    sub_df = pd.DataFrame(
        {
            "transaction_id": df["transaction_id"].astype(str),
            "fraud": preds.astype(int),
        }
    )
    csv_content = sub_df.to_csv(index=False)

    fraud_rate = float(sub_df["fraud"].mean())
    fraud_rate_sane = bool(0.01 <= fraud_rate <= 0.40) if len(sub_df) >= 20 else True
    matches_sample_sub = bool(
        state.sample_submission_ids
        and len(sub_df) == len(state.sample_submission_ids)
        and sub_df["transaction_id"].tolist() == state.sample_submission_ids
    )

    validation_checks = {
        "columns_ok": list(sub_df.columns) == ["transaction_id", "fraud"],
        "row_count": bool(len(sub_df) == len(df) and len(sub_df) > 0),
        "zero_nulls_ok": int(sub_df.isnull().sum().sum()) == 0,
        "binary_only_ok": bool(sub_df["fraud"].isin([0, 1]).all()),
        "unique_ids_ok": bool(sub_df["transaction_id"].is_unique),
        "fraud_rate_sane": fraud_rate_sane,
    }

    ranks = pd.Series(p_blend).rank(ascending=False, method="first").astype(int).values
    top_indices = np.argsort(-p_blend)[:50]
    preview_rows: list[dict[str, Any]] = []
    for idx in top_indices:
        row = score_df.iloc[int(idx)]
        avg_amt = row["average_transaction_amount"]
        amt_val = row["amount"]
        amt_ratio = (
            round(float(amt_val) / float(avg_amt), 2)
            if pd.notna(amt_val) and pd.notna(avg_amt) and float(avg_amt) > 0
            else None
        )
        preview_rows.append(
            {
                "transaction_id": str(df["transaction_id"].iloc[int(idx)]),
                "rank": int(ranks[int(idx)]),
                "fraud": int(preds[int(idx)]),
                "p_blend": round(float(p_blend[int(idx)]), 4),
                "p_xgb": round(float(p_xgb[int(idx)]), 4),
                "p_cat": round(float(p_cat[int(idx)]), 4),
                "p_et": round(float(p_et[int(idx)]), 4),
                "amount": round(float(amt_val), 2) if pd.notna(amt_val) else None,
                "amt_ratio": amt_ratio,
                "transaction_hour": int(row["transaction_hour"]) if pd.notna(row["transaction_hour"]) else None,
                "transaction_type": str(row["transaction_type"]) if pd.notna(row["transaction_type"]) else "Unknown",
                "device_type": str(row["device_type"]) if pd.notna(row["device_type"]) else "Missing",
                "triggers": _safe_extract_triggers(row),
            }
        )

    summary = {
        "rows_scored": int(len(sub_df)),
        "flagged_count": int(sub_df["fraud"].sum()),
        "legit_count": int((sub_df["fraud"] == 0).sum()),
        "flagged_rate": round(fraud_rate, 4),
        "cutoff_rule": cutoff_rule,
        "threshold": round(threshold, 4),
        "matches_sample_submission": matches_sample_sub,
        "all_checks_passed": bool(all(validation_checks.values())),
    }

    return {
        "summary": summary,
        "validation_checks": validation_checks,
        "preview_rows": preview_rows,
        "csv_content": csv_content,
    }


@app.get("/api/download-predictions")
def download_predictions() -> FileResponse:
    if not PREDICTIONS_CSV_PATH.exists():
        raise HTTPException(status_code=404, detail="Validated predictions.csv not found in data/.")
    return FileResponse(
        path=PREDICTIONS_CSV_PATH,
        media_type="text/csv",
        filename="predictions.csv",
        headers={"Content-Disposition": 'attachment; filename="predictions.csv"'},
    )


@app.get("/api/download-test-csv")
def download_test_csv() -> FileResponse:
    if not TEST_CSV_PATH.exists():
        raise HTTPException(status_code=404, detail="Input test.csv not found in data/.")
    return FileResponse(
        path=TEST_CSV_PATH,
        media_type="text/csv",
        filename="test.csv",
        headers={"Content-Disposition": 'attachment; filename="test.csv"'},
    )


@app.post("/api/copilot")
def copilot(req: CopilotRequest) -> dict[str, Any]:
    if state.copilot is None:
        raise HTTPException(status_code=503, detail="Copilot is not initialized.")

    history_dicts = [{"role": h.role, "content": h.content} for h in req.history]
    ctx_dict = req.context.model_dump() if req.context else {}
    return state.copilot.answer(req.message, history=history_dicts, context=ctx_dict)


if __name__ == "__main__":
    import uvicorn

    port = int(os.getenv("PORT", "8000"))
    uvicorn.run("backend.server:app", host="0.0.0.0", port=port, reload=False)
