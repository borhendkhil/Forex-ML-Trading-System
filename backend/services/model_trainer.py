"""
Background Model Trainer — trains models on Forex data asynchronously on startup.
Audit fix: Added weekly retraining schedule (Sundays 22:00 UTC before weekly open).
"""
import time
import threading
from loguru import logger
from services.data_fetcher import data_fetcher
from services.ml_engine import ml_engine

# ──────────────────────────────── Training ────────────────────────────────

def _train_on_forex():
    """Fetch EUR/USD + USD/JPY historical data and train all 4 models."""
    logger.info("🔧 Background training thread started...")

    pairs = [
        ("EUR/USD", "EURUSD=X", "1h"),
        ("USD/JPY", "JPY=X",    "1h"),
        ("XAU/USD", "GC=F",     "1h"),
    ]

    combined_dfs = []
    for name, symbol, tf in pairs:
        logger.info(f"  Fetching {name} ({symbol})...")
        df = data_fetcher.get_forex_ohlcv(symbol, interval=tf)
        if df is not None and not df.empty:
            df["pair"] = name
            combined_dfs.append(df)
            logger.info(f"  ✅ {len(df)} bars for {name}")
        else:
            logger.warning(f"  ⚠️  No data for {name}")

    if not combined_dfs:
        logger.error("No training data — models will run in fallback mode.")
        return

    import pandas as pd
    all_data = (
        pd.concat(combined_dfs, ignore_index=True)
        .sort_values("timestamp")
        .reset_index(drop=True)
    )
    logger.info(f"Training on {len(all_data)} total bars from {len(combined_dfs)} pairs...")

    success = ml_engine.train_model(all_data)
    if success:
        logger.info("✅ All models trained and saved successfully!")
        
        # ── Automated Post-Training Backtest (EUR/USD) ──
        try:
            from services.backtester import backtester
            from services.ml_engine import compute_features, FEATURE_COLS
            
            logger.info("📊 Executing automated post-training backtest for EUR/USD...")
            bt_df = data_fetcher.get_forex_ohlcv("EURUSD=X", interval="1h", period="365d")
            
            if bt_df is not None and not bt_df.empty:
                featured = compute_features(bt_df)
                if not featured.empty and ml_engine.scaler is not None:
                    X = ml_engine.scaler.transform(featured[FEATURE_COLS].values)
                    
                    # Quick robust predictions from Random Forest
                    preds = ml_engine.rf.predict(X)
                    label_map = {0: "SELL", 1: "HOLD", 2: "BUY"}
                    signals = [label_map[p] for p in preds]
                    
                    bt_res = backtester.run_backtest(featured, signals)
                    start_d = pd.to_datetime(bt_df.index[0]).date()
                    end_d   = pd.to_datetime(bt_df.index[-1]).date()
                    logger.info(
                        f"🏆 Backtest Results [{start_d} to {end_d}]: "
                        f"Return: {bt_res.get('total_return', 0):.2f}% | "
                        f"Win Rate: {bt_res.get('win_rate', 0):.2f}% | "
                        f"Sharpe: {bt_res.get('sharpe_ratio', 0):.2f} | "
                        f"Trades: {bt_res.get('trades', 0)}"
                    )
        except Exception as e:
            logger.error(f"Post-training backtest failed: {e}")

    else:
        logger.error("❌ Training failed — API will use fallback rule-based signals.")


# ──────────────────────────────── Scheduler ────────────────────────────────

def _retraining_schedule_loop():
    """
    1-Year retraining scheduler.
    Runs once a year (Jan 1st, 00:00 UTC).
    """
    import datetime

    logger.info("📅 1-Year retraining scheduler started.")
    last_retrain_trigger = None

    while True:
        now  = datetime.datetime.utcnow()
        
        # Trigger exactly on Jan 1st at 00:xx UTC
        if now.month == 1 and now.day == 1 and now.hour == 0:
            trigger_id = f"{now.year}"
            if trigger_id != last_retrain_trigger:
                logger.info(f"🔄 1-Year retrain triggered ({trigger_id})...")
                _train_on_forex()
                last_retrain_trigger = trigger_id

        time.sleep(60)   # check every minute


# ──────────────────────────────── Entry Point ────────────────────────────────

def start_background_training():
    """Start model training and the weekly retraining scheduler in daemon threads."""
    # ── Initial training (only if no saved models exist) ──
    if ml_engine.is_trained:
        logger.info("Pre-trained models already loaded — skipping initial training.")
    else:
        t1 = threading.Thread(
            target=_train_on_forex, daemon=True, name="ModelTrainer"
        )
        t1.start()
        logger.info("Background training thread launched.")

    # ── Weekly retraining scheduler (always launched) ──
    t2 = threading.Thread(
        target=_retraining_schedule_loop, daemon=True, name="RetrainScheduler"
    )
    t2.start()
    logger.info("Weekly retraining scheduler launched.")
