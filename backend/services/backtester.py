import pandas as pd
from typing import Dict, Any, List

class Backtester:
    def __init__(self, initial_capital: float = 10000.0):
        self.initial_capital = initial_capital

    def run_backtest(self, df: pd.DataFrame, signals: List[str]) -> Dict[str, Any]:
        """
        Simple backtest: 
        - BUY signal: Invest 100% of capital
        - SELL signal: Exit position
        """
        if df.empty or len(signals) != len(df):
            return {"error": "Invalid data for backtesting"}

        capital = self.initial_capital
        position = 0.0
        trades = 0
        wins = 0

        for i in range(len(df)):
            price = df.iloc[i]['close']
            signal = signals[i]

            if signal == "BUY" and position == 0:
                position = capital / price
                capital = 0
                trades += 1
            elif signal == "SELL" and position > 0:
                capital = position * price
                if capital > self.initial_capital: # Simplified win check
                    wins += 1
                position = 0
                trades += 1

        # Final exit if still in position
        final_capital = capital if position == 0 else position * df.iloc[-1]['close']
        total_return = ((final_capital - self.initial_capital) / self.initial_capital) * 100
        win_rate = (wins / (trades / 2)) * 100 if trades > 0 else 0

        return {
            "total_return": round(total_return, 2),
            "win_rate": round(win_rate, 2),
            "trades": trades,
            "final_value": round(final_capital, 2)
        }

backtester = Backtester()
