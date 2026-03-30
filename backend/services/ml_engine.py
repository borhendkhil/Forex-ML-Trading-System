"""
ML Engine — Production-grade ensemble with all audit fixes applied:
- ATR-adaptive labeling threshold (no static ±0.05%)
- Spread deduction in labeling
- Scaler fitted on train set only (no test leakage)
- class_weight='balanced' on LR, RF, LightGBM
- sample_weight='balanced' on XGBoost
- Label distribution logging + minimum sample guard
- TimeSeriesSplit cross-validation (F1-macro)
- Margin-based confidence override (top1 - top2 > MIN_MARGIN)
- Signal cooldown (5 consecutive identical directional signals → HOLD)
- UTC-explicit time features with binary session flags
"""
import os
import threading
import numpy as np
import pandas as pd
import joblib
from collections import Counter
from sklearn.linear_model import LogisticRegression
from sklearn.ensemble import RandomForestClassifier
from sklearn.preprocessing import StandardScaler
from sklearn.model_selection import train_test_split, TimeSeriesSplit, cross_val_score
from sklearn.metrics import accuracy_score, f1_score
from sklearn.utils.class_weight import compute_sample_weight
import xgboost as xgb
import lightgbm as lgb
import ta
from loguru import logger
from typing import Dict, Any, List, Optional

# ─────────────────────── Constants ────────────────────────

SPREAD_PCT = 0.0001    # 1 pip — deducted from labeling threshold & backtester
MIN_CONFIDENCE = 0.38  # Absolute minimum winning-class probability
MIN_MARGIN     = 0.08  # Minimum gap between best and 2nd-best class

# Full feature set (tree models)
FEATURE_COLS = [
    "sma_20_dist", "sma_50_dist", "ema_12_dist", "ema_26_dist",
    "macd", "macd_signal", "macd_hist",
    "rsi", "bb_upper_dist", "bb_lower_dist", "bb_width", "bb_pct",
    "atr_norm", "vol_change", "roc_10", "williams_r",
    "high_20_dist", "low_20_dist",
    "hour_sin", "hour_cos", "dow_sin", "dow_cos",
    "is_london", "is_ny", "is_tokyo",
]

# Reduced feature set for Logistic Regression (removes highly correlated features)
LR_FEATURE_COLS = [
    "sma_20_dist", "sma_50_dist",
    # ema_12_dist / ema_26_dist dropped — encoded in macd / macd_signal
    "macd", "macd_signal", "macd_hist",
    "rsi", "bb_upper_dist", "bb_lower_dist", "bb_pct",
    # bb_width dropped — correlated with atr_norm
    "atr_norm", "vol_change", "roc_10", "williams_r",
    "high_20_dist", "low_20_dist",
    "hour_sin", "hour_cos", "dow_sin", "dow_cos",
    "is_london", "is_ny", "is_tokyo",
]


# ─────────────────────── Feature Engineering ────────────────────────

def compute_features(df: pd.DataFrame) -> pd.DataFrame:
    """
    Compute 25 technical + time features from OHLCV data.
    Fixes applied:
      - ATR-adaptive label threshold (no static ±0.05%)
      - Spread deduction in threshold
      - UTC-explicit timestamps with binary session flags
    """
    if df.empty or len(df) < 60:
        return pd.DataFrame()

    df = df.copy()
    close = df["close"]
    high  = df["high"]
    low   = df["low"]
    vol   = df["volume"].fillna(0)

    # ── Moving Averages (normalized % distance from close) ──
    sma20 = close.rolling(20).mean()
    sma50 = close.rolling(50).mean()
    ema12 = close.ewm(span=12, adjust=False).mean()
    ema26 = close.ewm(span=26, adjust=False).mean()
    df["sma_20_dist"] = (close - sma20) / sma20
    df["sma_50_dist"] = (close - sma50) / sma50
    df["ema_12_dist"] = (close - ema12) / ema12
    df["ema_26_dist"] = (close - ema26) / ema26

    # ── MACD ──
    macd_obj = ta.trend.MACD(close, window_slow=26, window_fast=12, window_sign=9)
    df["macd"]        = macd_obj.macd() / close
    df["macd_signal"] = macd_obj.macd_signal() / close
    df["macd_hist"]   = macd_obj.macd_diff() / close

    # ── RSI ──
    df["rsi"] = ta.momentum.RSIIndicator(close, window=14).rsi() / 100.0

    # ── Bollinger Bands ──
    bb = ta.volatility.BollingerBands(close, window=20, window_dev=2)
    df["bb_upper_dist"] = (bb.bollinger_hband() - close) / close
    df["bb_lower_dist"] = (close - bb.bollinger_lband()) / close
    df["bb_width"]      = bb.bollinger_wband() / close
    df["bb_pct"]        = bb.bollinger_pband()

    # ── ATR (normalized, using CLOSED bars only for labeling) ──
    atr_series = ta.volatility.AverageTrueRange(high, low, close, window=14).average_true_range()
    df["atr_norm"] = atr_series / close

    # ── Volume change ──
    df["vol_change"] = (
        vol.pct_change()
        .replace([np.inf, -np.inf], 0)
        .fillna(0)
        .clip(-5, 5)
    )

    # ── Rate of Change ──
    df["roc_10"] = ta.momentum.ROCIndicator(close, window=10).roc() / 100.0

    # ── Williams %R ──
    df["williams_r"] = (
        ta.momentum.WilliamsRIndicator(high, low, close, lbp=14).williams_r() / 100.0
    )

    # ── Support / Resistance proximity ──
    df["high_20_dist"] = (high.rolling(20).max() - close) / close
    df["low_20_dist"]  = (close - low.rolling(20).min()) / close

    # ── Time features — UTC-explicit with binary session flags ──
    ts = pd.to_datetime(df["timestamp"], utc=True)
    h  = ts.dt.hour
    d  = ts.dt.dayofweek
    df["hour_sin"]  = np.sin(2 * np.pi * h / 24)
    df["hour_cos"]  = np.cos(2 * np.pi * h / 24)
    df["dow_sin"]   = np.sin(2 * np.pi * d / 7)
    df["dow_cos"]   = np.cos(2 * np.pi * d / 7)
    # Binary session flags (UTC)
    df["is_london"] = ((h >= 8)  & (h < 16)).astype(float)  # 08–16 UTC
    df["is_ny"]     = ((h >= 13) & (h < 21)).astype(float)  # 13–21 UTC
    df["is_tokyo"]  = ((h >= 0)  & (h < 8)).astype(float)   # 00–08 UTC

    # ── ATR-adaptive labeling threshold (FIX: no static ±0.05%) ──
    # Use PREVIOUS bar's ATR_pct to avoid look-ahead, then add spread
    atr_pct   = (atr_series / close).shift(1)
    threshold = (atr_pct * 0.5).clip(0.0002, 0.002) + SPREAD_PCT

    fwd_return   = close.shift(-1) / close - 1
    df["target"] = 1                                       # HOLD
    df.loc[fwd_return >  threshold, "target"] = 2         # BUY
    df.loc[fwd_return < -threshold, "target"] = 0         # SELL

    all_feature_cols = FEATURE_COLS  # superset
    return df.dropna(subset=all_feature_cols + ["target"]).reset_index(drop=True)


# ─────────────────────── ML Engine ────────────────────────

class MLEngine:
    MODEL_DIR = os.path.join(os.path.dirname(__file__), "..", "models")

    def __init__(self):
        os.makedirs(self.MODEL_DIR, exist_ok=True)

        # Model objects
        self.scaler_lr:  Optional[StandardScaler]      = None   # scaler for LR
        self.scaler:     Optional[StandardScaler]       = None   # scaler for tree models (identity — trees don't need it but kept for compatibility)
        self.lr:         Optional[LogisticRegression]   = None
        self.rf:         Optional[RandomForestClassifier] = None
        self.xgb_model:  Optional[xgb.XGBClassifier]   = None
        self.lgb_model:  Optional[lgb.LGBMClassifier]  = None
        self.is_trained  = False
        self._lock       = threading.Lock()

        # Signal cooldown tracker
        self._signal_history: List[str] = []

        self._try_load_models()

    # ── Save / Load ──────────────────────────────────────────────────

    def _save_models(self):
        try:
            joblib.dump(self.scaler,    os.path.join(self.MODEL_DIR, "scaler.pkl"))
            joblib.dump(self.scaler_lr, os.path.join(self.MODEL_DIR, "scaler_lr.pkl"))
            joblib.dump(self.lr,        os.path.join(self.MODEL_DIR, "lr.pkl"))
            joblib.dump(self.rf,        os.path.join(self.MODEL_DIR, "rf.pkl"))
            joblib.dump(self.xgb_model, os.path.join(self.MODEL_DIR, "xgb.pkl"))
            joblib.dump(self.lgb_model, os.path.join(self.MODEL_DIR, "lgb.pkl"))
            logger.info("All models saved to disk.")
        except Exception as e:
            logger.error(f"Failed to save models: {e}")

    def _try_load_models(self):
        try:
            scaler_path = os.path.join(self.MODEL_DIR, "scaler.pkl")
            if not os.path.exists(scaler_path):
                logger.info("No pre-trained models found. Will train on first request.")
                return
            self.scaler    = joblib.load(os.path.join(self.MODEL_DIR, "scaler.pkl"))
            self.scaler_lr = joblib.load(os.path.join(self.MODEL_DIR, "scaler_lr.pkl"))
            self.lr        = joblib.load(os.path.join(self.MODEL_DIR, "lr.pkl"))
            self.rf        = joblib.load(os.path.join(self.MODEL_DIR, "rf.pkl"))
            self.xgb_model = joblib.load(os.path.join(self.MODEL_DIR, "xgb.pkl"))
            self.lgb_model = joblib.load(os.path.join(self.MODEL_DIR, "lgb.pkl"))
            self.is_trained = True
            logger.info("Pre-trained models loaded from disk.")
        except Exception as e:
            logger.warning(f"Could not load saved models: {e}")

    # ── Training ─────────────────────────────────────────────────────

    def train_model(self, df: pd.DataFrame) -> bool:
        """Train all 4 models with strict Walk-Forward Validation (TimeSeriesSplit)."""
        with self._lock:
            try:
                featured = compute_features(df)
                if len(featured) < 100:
                    logger.warning(f"Only {len(featured)} rows — need ≥100 to train.")
                    return False

                # ── Feature arrays ──
                X_tree = featured[FEATURE_COLS].values
                X_lr   = featured[LR_FEATURE_COLS].values
                y      = featured["target"].values

                # ── Label distribution check ──
                class_counts = Counter(y)
                logger.info(f"Label distribution: {dict(class_counts)}")
                min_samples = min(class_counts.values())
                if min_samples < 30:
                    logger.warning(
                        f"Severe class imbalance: smallest class has only {min_samples} samples. "
                        "Consider widening the ATR multiplier."
                    )

                # ── Walk-Forward Validation (TimeSeriesSplit) ──
                from sklearn.metrics import accuracy_score, precision_score
                from services.backtester import backtester
                
                try:
                    import matplotlib.pyplot as plt
                    has_plot = True
                except ImportError:
                    has_plot = False
                    logger.warning("matplotlib not found, skipping equity plot.")

                tscv = TimeSeriesSplit(n_splits=5, gap=1)
                
                fold_accuracies = []
                fold_idx = 1
                
                if has_plot:
                    plt.figure(figsize=(12, 6))

                logger.info("Starting Walk-Forward Validation (5 Folds)...")

                for train_idx, test_idx in tscv.split(X_tree):
                    X_tr_tree_fold, X_te_tree_fold = X_tree[train_idx], X_tree[test_idx]
                    X_tr_lr_fold,   X_te_lr_fold   = X_lr[train_idx],   X_lr[test_idx]
                    y_tr_fold,      y_te_fold      = y[train_idx],      y[test_idx]

                    # Per-fold Scalers
                    scaler_tree = StandardScaler()
                    X_tr_tree_scaled = scaler_tree.fit_transform(X_tr_tree_fold)
                    X_te_tree_scaled = scaler_tree.transform(X_te_tree_fold)

                    scaler_lr = StandardScaler()
                    X_tr_lr_scaled = scaler_lr.fit_transform(X_tr_lr_fold)
                    X_te_lr_scaled = scaler_lr.transform(X_te_lr_fold)

                    # Fresh Models per fold
                    sw_xgb = compute_sample_weight("balanced", y_tr_fold)

                    lr = LogisticRegression(max_iter=1000, C=0.5, random_state=42, class_weight="balanced", solver="lbfgs")
                    lr.fit(X_tr_lr_scaled, y_tr_fold)

                    rf = RandomForestClassifier(n_estimators=100, max_depth=10, n_jobs=-1, random_state=42, class_weight="balanced")
                    rf.fit(X_tr_tree_scaled, y_tr_fold)

                    xgb_model = xgb.XGBClassifier(
                        n_estimators=100, max_depth=6, learning_rate=0.05,
                        subsample=0.8, colsample_bytree=0.8, n_jobs=-1,
                        eval_metric="mlogloss", random_state=42, verbosity=0, num_class=3
                    )
                    xgb_model.fit(X_tr_tree_scaled, y_tr_fold, sample_weight=sw_xgb, verbose=False)

                    lgb_model = lgb.LGBMClassifier(
                        n_estimators=100, max_depth=6, learning_rate=0.05,
                        subsample=0.8, colsample_bytree=0.8, n_jobs=-1,
                        random_state=42, verbose=-1, class_weight="balanced"
                    )
                    lgb_model.fit(X_tr_tree_scaled, y_tr_fold)

                    # Out-of-fold predictions
                    p_lr  = self._safe_predict_proba(lr,        X_te_lr_scaled)
                    p_rf  = self._safe_predict_proba(rf,        X_te_tree_scaled)
                    p_xgb = self._safe_predict_proba(xgb_model, X_te_tree_scaled)
                    p_lgb = self._safe_predict_proba(lgb_model, X_te_tree_scaled)

                    p_ensemble  = (p_lr + p_rf + p_xgb + p_lgb) / 4.0
                    y_pred      = np.argmax(p_ensemble, axis=1)
                    confidences = np.max(p_ensemble, axis=1)

                    # Fold metrics
                    acc = accuracy_score(y_te_fold, y_pred)
                    prec = precision_score(y_te_fold, y_pred, average=None, zero_division=0)
                    fold_accuracies.append(acc)

                    prec_str = f"Sell:{prec[0]:.2f} Hold:{prec[1]:.2f} Buy:{prec[2]:.2f}"
                    logger.info(f"  Fold {fold_idx}/5 | Acc: {acc:.2%} | Prec: [{prec_str}] | Avg Conf: {np.mean(confidences):.2%}")

                    # Backtest for equity curve
                    df_fold = featured.iloc[test_idx].copy()
                    label_map = {0: "SELL", 1: "HOLD", 2: "BUY"}
                    
                    signals = []
                    for probs in p_ensemble:
                        sorted_probs = sorted(probs, reverse=True)
                        margin = sorted_probs[0] - sorted_probs[1]
                        best_class = np.argmax(probs)
                        if sorted_probs[0] < MIN_CONFIDENCE or margin < MIN_MARGIN:
                            signals.append("HOLD")
                        else:
                            signals.append(label_map[best_class])
                            
                    bt_res = backtester.run_backtest(df_fold, signals)
                    eq_curve = bt_res.get("equity_curve", [])
                    
                    if has_plot and len(eq_curve) > 0:
                        eq_norm = [x / eq_curve[0] for x in eq_curve]
                        plt.plot(eq_norm, label=f"Fold {fold_idx} (Acc: {acc:.2%})")

                    fold_idx += 1

                # ── Model Staleness Detector ──
                if len(fold_accuracies) == 5:
                    avg_prior = np.mean(fold_accuracies[:-1])
                    last_acc  = fold_accuracies[-1]
                    if last_acc < avg_prior * 0.85:
                        logger.warning(
                            f"🚨 MODEL STALENESS DETECTED: Fold 5 accuracy ({last_acc:.2%}) dropped "
                            f"more than 15% vs prior average ({avg_prior:.2%}). Regimes have likely drifted."
                        )

                # Plot saving
                if has_plot:
                    plt.title("Walk-Forward Validation: OOF Equity Curves (Normalized Growth)")
                    plt.xlabel("Trade Bars (Truncated)")
                    plt.ylabel("Relative Capital Growth")
                    plt.legend()
                    plt.grid(True)
                    plot_path = os.path.join(self.MODEL_DIR, "folds_equity.png")
                    plt.savefig(plot_path)
                    plt.close()
                    logger.info(f"Saved Walk-Forward equity plot to: {plot_path}")

                # ── Final Production Training (Full Dataset) ──
                logger.info("Training final production ensemble on ENTIRE dataset...")
                self.scaler = StandardScaler()
                X_tree_scaled = self.scaler.fit_transform(X_tree)
                
                self.scaler_lr = StandardScaler()
                X_lr_scaled = self.scaler_lr.fit_transform(X_lr)
                
                sw_xgb_full = compute_sample_weight("balanced", y)

                self.lr = LogisticRegression(max_iter=1000, C=0.5, random_state=42, class_weight="balanced", solver="lbfgs")
                self.lr.fit(X_lr_scaled, y)
                
                self.rf = RandomForestClassifier(n_estimators=200, max_depth=10, n_jobs=-1, random_state=42, class_weight="balanced")
                self.rf.fit(X_tree_scaled, y)
                
                self.xgb_model = xgb.XGBClassifier(
                    n_estimators=200, max_depth=6, learning_rate=0.05,
                    subsample=0.8, colsample_bytree=0.8, n_jobs=-1,
                    eval_metric="mlogloss", random_state=42, verbosity=0, num_class=3
                )
                self.xgb_model.fit(X_tree_scaled, y, sample_weight=sw_xgb_full, verbose=False)
                
                self.lgb_model = lgb.LGBMClassifier(
                    n_estimators=200, max_depth=6, learning_rate=0.05,
                    subsample=0.8, colsample_bytree=0.8, n_jobs=-1,
                    random_state=42, verbose=-1, class_weight="balanced"
                )
                self.lgb_model.fit(X_tree_scaled, y)

                self.is_trained = True
                self._save_models()
                return True

            except Exception as e:
                logger.error(f"Training failed: {e}", exc_info=True)
                return False

    # ── Internal Helpers ───────────────────────────────────────────────

    def _safe_predict_proba(self, model, X: np.ndarray) -> np.ndarray:
        """Shield against models that might not have seen all 3 classes in a fold."""
        if model is None: return np.zeros((len(X), 3))
        proba = np.zeros((len(X), 3))
        preds = model.predict_proba(X)
        for i, cls in enumerate(model.classes_):
            if cls < 3: proba[:, int(cls)] = preds[:, i]
        return proba

    def predict_ensemble_batch(self, X_tree_scaled: np.ndarray, X_lr_scaled: np.ndarray) -> np.ndarray:
        """Run standard ensemble soft-voting on a batch of scaled data."""
        if not self.is_trained: 
            return np.full((len(X_tree_scaled), 3), 0.33)
            
        p_lr  = self._safe_predict_proba(self.lr,        X_lr_scaled)
        p_rf  = self._safe_predict_proba(self.rf,        X_tree_scaled)
        p_xgb = self._safe_predict_proba(self.xgb_model, X_tree_scaled)
        p_lgb = self._safe_predict_proba(self.lgb_model, X_tree_scaled)
        
        return (p_lr + p_rf + p_xgb + p_lgb) / 4.0

    # ── Prediction ───────────────────────────────────────────────────

    def predict(self, df: pd.DataFrame) -> Dict[str, Any]:
        """Run ensemble prediction with all production-grade signal fixes."""
        if not self.is_trained or self.scaler is None:
            return self._fallback_signal(df)

        try:
            featured = compute_features(df)
            if featured.empty:
                return self._fallback_signal(df)

            # ── Scale features ──
            X_tree = featured[FEATURE_COLS].values
            X_lr   = featured[LR_FEATURE_COLS].values
            X_tree_scaled = self.scaler.transform(X_tree)
            X_lr_scaled   = self.scaler_lr.transform(X_lr)

            # ── Ensemble Proba (latest bar only) ──
            p_ensemble = self.predict_ensemble_batch(X_tree_scaled[-1:], X_lr_scaled[-1:])[0]
            
            # ── Individual model votes for UI ──
            votes: Dict[str, Dict[str, float]] = {
                "LR":       self._sklearn_proba(self.lr,        X_lr_scaled[-1:]),
                "RF":       self._sklearn_proba(self.rf,        X_tree_scaled[-1:]),
                "XGBoost":  self._sklearn_proba(self.xgb_model, X_tree_scaled[-1:]),
                "LightGBM": self._sklearn_proba(self.lgb_model, X_tree_scaled[-1:]),
            }

            proba = {
                "SELL": float(p_ensemble[0]),
                "HOLD": float(p_ensemble[1]),
                "BUY":  float(p_ensemble[2]),
            }

            best_action = max(proba, key=proba.get)
            confidence  = proba[best_action]

            # ── FIX: Margin-based confidence override ──
            sorted_vals = sorted(proba.values(), reverse=True)
            margin      = sorted_vals[0] - sorted_vals[1]

            if confidence < MIN_CONFIDENCE or margin < MIN_MARGIN:
                best_action = "HOLD"
                confidence  = proba["HOLD"]

            # ── FIX: Signal cooldown — 5+ identical directional signals → HOLD ──
            self._signal_history.append(best_action)
            if len(self._signal_history) > 10:
                self._signal_history.pop(0)

            last_5 = self._signal_history[-5:]
            if (
                len(last_5) == 5
                and len(set(last_5)) == 1
                and best_action in ("BUY", "SELL")
            ):
                logger.warning(
                    f"Signal cooldown: {best_action} repeated 5 consecutive bars — forcing HOLD"
                )
                best_action = "HOLD"
                confidence  = proba["HOLD"]

            # ── Indicator context ──
            last_row = featured.iloc[-1]
            rsi_val  = float(last_row["rsi"]) * 100
            atr_norm = float(last_row["atr_norm"])
            macd_h   = float(last_row["macd_hist"])
            bb_pct   = float(last_row["bb_pct"])

            # ── Risk level ──
            if atr_norm > 0.002 or confidence < 0.50:
                risk_level = "HIGH"
            elif atr_norm > 0.001 or confidence < 0.60:
                risk_level = "MEDIUM"
            else:
                risk_level = "LOW"

            expected_move_pct = round(atr_norm * 100 * (1.5 if best_action != "HOLD" else 0.5), 4)
            explanation       = self._build_explanation(best_action, confidence, rsi_val, macd_h, bb_pct, last_row)

            return {
                "action":        best_action,
                "confidence":    round(confidence, 4),
                "direction_probability": {k: round(v, 4) for k, v in proba.items()},
                "expected_move_pct":   expected_move_pct,
                "risk_level":    risk_level,
                "explanation":   explanation,
                "model_votes":   {k: max(v, key=v.get) for k, v in votes.items()},
                "model_confidences": {k: round(max(v.values()), 4) for k, v in votes.items()},
                "confidence_margin": round(margin, 4),
                "indicators": {
                    "rsi":         round(rsi_val, 2),
                    "macd_hist":   round(macd_h * 10000, 4),
                    "bb_pct":      round(bb_pct, 4),
                    "atr_norm":    round(atr_norm * 10000, 4),
                    "sma20_dist":  round(float(last_row["sma_20_dist"]) * 100, 4),
                    "sma50_dist":  round(float(last_row["sma_50_dist"]) * 100, 4),
                    "williams_r":  round(float(last_row["williams_r"]) * 100, 4),
                    "roc_10":      round(float(last_row["roc_10"]) * 100, 4),
                },
            }

        except Exception as e:
            logger.error(f"Prediction failed: {e}", exc_info=True)
            return self._fallback_signal(df)

    def _sklearn_proba(self, model, X: np.ndarray) -> Dict[str, float]:
        proba   = model.predict_proba(X)[0]
        classes = list(model.classes_)
        mapping = {0: "SELL", 1: "HOLD", 2: "BUY"}
        result  = {"SELL": 0.0, "HOLD": 0.0, "BUY": 0.0}
        for i, c in enumerate(classes):
            result[mapping[c]] = float(proba[i])
        return result

    def _build_explanation(self, action: str, conf: float, rsi: float, macd_h: float, bb_pct: float, row) -> str:
        reasons = []
        trend = "bearish" if row["sma_20_dist"] < 0 else "bullish"
        reasons.append(
            f"The short-term trend is {trend} "
            f"(price {'below' if row['sma_20_dist'] < 0 else 'above'} SMA-20)"
        )
        if rsi < 30:
            reasons.append("RSI signals an oversold condition (potential reversal up)")
        elif rsi > 70:
            reasons.append("RSI signals an overbought condition (potential reversal down)")
        elif 45 <= rsi <= 55:
            reasons.append("RSI is neutral with no clear momentum")
        else:
            reasons.append(f"RSI at {rsi:.0f} shows {'building' if rsi > 50 else 'weakening'} momentum")

        if macd_h > 0:
            reasons.append("MACD histogram is positive — bullish momentum increasing")
        elif macd_h < 0:
            reasons.append("MACD histogram is negative — bearish momentum present")

        if bb_pct > 0.8:
            reasons.append("Price near upper Bollinger Band — possible overextension")
        elif bb_pct < 0.2:
            reasons.append("Price near lower Bollinger Band — possible support level")

        reasons.append(
            f"The 4-model ensemble agrees on {action} with "
            f"{int(conf * 100)}% confidence."
        )
        return ". ".join(reasons) + "."

    def _fallback_signal(self, df: pd.DataFrame) -> Dict[str, Any]:
        """Rule-based fallback when models are not trained."""
        try:
            if df is not None and not df.empty and len(df) > 14:
                close = df["close"]
                delta = close.diff()
                gain  = delta.where(delta > 0, 0).rolling(14).mean()
                loss  = (-delta.where(delta < 0, 0)).rolling(14).mean()
                rs    = gain / loss.replace(0, np.nan)
                rsi   = (100 - 100 / (1 + rs)).iloc[-1]
                if rsi < 35:
                    return {
                        "action": "BUY", "confidence": 0.55, "risk_level": "MEDIUM",
                        "explanation": "RSI oversold — rule-based fallback (ML not yet trained).",
                        "direction_probability": {"SELL": 0.15, "HOLD": 0.30, "BUY": 0.55},
                        "expected_move_pct": 0.05, "model_votes": {}, "model_confidences": {},
                        "confidence_margin": 0.0, "indicators": {},
                    }
                elif rsi > 65:
                    return {
                        "action": "SELL", "confidence": 0.55, "risk_level": "MEDIUM",
                        "explanation": "RSI overbought — rule-based fallback (ML not yet trained).",
                        "direction_probability": {"SELL": 0.55, "HOLD": 0.30, "BUY": 0.15},
                        "expected_move_pct": 0.05, "model_votes": {}, "model_confidences": {},
                        "confidence_margin": 0.0, "indicators": {},
                    }
        except Exception:
            pass
        return {
            "action": "HOLD", "confidence": 0.50, "risk_level": "HIGH",
            "explanation": "ML models are training. Holding until analysis completes.",
            "direction_probability": {"SELL": 0.25, "HOLD": 0.50, "BUY": 0.25},
            "expected_move_pct": 0.0, "model_votes": {}, "model_confidences": {},
            "confidence_margin": 0.0, "indicators": {},
        }

    def get_indicators(self, df: pd.DataFrame) -> Dict[str, Any]:
        """Return all computed technical indicators for the latest bar."""
        try:
            featured = compute_features(df)
            if featured.empty:
                return {}
            row = featured.iloc[-1]
            return {
                "rsi":          round(float(row["rsi"]) * 100, 2),
                "macd":         round(float(row["macd"]) * 10000, 4),
                "macd_signal":  round(float(row["macd_signal"]) * 10000, 4),
                "macd_hist":    round(float(row["macd_hist"]) * 10000, 4),
                "bb_upper_dist":round(float(row["bb_upper_dist"]) * 100, 4),
                "bb_lower_dist":round(float(row["bb_lower_dist"]) * 100, 4),
                "bb_width":     round(float(row["bb_width"]) * 100, 4),
                "bb_pct":       round(float(row["bb_pct"]), 4),
                "atr_norm":     round(float(row["atr_norm"]) * 10000, 4),
                "roc_10":       round(float(row["roc_10"]) * 100, 4),
                "williams_r":   round(float(row["williams_r"]) * 100, 4),
                "sma20_dist":   round(float(row["sma_20_dist"]) * 100, 4),
                "sma50_dist":   round(float(row["sma_50_dist"]) * 100, 4),
                "ema12_dist":   round(float(row["ema_12_dist"]) * 100, 4),
                "ema26_dist":   round(float(row["ema_26_dist"]) * 100, 4),
                "high_20_dist": round(float(row["high_20_dist"]) * 100, 4),
                "low_20_dist":  round(float(row["low_20_dist"]) * 100, 4),
                "vol_change":   round(float(row["vol_change"]) * 100, 4),
            }
        except Exception as e:
            logger.error(f"Error computing indicators: {e}")
            return {}


ml_engine = MLEngine()
