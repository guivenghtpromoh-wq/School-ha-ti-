import React, { useId, useMemo, useState } from 'react';
import { motion, useReducedMotion } from 'motion/react';
import { ArrowUpRight, Inbox } from 'lucide-react';

/* -------------------------------------------------------------------------- */
/*  School Haïti Pro — dashboard primitives & SVG charts                       */
/*  No chart dependency: every visual is plain SVG driven by real API values.  */
/* -------------------------------------------------------------------------- */

export const PALETTE = ['#059669', '#2563EB', '#F59E0B', '#8B5CF6', '#EF4444', '#0EA5E9', '#EC4899', '#64748B'];

const MONTHS_FR = ['janv.', 'févr.', 'mars', 'avr.', 'mai', 'juin', 'juil.', 'août', 'sept.', 'oct.', 'nov.', 'déc.'];
export const monthLabel = (key: string) => {
  const [, m] = key.split('-');
  return MONTHS_FR[Math.max(0, Math.min(11, Number(m) - 1))] || key;
};

export const formatNumber = (value: number, digits = 0) =>
  Number.isFinite(value) ? value.toLocaleString('fr-FR', { maximumFractionDigits: digits, minimumFractionDigits: 0 }) : '—';

export const formatCompact = (value: number) => {
  if (!Number.isFinite(value)) return '—';
  const abs = Math.abs(value);
  if (abs >= 1_000_000) return (value / 1_000_000).toLocaleString('fr-FR', { maximumFractionDigits: 1 }) + ' M';
  if (abs >= 10_000) return (value / 1_000).toLocaleString('fr-FR', { maximumFractionDigits: 1 }) + ' k';
  return formatNumber(value);
};

/* ------------------------------- Containers ------------------------------- */

export const Panel: React.FC<{
  title: string;
  subtitle?: string;
  action?: React.ReactNode;
  className?: string;
  children: React.ReactNode;
}> = ({ title, subtitle, action, className = '', children }) => (
  <article className={'sh-card flex min-w-0 flex-col p-5 ' + className}>
    <header className="mb-4 flex items-start justify-between gap-3">
      <div className="min-w-0">
        <h3 className="text-[15px] font-bold text-[#0F172A]">{title}</h3>
        {subtitle && <p className="mt-0.5 text-xs text-[#64748B]">{subtitle}</p>}
      </div>
      {action}
    </header>
    <div className="min-w-0 flex-1">{children}</div>
  </article>
);

export const EmptyChart: React.FC<{ label?: string }> = ({ label = 'Aucune donnée enregistrée pour le moment.' }) => (
  <div className="flex h-full min-h-[160px] flex-col items-center justify-center rounded-xl border border-dashed border-[#E2E8F0] bg-[#F8FAFC] px-4 text-center">
    <Inbox className="h-6 w-6 text-[#94A3B8]" strokeWidth={1.6} />
    <p className="mt-2 text-xs text-[#64748B]">{label}</p>
  </div>
);

export const LinkAction: React.FC<{ onClick: () => void; children: React.ReactNode }> = ({ onClick, children }) => (
  <button type="button" onClick={onClick} className="inline-flex shrink-0 items-center gap-1 rounded-lg px-2 py-1 text-xs font-semibold text-[#047857] hover:bg-[#ECFDF5]">
    {children} <ArrowUpRight className="h-3.5 w-3.5" />
  </button>
);

/* -------------------------------- KPI card -------------------------------- */

export type KpiTone = 'emerald' | 'blue' | 'amber' | 'violet' | 'rose' | 'sky' | 'slate';
const TONES: Record<KpiTone, { fg: string; bg: string }> = {
  emerald: { fg: '#047857', bg: '#ECFDF5' },
  blue: { fg: '#1D4ED8', bg: '#EFF6FF' },
  amber: { fg: '#B45309', bg: '#FFFBEB' },
  violet: { fg: '#6D28D9', bg: '#F5F3FF' },
  rose: { fg: '#BE123C', bg: '#FFF1F2' },
  sky: { fg: '#0369A1', bg: '#F0F9FF' },
  slate: { fg: '#334155', bg: '#F1F5F9' },
};

export const KpiCard: React.FC<{
  label: string;
  value: React.ReactNode;
  hint?: string;
  icon: React.ElementType;
  tone?: KpiTone;
  badge?: { text: string; tone?: KpiTone };
  spark?: number[];
  onClick?: () => void;
  index?: number;
}> = ({ label, value, hint, icon: Icon, tone = 'emerald', badge, spark, onClick, index = 0 }) => {
  const reduce = useReducedMotion();
  const t = TONES[tone];
  const Comp: any = onClick ? motion.button : motion.div;
  return (
    <Comp
      type={onClick ? 'button' : undefined}
      onClick={onClick}
      initial={reduce ? false : { opacity: 0, y: 12 }}
      animate={{ opacity: 1, y: 0 }}
      transition={{ duration: 0.35, delay: index * 0.05 }}
      className={'sh-card group relative flex min-w-0 flex-col overflow-hidden p-4 text-left sm:p-5 ' + (onClick ? 'sh-card-hover cursor-pointer focus-visible:ring-2 focus-visible:ring-[#059669]' : '')}
    >
      <div className="flex items-start justify-between gap-3">
        <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl" style={{ background: t.bg, color: t.fg }}>
          <Icon className="h-5 w-5" strokeWidth={1.9} />
        </span>
        {badge && (
          <span className="rounded-full px-2 py-0.5 text-[10.5px] font-bold" style={{ background: TONES[badge.tone || tone].bg, color: TONES[badge.tone || tone].fg }}>
            {badge.text}
          </span>
        )}
      </div>
      <p className="mt-4 text-[12px] font-medium text-[#64748B]">{label}</p>
      <div className="mt-1 flex items-end justify-between gap-2">
        <p className="sh-display truncate text-[26px] font-extrabold leading-none tracking-tight text-[#0F172A] tabular-nums">{value}</p>
        {spark && spark.length > 1 && <Sparkline values={spark} color={t.fg} />}
      </div>
      {hint && <p className="mt-2 truncate text-[11.5px] text-[#94A3B8]">{hint}</p>}
      {onClick && <ArrowUpRight className="absolute right-4 top-[62px] h-4 w-4 text-[#CBD5E1] opacity-0 transition group-hover:opacity-100" />}
    </Comp>
  );
};

export const Sparkline: React.FC<{ values: number[]; color?: string; width?: number; height?: number }> = ({ values, color = '#059669', width = 84, height = 30 }) => {
  const id = useId().replace(/:/g, '');
  const max = Math.max(1, ...values), min = Math.min(0, ...values);
  const pts = values.map((v, i) => [(i / (values.length - 1)) * width, height - 2 - ((v - min) / (max - min || 1)) * (height - 4)]);
  const d = pts.map((p, i) => (i ? 'L' : 'M') + p[0].toFixed(1) + ' ' + p[1].toFixed(1)).join(' ');
  return (
    <svg width={width} height={height} viewBox={`0 0 ${width} ${height}`} className="shrink-0" aria-hidden>
      <defs><linearGradient id={'sp' + id} x1="0" x2="0" y1="0" y2="1"><stop offset="0" stopColor={color} stopOpacity=".25" /><stop offset="1" stopColor={color} stopOpacity="0" /></linearGradient></defs>
      <path d={`${d} L${width} ${height} L0 ${height} Z`} fill={`url(#sp${id})`} />
      <path d={d} fill="none" stroke={color} strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" />
    </svg>
  );
};

/* ------------------------------- Area chart ------------------------------- */

export const AreaChart: React.FC<{
  data: Array<{ month: string; value: number }>;
  color?: string;
  valueFormatter?: (v: number) => string;
  height?: number;
  bars?: boolean;
}> = ({ data, color = '#059669', valueFormatter = formatCompact, height = 220, bars = false }) => {
  const id = useId().replace(/:/g, '');
  const reduce = useReducedMotion();
  const [hover, setHover] = useState<number | null>(null);
  const W = 640, H = height, padL = 44, padR = 12, padT = 14, padB = 28;
  const max = Math.max(1, ...data.map((d) => d.value));
  const niceMax = useMemo(() => {
    const pow = Math.pow(10, Math.floor(Math.log10(max)));
    return Math.ceil(max / pow) * pow;
  }, [max]);
  const innerW = W - padL - padR, innerH = H - padT - padB;
  const x = (i: number) => padL + (data.length <= 1 ? innerW / 2 : (i / (data.length - 1)) * innerW);
  const y = (v: number) => padT + innerH - (v / niceMax) * innerH;
  const line = data.map((d, i) => `${i ? 'L' : 'M'}${x(i).toFixed(1)} ${y(d.value).toFixed(1)}`).join(' ');
  const area = `${line} L${x(data.length - 1)} ${padT + innerH} L${x(0)} ${padT + innerH} Z`;
  const ticks = [0, 0.25, 0.5, 0.75, 1].map((p) => p * niceMax);
  const slot = innerW / Math.max(1, data.length);
  if (!data.length || data.every((d) => d.value === 0)) return <EmptyChart label="Aucun mouvement enregistré sur la période." />;
  return (
    <div className="relative w-full">
      <svg viewBox={`0 0 ${W} ${H}`} className="h-auto w-full overflow-visible" role="img" aria-label="Évolution mensuelle" onMouseLeave={() => setHover(null)}>
        <defs>
          <linearGradient id={'ar' + id} x1="0" x2="0" y1="0" y2="1"><stop offset="0" stopColor={color} stopOpacity=".22" /><stop offset="1" stopColor={color} stopOpacity="0" /></linearGradient>
        </defs>
        {ticks.map((t) => (
          <g key={t}>
            <line x1={padL} x2={W - padR} y1={y(t)} y2={y(t)} stroke="#EEF2F6" strokeDasharray={t ? '4 4' : undefined} />
            <text x={padL - 8} y={y(t) + 4} textAnchor="end" fontSize="11" fill="#94A3B8">{valueFormatter(t)}</text>
          </g>
        ))}
        {bars ? (
          data.map((d, i) => {
            const bw = Math.min(38, slot * 0.55), bx = padL + slot * i + (slot - bw) / 2, bh = (d.value / niceMax) * innerH;
            return (
              <motion.rect key={d.month} x={bx} width={bw} rx={6} fill={hover === i ? color : color + 'CC'}
                initial={reduce ? false : { y: padT + innerH, height: 0 }} animate={{ y: padT + innerH - bh, height: bh }} transition={{ duration: 0.6, delay: i * 0.05 }}
                onMouseEnter={() => setHover(i)} />
            );
          })
        ) : (
          <>
            <motion.path d={area} fill={`url(#ar${id})`} initial={reduce ? false : { opacity: 0 }} animate={{ opacity: 1 }} transition={{ duration: 0.8 }} />
            <motion.path d={line} fill="none" stroke={color} strokeWidth="2.5" strokeLinecap="round" strokeLinejoin="round"
              initial={reduce ? false : { pathLength: 0 }} animate={{ pathLength: 1 }} transition={{ duration: 1, ease: 'easeOut' }} />
            {data.map((d, i) => (
              <g key={d.month}>
                <rect x={x(i) - innerW / data.length / 2} y={padT} width={innerW / data.length} height={innerH} fill="transparent" onMouseEnter={() => setHover(i)} />
                <circle cx={x(i)} cy={y(d.value)} r={hover === i ? 5 : 3.2} fill="#fff" stroke={color} strokeWidth="2.2" />
              </g>
            ))}
            {hover !== null && <line x1={x(hover)} x2={x(hover)} y1={padT} y2={padT + innerH} stroke={color} strokeOpacity=".25" />}
          </>
        )}
        {data.map((d, i) => (
          <text key={d.month} x={bars ? padL + slot * i + slot / 2 : x(i)} y={H - 8} textAnchor="middle" fontSize="11" fill={hover === i ? '#0F172A' : '#94A3B8'} fontWeight={hover === i ? 700 : 500}>{monthLabel(d.month)}</text>
        ))}
      </svg>
      {hover !== null && data[hover] && (
        <div className="pointer-events-none absolute top-1 rounded-lg bg-[#0F172A] px-2.5 py-1.5 text-[11px] font-semibold text-white shadow-lg"
          style={{ left: `clamp(0px, calc(${((bars ? padL + slot * hover + slot / 2 : x(hover)) / W) * 100}% - 48px), calc(100% - 110px))` }}>
          {monthLabel(data[hover].month)} · {valueFormatter(data[hover].value)}
        </div>
      )}
    </div>
  );
};

/* ------------------------------- Donut chart ------------------------------ */

export type Segment = { key: string; label: string; value: number; color?: string };

export const DonutChart: React.FC<{
  segments: Segment[];
  centerLabel?: string;
  centerValue?: React.ReactNode;
  size?: number;
  horizontal?: boolean;
}> = ({ segments, centerLabel = 'Total', centerValue, size = 156, horizontal = false }) => {
  const reduce = useReducedMotion();
  const [active, setActive] = useState<string | null>(null);
  const clean = segments.filter((s) => s.value > 0).map((s, i) => ({ ...s, color: s.color || PALETTE[i % PALETTE.length] }));
  const total = clean.reduce((sum, s) => sum + s.value, 0);
  if (!total) return <EmptyChart />;
  const R = 52, C = 2 * Math.PI * R;
  let acc = 0;
  const activeSeg = clean.find((s) => s.key === active);
  return (
    <div className={horizontal ? "flex flex-col items-center gap-5 sm:flex-row sm:items-center" : "flex flex-col items-center gap-4"}>
      <div className="relative shrink-0" style={{ width: size, height: size }}>
        <svg viewBox="0 0 140 140" className="h-full w-full -rotate-90" role="img" aria-label="Répartition">
          <circle cx="70" cy="70" r={R} fill="none" stroke="#F1F5F9" strokeWidth="16" />
          {clean.map((s, i) => {
            const len = (s.value / total) * C;
            const gap = clean.length > 1 ? Math.min(2.5, len * 0.25) : 0;
            const el = (
              <motion.circle key={s.key} cx="70" cy="70" r={R} fill="none" stroke={s.color} strokeWidth={active === s.key ? 20 : 16}
                strokeDasharray={`${Math.max(0, len - gap)} ${C}`} strokeDashoffset={-acc} strokeLinecap="butt"
                initial={reduce ? false : { opacity: 0 }} animate={{ opacity: active && active !== s.key ? 0.35 : 1 }} transition={{ duration: 0.4, delay: i * 0.06 }}
                onMouseEnter={() => setActive(s.key)} onMouseLeave={() => setActive(null)} className="cursor-pointer transition-[stroke-width]" />
            );
            acc += len;
            return el;
          })}
        </svg>
        <div className="pointer-events-none absolute inset-0 flex flex-col items-center justify-center text-center">
          <strong className="sh-display text-[22px] font-extrabold leading-none text-[#0F172A] tabular-nums">
            {activeSeg ? `${Math.round((activeSeg.value / total) * 100)}%` : centerValue ?? formatNumber(total)}
          </strong>
          <span className="mt-1 max-w-[90px] truncate text-[10.5px] font-semibold text-[#64748B]">{activeSeg ? activeSeg.label : centerLabel}</span>
        </div>
      </div>
      <ul className="w-full min-w-0 space-y-1.5">
        {clean.map((s) => (
          <li key={s.key}>
            <button type="button" onMouseEnter={() => setActive(s.key)} onMouseLeave={() => setActive(null)} onFocus={() => setActive(s.key)} onBlur={() => setActive(null)}
              className={'flex w-full items-center gap-2.5 rounded-lg px-2 py-1.5 text-left text-xs transition ' + (active === s.key ? 'bg-[#F1F5F9]' : '')}>
              <span className="h-2.5 w-2.5 shrink-0 rounded-full" style={{ background: s.color }} />
              <span className="min-w-0 flex-1 truncate text-[#334155]">{s.label}</span>
              <strong className="tabular-nums text-[#0F172A]">{formatNumber(s.value)}</strong>
              <span className="w-9 text-right tabular-nums text-[#94A3B8]">{Math.round((s.value / total) * 100)}%</span>
            </button>
          </li>
        ))}
      </ul>
    </div>
  );
};

/* -------------------------------- Bar list -------------------------------- */

export const BarList: React.FC<{
  items: Array<{ label: string; value: number; max?: number; color?: string; suffix?: string }>;
  valueFormatter?: (v: number) => string;
  showCapacity?: boolean;
}> = ({ items, valueFormatter = (v) => formatNumber(v), showCapacity = false }) => {
  const reduce = useReducedMotion();
  if (!items.length) return <EmptyChart />;
  const globalMax = Math.max(1, ...items.map((i) => (showCapacity ? Math.max(i.value, i.max || 0) : i.value)));
  return (
    <ul className="space-y-3.5">
      {items.map((item, idx) => {
        const scale = showCapacity && item.max ? item.max : globalMax;
        const pct = Math.min(100, (item.value / Math.max(1, scale)) * 100);
        const over = showCapacity && item.max ? item.value > item.max : false;
        const color = item.color || (over ? '#EF4444' : pct > 90 ? '#F59E0B' : '#059669');
        return (
          <li key={item.label + idx}>
            <div className="mb-1.5 flex items-center justify-between gap-3 text-xs">
              <span className="min-w-0 truncate font-medium text-[#334155]">{item.label}</span>
              <span className="shrink-0 tabular-nums text-[#64748B]">
                <strong className="text-[#0F172A]">{valueFormatter(item.value)}</strong>
                {showCapacity && item.max ? <> / {formatNumber(item.max)}</> : null}
                {item.suffix}
              </span>
            </div>
            <div className="h-2 overflow-hidden rounded-full bg-[#F1F5F9]">
              <motion.div className="h-full rounded-full" style={{ background: color }} initial={reduce ? false : { width: 0 }} animate={{ width: `${pct}%` }} transition={{ duration: 0.8, delay: idx * 0.05, ease: 'easeOut' }} />
            </div>
          </li>
        );
      })}
    </ul>
  );
};

/* ------------------------------ Stacked bar ------------------------------- */

export const StackedBar: React.FC<{ segments: Segment[] }> = ({ segments }) => {
  const clean = segments.filter((s) => s.value > 0).map((s, i) => ({ ...s, color: s.color || PALETTE[i % PALETTE.length] }));
  const total = clean.reduce((sum, s) => sum + s.value, 0);
  if (!total) return <EmptyChart />;
  return (
    <div>
      <div className="flex h-3 w-full overflow-hidden rounded-full bg-[#F1F5F9]">
        {clean.map((s) => <div key={s.key} title={`${s.label} : ${s.value}`} style={{ width: `${(s.value / total) * 100}%`, background: s.color }} className="h-full first:rounded-l-full last:rounded-r-full" />)}
      </div>
      <div className="mt-4 grid grid-cols-2 gap-3">
        {clean.map((s) => (
          <div key={s.key} className="rounded-xl border border-[#EEF2F6] bg-[#F8FAFC] px-3 py-2.5">
            <div className="flex items-center gap-2 text-[11px] font-medium text-[#64748B]"><span className="h-2 w-2 rounded-full" style={{ background: s.color }} />{s.label}</div>
            <p className="mt-1 text-lg font-bold tabular-nums text-[#0F172A]">{formatNumber(s.value)} <span className="text-xs font-medium text-[#94A3B8]">{Math.round((s.value / total) * 100)}%</span></p>
          </div>
        ))}
      </div>
    </div>
  );
};

/* ---------------------------------- Gauge --------------------------------- */

export const Gauge: React.FC<{ value: number | null; label: string; caption?: string; color?: string }> = ({ value, label, caption, color }) => {
  const reduce = useReducedMotion();
  if (value === null || !Number.isFinite(value)) return <EmptyChart label="Pas encore assez de données pour calculer ce taux." />;
  const v = Math.max(0, Math.min(100, value));
  const c = color || (v >= 85 ? '#059669' : v >= 65 ? '#F59E0B' : '#EF4444');
  const R = 70, L = Math.PI * R;
  return (
    <div className="flex flex-col items-center">
      <svg viewBox="0 0 180 104" className="w-full max-w-[240px]" role="img" aria-label={`${label} ${Math.round(v)}%`}>
        <path d="M20 94 A70 70 0 0 1 160 94" fill="none" stroke="#F1F5F9" strokeWidth="14" strokeLinecap="round" />
        <motion.path d="M20 94 A70 70 0 0 1 160 94" fill="none" stroke={c} strokeWidth="14" strokeLinecap="round" strokeDasharray={L}
          initial={reduce ? false : { strokeDashoffset: L }} animate={{ strokeDashoffset: L * (1 - v / 100) }} transition={{ duration: 1.1, ease: 'easeOut' }} />
        <text x="90" y="80" textAnchor="middle" fontSize="28" fontWeight="800" fill="#0F172A" fontFamily="Plus Jakarta Sans, Inter, sans-serif">{formatNumber(v, 1)}%</text>
      </svg>
      <p className="-mt-1 text-xs font-semibold text-[#334155]">{label}</p>
      {caption && <p className="mt-1 text-center text-[11px] text-[#94A3B8]">{caption}</p>}
    </div>
  );
};

/* --------------------------------- Pipeline -------------------------------- */

export const Pipeline: React.FC<{ steps: Segment[] }> = ({ steps }) => {
  const max = Math.max(1, ...steps.map((s) => s.value));
  if (!steps.some((s) => s.value > 0)) return <EmptyChart />;
  return (
    <ol className="space-y-2">
      {steps.map((s, i) => (
        <li key={s.key} className="flex items-center gap-3">
          <span className="w-28 shrink-0 truncate text-xs font-medium text-[#334155]">{s.label}</span>
          <div className="relative h-8 flex-1 overflow-hidden rounded-lg bg-[#F8FAFC]">
            <div className="flex h-full items-center rounded-lg px-2.5 text-[11px] font-bold text-white" style={{ width: `${Math.max(8, (s.value / max) * 100)}%`, background: s.color || PALETTE[i % PALETTE.length] }}>{formatNumber(s.value)}</div>
          </div>
        </li>
      ))}
    </ol>
  );
};
