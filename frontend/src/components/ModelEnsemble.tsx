import React from 'react';
import { Brain, CheckCircle, XCircle, Clock } from 'lucide-react';
import type { TradeSignal, ModelStatus } from '../api';

interface Props {
  signal:      TradeSignal | null;
  modelStatus: ModelStatus | null;
}

const MODEL_LABELS: Record<string, string> = {
  LR:       'Logistic Regression',
  RF:       'Random Forest',
  XGBoost:  'XGBoost',
  LightGBM: 'LightGBM',
};

const MODEL_COLORS: Record<string, string> = {
  LR:       '#8b5cf6',
  RF:       '#3b82f6',
  XGBoost:  '#f59e0b',
  LightGBM: '#10b981',
};

function VoteChip({ action }: { action: string }) {
  const cls =
    action === 'BUY'  ? 'buy'  :
    action === 'SELL' ? 'sell' : 'hold';
  return <span className={`signal-badge ${cls}`}>{action}</span>;
}

export const ModelEnsemble: React.FC<Props> = ({ signal, modelStatus }) => {
  const votes       = signal?.model_votes ?? {};
  const confidences = signal?.model_confidences ?? {};
  const isTrained   = modelStatus?.is_trained ?? false;

  // Tally votes for summary
  const tally = { BUY: 0, SELL: 0, HOLD: 0 };
  Object.values(votes).forEach(v => {
    if (v in tally) tally[v as keyof typeof tally]++;
  });
  const modelCount = Object.keys(MODEL_LABELS).length;

  return (
    <div className="glass-panel fade-in" style={{ padding: 20 }}>
      {/* Header */}
      <div className="section-header">
        <div className="section-title">
          <Brain size={15} color="var(--accent-purple)" />
          Model Ensemble
        </div>
        <div style={{ display: 'flex', alignItems: 'center', gap: 6, fontSize: 12 }}>
          <span className={`status-dot ${isTrained ? 'online' : 'warning'}`} />
          <span style={{ color: 'var(--text-muted)' }}>
            {isTrained ? `${Object.keys(votes).length}/${modelCount} active` : 'Training…'}
          </span>
        </div>
      </div>

      {/* Vote summary bar */}
      {isTrained && Object.keys(votes).length > 0 && (
        <div style={{ marginBottom: 16 }}>
          <div style={{ display: 'flex', gap: 4, height: 8, borderRadius: 4, overflow: 'hidden', marginBottom: 6 }}>
            {tally.BUY  > 0 && <div style={{ flex: tally.BUY,  background: 'var(--accent-green)', borderRadius: 4 }} />}
            {tally.HOLD > 0 && <div style={{ flex: tally.HOLD, background: 'var(--accent-gold)',  borderRadius: 4 }} />}
            {tally.SELL > 0 && <div style={{ flex: tally.SELL, background: 'var(--accent-red)',   borderRadius: 4 }} />}
          </div>
          <div style={{ display: 'flex', gap: 12, fontSize: 11, color: 'var(--text-muted)' }}>
            <span><span style={{ color: 'var(--accent-green)', fontWeight: 700 }}>{tally.BUY}</span> BUY</span>
            <span><span style={{ color: 'var(--accent-gold)',  fontWeight: 700 }}>{tally.HOLD}</span> HOLD</span>
            <span><span style={{ color: 'var(--accent-red)',   fontWeight: 700 }}>{tally.SELL}</span> SELL</span>
          </div>
        </div>
      )}

      {/* Individual model rows */}
      <div style={{ display: 'flex', flexDirection: 'column', gap: 6 }}>
        {Object.entries(MODEL_LABELS).map(([key, label]) => {
          const vote = votes[key];
          const conf = confidences[key];
          const isActive = vote !== undefined;
          const color    = MODEL_COLORS[key] ?? 'var(--accent-blue)';

          return (
            <div key={key} className="model-vote-row">
              {/* Color dot + name */}
              <div style={{ display: 'flex', alignItems: 'center', gap: 8, minWidth: 150 }}>
                <div style={{ width: 8, height: 8, borderRadius: '50%', background: color, boxShadow: `0 0 6px ${color}`, flexShrink: 0 }} />
                <span className="model-name" style={{ color: isActive ? 'var(--text-primary)' : 'var(--text-muted)' }}>
                  {label}
                </span>
              </div>

              {/* Confidence bar */}
              <div style={{ flex: 1 }}>
                {isActive ? (
                  <div className="confidence-bar-track">
                    <div
                      className="confidence-bar-fill"
                      style={{
                        width: `${Math.round((conf ?? 0) * 100)}%`,
                        background: `linear-gradient(90deg, ${color}88 0%, ${color} 100%)`,
                      }}
                    />
                  </div>
                ) : (
                  <div style={{ display: 'flex', alignItems: 'center', gap: 6, fontSize: 11, color: 'var(--text-muted)' }}>
                    <Clock size={11} /> Loading...
                  </div>
                )}
              </div>

              {/* Vote chip + confidence % */}
              <div style={{ display: 'flex', alignItems: 'center', gap: 8, minWidth: 90, justifyContent: 'flex-end' }}>
                {isActive ? (
                  <>
                    <span style={{ fontSize: 11, fontFamily: 'JetBrains Mono, monospace', color: 'var(--text-muted)' }}>
                      {Math.round((conf ?? 0) * 100)}%
                    </span>
                    <VoteChip action={vote} />
                  </>
                ) : (
                  <span style={{ fontSize: 11, color: 'var(--text-muted)' }}>—</span>
                )}
              </div>
            </div>
          );
        })}
      </div>

      {/* Ensemble result row */}
      {signal && signal.action && (
        <>
          <div className="divider" />
          <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', padding: '6px 14px', background: 'var(--bg-card)', borderRadius: 8, border: '1px solid var(--glass-border)' }}>
            <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
              <CheckCircle size={14} color="var(--accent-blue)" />
              <span style={{ fontSize: 12, fontWeight: 700, color: 'var(--accent-blue)', textTransform: 'uppercase', letterSpacing: '0.06em' }}>Ensemble Result</span>
            </div>
            <div style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
              <span style={{ fontFamily: 'JetBrains Mono, monospace', fontSize: 12, color: 'var(--text-muted)' }}>
                {Math.round(signal.confidence * 100)}% conf.
              </span>
              <VoteChip action={signal.action} />
            </div>
          </div>
        </>
      )}

      {/* Not trained warning */}
      {!isTrained && (
        <div style={{ marginTop: 12, padding: '10px 14px', background: 'var(--accent-gold-dim)', border: '1px solid rgba(245,158,11,0.25)', borderRadius: 8, fontSize: 12, color: 'var(--accent-gold)', display: 'flex', gap: 8 }}>
          <Clock size={14} style={{ flexShrink: 0, marginTop: 1 }} />
          Models are training in the background on EUR/USD and USD/JPY historical data. This takes 1–3 minutes on first run.
        </div>
      )}
    </div>
  );
};
