import React, { useState, useEffect } from 'react';
import { 
  LayoutDashboard, 
  TrendingUp, 
  History, 
  Settings, 
  ShieldCheck, 
  Bell, 
  Zap,
  Plus,
  Info
} from 'lucide-react';
import './index.css';
import { fetchMarketData, fetchTradeSignals, fetchBacktestResults, fetchChartData } from './api';
import type { MarketData, TradeSignal, BacktestResults } from './api';

import { PriceChart } from './components/PriceChart';

const App: React.FC = () => {
  const [activeTab, setActiveTab] = useState('dashboard');
  const [marketData, setMarketData] = useState<MarketData | null>(null);
  const [signal, setSignal] = useState<TradeSignal | null>(null);
  const [backtest, setBacktest] = useState<BacktestResults | null>(null);
  const [loading, setLoading] = useState(true);
  const [symbol, setSymbol] = useState('BTC/USDT');

  const [chartData, setChartData] = useState<any[]>([]);
  const [timeframe, setTimeframe] = useState('1h');

  const loadData = async (isManual = false) => {
    try {
      if (isManual) setLoading(true);
      
      const results = await Promise.allSettled([
        fetchMarketData(symbol),
        fetchTradeSignals(symbol),
        fetchBacktestResults(symbol),
        fetchChartData(symbol, timeframe)
      ]);
      
      if (results[0].status === 'fulfilled') setMarketData(results[0].value);
      if (results[1].status === 'fulfilled') setSignal(results[1].value);
      if (results[2].status === 'fulfilled') setBacktest(results[2].value.backtest_results);
      if (results[3].status === 'fulfilled') setChartData(results[3].value);
      
    } catch (err) {
      console.error("Critical error loading dashboard data:", err);
    } finally {
      // Always stop loading after the first attempt
      setLoading(false);
    }
  };

  useEffect(() => {
    loadData(true);
    const interval = setInterval(() => loadData(false), 30000); // Update every 30s
    return () => clearInterval(interval);
  }, [symbol, timeframe]);

  const handleStrategyUpload = async (event: React.ChangeEvent<HTMLInputElement>) => {
    const file = event.target.files?.[0];
    if (!file) return;
    
    // For now we just mock the upload to the API
    alert(`Uploading strategy: ${file.name}`);
    // In production: read file text, parse JSON, call POST /api/strategies
  };

  const renderDashboard = () => (
    <>
      {/* Main Content Areas */}
      <main>
        {/* Chart Area */}
        <section className="glass-panel chart-container">
          <div style={{ padding: '20px', display: 'flex', justifyContent: 'space-between' }}>
            <div style={{ display: 'flex', alignItems: 'baseline', gap: '12px' }}>
              <h3>{symbol}</h3>
              <span style={{ fontSize: '24px', fontWeight: 'bold' }}>
                {marketData ? `$${marketData.price.toLocaleString()}` : '---'}
              </span>
            </div>
            <div className="timeframes" style={{ display: 'flex', gap: '8px' }}>
              {['1M', '5M', '15M', '1H', '4H', '1D'].map(tf => (
                <button 
                  key={tf} 
                  onClick={() => setTimeframe(tf.toLowerCase())}
                  style={{ 
                    fontSize: '12px', 
                    padding: '4px 8px', 
                    borderRadius: '4px', 
                    background: timeframe === tf.toLowerCase() ? 'var(--bg-accent)' : 'none', 
                    color: timeframe === tf.toLowerCase() ? 'var(--text-primary)' : 'var(--text-secondary)' 
                  }}
                >
                  {tf}
                </button>
              ))}
            </div>
          </div>
          <div id="tradingview-chart" style={{ flex: 1, minHeight: '300px', display: 'flex', alignItems: 'center', justifyContent: 'center' }}>
             <PriceChart data={chartData} />
          </div>
        </section>

        {/* Tactical Recommendations / Signals Area */}
        <section className="glass-panel" style={{ padding: '20px', display: 'grid', gridTemplateColumns: '1fr 1fr', gap: '16px' }}>
          <div>
            <h4 style={{ display: 'flex', alignItems: 'center', gap: '8px', marginBottom: '16px' }}>
              <Zap size={18} color="var(--accent-gold)" /> 
              Live Intelligence
            </h4>
            {signal ? (
              <div className="signal-card" style={{ 
                padding: '16px', 
                borderRadius: '12px', 
                background: signal.action === 'BUY' ? 'rgba(16, 185, 129, 0.1)' : signal.action === 'SELL' ? 'rgba(239, 68, 68, 0.1)' : 'rgba(255, 255, 255, 0.05)',
                border: `1px solid ${signal.action === 'BUY' ? 'rgba(16, 185, 129, 0.2)' : signal.action === 'SELL' ? 'rgba(239, 68, 68, 0.2)' : 'rgba(255, 255, 255, 0.1)'}`
              }}>
                <div style={{ display: 'flex', justifyContent: 'space-between', marginBottom: '8px' }}>
                  <span style={{ color: signal.action === 'BUY' ? 'var(--accent-green)' : signal.action === 'SELL' ? 'var(--accent-red)' : 'var(--text-primary)', fontWeight: 'bold' }}>
                    {signal.action}
                  </span>
                  <span style={{ fontSize: '14px' }}>Conf: {Math.round(signal.confidence * 100)}%</span>
                </div>
                <p style={{ fontSize: '14px', lineHeight: '1.5', color: 'var(--text-secondary)' }}>
                  {signal.reason}
                </p>
              </div>
            ) : (
              <div style={{ color: 'var(--text-secondary)', fontSize: '14px' }}>Analyzing market patterns...</div>
            )}
          </div>
          <div>
            <h4 style={{ display: 'flex', alignItems: 'center', gap: '8px', marginBottom: '16px' }}>
              <ShieldCheck size={18} color="var(--accent-blue)" />
              Risk Assessment
            </h4>
            <div style={{ display: 'flex', flexDirection: 'column', gap: '8px' }}>
              <div style={{ display: 'flex', justifyContent: 'space-between', fontSize: '14px' }}>
                <span className="text-secondary">Position Size</span>
                <span>{signal?.risk_assessment?.amount || '---'} units</span>
              </div>
              <div style={{ display: 'flex', justifyContent: 'space-between', fontSize: '14px' }}>
                <span className="text-secondary">Portfolio Exposure</span>
                <span>{signal?.risk_assessment?.portfolio_percentage || '---'}%</span>
              </div>
              <div style={{ display: 'flex', justifyContent: 'space-between', fontSize: '14px' }}>
                <span className="text-secondary">Stop Loss</span>
                <span style={{ color: 'var(--accent-red)' }}>
                  {signal?.stop_loss ? `$${signal.stop_loss.toLocaleString()}` : '---'}
                </span>
              </div>
              <div style={{ display: 'flex', justifyContent: 'space-between', fontSize: '14px' }}>
                <span className="text-secondary">Take Profit</span>
                <span style={{ color: 'var(--accent-green)' }}>
                  {signal?.take_profit ? `$${signal.take_profit.toLocaleString()}` : '---'}
                </span>
              </div>
            </div>
          </div>
        </section>
      </main>

      {/* Stats & Insights Sidebar */}
      <aside>
        <section className="glass-panel" style={{ flex: 1, padding: '20px' }}>
          <h4 style={{ marginBottom: '20px' }}>Strategy Stats</h4>
          {backtest ? (
            <div style={{ display: 'flex', flexDirection: 'column', gap: '24px' }}>
              <div className="stat-item">
                <span style={{ fontSize: '14px', color: 'var(--text-secondary)', display: 'block' }}>Total Net Profit</span>
                <span style={{ fontSize: '24px', fontWeight: 'bold', color: backtest.total_return >= 0 ? 'var(--accent-green)' : 'var(--accent-red)' }}>
                  {backtest.total_return >= 0 ? '+' : ''}{backtest.total_return}%
                </span>
              </div>
              <div className="stat-item">
                <span style={{ fontSize: '14px', color: 'var(--text-secondary)', display: 'block' }}>Win Rate</span>
                <span style={{ fontSize: '24px', fontWeight: 'bold' }}>{backtest.win_rate}%</span>
              </div>
              <div className="stat-item">
                <span style={{ fontSize: '14px', color: 'var(--text-secondary)', display: 'block' }}>Total Trades</span>
                <span style={{ fontSize: '24px', fontWeight: 'bold' }}>{backtest.trades}</span>
              </div>
              <div className="stat-item">
                <span style={{ fontSize: '14px', color: 'var(--text-secondary)', display: 'block' }}>Final Value</span>
                <span style={{ fontSize: '24px', fontWeight: 'bold' }}>${backtest.final_value.toLocaleString()}</span>
              </div>
            </div>
          ) : (
            <div style={{ color: 'var(--text-secondary)', fontSize: '14px' }}>Loading historical stats...</div>
          )}
        </section>
        
        <section className="glass-panel" style={{ height: '200px', padding: '20px', display: 'flex', flexDirection: 'column', gap: '12px' }}>
          <div style={{ display: 'flex', alignItems: 'center', gap: '8px' }}>
            <Info size={16} />
            <span style={{ fontSize: '12px', fontWeight: '600' }}>ASSISTANT LOG</span>
          </div>
          <div style={{ fontSize: '12px', color: 'var(--text-secondary)', lineHeight: '1.4' }}>
            <p style={{ marginBottom: '8px' }}>[{new Date().toLocaleTimeString([], {hour: '2-digit', minute:'2-digit'})}] ML model scanning {symbol} signals.</p>
            <p style={{ marginBottom: '8px' }}>[{new Date().toLocaleTimeString([], {hour: '2-digit', minute:'2-digit'})}] Backtest completed for local window.</p>
            <p style={{ marginBottom: '8px' }}>[18:50] RSI divergence detected on 4H timeframe.</p>
          </div>
        </section>
      </aside>
    </>
  );

  const renderStrategies = () => (
    <main style={{ gridColumn: '2 / 5', padding: '20px' }}>
      <section className="glass-panel" style={{ padding: '40px', textAlign: 'center' }}>
        <TrendingUp size={48} color="var(--accent-blue)" style={{ marginBottom: '20px' }} />
        <h2>Strategy Management</h2>
        <p style={{ color: 'var(--text-secondary)', marginBottom: '30px' }}>
          Upload your custom trading strategies to analyze their performance with our ML engine.
        </p>
        <label className="icon-btn" style={{ padding: '12px 24px', background: 'var(--accent-blue)', color: 'white', borderRadius: '8px', cursor: 'pointer', display: 'inline-flex', alignItems: 'center', gap: '10px' }}>
          <Plus size={20} />
          Upload New Strategy
          <input type="file" accept=".json" onChange={handleStrategyUpload} style={{ display: 'none' }} />
        </label>
        
        <div style={{ marginTop: '40px', textAlign: 'left' }}>
          <h4>Active Strategies</h4>
          <div className="glass-panel" style={{ padding: '20px', marginTop: '16px', display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
             <div>
               <div style={{ fontWeight: 'bold' }}>Default Momentum</div>
               <div style={{ fontSize: '14px', color: 'var(--text-secondary)' }}>Scikit-Learn Random Forest (200 estimators)</div>
             </div>
             <span className="status-indicator status-online"></span>
          </div>
        </div>
      </section>
    </main>
  );

  const renderHistory = () => (
    <main style={{ gridColumn: '2 / 5', padding: '20px' }}>
      <section className="glass-panel" style={{ padding: '20px' }}>
        <h3>Trading History</h3>
        <table style={{ width: '100%', borderCollapse: 'collapse', marginTop: '20px' }}>
          <thead>
            <tr style={{ textAlign: 'left', borderBottom: '1px solid var(--border-color)', color: 'var(--text-secondary)', fontSize: '14px' }}>
              <th style={{ padding: '12px' }}>Timestamp</th>
              <th style={{ padding: '12px' }}>Symbol</th>
              <th style={{ padding: '12px' }}>Action</th>
              <th style={{ padding: '12px' }}>Price</th>
              <th style={{ padding: '12px' }}>PnL</th>
            </tr>
          </thead>
          <tbody>
            <tr style={{ borderBottom: '1px solid var(--border-color)', fontSize: '14px' }}>
              <td style={{ padding: '12px' }}>2026-03-28 01:10</td>
              <td style={{ padding: '12px' }}>BTC/USDT</td>
              <td style={{ padding: '12px', color: 'var(--accent-green)' }}>BUY</td>
              <td style={{ padding: '12px' }}>$68,420.00</td>
              <td style={{ padding: '12px' }}>---</td>
            </tr>
            {/* Real history would be mapped here from database */}
          </tbody>
        </table>
      </section>
    </main>
  );

  if (loading && !marketData) {
    return (
      <div style={{ height: '100vh', display: 'flex', alignItems: 'center', justifyContent: 'center', background: 'var(--bg-primary)', color: 'var(--text-secondary)' }}>
        <div className="glass-panel" style={{ padding: '40px', textAlign: 'center' }}>
          <Zap className="animate-pulse" size={48} color="var(--accent-blue)" style={{ marginBottom: '16px' }} />
          <h3>Initializing Intelligence...</h3>
        </div>
      </div>
    );
  }

  return (
    <div className="dashboard-container">
      {/* Sidebar Navigation */}
      <nav className="glass-panel">
        <div className="logo" style={{ color: 'var(--accent-blue)', marginBottom: '40px' }}>
          <Zap size={32} fill="currentColor" />
        </div>
        <button 
          className={`icon-btn ${activeTab === 'dashboard' ? 'active' : ''}`}
          onClick={() => setActiveTab('dashboard')}
        >
          <LayoutDashboard size={24} />
        </button>
        <button 
          className={`icon-btn ${activeTab === 'strategies' ? 'active' : ''}`}
          onClick={() => setActiveTab('strategies')}
        >
          <TrendingUp size={24} />
        </button>
        <button 
          className={`icon-btn ${activeTab === 'history' ? 'active' : ''}`}
          onClick={() => setActiveTab('history')}
        >
          <History size={24} />
        </button>
        <div style={{ flex: 1 }} />
        <button className="icon-btn">
          <Settings size={24} />
        </button>
      </nav>

      {/* Header */}
      <header className="glass-panel">
        <div className="search-bar">
          <select 
            value={symbol} 
            onChange={(e) => setSymbol(e.target.value)}
            style={{ 
              background: 'transparent', 
              border: 'none', 
              color: 'var(--text-primary)', 
              fontSize: '18px', 
              fontWeight: 'bold', 
              outline: 'none', 
              cursor: 'pointer' 
            }}
          >
            <optgroup label="Crypto" style={{ background: 'var(--bg-primary)', color: 'var(--text-primary)' }}>
              <option value="BTC/USDT">Bitcoin (BTC / USDT)</option>
              <option value="ETH/USDT">Ethereum (ETH / USDT)</option>
              <option value="SOL/USDT">Solana (SOL / USDT)</option>
              <option value="BNB/USDT">Binance Coin (BNB / USDT)</option>
              <option value="XRP/USDT">Ripple (XRP / USDT)</option>
            </optgroup>
            <optgroup label="Stocks" style={{ background: 'var(--bg-primary)', color: 'var(--text-primary)' }}>
              <option value="AAPL">Apple (AAPL)</option>
              <option value="TSLA">Tesla (TSLA)</option>
              <option value="MSFT">Microsoft (MSFT)</option>
              <option value="GOOGL">Alphabet (GOOGL)</option>
              <option value="NVDA">Nvidia (NVDA)</option>
            </optgroup>
            <optgroup label="Forex" style={{ background: 'var(--bg-primary)', color: 'var(--text-primary)' }}>
              <option value="EURUSD=X">Euro / USD</option>
              <option value="GBPUSD=X">GBP / USD</option>
              <option value="JPY=X">USD / JPY</option>
            </optgroup>
          </select>
        </div>
        <div className="user-controls" style={{ display: 'flex', gap: '20px', alignItems: 'center' }}>
          <button 
            className="icon-btn" 
            onClick={() => loadData(true)}
            title="Refresh Data"
            style={{ display: 'flex', alignItems: 'center', gap: '8px', fontSize: '13px' }}
          >
            <Zap size={18} />
            Scan Market
          </button>
          <div className="connection-status">
            <span className={`status-indicator ${marketData ? 'status-online' : ''}`}></span>
            <span style={{ fontSize: '14px', color: 'var(--text-secondary)' }}>
              {marketData ? 'Live Market' : 'Connecting...'}
            </span>
          </div>
          <button className="icon-btn"><Bell size={20} /></button>
          <div className="user-avatar glass-panel" style={{ width: '40px', height: '40px', display: 'flex', alignItems: 'center', justifyItems: 'center', borderRadius: '50%' }}>
            <span style={{ margin: 'auto', fontSize: '14px' }}>JD</span>
          </div>
        </div>
      </header>

      {activeTab === 'dashboard' && renderDashboard()}
      {activeTab === 'strategies' && renderStrategies()}
      {activeTab === 'history' && renderHistory()}
    </div>
  );
};

export default App;
