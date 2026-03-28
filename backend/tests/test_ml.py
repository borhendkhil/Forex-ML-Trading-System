import pandas as pd
import numpy as np
from services.ml_engine import ml_engine

def test_calculate_indicators():
    # Create mock data
    data = {
        'close': [100 + i for i in range(100)],
        'volume': [1000 for _ in range(100)]
    }
    df = pd.DataFrame(data)
    
    # Calculate indicators
    df_featured = ml_engine.calculate_indicators(df)
    
    # Verify columns exist
    assert 'sma_20' in df_featured.columns
    assert 'sma_50' in df_featured.columns
    assert 'rsi' in df_featured.columns
    assert 'vol_change' in df_featured.columns
    
    # Verify no NaN values in the result (it should drop them)
    assert not df_featured.isnull().values.any()

def test_predict_trend_buy():
    # Create data with RSI < 30 (oversold)
    data = {
        'close': [100 - i for i in range(100)], # Downtrend to lower RSI
        'volume': [1000 for _ in range(100)]
    }
    df = pd.DataFrame(data)
    df_featured = ml_engine.calculate_indicators(df)
    
    # Force last RSI to be low for testing
    df_featured.loc[df_featured.index[-1], 'rsi'] = 25
    
    prediction = ml_engine.predict_trend(df_featured)
    assert prediction['action'] == "BUY"
    assert "RSI is oversold" in prediction['reason']
