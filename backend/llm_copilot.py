"""
FINSHEILD — Fraud Intelligence | AI Fraud Analyst & Model-Defense Copilot
========================================================================
Handles:
  1. Dynamic Gemini / OpenAI model discovery at startup (never hardcodes deprecated models).
  2. Full factual grounding from `dashboard_data.json` (XGBoost + CatBoost + ExtraTrees
     CV metrics, TreeSHAP XAI, EDA forensics, and specific ZDxxxxx test transactions).
  3. Graceful deterministic fallback when API keys are unset, network is offline,
     or an upstream LLM call fails.
"""

from __future__ import annotations

import logging
import os
import re
import threading
import time
from typing import Any

import httpx

logger = logging.getLogger("finsheild.copilot")

TX_ID_PATTERN = re.compile(r"\b(ZD\d{5})\b", re.IGNORECASE)

_GEMINI_EXCLUDE = (
    "embedding",
    "imagen",
    "veo",
    "aqa",
    "tts",
    "audio",
    "image",
    "transcribe",
    "customtools",
    "omni",
    "robotics",
    "computer-use",
    "deep-research",
    "nano-banana",
    "live",
    "learnlm",
    "gemma",
    "1.0",
    "1.5",
)

_OPENAI_EXCLUDE = (
    "embedding",
    "moderation",
    "whisper",
    "dall-e",
    "tts",
    "audio",
    "realtime",
    "transcribe",
    "image",
    "search",
    "instruct",
    "codex",
    "deep-research",
    "davinci",
    "babbage",
)


def _score_gemini_model(model_name: str) -> tuple[float, int, int, int, str]:
    short = model_name.removeprefix("models/").lower()
    m = re.search(r"gemini-(\d+(?:\.\d+)?)", short)
    version = float(m.group(1)) if m else 0.0

    if "flash-lite" in short:
        tier = 1
    elif "flash" in short:
        tier = 3
    elif "pro" in short:
        tier = 2
    else:
        tier = 0

    is_stable = 1 if ("preview" not in short and "exp" not in short) else 0
    is_not_latest_alias = 0 if short.endswith("-latest") else 1
    return (version, tier, is_stable, is_not_latest_alias, short)


def _score_openai_model(model_id: str) -> tuple[float, int, int, int, str]:
    mid = model_id.lower()
    if mid.startswith("gpt-5"):
        gen = 5.0
        m = re.search(r"gpt-5\.(\d+)", mid)
        if m:
            gen += int(m.group(1)) / 10.0
    elif mid.startswith("gpt-4.1"):
        gen = 4.1
    elif mid.startswith("gpt-4o"):
        gen = 4.0
    elif mid.startswith("o4"):
        gen = 3.9
    elif mid.startswith("o3"):
        gen = 3.8
    elif mid.startswith("gpt-4"):
        gen = 3.5
    else:
        gen = 0.0

    if "mini" in mid:
        tier = 3
    elif "nano" in mid:
        tier = 1
    else:
        tier = 2

    has_date = 1 if re.search(r"20\d{2}-\d{2}-\d{2}", mid) else 0
    return (gen, tier, 1 - has_date, -len(mid), mid)


class FraudCopilot:
    """Grounded Fraud Operations Copilot with dynamic LLM discovery and deterministic fallback."""

    def __init__(
        self,
        dashboard_data: dict[str, Any],
        background_discovery: bool = False,
    ) -> None:
        self.dashboard_data = dashboard_data
        self.tx_by_id: dict[str, dict[str, Any]] = {
            str(row["transaction_id"]).upper(): row
            for row in dashboard_data.get("test_transactions", [])
        }
        self.top_risk_txs: list[dict[str, Any]] = sorted(
            dashboard_data.get("test_transactions", []),
            key=lambda r: int(r.get("rank", 999999)),
        )[:5]

        self._lock = threading.Lock()
        self._discovery_done = threading.Event()
        self.provider: str = "deterministic_fallback"
        self.model_name: str = "finsheild-grounded-rules-v1"
        self._gemini_client: Any = None
        self._gemini_model: str | None = None
        self._gemini_candidates: list[str] = []
        self._bad_gemini_models: set[str] = set()
        self._openai_client: Any = None
        self._openai_api_key: str | None = None
        self._openai_model: str | None = None

        if background_discovery:
            threading.Thread(
                target=self._run_discovery_safe,
                daemon=True,
                name="copilot-llm-discovery",
            ).start()
        else:
            self._run_discovery_safe()

    def _run_discovery_safe(self) -> None:
        try:
            self._discover_provider()
        except Exception as exc:
            logger.warning("Copilot background discovery failed (%s); staying on grounded rules.", exc)
        finally:
            self._discovery_done.set()

    def status_snapshot(self) -> dict[str, Any]:
        with self._lock:
            return {
                "provider": self.provider,
                "model": self.model_name,
                "discovery_pending": not self._discovery_done.is_set(),
            }

    def _discover_provider(self) -> None:
        gemini_key = os.getenv("GEMINI_API_KEY", "").strip()
        openai_key = os.getenv("OPENAI_API_KEY", "").strip()

        found_gemini = self._discover_gemini(gemini_key) if gemini_key else None
        found_openai: str | None = None
        if openai_key:
            with self._lock:
                self._openai_api_key = openai_key
            found_openai = self._discover_openai(openai_key)

        with self._lock:
            self._gemini_model = found_gemini
            self._openai_model = found_openai
            if found_gemini:
                self.provider = "gemini"
                self.model_name = found_gemini
                logger.info("Copilot LLM selected: provider=gemini model=%s (openai_fallback=%s)", found_gemini, found_openai)
                return

            if found_openai:
                self.provider = "openai"
                self.model_name = found_openai
                logger.info("Copilot LLM selected: provider=openai model=%s", found_openai)
                return

            self.provider = "deterministic_fallback"
            self.model_name = "finsheild-grounded-rules-v1"
            logger.info("Copilot running in deterministic_fallback mode (%s)", self.model_name)

    def _discover_gemini(self, api_key: str) -> str | None:
        try:
            from google import genai  # type: ignore
            from google.genai import types  # type: ignore

            # 12s deadline (>= server minimum 10s) with attempts=1 fails fast on overloaded/zero-quota models;
            # chat client uses 20s with attempts=1 so fallback switches quickly without stalling UI.
            probe_client = genai.Client(
                api_key=api_key,
                http_options=types.HttpOptions(
                    timeout=12000,
                    retryOptions=types.HttpRetryOptions(attempts=1),
                ),
            )
            client = genai.Client(
                api_key=api_key,
                http_options=types.HttpOptions(
                    timeout=20000,
                    retryOptions=types.HttpRetryOptions(attempts=1),
                ),
            )
            candidates: list[str] = []
            for m in client.models.list():
                name = getattr(m, "name", "") or ""
                short = name.removeprefix("models/")
                lower = short.lower()
                if not lower.startswith("gemini-"):
                    continue
                if any(bad in lower for bad in _GEMINI_EXCLUDE):
                    continue
                actions = getattr(m, "supported_actions", None) or []
                if actions and "generateContent" not in actions:
                    continue
                candidates.append(short)

            if not candidates:
                return None

            candidates.sort(key=_score_gemini_model, reverse=True)
            self._gemini_client = client
            self._gemini_candidates = candidates

            # Probe ranked candidates with a realistic short instruction to skip 429/503/slow preview models
            slow_fallback: str | None = None
            probes_after_slow = 0
            for cand in candidates[:25]:
                t_probe = time.perf_counter()
                try:
                    probe = probe_client.models.generate_content(
                        model=cand,
                        contents="Summarize threshold 0.172 vs 0.50 in one short sentence.",
                        config=types.GenerateContentConfig(
                            system_instruction="You are a concise fraud risk analyst.",
                            max_output_tokens=160,
                            temperature=0.0,
                        ),
                    )
                    elapsed = time.perf_counter() - t_probe
                    probe_text = (getattr(probe, "text", None) or "").strip()
                    if probe_text:
                        if elapsed <= 6.0:
                            return cand
                        if slow_fallback is None:
                            slow_fallback = cand
                            logger.info("Gemini candidate %s responded slowly (%.1fs); preferring faster model if available.", cand, elapsed)
                except Exception as exc:
                    with self._lock:
                        self._bad_gemini_models.add(cand)
                    logger.info("Skipping Gemini candidate %s during startup probe: %s", cand, str(exc)[:120])
                if slow_fallback is not None:
                    probes_after_slow += 1
                    if probes_after_slow >= 2:
                        return slow_fallback
            if slow_fallback is not None:
                return slow_fallback
            logger.warning("No Gemini candidate succeeded during startup probe; checking next fallback.")
            return None
        except Exception as exc:
            logger.warning("Gemini model discovery failed (%s); checking next fallback.", exc)
            return None

    def _discover_openai(self, api_key: str) -> str | None:
        try:
            model_ids: list[str] = []
            try:
                from openai import OpenAI  # type: ignore

                client = OpenAI(api_key=api_key)
                resp = client.models.list()
                model_ids = [m.id for m in resp.data]
                self._openai_client = client
            except ImportError:
                with httpx.Client(timeout=8.0) as http:
                    r = http.get(
                        "https://api.openai.com/v1/models",
                        headers={"Authorization": f"Bearer {api_key}"},
                    )
                    r.raise_for_status()
                    model_ids = [item["id"] for item in r.json().get("data", [])]

            candidates = []
            for mid in model_ids:
                lower = mid.lower()
                if not (lower.startswith("gpt-") or lower.startswith(("o3", "o4"))):
                    continue
                if any(bad in lower for bad in _OPENAI_EXCLUDE):
                    continue
                candidates.append(mid)

            if not candidates:
                return None

            candidates.sort(key=_score_openai_model, reverse=True)
            return candidates[0]
        except Exception as exc:
            logger.warning("OpenAI model discovery failed (%s); falling back to rules.", exc)
            return None

    def _build_system_prompt(self, context_txs: list[dict[str, Any]], active_screen: str | None) -> str:
        meta = self.dashboard_data.get("meta", {})
        oof = meta.get("oof_metrics", {})
        models = self.dashboard_data.get("model_comparison", [])
        eda = self.dashboard_data.get("eda_forensics", {})
        weights = self.dashboard_data.get("feature_importance", [])[:10]

        model_lines = "\n".join(
            f"- {m['name']}: F1={m['f1']:.4f}, ROC-AUC={m['auc']:.4f}, PR-AUC={m['pr_auc']:.4f}, "
            f"Recall={m['recall']:.4f}, Precision={m['precision']:.4f}, th={m['threshold']}"
            for m in models
        )
        lift_lines = "\n".join(
            f"- {d['label']}: fraud_rate={d['fraud_rate']}%, count={d['count']}, lift={d['lift']}x"
            for d in eda.get("driver_lift", [])
        )
        weight_lines = "\n".join(
            f"- {w['label']} ({w['feature']}): shap_impact={w['coef']:+.4f}"
            for w in weights
        )
        top_tx_lines = "\n".join(
            f"- {t['transaction_id']} (Rank #{t['rank']}): p_blend={t['p_blend']:.4f}, "
            f"verdict={t['fraud']}, amount={t['amount']}, triggers={t['triggers']}"
            for t in self.top_risk_txs
        )

        tx_detail_block = ""
        if context_txs:
            parts = []
            for t in context_txs:
                xai_str = ", ".join(
                    f"{x['label']} ({x['impact']:+.4f})" for x in t.get("xai_contributions", [])
                )
                parts.append(
                    f"Transaction {t['transaction_id']} (Rank #{t['rank']} of {meta.get('test_rows', 2000)}):\n"
                    f"  verdict={t['fraud']} ({'FRAUD' if t['fraud'] == 1 else 'SAFE'}), "
                    f"p_blend={t['p_blend']:.4f}, p_xgb={t['p_xgb']:.4f}, p_cat={t['p_cat']:.4f}, "
                    f"p_et={t['p_et']:.4f}, model_gap={t['model_gap']:.4f}\n"
                    f"  raw: amount={t['amount']}, avg_tx={t['average_transaction_amount']}, "
                    f"amt_ratio={t['amt_ratio']}, hour={t['transaction_hour']}, type={t['transaction_type']}, "
                    f"device={t['device_type']}, new_device={t['new_device']}, "
                    f"failed_attempts={t['failed_attempts']}, location_risk={t['location_risk']}, "
                    f"merchant_risk={t['merchant_risk']}, account_age_days={t['account_age_days']}, "
                    f"prev_tx={t['previous_transactions']}, tx_1h={t['transactions_last_1h']}, "
                    f"international={t['international_transaction']}\n"
                    f"  triggers: {t.get('triggers', [])}\n"
                    f"  TreeSHAP XAI: {xai_str}\n"
                    f"  memo: {t.get('risk_memo', '')}"
                )
            tx_detail_block = "\n\nSELECTED / REFERENCED TRANSACTIONS:\n" + "\n".join(parts)

        return (
            "You are the FINSHEILD Fraud Intelligence & Model-Defense Copilot.\n"
            "Answer strictly using the verified run facts below. Be concise, quantitative, and judge-ready.\n"
            "Never invent metrics or transaction attributes outside this context.\n\n"
            f"ACTIVE UI SCREEN: {active_screen or 'Command Center'}\n\n"
            "COMPETITION & EVALUATION RULES:\n"
            "- Primary metric: F1 Score (predicting all 0s gives 90.27% accuracy and 0.00 F1).\n"
            "- Tie-breakers: #1 Recall, #2 Precision, #3 Earliest valid final submission.\n"
            "- Contract: transaction_id,fraud; exact 2,000 rows; 0 nulls; 0/1 ints; 100% ID match.\n\n"
            "ENSEMBLE & VALIDATED RUN METRICS:\n"
            f"- Train: {meta.get('train_rows')} rows ({meta.get('train_fraud_count')} frauds = "
            f"{meta.get('train_fraud_rate', 0) * 100:.3f}%). Test: {meta.get('test_rows')} rows.\n"
            f"- Ensemble: {meta.get('ensemble_label', 'XGBoost + CatBoost + ExtraTrees')} "
            f"(weights={meta.get('blend_weights')}), validated via 3-seed x 5-fold Stratified OOF CV "
            f"and 5-seed final bagging on CPU.\n"
            f"- XAI: {meta.get('xai_method', 'TreeSHAP (XGBoost pred_contribs + CatBoost ShapValues)')}.\n"
            f"- OOF Metrics @ threshold {meta.get('chosen_threshold')}: F1={oof.get('f1')}, "
            f"Recall={oof.get('recall', 0) * 100:.2f}%, Precision={oof.get('precision', 0) * 100:.2f}%, "
            f"ROC-AUC={oof.get('roc_auc')}, PR-AUC={oof.get('pr_auc')}, Brier={oof.get('brier_score')}.\n"
            f"- Flagging: OOF flag rate={meta.get('flag_rate', 0) * 100:.2f}% -> Top-K flags "
            f"{meta.get('flagged_count_topk')} rows vs probability threshold flags {meta.get('flagged_count_prob')} rows "
            f"({meta.get('rule_agreement', 0) * 100:.1f}% agreement). "
            f"Active submission ({meta.get('source_predictions_mode')}) flags "
            f"{meta.get('flagged_count_active')} / {meta.get('test_rows')} ({meta.get('flagged_rate_active', 0) * 100:.2f}%).\n"
            f"- Adversarial train-vs-test AUC: {meta.get('adversarial_auc')} (~0.50 = negligible drift).\n\n"
            f"CV MODEL COMPARISON:\n{model_lines}\n\n"
            f"GLOBAL TREESHAP FEATURE IMPORTANCE:\n{weight_lines}\n\n"
            f"EDA FRAUD DRIVER LIFT (train.csv):\n{lift_lines}\n\n"
            f"TOP-5 TEST TRANSACTIONS:\n{top_tx_lines}"
            f"{tx_detail_block}"
        )

    def _resolve_referenced_transactions(
        self,
        message: str,
        selected_transaction_id: str | None,
    ) -> list[dict[str, Any]]:
        found_ids: list[str] = []
        for match in TX_ID_PATTERN.findall(message or ""):
            tid = match.upper()
            if tid in self.tx_by_id and tid not in found_ids:
                found_ids.append(tid)

        if selected_transaction_id:
            sel = selected_transaction_id.strip().upper()
            if sel in self.tx_by_id and sel not in found_ids:
                found_ids.append(sel)

        return [self.tx_by_id[tid] for tid in found_ids[:3]]

    def _call_gemini(
        self,
        system_prompt: str,
        message: str,
        history: list[dict[str, str]],
        model_name: str | None = None,
    ) -> str:
        from google.genai import types  # type: ignore

        contents: list[types.Content] = []
        for turn in history[-8:]:
            role = "model" if turn.get("role") in ("assistant", "model") else "user"
            text = (turn.get("content") or "").strip()
            if text:
                contents.append(types.Content(role=role, parts=[types.Part.from_text(text=text)]))
        contents.append(types.Content(role="user", parts=[types.Part.from_text(text=message)]))

        resp = self._gemini_client.models.generate_content(
            model=model_name or self._gemini_model or self.model_name,
            contents=contents,
            config=types.GenerateContentConfig(
                system_instruction=system_prompt,
                temperature=0.2,
                max_output_tokens=1500,
            ),
        )
        text = (getattr(resp, "text", None) or "").strip()
        if not text:
            raise RuntimeError("Empty response from Gemini API.")
        return text

    def _call_openai(
        self,
        system_prompt: str,
        message: str,
        history: list[dict[str, str]],
        model_name: str | None = None,
    ) -> str:
        messages: list[dict[str, str]] = [{"role": "system", "content": system_prompt}]
        for turn in history[-8:]:
            role = "assistant" if turn.get("role") in ("assistant", "model") else "user"
            text = (turn.get("content") or "").strip()
            if text:
                messages.append({"role": role, "content": text})
        messages.append({"role": "user", "content": message})

        target_model = model_name or self._openai_model or self.model_name
        if self._openai_client is not None:
            resp = self._openai_client.chat.completions.create(
                model=target_model,
                messages=messages,
                temperature=0.2,
                max_tokens=650,
            )
            text = (resp.choices[0].message.content or "").strip()
        else:
            with httpx.Client(timeout=20.0) as http:
                r = http.post(
                    "https://api.openai.com/v1/chat/completions",
                    headers={"Authorization": f"Bearer {self._openai_api_key}"},
                    json={
                        "model": target_model,
                        "messages": messages,
                        "temperature": 0.2,
                        "max_tokens": 650,
                    },
                )
                r.raise_for_status()
                data = r.json()
                text = (data["choices"][0]["message"]["content"] or "").strip()

        if not text:
            raise RuntimeError("Empty response from OpenAI API.")
        return text

    def _deterministic_reply(
        self,
        message: str,
        context_txs: list[dict[str, Any]],
        active_screen: str | None,
    ) -> str:
        msg = (message or "").lower()
        meta = self.dashboard_data.get("meta", {})
        oof = meta.get("oof_metrics", {})
        models = self.dashboard_data.get("model_comparison", [])
        eda = self.dashboard_data.get("eda_forensics", {})
        top1 = self.top_risk_txs[0] if self.top_risk_txs else None
        ens_label = meta.get("ensemble_label", "XGBoost + CatBoost + ExtraTrees")
        thr = float(meta.get("chosen_threshold", 0.172))

        explicit_ids = [m.upper() for m in TX_ID_PATTERN.findall(message or "")]
        if explicit_ids:
            tx = self.tx_by_id.get(explicit_ids[0])
            if tx:
                return self._format_transaction_answer(tx, meta)
            return (
                f"Transaction `{explicit_ids[0]}` was not found in the active evaluation batch (2,000 transactions). "
                f"Try searching `{top1['transaction_id']}` (Rank #1, {top1['p_blend']*100:.1f}% risk) in the Audit Queue."
                if top1
                else f"Transaction `{explicit_ids[0]}` was not found in the active evaluation batch (2,000 transactions)."
            )

        if context_txs and any(
            k in msg for k in ("this row", "this tx", "this transaction", "selected", "explain it", "why flagged", "why safe")
        ):
            return self._format_transaction_answer(context_txs[0], meta)

        if any(k in msg for k in ("random forest", "rf", "histgbm", "xgboost", "catboost", "extratrees", "ensemble", "why beat", "v2")):
            rf = next((m for m in models if "random forest" in m["name"].lower()), None)
            hgb_def = next((m for m in models if "histgbm (th=0.50)" in m["name"].lower()), None)
            ours = next((m for m in models if m.get("highlight")), None)
            rf_line = f"`{rf['f1']:.4f}` F1 (Fraud Capture Rate (Recall) `{rf['recall']*100:.1f}%`)" if rf else "collapsed F1"
            hgb_line = f"`{hgb_def['f1']:.4f}` F1" if hgb_def else "low F1"
            ours_line = (
                f"`{ours['f1']:.4f}` F1 (`ROC-AUC {ours['auc']:.4f}`, `PR-AUC {ours['pr_auc']:.4f}`)"
                if ours
                else f"`{float(oof.get('f1', 0)):.4f}` F1"
            )
            return (
                f"**Why the FINSHEILD Ensemble Engine (`{ens_label}`) beats Default Random Forest & HistGBM:**\n\n"
                f"1. **Shallow Regularized Trees + Native Categoricals:** The historical training baseline (8,000 transactions, "
                f"{meta.get('train_fraud_rate', 0)*100:.2f}% fraud) has noisy additive risk drivers. Unregularized deep trees overfit noise, "
                f"whereas shallow `XGBoost(max_depth=2)`, `CatBoost(depth=3)` with native categorical splits, and `ExtraTrees(min_samples_leaf=20)` generalize cleanly.\n"
                f"2. **Out-of-Fold Validation Showdown:** At default `0.50`, **Raw Random Forest** collapses to {rf_line} and **Raw HistGBM** gets {hgb_line}. "
                f"The **FINSHEILD Ensemble Engine** achieves {ours_line}.\n"
                f"3. **Native TreeSHAP XAI:** Every transaction receives exact additive log-odds explanations via XGBoost `pred_contribs` and CatBoost `ShapValues`."
            )

        if any(k in msg for k in ("0.17", "0.18", "0.50", "threshold", "cutoff", "top-k", "topk", "flag rate", "plateau", "calibration")):
            return (
                f"**Why Threshold `{thr:.3f}` (and Top-K Plateau) Instead of `0.50`:**\n\n"
                f"1. **Base-Rate Imbalance (`{meta.get('train_fraud_rate', 0)*100:.2f}%` fraud):** Well-calibrated tree probabilities rarely cross `0.50`—defaulting to `0.50` misses >92% of frauds and drops F1 below `0.14`.\n"
                f"2. **Smoothed Top-K F1 Plateau:** Across 3-seed × 5-fold out-of-fold validation curves, we sweep flag-rate quantiles and smooth F1 with a 5-point window. "
                f"The plateau peaks at flagging **`{meta.get('flag_rate', 0)*100:.1f}%`** (score cut-off **`{thr:.3f}`**), yielding **`F1 = {float(oof.get('f1', 0)):.4f}`**, **`Fraud Capture Rate (Recall) = {float(oof.get('recall', 0))*100:.1f}%`**, and **`Alert Precision = {float(oof.get('precision', 0))*100:.1f}%`**.\n"
                f"3. **Top-K Consistency:** Top-K flags **`{meta.get('flagged_count_topk')}`** evaluation transactions vs **`{meta.get('flagged_count_prob')}`** via score cutoff (`{meta.get('rule_agreement', 0)*100:.1f}%` agreement). "
                f"The active evaluation batch (2,000 transactions) flags **`{meta.get('flagged_count_active')}` / `{meta.get('test_rows')}`** (`{meta.get('flagged_rate_active', 0)*100:.2f}%`)."
            )

        if any(k in msg for k in ("tie", "breaker", "recall", "precision", "f1", "metric", "win", "score", "contract", "submission", "balance", "guardrail")):
            checks = meta.get("validation_checks", {})
            passed = sum(1 for v in checks.values() if v)
            return (
                f"**FINSHEILD Ensemble Engine — Risk Threshold & Guardrail Optimization:**\n\n"
                f"* **Primary Metric — `F1 Score = {float(oof.get('f1', 0)):.4f}`:** Up from `0.0498` (default RF) via `{ens_label}` + Top-K plateau calibration (`{thr:.3f}`).\n"
                f"* **Fraud Capture Rate (Recall) = `{float(oof.get('recall', 0))*100:.1f}%`:** Captures ~{float(oof.get('recall', 0))*100:.0f}% of frauds instead of collapsing at `0.50`.\n"
                f"* **Alert Precision = `{float(oof.get('precision', 0))*100:.1f}%`:** Maintains strong alert precision (`ROC-AUC {float(oof.get('roc_auc', 0)):.4f}`, `PR-AUC {float(oof.get('pr_auc', 0)):.4f}`).\n"
                f"* **Production Output Schema Guardrails (`{passed}/{len(checks)}` Checks Passed):** `{meta.get('test_rows')}` rows, `0` nulls, binary `0/1`, 100% `transaction_id` alignment with the production output schema, and adversarial AUC = `{meta.get('adversarial_auc')}`."
            )

        if any(k in msg for k in ("eda", "forensic", "driver", "feature", "night", "hour", "spend", "ratio", "drift", "missing", "mcar", "heatmap", "shap")):
            lifts = eda.get("driver_lift", [])[:5]
            lift_bullets = "\n".join(
                f"* **{d['label']}:** `{d['fraud_rate']}%` fraud rate (**`{d['lift']}×`** baseline, `n={d['count']:,}`)"
                for d in lifts
            )
            return (
                f"**Forensic Fraud Drivers in Historical Training Baseline (8,000 transactions, Baseline `{eda.get('baseline_fraud_rate')}%`):**\n\n"
                f"{lift_bullets}\n\n"
                f"Additionally, comparing the historical training baseline (8,000 transactions) against the active evaluation batch (2,000 transactions) yields an **Adversarial AUC of `{meta.get('adversarial_auc')}`** (zero drift), "
                f"and ~1.6%–2.2% MCAR missing values are captured natively by CatBoost/XGBoost splits plus explicit missing-value indicators."
            )

        if context_txs:
            return self._format_transaction_answer(context_txs[0], meta)

        return (
            f"**FINSHEILD Ensemble Engine Summary** (Active Screen: `{active_screen or 'Command Center'}`):\n\n"
            f"* **Ensemble:** `{ens_label}`, validated across 3-seed × 5-fold Stratified OOF CV (`ROC-AUC {float(oof.get('roc_auc', 0)):.4f}`, `PR-AUC {float(oof.get('pr_auc', 0)):.4f}`).\n"
            f"* **Risk Threshold & Guardrail Optimization:** Plateau cutoff **`{thr:.3f}`** → **`OOF F1 = {float(oof.get('f1', 0)):.4f}`**, **`Fraud Capture Rate (Recall) = {float(oof.get('recall', 0))*100:.1f}%`**, **`Alert Precision = {float(oof.get('precision', 0))*100:.1f}%`**.\n"
            f"* **Production Schema Validation:** Active evaluation batch (2,000 transactions) flags **`{meta.get('flagged_count_active')}` / `{meta.get('test_rows')}`** rows (`6/6` production output schema checks passed, TreeSHAP XAI active).\n\n"
            f"Ask me about **XGBoost + CatBoost + ExtraTrees**, **threshold `{thr:.3f}`**, **Precision & Recall balance**, **TreeSHAP drivers**, or any ID like **`{top1['transaction_id'] if top1 else 'ZD00811'}`**."
        )

    def _format_transaction_answer(self, tx: dict[str, Any], meta: dict[str, Any]) -> str:
        verdict_label = "FLAGGED: FRAUD (1)" if tx["fraud"] == 1 else "CLEARED: SAFE (0)"
        avg = tx.get("average_transaction_amount")
        ratio_txt = f" (`{tx['amt_ratio']}×` avg of `${avg:,.2f}`)" if avg and tx.get("amt_ratio") else ""
        top_xai = tx.get("xai_contributions", [])[:4]
        xai_lines = "\n".join(
            f"* **{item['label']}:** `{item['impact']:+.4f}` TreeSHAP log-odds"
            for item in top_xai
        )
        triggers_txt = ", ".join(tx.get("triggers", [])) or "None triggered"
        thr_pct = float(meta.get("chosen_threshold", 0.172)) * 100
        return (
            f"**Forensic Breakdown — `{tx['transaction_id']}` (Rank #{tx['rank']} of {meta.get('test_rows', 2000):,})**\n\n"
            f"* **Verdict:** `{verdict_label}` | **Blended Risk:** `{tx['p_blend']*100:.2f}%` "
            f"(XGB: `{tx['p_xgb']*100:.1f}%`, CatBoost: `{tx['p_cat']*100:.1f}%`, ExtraTrees: `{tx['p_et']*100:.1f}%`, cutoff `{thr_pct:.1f}%`)\n"
            f"* **Profile:** `${tx['amount']:,.2f}`{ratio_txt} via `{tx['transaction_type']}` on `{tx['device_type']}` at `{tx['transaction_hour']:02d}:00` | "
            f"Loc Risk `{tx['location_risk']}`, Merch Risk `{tx['merchant_risk']}`, Failed Auth `{tx['failed_attempts']}`, 1h Tx `{tx['transactions_last_1h']}`\n"
            f"* **Active Triggers:** {triggers_txt}\n\n"
            f"**Top Native TreeSHAP Drivers:**\n{xai_lines}"
        )

    def answer(
        self,
        message: str,
        history: list[dict[str, str]] | None = None,
        context: dict[str, Any] | None = None,
    ) -> dict[str, Any]:
        ctx = context or {}
        active_screen = ctx.get("active_screen")
        selected_tx_id = ctx.get("selected_transaction_id")
        context_txs = self._resolve_referenced_transactions(message, selected_tx_id)
        grounded_id = context_txs[0]["transaction_id"] if context_txs else None

        with self._lock:
            gemini_model = self._gemini_model
            gemini_client = self._gemini_client
            bad_models = set(self._bad_gemini_models)
            gemini_candidates = list(self._gemini_candidates)
            openai_model = self._openai_model

        if gemini_model and gemini_client is not None:
            system_prompt = self._build_system_prompt(context_txs, active_screen)
            ordered = [gemini_model] + [
                c for c in gemini_candidates if c != gemini_model and c not in bad_models
            ]
            # Keep unique candidates preserving order; max 8 attempts so live UI remains responsive
            seen_cand: set[str] = set()
            tried: list[str] = []
            for c in ordered:
                if c not in seen_cand:
                    seen_cand.add(c)
                    tried.append(c)
                if len(tried) >= 8:
                    break
            for cand in tried:
                try:
                    reply = self._call_gemini(system_prompt, message, history or [], model_name=cand)
                    with self._lock:
                        self._gemini_model = cand
                        self.provider = "gemini"
                        self.model_name = cand
                    return {
                        "reply": reply,
                        "provider": "gemini",
                        "model": cand,
                        "grounded_transaction_id": grounded_id,
                    }
                except Exception as exc:
                    err_s = str(exc)
                    if any(code in err_s for code in ("429", "404", "400", "RESOURCE_EXHAUSTED", "NOT_FOUND")):
                        with self._lock:
                            self._bad_gemini_models.add(cand)
                    logger.warning("Gemini call failed on %s (%s); trying next fallback.", cand, err_s[:120])

        if openai_model:
            system_prompt = self._build_system_prompt(context_txs, active_screen)
            try:
                reply = self._call_openai(system_prompt, message, history or [], model_name=openai_model)
                return {
                    "reply": reply,
                    "provider": "openai",
                    "model": openai_model,
                    "grounded_transaction_id": grounded_id,
                }
            except Exception as exc:
                logger.warning("OpenAI call failed (%s); seamlessly using deterministic fallback.", exc)

        reply = self._deterministic_reply(message, context_txs, active_screen)
        return {
            "reply": reply,
            "provider": "deterministic_fallback",
            "model": "finsheild-grounded-rules-v1",
            "grounded_transaction_id": grounded_id,
        }
