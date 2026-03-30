import React from 'react';
import { TrendingUp, TrendingDown, Minus, Shield, Target, AlertTriangle, Info } from 'lucide-react';
import type { TradeSignal } from '../api';

interface Props {
  signal: TradeSignal | null;
  loading?: boolean;
}

function ConfidenceRing({ value, action }: { value: number; action: string }) {
  const size = 88;
  const r = 36;
  const circ = 2 * Math.PI * r;
  const filled = circ * value;
  const color =
    action === 'BUY'  ? 'var(--accent-green)' :
    action === 'SELL' ? 'var(--accent-red)'   : 'var(--accent-gold)';

  return (
    <div style={{ position: 'relative', width: size, height: size, flexShrink: 0 }}>
      <svg width={size} height={size} style={{ transform: 'rotate(-90deg)' }}>
        <circle cx={size/2} cy={size/2} r={r} fill="none" stroke="var(--bg-accent)" strokeWidth={7} />
        <circle
          cx={size/2} cy={size/2} r={r}
          fill="none"
          stroke={color}
          strokeWidth={7}
          strokeDasharray={`${filled} ${circ - filled}`}
          strokeLinecap="round"
          style={{ filter: `drop-shadow(0 0 6px ${color})`, transition: 'stroke-dasharray 0.8s cubic-bezier(0.4,0,0.2,1)' }}
        />
      </svg>
      <div style={{
        position: 'absolute', inset: 0,
        display: 'flex', flexDirection: 'column', alignItems: 'center', justifyContent: 'center',
      }}>
        <span style={{ fontSize: 18, fontWeight: 800, color, fontFamily: 'JetBrains Mono, monospace', lineHeight: 1 }}>
          {Math.round(value * 100)}
        </span>
        <span style={{ fontSize: 9, color: 'var(--text-muted)', textTransform: 'uppercase', letterSpacing: '0.06em' }}>CONF%</span>
      </div>
    </div>
  );
}

export const ForexSignalCard: React.FC<Props> = ({ signal, loading }) => {
  if (loading && !signal) {
    return (
      <div className="glass-panel fade-in" style={{ padding: 24 }}>
        <div style={{ display: 'flex', alignItems: 'center', gap: 12, marginBottom: 20 }}>
          <div style={{ width: 88, height: 88, borderRadius: '50%', background: 'var(--bg-accent)', animation: 'subtlePulse 1.5s infinite' }} />
          <div style={{ flex: 1, display: 'flex', flexDirection: 'column', gap: 8 }}>
            <div style={{ height: 16, background: 'var(--bg-accent)', borderRadius: 6, width: '60%', animation: 'subtlePulse 1.5s infinite' }} />
            <div style={{ height: 12, background: 'var(--bg-accent)', borderRadius: 6, width: '40%', animation: 'subtlePulse 1.5s infinite' }} />
          </div>
        </div>
      </div>
    );
  }

  if (!signal) return null;

  const isBuy  = signal.action === 'BUY';
  const isSell = signal.action === 'SELL';
  const isHold = signal.action === 'HOLD';

  const actionColor =
    isBuy  ? 'var(--accent-green)' :
    isSell ? 'var(--accent-red)'   : 'var(--accent-gold)';

  const actionBg =
    isBuy  ? 'rgba(16,185,129,0.08)' :
    isSell ? 'rgba(239,68,68,0.08)'  : 'rgba(245,158,11,0.08)';

  const actionBorder =
    isBuy  ? 'rgba(16,185,129,0.25)' :
    isSell ? 'rgba(239,68,68,0.25)'  : 'rgba(245,158,11,0.25)';

  const ActionIcon  = isBuy ? TrendingUp : isSell ? TrendingDown : Minus;
  const riskClass   = (signal.risk_level ?? 'MEDIUM').toLowerCase() as 'low' | 'medium' | 'high';
  const priceFmt    = (v: number) => v > 10 ? v.toFixed(3) : v.toFixed(5);

  return (
    <div
      className="glass-panel fade-in"
      style={{
        padding: 20,
        border: `1px solid ${actionBorder}`,
        background: `linear-gradient(135deg, ${actionBg} 0%, var(--glass-bg) 100%)`,
        boxShadow: `0 0 32px ${isBuy ? 'rgba(16,185,129,0.10)' : isSell ? 'rgba(239,68,68,0.10)' : 'rgba(245,158,11,0.10)'}`,
      }}
    >
      {/* ── Header row ── */}
      <div style={{ display: 'flex', alignItems: 'center', gap: 16, marginBottom: 18 }}>
        <ConfidenceRing value={signal.confidence} action={signal.action} />

        <div style={{ flex: 1 }}>
          {/* Action badge */}
          <div style={{ display: 'flex', alignItems: 'center', gap: 8, marginBottom: 6 }}>
            <div
              style={{
                display: 'inline-flex', alignItems: 'center', gap: 6,
                background: actionBg, border: `1.5px solid ${actionBorder}`,
                borderRadius: 8, padding: '5px 14px',
                color: actionColor, fontWeight: 800, fontSize: 15,
                letterSpacing: '0.08em',
                boxShadow: `0 0 12px ${isBuy ? 'rgba(16,185,129,0.18)' : isSell ? 'rgba(239,68,68,0.18)' : 'none'}`,
              }}
            >
              <ActionIcon size={15} style={{ filter: `drop-shadow(0 0 4px ${actionColor})` }} />
              {signal.action}
            </div>
            <span className={`risk-badge ${riskClass}`}>
              <Shield size={10} /> {signal.risk_level}
            </span>
          </div>

          {/* Probability bar */}
          <div style={{ display: 'flex', gap: 4, alignItems: 'center', marginBottom: 4 }}>
            {(['SELL', 'HOLD', 'BUY'] as const).map(a => {
              const p = signal.direction_probability?.[a] ?? 0;
              const c = a === 'BUY' ? 'var(--accent-green)' : a === 'SELL' ? 'var(--accent-red)' : 'var(--accent-gold)';
              return (
                <div key={a} style={{ flex: p, height: 5, background: c, borderRadius: 3, transition: 'flex 0.6s cubic-bezier(0.4,0,0.2,1)', opacity: 0.6 + p * 0.4 }} title={`${a}: ${Math.round(p*100)}%`} />
              );
            })}
          </div>
          <div style={{ display: 'flex', justifyContent: 'space-between', fontSize: 11, color: 'var(--text-muted)' }}>
            <span>SELL {Math.round((signal.direction_probability?.SELL ?? 0) * 100)}%</span>
            <span>HOLD {Math.round((signal.direction_probability?.HOLD ?? 0) * 100)}%</span>
            <span>BUY {Math.round((signal.direction_probability?.BUY ?? 0) * 100)}%</span>
          </div>
        </div>
      </div>

      {/* ── Level grid ── */}
      <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr 1fr', gap: 8, marginBottom: 14 }}>
        {[
          { label: 'Entry', value: priceFmt(signal.entry_price ?? 0), color: 'var(--text-primary)', icon: <Target size={12}/> },
          { label: 'Stop Loss', value: priceFmt(signal.stop_loss ?? 0), color: 'var(--accent-red)', icon: <AlertTriangle size={12}/> },
          { label: 'Take Profit', value: priceFmt(signal.take_profit ?? 0), color: 'var(--accent-green)', icon: <TrendingUp size={12}/> },
        ].map(({ label, value, color, icon }) => (
          <div key={label} style={{
            background: 'var(--bg-card)',
            border: '1px solid var(--glass-border)',
            borderRadius: 8,
            padding: '10px 12px',
            textAlign: 'center',
          }}>
            <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'center', gap: 4, color: 'var(--text-muted)', marginBottom: 4, fontSize: 10, textTransform: 'uppercase', letterSpacing: '0.05em' }}>
              {React.cloneElement(icon, { color })}
              {label}
            </div>
            <div style={{ fontFamily: 'JetBrains Mono, monospace', fontWeight: 700, fontSize: 13, color }}>{value}</div>
          </div>
        ))}
      </div>

      {/* ── Risk-reward ── */}
      <div style={{ display: 'flex', justifyContent: 'space-between', fontSize: 12, marginBottom: 14 }}>
        <div style={{ color: 'var(--text-muted)' }}>
          R:R Ratio — <span style={{ color: 'var(--text-secondary)', fontWeight: 600 }}>1:{signal.risk_reward_ratio?.toFixed(1) ?? '2.0'}</span>
        </div>
        <div style={{ color: 'var(--text-muted)' }}>
          Expected Move — <span style={{ color: actionColor, fontWeight: 600 }}>{((signal.expected_move_pct ?? 0)).toFixed(3)}%</span>
        </div>
        <div style={{ color: 'var(--text-muted)' }}>
          Position — <span style={{ color: 'var(--text-secondary)', fontWeight: 600 }}>{signal.portfolio_percentage?.toFixed(1) ?? 0}% Portfolio</span>
        </div>
      </div>

      {/* ── Explanation ── */}
      <div className="explanation-box">
        <div style={{ display: 'flex', alignItems: 'center', gap: 6, marginBottom: 6, color: 'var(--accent-blue)', fontSize: 11, fontWeight: 700, textTransform: 'uppercase', letterSpacing: '0.05em' }}>
          <Info size={12} /> AI Analysis
        </div>
        {signal.explanation}
      </div>

      {/* ── Trade allowed warning ── */}
      {signal.trade_allowed && !signal.trade_allowed.allowed && (
        <div style={{ marginTop: 12, padding: '8px 12px', background: 'var(--accent-red-dim)', border: '1px solid rgba(239,68,68,0.3)', borderRadius: 8, fontSize: 12, color: 'var(--accent-red)', display: 'flex', alignItems: 'center', gap: 8 }}>
          <AlertTriangle size={14} />
          {signal.trade_allowed.reason}
        </div>
      )}
    </div>
  );
};
