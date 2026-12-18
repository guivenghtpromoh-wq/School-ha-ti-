import React, { useState, useEffect, useRef } from 'react';
import { useAuth } from '../../context/AuthContext';
import { useCall } from '../CallModal';
import { useToast } from '../../context/ToastContext';
import {
  apiFetch,
  getPrivateKey,
  encryptE2EEMessage,
  decryptE2EEMessage,
} from '../../api/client';
import { ShieldCheck, Send, Phone, Video, Lock, ChevronLeft } from '../icons/SchoolIcons';

export const MessagingCenter: React.FC = () => {
  const { user } = useAuth();
  const { startCall } = useCall();
  const { showToast } = useToast();

  const [conversations, setConversations] = useState<any[]>([]);
  const [activeConvId, setActiveConvId] = useState<string | null>(null);
  const [messages, setMessages] = useState<any[]>([]);
  const [decryptedTextMap, setDecryptedTextMap] = useState<Record<string, string>>({});
  const [inputText, setInputText] = useState('');
  const [loading, setLoading] = useState(false);
  const [sending, setSending] = useState(false);

  const messagesEndRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    async function loadConversations() {
      setLoading(true);
      try {
        const data = await apiFetch<any[]>('/conversations');
        const normalized = (Array.isArray(data) ? data : []).map((conversation) => {
          const peer = Array.isArray(conversation.members)
            ? conversation.members.find((member: any) => member.id !== user?.id)
            : null;
          return {
            ...conversation,
            peerId: peer?.id || conversation.peerId,
            peerName: peer?.fullName || conversation.peerName,
            peerPublicKey: peer?.publicKeyE2ee || conversation.peerPublicKey,
          };
        });
        setConversations(normalized);
        if (normalized.length > 0 && !activeConvId) {
          setActiveConvId(normalized[0].id);
        }
      } catch (err: any) {
        showToast(err.message || 'Erreur lors du chargement des conversations.', 'error');
      } finally {
        setLoading(false);
      }
    }
    loadConversations();
  }, []);

  const activeConv = conversations.find((c) => c.id === activeConvId);

  useEffect(() => {
    if (!activeConvId) return;
    async function loadMessages() {
      try {
        const data = await apiFetch<any[]>(`/conversations/${activeConvId}/messages`);
        setMessages(data || []);

        if (user) {
          const privKey = await getPrivateKey(user.id);
          if (privKey && activeConv?.peerPublicKey) {
            const decMap: Record<string, string> = {};
            for (const m of data || []) {
              if (m.ciphertext && m.iv) {
                const keyForThisMessage = m.senderId === user.id
                  ? activeConv.peerPublicKey
                  : m.senderPublicKey;
                if (!keyForThisMessage) {
                  decMap[m.id] = '[Clé de chiffrement indisponible]';
                  continue;
                }
                decMap[m.id] = await decryptE2EEMessage(
                  m.ciphertext,
                  m.iv,
                  privKey,
                  keyForThisMessage
                );
              } else {
                decMap[m.id] = m.content || '[Message chiffré]';
              }
            }
            setDecryptedTextMap(decMap);
          }
        }
      } catch (err: any) {
        showToast(err.message || 'Erreur de chargement des messages.', 'error');
      }
    }
    loadMessages();
  }, [activeConvId, activeConv]);

  useEffect(() => {
    messagesEndRef.current?.scrollIntoView({ behavior: 'smooth' });
  }, [messages, decryptedTextMap]);

  const handleSendMessage = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!inputText.trim() || !activeConvId || !user) return;

    setSending(true);
    try {
      const privKey = await getPrivateKey(user.id);
      if (!privKey || !user.publicKeyE2ee || !activeConv?.peerPublicKey) {
        throw new Error('Les clés de chiffrement de ce compte ou du destinataire ne sont pas disponibles. Le message n’a pas été envoyé.');
      }

      const encrypted = await encryptE2EEMessage(
        inputText,
        privKey,
        activeConv.peerPublicKey
      );

      const res = await apiFetch<any>(`/conversations/${activeConvId}/messages`, {
        method: 'POST',
        body: JSON.stringify({
          ciphertext: encrypted.ciphertext,
          iv: encrypted.iv,
          senderPublicKey: user.publicKeyE2ee,
        }),
      });

      setMessages((prev) => [...prev, res]);
      setDecryptedTextMap((prev) => ({ ...prev, [res.id]: inputText }));
      setInputText('');
    } catch (err: any) {
      showToast(err.message || 'Erreur lors de l’envoi.', 'error');
    } finally {
      setSending(false);
    }
  };

  return (
    <div className="n10-screen-messaging flex h-[calc(100dvh-190px)] min-h-[420px] flex-col overflow-hidden rounded-2xl border border-[#E3EAE5] bg-white shadow-none md:h-[calc(100vh-190px)] md:flex-row">
      {/* Conversations sidebar */}
      <div className={`w-full shrink-0 flex-col border-r border-[#E8ECEA] bg-[#F7F8F7]/30 md:flex md:w-80 ${activeConv ? "hidden" : "flex"}`}>
        <div className="p-4 border-b border-[#E8ECEA] flex items-center justify-between">
          <div className="flex items-center gap-2">
            <Lock className="w-4 h-4 text-[#18A66A]" />
            <h3 className="text-xs font-bold text-[#0A0A0A] uppercase tracking-wider">
              Messagerie E2EE
            </h3>
          </div>
          <span className="text-[10px] font-mono px-2 py-0.5 rounded-full bg-[#18A66A]/15 text-[#0B3D2E] font-bold">
            P-256
          </span>
        </div>

        <div className="flex-1 overflow-y-auto divide-y divide-[#E8ECEA]">
          {conversations.length === 0 ? (
            <div className="p-6 text-center text-xs text-[#69736D]">
              {loading ? 'Chargement...' : 'Aucune conversation.'}
            </div>
          ) : (
            conversations.map((c) => (
              <button
                key={c.id}
                onClick={() => setActiveConvId(c.id)}
                className={`w-full p-4 text-left transition flex items-center gap-3 cursor-pointer ${
                  activeConvId === c.id ? 'bg-white shadow-2xs font-semibold' : 'hover:bg-white/60'
                }`}
              >
                <div className="w-9 h-9 rounded-xl bg-[#0B3D2E] text-white flex items-center justify-center font-bold text-xs shrink-0">
                  {c.peerName ? c.peerName.charAt(0) : 'U'}
                </div>
                <div className="flex-1 min-w-0">
                  <div className="text-xs font-bold text-[#0A0A0A] truncate">
                    {c.peerName || 'Contact'}
                  </div>
                  <div className="text-[11px] text-[#69736D] truncate">
                    {c.lastMessage || 'Chiffrement de bout en bout'}
                  </div>
                </div>
              </button>
            ))
          )}
        </div>
      </div>

      {/* Chat pane */}
      {activeConv ? (
        <div className={`h-full min-w-0 flex-1 flex-col justify-between bg-white ${activeConv ? "flex" : "hidden md:flex"}`}>
          <div className="flex items-center justify-between gap-2 border-b border-[#E8ECEA] p-3.5">
            <div className="flex min-w-0 items-center gap-2.5">
              <button type="button" onClick={() => setActiveConvId(null)} className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl border border-[#E3EAE5] text-[#315C48] md:hidden" aria-label="Retour aux conversations"><ChevronLeft className="h-5 w-5" /></button>
            <div className="flex items-center gap-2.5">
              <div className="w-8 h-8 rounded-lg bg-[#18A66A]/20 text-[#0B3D2E] flex items-center justify-center font-bold text-xs">
                {activeConv.peerName ? activeConv.peerName.charAt(0) : 'C'}
              </div>
              <div>
                <h4 className="text-xs font-bold text-[#0A0A0A]">{activeConv.peerName || 'Contact'}</h4>
                <div className="flex items-center gap-1 text-[10px] text-[#18A66A]">
                  <ShieldCheck className="w-3 h-3" />
                  <span>Chiffré de bout en bout</span>
                </div>
              </div>
            </div>
            </div>

            <div className="flex shrink-0 items-center gap-1.5">
              <button
                onClick={() => startCall(activeConv.peerId, activeConv.peerName || 'Contact', 'AUDIO')}
                className="p-2 rounded-xl border border-[#E8ECEA] hover:bg-[#F7F8F7] text-[#0B3D2E] cursor-pointer"
                title="Appel audio WebRTC"
              >
                <Phone className="w-4 h-4" />
              </button>
              <button
                onClick={() => startCall(activeConv.peerId, activeConv.peerName || 'Contact', 'VIDEO')}
                className="p-2 rounded-xl border border-[#E8ECEA] hover:bg-[#F7F8F7] text-[#0B3D2E] cursor-pointer"
                title="Appel vidéo WebRTC"
              >
                <Video className="w-4 h-4" />
              </button>
            </div>
          </div>

          <div className="flex-1 overflow-y-auto p-4 space-y-3 bg-[#F7F8F7]/30">
            {messages.map((m) => {
              const isMine = m.senderId === user?.id;
              const text = decryptedTextMap[m.id] || m.content || '[Chiffré]';
              return (
                <div
                  key={m.id}
                  className={`flex flex-col ${isMine ? 'items-end' : 'items-start'}`}
                >
                  <div
                    className={`max-w-sm rounded-2xl px-4 py-2.5 text-xs shadow-2xs ${
                      isMine
                        ? 'bg-[#0B3D2E] text-white rounded-br-xs'
                        : 'bg-white border border-[#E8ECEA] text-[#0A0A0A] rounded-bl-xs'
                    }`}
                  >
                    <p className="leading-relaxed">{text}</p>
                    <span
                      className={`text-[9px] mt-1 block ${
                        isMine ? 'text-white/60' : 'text-[#69736D]'
                      }`}
                    >
                      {m.createdAt ? new Date(m.createdAt).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' }) : ''}
                    </span>
                  </div>
                </div>
              );
            })}
            <div ref={messagesEndRef} />
          </div>

          <form onSubmit={handleSendMessage} className="p-3 border-t border-[#E8ECEA] flex gap-2">
            <input
              type="text"
              placeholder="Écrivez un message chiffré..."
              value={inputText}
              onChange={(e) => setInputText(e.target.value)}
              className="flex-1 px-4 py-2.5 rounded-xl border border-[#E8ECEA] text-xs focus:border-[#18A66A] focus:outline-none"
            />
            <button
              type="submit"
              disabled={sending || !inputText.trim()}
              className="p-2.5 rounded-xl bg-[#0B3D2E] hover:bg-[#18A66A] text-white transition disabled:opacity-50 cursor-pointer"
            >
              <Send className="w-4 h-4" />
            </button>
          </form>
        </div>
      ) : (
        <div className="flex-1 flex items-center justify-center text-xs text-[#69736D] p-8">
          Sélectionnez une conversation pour échanger en toute confidentialité.
        </div>
      )}
    </div>
  );
};

export default MessagingCenter;
