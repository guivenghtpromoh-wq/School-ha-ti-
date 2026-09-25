import React, { useState, useEffect } from 'react';
import { useAuth } from '../../context/AuthContext.tsx';
import { useToast } from '../../context/ToastContext.tsx';
import { Post, Comment } from '../../types/index.ts';
import { apiRequest } from '../../api/client.ts';
import { Heart, MessageSquare, Send, Image, Video, AlertTriangle } from 'lucide-react';

export const SocialFeed: React.FC = () => {
  const { user } = useAuth();
  const { showToast } = useToast();
  const [posts, setPosts] = useState<Post[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  // New post form
  const [newContent, setNewContent] = useState('');
  const [mediaUrl, setMediaUrl] = useState('');
  const [mediaType, setMediaType] = useState<'TEXT' | 'PHOTO' | 'VIDEO'>('TEXT');
  const [submitting, setSubmitting] = useState(false);

  // Active comments modal / drawer
  const [activePostId, setActivePostId] = useState<string | null>(null);
  const [comments, setComments] = useState<Comment[]>([]);
  const [newComment, setNewComment] = useState('');
  const [loadingComments, setLoadingComments] = useState(false);

  const fetchPosts = async () => {
    try {
      setLoading(true);
      const data = await apiRequest<Post[]>('/social/posts');
      setPosts(data);
    } catch (err: any) {
      setError(err.message);
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    fetchPosts();
  }, []);

  const handleCreatePost = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!newContent && !mediaUrl) return;
    setSubmitting(true);
    try {
      const created = await apiRequest<Post>('/social/posts', {
        method: 'POST',
        body: JSON.stringify({
          content: newContent,
          mediaUrl,
          mediaType,
        }),
      });
      setPosts([created, ...posts]);
      setNewContent('');
      setMediaUrl('');
      setMediaType('TEXT');
      showToast('Publication partagée.', 'success');
    } catch (err: any) {
      showToast(err.message || 'Erreur lors de la publication.', 'error');
    } finally {
      setSubmitting(false);
    }
  };

  const handleToggleLike = async (postId: string) => {
    try {
      const res = await apiRequest<{ liked: boolean }>(`/social/posts/${postId}/react`, {
        method: 'POST',
      });
      setPosts((prev) =>
        prev.map((p) => {
          if (p.id === postId) {
            return {
              ...p,
              hasLiked: res.liked,
              likesCount: res.liked ? p.likesCount + 1 : Math.max(0, p.likesCount - 1),
            };
          }
          return p;
        })
      );
    } catch (err) {
      console.error(err);
    }
  };

  const handleOpenComments = async (postId: string) => {
    setActivePostId(postId);
    setLoadingComments(true);
    try {
      const data = await apiRequest<Comment[]>(`/social/posts/${postId}/comments`);
      setComments(data);
    } catch (err) {
      console.error(err);
    } finally {
      setLoadingComments(false);
    }
  };

  const handleAddComment = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!activePostId || !newComment.trim()) return;
    try {
      const created = await apiRequest<Comment>(`/social/posts/${activePostId}/comments`, {
        method: 'POST',
        body: JSON.stringify({ content: newComment.trim() }),
      });
      setComments([...comments, created]);
      setNewComment('');
      setPosts((prev) =>
        prev.map((p) => (p.id === activePostId ? { ...p, commentsCount: p.commentsCount + 1 } : p))
      );
    } catch (err: any) {
      showToast(err.message, 'error');
    }
  };

  return (
    <div className="max-w-2xl mx-auto space-y-6">
      {/* Post creator */}
      <div className="bg-white rounded-xl border border-[#E8ECEA] p-4 shadow-sm">
        <form onSubmit={handleCreatePost} className="space-y-3">
          <div className="flex items-start gap-3">
            <div className="w-9 h-9 rounded-full bg-[#0B3D2E] text-white flex items-center justify-center font-semibold text-xs shrink-0">
              {user?.fullName.slice(0, 2).toUpperCase()}
            </div>
            <textarea
              rows={3}
              placeholder="Partager une information, une annonce ou une ressource scolaire..."
              value={newContent}
              onChange={(e) => setNewContent(e.target.value)}
              className="w-full text-sm text-[#0A0A0A] placeholder-[#69736D] p-2 border border-[#E8ECEA] rounded-lg focus:outline-none focus:border-[#18A66A] resize-none"
            />
          </div>

          {/* Optional media attachment url */}
          {mediaType !== 'TEXT' && (
            <div>
              <input
                type="url"
                placeholder={mediaType === 'PHOTO' ? 'URL de la photo' : 'URL de la vidéo'}
                value={mediaUrl}
                onChange={(e) => setMediaUrl(e.target.value)}
                className="w-full px-3 py-1.5 text-xs border border-[#E8ECEA] rounded-lg focus:outline-none focus:border-[#18A66A]"
              />
            </div>
          )}

          <div className="flex items-center justify-between pt-2 border-t border-[#E8ECEA]">
            <div className="flex items-center gap-2">
              <button
                type="button"
                onClick={() => setMediaType(mediaType === 'PHOTO' ? 'TEXT' : 'PHOTO')}
                className={`p-2 rounded-lg text-xs font-medium flex items-center gap-1.5 transition cursor-pointer ${
                  mediaType === 'PHOTO' ? 'bg-[#18A66A]/15 text-[#0B3D2E]' : 'text-[#69736D] hover:bg-[#F7F8F7]'
                }`}
              >
                <Image className="w-4 h-4" /> Photo
              </button>
              <button
                type="button"
                onClick={() => setMediaType(mediaType === 'VIDEO' ? 'TEXT' : 'VIDEO')}
                className={`p-2 rounded-lg text-xs font-medium flex items-center gap-1.5 transition cursor-pointer ${
                  mediaType === 'VIDEO' ? 'bg-[#18A66A]/15 text-[#0B3D2E]' : 'text-[#69736D] hover:bg-[#F7F8F7]'
                }`}
              >
                <Video className="w-4 h-4" /> Vidéo
              </button>
            </div>

            <button
              type="submit"
              disabled={submitting || (!newContent && !mediaUrl)}
              className="py-1.5 px-4 bg-[#0B3D2E] hover:bg-[#18A66A] text-white text-xs font-medium rounded-lg transition disabled:opacity-50 cursor-pointer"
            >
              {submitting ? 'Publication...' : 'Publier'}
            </button>
          </div>
        </form>
      </div>

      {/* Feed list */}
      {loading ? (
        <div className="py-12 text-center text-xs text-[#69736D]">Chargement du fil d'actualités...</div>
      ) : error ? (
        <div className="p-4 bg-red-50 text-red-700 text-xs rounded-lg border border-red-200">{error}</div>
      ) : posts.length === 0 ? (
        /* Empty State */
        <div className="bg-white rounded-xl border border-[#E8ECEA] p-8 text-center">
          <p className="text-sm font-medium text-[#0A0A0A] mb-1">Aucune publication pour le moment.</p>
          <p className="text-xs text-[#69736D]">
            Les annonces et partages de la communauté scolaire apparaîtront ici.
          </p>
        </div>
      ) : (
        <div className="space-y-4">
          {posts.map((post) => (
            <article key={post.id} className="bg-white rounded-xl border border-[#E8ECEA] p-4 shadow-sm">
              <header className="flex items-center justify-between mb-3">
                <div className="flex items-center gap-2.5">
                  <div className="w-9 h-9 rounded-full bg-[#18A66A]/15 text-[#0B3D2E] font-semibold text-xs flex items-center justify-center">
                    {post.authorName.slice(0, 2).toUpperCase()}
                  </div>
                  <div>
                    <span className="text-xs font-semibold text-[#0A0A0A] block">{post.authorName}</span>
                    <span className="text-[10px] text-[#69736D] block">
                      {post.authorRole} · {new Date(post.createdAt).toLocaleDateString('fr-FR')}
                    </span>
                  </div>
                </div>
              </header>

              <p className="text-sm text-[#0A0A0A] whitespace-pre-line mb-3">{post.content}</p>

              {post.mediaUrl && (
                <div className="mb-3 rounded-lg overflow-hidden border border-[#E8ECEA] bg-[#F7F8F7]">
                  {post.mediaType === 'VIDEO' ? (
                    <video src={post.mediaUrl} controls className="w-full max-h-96 object-cover" />
                  ) : (
                    <img src={post.mediaUrl} alt="" className="w-full max-h-96 object-cover" />
                  )}
                </div>
              )}

              <footer className="flex items-center justify-between pt-2 border-t border-[#E8ECEA] text-xs text-[#69736D]">
                <div className="flex items-center gap-4">
                  <button
                    onClick={() => handleToggleLike(post.id)}
                    className={`flex items-center gap-1.5 transition cursor-pointer ${
                      post.hasLiked ? 'text-red-600 font-semibold' : 'hover:text-[#0A0A0A]'
                    }`}
                  >
                    <Heart className={`w-4 h-4 ${post.hasLiked ? 'fill-current' : ''}`} />
                    <span>{post.likesCount}</span>
                  </button>

                  <button
                    onClick={() => handleOpenComments(post.id)}
                    className="flex items-center gap-1.5 hover:text-[#0A0A0A] transition cursor-pointer"
                  >
                    <MessageSquare className="w-4 h-4" />
                    <span>{post.commentsCount} commentaires</span>
                  </button>
                </div>
              </footer>

              {/* Inlined comments drawer if selected */}
              {activePostId === post.id && (
                <div className="mt-4 pt-3 border-t border-[#E8ECEA] space-y-3">
                  <div className="space-y-2">
                    {loadingComments ? (
                      <div className="text-xs text-[#69736D]">Chargement des commentaires...</div>
                    ) : comments.length === 0 ? (
                      <div className="text-xs text-[#69736D]">Soyez le premier à commenter.</div>
                    ) : (
                      comments.map((c) => (
                        <div key={c.id} className="text-xs bg-[#F7F8F7] p-2.5 rounded-lg">
                          <span className="font-semibold text-[#0A0A0A] mr-2">{c.authorName}:</span>
                          <span className="text-[#69736D]">{c.content}</span>
                        </div>
                      ))
                    )}
                  </div>

                  <form onSubmit={handleAddComment} className="flex gap-2 pt-1">
                    <input
                      type="text"
                      placeholder="Écrire un commentaire..."
                      value={newComment}
                      onChange={(e) => setNewComment(e.target.value)}
                      className="flex-1 px-3 py-1.5 text-xs border border-[#E8ECEA] rounded-lg focus:outline-none focus:border-[#18A66A]"
                    />
                    <button
                      type="submit"
                      className="px-3 py-1.5 bg-[#0B3D2E] text-white text-xs font-medium rounded-lg hover:bg-[#18A66A] transition cursor-pointer"
                    >
                      <Send className="w-3.5 h-3.5" />
                    </button>
                  </form>
                </div>
              )}
            </article>
          ))}
        </div>
      )}
    </div>
  );
};
