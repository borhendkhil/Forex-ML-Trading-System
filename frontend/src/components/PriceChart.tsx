import React, { useEffect, useRef } from 'react';
import { createChart, CrosshairMode, type IChartApi, type ISeriesApi } from 'lightweight-charts';
import type { CandleBar } from '../api';

interface Props { data: CandleBar[]; }

export const PriceChart: React.FC<Props> = ({ data }) => {
  const containerRef = useRef<HTMLDivElement>(null);
  const chartRef     = useRef<IChartApi | null>(null);
  const candleRef    = useRef<ISeriesApi<'Candlestick'> | null>(null);
  const volumeRef    = useRef<ISeriesApi<'Histogram'> | null>(null);

  useEffect(() => {
    if (!containerRef.current) return;

    chartRef.current = createChart(containerRef.current, {
      layout: {
        background: { color: 'transparent' },
        textColor:  '#7b8db0',
        fontFamily: "'JetBrains Mono', monospace",
        fontSize:   11,
      },
      grid: {
        vertLines: { color: 'rgba(59, 130, 246, 0.06)' },
        horzLines: { color: 'rgba(59, 130, 246, 0.06)' },
      },
      crosshair: {
        mode: CrosshairMode.Normal,
        vertLine:  { color: 'rgba(59, 130, 246, 0.4)', width: 1, style: 3 },
        horzLine:  { color: 'rgba(59, 130, 246, 0.4)', width: 1, style: 3 },
      },
      rightPriceScale: {
        borderColor:    'rgba(59, 130, 246, 0.12)',
        scaleMargins:   { top: 0.05, bottom: 0.25 },
      },
      timeScale: {
        borderColor:    'rgba(59, 130, 246, 0.12)',
        timeVisible:    true,
        secondsVisible: false,
      },
      width:  containerRef.current.clientWidth,
      height: 340,
    });

    candleRef.current = chartRef.current.addCandlestickSeries({
      upColor:          '#10b981',
      downColor:        '#ef4444',
      borderUpColor:    '#10b981',
      borderDownColor:  '#ef4444',
      wickUpColor:      '#10b981',
      wickDownColor:    '#ef4444',
      priceFormat: {
        type: 'price',
        precision: 5,
        minMove: 0.00001,
      },
    });

    volumeRef.current = chartRef.current.addHistogramSeries({
      color:      'rgba(59, 130, 246, 0.3)',
      priceFormat: { type: 'volume' },
      priceScaleId: 'volume',
    });

    chartRef.current.priceScale('volume').applyOptions({
      scaleMargins: { top: 0.8, bottom: 0 },
    });

    const ro = new ResizeObserver(() => {
      if (chartRef.current && containerRef.current) {
        chartRef.current.applyOptions({ width: containerRef.current.clientWidth });
      }
    });
    ro.observe(containerRef.current);

    return () => {
      ro.disconnect();
      chartRef.current?.remove();
    };
  }, []);

  const firstCandleTime = useRef<number | null>(null);

  useEffect(() => {
    if (!candleRef.current || !volumeRef.current || data.length === 0) return;

    // De-duplicate by time
    const seen = new Set<number>();
    const candles = data
      .filter(d => { const ok = d.time && !seen.has(d.time); if (ok) seen.add(d.time); return ok; })
      .sort((a, b) => a.time - b.time)
      .map(d => ({ time: d.time as any, open: d.open, high: d.high, low: d.low, close: d.close }));

    const volumes = data
      .filter(d => d.time)
      .sort((a, b) => a.time - b.time)
      .map(d => ({
        time:  d.time as any,
        value: d.volume,
        color: d.close >= d.open ? 'rgba(16,185,129,0.25)' : 'rgba(239,68,68,0.25)',
      }));

    candleRef.current.setData(candles);
    volumeRef.current.setData(volumes);
    
    const currentFirstTime = candles.length > 0 ? candles[0].time : null;
    if (currentFirstTime !== firstCandleTime.current) {
      chartRef.current?.timeScale().fitContent();
      firstCandleTime.current = currentFirstTime;
    }
  }, [data]);

  if (!data || data.length === 0) {
    return (
      <div style={{ height: 340, display: 'flex', alignItems: 'center', justifyContent: 'center', flexDirection: 'column', gap: 12, color: 'var(--text-muted)' }}>
        <div className="spinner" />
        <span style={{ fontSize: 13 }}>Loading chart data…</span>
      </div>
    );
  }

  return <div ref={containerRef} style={{ width: '100%', height: 340 }} />;
};
