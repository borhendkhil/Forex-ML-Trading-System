"""
Backtester — Walk-forward simulation.
Audit fixes applied:
  - Spread, Commission, and Slippage modeling (Transaction Cost realism).
  - Next-bar-open execution (Look-ahead / Zero-latency bias removal).
  - Bar Magnification Guard (Worst-case SL precedence if both hit).
  - Sharpe annualization corrected for hourly bars (sqrt(252*24)).
"""
import pandas as pd
import numpy as np
from typing import Dict, Any, List
from loguru import logger

# ─────────────────────── Transaction Costs ───────────────────────
SPREAD_PCT     = 0.00010   # 1.0 pips avg spread
COMMISSION_PCT = 0.00004   # 0.4 pips equiv (e.g., ~$4 per lot round turn)
SLIPPAGE_PCT   = 0.00005   # 0.5 pips equiv (market execution delay realistically)

# Cost applied on entry and exit respectively
COST_PER_SIDE_PCT = (SPREAD_PCT / 2) + COMMISSION_PCT + SLIPPAGE_PCT


class Backtester:
    def __init__(self, initial_capital: float = 10000.0):
        self.initial_capital = initial_capital

    def run_backtest(
        self,
        df: pd.DataFrame,
        signals: List[str],
        sl_pct: float = 0.015,      # 1.5% stop-loss
        tp_pct: float = 0.030,      # 3.0% take-profit (2:1 R:R)
        risk_per_trade: float = 0.02,
    ) -> Dict[str, Any]:
        """
        Walk-forward backtest adhering strict chronological bar execution.
        """
        if df.empty or len(signals) != len(df):
            return self._empty_result()

        capital     = self.initial_capital
        position    = 0.0
        entry_price = 0.0
        stop_loss   = 0.0
        take_profit = 0.0
        direction   = None

        pending_signal = None  # To execute at the OPEN of the NEXT bar

        equity_curve: List[float] = [capital]
        trade_log:    List[Dict]  = []

        for i in range(len(df)):
            row       = df.iloc[i]
            bar_open  = float(row["open"])
            bar_high  = float(row["high"])
            bar_low   = float(row["low"])
            bar_close = float(row["close"])
            ts        = str(row.get("timestamp", i))

            # ── 1. Execute Pending Signal at NEXT BAR OPEN ──
            if position == 0 and pending_signal in ("BUY", "SELL"):
                risk_amount = capital * risk_per_trade
                if pending_signal == "BUY":
                    entry_price = bar_open * (1 + COST_PER_SIDE_PCT)
                    stop_loss   = entry_price * (1 - sl_pct)
                    take_profit = entry_price * (1 + tp_pct)
                    price_risk  = entry_price - stop_loss
                    if price_risk > 0:
                        position  = risk_amount / price_risk
                        direction = "LONG"
                elif pending_signal == "SELL":
                    entry_price = bar_open * (1 - COST_PER_SIDE_PCT)
                    stop_loss   = entry_price * (1 + sl_pct)
                    take_profit = entry_price * (1 - tp_pct)
                    price_risk  = stop_loss - entry_price
                    if price_risk > 0:
                        position  = -(risk_amount / price_risk)
                        direction = "SHORT"
                
                pending_signal = None

            # ── 2. Check Intra-Bar SL / TP ──
            if direction == "LONG" and position > 0:
                exit_price, exit_reason = None, None
                # Bar Magnification Guard: If both hit, assume SL hit first (worst-case scenario)
                if bar_low <= stop_loss:
                    exit_price, exit_reason = stop_loss, "SL"
                elif bar_high >= take_profit:
                    exit_price, exit_reason = take_profit, "TP"

                if exit_price is not None:
                    net_exit = exit_price * (1 - COST_PER_SIDE_PCT)
                    pnl      = position * (net_exit - entry_price)
                    capital  = max(0.0, capital + pnl)
                    trade_log.append({
                        "entry": entry_price, "exit": net_exit,
                        "direction": "LONG", "pnl": round(pnl, 4),
                        "exit_reason": exit_reason, "timestamp": ts,
                    })
                    position, direction = 0.0, None

            elif direction == "SHORT" and position < 0:
                exit_price, exit_reason = None, None
                if bar_high >= stop_loss:
                    exit_price, exit_reason = stop_loss, "SL"
                elif bar_low <= take_profit:
                    exit_price, exit_reason = take_profit, "TP"

                if exit_price is not None:
                    net_exit = exit_price * (1 + COST_PER_SIDE_PCT)
                    pnl      = abs(position) * (entry_price - net_exit)
                    capital  = max(0.0, capital + pnl)
                    trade_log.append({
                        "entry": entry_price, "exit": net_exit,
                        "direction": "SHORT", "pnl": round(pnl, 4),
                        "exit_reason": exit_reason, "timestamp": ts,
                    })
                    position, direction = 0.0, None

            # ── 3. Queue Signal from this Bar's Close for execution Next Open ──
            if position == 0:
                pending_signal = signals[i]
            else:
                pending_signal = None  # Cannot open new trades while one is active

            # ── 4. Mark-to-market Equity Update ──
            if direction == "LONG" and position > 0:
                net_close = bar_close * (1 - COST_PER_SIDE_PCT)
                mtm = capital + position * (net_close - entry_price)
            elif direction == "SHORT" and position < 0:
                net_close = bar_close * (1 + COST_PER_SIDE_PCT)
                mtm = capital + abs(position) * (entry_price - net_close)
            else:
                mtm = capital
            equity_curve.append(mtm)

        # ── Force Close any Open Position at the End ──
        if position != 0:
            last_close = float(df.iloc[-1]["close"])
            if direction == "LONG":
                net_exit = last_close * (1 - COST_PER_SIDE_PCT)
                pnl = position * (net_exit - entry_price)
            else:
                net_exit = last_close * (1 + COST_PER_SIDE_PCT)
                pnl = abs(position) * (entry_price - net_exit)
                
            capital = max(0.0, capital + pnl)
            trade_log.append({
                "entry": entry_price, "exit": net_exit,
                "direction": direction, "pnl": round(pnl, 4),
                "exit_reason": "EOD", "timestamp": "end",
            })

        return self._compute_metrics(capital, equity_curve, trade_log)

    def _compute_metrics(
        self,
        final_capital: float,
        equity_curve: List[float],
        trade_log: List[Dict],
    ) -> Dict[str, Any]:
        curve = np.array(equity_curve)

        total_return = ((final_capital - self.initial_capital) / self.initial_capital) * 100

        wins     = [t for t in trade_log if t["pnl"] > 0]
        losses   = [t for t in trade_log if t["pnl"] <= 0]
        n_trades = len(trade_log)
        win_rate = (len(wins) / n_trades * 100) if n_trades > 0 else 0.0

        gross_profit  = sum(t["pnl"] for t in wins)
        gross_loss    = abs(sum(t["pnl"] for t in losses))
        profit_factor = round(gross_profit / gross_loss, 3) if gross_loss > 0 else 999.99

        peak_arr = np.maximum.accumulate(curve)
        dd       = (curve - peak_arr) / peak_arr * 100
        max_drawdown = round(float(dd.min()), 2)

        # FIX: Hourly Forex bars → ~252 × 24 = 6,048 bars/year annualization
        returns = np.diff(curve) / curve[:-1]
        if len(returns) > 1 and returns.std() > 0:
            annualization = np.sqrt(252 * 24)
            sharpe = round(float(returns.mean() / returns.std() * annualization), 3)
        else:
            sharpe = 0.0

        avg_win  = round(float(np.mean([t["pnl"] for t in wins])),   4) if wins   else 0.0
        avg_loss = round(float(np.mean([t["pnl"] for t in losses])), 4) if losses else 0.0

        step           = max(1, len(curve) // 200)
        equity_sampled = [round(float(v), 4) for v in curve[::step]]

        return {
            "total_return":  round(total_return, 2),
            "win_rate":      round(win_rate, 2),
            "trades":        n_trades,
            "wins":          len(wins),
            "losses":        len(losses),
            "final_value":   round(final_capital, 2),
            "profit_factor": profit_factor,
            "max_drawdown":  max_drawdown,
            "sharpe_ratio":  sharpe,
            "avg_win":       avg_win,
            "avg_loss":      avg_loss,
            "equity_curve":  equity_sampled,
            "trade_log":     trade_log[-50:],
        }

    def _empty_result(self) -> Dict[str, Any]:
        return {
            "total_return": 0.0, "win_rate": 0.0, "trades": 0, "wins": 0, "losses": 0,
            "final_value": self.initial_capital, "profit_factor": 0.0,
            "max_drawdown": 0.0, "sharpe_ratio": 0.0, "avg_win": 0.0, "avg_loss": 0.0,
            "equity_curve": [self.initial_capital], "trade_log": [],
        }


backtester = Backtester()
