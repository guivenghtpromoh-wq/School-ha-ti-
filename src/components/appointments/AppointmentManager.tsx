import React, { useCallback, useEffect, useState } from 'react';
import { apiFetch } from '../../api/client';
import { useAuth } from '../../context/AuthContext';
import { useLanguage } from '../../context/LanguageContext';
import { useToast } from '../../context/ToastContext';

type Slot = { id: string; staffUserId: string; staffName?: string; startsAt: string; endsAt: string };
type Appointment = {
  id: string; subject: string; message: string; status: string; responseNote: string;
  requesterUserId: string; requesterName?: string; studentId?: string | null;
  slotId: string; startsAt: string; endsAt: string; proposedStartsAt?: string | null; proposedEndsAt?: string | null; staffUserId: string;
};
type Child = { id: string; firstName: string; lastName: string; matricule: string };
type Staff = { id: string; fullName: string; role: string };
type Event = { id: string; eventType: string; note: string; actorName: string; createdAt: string };

const statusLabels: Record<string, { fr: string; ht: string }> = {
  PENDING: { fr: 'En attente', ht: 'Ap tann' },
  CONFIRMED: { fr: 'Confirmé', ht: 'Konfime' },
  DECLINED: { fr: 'Refusé', ht: 'Refize' },
  PROPOSED: { fr: 'Nouvel horaire proposé', ht: 'Nouvo lè pwopoze' },
  CANCELLED: { fr: 'Annulé', ht: 'Anile' },
  COMPLETED: { fr: 'Terminé', ht: 'Fini' },
};

function zonedLocalToIso(value: string, timeZone: string): string {
  const match = /^(\d{4})-(\d{2})-(\d{2})T(\d{2}):(\d{2})$/.exec(value);
  if (!match) throw new Error('Date et heure invalides.');
  const desired = Date.UTC(Number(match[1]), Number(match[2]) - 1, Number(match[3]), Number(match[4]), Number(match[5]));
  let guess = desired;
  const formatter = new Intl.DateTimeFormat('en-CA', {
    timeZone, year: 'numeric', month: '2-digit', day: '2-digit',
    hour: '2-digit', minute: '2-digit', hourCycle: 'h23',
  });
  for (let i = 0; i < 4; i++) {
    const parts = Object.fromEntries(formatter.formatToParts(new Date(guess)).map((part) => [part.type, part.value]));
    const represented = Date.UTC(Number(parts.year), Number(parts.month) - 1, Number(parts.day), Number(parts.hour), Number(parts.minute));
    guess += desired - represented;
  }
  const check = Object.fromEntries(formatter.formatToParts(new Date(guess)).map((part) => [part.type, part.value]));
  if (Number(check.year) !== Number(match[1]) || Number(check.month) !== Number(match[2]) ||
      Number(check.day) !== Number(match[3]) || Number(check.hour) !== Number(match[4]) ||
      Number(check.minute) !== Number(match[5])) throw new Error('Cette heure locale n’existe pas dans le fuseau de l’établissement.');
  return new Date(guess).toISOString();
}

const AppointmentManager: React.FC = () => {
  const { user } = useAuth();
  const { language } = useLanguage();
  const { showToast } = useToast();
  const isHt = language === 'ht';
  const role = user?.role || 'ELEVE';
  const isStaff = ['DIRECTION', 'ADMINISTRATION', 'RH', 'SERVICES_SCOLAIRES', 'PROFESSEUR'].includes(role);
  const isParent = role === 'PARENT';
  const [timezone, setTimezone] = useState('America/Port-au-Prince');
  const [timezoneDraft, setTimezoneDraft] = useState('America/Port-au-Prince');
  const [appointments, setAppointments] = useState<Appointment[]>([]);
  const [slots, setSlots] = useState<Slot[]>([]);
  const [staff, setStaff] = useState<Staff[]>([]);
  const [children, setChildren] = useState<Child[]>([]);
  const [selectedStaff, setSelectedStaff] = useState('');
  const [selectedChild, setSelectedChild] = useState('');
  const [selectedSlot, setSelectedSlot] = useState('');
  const [subject, setSubject] = useState('');
  const [message, setMessage] = useState('');
  const [slotDate, setSlotDate] = useState('');
  const [slotStart, setSlotStart] = useState('09:00');
  const [slotEnd, setSlotEnd] = useState('09:30');
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [eventsFor, setEventsFor] = useState<string | null>(null);
  const [events, setEvents] = useState<Event[]>([]);
  const [alternativeByAppointment, setAlternativeByAppointment] = useState<Record<string, string>>({});

  const formatDate = useCallback((value: string) => new Intl.DateTimeFormat(isHt ? 'ht-HT' : 'fr-FR', {
    timeZone: timezone, dateStyle: 'medium', timeStyle: 'short',
  }).format(new Date(value)), [timezone, isHt]);

  const refreshAppointments = useCallback(async () => {
    const rows = await apiFetch<Appointment[]>('/appointments');
    setAppointments(rows);
  }, []);

  const refreshSlots = useCallback(async (staffId?: string) => {
    const query = staffId ? '?staffUserId=' + encodeURIComponent(staffId) : '';
    const rows = await apiFetch<Slot[]>('/appointments/slots' + query);
    setSlots(rows);
    setSelectedSlot((current) => rows.some((slot) => slot.id === current) ? current : '');
  }, []);

  useEffect(() => {
    let active = true;
    (async () => {
      try {
        const tz = await apiFetch<{ timezone: string }>('/appointments/timezone');
        if (!active) return;
        setTimezone(tz.timezone || 'America/Port-au-Prince');
        setTimezoneDraft(tz.timezone || 'America/Port-au-Prince');
        const requests: Promise<any>[] = [apiFetch<Appointment[]>('/appointments')];
        if (!isStaff) requests.push(apiFetch<Staff[]>('/appointments/staff'));
        if (isParent) requests.push(apiFetch<Child[]>('/appointments/children'));
        if (isStaff) requests.push(apiFetch<Slot[]>('/appointments/slots'));
        const results = await Promise.all(requests);
        if (!active) return;
        setAppointments(results[0]);
        if (!isStaff) {
          setStaff(results[1] || []);
          if (results[1]?.length) setSelectedStaff(results[1][0].id);
          if (isParent) setChildren(results[2] || []);
        } else setSlots(results[1] || []);
      } catch (error) {
        if (active) showToast(error instanceof Error ? error.message : 'Chargement impossible.', 'error');
      } finally { if (active) setLoading(false); }
    })();
    return () => { active = false; };
  }, [isStaff, isParent, showToast]);

  useEffect(() => {
    if (!isStaff && selectedStaff) refreshSlots(selectedStaff).catch((error) => showToast(error.message, 'error'));
  }, [isStaff, selectedStaff, refreshSlots, showToast]);

  const saveTimezone = async () => {
    setSaving(true);
    try {
      const result = await apiFetch<{ timezone: string }>('/appointments/timezone', {
        method: 'PATCH', body: JSON.stringify({ timezone: timezoneDraft.trim() }),
      });
      setTimezone(result.timezone);
      showToast(isHt ? 'Lè lekòl la mete ajou.' : 'Fuseau de l’établissement mis à jour.', 'success');
    } catch (error) { showToast(error instanceof Error ? error.message : 'Mise à jour impossible.', 'error'); }
    finally { setSaving(false); }
  };

  const createSlot = async () => {
    setSaving(true);
    try {
      const startsAt = zonedLocalToIso(slotDate + 'T' + slotStart, timezone);
      const endsAt = zonedLocalToIso(slotDate + 'T' + slotEnd, timezone);
      await apiFetch('/appointments/slots', { method: 'POST', body: JSON.stringify({ startsAt, endsAt }) });
      showToast(isHt ? 'Disponibilite a ajoute.' : 'Disponibilité ajoutée.', 'success');
      await refreshSlots();
    } catch (error) { showToast(error instanceof Error ? error.message : 'Création impossible.', 'error'); }
    finally { setSaving(false); }
  };

  const requestAppointment = async () => {
    if (!selectedSlot || !subject.trim()) return;
    setSaving(true);
    try {
      await apiFetch('/appointments', { method: 'POST', body: JSON.stringify({
        slotId: selectedSlot, subject: subject.trim(), message,
        ...(isParent ? { studentId: selectedChild } : {}),
      }) });
      setSubject(''); setMessage(''); setSelectedSlot('');
      showToast(isHt ? 'Demann randevou a voye.' : 'Demande de rendez-vous envoyée.', 'success');
      await Promise.all([refreshAppointments(), refreshSlots(selectedStaff)]);
    } catch (error) { showToast(error instanceof Error ? error.message : 'Demande impossible.', 'error'); }
    finally { setSaving(false); }
  };

  const respond = async (appointmentId: string, action: string) => {
    setSaving(true);
    try {
      await apiFetch('/appointments/' + appointmentId + '/respond', {
        method: 'PATCH',
        body: JSON.stringify({
          action,
          proposedSlotId: alternativeByAppointment[appointmentId],
          note: action === 'PROPOSE' ? (isHt ? 'Nouvo lè disponib.' : 'Nouvel horaire proposé.') : '',
        }),
      });
      showToast(isHt ? 'Randevou a mete ajou.' : 'Rendez-vous mis à jour.', 'success');
      await Promise.all([refreshAppointments(), refreshSlots()]);
    } catch (error) { showToast(error instanceof Error ? error.message : 'Action impossible.', 'error'); }
    finally { setSaving(false); }
  };

  const cancel = async (id: string) => {
    setSaving(true);
    try {
      await apiFetch('/appointments/' + id + '/cancel', { method: 'POST', body: '{}' });
      await Promise.all([refreshAppointments(), refreshSlots(selectedStaff)]);
      showToast(isHt ? 'Randevou anile.' : 'Rendez-vous annulé.', 'success');
    } catch (error) { showToast(error instanceof Error ? error.message : 'Annulation impossible.', 'error'); }
    finally { setSaving(false); }
  };

  const acceptProposal = async (id: string) => {
    setSaving(true);
    try {
      await apiFetch('/appointments/' + id + '/accept-proposal', { method: 'POST', body: '{}' });
      await refreshAppointments();
      showToast(isHt ? 'Nouvo lè a konfime.' : 'Nouvel horaire confirmé.', 'success');
    } catch (error) { showToast(error instanceof Error ? error.message : 'Confirmation impossible.', 'error'); }
    finally { setSaving(false); }
  };

  const toggleEvents = async (id: string) => {
    if (eventsFor === id) { setEventsFor(null); setEvents([]); return; }
    try {
      const rows = await apiFetch<Event[]>('/appointments/' + id + '/events');
      setEvents(rows); setEventsFor(id);
    } catch (error) { showToast(error instanceof Error ? error.message : 'Historique indisponible.', 'error'); }
  };

  const title = isHt ? 'Randevou' : 'Rendez-vous';
  const emptyText = isHt ? 'Pa gen okenn randevou pou kounye a.' : 'Aucun rendez-vous pour le moment.';

  return (
    <section className="mx-auto w-full max-w-5xl space-y-6">
      <header className="flex flex-col gap-2 border-b border-[var(--sh-border)] pb-5 sm:flex-row sm:items-end sm:justify-between">
        <div>
          <p className="text-xs font-semibold uppercase tracking-[0.16em] text-[#16835A]">School Haïti</p>
          <h1 className="mt-1 text-2xl font-semibold tracking-tight text-[var(--sh-text)]">{title}</h1>
          <p className="mt-1 text-sm text-[var(--sh-muted)]">{isHt ? 'Planifye reyinyon ak ekip lekòl la.' : 'Planifiez et suivez les rencontres avec votre établissement.'}</p>
        </div>
        <div className="text-xs text-[var(--sh-muted)]">
          {isHt ? 'Lè lekòl la' : 'Fuseau de l’établissement'} : <strong>{timezone}</strong>
          {role === 'DIRECTION' && <div className="mt-2 flex flex-wrap items-center gap-2">
            <input aria-label={isHt ? 'Zòn lè lekòl la' : 'Fuseau horaire de l’établissement'} value={timezoneDraft} onChange={(e) => setTimezoneDraft(e.target.value)} className="min-h-9 w-56 rounded-md border border-[var(--sh-border)] bg-[var(--sh-bg)] px-2 text-xs text-[var(--sh-text)]" />
            <button disabled={saving || !timezoneDraft.trim() || timezoneDraft === timezone} onClick={saveTimezone} className="min-h-9 rounded-md border border-[var(--sh-border)] px-3 text-xs font-semibold disabled:opacity-40">{isHt ? 'Sove' : 'Enregistrer'}</button>
          </div>}
        </div>
      </header>

      {isStaff ? (
        <div className="rounded-xl border border-[var(--sh-border)] bg-[var(--sh-surface)] p-4 sm:p-5">
          <h2 className="text-base font-semibold">{isHt ? 'Ajoute yon disponiblite' : 'Ajouter une disponibilité'}</h2>
          <p className="mt-1 text-sm text-[var(--sh-muted)]">{isHt ? 'Chwazi yon dat ak yon lè pou fanmi yo ka mande yon rankont.' : 'Définissez un créneau futur que les familles et les élèves pourront réserver.'}</p>
          <div className="mt-4 grid grid-cols-1 gap-3 sm:grid-cols-3">
            <label className="text-sm font-medium">{isHt ? 'Dat' : 'Date'}
              <input type="date" value={slotDate} onChange={(e) => setSlotDate(e.target.value)} className="mt-1 min-h-11 w-full rounded-lg border border-[var(--sh-border)] bg-[var(--sh-bg)] px-3 text-[var(--sh-text)]" />
            </label>
            <label className="text-sm font-medium">{isHt ? 'Kòmansman' : 'Début'}
              <input type="time" value={slotStart} onChange={(e) => setSlotStart(e.target.value)} className="mt-1 min-h-11 w-full rounded-lg border border-[var(--sh-border)] bg-[var(--sh-bg)] px-3 text-[var(--sh-text)]" />
            </label>
            <label className="text-sm font-medium">{isHt ? 'Fen' : 'Fin'}
              <input type="time" value={slotEnd} onChange={(e) => setSlotEnd(e.target.value)} className="mt-1 min-h-11 w-full rounded-lg border border-[var(--sh-border)] bg-[var(--sh-bg)] px-3 text-[var(--sh-text)]" />
            </label>
          </div>
          <button disabled={saving || !slotDate} onClick={createSlot} className="mt-4 min-h-11 rounded-lg bg-[#176B4A] px-5 text-sm font-semibold text-white disabled:opacity-50">{isHt ? 'Ajoute lè' : 'Ajouter le créneau'}</button>
        </div>
      ) : (
        <div className="rounded-xl border border-[var(--sh-border)] bg-[var(--sh-surface)] p-4 sm:p-5">
          <h2 className="text-base font-semibold">{isHt ? 'Mande yon randevou' : 'Demander un rendez-vous'}</h2>
          <div className="mt-4 grid grid-cols-1 gap-3 sm:grid-cols-2">
            <label className="text-sm font-medium">{isHt ? 'Manm pèsonèl' : 'Personnel'}
              <select value={selectedStaff} onChange={(e) => setSelectedStaff(e.target.value)} className="mt-1 min-h-11 w-full rounded-lg border border-[var(--sh-border)] bg-[var(--sh-bg)] px-3 text-[var(--sh-text)]">
                <option value="">{isHt ? 'Chwazi yon moun' : 'Choisir une personne'}</option>
                {staff.map((person) => <option key={person.id} value={person.id}>{person.fullName} — {person.role}</option>)}
              </select>
            </label>
            {isParent && <label className="text-sm font-medium">{isHt ? 'Elèv konsène' : 'Élève concerné'}
              <select value={selectedChild} onChange={(e) => setSelectedChild(e.target.value)} className="mt-1 min-h-11 w-full rounded-lg border border-[var(--sh-border)] bg-[var(--sh-bg)] px-3 text-[var(--sh-text)]">
                <option value="">{isHt ? 'Chwazi pitit la' : 'Sélectionner un enfant'}</option>
                {children.map((child) => <option key={child.id} value={child.id}>{child.firstName} {child.lastName} — {child.matricule}</option>)}
              </select>
            </label>}
            <label className="text-sm font-medium sm:col-span-2">{isHt ? 'Sijè rankont lan' : 'Objet du rendez-vous'}
              <input value={subject} onChange={(e) => setSubject(e.target.value)} maxLength={160} placeholder={isHt ? 'Egzanp: swivi akademik' : 'Ex. : suivi pédagogique'} className="mt-1 min-h-11 w-full rounded-lg border border-[var(--sh-border)] bg-[var(--sh-bg)] px-3 text-[var(--sh-text)]" />
            </label>
            <label className="text-sm font-medium sm:col-span-2">{isHt ? 'Mesaj (opsyonèl)' : 'Message (facultatif)'}
              <textarea value={message} onChange={(e) => setMessage(e.target.value)} maxLength={1500} rows={3} className="mt-1 w-full rounded-lg border border-[var(--sh-border)] bg-[var(--sh-bg)] p-3 text-[var(--sh-text)]" />
            </label>
          </div>
          <div className="mt-4">
            <p className="mb-2 text-sm font-medium">{isHt ? 'Lè ki disponib' : 'Créneaux disponibles'}</p>
            {slots.length ? <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
              {slots.map((slot) => <button key={slot.id} type="button" onClick={() => setSelectedSlot(slot.id)} className={'min-h-12 rounded-lg border px-3 py-2 text-left text-sm ' + (selectedSlot === slot.id ? 'border-[#16835A] bg-[#16835A]/10 text-[var(--sh-text)]' : 'border-[var(--sh-border)] bg-[var(--sh-bg)] text-[var(--sh-text)]')}>
                <span className="block font-semibold">{formatDate(slot.startsAt)}</span><span className="text-xs text-[var(--sh-muted)]">{isHt ? 'Jiska' : 'jusqu’à'} {new Intl.DateTimeFormat(isHt ? 'ht-HT' : 'fr-FR', { timeZone: timezone, timeStyle: 'short' }).format(new Date(slot.endsAt))}</span>
              </button>)}
            </div> : <p className="rounded-lg bg-[var(--sh-bg)] p-3 text-sm text-[var(--sh-muted)]">{isHt ? 'Pa gen lè ki disponib.' : 'Aucun créneau ouvert pour cette personne.'}</p>}
          </div>
          <button disabled={saving || !selectedSlot || !subject.trim() || (isParent && !selectedChild)} onClick={requestAppointment} className="mt-4 min-h-11 rounded-lg bg-[#176B4A] px-5 text-sm font-semibold text-white disabled:opacity-50">{isHt ? 'Voye demann lan' : 'Envoyer la demande'}</button>
        </div>
      )}

      <div className="space-y-3">
        <div className="flex items-center justify-between"><h2 className="text-base font-semibold">{isHt ? 'Randevou yo' : 'Suivi des rendez-vous'}</h2><button onClick={() => refreshAppointments().catch((error) => showToast(error.message, 'error'))} className="min-h-10 rounded-lg border border-[var(--sh-border)] px-3 text-sm">{isHt ? 'Rafrechi' : 'Actualiser'}</button></div>
        {loading ? <div className="rounded-xl border border-[var(--sh-border)] p-5 text-sm text-[var(--sh-muted)]">{isHt ? 'Chajman...' : 'Chargement…'}</div> : appointments.length === 0 ? <div className="rounded-xl border border-dashed border-[var(--sh-border)] p-8 text-center text-sm text-[var(--sh-muted)]">{emptyText}</div> : appointments.map((item) => (
          <article key={item.id} className="rounded-xl border border-[var(--sh-border)] bg-[var(--sh-surface)] p-4 sm:p-5">
            <div className="flex flex-wrap items-start justify-between gap-3">
              <div><h3 className="font-semibold text-[var(--sh-text)]">{item.subject}</h3><p className="mt-1 text-xs text-[var(--sh-muted)]">{formatDate(item.startsAt)} · {item.requesterName || (isHt ? 'Demann pa ou' : 'Demande personnelle')}</p></div>
              <span className="rounded-full bg-[var(--sh-bg)] px-3 py-1 text-xs font-semibold text-[var(--sh-text)]">{statusLabels[item.status]?.[language] || item.status}</span>
            </div>
            {item.status === 'PROPOSED' && item.proposedStartsAt && <p className="mt-3 rounded-lg border border-[#C99B35]/40 bg-[#C99B35]/10 p-3 text-sm">{isHt ? 'Nouvo lè yo pwopoze' : 'Horaire alternatif proposé'} : <strong>{formatDate(item.proposedStartsAt)}</strong></p>}
            {item.message && <p className="mt-3 text-sm text-[var(--sh-muted)]">{item.message}</p>}
            {item.responseNote && <p className="mt-2 rounded-lg bg-[var(--sh-bg)] p-3 text-sm">{item.responseNote}</p>}
            <div className="mt-4 flex flex-wrap gap-2">
              {isStaff && item.staffUserId === user?.id && item.status === 'PENDING' && <>
                <button disabled={saving} onClick={() => respond(item.id, 'CONFIRM')} className="min-h-10 rounded-lg bg-[#176B4A] px-3 text-xs font-semibold text-white">{isHt ? 'Konfime' : 'Confirmer'}</button>
                <button disabled={saving} onClick={() => respond(item.id, 'DECLINE')} className="min-h-10 rounded-lg border border-[var(--sh-border)] px-3 text-xs">{isHt ? 'Refize' : 'Refuser'}</button>
                <select aria-label={isHt ? 'Chwazi lòt lè' : 'Choisir un autre créneau'} value={alternativeByAppointment[item.id] || ''} onChange={(e) => setAlternativeByAppointment((current) => ({ ...current, [item.id]: e.target.value }))} className="min-h-10 max-w-full rounded-lg border border-[var(--sh-border)] bg-[var(--sh-bg)] px-2 text-xs">
                  <option value="">{isHt ? 'Lòt lè...' : 'Autre créneau…'}</option>
                  {slots.map((slot) => <option key={slot.id} value={slot.id}>{formatDate(slot.startsAt)}</option>)}
                </select>
                <button disabled={saving || !alternativeByAppointment[item.id]} onClick={() => respond(item.id, 'PROPOSE')} className="min-h-10 rounded-lg border border-[var(--sh-border)] px-3 text-xs">{isHt ? 'Pwopoze' : 'Proposer'}</button>
              </>}
              {!isStaff && item.status === 'PROPOSED' && <button disabled={saving} onClick={() => acceptProposal(item.id)} className="min-h-10 rounded-lg bg-[#176B4A] px-3 text-xs font-semibold text-white">{isHt ? 'Aksepte nouvo lè a' : 'Accepter le nouvel horaire'}</button>}
              {!isStaff && ['PENDING', 'PROPOSED', 'CONFIRMED'].includes(item.status) && <button disabled={saving} onClick={() => cancel(item.id)} className="min-h-10 rounded-lg border border-[var(--sh-border)] px-3 text-xs">{isHt ? 'Anile' : 'Annuler'}</button>}
              {isStaff && item.staffUserId === user?.id && item.status === 'CONFIRMED' && <button disabled={saving} onClick={() => respond(item.id, 'COMPLETE')} className="min-h-10 rounded-lg border border-[var(--sh-border)] px-3 text-xs">{isHt ? 'Make kòm fini' : 'Marquer terminé'}</button>}
              <button onClick={() => toggleEvents(item.id)} className="min-h-10 rounded-lg border border-[var(--sh-border)] px-3 text-xs">{eventsFor === item.id ? (isHt ? 'Kache istorik' : 'Masquer l’historique') : (isHt ? 'Gade istorik' : 'Voir l’historique')}</button>
            </div>
            {eventsFor === item.id && <ol className="mt-3 space-y-2 border-l-2 border-[var(--sh-border)] pl-4">{events.map((event) => <li key={event.id} className="text-xs"><span className="font-semibold">{event.eventType}</span> · {event.actorName} · {formatDate(event.createdAt)}{event.note && <p className="mt-1 text-[var(--sh-muted)]">{event.note}</p>}</li>)}</ol>}
          </article>
        ))}
      </div>
    </section>
  );
};

export default AppointmentManager;
