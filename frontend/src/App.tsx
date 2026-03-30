import React, { useState, useEffect, useCallback } from 'react';
import {
  LayoutDashboard, TrendingUp, History, Settings,
  Bell, Zap, RefreshCw, Brain, BarChart2,
  ChevronUp, ChevronDown, Activity, Globe,
} from 'lucide-react';
import './index.css';

import {
  fetchMarketData, fetchTradeSignals, fetchChartData,
  fetchBacktestResults, fetchIndicators, fetchModelStatus,
  fetchForexPairs, triggerRetrain,
  type MarketData, type TradeSignal, type BacktestResults,
  type ModelStatus, type Indicators, type ForexPairInfo, type CandleBar,
} from './api';

import { PriceChart }       from './components/PriceChart';
import { ForexSignalCard }  from './components/ForexSignalCard';
import { ModelEnsemble }    from './components/ModelEnsemble';
import { BacktestPanel }    from './components/BacktestPanel';
import { IndicatorPanel }   from './components/IndicatorPanel';

// ── Symbol display helpers ───────────────────────────────────────────────
const SYMBOL_LABELS: Record<string, string> = {
  'EURUSD=X': 'EUR/USD', 'JPY=X': 'USD/JPY',
  'GBPUSD=X': 'GBP/USD', 'CHF=X':   'USD/CHF',
  'AUDUSD=X': 'AUD/USD', 'GC=F':    'XAU/USD',
  'BTC/USDT': 'BTC/USDT',
  'ETH/USDT': 'ETH/USDT', 'AAPL': 'AAPL', 'TSLA': 'TSLA',
};
const label = (sym: string) => SYMBOL_LABELS[sym] ?? sym;

// ── Toast ────────────────────────────────────────────────────────────────
interface Toast { id: number; msg: string; type: 'info' | 'success' | 'error'; }
let toastId = 0;

// ── App ──────────────────────────────────────────────────────────────────
const App: React.FC = () => {
  const [activeTab,    setActiveTab]    = useState('dashboard');
  const [symbol,       setSymbol]       = useState('EURUSD=X');
  const [timeframe,    setTimeframe]    = useState('1h');
  const [loading,      setLoading]      = useState(true);
  const [refreshing,   setRefreshing]   = useState(false);
  const [toasts,       setToasts]       = useState<Toast[]>([]);

  const [marketData,   setMarketData]   = useState<MarketData | null>(null);
  const [signal,       setSignal]       = useState<TradeSignal | null>(null);
  const [backtest,     setBacktest]     = useState<BacktestResults | null>(null);
  const [chartData,    setChartData]    = useState<CandleBar[]>([]);
  const [indicators,   setIndicators]   = useState<Partial<Indicators> | null>(null);
  const [modelStatus,  setModelStatus]  = useState<ModelStatus | null>(null);
  const [forexPairs,   setForexPairs]   = useState<Record<string, ForexPairInfo>>({});
  const [useRandomBT,  setUseRandomBT]  = useState(false);

  const addToast = (msg: string, type: Toast['type'] = 'info') => {
    const id = ++toastId;
    setToasts(t => [...t, { id, msg, type }]);
    setTimeout(() => setToasts(t => t.filter(x => x.id !== id)), 4000);
  };

  // ── Data loading ──────────────────────────────────────────────────────
  const loadAll = useCallback(async (manual = false) => {
    if (manual) setRefreshing(true);
    try {
      const [md, sig, bt, cd, ind, ms] = await Promise.allSettled([
        fetchMarketData(symbol, timeframe),
        fetchTradeSignals(symbol, timeframe),
        fetchBacktestResults(symbol, timeframe),
        fetchChartData(symbol, timeframe),
        fetchIndicators(symbol, timeframe),
        fetchModelStatus(),
      ]);
      if (md.status  === 'fulfilled') setMarketData(md.value);
      if (sig.status === 'fulfilled') setSignal(sig.value);
      if (bt.status  === 'fulfilled') setBacktest(bt.value.backtest_results);
      if (cd.status  === 'fulfilled') setChartData(cd.value);
      if (ind.status === 'fulfilled') setIndicators(ind.value.indicators);
      if (ms.status  === 'fulfilled') setModelStatus(ms.value);
    } catch (e) {
      console.error(e);
    } finally {
      setLoading(false);
      setRefreshing(false);
    }
  }, [symbol, timeframe]);

  const loadForexPairs = useCallback(async () => {
    try {
      const res = await fetchForexPairs();
      setForexPairs(res.pairs);
    } catch { /* silent */ }
  }, []);

  useEffect(() => {
    loadAll(true);
    loadForexPairs();
    const iv1 = setInterval(() => loadAll(false), 30000);
    const iv2 = setInterval(loadForexPairs, 60000);
    return () => { clearInterval(iv1); clearInterval(iv2); };
  }, [loadAll, loadForexPairs]);

  // Refresh backtest whenever the tab becomes active OR useRandomBT toggles
  useEffect(() => {
    if (activeTab === 'backtest') {
      handleRefreshBacktest();
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [activeTab, useRandomBT]);

  const handleRetrain = async () => {
    try {
      await triggerRetrain();
      addToast('Model retraining started in background…', 'success');
    } catch {
      addToast('Failed to trigger retraining.', 'error');
    }
  };

  const handleRefreshBacktest = async () => {
    setRefreshing(true);
    try {
      addToast(useRandomBT ? 'Running random-window backtest...' : 'Running full-history backtest...', 'info');
      const res = await fetchBacktestResults(symbol, timeframe, useRandomBT);
      setBacktest(res.backtest_results);
      addToast('Backtest refreshed successfully!', 'success');
    } catch (e) {
      console.error(e);
      addToast('Failed to refresh backtest.', 'error');
    } finally {
      setRefreshing(false);
    }
  };

  // ── Loading screen ────────────────────────────────────────────────────
  if (loading) {
    return (
      <div style={{ height: '100vh', display: 'flex', flexDirection: 'column', alignItems: 'center', justifyContent: 'center', background: 'var(--bg-primary)', gap: 24 }}>
        <div style={{ position: 'relative' }}>
          <div style={{ width: 80, height: 80, borderRadius: '50%', border: '3px solid var(--bg-accent)', borderTopColor: 'var(--accent-blue)', animation: 'spin 0.9s linear infinite' }} />
          <Zap size={28} color="var(--accent-blue)" style={{ position: 'absolute', inset: 0, margin: 'auto' }} />
        </div>
        <div style={{ textAlign: 'center' }}>
          <h3 style={{ marginBottom: 8 }}>Initializing Forex ML System</h3>
          <p style={{ color: 'var(--text-muted)', fontSize: 13 }}>Loading models · Fetching market data · Building indicators</p>
        </div>
      </div>
    );
  }

  // ── Sidebar nav items ─────────────────────────────────────────────────
  const navItems = [
    { id: 'dashboard',  icon: <LayoutDashboard size={22}/>, label: 'Dashboard'  },
    { id: 'models',     icon: <Brain size={22}/>,           label: 'Models'     },
    { id: 'backtest',   icon: <BarChart2 size={22}/>,       label: 'Backtest'   },
    { id: 'indicators', icon: <Activity size={22}/>,        label: 'Indicators' },
    { id: 'history',    icon: <History size={22}/>,         label: 'History'    },
  ];

  // ── Render helpers ────────────────────────────────────────────────────
  const renderDashboard = () => (
    <>
      {/* Left column: chart + signal */}
      <div style={{ display: 'flex', flexDirection: 'column', gap: 16, minWidth: 0 }}>
        {/* Chart panel */}
        <div className="glass-panel" style={{ padding: '0 0 0 0', overflow: 'hidden' }}>
          <div style={{ padding: '16px 20px', display: 'flex', alignItems: 'center', justifyContent: 'space-between', borderBottom: '1px solid var(--glass-border)' }}>
            <div className="price-display">
              <span style={{ fontSize: 15, fontWeight: 700, color: 'var(--text-secondary)', marginRight: 4 }}>{label(symbol)}</span>
              <span className="price-value">
                {marketData ? (marketData.price > 10 ? marketData.price.toFixed(3) : marketData.price.toFixed(5)) : '—'}
              </span>
              {marketData && (
                <span className={`price-change ${marketData.change_pct >= 0 ? 'positive' : 'negative'}`}>
                  {marketData.change_pct >= 0 ? <ChevronUp size={12}/> : <ChevronDown size={12}/>}
                  {Math.abs(marketData.change_pct).toFixed(4)}%
                </span>
              )}
            </div>
            <div style={{ display: 'flex', gap: 4 }}>
              {['1m','5m','15m','1h','4h','1d'].map(tf => (
                <button key={tf} className={`tf-tab ${timeframe === tf ? 'active' : ''}`} onClick={() => setTimeframe(tf)}>
                  {tf.toUpperCase()}
                </button>
              ))}
            </div>
          </div>
          <PriceChart data={chartData} />
        </div>

        {/* Signal card */}
        <ForexSignalCard signal={signal} loading={loading} />

        {/* Forex pairs quick-bar */}
        {Object.keys(forexPairs).length > 0 && (
          <div className="glass-panel" style={{ padding: 16 }}>
            <div className="section-title" style={{ marginBottom: 12 }}>
              <Globe size={14} color="var(--accent-blue)" /> Live Rates
            </div>
            <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fill, minmax(160px, 1fr))', gap: 8 }}>
              {Object.entries(forexPairs).map(([name, info]) => (
                <div
                  key={name}
                  className={`pair-card ${info.symbol === symbol ? 'active' : ''}`}
                  onClick={() => setSymbol(info.symbol)}
                >
                  <div>
                    <div style={{ fontWeight: 700, fontSize: 13 }}>{name}</div>
                    <div style={{ fontFamily: 'JetBrains Mono, monospace', fontSize: 14, marginTop: 2 }}>
                      {info.price > 10 ? info.price.toFixed(3) : info.price.toFixed(5)}
                    </div>
                  </div>
                  <span className={`price-change ${info.change_pct >= 0 ? 'positive' : 'negative'}`} style={{ fontSize: 11 }}>
                    {info.change_pct >= 0 ? '+' : ''}{info.change_pct.toFixed(3)}%
                  </span>
                </div>
              ))}
            </div>
          </div>
        )}
      </div>

      {/* Right column: indicators + model ensemble */}
      <div style={{ display: 'flex', flexDirection: 'column', gap: 16 }}>
        <IndicatorPanel indicators={indicators} />
        <ModelEnsemble  signal={signal} modelStatus={modelStatus} />

        {/* Sentiment + macro */}
        {signal?.sentiment && (
          <div className="glass-panel" style={{ padding: 20 }}>
            <div className="section-title" style={{ marginBottom: 12 }}>
              <Activity size={14} color="var(--accent-gold)" /> Market Sentiment
            </div>
            <div style={{ display: 'flex', alignItems: 'center', gap: 12, marginBottom: 14 }}>
              <div style={{ width: 56, height: 56, borderRadius: '50%', background: `conic-gradient(var(--accent-${signal.sentiment.value > 50 ? 'green' : 'red'}) ${signal.sentiment.value * 3.6}deg, var(--bg-accent) 0deg)`, display: 'flex', alignItems: 'center', justifyContent: 'center' }}>
                <div style={{ width: 40, height: 40, borderRadius: '50%', background: 'var(--bg-card)', display: 'flex', alignItems: 'center', justifyContent: 'center', fontWeight: 800, fontSize: 14, fontFamily: 'JetBrains Mono, monospace' }}>
                  {signal.sentiment.value}
                </div>
              </div>
              <div>
                <div style={{ fontWeight: 700 }}>{signal.sentiment.classification}</div>
                <div style={{ fontSize: 12, color: 'var(--text-muted)' }}>Fear & Greed Index</div>
              </div>
            </div>
            {signal.economic && (
              <div style={{ display: 'flex', flexDirection: 'column', gap: 6 }}>
                {[
                  { label: 'Fed Rate',   value: `${signal.economic.fed_rate}%` },
                  { label: 'ECB Rate',   value: `${signal.economic.ecb_rate}%` },
                  { label: 'BoJ Rate',   value: `${signal.economic.boj_rate}%` },
                  { label: 'US CPI YoY', value: `${signal.economic.us_cpi_yoy}%` },
                ].map(item => (
                  <div key={item.label} style={{ display: 'flex', justifyContent: 'space-between', fontSize: 12 }}>
                    <span style={{ color: 'var(--text-muted)' }}>{item.label}</span>
                    <span style={{ fontFamily: 'JetBrains Mono, monospace', fontWeight: 600 }}>{item.value}</span>
                  </div>
                ))}
              </div>
            )}
          </div>
        )}
      </div>
    </>
  );

  const renderModels = () => (
    <div style={{ gridColumn: '1 / -1', display: 'flex', flexDirection: 'column', gap: 16 }}>
      <div className="glass-panel" style={{ padding: 24 }}>
        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'flex-start', marginBottom: 24 }}>
          <div>
            <h3 style={{ marginBottom: 6 }}>ML Model Management</h3>
            <p style={{ color: 'var(--text-muted)', fontSize: 13 }}>
              6-model ensemble trained on EUR/USD and USD/JPY historical OHLCV data (22 features).
            </p>
          </div>
          <button className="btn btn-primary" onClick={handleRetrain} style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
            <RefreshCw size={14} /> Retrain Models
          </button>
        </div>

        {/* Status grid */}
        <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fill, minmax(220px, 1fr))', gap: 12, marginBottom: 24 }}>
          {modelStatus && Object.entries(modelStatus.models).map(([name, active]) => (
            <div key={name} className="metric-card" style={{ borderColor: active ? 'rgba(16,185,129,0.25)' : 'var(--glass-border)' }}>
              <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
                <span className="metric-label">{name.replace(/_/g, ' ')}</span>
                <span className={`status-dot ${active ? 'online' : 'offline'}`} />
              </div>
              <div className="metric-value" style={{ fontSize: 16, color: active ? 'var(--accent-green)' : 'var(--text-muted)' }}>
                {active ? 'Ready' : 'Not Loaded'}
              </div>
            </div>
          ))}
        </div>

        {/* Feature list */}
        {modelStatus && (
          <div>
            <div className="section-title" style={{ marginBottom: 12 }}>
              <Activity size={14} color="var(--accent-gold)" />
              {modelStatus.feature_count} Input Features
            </div>
            <div style={{ display: 'flex', flexWrap: 'wrap', gap: 6 }}>
              {modelStatus.features.map(f => (
                <span key={f} style={{ fontSize: 11, padding: '3px 9px', background: 'var(--accent-blue-dim)', color: 'var(--accent-blue)', borderRadius: 20, fontFamily: 'JetBrains Mono, monospace', border: '1px solid rgba(59,130,246,0.2)' }}>
                  {f}
                </span>
              ))}
            </div>
          </div>
        )}
      </div>

      {/* Current ensemble output */}
      <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 16 }}>
        <ModelEnsemble signal={signal} modelStatus={modelStatus} />
        <ForexSignalCard signal={signal} />
      </div>
    </div>
  );

  const renderBacktest = () => (
    <div style={{ gridColumn: '1 / -1', display: 'flex', flexDirection: 'column', gap: 16 }}>
      <BacktestPanel 
        results={backtest} 
        loading={refreshing} 
        onRefresh={handleRefreshBacktest} 
        useRandom={useRandomBT}
        onToggleRandom={setUseRandomBT}
      />
    </div>
  );

  const renderIndicators = () => (
    <div style={{ gridColumn: '1 / -1', display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 16 }}>
      <IndicatorPanel indicators={indicators} />
      <div className="glass-panel" style={{ padding: 20 }}>
        <div className="section-title" style={{ marginBottom: 16 }}>
          <Globe size={14} color="var(--accent-blue)" /> Macro Snapshot
        </div>
        {signal?.economic && (
          <div style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
            {[
              { label: 'Federal Funds Rate (US)',   value: `${signal.economic.fed_rate}%`,       color: '#3b82f6' },
              { label: 'ECB Deposit Rate (EU)',     value: `${signal.economic.ecb_rate}%`,       color: '#8b5cf6' },
              { label: 'BoJ Policy Rate (JP)',      value: `${signal.economic.boj_rate}%`,       color: '#f59e0b' },
              { label: 'US CPI (YoY)',              value: `${signal.economic.us_cpi_yoy}%`,     color: '#ef4444' },
              { label: 'Eurozone CPI (YoY)',        value: `${signal.economic.eu_cpi_yoy}%`,     color: '#10b981' },
              { label: 'Japan CPI (YoY)',           value: `${signal.economic.jp_cpi_yoy}%`,     color: '#f59e0b' },
              { label: 'US Unemployment',          value: `${signal.economic.us_unemployment}%`, color: '#06b6d4' },
              { label: 'USD Strength Trend',        value: signal.economic.dxy_trend,             color: '#7b8db0' },
            ].map(row => (
              <div key={row.label} style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', padding: '8px 0', borderBottom: '1px solid var(--border-color)' }}>
                <span style={{ fontSize: 13, color: 'var(--text-secondary)' }}>{row.label}</span>
                <span style={{ fontFamily: 'JetBrains Mono, monospace', fontWeight: 700, color: row.color }}>{row.value}</span>
              </div>
            ))}
          </div>
        )}
      </div>
    </div>
  );

  const renderHistory = () => (
    <div style={{ gridColumn: '1 / -1' }}>
      <div className="glass-panel" style={{ padding: 24 }}>
        <h3 style={{ marginBottom: 20 }}>Trade History</h3>
        <table className="data-table">
          <thead>
            <tr>
              <th>Timestamp</th><th>Symbol</th><th>Action</th>
              <th>Price</th><th>SL</th><th>TP</th><th>Confidence</th><th>Risk</th>
            </tr>
          </thead>
          <tbody>
            {signal ? (
              <tr>
                <td>{signal.timestamp}</td>
                <td>{label(signal.symbol)}</td>
                <td><span className={`signal-badge ${signal.action.toLowerCase()}`}>{signal.action}</span></td>
                <td style={{ fontFamily: 'JetBrains Mono, monospace' }}>{signal.entry_price?.toFixed(5)}</td>
                <td style={{ color: 'var(--accent-red)',   fontFamily: 'JetBrains Mono, monospace' }}>{signal.stop_loss?.toFixed(5)}</td>
                <td style={{ color: 'var(--accent-green)', fontFamily: 'JetBrains Mono, monospace' }}>{signal.take_profit?.toFixed(5)}</td>
                <td>{Math.round((signal.confidence ?? 0) * 100)}%</td>
                <td><span className={`risk-badge ${(signal.risk_level ?? 'MEDIUM').toLowerCase()}`}>{signal.risk_level}</span></td>
              </tr>
            ) : (
              <tr><td colSpan={8} style={{ textAlign: 'center', color: 'var(--text-muted)', padding: 40 }}>No signals generated yet.</td></tr>
            )}
          </tbody>
        </table>
      </div>
    </div>
  );

  // ── Main render ───────────────────────────────────────────────────────
  return (
    <div className="dashboard-container">
      {/* Sidebar */}
      <nav className="sidebar">
        <div className="sidebar-logo">
          <Zap size={28} fill="currentColor" />
        </div>
        {navItems.map(item => (
          <button
            key={item.id}
            className={`icon-btn ${activeTab === item.id ? 'active' : ''}`}
            onClick={() => setActiveTab(item.id)}
            title={item.label}
          >
            {item.icon}
          </button>
        ))}
        <div style={{ flex: 1 }} />
        <button className="icon-btn" title="Settings"><Settings size={22} /></button>
      </nav>

      {/* Header */}
      <header className="header">
        <div style={{ display: 'flex', alignItems: 'center', gap: 16 }}>
          <div style={{ fontSize: 11, color: 'var(--text-muted)', textTransform: 'uppercase', letterSpacing: '0.08em' }}>
            Forex · ML Trading System
          </div>
          {/* Symbol selector */}
          <select
            className="symbol-select"
            value={symbol}
            onChange={e => setSymbol(e.target.value)}
          >
            <optgroup label="── Forex ──">
              <option value="EURUSD=X">EUR / USD</option>
              <option value="JPY=X">USD / JPY</option>
              <option value="GBPUSD=X">GBP / USD</option>
              <option value="CHF=X">USD / CHF</option>
              <option value="AUDUSD=X">AUD / USD</option>
              <option value="GC=F">XAU / USD (Gold)</option>
            </optgroup>
            <optgroup label="── Crypto ──">
              <option value="BTC/USDT">Bitcoin (BTC/USDT)</option>
              <option value="ETH/USDT">Ethereum (ETH/USDT)</option>
            </optgroup>
            <optgroup label="── Stocks ──">
              <option value="AAPL">Apple (AAPL)</option>
              <option value="TSLA">Tesla (TSLA)</option>
              <option value="NVDA">Nvidia (NVDA)</option>
            </optgroup>
          </select>
        </div>

        <div style={{ display: 'flex', alignItems: 'center', gap: 12 }}>
          {/* Model status badge */}
          <div style={{ display: 'flex', alignItems: 'center', gap: 6, padding: '5px 12px', background: 'var(--bg-card)', border: '1px solid var(--glass-border)', borderRadius: 20, fontSize: 12 }}>
            <span className={`status-dot ${modelStatus?.is_trained ? 'online' : 'warning'}`} />
            <span style={{ color: 'var(--text-secondary)' }}>
              {modelStatus?.is_trained ? '6/6 Models' : 'Training…'}
            </span>
          </div>

          {/* Refresh button */}
          <button
            className="btn btn-ghost"
            onClick={() => loadAll(true)}
            style={{ display: 'flex', alignItems: 'center', gap: 6, opacity: refreshing ? 0.6 : 1 }}
          >
            <RefreshCw size={14} style={{ animation: refreshing ? 'spin 0.8s linear infinite' : 'none' }} />
            Refresh
          </button>

          {/* Live status */}
          <div style={{ display: 'flex', alignItems: 'center', gap: 6 }}>
            <span className={`status-dot ${marketData ? 'online' : 'offline'}`} />
            <span style={{ fontSize: 12, color: 'var(--text-muted)' }}>
              {marketData ? 'Live Data' : 'Connecting…'}
            </span>
          </div>

          <button className="icon-btn"><Bell size={18} /></button>
          <div style={{ width: 36, height: 36, borderRadius: '50%', background: 'var(--accent-blue-dim)', border: '2px solid var(--accent-blue)', display: 'flex', alignItems: 'center', justifyContent: 'center', fontSize: 12, fontWeight: 700, color: 'var(--accent-blue)' }}>
            FX
          </div>
        </div>
      </header>

      {/* Content */}
      <main className={`content-area ${activeTab === 'dashboard' ? 'layout-dashboard' : 'layout-full'}`}>
        {activeTab === 'dashboard'   && renderDashboard()}
        {activeTab === 'models'      && renderModels()}
        {activeTab === 'backtest'    && renderBacktest()}
        {activeTab === 'indicators'  && renderIndicators()}
        {activeTab === 'history'     && renderHistory()}
      </main>

      {/* Toast notifications */}
      <div className="toast-container">
        {toasts.map(t => (
          <div key={t.id} className="toast" style={{ borderLeftColor: t.type === 'success' ? 'var(--accent-green)' : t.type === 'error' ? 'var(--accent-red)' : 'var(--accent-blue)', borderLeftWidth: 3 }}>
            {t.msg}
          </div>
        ))}
      </div>
    </div>
  );
};

export default App;
