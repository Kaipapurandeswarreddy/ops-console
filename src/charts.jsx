import React, { useId } from 'react';
import { hue } from './data.js';

const W = 640, H = 220, PAD = { t: 16, r: 12, b: 28, l: 40 };

function smoothPath(pts) {
  if (pts.length < 2) return '';
  let d = `M ${pts[0][0]} ${pts[0][1]}`;
  for (let i = 0; i < pts.length - 1; i++) {
    const p0 = pts[i - 1] || pts[i], p1 = pts[i], p2 = pts[i + 1], p3 = pts[i + 2] || p2;
    const c1x = p1[0] + (p2[0] - p0[0]) / 6, c1y = p1[1] + (p2[1] - p0[1]) / 6;
    const c2x = p2[0] - (p3[0] - p1[0]) / 6, c2y = p2[1] - (p3[1] - p1[1]) / 6;
    d += ` C ${c1x} ${c1y}, ${c2x} ${c2y}, ${p2[0]} ${p2[1]}`;
  }
  return d;
}

export function Sparkline({ data, color = hue(0), width = 120, height = 36, fill = true }) {
  const id = useId();
  const vals = data.map((d) => (typeof d === 'number' ? d : d.value));
  const max = Math.max(...vals), min = Math.min(...vals);
  const span = max - min || 1;
  const pts = vals.map((v, i) => [(i / (vals.length - 1)) * width, height - 4 - ((v - min) / span) * (height - 8)]);
  const line = smoothPath(pts);
  const area = `${line} L ${width} ${height} L 0 ${height} Z`;
  return (
    <svg className="lg-spark" viewBox={`0 0 ${width} ${height}`} width={width} height={height} preserveAspectRatio="none" aria-hidden="true">
      <defs>
        <linearGradient id={`sp-${id}`} x1="0" y1="0" x2="0" y2="1">
          <stop offset="0%" stopColor={color} stopOpacity="0.35" />
          <stop offset="100%" stopColor={color} stopOpacity="0" />
        </linearGradient>
      </defs>
      {fill && <path d={area} fill={`url(#sp-${id})`} className="lg-fade-in" />}
      <path d={line} fill="none" stroke={color} strokeWidth="2" vectorEffect="non-scaling-stroke" strokeLinecap="round" pathLength={1} className="lg-draw" />
    </svg>
  );
}

export function AreaChart({ data, color = hue(0), compare, height = 240, valueFmt = (v) => v }) {
  const id = useId();
  const vals = data.map((d) => d.value);
  const max = Math.max(1, ...vals, ...(compare ? compare.map((d) => d.value) : [])) * 1.12;
  const iw = W - PAD.l - PAD.r, ih = height - PAD.t - PAD.b;
  const x = (i) => PAD.l + (i / (data.length - 1)) * iw;
  const y = (v) => PAD.t + ih - (v / max) * ih;
  const pts = data.map((d, i) => [x(i), y(d.value)]);
  const line = smoothPath(pts);
  const area = `${line} L ${x(data.length - 1)} ${PAD.t + ih} L ${x(0)} ${PAD.t + ih} Z`;
  const cpts = compare ? compare.map((d, i) => [x(i), y(d.value)]) : null;
  const ticks = 4;
  return (
    <svg viewBox={`0 0 ${W} ${height}`} width="100%" height={height} role="img" aria-label="Area chart" style={{ display: 'block' }}>
      <defs>
        <linearGradient id={`ar-${id}`} x1="0" y1="0" x2="0" y2="1">
          <stop offset="0%" stopColor={color} stopOpacity="0.42" />
          <stop offset="100%" stopColor={color} stopOpacity="0.02" />
        </linearGradient>
      </defs>
      {Array.from({ length: ticks + 1 }, (_, i) => {
        const gy = PAD.t + (i / ticks) * ih;
        const val = Math.round(max * (1 - i / ticks));
        return (
          <g key={i}>
            <line className="lg-chart-grid" x1={PAD.l} y1={gy} x2={W - PAD.r} y2={gy} strokeDasharray={i === ticks ? '0' : '3 5'} />
            <text x={PAD.l - 8} y={gy + 4} textAnchor="end" fontSize="11" fill="var(--color-text-secondary)">{valueFmt(val)}</text>
          </g>
        );
      })}
      {cpts && <path d={smoothPath(cpts)} fill="none" stroke="var(--color-text-disabled)" strokeWidth="1.6" strokeDasharray="5 5" vectorEffect="non-scaling-stroke" className="lg-fade-in" />}
      <path d={area} fill={`url(#ar-${id})`} className="lg-fade-in" style={{ animationDelay: 'calc(0.25s * var(--lg-motion))' }} />
      <path d={line} fill="none" stroke={color} strokeWidth="2.6" vectorEffect="non-scaling-stroke" strokeLinecap="round" pathLength={1} className="lg-draw" />
      {pts.map((p, i) => (
        <circle key={i} cx={p[0]} cy={p[1]} r="3" fill={color} opacity={i === pts.length - 1 ? 1 : 0}>
          <title>{`${data[i].label}: ${valueFmt(data[i].value)}`}</title>
        </circle>
      ))}
      {data.map((d, i) => (
        (i % Math.ceil(data.length / 7) === 0 || i === data.length - 1) ? (
          <text key={i} x={x(i)} y={height - 8} textAnchor="middle" fontSize="11" fill="var(--color-text-secondary)">{d.label}</text>
        ) : null
      ))}
      <circle cx={pts[pts.length - 1][0]} cy={pts[pts.length - 1][1]} r="4.5" fill={color} stroke="var(--color-background-card)" strokeWidth="2" className="lg-pop-in" style={{ animationDelay: 'calc(0.75s * var(--lg-motion))' }} />
    </svg>
  );
}

export function BarChart({ data, height = 240, colors, valueFmt = (v) => v, horizontal = false }) {
  const id = useId();
  const max = Math.max(1, ...data.map((d) => d.value)) * 1.12;
  if (horizontal) {
    const rowH = 34, labelW = 130, iw = W - labelW - 50;
    const h = data.length * rowH + 10;
    return (
      <svg viewBox={`0 0 ${W} ${h}`} width="100%" height={h} role="img" aria-label="Bar chart" style={{ display: 'block' }}>
        {data.map((d, i) => {
          const bw = (d.value / max) * iw;
          const c = colors ? colors[i % colors.length] : hue(i);
          return (
            <g key={i}>
              <text x={labelW - 10} y={i * rowH + 22} textAnchor="end" fontSize="12.5" fill="var(--color-text-primary)">{d.label}</text>
              <rect x={labelW} y={i * rowH + 8} width={iw} height={18} rx="9" fill="var(--color-background-muted)" />
              <rect x={labelW} y={i * rowH + 8} width={bw} height={18} rx="9" fill={c} className="lg-bar-x" style={{ animationDelay: `calc(${i * 0.05}s * var(--lg-motion))` }}>
                <title>{`${d.label}: ${valueFmt(d.value)}`}</title>
              </rect>
              <text x={labelW + bw + 8} y={i * rowH + 22} fontSize="12" fontWeight="600" fill="var(--color-text-secondary)">{valueFmt(d.value)}</text>
            </g>
          );
        })}
      </svg>
    );
  }
  const iw = W - PAD.l - PAD.r, ih = height - PAD.t - PAD.b;
  const bw = (iw / data.length) * 0.62;
  const gap = (iw / data.length);
  return (
    <svg viewBox={`0 0 ${W} ${height}`} width="100%" height={height} role="img" aria-label="Bar chart" style={{ display: 'block' }}>
      <defs>
        {data.map((d, i) => (
          <linearGradient key={i} id={`bar-${id}-${i}`} x1="0" y1="0" x2="0" y2="1">
            <stop offset="0%" stopColor={colors ? colors[i % colors.length] : hue(i)} stopOpacity="1" />
            <stop offset="100%" stopColor={colors ? colors[i % colors.length] : hue(i)} stopOpacity="0.45" />
          </linearGradient>
        ))}
      </defs>
      {[0, 1, 2, 3, 4].map((i) => {
        const gy = PAD.t + (i / 4) * ih;
        return <line key={i} className="lg-chart-grid" x1={PAD.l} y1={gy} x2={W - PAD.r} y2={gy} strokeDasharray={i === 4 ? '0' : '3 5'} />;
      })}
      {data.map((d, i) => {
        const bh = (d.value / max) * ih;
        const bx = PAD.l + i * gap + (gap - bw) / 2;
        const by = PAD.t + ih - bh;
        return (
          <g key={i}>
            <rect x={bx} y={by} width={bw} height={bh} rx={Math.min(bw / 2, 8)} fill={`url(#bar-${id}-${i})`} className="lg-bar" style={{ animationDelay: `calc(${i * 0.04}s * var(--lg-motion))` }}>
              <title>{`${d.label}: ${valueFmt(d.value)}`}</title>
            </rect>
            {(data.length <= 12 || i % 2 === 0) && <text x={bx + bw / 2} y={height - 8} textAnchor="middle" fontSize="10.5" fill="var(--color-text-secondary)">{d.label}</text>}
          </g>
        );
      })}
    </svg>
  );
}

export function Donut({ data, size = 200, thickness = 26, centerLabel, centerValue, colors }) {
  const total = data.reduce((s, d) => s + d.value, 0) || 1;
  const r = (size - thickness) / 2 - 4;
  const cx = size / 2, cy = size / 2;
  const circ = 2 * Math.PI * r;
  const gap = 0.028;
  let acc = 0;
  return (
    <svg viewBox={`0 0 ${size} ${size}`} width={size} height={size} role="img" aria-label="Donut chart" style={{ display: 'block' }}>
      <circle cx={cx} cy={cy} r={r} fill="none" stroke="var(--color-background-muted)" strokeWidth={thickness} />
      <g className="lg-donut-in">
        {data.map((d, i) => {
          const frac = d.value / total;
          const len = d.value > 0 ? Math.max(frac - gap, 0.004) * circ : 0;
          const off = acc * circ;
          acc += frac;
          const c = colors ? colors[i % colors.length] : hue(i);
          return (
            <circle key={i} cx={cx} cy={cy} r={r} fill="none" stroke={c} strokeWidth={thickness}
              strokeDasharray={`${len} ${circ - len}`} strokeDashoffset={-off}
              strokeLinecap="round" transform={`rotate(-90 ${cx} ${cy})`}>
              <title>{`${d.label}: ${d.value} (${Math.round(frac * 100)}%)`}</title>
            </circle>
          );
        })}
      </g>
      {centerValue != null && <text x={cx} y={cy - 2} textAnchor="middle" fontSize="26" fontWeight="700" fill="var(--color-text-primary)" className="lg-fade-in" style={{ animationDelay: 'calc(0.35s * var(--lg-motion))' }}>{centerValue}</text>}
      {centerLabel && <text x={cx} y={cy + 18} textAnchor="middle" fontSize="11.5" fill="var(--color-text-secondary)" className="lg-fade-in" style={{ animationDelay: 'calc(0.45s * var(--lg-motion))' }}>{centerLabel}</text>}
    </svg>
  );
}

export function ChartLegend({ data, colors }) {
  const total = data.reduce((s, d) => s + d.value, 0) || 1;
  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
      {data.map((d, i) => (
        <div key={i} style={{ display: 'flex', alignItems: 'center', gap: 8, fontSize: 13 }}>
          <span style={{ width: 10, height: 10, borderRadius: 3, background: colors ? colors[i % colors.length] : hue(i), flexShrink: 0 }} />
          <span style={{ color: 'var(--color-text-primary)', flex: 1 }}>{d.label}</span>
          <span className="lg-tnum" style={{ color: 'var(--color-text-secondary)', fontWeight: 600 }}>{Math.round((d.value / total) * 100)}%</span>
        </div>
      ))}
    </div>
  );
}