"""
Risk Management Module — ATR-based stop-loss, position sizing, drawdown protection.
Audit fix: ATR computed on CLOSED bars only (excludes live bar).
"""
import numpy as np
import pandas as pd
from typing import Dict, Any, Optional
from loguru import logger


class RiskManager:
    def __init__(
        self,
        portfolio_value:  float = 10000.0,
        risk_per_trade:   float = 0.02,    # 2% max risk per trade
        max_drawdown:     float = 0.15,    # 15% drawdown halts trading
        max_daily_trades: int   = 10,
        max_position_pct: float = 0.20,    # max 20% of portfolio in one trade
    ):
        self.portfolio_value    = portfolio_value
        self.risk_per_trade     = risk_per_trade
        self.max_drawdown       = max_drawdown
        self.max_daily_trades   = max_daily_trades
        self.max_position_pct   = max_position_pct
        self._daily_trade_count = 0
        self._peak_portfolio    = portfolio_value
        self._current_drawdown  = 0.0

    # ─────────────────────── Public API ────────────────────────

    def calculate_levels(
        self,
        price:       float,
        direction:   str,          # "BUY" or "SELL"
        atr:         float,
        atr_sl_mult: float = 1.5,  # SL = price ± (ATR × mult)
        rr_ratio:    float = 2.0,  # TP = SL distance × rr_ratio
    ) -> Dict[str, Any]:
        """
        Calculate entry, SL, TP and position size using ATR-based spacing.
        RRR: TP = entry ± (2 * ATR * mult), SL = entry ∓ (1 * ATR * mult)
        """
        if price <= 0 or atr <= 0:
            return self._error_result("Invalid price or ATR")

        sl_distance = atr * atr_sl_mult
        tp_distance = sl_distance * rr_ratio  # 2× by default → 1:2 RRR

        if direction == "BUY":
            stop_loss   = price - sl_distance
            take_profit = price + tp_distance
        else:  # SELL
            stop_loss   = price + sl_distance
            take_profit = price - tp_distance

        # ── Position sizing ──
        risk_amount = self.portfolio_value * self.risk_per_trade
        units       = risk_amount / sl_distance
        max_units   = (self.portfolio_value * self.max_position_pct) / price
        units       = min(units, max_units)
        trade_value = units * price
        pct_of_port = (trade_value / self.portfolio_value) * 100

        # ── Risk level (by ATR volatility) ──
        atr_norm = atr / price
        if atr_norm > 0.002:
            risk_level = "HIGH"
        elif atr_norm > 0.001:
            risk_level = "MEDIUM"
        else:
            risk_level = "LOW"

        return {
            "entry_price":          round(price, 5),
            "stop_loss":            round(stop_loss, 5),
            "take_profit":          round(take_profit, 5),
            "sl_distance_pct":      round((sl_distance / price) * 100, 4),
            "tp_distance_pct":      round((tp_distance / price) * 100, 4),
            "position_size":        round(units, 4),
            "trade_value":          round(trade_value, 2),
            "risk_amount":          round(risk_amount, 2),
            "portfolio_percentage": round(pct_of_port, 2),
            "risk_reward_ratio":    round(rr_ratio, 2),
            "risk_level":           risk_level,
        }

    def calculate_position_size(
        self, price: float, stop_loss: float
    ) -> Dict[str, Any]:
        """Legacy-compatible position size calculator."""
        try:
            price_risk = abs(price - stop_loss)
            if price_risk == 0:
                return {"amount": 0.0, "portfolio_percentage": 0.0, "reason": "Stop == price"}
            risk_amount = self.portfolio_value * self.risk_per_trade
            amount      = risk_amount / price_risk
            max_amount  = (self.portfolio_value * self.max_position_pct) / price
            final       = min(amount, max_amount)
            return {
                "amount":               round(final, 6),
                "risk_amount":          round(risk_amount, 2),
                "portfolio_percentage": round((final * price / self.portfolio_value) * 100, 2),
            }
        except Exception as e:
            return {"amount": 0.0, "portfolio_percentage": 0.0, "reason": str(e)}

    def update_portfolio(self, current_value: float):
        """Update portfolio value and compute current drawdown."""
        self.portfolio_value = current_value
        if current_value > self._peak_portfolio:
            self._peak_portfolio = current_value
        self._current_drawdown = (
            (self._peak_portfolio - current_value) / self._peak_portfolio
        )

    def can_trade(self) -> Dict[str, Any]:
        """Return whether a new trade is allowed given risk constraints."""
        if self._current_drawdown >= self.max_drawdown:
            return {
                "allowed": False,
                "reason": (
                    f"Max drawdown exceeded ({self._current_drawdown:.1%} ≥ "
                    f"{self.max_drawdown:.1%}). Trading halted."
                ),
            }
        if self._daily_trade_count >= self.max_daily_trades:
            return {
                "allowed": False,
                "reason": f"Daily trade limit reached ({self._daily_trade_count}/{self.max_daily_trades}).",
            }
        return {"allowed": True, "reason": "Risk parameters within bounds."}

    def record_trade(self):
        self._daily_trade_count += 1

    def reset_daily_counter(self):
        self._daily_trade_count = 0

    def get_atr(self, df: pd.DataFrame, window: int = 14) -> float:
        """
        Compute ATR from OHLCV DataFrame.
        FIX: Excludes the current live bar (may be incomplete/mid-formation).
        """
        try:
            # Drop the last (live) bar before computing ATR
            df_closed = df.iloc[:-1]
            high  = df_closed["high"].values
            low   = df_closed["low"].values
            close = df_closed["close"].values

            if len(close) < window + 1:
                return float(df["close"].iloc[-1]) * 0.001

            tr = np.maximum.reduce([
                high[1:]  - low[1:],
                np.abs(high[1:] - close[:-1]),
                np.abs(low[1:]  - close[:-1]),
            ])
            return float(np.mean(tr[-window:]))

        except Exception as e:
            logger.error(f"ATR calculation failed: {e}")
            return float(df["close"].iloc[-1]) * 0.001

    def get_status(self) -> Dict[str, Any]:
        return {
            "portfolio_value":    self.portfolio_value,
            "peak_value":         self._peak_portfolio,
            "current_drawdown":   round(self._current_drawdown * 100, 2),
            "daily_trades":       self._daily_trade_count,
            "max_daily_trades":   self.max_daily_trades,
            "risk_per_trade_pct": self.risk_per_trade * 100,
            "can_trade":          self.can_trade(),
        }

    def _error_result(self, reason: str) -> Dict[str, Any]:
        return {
            "entry_price": 0, "stop_loss": 0, "take_profit": 0,
            "position_size": 0, "risk_amount": 0, "portfolio_percentage": 0,
            "risk_reward_ratio": 0, "risk_level": "HIGH", "reason": reason,
        }


risk_manager = RiskManager()
