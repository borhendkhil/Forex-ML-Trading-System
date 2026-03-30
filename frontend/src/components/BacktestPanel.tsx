import React, { useMemo } from 'react';
import { BarChart2, TrendingUp, TrendingDown, Award, AlertOctagon, Zap, RefreshCw, Shuffle } from 'lucide-react';
import type { BacktestResults } from '../api';

interface Props { 
  results: BacktestResults | null; 
  loading?: boolean; 
  onRefresh?: () => void;
  useRandom?: boolean;
  onToggleRandom?: (val: boolean) => void;
}

function MiniEquityCurve({ curve }: { curve: number[] }) {
  if (!curve || curve.length < 2) return null;
  const min  = Math.min(...curve);
  const max  = Math.max(...curve);
  const range = max - min || 1;
  const W = 400, H = 90;

  const pts = curve.map((v, i) => {
    const x = (i / (curve.length - 1)) * W;
    const y = H - ((v - min) / range) * H;
    return `${x},${y}`;
  }).join(' ');

  const final  = curve[curve.length - 1];
  const isUp   = final >= curve[0];
  const color  = isUp ? 'var(--accent-green)' : 'var(--accent-red)';
  const fillId = `eq-fill-${Math.random().toString(36).slice(2,7)}`;

  return (
    <svg width="100%" height={H} viewBox={`0 0 ${W} ${H}`} preserveAspectRatio="none" style={{ display: 'block' }}>
      <defs>
        <linearGradient id={fillId} x1="0" y1="0" x2="0" y2="1">
          <stop offset="0%"   stopColor={color} stopOpacity="0.25" />
          <stop offset="100%" stopColor={color} stopOpacity="0" />
        </linearGradient>
      </defs>
      <polygon
        points={`0,${H} ${pts} ${W},${H}`}
        fill={`url(#${fillId})`}
      />
      <polyline
        points={pts}
        fill="none"
        stroke={color}
        strokeWidth="2"
        strokeLinejoin="round"
        strokeLinecap="round"
        style={{ filter: `drop-shadow(0 0 4px ${color})` }}
      />
    </svg>
  );
}

export const BacktestPanel: React.FC<Props> = ({ results, loading, onRefresh, useRandom, onToggleRandom }) => {
  const metrics = useMemo(() => {
    if (!results) return null;
    return [
      {
        label: 'Total Return',
        value: `${results.total_return >= 0 ? '+' : ''}${results.total_return.toFixed(2)}%`,
        color: results.total_return >= 0 ? 'var(--accent-green)' : 'var(--accent-red)',
        icon: results.total_return >= 0 ? <TrendingUp size={16}/> : <TrendingDown size={16}/>,
        sub: `Final: $${results.final_value.toLocaleString(undefined, {maximumFractionDigits:0})}`,
      },
      {
        label: 'Win Rate',
        value: `${results.win_rate.toFixed(1)}%`,
        color: results.win_rate >= 50 ? 'var(--accent-green)' : 'var(--accent-gold)',
        icon: <Award size={16}/>,
        sub: `${results.wins}W / ${results.losses}L (${results.trades} trades)`,
      },
      {
        label: 'Profit Factor',
        value: results.profit_factor === Infinity ? '∞' : results.profit_factor.toFixed(2),
        color: results.profit_factor >= 1.5 ? 'var(--accent-green)' : results.profit_factor >= 1 ? 'var(--accent-gold)' : 'var(--accent-red)',
        icon: <Zap size={16}/>,
        sub: `Avg Win: $${results.avg_win.toFixed(2)}`,
      },
      {
        label: 'Sharpe Ratio',
        value: results.sharpe_ratio.toFixed(3),
        color: results.sharpe_ratio >= 1 ? 'var(--accent-green)' : results.sharpe_ratio >= 0 ? 'var(--accent-gold)' : 'var(--accent-red)',
        icon: <BarChart2 size={16}/>,
        sub: 'Annualized',
      },
      {
        label: 'Max Drawdown',
        value: `${results.max_drawdown.toFixed(2)}%`,
        color: results.max_drawdown > -15 ? 'var(--accent-gold)' : 'var(--accent-red)',
        icon: <AlertOctagon size={16}/>,
        sub: `Avg Loss: $${results.avg_loss.toFixed(2)}`,
      },
    ];
  }, [results]);

  if (loading && !results) {
    return (
      <div className="glass-panel fade-in" style={{ padding: 20 }}>
        <div className="section-title" style={{ marginBottom: 16 }}><BarChart2 size={15} color="var(--accent-blue)" /> Backtest Results</div>
        <div style={{ height: 90, background: 'var(--bg-accent)', borderRadius: 8, animation: 'subtlePulse 1.5s infinite' }} />
      </div>
    );
  }

  if (!results) return null;

  return (
    <div className="glass-panel fade-in" style={{ padding: 20 }}>
      {/* Header */}
      <div className="section-header">
        <div className="section-title">
          <BarChart2 size={15} color="var(--accent-blue)" />
          Backtest Results
        </div>
        
        <div style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
          {onToggleRandom && (
            <button
              className={`btn btn-ghost ${useRandom ? 'active' : ''}`}
              onClick={() => onToggleRandom(!useRandom)}
              style={{ fontSize: 10, padding: '4px 10px', display: 'flex', alignItems: 'center', gap: 6, borderColor: useRandom ? 'var(--accent-purple)' : undefined, color: useRandom ? 'var(--accent-purple)' : undefined }}
              title="Toggle Random Historical Window"
            >
              <Shuffle size={12} />
              {useRandom ? 'Random Window' : 'Full History'}
            </button>
          )}
          
          <span style={{ fontSize: 11, color: 'var(--text-muted)' }}>SL 1.5% · TP 3.0% · $10k capital</span>
          {onRefresh && (
            <button 
              className="icon-btn" 
              onClick={onRefresh} 
              disabled={loading}
              title="Refresh Backtest"
              style={{ width: 28, height: 28, borderRadius: 6 }}
            >
              <RefreshCw size={14} className={loading ? 'pulse' : ''} />
            </button>
          )}
        </div>
      </div>

      {/* Equity curve */}
      <div style={{ background: 'var(--bg-card)', border: '1px solid var(--glass-border)', borderRadius: 10, overflow: 'hidden', marginBottom: 16 }}>
        <div style={{ padding: '8px 12px', fontSize: 11, color: 'var(--text-muted)', borderBottom: '1px solid var(--glass-border)' }}>
          Equity Curve
        </div>
        <div style={{ padding: '12px 0 0' }}>
          <MiniEquityCurve curve={results.equity_curve} />
        </div>
      </div>

      {/* Metric grid */}
      <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(140px, 1fr))', gap: 10, marginBottom: 16 }}>
        {metrics?.map(m => (
          <div key={m.label} className="metric-card">
            <div style={{ display: 'flex', alignItems: 'center', gap: 6, color: m.color, marginBottom: 4 }}>
              {React.cloneElement(m.icon, { color: m.color })}
              <span className="metric-label">{m.label}</span>
            </div>
            <div className="metric-value" style={{ color: m.color }}>{m.value}</div>
            <div className="metric-sub">{m.sub}</div>
          </div>
        ))}
      </div>

      {/* Recent trades */}
      {results.trade_log && results.trade_log.length > 0 && (
        <>
          <div className="section-title" style={{ marginBottom: 10 }}>
            Recent Trades
          </div>
          <div style={{ maxHeight: 200, overflowY: 'auto' }}>
            <table className="data-table">
              <thead>
                <tr>
                  <th>Time</th>
                  <th>Dir</th>
                  <th>Entry</th>
                  <th>Exit</th>
                  <th>PnL</th>
                  <th>Rsn</th>
                </tr>
              </thead>
              <tbody>
                {results.trade_log.slice(-15).reverse().map((t, i) => {
                  const dateStr = t.timestamp && t.timestamp !== 'end' ? String(t.timestamp).substring(5, 16) : 'EOD';
                  return (
                  <tr key={i}>
                    <td className="text-muted" style={{ fontSize: 11 }}>{dateStr}</td>
                    <td>
                      <span className={`signal-badge ${t.direction === 'LONG' ? 'buy' : 'sell'}`} style={{ padding: '2px 6px', fontSize: 10 }}>
                        {t.direction === 'LONG' ? 'BUY' : 'SELL'}
                      </span>
                    </td>
                    <td className="mono">{t.entry.toFixed(5)}</td>
                    <td className="mono">{t.exit.toFixed(5)}</td>
                    <td className="mono" style={{ color: t.pnl >= 0 ? 'var(--accent-green)' : 'var(--accent-red)', fontWeight: 600 }}>
                      {t.pnl >= 0 ? '+' : ''}{t.pnl.toFixed(2)}
                    </td>
                    <td>
                      <span style={{ fontSize: 10, padding: '2px 6px', borderRadius: 4, background: t.exit_reason === 'TP' ? 'var(--accent-green-dim)' : t.exit_reason === 'SL' ? 'var(--accent-red-dim)' : 'var(--bg-accent)', color: t.exit_reason === 'TP' ? 'var(--accent-green)' : t.exit_reason === 'SL' ? 'var(--accent-red)' : 'var(--text-muted)' }}>
                        {t.exit_reason}
                      </span>
                    </td>
                  </tr>
                )})}
              </tbody>
            </table>
          </div>
        </>
      )}
    </div>
  );
};
