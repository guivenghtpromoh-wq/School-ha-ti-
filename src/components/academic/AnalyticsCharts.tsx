import React from 'react';
import './analytics-charts.css';

export type AttendanceTrendPoint = {
  period: string;
  present: number;
  absent: number;
  late: number;
  excused: number;
};

export type GradeTrendPoint = {
  period: string;
  assessmentsCount: number;
  gradedCount: number;
  averagePercentage: number;
};

type Props = {
  attendance: AttendanceTrendPoint[];
  grades: GradeTrendPoint[];
  totals: { present: number; absent: number; late: number; excused: number };
  language: 'fr' | 'ht';
};

const COLORS = {
  present: '#27B765',
  absent: '#E35D5B',
  late: '#F2B84B',
  excused: '#7C8DA6',
  grades: '#4C91E8',
  grid: 'var(--sh-border, #29342D)',
  text: 'var(--sh-muted, #A4B0A7)',
};

const formatPeriod = (value: string, language: 'fr' | 'ht') => {
  const date = new Date(value + 'T12:00:00Z');
  return new Intl.DateTimeFormat(language === 'ht' ? 'ht-HT' : 'fr-FR', {
    day: '2-digit', month: 'short',
  }).format(date);
};

const tickIndexes = (length: number) => {
  if (length <= 5) return Array.from({ length }, (_, index) => index);
  return Array.from(new Set([0, Math.round((length - 1) / 3), Math.round((length - 1) * 2 / 3), length - 1]));
};

const EmptyChart = ({ language }: { language: 'fr' | 'ht' }) => (
  <div className="flex min-h-40 items-center justify-center text-sm text-[var(--sh-muted)]">
    {language === 'ht' ? 'Pa gen done pou peryòd sa a.' : 'Aucune donnée pour cette période.'}
  </div>
);

const Legend = ({ items }: { items: Array<{ label: string; color: string }> }) => (
  <ul className="flex flex-wrap gap-x-4 gap-y-2 text-xs text-[var(--sh-muted)]">
    {items.map((item) => (
      <li key={item.label} className="inline-flex items-center gap-2">
        <span aria-hidden="true" className="h-2.5 w-2.5 rounded-sm" style={{ backgroundColor: item.color }} />
        {item.label}
      </li>
    ))}
  </ul>
);

const ChartPanel: React.FC<{ title: string; description: string; children: React.ReactNode }> = ({ title, description, children }) => (
  <section className="min-w-0 rounded-xl border border-[var(--sh-border)] bg-[var(--sh-surface)] p-4">
    <div className="mb-3">
      <h3 className="font-semibold text-[var(--sh-text)]">{title}</h3>
      <p className="mt-1 text-xs text-[var(--sh-muted)]">{description}</p>
    </div>
    {children}
  </section>
);

const AttendanceTrendChart: React.FC<{ data: AttendanceTrendPoint[]; language: 'fr' | 'ht' }> = ({ data, language }) => {
  const labels = tickIndexes(data.length);
  const max = Math.max(1, ...data.map((point) => point.present + point.absent + point.late + point.excused));
  const chartHeight = 172;
  const baseY = 190;
  const topY = 12;
  const step = data.length ? 600 / data.length : 0;
  const barWidth = Math.max(3, Math.min(22, step * 0.58));
  const series = [
    { key: 'present' as const, color: COLORS.present },
    { key: 'absent' as const, color: COLORS.absent },
    { key: 'late' as const, color: COLORS.late },
    { key: 'excused' as const, color: COLORS.excused },
  ];
  return (
    <ChartPanel
      title={language === 'ht' ? 'Tandans prezans' : 'Évolution des présences'}
      description={language === 'ht' ? 'Kantite prezans pa semèn, selon done anrejistre yo.' : 'Nombre de présences par semaine, selon les feuilles enregistrées.'}
    >
      {!data.length ? <EmptyChart language={language} /> : (
        <>
          <div className="overflow-hidden">
            <svg viewBox="0 0 640 232" role="img" aria-label={language === 'ht' ? 'Grafik prezans pa semèn' : 'Graphique des présences par semaine'} className="sh-analytics-svg w-full">
              {[0, 0.25, 0.5, 0.75, 1].map((ratio) => {
                const y = baseY - ratio * chartHeight;
                return <g key={ratio}>
                  <line x1="34" x2="624" y1={y} y2={y} stroke={COLORS.grid} strokeDasharray="3 5" />
                  <text x="27" y={y + 4} textAnchor="end" fill={COLORS.text} fontSize="10">{Math.round(max * ratio)}</text>
                </g>;
              })}
              {data.map((point, index) => {
                const x = 42 + index * step + (step - barWidth) / 2;
                let y = baseY;
                return <g key={point.period}>
                  {series.map((item, seriesIndex) => {
                    const value = point[item.key];
                    const height = value / max * chartHeight;
                    y -= height;
                    return <rect
                      key={item.key}
                      className="sh-chart-bar"
                      style={{ animationDelay: (index * 12 + seriesIndex * 35) + 'ms' }}
                      x={x} y={y} width={barWidth} height={Math.max(0, height)}
                      rx="2" fill={item.color}
                    />;
                  })}
                </g>;
              })}
              {labels.map((index) => {
                const x = 42 + index * step + step / 2;
                return <text key={index} x={x} y="211" textAnchor="middle" fill={COLORS.text} fontSize="10">{formatPeriod(data[index].period, language)}</text>;
              })}
            </svg>
          </div>
          <table className="sr-only">
            <caption>{language === 'ht' ? 'Done detaye prezans pa semèn' : 'Données détaillées des présences par semaine'}</caption>
            <thead><tr>
              <th>{language === 'ht' ? 'Semèn' : 'Semaine'}</th>
              <th>{language === 'ht' ? 'Prezans' : 'Présents'}</th>
              <th>{language === 'ht' ? 'Absans' : 'Absents'}</th>
              <th>{language === 'ht' ? 'Reta' : 'Retards'}</th>
              <th>{language === 'ht' ? 'Eskize' : 'Excusés'}</th>
            </tr></thead>
            <tbody>{data.map((point) => <tr key={point.period}>
              <th>{formatPeriod(point.period, language)}</th>
              <td>{point.present}</td><td>{point.absent}</td><td>{point.late}</td><td>{point.excused}</td>
            </tr>)}</tbody>
          </table>
          <Legend items={[
            { label: language === 'ht' ? 'Prezans' : 'Présents', color: COLORS.present },
            { label: language === 'ht' ? 'Absans' : 'Absents', color: COLORS.absent },
            { label: language === 'ht' ? 'Reta' : 'Retards', color: COLORS.late },
            { label: language === 'ht' ? 'Eskize' : 'Excusés', color: COLORS.excused },
          ]} />
        </>
      )}
    </ChartPanel>
  );
};

const GradeTrendChart: React.FC<{ data: GradeTrendPoint[]; language: 'fr' | 'ht' }> = ({ data, language }) => {
  const labels = tickIndexes(data.length);
  const points = data.map((item, index) => ({
    x: data.length <= 1 ? 320 : 42 + index * (580 / (data.length - 1)),
    y: 180 - Math.max(0, Math.min(100, item.averagePercentage)) * 1.55,
  }));
  const path = points.map((point, index) => (index ? 'L' : 'M') + point.x + ' ' + point.y).join(' ');
  return (
    <ChartPanel
      title={language === 'ht' ? 'Evolisyon rezilta yo' : 'Évolution des résultats'}
      description={language === 'ht' ? 'Mwayèn nòt evalyasyon pibliye yo, pa semèn.' : 'Moyenne des notes des évaluations publiées, par semaine.'}
    >
      {!data.length ? <EmptyChart language={language} /> : (
        <>
          <div className="overflow-hidden">
            <svg viewBox="0 0 640 232" role="img" aria-label={language === 'ht' ? 'Mwayèn nòt pa semèn' : 'Moyenne des notes par semaine'} className="sh-analytics-svg w-full">
              {[0, 25, 50, 75, 100].map((value) => {
                const y = 180 - value * 1.55;
                return <g key={value}>
                  <line x1="34" x2="624" y1={y} y2={y} stroke={COLORS.grid} strokeDasharray="3 5" />
                  <text x="27" y={y + 4} textAnchor="end" fill={COLORS.text} fontSize="10">{value}%</text>
                </g>;
              })}
              {points.length > 1 && <path d={path} pathLength="1000" fill="none" stroke={COLORS.grades} strokeWidth="3" strokeLinecap="round" strokeLinejoin="round" className="sh-chart-line" />}
              {points.map((point, index) => <circle key={data[index].period} cx={point.x} cy={point.y} r="4" fill={COLORS.grades} stroke="var(--sh-surface, #121A15)" strokeWidth="2">
                <title>{formatPeriod(data[index].period, language)} : {data[index].averagePercentage.toFixed(1)}%</title>
              </circle>)}
              {labels.map((index) => <text key={index} x={points[index].x} y="211" textAnchor="middle" fill={COLORS.text} fontSize="10">{formatPeriod(data[index].period, language)}</text>)}
            </svg>
          </div>
          <table className="sr-only">
            <caption>{language === 'ht' ? 'Mwayèn nòt pa semèn' : 'Moyenne des notes par semaine'}</caption>
            <thead><tr>
              <th>{language === 'ht' ? 'Semèn' : 'Semaine'}</th>
              <th>{language === 'ht' ? 'Evalyasyon' : 'Évaluations'}</th>
              <th>{language === 'ht' ? 'Nòt' : 'Notes'}</th>
              <th>{language === 'ht' ? 'Mwayèn (%)' : 'Moyenne (%)'}</th>
            </tr></thead>
            <tbody>{data.map((point) => <tr key={point.period}>
              <th>{formatPeriod(point.period, language)}</th>
              <td>{point.assessmentsCount}</td><td>{point.gradedCount}</td><td>{point.averagePercentage.toFixed(1)}</td>
            </tr>)}</tbody>
          </table>
          <Legend items={[{ label: language === 'ht' ? 'Mwayèn nòt (%)' : 'Moyenne des notes (%)', color: COLORS.grades }]} />
        </>
      )}
    </ChartPanel>
  );
};

const AttendanceDistributionChart: React.FC<{ totals: Props['totals']; language: 'fr' | 'ht' }> = ({ totals, language }) => {
  const items = [
    { key: 'present' as const, label: language === 'ht' ? 'Prezans' : 'Présents', color: COLORS.present },
    { key: 'absent' as const, label: language === 'ht' ? 'Absans' : 'Absents', color: COLORS.absent },
    { key: 'late' as const, label: language === 'ht' ? 'Reta' : 'Retards', color: COLORS.late },
    { key: 'excused' as const, label: language === 'ht' ? 'Eskize' : 'Excusés', color: COLORS.excused },
  ];
  const total = items.reduce((sum, item) => sum + totals[item.key], 0);
  let offset = 0;
  return (
    <ChartPanel
      title={language === 'ht' ? 'Repartisyon prezans' : 'Répartition des présences'}
      description={language === 'ht' ? 'Distribisyon estati prezans sou peryòd la.' : 'Répartition des statuts de présence sur la période.'}
    >
      {!total ? <EmptyChart language={language} /> : (
        <div className="flex flex-col items-center gap-4 sm:flex-row sm:justify-center">
          <svg viewBox="0 0 180 180" role="img" aria-label={language === 'ht' ? 'Repartisyon estati prezans' : 'Répartition des statuts de présence'} className="h-40 w-40 shrink-0">
            <circle cx="90" cy="90" r="64" fill="none" stroke={COLORS.grid} strokeWidth="18" />
            {items.map((item) => {
              const value = totals[item.key];
              const length = value / total * 402.12;
              const currentOffset = offset;
              offset += length;
              return value ? <circle
                key={item.key} cx="90" cy="90" r="64" fill="none" stroke={item.color}
                strokeWidth="18" strokeDasharray={length + ' ' + (402.12 - length)}
                strokeDashoffset={-currentOffset} transform="rotate(-90 90 90)"
                className="sh-chart-ring"
              /> : null;
            })}
            <text x="90" y="86" textAnchor="middle" fill="var(--sh-text, #F1F4F1)" fontSize="24" fontWeight="700">{total}</text>
            <text x="90" y="105" textAnchor="middle" fill={COLORS.text} fontSize="10">{language === 'ht' ? 'anrejistre' : 'enregistrements'}</text>
          </svg>
          <div className="w-full max-w-xs space-y-3">
            {items.map((item) => (
              <div key={item.key} className="flex items-center justify-between gap-3 text-sm">
                <span className="inline-flex items-center gap-2 text-[var(--sh-muted)]">
                  <span aria-hidden="true" className="h-2.5 w-2.5 rounded-sm" style={{ backgroundColor: item.color }} />
                  {item.label}
                </span>
                <strong className="tabular-nums text-[var(--sh-text)]">{totals[item.key]}</strong>
              </div>
            ))}
          </div>
        </div>
      )}
    </ChartPanel>
  );
};

const AnalyticsCharts: React.FC<Props> = ({ attendance, grades, totals, language }) => (
  <div className="grid min-w-0 gap-4 xl:grid-cols-2">
    <AttendanceTrendChart data={attendance} language={language} />
    <GradeTrendChart data={grades} language={language} />
    <div className="xl:col-span-2">
      <AttendanceDistributionChart totals={totals} language={language} />
    </div>
  </div>
);

export default AnalyticsCharts;
