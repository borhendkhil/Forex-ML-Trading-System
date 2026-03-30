from fastapi import FastAPI, HTTPException, Depends, BackgroundTasks
from fastapi.middleware.cors import CORSMiddleware
from pydantic import BaseModel
import uvicorn
import pandas as pd
import numpy as np
from typing import List, Dict, Optional, Any
from loguru import logger

from services.data_fetcher import data_fetcher, FOREX_PAIRS
from services.ml_engine import ml_engine, compute_features, FEATURE_COLS, LR_FEATURE_COLS
from services.backtester import backtester
from services.risk_manager import risk_manager
from services.model_trainer import start_background_training
from database import init_db, get_db, TradeHistory, UserStrategy
from sqlalchemy.orm import Session

app = FastAPI(
    title="Forex ML Trading System API",
    description="Multi-model ML ensemble for EUR/USD and USD/JPY Forex trading signals",
    version="2.0.0",
)

app.add_middleware(
    CORSMiddleware,
    allow_origins=["*"],
    allow_credentials=True,
    allow_methods=["*"],
    allow_headers=["*"],
)

# ─────────────────────── Startup ────────────────────────

@app.on_event("startup")
async def startup_event():
    init_db()
    logger.info("Database initialized.")
    start_background_training()

# ─────────────────────── Root ────────────────────────

@app.get("/")
async def root():
    return {
        "message": "Forex ML Trading System API v2.0",
        "models_trained": ml_engine.is_trained,
        "supported_pairs": list(FOREX_PAIRS.keys()),
    }

# ─────────────────────── Forex Pairs ────────────────────────

@app.get("/api/forex/pairs")
async def get_forex_pairs():
    """Return current price and metadata for all supported Forex pairs."""
    try:
        prices = data_fetcher.get_all_forex_prices()
        return {"pairs": prices, "count": len(prices)}
    except Exception as e:
        logger.error(f"Error fetching forex pairs: {e}")
        raise HTTPException(status_code=500, detail=str(e))

# ─────────────────────── Market Data ────────────────────────

@app.get("/api/market")
async def get_market_data(symbol: str = "EURUSD=X", timeframe: str = "1h"):
    """Fetch latest price bar for any symbol."""
    try:
        df = data_fetcher.get_ohlcv(symbol, timeframe=timeframe)
        if df is None or df.empty:
            raise HTTPException(status_code=404, detail=f"No data for {symbol}")

        last = df.iloc[-1]
        prev = df.iloc[-2] if len(df) > 1 else last
        change = ((last["close"] - prev["close"]) / prev["close"]) * 100

        return {
            "symbol":     symbol,
            "price":      round(float(last["close"]), 5),
            "open":       round(float(last["open"]), 5),
            "high":       round(float(last["high"]), 5),
            "low":        round(float(last["low"]), 5),
            "volume":     float(last["volume"]) if pd.notna(last.get("volume")) else 0,
            "change_pct": round(float(change), 4),
            "timestamp":  str(last["timestamp"]),
        }
    except HTTPException:
        raise
    except Exception as e:
        logger.error(f"Error fetching market data for {symbol}: {e}")
        raise HTTPException(status_code=500, detail="Internal server error")

# ─────────────────────── Signals ────────────────────────

@app.get("/api/signals")
async def get_signals(symbol: str = "EURUSD=X", timeframe: str = "1h"):
    """
    Run ensemble ML prediction and return full trading signal with
    entry, stop-loss, take-profit, confidence, explanation.
    """
    try:
        df = data_fetcher.get_ohlcv(symbol, timeframe=timeframe)
        if df is None or df.empty:
            return {
                "symbol": symbol, "action": "HOLD", "confidence": 0.0,
                "explanation": "No market data available.",
                "direction_probability": {"SELL": 0.33, "HOLD": 0.34, "BUY": 0.33},
            }

        # ML prediction
        prediction = ml_engine.predict(df)

        # Risk levels
        last_price = float(df.iloc[-1]["close"])
        atr = risk_manager.get_atr(df)
        direction = prediction["action"]
        if direction in ("BUY", "SELL"):
            levels = risk_manager.calculate_levels(last_price, direction, atr)
        else:
            levels = {
                "entry_price":   last_price,
                "stop_loss":     last_price * 0.985,
                "take_profit":   last_price * 1.030,
                "position_size": 0,
                "risk_amount":   0,
                "portfolio_percentage": 0,
                "risk_reward_ratio": 2.0,
                "risk_level": "MEDIUM",
                "sl_distance_pct": 1.5,
                "tp_distance_pct": 3.0,
            }

        trade_allowed = risk_manager.can_trade()
        economic = data_fetcher.get_economic_indicators()
        sentiment = data_fetcher.get_fear_greed_index()

        return {
            "symbol":      symbol,
            "timeframe":   timeframe,
            "timestamp":   str(df.iloc[-1]["timestamp"]),
            **prediction,
            **{f"level_{k}": v for k, v in levels.items()},
            "entry_price": levels["entry_price"],
            "stop_loss":   levels["stop_loss"],
            "take_profit": levels["take_profit"],
            "position_size":        levels["position_size"],
            "risk_amount":          levels["risk_amount"],
            "portfolio_percentage": levels["portfolio_percentage"],
            "risk_reward_ratio":    levels["risk_reward_ratio"],
            "sl_distance_pct":      levels.get("sl_distance_pct", 0),
            "tp_distance_pct":      levels.get("tp_distance_pct", 0),
            "trade_allowed":  trade_allowed,
            "economic":       economic,
            "sentiment":      sentiment,
        }
    except Exception as e:
        logger.error(f"Error generating signal for {symbol}: {e}", exc_info=True)
        return {"symbol": symbol, "action": "HOLD", "confidence": 0.0,
                "explanation": f"Error: {str(e)}", "error": str(e)}

# ─────────────────────── Chart Data ────────────────────────

@app.get("/api/chart")
async def get_chart_data(symbol: str = "EURUSD=X", timeframe: str = "1h"):
    """Return OHLCV data formatted for the charting library."""
    try:
        df = data_fetcher.get_ohlcv(symbol, timeframe=timeframe)
        if df is None or df.empty:
            return []

        chart = []
        for _, row in df.iterrows():
            ts = row["timestamp"]
            if hasattr(ts, "timestamp"):
                t = int(ts.timestamp())
            else:
                t = int(pd.Timestamp(ts).timestamp())
            chart.append({
                "time":   t,
                "open":   round(float(row["open"]),  5),
                "high":   round(float(row["high"]),  5),
                "low":    round(float(row["low"]),   5),
                "close":  round(float(row["close"]), 5),
                "volume": float(row["volume"]) if pd.notna(row.get("volume")) else 0,
                "value":  round(float(row["close"]), 5),
            })
        return chart
    except Exception as e:
        logger.error(f"Error fetching chart data: {e}")
        return []

# ─────────────────────── Indicators ────────────────────────

@app.get("/api/indicators")
async def get_indicators(symbol: str = "EURUSD=X", timeframe: str = "1h"):
    """Return all computed technical indicators for the latest bar."""
    try:
        df = data_fetcher.get_ohlcv(symbol, timeframe=timeframe)
        if df is None or df.empty:
            raise HTTPException(status_code=404, detail="No data")
        indicators = ml_engine.get_indicators(df)
        return {"symbol": symbol, "timeframe": timeframe, "indicators": indicators}
    except HTTPException:
        raise
    except Exception as e:
        logger.error(f"Error fetching indicators: {e}")
        raise HTTPException(status_code=500, detail=str(e))

# ─────────────────────── Backtest ────────────────────────

@app.get("/api/backtest")
async def run_backtest(
    symbol:            str   = "EURUSD=X",
    timeframe:         str   = "1h",
    sl_pct:            float = 0.015,
    tp_pct:            float = 0.030,
    use_random_window: bool  = False,
):
    """Run a backtest using the trained ensemble — optionally on a random historical window."""
    try:
        df = data_fetcher.get_ohlcv(symbol, timeframe=timeframe)
        if df is None or df.empty:
            return {"symbol": symbol, "backtest_results": backtester._empty_result()}

        featured = compute_features(df)
        if featured.empty:
            return {"symbol": symbol, "backtest_results": backtester._empty_result()}

        # ── Random Window Selection ──
        if use_random_window and len(featured) > 500:
            import random
            window_size = random.randint(1200, 2400)
            window_size = min(window_size, len(featured) - 10)
            start_pos = random.randint(0, len(featured) - window_size)
            featured = featured.iloc[start_pos : start_pos + window_size].copy()
            logger.info(f"🎲 Random window for ensemble: bars {start_pos} to {start_pos + window_size}")

        # ── Signals via Ensemble Inference ──
        signals = []
        if ml_engine.is_trained and ml_engine.scaler is not None:
            # Prepare scaled data for ensemble
            X_tree_scaled = ml_engine.scaler.transform(featured[FEATURE_COLS].values)
            X_lr_scaled   = ml_engine.scaler_lr.transform(featured[LR_FEATURE_COLS].values)

            # Centralized prediction
            p_ensemble = ml_engine.predict_ensemble_batch(X_tree_scaled, X_lr_scaled)
            
            # Thresholding (slightly relaxed for backtest to explore more trades)
            conf_thresh   = 0.35 if use_random_window else 0.38
            margin_thresh = 0.05 if use_random_window else 0.08
            label_map = {0: "SELL", 1: "HOLD", 2: "BUY"}

            for probs in p_ensemble:
                best   = np.argmax(probs)
                srt    = sorted(probs, reverse=True)
                margin = srt[0] - srt[1]
                
                if srt[0] >= conf_thresh and margin >= margin_thresh:
                    signals.append(label_map[best])
                else:
                    signals.append("HOLD")
        else:
            signals = ["HOLD"] * len(featured)

        result = backtester.run_backtest(featured, signals, sl_pct=sl_pct, tp_pct=tp_pct)
        return {
            "symbol": symbol, 
            "timeframe": timeframe, 
            "random_window": use_random_window,
            "backtest_results": result
        }

    except Exception as e:
        logger.error(f"Backtest error: {e}", exc_info=True)
        return {"symbol": symbol, "error": str(e), "backtest_results": backtester._empty_result()}

# ─────────────────────── Model Status ────────────────────────

@app.get("/api/models/status")
async def get_model_status():
    """Return training status for all ML models."""
    return {
        "is_trained": ml_engine.is_trained,
        "models": {
            "logistic_regression": ml_engine.lr is not None,
            "random_forest":       ml_engine.rf is not None,
            "xgboost":             ml_engine.xgb_model is not None,
            "lightgbm":            ml_engine.lgb_model is not None,
        },
        "feature_count": len(FEATURE_COLS),
        "features":      FEATURE_COLS,
    }

@app.post("/api/models/retrain")
async def retrain_models(background_tasks: BackgroundTasks):
    """Trigger model retraining in background."""
    from services.model_trainer import _train_on_forex
    background_tasks.add_task(_train_on_forex)
    return {"status": "retraining_started", "message": "Models will be retrained in background."}

# ─────────────────────── Risk Status ────────────────────────

@app.get("/api/risk/status")
async def get_risk_status():
    """Return current risk manager state."""
    return risk_manager.get_status()

# ─────────────────────── Sentiment ────────────────────────

@app.get("/api/sentiment")
async def get_sentiment():
    """Return fear/greed index and economic indicators."""
    return {
        "fear_greed": data_fetcher.get_fear_greed_index(),
        "economic":   data_fetcher.get_economic_indicators(),
    }

# ─────────────────────── Trade History (DB) ────────────────────────

@app.get("/api/history")
def get_trade_history(db: Session = Depends(get_db)):
    return db.query(TradeHistory).order_by(TradeHistory.id.desc()).limit(100).all()

@app.post("/api/strategies")
def create_strategy(name: str, description: str, db: Session = Depends(get_db)):
    strategy = UserStrategy(name=name, description=description)
    db.add(strategy)
    db.commit()
    db.refresh(strategy)
    return strategy

# ─────────────────────── Entry ────────────────────────

if __name__ == "__main__":
    uvicorn.run("main:app", host="0.0.0.0", port=8000, reload=True)
