import { useEffect, useState } from 'react';
import { get, post } from '../lib/api';
import { useT } from '../i18n';
import { useCl } from '../context';
import { Sheet, Spinner, errorMessage } from '../ui/kit';

export function ReportSheet({ target, onClose }: { target: { targetType: string; targetId: string; evidence?: string }; onClose: () => void }) {
  const { t } = useT();
  const { toast } = useCl();
  const [reasons, setReasons] = useState<string[] | null>(null);
  const [reason, setReason] = useState('');
  const [details, setDetails] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');

  useEffect(() => { get('/reports/reasons').then((r) => setReasons(r.reasons)).catch(() => setReasons([])); }, []);

  const submit = async () => {
    if (!reason) return;
    setBusy(true); setError('');
    try {
      const r = await post('/reports', { targetType: target.targetType, targetId: target.targetId, reason, details, evidence: target.evidence || '' });
      toast(r.duplicate ? t('report.duplicate') : t('report.sent'));
      onClose();
    } catch (err) { setError(errorMessage(err, t)); } finally { setBusy(false); }
  };

  return (
    <Sheet title={`${t('report.title')} · ${t(`report.t.${target.targetType}`)}`} onClose={onClose}>
      {!reasons ? <Spinner /> : (
        <div className="cl-col">
          <fieldset style={{ border: 0, padding: 0, margin: 0 }}>
            <legend className="cl-label" style={{ marginBottom: 6 }}>{t('report.reason')}</legend>
            {reasons.map((r) => (
              <label key={r} className="cl-switch-row" style={{ cursor: 'pointer' }}>
                <input type="radio" name="reason" value={r} checked={reason === r} onChange={() => setReason(r)} style={{ width: 20, minHeight: 0 }} />
                <span>{t(`report.r.${r}`)}</span>
              </label>
            ))}
          </fieldset>
          {target.evidence && <div className="cl-info-box">{t('chat.reportHint')}</div>}
          <div className="cl-field">
            <label htmlFor="report-details">{t('report.details')}</label>
            <textarea id="report-details" rows={3} maxLength={1000} value={details} onChange={(e) => setDetails(e.target.value)} />
          </div>
          {error && <div className="cl-error-box" role="alert">{error}</div>}
          <button className="cl-btn cl-btn-primary cl-btn-block" disabled={!reason || busy} onClick={submit}>{busy ? t('app.loading') : t('report.send')}</button>
        </div>
      )}
    </Sheet>
  );
}
