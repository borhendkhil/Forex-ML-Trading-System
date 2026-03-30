import yfinance as yf
import ccxt
import pandas as pd
import numpy as np
import requests
from loguru import logger
from typing import Optional, Dict, Any
from datetime import datetime, timedelta

# Forex pair mappings: display name -> yfinance symbol
FOREX_PAIRS = {
    "EUR/USD": "EURUSD=X",
    "USD/JPY": "JPY=X",
    "GBP/USD": "GBPUSD=X",
    "USD/CHF": "CHF=X",
    "AUD/USD": "AUDUSD=X",
    "XAU/USD": "GC=F",
}

# Timeframe mapping for yfinance
TF_MAP = {
    "1m": "1m", "5m": "5m", "15m": "15m", "30m": "30m",
    "1h": "1h", "4h": "1h", "1d": "1d", "1wk": "1wk",
}

TF_PERIOD = {
    "1m": "5d", "5m": "60d", "15m": "60d", "30m": "60d",
    "1h": "365d", "4h": "365d", "1d": "5y", "1wk": "10y",
}


class DataFetcher:
    def __init__(self):
        try:
            self.exchange = ccxt.binance({"timeout": 10000, "enableRateLimit": True})
        except Exception:
            self.exchange = None

    # ─────────────────────── FOREX ────────────────────────

    def get_forex_ohlcv(
        self, symbol: str = "EURUSD=X", period: str = "365d", interval: str = "1h"
    ) -> Optional[pd.DataFrame]:
        """Fetch Forex OHLCV from Yahoo Finance (primary, free, ~15min delay)."""
        try:
            ticker = yf.Ticker(symbol)
            interval_yf = TF_MAP.get(interval, "1h")
            period_yf = TF_PERIOD.get(interval, "365d")
            df = ticker.history(period=period_yf, interval=interval_yf)
            if df.empty:
                logger.warning(f"Empty data for {symbol}")
                return None
            df = df.reset_index()
            col = "Datetime" if "Datetime" in df.columns else "Date"
            df = df.rename(columns={
                col: "timestamp", "Open": "open", "High": "high",
                "Low": "low", "Close": "close", "Volume": "volume",
            })
            df = df[["timestamp", "open", "high", "low", "close", "volume"]].copy()
            df["volume"] = df["volume"].fillna(0).replace(0, np.nan)
            df["timestamp"] = pd.to_datetime(df["timestamp"], utc=True).dt.tz_localize(None)
            df = df.dropna(subset=["close"]).reset_index(drop=True)
            logger.info(f"Fetched {len(df)} bars for {symbol} [{interval_yf}]")
            return df
        except Exception as e:
            logger.error(f"Error fetching Forex {symbol}: {e}")
            return None

    # ─────────────────────── CRYPTO ────────────────────────

    def get_crypto_ohlcv(
        self, symbol: str = "BTC/USDT", timeframe: str = "1h", limit: int = 500
    ) -> Optional[pd.DataFrame]:
        """Fetch crypto OHLCV from Binance via ccxt."""
        try:
            if self.exchange is None:
                raise RuntimeError("Exchange not initialized")
            ohlv = self.exchange.fetch_ohlcv(symbol, timeframe=timeframe, limit=limit)
            df = pd.DataFrame(ohlv, columns=["timestamp", "open", "high", "low", "close", "volume"])
            df["timestamp"] = pd.to_datetime(df["timestamp"], unit="ms")
            return df
        except Exception as e:
            logger.error(f"Error fetching crypto {symbol}: {e}")
            return None

    # ─────────────────────── STOCKS ────────────────────────

    def get_stock_history(
        self, ticker: str, period: str = "1y", interval: str = "1h"
    ) -> Optional[pd.DataFrame]:
        """Fetch stock OHLCV from Yahoo Finance."""
        try:
            stock = yf.Ticker(ticker)
            df = stock.history(period=period, interval=interval)
            df = df.reset_index()
            col = "Datetime" if "Datetime" in df.columns else "Date"
            df = df.rename(columns={
                col: "timestamp", "Open": "open", "High": "high",
                "Low": "low",  "Close": "close", "Volume": "volume",
            })
            df.columns = [c.lower() for c in df.columns]
            df["timestamp"] = pd.to_datetime(df["timestamp"], utc=True).dt.tz_localize(None)
            return df.dropna(subset=["close"]).reset_index(drop=True)
        except Exception as e:
            logger.error(f"Error fetching stock {ticker}: {e}")
            return None

    # ─────────────────────── UNIFIED ────────────────────────

    def get_ohlcv(
        self, symbol: str, timeframe: str = "1h", limit: int = 500
    ) -> Optional[pd.DataFrame]:
        """Unified OHLCV fetcher: detects symbol type automatically."""
        if symbol in FOREX_PAIRS:
            yf_sym = FOREX_PAIRS[symbol]
            return self.get_forex_ohlcv(yf_sym, interval=timeframe)
        elif symbol.endswith("=X") or "=" in symbol:
            return self.get_forex_ohlcv(symbol, interval=timeframe)
        elif "/" in symbol and symbol.upper().endswith("USDT"):
            return self.get_crypto_ohlcv(symbol, timeframe=timeframe, limit=limit)
        else:
            return self.get_stock_history(symbol, interval=timeframe)

    # ─────────────────────── MARKET SENTIMENT ────────────────────────

    def get_fear_greed_index(self) -> Dict[str, Any]:
        """Fetch crypto Fear & Greed index (Alternative.me) as a market sentiment proxy."""
        try:
            resp = requests.get("https://api.alternative.me/fng/?limit=1", timeout=5)
            data = resp.json()["data"][0]
            return {
                "value": int(data["value"]),
                "classification": data["value_classification"],
                "timestamp": data["timestamp"],
            }
        except Exception as e:
            logger.warning(f"Could not fetch Fear & Greed: {e}")
            return {"value": 50, "classification": "Neutral", "timestamp": "N/A"}

    # ─────────────────────── ECONOMIC INDICATORS (stub) ────────────────────────

    def get_economic_indicators(self) -> Dict[str, Any]:
        """
        Economic indicator stubs.
        In production: integrate FRED API or a financial data provider.
        """
        return {
            "fed_rate": 5.25,        # US Federal Funds Rate
            "ecb_rate": 4.25,        # ECB Deposit Facility Rate
            "boj_rate": 0.10,        # Bank of Japan Policy Rate
            "us_cpi_yoy": 3.2,       # US CPI YoY
            "eu_cpi_yoy": 2.6,       # Eurozone CPI YoY
            "jp_cpi_yoy": 2.9,       # Japan CPI YoY
            "us_unemployment": 3.7,  # US Unemployment rate
            "dxy_trend": "neutral",  # USD strength proxy
        }

    # ─────────────────────── PAIR METADATA ────────────────────────

    def get_all_forex_prices(self) -> Dict[str, Dict]:
        """Return current price info for all tracked Forex pairs."""
        result = {}
        for name, sym in FOREX_PAIRS.items():
            try:
                df = self.get_forex_ohlcv(sym, interval="1h")
                if df is not None and not df.empty:
                    last = df.iloc[-1]
                    prev = df.iloc[-2] if len(df) > 1 else last
                    change = ((last["close"] - prev["close"]) / prev["close"]) * 100
                    result[name] = {
                        "symbol": sym,
                        "price": round(float(last["close"]), 5),
                        "change_pct": round(float(change), 4),
                        "high": round(float(last["high"]), 5),
                        "low": round(float(last["low"]), 5),
                        "timestamp": str(last["timestamp"]),
                    }
            except Exception as e:
                logger.error(f"Error getting price for {name}: {e}")
        return result


data_fetcher = DataFetcher()
