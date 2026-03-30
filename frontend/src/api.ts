const BASE_URL = 'http://localhost:8000';

// ─── Types ──────────────────────────────────────────────────────────────

export interface MarketData {
  symbol: string;
  price: number;
  open: number;
  high: number;
  low: number;
  volume: number;
  change_pct: number;
  timestamp: string;
}

export interface DirectionProbability {
  SELL: number;
  HOLD: number;
  BUY: number;
}

export interface Indicators {
  rsi: number;
  macd: number;
  macd_signal: number;
  macd_hist: number;
  bb_upper_dist: number;
  bb_lower_dist: number;
  bb_width: number;
  bb_pct: number;
  atr_norm: number;
  roc_10: number;
  williams_r: number;
  sma20_dist: number;
  sma50_dist: number;
  ema12_dist: number;
  ema26_dist: number;
  high_20_dist: number;
  low_20_dist: number;
  vol_change: number;
}

export interface EconomicIndicators {
  fed_rate: number;
  ecb_rate: number;
  boj_rate: number;
  us_cpi_yoy: number;
  eu_cpi_yoy: number;
  jp_cpi_yoy: number;
  us_unemployment: number;
  dxy_trend: string;
}

export interface Sentiment {
  value: number;
  classification: string;
  timestamp: string;
}

export interface TradeAllowed {
  allowed: boolean;
  reason: string;
}

export interface TradeSignal {
  symbol: string;
  timeframe: string;
  timestamp: string;
  action: 'BUY' | 'SELL' | 'HOLD';
  confidence: number;
  direction_probability: DirectionProbability;
  expected_move_pct: number;
  risk_level: 'LOW' | 'MEDIUM' | 'HIGH';
  explanation: string;
  model_votes: Record<string, string>;
  model_confidences: Record<string, number>;
  indicators: Partial<Indicators>;
  entry_price: number;
  stop_loss: number;
  take_profit: number;
  position_size: number;
  risk_amount: number;
  portfolio_percentage: number;
  risk_reward_ratio: number;
  sl_distance_pct: number;
  tp_distance_pct: number;
  trade_allowed: TradeAllowed;
  economic: EconomicIndicators;
  sentiment: Sentiment;
}

export interface TradeLog {
  entry: number;
  exit: number;
  direction: string;
  pnl: number;
  exit_reason: string;
  timestamp: string;
}

export interface BacktestResults {
  total_return: number;
  win_rate: number;
  trades: number;
  wins: number;
  losses: number;
  final_value: number;
  profit_factor: number;
  max_drawdown: number;
  sharpe_ratio: number;
  avg_win: number;
  avg_loss: number;
  equity_curve: number[];
  trade_log: TradeLog[];
}

export interface ModelStatus {
  is_trained: boolean;
  models: Record<string, boolean>;
  feature_count: number;
  features: string[];
}

export interface ForexPairInfo {
  symbol: string;
  price: number;
  change_pct: number;
  high: number;
  low: number;
  timestamp: string;
}

export interface CandleBar {
  time: number;
  open: number;
  high: number;
  low: number;
  close: number;
  volume: number;
  value: number;
}

// ─── Helpers ─────────────────────────────────────────────────────────────

async function apiFetch<T>(path: string): Promise<T> {
  const res = await fetch(`${BASE_URL}${path}`);
  if (!res.ok) throw new Error(`API ${path} → ${res.status}`);
  return res.json() as Promise<T>;
}

// ─── API Functions ───────────────────────────────────────────────────────

export const fetchMarketData = (symbol: string, timeframe = '1h') =>
  apiFetch<MarketData>(`/api/market?symbol=${encodeURIComponent(symbol)}&timeframe=${timeframe}`);

export const fetchTradeSignals = (symbol: string, timeframe = '1h') =>
  apiFetch<TradeSignal>(`/api/signals?symbol=${encodeURIComponent(symbol)}&timeframe=${timeframe}`);

export const fetchChartData = (symbol: string, timeframe = '1h') =>
  apiFetch<CandleBar[]>(`/api/chart?symbol=${encodeURIComponent(symbol)}&timeframe=${timeframe}`);

export const fetchBacktestResults = (symbol: string, timeframe = '1h', useRandom = false) =>
  apiFetch<{ symbol: string; timeframe: string; backtest_results: BacktestResults }>(
    `/api/backtest?symbol=${encodeURIComponent(symbol)}&timeframe=${timeframe}&use_random_window=${useRandom}`
  );

export const fetchIndicators = (symbol: string, timeframe = '1h') =>
  apiFetch<{ symbol: string; indicators: Indicators }>(
    `/api/indicators?symbol=${encodeURIComponent(symbol)}&timeframe=${timeframe}`
  );

export const fetchModelStatus = () =>
  apiFetch<ModelStatus>('/api/models/status');

export const fetchForexPairs = () =>
  apiFetch<{ pairs: Record<string, ForexPairInfo>; count: number }>('/api/forex/pairs');

export const fetchSentiment = () =>
  apiFetch<{ fear_greed: Sentiment; economic: EconomicIndicators }>('/api/sentiment');

export const triggerRetrain = () =>
  fetch(`${BASE_URL}/api/models/retrain`, { method: 'POST' }).then(r => r.json());
