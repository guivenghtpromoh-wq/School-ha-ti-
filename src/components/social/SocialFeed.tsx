import React, { useState, useEffect } from 'react';
import { apiFetch } from '../../api/client';
import { useAuth } from '../../context/AuthContext';
import { useToast } from '../../context/ToastContext';
import { MessageSquare, Heart, Share2, Send, Plus, Sparkles } from 'lucide-react';

export const SocialFeed: React.FC = () => {
  const { user } = useAuth();
  const { showToast } = useToast();
  const [posts, setPosts] = useState<any[]>([]);
  const [loading, setLoading] = useState(false);
  const [content, setContent] = useState('');
  const [posting, setPosting] = useState(false);
  const [openCommentsPostId, setOpenCommentsPostId] = useState<string | null>(null);
  const [commentsByPost, setCommentsByPost] = useState<Record<string, any[]>>({});
  const [commentDrafts, setCommentDrafts] = useState<Record<string, string>>({});
  const [commentSendingPostId, setCommentSendingPostId] = useState<string | null>(null);

  const loadPosts = async () => {
    setLoading(true);
    try {
      const data = await apiFetch<any[]>('/social/posts');
      setPosts(data || []);
    } catch (err: any) {
      showToast(err.message || 'Erreur lors du chargement du fil d’actualités.', 'error');
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    loadPosts();
  }, []);

  const handleCreatePost = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!content.trim()) return;

    setPosting(true);
    try {
      const newPost = await apiFetch<any>('/social/posts', {
        method: 'POST',
        body: JSON.stringify({ content: content.trim() }),
      });
      showToast('Publication partagée avec succès !', 'success');
      setContent('');
      setPosts((prev) => [newPost, ...prev]);
    } catch (err: any) {
      showToast(err.message || 'Erreur lors de la publication.', 'error');
    } finally {
      setPosting(false);
    }
  };

  const handleLike = async (postId: string) => {
    try {
      const result = await apiFetch<{ liked: boolean }>(`/social/posts/${encodeURIComponent(postId)}/react`, {
        method: 'POST',
        body: JSON.stringify({ reactionType: 'LIKE' }),
      });
      setPosts((prev) =>
        prev.map((p) => {
          if (p.id !== postId) return p;
          const wasLiked = Boolean(p.hasLiked);
          const isLiked = Boolean(result.liked);
          return {
            ...p,
            hasLiked: isLiked,
            likesCount: Math.max(0, (p.likesCount || 0) + (isLiked === wasLiked ? 0 : isLiked ? 1 : -1)),
          };
        })
      );
    } catch (err: any) {
      showToast(err?.message || 'Impossible de modifier cette réaction.', 'error');
    }
  };

  const toggleComments = async (postId: string) => {
    if (openCommentsPostId === postId) {
      setOpenCommentsPostId(null);
      return;
    }
    setOpenCommentsPostId(postId);
    if (commentsByPost[postId]) return;
    try {
      const data = await apiFetch<any[]>(`/social/posts/${encodeURIComponent(postId)}/comments`);
      setCommentsByPost((prev) => ({ ...prev, [postId]: Array.isArray(data) ? data : [] }));
    } catch (err: any) {
      showToast(err?.message || 'Impossible de charger les commentaires.', 'error');
    }
  };

  const submitComment = async (event: React.FormEvent, postId: string) => {
    event.preventDefault();
    const text = (commentDrafts[postId] || '').trim();
    if (!text || commentSendingPostId) return;
    setCommentSendingPostId(postId);
    try {
      const comment = await apiFetch<any>(`/social/posts/${encodeURIComponent(postId)}/comments`, {
        method: 'POST',
        body: JSON.stringify({ content: text }),
      });
      setCommentsByPost((prev) => ({ ...prev, [postId]: [...(prev[postId] || []), comment] }));
      setPosts((prev) => prev.map((post) => post.id === postId
        ? { ...post, commentsCount: (post.commentsCount || 0) + 1 }
        : post));
      setCommentDrafts((prev) => ({ ...prev, [postId]: '' }));
    } catch (err: any) {
      showToast(err?.message || 'Impossible de publier le commentaire.', 'error');
    } finally {
      setCommentSendingPostId(null);
    }
  };

  return (
    <div className="max-w-2xl mx-auto space-y-6">
      <div>
        <h2 className="text-base font-bold text-[#0A0A0A]">Vie Scolaire & Actualités</h2>
        <p className="text-xs text-[#69736D]">Communauté, événements et annonces officielles</p>
      </div>

      {/* New post card */}
      <div className="bg-white p-5 rounded-2xl border border-[#E8ECEA] shadow-xs space-y-3">
        <form onSubmit={handleCreatePost}>
          <textarea
            rows={3}
            placeholder="Partagez une information, un devoir ou un mot pour la communauté scolaire..."
            value={content}
            onChange={(e) => setContent(e.target.value)}
            className="min-h-28 w-full p-3 text-sm border border-[#E8ECEA] rounded-xl focus:border-[#18A66A] focus:outline-none resize-y"
          />
          <div className="flex justify-between items-center pt-2">
            <span className="text-[11px] text-[#69736D]">Visible par tous les membres autorisés</span>
            <button
              type="submit"
              disabled={posting || !content.trim()}
              className="min-h-11 w-full justify-center px-4 py-2.5 bg-[#0B3D2E] hover:bg-[#18A66A] text-white text-sm font-bold rounded-xl flex items-center gap-1.5 transition disabled:opacity-50 cursor-pointer shadow-none sm:w-auto"
            >
              <Send className="w-3.5 h-3.5" />
              <span>{posting ? 'Publication...' : 'Publier'}</span>
            </button>
          </div>
        </form>
      </div>

      {/* Posts list */}
      <div className="space-y-4">
        {posts.length === 0 ? (
          <div className="bg-white p-8 rounded-2xl border border-[#E8ECEA] text-center text-xs text-[#69736D]">
            {loading ? 'Chargement...' : 'Aucune publication pour le moment.'}
          </div>
        ) : (
          posts.map((post) => (
            <div key={post.id} className="bg-white p-5 rounded-2xl border border-[#E8ECEA] shadow-xs space-y-3">
              <div className="flex items-center justify-between">
                <div className="flex items-center gap-2.5">
                  <div className="w-8 h-8 rounded-xl bg-[#0B3D2E] text-white flex items-center justify-center font-bold text-xs">
                    {post.authorName ? post.authorName.charAt(0) : 'U'}
                  </div>
                  <div>
                    <h4 className="text-xs font-bold text-[#0A0A0A]">{post.authorName || 'Utilisateur'}</h4>
                    <span className="text-[10px] text-[#69736D]">
                      {post.createdAt ? new Date(post.createdAt).toLocaleDateString('fr-FR') : ''}
                    </span>
                  </div>
                </div>
                <span className="px-2 py-0.5 rounded-full text-[10px] font-bold bg-[#18A66A]/10 text-[#0B3D2E]">
                  {post.authorRole || 'Communauté'}
                </span>
              </div>

              <p className="text-xs text-[#0A0A0A] leading-relaxed whitespace-pre-wrap">{post.content}</p>

              <div className="pt-2 border-t border-[#E8ECEA] flex items-center gap-4 text-xs text-[#69736D]">
                <button
                  onClick={() => handleLike(post.id)}
                  className={`flex items-center gap-1.5 hover:text-red-600 transition cursor-pointer ${
                    post.hasLiked ? 'text-red-600 font-bold' : ''
                  }`}
                >
                  <Heart className={`w-4 h-4 ${post.hasLiked ? 'fill-current' : ''}`} />
                  <span>{post.likesCount || 0}</span>
                </button>
                <button
                  type="button"
                  onClick={() => toggleComments(post.id)}
                  className="flex items-center gap-1.5 hover:text-[#0B3D2E] transition cursor-pointer"
                  aria-expanded={openCommentsPostId === post.id}
                >
                  <MessageSquare className="w-4 h-4" />
                  <span>{post.commentsCount || commentsByPost[post.id]?.length || 0} commentaires</span>
                </button>
              </div>

              {openCommentsPostId === post.id && (
                <div className="border-t border-[#E8ECEA] pt-3 space-y-3">
                  {(commentsByPost[post.id] || []).length === 0 ? (
                    <p className="text-xs text-[#69736D]">Aucun commentaire pour le moment.</p>
                  ) : (
                    <div className="space-y-3">
                      {(commentsByPost[post.id] || []).map((comment) => (
                        <div key={comment.id} className="text-xs">
                          <div className="flex items-center gap-2">
                            <span className="font-semibold text-[#0A0A0A]">{comment.authorName || 'Utilisateur'}</span>
                            <span className="text-[10px] text-[#69736D]">{comment.createdAt ? new Date(comment.createdAt).toLocaleDateString('fr-FR') : ''}</span>
                          </div>
                          <p className="mt-1 whitespace-pre-wrap text-[#344039]">{comment.content}</p>
                        </div>
                      ))}
                    </div>
                  )}
                  <form onSubmit={(event) => submitComment(event, post.id)} className="flex items-center gap-2">
                    <input
                      value={commentDrafts[post.id] || ''}
                      onChange={(event) => setCommentDrafts((prev) => ({ ...prev, [post.id]: event.target.value }))}
                      maxLength={2000}
                      placeholder="Écrire un commentaire…"
                      className="min-h-11 min-w-0 flex-1 rounded-lg border border-[#E8ECEA] px-3 py-2.5 text-sm focus:border-[#18A66A] focus:outline-none"
                    />
                    <button
                      type="submit"
                      disabled={commentSendingPostId === post.id || !(commentDrafts[post.id] || '').trim()}
                      className="rounded-lg bg-[#0B3D2E] px-3 py-2 text-xs font-semibold text-white disabled:opacity-50"
                    >
                      {commentSendingPostId === post.id ? 'Envoi…' : 'Envoyer'}
                    </button>
                  </form>
                </div>
              )}
            </div>
          ))
        )}
      </div>
    </div>
  );
};

export default SocialFeed;
