from typing import Dict, Any

class RiskManager:
    def __init__(self, portfolio_value: float = 10000.0, risk_per_trade: float = 0.02):
        self.portfolio_value = portfolio_value
        self.risk_per_trade = risk_per_trade # 2% default

    def calculate_position_size(self, price: float, stop_loss: float) -> Dict[str, Any]:
        """
        Calculate recommended position size based on risk-per-trade.
        formula: (Portfolio * Risk%) / (Price - StopLoss)
        """
        try:
            risk_amount = self.portfolio_value * self.risk_per_trade
            price_risk = abs(price - stop_loss)
            
            if price_risk == 0:
                return {"amount": 0.0, "reason": "Stop loss equals current price"}
                
            amount = risk_amount / price_risk
            
            # Additional constraint: max 20% of portfolio in one trade
            max_amount = (self.portfolio_value * 0.20) / price
            final_amount = min(amount, max_amount)
            
            return {
                "amount": round(final_amount, 6),
                "risk_amount": round(risk_amount, 2),
                "portfolio_percentage": round((final_amount * price / self.portfolio_value) * 100, 2)
            }
        except Exception:
            return {"amount": 0.0, "reason": "Calculation error"}

risk_manager = RiskManager()
