import React from 'react';
import { Activity } from 'lucide-react';
import type { Indicators } from '../api';

interface Props { indicators: Partial<Indicators> | null; }

function getRSIColor(rsi: number) {
  if (rsi >= 70) return 'var(--accent-red)';
  if (rsi <= 30) return 'var(--accent-green)';
  return 'var(--accent-blue)';
}

function getRSILabel(rsi: number) {
  if (rsi >= 70) return 'Overbought';
  if (rsi <= 30) return 'Oversold';
  if (rsi >= 55) return 'Bullish';
  if (rsi <= 45) return 'Bearish';
  return 'Neutral';
}

function clamp(v: number, lo = 0, hi = 100) {
  return Math.max(lo, Math.min(hi, v));
}

interface GaugeRowProps {
  label: string;
  value: number;       // display value
  pct:   number;       // 0–100 for fill bar
  color: string;
  suffix?: string;
  tag?: string;
  tagColor?: string;
}

function GaugeRow({ label, value, pct, color, suffix = '', tag, tagColor }: GaugeRowProps) {
  return (
    <div className="indicator-row">
      <span className="indicator-label">{label}</span>
      <div className="indicator-track">
        <div
          className="indicator-fill"
          style={{ width: `${clamp(pct)}%`, background: `linear-gradient(90deg, ${color}66 0%, ${color} 100%)` }}
        />
      </div>
      <span className="indicator-value" style={{ color }}>
        {value.toFixed(2)}{suffix}
      </span>
      {tag && (
        <span style={{
          fontSize: 10, padding: '2px 7px', borderRadius: 12,
          background: `${tagColor ?? color}22`,
          color: tagColor ?? color,
          fontWeight: 700, letterSpacing: '0.04em', flexShrink: 0,
          border: `1px solid ${tagColor ?? color}44`,
        }}>
          {tag}
        </span>
      )}
    </div>
  );
}

export const IndicatorPanel: React.FC<Props> = ({ indicators: ind }) => {
  if (!ind) {
    return (
      <div className="glass-panel fade-in" style={{ padding: 20 }}>
        <div className="section-title" style={{ marginBottom: 16 }}>
          <Activity size={15} color="var(--accent-gold)" /> Technical Indicators
        </div>
        <div style={{ color: 'var(--text-muted)', fontSize: 13, textAlign: 'center', padding: '20px 0' }}>
          Awaiting data…
        </div>
      </div>
    );
  }

  const rsi     = ind.rsi      ?? 50;
  const macdH   = ind.macd_hist ?? 0;
  const bbPct   = (ind.bb_pct  ?? 0.5) * 100;
  const atr     = ind.atr_norm ?? 0;
  const roc     = ind.roc_10   ?? 0;
  const willR   = ind.williams_r ?? -50;
  const sma20   = ind.sma20_dist ?? 0;
  const sma50   = ind.sma50_dist ?? 0;

  const macdColor  = macdH >= 0 ? 'var(--accent-green)' : 'var(--accent-red)';
  const macdPct    = clamp(50 + Math.abs(macdH) * 200);
  const rocColor   = roc >= 0 ? 'var(--accent-green)' : 'var(--accent-red)';
  const sma20Color = sma20 >= 0 ? 'var(--accent-green)' : 'var(--accent-red)';
  const sma50Color = sma50 >= 0 ? 'var(--accent-green)' : 'var(--accent-red)';
  const willColor  = willR > -20 ? 'var(--accent-red)' : willR < -80 ? 'var(--accent-green)' : 'var(--accent-blue)';

  return (
    <div className="glass-panel fade-in" style={{ padding: 20 }}>
      <div className="section-header" style={{ marginBottom: 16 }}>
        <div className="section-title">
          <Activity size={15} color="var(--accent-gold)" />
          Technical Indicators
        </div>
      </div>

      {/* ── RSI ── */}
      <div style={{ marginBottom: 16 }}>
        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'flex-end', marginBottom: 6 }}>
          <span style={{ fontSize: 11, fontWeight: 700, textTransform: 'uppercase', letterSpacing: '0.06em', color: 'var(--text-muted)' }}>
            RSI (14)
          </span>
          <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
            <span style={{ fontFamily: 'JetBrains Mono, monospace', fontSize: 20, fontWeight: 800, color: getRSIColor(rsi) }}>
              {rsi.toFixed(1)}
            </span>
            <span style={{ fontSize: 11, padding: '2px 8px', borderRadius: 12, background: `${getRSIColor(rsi)}22`, color: getRSIColor(rsi), fontWeight: 700, border: `1px solid ${getRSIColor(rsi)}44` }}>
              {getRSILabel(rsi)}
            </span>
          </div>
        </div>
        {/* RSI bar with 30/70 zone markers */}
        <div style={{ position: 'relative', height: 10, background: 'var(--bg-accent)', borderRadius: 5, overflow: 'hidden' }}>
          <div style={{ position: 'absolute', left: '30%', top: 0, bottom: 0, width: '40%', background: 'rgba(59,130,246,0.08)' }} />
          <div style={{ width: `${clamp(rsi)}%`, height: '100%', borderRadius: 5, background: `linear-gradient(90deg, ${getRSIColor(rsi)}66 0%, ${getRSIColor(rsi)} 100%)`, transition: 'width 0.6s cubic-bezier(0.4,0,0.2,1)' }} />
        </div>
        <div style={{ display: 'flex', justifyContent: 'space-between', fontSize: 10, color: 'var(--text-muted)', marginTop: 3 }}>
          <span>0 Oversold</span>
          <span>30</span>
          <span>70</span>
          <span>Overbought 100</span>
        </div>
      </div>

      <div className="divider" />

      {/* ── Other indicators ── */}
      <div style={{ display: 'flex', flexDirection: 'column' }}>
        <GaugeRow
          label="MACD Hist"
          value={macdH}
          pct={macdPct}
          color={macdColor}
          tag={macdH >= 0 ? 'Bullish' : 'Bearish'}
          tagColor={macdColor}
        />
        <GaugeRow
          label="BB %B"
          value={bbPct}
          pct={clamp(bbPct)}
          color={bbPct > 80 ? 'var(--accent-red)' : bbPct < 20 ? 'var(--accent-green)' : 'var(--accent-blue)'}
          suffix="%"
          tag={bbPct > 80 ? 'Near Top' : bbPct < 20 ? 'Near Bot' : 'Mid Range'}
        />
        <GaugeRow
          label="Williams %R"
          value={willR}
          pct={clamp(100 + willR)}
          color={willColor}
          tag={willR > -20 ? 'Overbought' : willR < -80 ? 'Oversold' : 'Neutral'}
          tagColor={willColor}
        />
        <GaugeRow
          label="ROC (10)"
          value={roc}
          pct={clamp(50 + roc * 5)}
          color={rocColor}
          suffix="%"
        />
        <GaugeRow
          label="SMA 20 Gap"
          value={sma20}
          pct={clamp(50 + sma20 * 50)}
          color={sma20Color}
          suffix="%"
          tag={sma20 >= 0 ? '▲ Above' : '▼ Below'}
          tagColor={sma20Color}
        />
        <GaugeRow
          label="SMA 50 Gap"
          value={sma50}
          pct={clamp(50 + sma50 * 50)}
          color={sma50Color}
          suffix="%"
          tag={sma50 >= 0 ? '▲ Above' : '▼ Below'}
          tagColor={sma50Color}
        />
        <GaugeRow
          label="ATR (vol)"
          value={atr}
          pct={clamp(atr * 5000)}
          color={atr > 20 ? 'var(--accent-red)' : atr > 10 ? 'var(--accent-gold)' : 'var(--accent-green)'}
          tag={atr > 20 ? 'High Vol' : atr > 10 ? 'Med Vol' : 'Low Vol'}
        />
      </div>
    </div>
  );
};
