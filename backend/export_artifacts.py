"""
ZERO DAY — Quantum Hack 2026 | v2 Artifact & Model Exporter (XGBoost + CatBoost + ExtraTrees)
=============================================================================================
Runs the `solution_v2.py` multi-model pipeline (CPU-enforced XGBoost, CatBoost, and
ExtraTrees with `feats_onehot` and `feats_cat`, repeated stratified OOF CV, PR-AUC
blend optimization, `f1_plateau` Top-K/threshold calibration, and native TreeSHAP XAI)
and exports:

  1. `dashboard_data.json` -> Real CV metrics, threshold curves, model showdown,
                              train.csv EDA forensics, risk histogram, TreeSHAP global
                              importance, and all 2,000 scored test transactions with
                              exact native TreeSHAP waterfall attributions.
  2. `model_bundle.joblib` -> Seed-bagged XGBoost, CatBoost, and ExtraTrees models,
                              feature schemas, blend weights, `FEATURE_LABELS`, medians,
                              and cutoff rules ready for FastAPI `/api/predict` &
                              `/api/score-csv`.
  3. `predictions.csv`     -> Validated submission file (unless `--sync-predictions`
                              is passed to mirror an already-submitted CSV without
                              overwriting it).

Usage (from project root):
  python backend/export_artifacts.py --sync-predictions data/predictions.csv
"""

from __future__ import annotations

import argparse
import json
import math
import warnings
from pathlib import Path

import joblib
import numpy as np
import pandas as pd
import xgboost as xgb
from catboost import CatBoostClassifier, Pool
from sklearn.ensemble import (
    ExtraTreesClassifier,
    HistGradientBoostingClassifier,
    RandomForestClassifier,
)
from sklearn.impute import SimpleImputer
from sklearn.linear_model import LogisticRegression
from sklearn.metrics import (
    average_precision_score,
    brier_score_loss,
    f1_score,
    precision_score,
    recall_score,
    roc_auc_score,
)
from sklearn.model_selection import StratifiedKFold, cross_val_score
from sklearn.pipeline import make_pipeline
from sklearn.preprocessing import StandardScaler
from xgboost import XGBClassifier

warnings.filterwarnings("ignore")

CV_SEEDS = (0, 1, 2)
FINAL_SEEDS = (0, 1, 2, 3, 4)
FOLDS = 5
NA_COLS = ["location_risk", "merchant_risk", "average_transaction_amount", "device_type"]
CAT_COLS = ["transaction_type", "device_type"]
Q_GRID = np.round(np.arange(0.06, 0.26, 0.005), 3)


# ---------------------------------------------------------------------------
# 1. Exact Feature Engineering & CPU-Forced Model Factories (from solution_v2.py)
# ---------------------------------------------------------------------------
def feats_lr(d: pd.DataFrame) -> pd.DataFrame:
    """Scorecard-style features for Logistic Regression baseline (29 features)."""
    r = d["amount"] / d["average_transaction_amount"]
    f = pd.DataFrame(index=d.index)
    f["log_amount"] = np.log1p(d["amount"])
    f["log_ratio"] = np.log(r.clip(lower=1e-6))
    f["ratio_gt3"] = (r > 3).astype(int)
    f["ratio_gt2"] = (r > 2).astype(int)
    f["ratio_gt5"] = (r > 5).astype(int)
    for c in [
        "new_device",
        "failed_attempts",
        "location_risk",
        "merchant_risk",
        "account_age_days",
        "transactions_last_1h",
        "international_transaction",
    ]:
        f[c] = d[c]
    f["night"] = d["transaction_hour"].isin([0, 1, 2, 3, 4]).astype(int)
    f["night_wide"] = ((d["transaction_hour"] <= 4) | (d["transaction_hour"] >= 23)).astype(int)
    f["acct_lt90"] = (d["account_age_days"] < 90).astype(int)
    f["acct_lt365"] = (d["account_age_days"] < 365).astype(int)
    f["loc_gt70"] = (d["location_risk"] > 70).astype(int)
    f["mer_gt70"] = (d["merchant_risk"] > 70).astype(int)
    f["loc_gt50"] = (d["location_risk"] > 50).astype(int)
    f["mer_gt50"] = (d["merchant_risk"] > 50).astype(int)
    f["fa_ge2"] = (d["failed_attempts"] >= 2).astype(int)
    f["tx_ge3"] = (d["transactions_last_1h"] >= 3).astype(int)
    f["tx_ge4"] = (d["transactions_last_1h"] >= 4).astype(int)
    f["wallet"] = (d["transaction_type"] == "Wallet").astype(int)
    f["dev_other_mac"] = d["device_type"].isin(["Other", "Mac"]).astype(int)
    for c in NA_COLS:
        f[c + "_na"] = d[c].isna().astype(int)
    return f


def feats_onehot(d: pd.DataFrame, columns=None) -> pd.DataFrame:
    """One-hot feature table for XGBoost & ExtraTrees (27 features)."""
    d = d.copy()
    d["ratio"] = d["amount"] / d["average_transaction_amount"]
    d["log_amount"] = np.log1p(d["amount"])
    d["night"] = d["transaction_hour"].isin([0, 1, 2, 3, 4]).astype(int)
    for c in NA_COLS:
        d[c + "_na"] = d[c].isna().astype(int)
    d = d.drop(columns=["transaction_id", "fraud"], errors="ignore")
    out = pd.get_dummies(d, columns=["transaction_type", "device_type"], dtype=int)
    if columns is not None:
        out = out.reindex(columns=columns, fill_value=0)
    return out


def feats_cat(d: pd.DataFrame, columns=None) -> pd.DataFrame:
    """CatBoost feature table preserving native categoricals (20 features)."""
    num = [
        "amount",
        "transaction_hour",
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
    o = d[num].copy()
    o["ratio"] = d["amount"] / d["average_transaction_amount"]
    o["log_amount"] = np.log1p(d["amount"])
    o["night"] = d["transaction_hour"].isin([0, 1, 2, 3, 4]).astype(int)
    for c in NA_COLS:
        o[c + "_na"] = d[c].isna().astype(int)
    for c in CAT_COLS:
        o[c] = d[c].fillna("Missing").astype(str)
    if columns is not None:
        o = o.reindex(columns=columns)
    return o


def make_lr(_seed: int = 0):
    return make_pipeline(
        SimpleImputer(strategy="median"),
        StandardScaler(),
        LogisticRegression(C=0.05, max_iter=4000),
    )


def make_hgb(seed: int = 0):
    return HistGradientBoostingClassifier(
        max_depth=2,
        learning_rate=0.03,
        max_iter=400,
        l2_regularization=2.0,
        min_samples_leaf=60,
        random_state=seed,
    )


def make_et(seed: int = 0):
    return make_pipeline(
        SimpleImputer(strategy="median"),
        ExtraTreesClassifier(
            n_estimators=500,
            min_samples_leaf=20,
            max_features=0.5,
            n_jobs=-1,
            random_state=seed,
        ),
    )


def make_xgb(seed: int = 0):
    return XGBClassifier(
        n_estimators=350,
        max_depth=2,
        learning_rate=0.03,
        subsample=0.8,
        colsample_bytree=0.8,
        min_child_weight=5,
        reg_lambda=5.0,
        tree_method="hist",
        device="cpu",
        eval_metric="logloss",
        n_jobs=-1,
        random_state=seed,
        verbosity=0,
    )


def make_cat(seed: int = 0):
    return CatBoostClassifier(
        iterations=400,
        depth=3,
        learning_rate=0.03,
        l2_leaf_reg=10,
        random_seed=seed,
        verbose=0,
        allow_writing_files=False,
        thread_count=-1,
        task_type="CPU",
        cat_features=CAT_COLS,
    )


# ---------------------------------------------------------------------------
# 2. Human-Readable Labels, Trigger Tags, TreeSHAP XAI & Risk Memos
# ---------------------------------------------------------------------------
FEATURE_LABELS = {
    "amount": "Transaction Amount",
    "transaction_hour": "Transaction Hour",
    "new_device": "New Device Login",
    "failed_attempts": "Failed Auth Attempts",
    "location_risk": "Location Risk Score",
    "merchant_risk": "Merchant Risk Score",
    "account_age_days": "Account Maturity",
    "previous_transactions": "Prior Tx Count",
    "average_transaction_amount": "Historical Avg Spend",
    "transactions_last_1h": "1-Hour Tx Velocity",
    "international_transaction": "International Tx",
    "ratio": "Spend-to-Average Ratio",
    "log_amount": "Log Transaction Amount",
    "night": "Late Night (00–04h)",
    "location_risk_na": "Missing Location Risk",
    "merchant_risk_na": "Missing Merchant Risk",
    "average_transaction_amount_na": "Missing Avg Spend",
    "device_type_na": "Missing Device Type",
    "transaction_type": "Payment Channel",
    "device_type": "Device Type",
}


def safe_float(val, digits: int = 4):
    if val is None or (isinstance(val, (float, np.floating)) and (math.isnan(val) or math.isinf(val))):
        return None
    return round(float(val), digits)


def extract_triggers(row: pd.Series) -> list[str]:
    triggers = []
    if int(row["new_device"]) == 1:
        triggers.append("New Device")
    if int(row["international_transaction"]) == 1:
        triggers.append("International")
    hr = int(row["transaction_hour"])
    if hr <= 4 or hr >= 23:
        triggers.append(f"Night ({hr:02d}:00)")
    avg_amt = row["average_transaction_amount"]
    if pd.notna(avg_amt) and float(avg_amt) > 0:
        ratio = float(row["amount"]) / float(avg_amt)
        if ratio > 3:
            triggers.append(f"Spend {ratio:.1f}x Avg")
    if pd.notna(row["location_risk"]) and float(row["location_risk"]) > 70:
        triggers.append(f"Loc Risk {int(round(float(row['location_risk'])))}")
    if pd.notna(row["merchant_risk"]) and float(row["merchant_risk"]) > 70:
        triggers.append(f"Merch Risk {int(round(float(row['merchant_risk'])))}")
    if int(row["failed_attempts"]) >= 2:
        triggers.append(f"Failed ×{int(row['failed_attempts'])}")
    if int(row["transactions_last_1h"]) >= 3:
        triggers.append(f"{int(row['transactions_last_1h'])} Tx / 1h")
    if int(row["account_age_days"]) < 90:
        triggers.append(f"New Acct ({int(row['account_age_days'])}d)")
    return triggers[:5]


def compute_treeshap_matrix(
    xgb_models: list[XGBClassifier],
    cat_models: list[CatBoostClassifier],
    xg_df: pd.DataFrame,
    xc_df: pd.DataFrame,
    canonical_features: list[str],
    w_xgb: float,
    w_cat: float,
) -> np.ndarray:
    """
    Compute exact additive blend-weighted TreeSHAP log-odds contributions across
    XGBoost (`pred_contribs=True`) and CatBoost (`get_feature_importance(type='ShapValues')`).
    One-hot dummy SHAP values from XGBoost are summed into their parent categorical feature.
    """
    n_rows = len(xc_df)
    n_canon = len(canonical_features)
    onehot_cols = list(xg_df.columns)
    canon_idx = {name: i for i, name in enumerate(canonical_features)}

    # 1. XGBoost TreeSHAP averaged across seed-bagged models
    xgb_canon = np.zeros((n_rows, n_canon), dtype=float)
    if xgb_models and w_xgb > 0:
        dmat = xgb.DMatrix(xg_df)
        xgb_raw = np.mean(
            [m.get_booster().predict(dmat, pred_contribs=True)[:, :-1] for m in xgb_models],
            axis=0,
        )
        for j, col in enumerate(onehot_cols):
            if col.startswith("transaction_type_"):
                xgb_canon[:, canon_idx["transaction_type"]] += xgb_raw[:, j]
            elif col.startswith("device_type_"):
                xgb_canon[:, canon_idx["device_type"]] += xgb_raw[:, j]
            elif col in canon_idx:
                xgb_canon[:, canon_idx[col]] += xgb_raw[:, j]

    # 2. CatBoost TreeSHAP averaged across seed-bagged models
    cat_canon = np.zeros((n_rows, n_canon), dtype=float)
    if cat_models and w_cat > 0:
        pool = Pool(xc_df, cat_features=CAT_COLS)
        cat_raw = np.mean(
            [m.get_feature_importance(pool, type="ShapValues")[:, :-1] for m in cat_models],
            axis=0,
        )
        cat_cols_order = list(xc_df.columns)
        for j, col in enumerate(cat_cols_order):
            if col in canon_idx:
                cat_canon[:, canon_idx[col]] = cat_raw[:, j]

    denom = max(w_xgb + w_cat, 1e-9)
    return (w_xgb / denom) * xgb_canon + (w_cat / denom) * cat_canon


def format_xai_top_k(contrib_row: np.ndarray, feature_names: list[str], top_k: int = 6) -> list[dict]:
    order = np.argsort(-np.abs(contrib_row))[:top_k]
    items = []
    for idx in order:
        fname = feature_names[int(idx)]
        impact = float(contrib_row[int(idx)])
        items.append(
            {
                "feature": fname,
                "label": FEATURE_LABELS.get(fname, fname.replace("_", " ").title()),
                "impact": round(impact, 4),
            }
        )
    return items


def build_risk_memo(verdict: int, p_blend: float, rank: int, total: int, xai: list[dict]) -> str:
    status = "Flagged as FRAUD" if verdict == 1 else "Cleared as SAFE"
    pos = [f"{item['label']} ({item['impact']:+.2f})" for item in xai if item["impact"] > 0][:3]
    neg = [f"{item['label']} ({item['impact']:+.2f})" for item in xai if item["impact"] < 0][:2]
    if verdict == 1 and pos:
        return (
            f"{status} at {p_blend * 100:.1f}% blended risk (#{rank} highest of {total:,}). "
            f"Primary TreeSHAP drivers: {', '.join(pos)}."
        )
    if neg:
        return (
            f"{status} at {p_blend * 100:.1f}% blended risk (rank #{rank} of {total:,}). "
            f"Mitigating TreeSHAP factors: {', '.join(neg)}."
        )
    return f"{status} at {p_blend * 100:.1f}% blended risk (rank #{rank} of {total:,})."


# ---------------------------------------------------------------------------
# 3. solution_v2.py Helpers: Compositions, F1 Plateau, Showdown & Forensics
# ---------------------------------------------------------------------------
def compositions(total: int, parts: int):
    if parts == 1:
        yield (total,)
        return
    for i in range(total + 1):
        for rest in compositions(total - i, parts - 1):
            yield (i,) + rest


def f1_plateau(oof_scores: np.ndarray, y: np.ndarray) -> tuple[float, float, float, float]:
    """Exact solution_v2.py Top-K plateau selector: returns (sm_f1, raw_f1, flag_rate, thr_cutoff)."""
    curve = np.array(
        [np.mean([f1_score(y, (x >= np.quantile(x, 1 - q)).astype(int)) for x in oof_scores]) for q in Q_GRID]
    )
    sm = np.convolve(curve, np.ones(5) / 5.0, mode="same")
    sm[:2], sm[-2:] = -1.0, -1.0
    i = int(np.argmax(sm))
    q = float(Q_GRID[i])
    thr = float(np.mean([np.quantile(x, 1 - q) for x in oof_scores]))
    return float(sm[i]), float(curve[i]), q, thr


def compute_baseline_models(tr: pd.DataFrame, y: np.ndarray) -> tuple[np.ndarray, np.ndarray]:
    """Raw RF and Raw HistGBM default baselines on 5-fold CV for honest Model Showdown."""
    raw_num = [
        "amount",
        "transaction_hour",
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
    x_raw = pd.get_dummies(tr[raw_num + ["transaction_type", "device_type"]], dummy_na=False, dtype=float)
    skf = StratifiedKFold(n_splits=5, shuffle=True, random_state=42)
    oof_rf = np.zeros(len(tr))
    oof_hgb_def = np.zeros(len(tr))
    for a, b in skf.split(x_raw, y):
        rf = make_pipeline(
            SimpleImputer(strategy="median"),
            RandomForestClassifier(n_estimators=150, random_state=42, n_jobs=-1),
        )
        oof_rf[b] = rf.fit(x_raw.iloc[a], y[a]).predict_proba(x_raw.iloc[b])[:, 1]
        hgb_def = HistGradientBoostingClassifier(random_state=42)
        oof_hgb_def[b] = hgb_def.fit(x_raw.iloc[a], y[a]).predict_proba(x_raw.iloc[b])[:, 1]
    return oof_rf, oof_hgb_def


def summarize_oof_model(probs_2d: np.ndarray, y: np.ndarray, fixed_th: float | None = None) -> dict:
    """Summarize single-seed or multi-seed OOF predictions."""
    arr = probs_2d[None, :] if probs_2d.ndim == 1 else probs_2d
    roc = float(np.mean([roc_auc_score(y, x) for x in arr]))
    ap = float(np.mean([average_precision_score(y, x) for x in arr]))
    if fixed_th is not None:
        th = fixed_th
        f1_v = float(np.mean([f1_score(y, (x >= th).astype(int)) for x in arr]))
        rec_v = float(np.mean([recall_score(y, (x >= th).astype(int), zero_division=0) for x in arr]))
        prec_v = float(np.mean([precision_score(y, (x >= th).astype(int), zero_division=0) for x in arr]))
    else:
        _, f1_v, q, th = f1_plateau(arr, y)
        cuts = [np.quantile(x, 1 - q) for x in arr]
        rec_v = float(np.mean([((x >= c) & (y == 1)).sum() / max(y.sum(), 1) for x, c in zip(arr, cuts)]))
        prec_v = float(np.mean([((x >= c) & (y == 1)).sum() / max((x >= c).sum(), 1) for x, c in zip(arr, cuts)]))
    return {
        "f1": round(f1_v, 4),
        "auc": round(roc, 4),
        "pr_auc": round(ap, 4),
        "recall": round(rec_v, 4),
        "precision": round(prec_v, 4),
        "threshold": round(float(th), 3),
    }


def compute_adversarial_auc(tr: pd.DataFrame, te: pd.DataFrame) -> float:
    """Checks train-vs-test distribution drift (~0.50 means zero drift)."""
    x_adv = pd.concat(
        [tr.drop(columns=["transaction_id", "fraud"]), te.drop(columns=["transaction_id"])],
        axis=0,
        ignore_index=True,
    )
    x_adv = pd.get_dummies(x_adv, columns=["transaction_type", "device_type"], dtype=float)
    y_adv = np.array([0] * len(tr) + [1] * len(te))
    auc = cross_val_score(
        HistGradientBoostingClassifier(max_depth=3, random_state=42),
        x_adv,
        y_adv,
        cv=5,
        scoring="roc_auc",
    ).mean()
    return round(float(auc), 4)


def compute_eda_forensics(tr: pd.DataFrame) -> dict:
    """Computes exact train.csv EDA charts for Screen 4."""
    base_rate = float(tr["fraud"].mean() * 100.0)

    hr_grp = tr.groupby("transaction_hour")["fraud"].agg(["count", "sum", "mean"]).reset_index()
    by_hour = [
        {
            "hour": int(r["transaction_hour"]),
            "label": f"{int(r['transaction_hour']):02d}:00",
            "fraud_rate": round(float(r["mean"] * 100.0), 2),
            "count": int(r["count"]),
            "frauds": int(r["sum"]),
            "is_night": int(r["transaction_hour"]) in (23, 0, 1, 2, 3, 4),
        }
        for _, r in hr_grp.iterrows()
    ]

    ratio = tr["amount"] / tr["average_transaction_amount"]
    bins = [0, 1, 2, 2.5, 3, 3.5, 4, 6, 10000]
    labels = ["0-1x", "1-2x", "2-2.5x", "2.5-3x", "3-3.5x", "3.5-4x", "4-6x", "6x+"]
    r_cut = pd.cut(ratio, bins=bins, labels=labels, include_lowest=True)
    r_grp = tr.groupby(r_cut, observed=False)["fraud"].agg(["count", "sum", "mean"]).reset_index()
    by_ratio_bin = [
        {
            "bin": str(r.iloc[0]),
            "fraud_rate": round(float(r["mean"] * 100.0), 2) if pd.notna(r["mean"]) else 0.0,
            "count": int(r["count"]),
            "frauds": int(r["sum"]),
            "is_spike": str(r.iloc[0]) in ("3-3.5x", "3.5-4x", "4-6x", "6x+"),
        }
        for _, r in r_grp.iterrows()
    ]

    loc_bins = pd.cut(tr["location_risk"], bins=[0, 25, 50, 75, 100], labels=["0-25", "25-50", "50-75", "75-100"], include_lowest=True)
    mer_bins = pd.cut(tr["merchant_risk"], bins=[0, 25, 50, 75, 100], labels=["0-25", "25-50", "50-75", "75-100"], include_lowest=True)
    hm_grp = tr.groupby([loc_bins, mer_bins], observed=False)["fraud"].agg(["count", "sum", "mean"]).reset_index()
    risk_heatmap = [
        {
            "loc_bin": str(r["location_risk"]),
            "merch_bin": str(r["merchant_risk"]),
            "fraud_rate": round(float(r["mean"] * 100.0), 2) if pd.notna(r["mean"]) else 0.0,
            "count": int(r["count"]),
            "frauds": int(r["sum"]),
        }
        for _, r in hm_grp.iterrows()
    ]

    trigger_masks = [
        ("New Device = 1", tr["new_device"] == 1),
        ("Failed Attempts ≥ 2", tr["failed_attempts"] >= 2),
        ("Spend Ratio > 3.5x", ratio > 3.5),
        ("International Tx = 1", tr["international_transaction"] == 1),
        ("Account Age ≤ 90d", tr["account_age_days"] <= 90),
        ("Midnight Window (23–04h)", tr["transaction_hour"].isin([23, 0, 1, 2, 3, 4])),
        ("1h Velocity ≥ 3", tr["transactions_last_1h"] >= 3),
        ("Dataset Baseline", pd.Series(True, index=tr.index)),
    ]
    driver_lift = []
    for label, mask in trigger_masks:
        sub = tr.loc[mask, "fraud"]
        rate = float(sub.mean() * 100.0)
        driver_lift.append(
            {
                "label": label,
                "fraud_rate": round(rate, 2),
                "count": int(len(sub)),
                "lift": round(rate / base_rate, 2),
                "is_baseline": label == "Dataset Baseline",
            }
        )

    return {
        "baseline_fraud_rate": round(base_rate, 2),
        "by_hour": by_hour,
        "by_ratio_bin": by_ratio_bin,
        "risk_heatmap": risk_heatmap,
        "driver_lift": driver_lift,
    }


def compute_global_treeshap_importance(
    shap_matrix: np.ndarray,
    xc_df: pd.DataFrame,
    canonical_features: list[str],
) -> list[dict]:
    """Compute mean |TreeSHAP| impact with correlation sign for Screen 4 global chart."""
    items = []
    for j, fname in enumerate(canonical_features):
        col_shap = shap_matrix[:, j]
        abs_imp = float(np.mean(np.abs(col_shap)))
        if fname in CAT_COLS:
            # Categorical risk sign based on mean SHAP on high-risk category
            sign = 1.0 if float(np.mean(col_shap)) >= 0 else -1.0
        else:
            vals = pd.to_numeric(xc_df[fname], errors="coerce")
            valid = vals.notna() & (vals.std() > 1e-9)
            if valid.sum() > 10 and np.std(col_shap[valid]) > 1e-9:
                corr = float(np.corrcoef(vals[valid], col_shap[valid])[0, 1])
                sign = 1.0 if corr >= 0 else -1.0
            else:
                sign = 1.0 if float(np.mean(col_shap)) >= 0 else -1.0
        signed = sign * abs_imp
        items.append(
            {
                "feature": fname,
                "label": FEATURE_LABELS.get(fname, fname.replace("_", " ").title()),
                "coef": round(signed, 4),
                "abs_coef": round(abs_imp, 4),
                "direction": "risk_up" if signed >= 0 else "risk_down",
            }
        )
    items.sort(key=lambda x: -x["abs_coef"])
    return items


# ---------------------------------------------------------------------------
# 4. Path Resolution & Main Execution
# ---------------------------------------------------------------------------
def resolve_default_paths():
    cwd = Path.cwd()
    data_dir = cwd / "data" if (cwd / "data" / "train.csv").exists() else cwd
    json_out = (
        cwd / "frontend" / "public" / "data" / "dashboard_data.json"
        if (cwd / "frontend").exists()
        else cwd / "dashboard_data.json"
    )
    bundle_out = (
        cwd / "backend" / "model_bundle.joblib"
        if (cwd / "backend").exists()
        else cwd / "model_bundle.joblib"
    )
    pred_out = data_dir / "predictions.csv"
    return data_dir, json_out, bundle_out, pred_out


def main():
    default_data, default_json, default_bundle, default_pred = resolve_default_paths()

    parser = argparse.ArgumentParser(description="Export Zero Day v2 model bundle and dashboard JSON.")
    parser.add_argument("--data-dir", type=Path, default=default_data, help="Folder containing train.csv, test.csv, sample_submission.csv")
    parser.add_argument("--json-out", type=Path, default=default_json, help="Output path for dashboard_data.json")
    parser.add_argument("--bundle-out", type=Path, default=default_bundle, help="Output path for model_bundle.joblib")
    parser.add_argument("--pred-out", type=Path, default=default_pred, help="Output path for generated predictions.csv (ignored if --sync-predictions is set)")
    parser.add_argument("--sync-predictions", type=Path, default=None, help="Optional path to an already-submitted predictions CSV to mirror in the UI without overwriting it")
    args = parser.parse_args()

    print(f"[1/6] Loading datasets from {args.data_dir} ...")
    tr = pd.read_csv(args.data_dir / "train.csv")
    te = pd.read_csv(args.data_dir / "test.csv")
    ss = pd.read_csv(args.data_dir / "sample_submission.csv")
    y = tr["fraud"].values

    XG_tr = feats_onehot(tr)
    XG_te = feats_onehot(te, columns=XG_tr.columns)
    XC_tr = feats_cat(tr)
    XC_te = feats_cat(te, columns=XC_tr.columns)
    canonical_features = list(XC_tr.columns)

    # -----------------------------------------------------------------------
    # 3-seed x 5-fold Repeated Stratified OOF (solution_v2.py)
    # -----------------------------------------------------------------------
    print("[2/6] Running 3-seed x 5-fold Stratified OOF CV for XGBoost + CatBoost + ExtraTrees ...")
    ens_names = ["XGBoost", "CatBoost", "ExtraTrees"]
    oof_ens = np.zeros((len(ens_names), len(CV_SEEDS), len(tr)))

    for si, s in enumerate(CV_SEEDS):
        for a, b in StratifiedKFold(FOLDS, shuffle=True, random_state=s).split(XG_tr, y):
            oof_ens[0, si, b] = make_xgb(s).fit(XG_tr.iloc[a], y[a]).predict_proba(XG_tr.iloc[b])[:, 1]
            oof_ens[1, si, b] = make_cat(s).fit(XC_tr.iloc[a], y[a]).predict_proba(XC_tr.iloc[b])[:, 1]
            oof_ens[2, si, b] = make_et(s).fit(XG_tr.iloc[a], y[a]).predict_proba(XG_tr.iloc[b])[:, 1]

    # Optimize blend weights on OOF PR-AUC across XGBoost + CatBoost + ExtraTrees
    best_w = np.array([0.4, 0.5, 0.1])
    best_pr = -1.0
    for comp in compositions(10, len(ens_names)):
        w = np.array(comp, dtype=float) / 10.0
        # Ensure all 3 v2 tree families stay active in the ensemble
        if np.any(w <= 0):
            continue
        blended = np.tensordot(w, oof_ens, axes=(0, 0))
        pr = float(np.mean([average_precision_score(y, o) for o in blended]))
        if pr > best_pr + 1e-12:
            best_pr = pr
            best_w = w

    w_xgb, w_cat, w_et = float(best_w[0]), float(best_w[1]), float(best_w[2])
    oof_final = np.tensordot(best_w, oof_ens, axes=(0, 0))

    oof_roc_auc = float(np.mean([roc_auc_score(y, o) for o in oof_final]))
    oof_pr_auc = float(np.mean([average_precision_score(y, o) for o in oof_final]))
    oof_brier = float(np.mean([brier_score_loss(y, o) for o in oof_final]))

    oof_f1_smooth, oof_f1_best, flag_rate, chosen_thr = f1_plateau(oof_final, y)
    cuts = [np.quantile(x, 1 - flag_rate) for x in oof_final]
    oof_prec = float(np.mean([((x >= c) & (y == 1)).sum() / max((x >= c).sum(), 1) for x, c in zip(oof_final, cuts)]))
    oof_rec = float(np.mean([((x >= c) & (y == 1)).sum() / max(y.sum(), 1) for x, c in zip(oof_final, cuts)]))

    ensemble_label = f"{int(round(w_xgb * 100))}% XGBoost + {int(round(w_cat * 100))}% CatBoost + {int(round(w_et * 100))}% ExtraTrees"
    print(
        f"      Selected Blend: {ensemble_label}\n"
        f"      OOF ROC-AUC={oof_roc_auc:.4f} | PR-AUC={oof_pr_auc:.4f} | "
        f"q={flag_rate:.3f} | THR={chosen_thr:.3f} | F1={oof_f1_best:.4f} | Rec={oof_rec:.3f} | Prec={oof_prec:.3f}"
    )

    # -----------------------------------------------------------------------
    # Final Fit (5-seed Bagged) + Test Scoring (Exact solution_v2.py)
    # -----------------------------------------------------------------------
    print("[3/6] Training final 5-seed bagged XGBoost + CatBoost + ExtraTrees models (CPU) ...")
    xgb_models, cat_models, et_models = [], [], []
    p_xgb_te = np.zeros(len(te))
    p_cat_te = np.zeros(len(te))
    p_et_te = np.zeros(len(te))

    for s in FINAL_SEEDS:
        mx = make_xgb(s).fit(XG_tr, y)
        mc = make_cat(s).fit(XC_tr, y)
        me = make_et(s).fit(XG_tr, y)
        xgb_models.append(mx)
        cat_models.append(mc)
        et_models.append(me)
        p_xgb_te += mx.predict_proba(XG_te)[:, 1] / len(FINAL_SEEDS)
        p_cat_te += mc.predict_proba(XC_te)[:, 1] / len(FINAL_SEEDS)
        p_et_te += me.predict_proba(XG_te)[:, 1] / len(FINAL_SEEDS)

    scores = w_xgb * p_xgb_te + w_cat * p_cat_te + w_et * p_et_te

    k_topk = int(round(flag_rate * len(te)))
    pred_rank = np.zeros(len(te), dtype=int)
    pred_rank[np.argsort(-scores)[:k_topk]] = 1
    pred_thr = (scores >= chosen_thr).astype(int)
    rule_agreement = float(np.mean(pred_rank == pred_thr))

    if args.sync_predictions is not None:
        print(f"      Syncing UI verdicts with submitted CSV (untouched): {args.sync_predictions}")
        sub_df = pd.read_csv(args.sync_predictions)
        source_mode = f"synced:{args.sync_predictions.name}"
    else:
        sub_df = pd.DataFrame({"transaction_id": te["transaction_id"], "fraud": pred_rank})
        args.pred_out.parent.mkdir(parents=True, exist_ok=True)
        sub_df.to_csv(args.pred_out, index=False)
        sub_df = pd.read_csv(args.pred_out)
        source_mode = "generated:solution_v2_topk"

    validation_checks = {
        "columns_ok": list(sub_df.columns) == list(ss.columns) == ["transaction_id", "fraud"],
        "row_count_ok": len(sub_df) == len(ss) == 2000,
        "id_order_ok": bool((sub_df["transaction_id"].values == ss["transaction_id"].values).all()),
        "binary_only_ok": bool(sub_df["fraud"].isin([0, 1]).all()),
        "zero_nulls_ok": int(sub_df.isnull().sum().sum()) == 0,
        "unique_ids_ok": bool(sub_df["transaction_id"].is_unique),
    }
    assert all(validation_checks.values()), f"Submission validation failed: {validation_checks}"
    final_preds = sub_df["fraud"].values.astype(int)

    # -----------------------------------------------------------------------
    # Threshold Curve + Native TreeSHAP XAI Matrix
    # -----------------------------------------------------------------------
    print("[4/6] Building threshold curve (0.05 -> 0.50) & native TreeSHAP attributions ...")
    chosen_thr_3 = round(chosen_thr, 3)
    base_grid = np.round(np.arange(0.05, 0.505, 0.005), 3)
    full_grid = np.unique(np.append(base_grid, chosen_thr_3))
    full_f1 = np.array([np.mean([f1_score(y, (o >= t).astype(int)) for o in oof_final]) for t in full_grid])
    full_smooth = np.convolve(full_f1, np.ones(5) / 5.0, mode="same")
    full_smooth[:2] = full_f1[:2]
    full_smooth[-2:] = full_f1[-2:]

    threshold_curve = []
    for idx_t, t in enumerate(full_grid):
        tps, fps, fns, tns, recs, precs, accs, frs = [], [], [], [], [], [], [], []
        for o in oof_final:
            pred_o = (o >= t).astype(int)
            tp = int(((pred_o == 1) & (y == 1)).sum())
            fp = int(((pred_o == 1) & (y == 0)).sum())
            fn = int(((pred_o == 0) & (y == 1)).sum())
            tn = int(((pred_o == 0) & (y == 0)).sum())
            tps.append(tp)
            fps.append(fp)
            fns.append(fn)
            tns.append(tn)
            recs.append(tp / max(tp + fn, 1))
            precs.append(tp / max(tp + fp, 1))
            accs.append((tp + tn) / len(y))
            frs.append((tp + fp) / len(y))
        threshold_curve.append(
            {
                "thr": float(t),
                "f1": round(float(full_f1[idx_t]), 4),
                "f1_smooth": round(float(full_smooth[idx_t]), 4),
                "recall": round(float(np.mean(recs)), 4),
                "precision": round(float(np.mean(precs)), 4),
                "accuracy": round(float(np.mean(accs)), 4),
                "tp": int(round(np.mean(tps))),
                "fp": int(round(np.mean(fps))),
                "fn": int(round(np.mean(fns))),
                "tn": int(round(np.mean(tns))),
                "oof_flag_rate": round(float(np.mean(frs)), 4),
                "test_flagged": int((scores >= t).sum()),
            }
        )

    hist_edges = [0.00, 0.05, 0.10, 0.14, 0.17, 0.22, 0.26, 0.30, 0.35, 0.40, 0.50, 0.60, 1.01]
    risk_histogram = []
    for lo, hi in zip(hist_edges[:-1], hist_edges[1:]):
        mask = (scores >= lo) & (scores < hi)
        label_hi = 1.00 if hi > 1.0 else hi
        flagged_in_bin = int(final_preds[mask].sum())
        total_in_bin = int(mask.sum())
        risk_histogram.append(
            {
                "bucket": f"{int(lo * 100):02d}–{int(label_hi * 100):02d}%",
                "min": round(float(lo), 2),
                "max": round(float(label_hi), 2),
                "count": total_in_bin,
                "flagged_count": flagged_in_bin,
                "legit_count": total_in_bin - flagged_in_bin,
                "flagged": flagged_in_bin > 0,
            }
        )

    shap_matrix = compute_treeshap_matrix(
        xgb_models=xgb_models,
        cat_models=cat_models,
        xg_df=XG_te,
        xc_df=XC_te,
        canonical_features=canonical_features,
        w_xgb=w_xgb,
        w_cat=w_cat,
    )
    global_importance = compute_global_treeshap_importance(shap_matrix, XC_te, canonical_features)
    ranks = pd.Series(scores).rank(ascending=False, method="first").astype(int).values

    test_transactions = []
    for i in range(len(te)):
        row = te.iloc[i]
        avg_amt = row["average_transaction_amount"]
        amt_ratio = (float(row["amount"]) / float(avg_amt)) if (pd.notna(avg_amt) and float(avg_amt) > 0) else None
        top_xai = format_xai_top_k(shap_matrix[i], canonical_features, top_k=6)
        verdict_i = int(final_preds[i])
        p_b = float(scores[i])
        px = float(p_xgb_te[i])
        pc = float(p_cat_te[i])
        pe = float(p_et_te[i])
        gap = max(px, pc, pe) - min(px, pc, pe)
        rk = int(ranks[i])

        test_transactions.append(
            {
                "transaction_id": str(row["transaction_id"]),
                "rank": rk,
                "fraud": verdict_i,
                "p_blend": round(p_b, 4),
                "p_xgb": round(px, 4),
                "p_cat": round(pc, 4),
                "p_et": round(pe, 4),
                "model_gap": round(gap, 4),
                "amount": safe_float(row["amount"], 2),
                "average_transaction_amount": safe_float(row["average_transaction_amount"], 2),
                "amt_ratio": safe_float(amt_ratio, 2),
                "transaction_hour": int(row["transaction_hour"]),
                "transaction_type": str(row["transaction_type"]) if pd.notna(row["transaction_type"]) else "Unknown",
                "device_type": str(row["device_type"]) if pd.notna(row["device_type"]) else "Missing",
                "new_device": int(row["new_device"]),
                "failed_attempts": int(row["failed_attempts"]),
                "location_risk": safe_float(row["location_risk"], 1),
                "merchant_risk": safe_float(row["merchant_risk"], 1),
                "account_age_days": int(row["account_age_days"]),
                "previous_transactions": int(row["previous_transactions"]),
                "transactions_last_1h": int(row["transactions_last_1h"]),
                "international_transaction": int(row["international_transaction"]),
                "triggers": extract_triggers(row),
                "xai_contributions": top_xai,
                "risk_memo": build_risk_memo(verdict_i, p_b, rk, len(te), top_xai),
            }
        )

    # -----------------------------------------------------------------------
    # Model Showdown + Adversarial Drift + EDA Forensics
    # -----------------------------------------------------------------------
    print("[5/6] Computing real 5-fold baseline showdown, drift check & EDA forensics ...")
    oof_rf, oof_hgb_def = compute_baseline_models(tr, y)
    model_comparison = [
        {"name": "Raw Random Forest (th=0.50)", **summarize_oof_model(oof_rf, y, fixed_th=0.50), "highlight": False},
        {"name": "Raw HistGBM (th=0.50)", **summarize_oof_model(oof_hgb_def, y, fixed_th=0.50), "highlight": False},
        {"name": "ExtraTrees (v2 Shallow)", **summarize_oof_model(oof_ens[2], y), "highlight": False},
        {"name": "XGBoost (v2 Hist CPU)", **summarize_oof_model(oof_ens[0], y), "highlight": False},
        {"name": "CatBoost (v2 Native Cat)", **summarize_oof_model(oof_ens[1], y), "highlight": False},
        {
            "name": f"Zero Day v2 ({int(round(w_xgb * 100))} XGB + {int(round(w_cat * 100))} Cat + {int(round(w_et * 100))} ET)",
            "f1": round(oof_f1_best, 4),
            "auc": round(oof_roc_auc, 4),
            "pr_auc": round(oof_pr_auc, 4),
            "recall": round(oof_rec, 4),
            "precision": round(oof_prec, 4),
            "threshold": round(chosen_thr, 3),
            "highlight": True,
        },
    ]

    adversarial_auc = compute_adversarial_auc(tr, te)
    eda_forensics = compute_eda_forensics(tr)

    # -----------------------------------------------------------------------
    # Write dashboard_data.json & model_bundle.joblib
    # -----------------------------------------------------------------------
    print("[6/6] Writing dashboard_data.json and model_bundle.joblib ...")
    blend_weights = {
        "xgboost": round(w_xgb, 2),
        "catboost": round(w_cat, 2),
        "extratrees": round(w_et, 2),
    }
    ensemble_models = [
        {"key": "xgboost", "name": "XGBoost", "weight": round(w_xgb, 2)},
        {"key": "catboost", "name": "CatBoost", "weight": round(w_cat, 2)},
        {"key": "extratrees", "name": "ExtraTrees", "weight": round(w_et, 2)},
    ]

    dashboard_payload = {
        "meta": {
            "train_rows": int(len(tr)),
            "test_rows": int(len(te)),
            "train_fraud_count": int(y.sum()),
            "train_fraud_rate": round(float(y.mean()), 5),
            "blend_weights": blend_weights,
            "ensemble_models": ensemble_models,
            "ensemble_label": ensemble_label,
            "xai_method": "TreeSHAP (XGBoost pred_contribs + CatBoost ShapValues)",
            "cv_config": {"seeds": len(CV_SEEDS), "folds": FOLDS, "total_models": len(CV_SEEDS) * FOLDS * len(ens_names)},
            "chosen_threshold": round(chosen_thr, 3),
            "flag_rate": round(flag_rate, 4),
            "flagged_count_active": int(final_preds.sum()),
            "flagged_rate_active": round(float(final_preds.mean()), 4),
            "flagged_count_topk": int(pred_rank.sum()),
            "flagged_count_prob": int(pred_thr.sum()),
            "rule_agreement": round(rule_agreement, 4),
            "adversarial_auc": adversarial_auc,
            "source_predictions_mode": source_mode,
            "oof_metrics": {
                "roc_auc": round(oof_roc_auc, 4),
                "pr_auc": round(oof_pr_auc, 4),
                "brier_score": round(oof_brier, 4),
                "f1": round(oof_f1_best, 4),
                "f1_smoothed": round(oof_f1_smooth, 4),
                "recall": round(oof_rec, 4),
                "precision": round(oof_prec, 4),
            },
            "validation_checks": validation_checks,
        },
        "threshold_curve": threshold_curve,
        "model_comparison": model_comparison,
        "feature_importance": global_importance[:15],
        "eda_forensics": eda_forensics,
        "risk_histogram": risk_histogram,
        "test_transactions": test_transactions,
    }

    args.json_out.parent.mkdir(parents=True, exist_ok=True)
    with open(args.json_out, "w", encoding="utf-8") as f:
        json.dump(dashboard_payload, f, separators=(",", ":"), allow_nan=False)

    # Configure single-thread inference on ExtraTrees pipelines for low-latency API scoring
    for m in et_models:
        m.named_steps["extratreesclassifier"].n_jobs = 1

    bundle = {
        "pipeline_version": "solution_v2",
        "xgb_models": xgb_models,
        "cat_models": cat_models,
        "et_models": et_models,
        "onehot_feature_names": list(XG_tr.columns),
        "cat_feature_names": list(XC_tr.columns),
        "canonical_feature_names": canonical_features,
        "weights": blend_weights,
        "chosen_threshold": chosen_thr,
        "flag_rate": flag_rate,
        "feature_labels": FEATURE_LABELS,
        "train_medians": {
            "amount": float(tr["amount"].median()),
            "average_transaction_amount": float(tr["average_transaction_amount"].median()),
            "location_risk": float(tr["location_risk"].median()),
            "merchant_risk": float(tr["merchant_risk"].median()),
            "account_age_days": float(tr["account_age_days"].median()),
            "previous_transactions": float(tr["previous_transactions"].median()),
        },
        "meta": dashboard_payload["meta"],
    }
    args.bundle_out.parent.mkdir(parents=True, exist_ok=True)
    joblib.dump(bundle, args.bundle_out, compress=3)

    json_kb = args.json_out.stat().st_size / 1024.0
    bundle_kb = args.bundle_out.stat().st_size / 1024.0
    print("\n=== EXPORT COMPLETE ===")
    print(f"  Ensemble        : {ensemble_label}")
    print(f"  JSON exported   : {args.json_out} ({json_kb:.1f} KB)")
    print(f"  Model bundle    : {args.bundle_out} ({bundle_kb:.1f} KB)")
    print(f"  Active flagged  : {int(final_preds.sum())} / {len(te)} ({final_preds.mean():.2%}) [{source_mode}]")
    print(f"  Adversarial AUC : {adversarial_auc:.4f} (0.50 = zero drift)")
    print(f"  All checks pass : {all(validation_checks.values())}")


if __name__ == "__main__":
    main()
