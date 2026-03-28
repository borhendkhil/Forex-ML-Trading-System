import pandas as pd
import numpy as np
from sklearn.ensemble import RandomForestClassifier
from typing import Dict, Any
from loguru import logger

class MLEngine:
    def __init__(self):
        # Increased estimators for better accuracy in MVP
        self.model = RandomForestClassifier(n_estimators=200, random_state=42)
        self.is_trained = False

    def calculate_indicators(self, df: pd.DataFrame) -> pd.DataFrame:
        """Calculate technical indicators for feature engineering."""
        if df.empty or len(df) < 50:
            return pd.DataFrame()
            
        df = df.copy()
        # Normalized Moving Averages (distance from price)
        df['sma_20'] = df['close'] / df['close'].rolling(window=20).mean() - 1
        df['sma_50'] = df['close'] / df['close'].rolling(window=50).mean() - 1
        
        # RSI
        delta = df['close'].diff()
        gain = (delta.where(delta > 0, 0)).rolling(window=14).mean()
        loss = (-delta.where(delta < 0, 0)).rolling(window=14).mean()
        rs = gain / loss
        df['rsi'] = 100 - (100 / (1 + rs))
        
        # Volume change
        df['vol_change'] = df['volume'].pct_change()
        # Prevent completely dropping dataframe if volume is 0 (e.g. Forex)
        df['vol_change'] = df['vol_change'].replace([np.inf, -np.inf], 0).fillna(0)
        
        # Target for training: 1 if price goes up in next period, 0 otherwise
        df['target'] = (df['close'].shift(-1) > df['close']).astype(int)
        
        return df.dropna()

    def train_model(self, historical_data: pd.DataFrame):
        """Train the classifier on historical OHLCV data."""
        try:
            featured = self.calculate_indicators(historical_data)
            if len(featured) < 50:
                logger.warning("Not enough data to train model.")
                return False
                
            X = featured[['sma_20', 'sma_50', 'rsi', 'vol_change']]
            y = featured['target']
            
            self.model.fit(X, y)
            self.is_trained = True
            logger.info("ML Model trained successfully.")
            return True
        except Exception as e:
            logger.error(f"Error training model: {e}")
            return False

    def predict_trend(self, df: pd.DataFrame) -> Dict[str, Any]:
        """
        Use the trained model to predict the next price move.
        Falls back to rule-based logic if not trained.
        """
        if df.empty:
            return {"action": "HOLD", "confidence": 0.5, "reason": "Insufficient data"}
        
        last_row = df.iloc[-1]
        features = last_row[['sma_20', 'sma_50', 'rsi', 'vol_change']].values.reshape(1, -1)
        
        if self.is_trained:
            probs = self.model.predict_proba(features)[0]
            # Prob 1 is UP, Prob 0 is DOWN
            if probs[1] > 0.6:
                action = "BUY"
                confidence = float(probs[1])
                reason = f"ML model predicts upward momentum with {int(confidence*100)}% probability."
            elif probs[1] < 0.4:
                action = "SELL"
                confidence = float(probs[0])
                reason = f"ML model predicts downward pressure with {int(confidence*100)}% probability."
            else:
                action = "HOLD"
                confidence = max(probs)
                reason = "Market sentiment is neutral according to local patterns."
        else:
            # Fallback rule-based
            action = "HOLD"
            confidence = 0.5
            reasons = []

            if last_row['rsi'] < 30:
                action = "BUY"; confidence += 0.2; reasons.append("RSI is oversold")
            elif last_row['rsi'] > 70:
                action = "SELL"; confidence += 0.2; reasons.append("RSI is overbought")
                
            if last_row['sma_20'] > 0:
                if action == "BUY": confidence += 0.1
                reasons.append("Price is above SMA 20")
                
            reason = ", ".join(reasons) if reasons else "Market is sideways"

        return {
            "action": action,
            "confidence": min(confidence, 1.0),
            "reason": reason
        }

ml_engine = MLEngine()
