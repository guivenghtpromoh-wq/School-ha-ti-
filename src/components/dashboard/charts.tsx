import React, { useMemo, useState } from 'react';

/* -------------------------------------------------------------------------- */
/*  School Haïti — primitives de tableau de bord                               */
/*  Langage visuel « registre » : filets fins, chiffres tabulaires, angles     */
/*  quasi droits, aucune ombre ni icône décorative. Tout est en SVG / CSS et   */
/*  alimenté uniquement par les valeurs renvoyées par l’API.                   */
/* -------------------------------------------------------------------------- */

export const INK = '#17251D';
export const MUTED = '#5F6B64';
export const LINE = '#DCE3DE';
export const BRAND = '#087C4B';
export const BRAND_DEEP = '#0B3D2E';
export const GOLD = '#C9A13B';
export const YELLOW = '#F2C94C';
export const ALERT = '#C2410C';
export const DANGER = '#B42318';

export const PALETTE = ['#087C4B', '#C9A13B', '#0B3D2E', '#7FC8A0', '#F2C94C', '#A8B5AD', '#3E9B6F', '#5F6B64'];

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

const pct = (part: number, total: number) => (total > 0 ? Math.round((part / total) * 100) : 0);

/* ------------------------------- Conteneurs ------------------------------- */

export const Panel: React.FC<{
  title: string;
  subtitle?: string;
  action?: React.ReactNode;
  className?: string;
  flush?: boolean;
  children: React.ReactNode;
}> = ({ title, subtitle, action, className = '', flush = false, children }) => (
  <section className={'sh-panel flex min-w-0 flex-col ' + className}>
    <header className="sh-panel-head">
      <h3 className="sh-panel-title">
        {title}
        {subtitle && <span className="sh-panel-sub">{subtitle}</span>}
      </h3>
      {action}
    </header>
    <div className={'min-w-0 flex-1 ' + (flush ? '' : 'px-4 pb-4 pt-3 sm:px-5')}>{children}</div>
  </section>
);

export const EmptyChart: React.FC<{ label?: string }> = ({ label = 'Rien d’enregistré pour l’instant.' }) => (
  <p className="py-6 text-[13px] text-[#8A958F]">{label}</p>
);

export const LinkAction: React.FC<{ onClick: () => void; children: React.ReactNode }> = ({ onClick, children }) => (
  <button type="button" onClick={onClick} className="sh-link shrink-0">{children}</button>
);

/* ------------------------------ Indicateurs ------------------------------- */

export type KpiTone = 'emerald' | 'blue' | 'amber' | 'violet' | 'rose' | 'sky' | 'slate';
const TONE_TEXT: Record<KpiTone, string> = {
  emerald: BRAND, blue: BRAND_DEEP, amber: '#8A6A12', violet: BRAND_DEEP, rose: DANGER, sky: BRAND, slate: MUTED,
};

/**
 * Cellule d’indicateur d’un « bandeau-registre » : libellé, chiffre, contexte.
 * Les props `icon` et `index` sont acceptées pour compatibilité mais ne sont
 * volontairement pas dessinées : le chiffre suffit.
 */
export const KpiCard: React.FC<{
  label: string;
  value: React.ReactNode;
  hint?: string;
  icon?: React.ElementType;
  tone?: KpiTone;
  badge?: { text: string; tone?: KpiTone };
  spark?: number[];
  onClick?: () => void;
  index?: number;
}> = ({ label, value, hint, tone = 'emerald', badge, spark, onClick }) => {
  const Comp: any = onClick ? 'button' : 'div';
  return (
    <Comp type={onClick ? 'button' : undefined} onClick={onClick} className={'sh-kpi ' + (onClick ? 'sh-kpi-link' : '')}>
      <span className="sh-kpi-label">{label}</span>
      <span className="flex items-end justify-between gap-3">
        <span className="sh-kpi-value">{value}</span>
        {spark && spark.length > 1 && <span className="hidden shrink-0 sm:block"><Sparkline values={spark} color={tone === 'rose' ? DANGER : BRAND} /></span>}
      </span>
      <span className="sh-kpi-hint">
        {badge && <b style={{ color: TONE_TEXT[badge.tone || tone] }}>{badge.text}</b>}
        {badge && hint ? ' — ' : ''}
        {hint}
      </span>
    </Comp>
  );
};

/** Mini-histogramme : une barre par mois, la dernière accentuée. */
export const Sparkline: React.FC<{ values: number[]; color?: string; width?: number; height?: number }> = ({ values, color = BRAND, width = 64, height = 24 }) => {
  const max = Math.max(1, ...values);
  const gap = 2, bw = (width - gap * (values.length - 1)) / values.length;
  return (
    <svg width={width} height={height} viewBox={`0 0 ${width} ${height}`} className="shrink-0" aria-hidden>
      {values.map((v, i) => {
        const h = Math.max(1.5, (v / max) * height);
        return <rect key={i} x={i * (bw + gap)} y={height - h} width={bw} height={h} fill={i === values.length - 1 ? color : '#C9D3CC'} />;
      })}
    </svg>
  );
};

/* ------------------------------ Série mensuelle ----------------------------- */

export const AreaChart: React.FC<{
  data: Array<{ month: string; value: number }>;
  color?: string;
  valueFormatter?: (v: number) => string;
  height?: number;
  bars?: boolean;
}> = ({ data, color = BRAND, valueFormatter = formatCompact, height = 210, bars = false }) => {
  const [hover, setHover] = useState<number | null>(null);
  const W = 640, H = height, padL = 48, padR = 8, padT = 18, padB = 26;
  const max = Math.max(1, ...data.map((d) => d.value));
  const niceMax = useMemo(() => {
    const pow = Math.pow(10, Math.floor(Math.log10(max)));
    const step = max / pow <= 2 ? pow / 2 : pow;
    return Math.ceil(max / step) * step;
  }, [max]);
  const innerW = W - padL - padR, innerH = H - padT - padB;
  const slot = innerW / Math.max(1, data.length);
  const cx = (i: number) => padL + slot * i + slot / 2;
  const y = (v: number) => padT + innerH - (v / niceMax) * innerH;
  if (!data.length || data.every((d) => d.value === 0)) return <EmptyChart label="Aucun mouvement sur les six derniers mois." />;
  const ticks = [0, 0.5, 1].map((p) => p * niceMax);
  const last = data.length - 1;
  const focus = hover ?? last;
  const line = data.map((d, i) => `${i ? 'L' : 'M'}${cx(i).toFixed(1)} ${y(d.value).toFixed(1)}`).join(' ');
  return (
    <div className="w-full">
      <div className="mb-2 flex items-baseline gap-2">
        <strong className="text-[22px] font-semibold tabular-nums text-[#17251D]">{valueFormatter(data[focus].value)}</strong>
        <span className="text-[12px] text-[#5F6B64]">{monthLabel(data[focus].month)}{focus === last && hover === null ? ' (mois en cours)' : ''}</span>
      </div>
      <svg viewBox={`0 0 ${W} ${H}`} className="h-auto w-full" role="img" aria-label="Évolution mensuelle" onMouseLeave={() => setHover(null)}>
        {ticks.map((t) => (
          <g key={t}>
            <line x1={padL} x2={W - padR} y1={y(t)} y2={y(t)} stroke={t ? '#E7ECE8' : '#B9C4BD'} />
            <text x={padL - 8} y={y(t) + 4} textAnchor="end" fontSize="11" fill="#8A958F" style={{ fontVariantNumeric: 'tabular-nums' }}>{valueFormatter(t)}</text>
          </g>
        ))}
        {bars
          ? data.map((d, i) => {
              const bw = Math.min(34, slot * 0.5), bh = (d.value / niceMax) * innerH;
              return <rect key={d.month} x={cx(i) - bw / 2} y={padT + innerH - bh} width={bw} height={Math.max(0, bh)} fill={i === focus ? color : '#BFD9C9'} />;
            })
          : (
            <>
              <path d={line} fill="none" stroke={color} strokeWidth="2" strokeLinejoin="round" />
              {data.map((d, i) => <rect key={d.month} x={cx(i) - 1.5} y={y(d.value) - 1.5} width="3" height="3" fill={color} />)}
              <line x1={cx(focus)} x2={cx(focus)} y1={padT} y2={padT + innerH} stroke={color} strokeOpacity=".35" strokeDasharray="2 3" />
              <rect x={cx(focus) - 4} y={y(data[focus].value) - 4} width="8" height="8" fill="#fff" stroke={color} strokeWidth="2" />
            </>
          )}
        {data.map((d, i) => (
          <g key={'h' + d.month}>
            <rect x={padL + slot * i} y={padT} width={slot} height={innerH} fill="transparent" onMouseEnter={() => setHover(i)} />
            <text x={cx(i)} y={H - 7} textAnchor="middle" fontSize="11" fill={i === focus ? '#17251D' : '#8A958F'} fontWeight={i === focus ? 600 : 400}>{monthLabel(d.month)}</text>
          </g>
        ))}
      </svg>
    </div>
  );
};

/* --------------------------- Répartition (ex-anneau) ------------------------ */

export type Segment = { key: string; label: string; value: number; color?: string };

/**
 * Répartition présentée comme un relevé : total en tête, barre segmentée,
 * puis tableau libellé / effectif / part. Remplace l’ancien graphique en anneau.
 */
export const DonutChart: React.FC<{
  segments: Segment[];
  centerLabel?: string;
  centerValue?: React.ReactNode;
  size?: number;
  horizontal?: boolean;
}> = ({ segments, centerLabel = 'Total', centerValue }) => {
  const clean = segments.filter((s) => s.value > 0).map((s, i) => ({ ...s, color: s.color || PALETTE[i % PALETTE.length] }));
  const total = clean.reduce((sum, s) => sum + s.value, 0);
  if (!total) return <EmptyChart />;
  return (
    <div>
      <p className="flex items-baseline gap-2">
        <strong className="text-[22px] font-semibold tabular-nums text-[#17251D]">{centerValue ?? formatNumber(total)}</strong>
        <span className="text-[12px] text-[#5F6B64]">{centerLabel}</span>
      </p>
      <SegmentRule segments={clean} total={total} />
      <table className="sh-mini-table mt-3">
        <tbody>
          {clean.map((s) => (
            <tr key={s.key}>
              <td><span className="sh-swatch" style={{ background: s.color }} />{s.label}</td>
              <td className="num">{formatNumber(s.value)}</td>
              <td className="num muted">{pct(s.value, total)} %</td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
};

const SegmentRule: React.FC<{ segments: Required<Segment>[] | Segment[]; total: number }> = ({ segments, total }) => (
  <div className="mt-2 flex h-2.5 w-full gap-px bg-white" role="img" aria-label="Répartition">
    {segments.map((s) => <div key={s.key} title={`${s.label} : ${formatNumber(s.value)}`} style={{ width: `${(s.value / total) * 100}%`, background: s.color }} />)}
  </div>
);

/* ------------------------------ Liste de barres ----------------------------- */

export const BarList: React.FC<{
  items: Array<{ label: string; value: number; max?: number; color?: string; suffix?: string }>;
  valueFormatter?: (v: number) => string;
  showCapacity?: boolean;
}> = ({ items, valueFormatter = (v) => formatNumber(v), showCapacity = false }) => {
  if (!items.length) return <EmptyChart />;
  const globalMax = Math.max(1, ...items.map((i) => (showCapacity ? Math.max(i.value, i.max || 0) : i.value)));
  return (
    <table className="sh-mini-table sh-bar-table">
      <tbody>
        {items.map((item, idx) => {
          const scale = showCapacity && item.max ? item.max : item.max && !showCapacity ? item.max : globalMax;
          const ratio = Math.min(100, (item.value / Math.max(1, scale)) * 100);
          const over = showCapacity && item.max ? item.value > item.max : false;
          const color = item.color || (over ? DANGER : ratio >= 95 ? GOLD : BRAND);
          return (
            <tr key={item.label + idx}>
              <td className="label" title={item.label}>{item.label}</td>
              <td className="bar">
                <span className="sh-bar-track">
                  <span style={{ width: `${ratio}%`, background: color }} />
                  {showCapacity && item.max ? <i style={{ left: '100%' }} /> : null}
                </span>
              </td>
              <td className="num">
                <b style={over ? { color: DANGER } : undefined}>{valueFormatter(item.value)}</b>
                {showCapacity && item.max ? <span className="muted"> / {formatNumber(item.max)}</span> : null}
                {item.suffix && <span className="muted">{item.suffix}</span>}
              </td>
            </tr>
          );
        })}
      </tbody>
    </table>
  );
};

/* ------------------------------ Barre segmentée ----------------------------- */

export const StackedBar: React.FC<{ segments: Segment[] }> = ({ segments }) => {
  const clean = segments.filter((s) => s.value > 0).map((s, i) => ({ ...s, color: s.color || PALETTE[i % PALETTE.length] }));
  const total = clean.reduce((sum, s) => sum + s.value, 0);
  if (!total) return <EmptyChart />;
  return (
    <div>
      <div className="grid grid-cols-2 divide-x divide-[#E7ECE8]">
        {clean.map((s, i) => (
          <div key={s.key} className={i ? 'pl-4' : 'pr-4'}>
            <p className="text-[12px] text-[#5F6B64]"><span className="sh-swatch" style={{ background: s.color }} />{s.label}</p>
            <p className="mt-0.5 text-[22px] font-semibold tabular-nums text-[#17251D]">{formatNumber(s.value)} <span className="text-[12px] font-normal text-[#8A958F]">{pct(s.value, total)} %</span></p>
          </div>
        ))}
      </div>
      <SegmentRule segments={clean} total={total} />
    </div>
  );
};

/* ------------------------------ Taux (ex-jauge) ----------------------------- */

export const Gauge: React.FC<{ value: number | null; label: string; caption?: string; color?: string; target?: number }> = ({ value, label, caption, color, target = 85 }) => {
  if (value === null || !Number.isFinite(value)) return <EmptyChart label="Pas encore assez de données pour calculer ce taux." />;
  const v = Math.max(0, Math.min(100, value));
  const c = color || (v >= target ? BRAND : v >= 60 ? GOLD : DANGER);
  return (
    <div>
      <p className="flex items-baseline gap-2">
        <strong className="text-[34px] font-semibold leading-none tabular-nums text-[#17251D]">{formatNumber(v, 1)} %</strong>
        <span className="text-[12px] text-[#5F6B64]">{label}</span>
      </p>
      <div className="relative mt-4 h-2.5 w-full bg-[#E7ECE8]">
        <div className="h-full" style={{ width: `${v}%`, background: c }} />
        <span className="absolute -top-1.5 h-[22px] w-px bg-[#17251D]" style={{ left: `${target}%` }} />
      </div>
      <div className="relative mt-1 h-4 text-[11px] text-[#8A958F]">
        <span className="absolute -translate-x-1/2 whitespace-nowrap" style={{ left: `${target}%` }}>objectif {target} %</span>
      </div>
      {caption && <p className="mt-3 text-[12px] text-[#5F6B64]">{caption}</p>}
    </div>
  );
};

/* ------------------------------ Étapes (entonnoir) -------------------------- */

export const Pipeline: React.FC<{ steps: Segment[] }> = ({ steps }) => {
  const max = Math.max(1, ...steps.map((s) => s.value));
  if (!steps.some((s) => s.value > 0)) return <EmptyChart />;
  return (
    <table className="sh-mini-table sh-bar-table">
      <tbody>
        {steps.map((s, i) => (
          <tr key={s.key}>
            <td className="label">{s.label}</td>
            <td className="bar"><span className="sh-bar-track"><span style={{ width: `${(s.value / max) * 100}%`, background: s.color || PALETTE[i % PALETTE.length] }} /></span></td>
            <td className="num"><b>{formatNumber(s.value)}</b></td>
          </tr>
        ))}
      </tbody>
    </table>
  );
};
