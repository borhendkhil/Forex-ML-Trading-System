const API_BASE_URL = 'http://localhost:8000/api';

export interface MarketData {
  symbol: string;
  price: number;
  volume: number;
  change_24h: number;
  timestamp: string;
}

export interface TradeSignal {
  symbol: string;
  action: 'BUY' | 'SELL' | 'HOLD';
  confidence: number;
  reason: string;
  stop_loss?: number;
  take_profit?: number;
  risk_assessment?: {
    amount: number;
    risk_amount: number;
    portfolio_percentage: number;
  };
}

export interface BacktestResults {
  total_return: number;
  win_rate: number;
  trades: number;
  final_value: number;
}

const fetchWithTimeout = async (url: string, timeout = 10000): Promise<Response> => {
  const controller = new AbortController();
  const id = setTimeout(() => controller.abort(), timeout);
  try {
    const response = await fetch(url, { signal: controller.signal });
    clearTimeout(id);
    return response;
  } catch (err) {
    clearTimeout(id);
    throw err;
  }
};

export const fetchMarketData = async (symbol: string): Promise<MarketData> => {
  const response = await fetchWithTimeout(`${API_BASE_URL}/market?symbol=${encodeURIComponent(symbol)}`);
  if (!response.ok) throw new Error('Failed to fetch market data');
  return response.json();
};

export const fetchTradeSignals = async (symbol: string): Promise<TradeSignal> => {
  const response = await fetchWithTimeout(`${API_BASE_URL}/signals?symbol=${encodeURIComponent(symbol)}`);
  if (!response.ok) throw new Error('Failed to fetch signals');
  return response.json();
};

export const fetchBacktestResults = async (symbol: string): Promise<{ backtest_results: BacktestResults }> => {
  const response = await fetchWithTimeout(`${API_BASE_URL}/backtest?symbol=${encodeURIComponent(symbol)}`);
  if (!response.ok) throw new Error('Failed to fetch backtest');
  return response.json();
};

export const fetchChartData = async (symbol: string, timeframe: string): Promise<any[]> => {
  const response = await fetchWithTimeout(`${API_BASE_URL}/chart?symbol=${encodeURIComponent(symbol)}&timeframe=${encodeURIComponent(timeframe)}`);
  if (!response.ok) throw new Error('Failed to fetch chart data');
  return response.json();
};
