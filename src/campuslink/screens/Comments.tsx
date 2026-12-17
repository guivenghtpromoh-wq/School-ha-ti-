import { useCallback, useEffect, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { del, get, patch, post as apiPost, put, qs } from '../lib/api';
import type { Post } from '../lib/types';
import { useCl } from '../context';
import { formatCount, timeAgo, useT } from '../i18n';
import { Icon } from '../ui/Icon';
import { Avatar, Sheet, Spinner, Verified, errorMessage } from '../ui/kit';

interface Comment {
  id: string; postId: string; parentId: string | null; body: string; createdAt: string; editedAt: string | null;
  author: { id: string; handle: string; displayName: string; avatarUrl: string | null; isVerified: boolean };
  likes: number; replies: number; viewer: { liked: boolean; isOwner: boolean; canEdit: boolean; canDelete: boolean };
}

export function CommentsSheet({ post, onClose, onCount }: { post: Post; onClose: () => void; onCount?: (n: number) => void }) {
  const { t } = useT();
  const { toast } = useCl();
  const [items, setItems] = useState<Comment[] | null>(null);
  const [cursor, setCursor] = useState<string | null>(null);
  const [allow, setAllow] = useState(post.allowComments);
  const [error, setError] = useState<any>(null);
  const [text, setText] = useState('');
  const [replyTo, setReplyTo] = useState<Comment | null>(null);
  const [busy, setBusy] = useState(false);
  const [total, setTotal] = useState(post.counts.comments);

  const load = useCallback(async (c: string | null = null) => {
    try {
      const r = await get(`/posts/${post.id}/comments${qs({ cursor: c })}`);
      setItems((prev) => (c && prev ? [...prev, ...r.items] : r.items));
      setCursor(r.nextCursor); setAllow(r.allowComments);
    } catch (err) { setError(err); }
  }, [post.id]);
  useEffect(() => { load(); }, [load]);

  const submit = async () => {
    const body = text.trim();
    if (!body) return;
    setBusy(true);
    try {
      const r = await apiPost(`/posts/${post.id}/comments`, { body, parentId: replyTo ? (replyTo.parentId || replyTo.id) : undefined });
      setText('');
      if (!replyTo) setItems((x) => [r.comment, ...(x || [])]);
      else setItems((x) => (x || []).map((c) => (c.id === (replyTo.parentId || replyTo.id) ? { ...c, replies: c.replies + 1 } : c)));
      setReplyTo(null);
      setTotal((n) => { onCount?.(n + 1); return n + 1; });
    } catch (err) { toast(errorMessage(err, t), 'error'); } finally { setBusy(false); }
  };

  return (
    <Sheet title={`${t('post.comments')} · ${total}`} onClose={onClose}>
      {error ? <p className="cl-danger-text">{errorMessage(error, t)}</p> : !items ? <Spinner /> : (
        <div className="cl-col" style={{ gap: 0 }}>
          {items.length === 0 && <p className="cl-muted" style={{ textAlign: 'center', padding: 24 }}>{t('comments.empty')}</p>}
          {items.map((c) => (
            <CommentItem key={c.id} c={c} onReply={setReplyTo} onDeleted={(id) => { setItems((x) => (x || []).filter((y) => y.id !== id)); setTotal((n) => { onCount?.(n - 1); return n - 1; }); }} />
          ))}
          {cursor && <button className="cl-btn cl-btn-ghost" onClick={() => load(cursor)}>{t('app.loadMore')}</button>}
        </div>
      )}
      <div style={{ position: 'sticky', bottom: -16, background: 'var(--cl-bg2)', paddingTop: 8, paddingBottom: 8, borderTop: '1px solid var(--cl-border)', marginTop: 8 }}>
        {!allow ? <p className="cl-muted" style={{ margin: 0 }}>{t('post.commentsDisabled')}</p> : (
          <>
            {replyTo && (
              <div className="cl-row cl-small" style={{ marginBottom: 6 }}>
                <span className="cl-grow">{t('comments.replyTo', { handle: replyTo.author.handle })}</span>
                <button className="cl-iconbtn" style={{ width: 36, height: 36 }} onClick={() => setReplyTo(null)} aria-label={t('app.cancel')}><Icon name="navigation/close" size={18} /></button>
              </div>
            )}
            <div className="cl-row" style={{ gap: 8 }}>
              <label htmlFor="cl-comment" className="cl-sr">{t('comments.placeholder')}</label>
              <input id="cl-comment" value={text} maxLength={1000} placeholder={t('comments.placeholder')} onChange={(e) => setText(e.target.value)} onKeyDown={(e) => { if (e.key === 'Enter' && !e.shiftKey) { e.preventDefault(); submit(); } }} />
              <button className="cl-iconbtn" style={{ color: 'var(--cl-green)' }} onClick={submit} disabled={busy || !text.trim()} aria-label={t('app.send')}><Icon name="messaging/send" /></button>
            </div>
          </>
        )}
      </div>
    </Sheet>
  );
}

function CommentItem({ c: initial, onReply, onDeleted, isReply = false }: { c: Comment; onReply: (c: Comment) => void; onDeleted: (id: string) => void; isReply?: boolean }) {
  const { t, lang } = useT();
  const { toast, openReport } = useCl();
  const nav = useNavigate();
  const [c, setC] = useState(initial);
  const [replies, setReplies] = useState<Comment[] | null>(null);
  const [editing, setEditing] = useState(false);
  const [draft, setDraft] = useState(c.body);
  const [menu, setMenu] = useState(false);
  useEffect(() => setC(initial), [initial]);

  const like = async () => {
    const liked = !c.viewer.liked;
    setC({ ...c, viewer: { ...c.viewer, liked }, likes: c.likes + (liked ? 1 : -1) });
    try { const r = liked ? await put(`/comments/${c.id}/like`) : await del(`/comments/${c.id}/like`); setC((x) => ({ ...x, likes: r.likes })); }
    catch (err) { setC(c); toast(errorMessage(err, t), 'error'); }
  };
  const saveEdit = async () => {
    try { const r = await patch(`/comments/${c.id}`, { body: draft }); setC({ ...c, body: r.body, editedAt: new Date().toISOString() }); setEditing(false); }
    catch (err) { toast(errorMessage(err, t), 'error'); }
  };
  const remove = async () => {
    if (!window.confirm(t('comments.deleteConfirm'))) return;
    try { await del(`/comments/${c.id}`); onDeleted(c.id); } catch (err) { toast(errorMessage(err, t), 'error'); }
  };
  const loadReplies = async () => {
    if (replies) { setReplies(null); return; }
    try { const r = await get(`/posts/${c.postId}/comments${qs({ parentId: c.id })}`); setReplies(r.items); } catch (err) { toast(errorMessage(err, t), 'error'); }
  };

  return (
    <div style={{ display: 'flex', gap: 10, padding: '10px 0', marginLeft: isReply ? 44 : 0, borderBottom: isReply ? 0 : '1px solid var(--cl-border)' }}>
      <button onClick={() => nav(`/campuslink/u/${c.author.handle}`)} aria-label={c.author.displayName} style={{ alignSelf: 'flex-start' }}><Avatar url={c.author.avatarUrl} name={c.author.displayName} size={isReply ? 28 : 36} /></button>
      <div className="cl-grow">
        <div className="cl-row" style={{ gap: 4 }}>
          <b className="cl-small" style={{ color: 'var(--cl-text)' }}>@{c.author.handle}</b>{c.author.isVerified && <Verified size={12} />}
          <span className="cl-xs">· {timeAgo(c.createdAt, lang)}{c.editedAt ? ` · ${t('comments.edited')}` : ''}</span>
        </div>
        {editing ? (
          <div className="cl-col" style={{ gap: 6, marginTop: 4 }}>
            <textarea rows={2} value={draft} maxLength={1000} onChange={(e) => setDraft(e.target.value)} aria-label={t('app.edit')} />
            <div className="cl-row" style={{ gap: 8 }}>
              <button className="cl-btn cl-btn-primary cl-btn-sm" onClick={saveEdit}>{t('app.save')}</button>
              <button className="cl-btn cl-btn-ghost cl-btn-sm" onClick={() => setEditing(false)}>{t('app.cancel')}</button>
            </div>
          </div>
        ) : <p style={{ margin: '2px 0 0', whiteSpace: 'pre-wrap', wordBreak: 'break-word' }}>{c.body}</p>}
        <div className="cl-row" style={{ gap: 4, marginTop: 2 }}>
          <button className="cl-btn-sm cl-small" style={{ minHeight: 36, padding: '0 6px' }} onClick={() => onReply(c)}>{t('comments.reply')}</button>
          {!isReply && c.replies > 0 && <button className="cl-small" style={{ minHeight: 36, padding: '0 6px' }} onClick={loadReplies}>{replies ? t('comments.hideReplies') : t('comments.viewReplies', { n: c.replies })}</button>}
          <span className="cl-grow" />
          <button className="cl-iconbtn" style={{ width: 40, height: 40 }} onClick={() => setMenu(!menu)} aria-label={t('app.more')} aria-expanded={menu}><Icon name="navigation/more" size={18} /></button>
          <button className="cl-row" style={{ gap: 2, minHeight: 40, padding: '0 6px', color: c.viewer.liked ? 'var(--cl-danger)' : undefined }} onClick={like} aria-pressed={c.viewer.liked} aria-label={t('post.like')}>
            <Icon name="engagement/like" active={c.viewer.liked} size={18} /><span className="cl-xs">{formatCount(c.likes, lang)}</span>
          </button>
        </div>
        {menu && (
          <div className="cl-row" style={{ gap: 6, flexWrap: 'wrap' }}>
            {c.viewer.canEdit && <button className="cl-btn cl-btn-ghost cl-btn-sm" onClick={() => { setEditing(true); setMenu(false); }}>{t('app.edit')}</button>}
            {c.viewer.canDelete && <button className="cl-btn cl-btn-danger cl-btn-sm" onClick={remove}>{t('app.delete')}</button>}
            {!c.viewer.isOwner && <button className="cl-btn cl-btn-ghost cl-btn-sm" onClick={() => { setMenu(false); openReport({ targetType: 'COMMENT', targetId: c.id }); }}>{t('post.report')}</button>}
            {c.viewer.isOwner && !c.viewer.canEdit && <span className="cl-hint">{t('comments.editWindow')}</span>}
          </div>
        )}
        {replies && replies.map((r) => <CommentItem key={r.id} c={r} isReply onReply={onReply} onDeleted={(id) => setReplies((x) => (x || []).filter((y) => y.id !== id))} />)}
      </div>
    </div>
  );
}
