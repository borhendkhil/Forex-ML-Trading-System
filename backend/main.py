from fastapi import FastAPI, HTTPException, Depends
from fastapi.middleware.cors import CORSMiddleware
from pydantic import BaseModel
import uvicorn
import pandas as pd
from typing import List, Dict, Optional
from loguru import logger

from services.data_fetcher import data_fetcher
from services.ml_engine import ml_engine
from services.backtester import backtester
from services.risk_manager import risk_manager
from database import init_db, get_db, TradeHistory, UserStrategy
from sqlalchemy.orm import Session
from fastapi import Depends

app = FastAPI(title="Smart Trading Assistant API")

# Initialize DB and ML on startup
@app.on_event("startup")
async def startup_event():
    init_db()
    logger.info("Initializing ML Model...")
    # Fetch initial data for training (e.g., last 200 hours of BTC)
    try:
        df = data_fetcher.get_crypto_ohlv('BTC/USDT', timeframe='1h', limit=200)
        if df is not None:
            ml_engine.train_model(df)
    except Exception as e:
        logger.error(f"Failed initial training: {e}")

# Enable CORS for frontend integration
app.add_middleware(
    CORSMiddleware,
    allow_origins=["*"],
    allow_credentials=True,
    allow_methods=["*"],
    allow_headers=["*"],
)

class MarketData(BaseModel):
    symbol: str
    price: float
    volume: float
    change_24h: float
    timestamp: str

@app.get("/")
async def root():
    return {"message": "Smart Trading Assistant API is online"}

@app.get("/api/market")
async def get_market_data(symbol: str = 'BTC/USDT'):
    """Fetch market data using query parameter symbol."""
    try:
        if '/' in symbol:
            df = data_fetcher.get_crypto_ohlv(symbol)
        else:
            df = data_fetcher.get_stock_history(symbol)
            
        if df is None or df.empty:
            raise HTTPException(status_code=404, detail="Data not found")
            
        last_row = df.iloc[-1]
        
        return {
            "symbol": symbol,
            "price": float(last_row['close']),
            "volume": float(last_row['volume']),
            "change_24h": 0.0,
            "timestamp": str(last_row['timestamp'])
        }
    except Exception as e:
        logger.error(f"Error fetching market data for {symbol}: {e}")
        raise HTTPException(status_code=500, detail="Internal server error")

@app.get("/api/signals")
async def get_signals(symbol: str = 'BTC/USDT', db: Session = Depends(get_db)):
    """Return signals using query parameter symbol."""
    try:
        if '/' in symbol:
            df = data_fetcher.get_crypto_ohlv(symbol)
        else:
            df = data_fetcher.get_stock_history(symbol)
            
        if df is None or df.empty:
            return {"symbol": symbol, "action": "HOLD", "confidence": 0.0, "reason": "No data available"}
            
        df_featured = ml_engine.calculate_indicators(df)
        if df_featured.empty:
            return {"symbol": symbol, "action": "HOLD", "confidence": 0.0, "reason": "Not enough data"}
            
        prediction = ml_engine.predict_trend(df_featured)
        
        last_price = float(df.iloc[-1]['close'])
        stop_loss = last_price * 0.95
        take_profit = last_price * 1.05
        risk_data = risk_manager.calculate_position_size(last_price, stop_loss)
        
        return {
            "symbol": symbol,
            **prediction,
            "stop_loss": stop_loss,
            "take_profit": take_profit,
            "risk_assessment": risk_data
        }
    except Exception as e:
        logger.error(f"Error generating signal for {symbol}: {e}")
        return {"error": str(e)}

@app.get("/api/backtest")
async def run_backtest(symbol: str = 'BTC/USDT'):
    """Run optimized backtest using batch prediction."""
    try:
        if '/' in symbol:
            df = data_fetcher.get_crypto_ohlv(symbol, limit=200)
        else:
            df = data_fetcher.get_stock_history(symbol)
            
        if df is None or df.empty:
            return {"symbol": symbol, "backtest_results": {"total_return": 0, "win_rate": 0, "trades": 0, "final_value": 0}}
            
        df_featured = ml_engine.calculate_indicators(df)
        if df_featured.empty:
            return {"symbol": symbol, "backtest_results": {"total_return": 0, "win_rate": 0, "trades": 0, "final_value": 0}}
        
        # Optimized Batch Prediction
        if ml_engine.is_trained:
            X = df_featured[['sma_20', 'sma_50', 'rsi', 'vol_change']]
            signal_vals = ml_engine.model.predict(X)
            # 1 -> BUY, 0 -> SELL (simplified for backtest)
            signal_actions = ["BUY" if s == 1 else "SELL" for s in signal_vals]
        else:
            signal_actions = ["HOLD"] * len(df_featured)
            
        result = backtester.run_backtest(df_featured, signal_actions)
        return {"symbol": symbol, "backtest_results": result}
    except Exception as e:
        logger.error(f"Error during backtesting: {e}")
        return {"error": str(e)}

@app.get("/api/chart")
async def get_chart_data(symbol: str = 'BTC/USDT', timeframe: str = '1h'):
    """Fetch structured historical data for the frontend charting library."""
    try:
        if '/' in symbol:
            df = data_fetcher.get_crypto_ohlv(symbol, timeframe=timeframe, limit=200)
        else:
            tf_map = {'1m': '1m', '5m': '5m', '15m': '15m', '1h': '1h', '4h': '1h', '1d': '1d'}
            stock_tf = tf_map.get(timeframe.lower(), '1h')
            df = data_fetcher.get_stock_history(symbol, interval=stock_tf)
            
        if df is None or df.empty:
            return []
            
        chart_data = []
        for _, row in df.iterrows():
            chart_data.append({
                "time": int(row['timestamp'].timestamp()),
                "value": float(row['close']),
                "open": float(row['open']),
                "high": float(row['high']),
                "low": float(row['low']),
                "close": float(row['close']),
                "volume": float(row['volume'])
            })
        return chart_data
    except Exception as e:
        logger.error(f"Error fetching chart data: {e}")
        return []

@app.get("/api/history")
def get_trade_history(db: Session = Depends(get_db)):
    return db.query(TradeHistory).all()

@app.post("/api/strategies")
def create_strategy(name: str, description: str, db: Session = Depends(get_db)):
    db_strategy = UserStrategy(name=name, description=description)
    db.add(db_strategy)
    db.commit()
    db.refresh(db_strategy)
    return db_strategy

if __name__ == "__main__":
    uvicorn.run("main:app", host="0.0.0.0", port=8000, reload=True)
