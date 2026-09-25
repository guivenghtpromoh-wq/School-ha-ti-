import React, { useState, useEffect, useRef } from 'react';
import { useAuth } from '../../context/AuthContext.tsx';
import { useCall } from '../../context/CallContext.tsx';
import { Conversation, E2EEMessage, User } from '../../types/index.ts';
import { apiRequest } from '../../api/client.ts';
import {
  encryptMessage,
  decryptMessage,
  loadPrivateKey,
  detectPeerKeyChange,
  trustPeerKey,
} from '../../utils/crypto.ts';
import { Phone, Video, Send, ShieldCheck, UserPlus, Lock, AlertTriangle } from 'lucide-react';
import { useToast } from '../../context/ToastContext.tsx';

export const MessagingCenter: React.FC = () => {
  const { user } = useAuth();
  const { startCall } = useCall();
  const { showToast } = useToast();

  const [conversations, setConversations] = useState<Conversation[]>([]);
  const [activeConv, setActiveConv] = useState<Conversation | null>(null);
  const [messages, setMessages] = useState<E2EEMessage[]>([]);
  const [inputMessage, setInputMessage] = useState('');
  const [loading, setLoading] = useState(true);
  const [sending, setSending] = useState(false);
  const [keyWarning, setKeyWarning] = useState<{
    previousFingerprint?: string;
    currentFingerprint: string;
    peerId: string;
    peerPublicKeyJwk: string;
  } | null>(null);

  // New conversation modal / search
  const [showSearchModal, setShowSearchModal] = useState(false);
  const [searchQuery, setSearchQuery] = useState('');
  const [directoryUsers, setDirectoryUsers] = useState<User[]>([]);

  const messagesEndRef = useRef<HTMLDivElement>(null);

  const fetchConversations = async () => {
    try {
      setLoading(true);
      const data = await apiRequest<Conversation[]>('/conversations');
      setConversations(data);
      if (data.length > 0 && !activeConv) {
        setActiveConv(data[0]);
      }
    } catch (err) {
      console.error(err);
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    fetchConversations();
  }, []);

  // Fetch and decrypt messages when active conversation changes
  useEffect(() => {
    if (!activeConv || !user) return;

    let isSubscribed = true;

    const loadAndDecryptMessages = async () => {
      try {
        const rawList = await apiRequest<E2EEMessage[]>(`/conversations/${activeConv.id}/messages`);
        const myPrivKey = await loadPrivateKey(user.id);

        const otherMember = activeConv.members.find((m) => m.id !== user.id);

        const decryptedList: E2EEMessage[] = [];
        for (const msg of rawList) {
          let text = '[Chiffré E2EE]';
          if (myPrivKey) {
            // If I sent it or received it
            const partnerPublicKey =
              msg.senderId === user.id ? otherMember?.publicKeyE2ee : msg.senderPublicKey;

            if (partnerPublicKey) {
              text = await decryptMessage(msg.ciphertext, msg.iv, myPrivKey, partnerPublicKey);
            }
          }
          decryptedList.push({ ...msg, decryptedText: text });
        }

        if (isSubscribed) {
          setMessages(decryptedList);
          setTimeout(() => messagesEndRef.current?.scrollIntoView({ behavior: 'smooth' }), 100);
        }
      } catch (err) {
        console.error('Failed to load messages', err);
      }
    };

    const otherMember = activeConv.members.find((m) => m.id !== user.id);
    if (otherMember && otherMember.publicKeyE2ee) {
      detectPeerKeyChange(otherMember.id, otherMember.publicKeyE2ee).then((res) => {
        if (isSubscribed) {
          if (res.changed) {
            setKeyWarning({
              previousFingerprint: res.previousFingerprint,
              currentFingerprint: res.currentFingerprint,
              peerId: otherMember.id,
              peerPublicKeyJwk: otherMember.publicKeyE2ee,
            });
          } else {
            setKeyWarning(null);
          }
        }
      });
    } else {
      setKeyWarning(null);
    }

    loadAndDecryptMessages();
    const interval = setInterval(loadAndDecryptMessages, 5000); // Poll for new encrypted messages

    return () => {
      isSubscribed = false;
      clearInterval(interval);
    };
  }, [activeConv, user]);

  const handleTrustKey = async () => {
    if (!keyWarning) return;
    try {
      await trustPeerKey(keyWarning.peerId, keyWarning.peerPublicKeyJwk);
      setKeyWarning(null);
      showToast('Nouvelle clé publique de chiffrement vérifiée et approuvée.', 'success');
    } catch (err: any) {
      showToast(err.message || 'Erreur lors de la validation de la clé.', 'error');
    }
  };

  const handleSendMessage = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!inputMessage.trim() || !activeConv || !user) return;

    if (keyWarning) {
      showToast("Veuillez approuver ou rejeter la nouvelle clé publique de l'interlocuteur avant d'envoyer un message.", 'error');
      return;
    }

    const myPrivKey = await loadPrivateKey(user.id);
    const otherMember = activeConv.members.find((m) => m.id !== user.id);

    if (!myPrivKey || !otherMember || !otherMember.publicKeyE2ee) {
      showToast("Impossible de chiffrer : clé publique du destinataire ou clé privée locale indisponible.", 'error');
      return;
    }

    setSending(true);
    try {
      // 1. Client-Side E2EE Encryption
      const { ciphertext, iv } = await encryptMessage(
        inputMessage.trim(),
        myPrivKey,
        otherMember.publicKeyE2ee
      );

      // 2. Transmit only ciphertext and public keys to server
      const created = await apiRequest<E2EEMessage>(`/conversations/${activeConv.id}/messages`, {
        method: 'POST',
        body: JSON.stringify({
          ciphertext,
          iv,
          senderPublicKey: user.publicKeyE2ee,
        }),
      });

      // 3. Update local state with cleartext
      setMessages((prev) => [...prev, { ...created, decryptedText: inputMessage.trim() }]);
      setInputMessage('');
      setTimeout(() => messagesEndRef.current?.scrollIntoView({ behavior: 'smooth' }), 100);
    } catch (err: any) {
      showToast(err.message || "Erreur d'envoi chiffré.", 'error');
    } finally {
      setSending(false);
    }
  };

  const handleSearchUsers = async (q: string) => {
    setSearchQuery(q);
    try {
      const data = await apiRequest<User[]>(`/users/search?q=${encodeURIComponent(q)}`);
      setDirectoryUsers(data);
    } catch (err) {
      console.error(err);
    }
  };

  const handleStartNewConv = async (targetUser: User) => {
    try {
      const conv = await apiRequest<Conversation>('/conversations', {
        method: 'POST',
        body: JSON.stringify({ recipientId: targetUser.id }),
      });
      setShowSearchModal(false);
      await fetchConversations();
      setActiveConv(conv);
    } catch (err: any) {
      showToast(err.message, 'error');
    }
  };

  const partner = activeConv?.members.find((m) => m.id !== user?.id);

  return (
    <div className="bg-white rounded-xl border border-[#E8ECEA] overflow-hidden shadow-sm h-[calc(100vh-12rem)] flex">
      {/* Left Conversations Sidebar */}
      <div className="w-80 border-r border-[#E8ECEA] flex flex-col bg-[#F7F8F7]">
        <div className="p-3.5 border-b border-[#E8ECEA] flex items-center justify-between">
          <span className="text-xs font-bold text-[#0A0A0A] uppercase tracking-wider">Messages chiffrés</span>
          <button
            onClick={() => {
              setShowSearchModal(true);
              handleSearchUsers('');
            }}
            className="p-1.5 rounded-lg bg-white border border-[#E8ECEA] hover:border-[#18A66A] text-[#0B3D2E] transition cursor-pointer"
            title="Nouvelle conversation"
          >
            <UserPlus className="w-4 h-4" />
          </button>
        </div>

        <div className="flex-1 overflow-y-auto p-2 space-y-1">
          {loading ? (
            <div className="p-4 text-center text-xs text-[#69736D]">Chargement...</div>
          ) : conversations.length === 0 ? (
            <div className="p-4 text-center text-xs text-[#69736D]">
              Aucune conversation. Cliquez sur + pour démarrer un échange.
            </div>
          ) : (
            conversations.map((c) => {
              const other = c.members.find((m) => m.id !== user?.id);
              const isSelected = activeConv?.id === c.id;
              return (
                <button
                  key={c.id}
                  onClick={() => setActiveConv(c)}
                  className={`w-full text-left p-2.5 rounded-lg flex items-center gap-3 transition cursor-pointer ${
                    isSelected ? 'bg-white shadow-sm border border-[#E8ECEA]' : 'hover:bg-white/60'
                  }`}
                >
                  <div className="w-9 h-9 rounded-full bg-[#0B3D2E] text-white flex items-center justify-center font-semibold text-xs shrink-0">
                    {(other?.fullName || c.name || 'SH').slice(0, 2).toUpperCase()}
                  </div>
                  <div className="flex-1 min-w-0">
                    <span className="text-xs font-semibold text-[#0A0A0A] truncate block">
                      {other?.fullName || c.name || 'Conversation'}
                    </span>
                    <span className="text-[10px] text-[#69736D] truncate block">
                      {other?.role} · Chiffrement E2EE actif
                    </span>
                  </div>
                </button>
              );
            })
          )}
        </div>
      </div>

      {/* Right Chat Panel */}
      <div className="flex-1 flex flex-col bg-white">
        {activeConv && partner ? (
          <>
            {/* Header with Call buttons and E2EE status */}
            <header className="p-3.5 border-b border-[#E8ECEA] flex items-center justify-between">
              <div className="flex items-center gap-2.5">
                <div className="w-9 h-9 rounded-full bg-[#18A66A]/20 text-[#0B3D2E] font-semibold text-xs flex items-center justify-center">
                  {partner.fullName.slice(0, 2).toUpperCase()}
                </div>
                <div>
                  <h3 className="text-xs font-bold text-[#0A0A0A]">{partner.fullName}</h3>
                  {keyWarning ? (
                    <div className="flex items-center gap-1 text-[10px] text-amber-700 font-medium">
                      <AlertTriangle className="w-3 h-3 text-amber-600" />
                      <span>Clé non vérifiée — Sécurité non garantie</span>
                    </div>
                  ) : (
                    <div className="flex items-center gap-1 text-[10px] text-[#18A66A]">
                      <ShieldCheck className="w-3 h-3" />
                      <span>Chiffré de bout en bout (ECDH / AES-256)</span>
                    </div>
                  )}
                </div>
              </div>

              {/* Real Audio / Video WebRTC call triggers */}
              <div className="flex items-center gap-2">
                <button
                  onClick={() => startCall(partner.id, partner.fullName, 'AUDIO')}
                  className="p-2 rounded-lg text-[#0B3D2E] hover:bg-[#F7F8F7] border border-[#E8ECEA] transition cursor-pointer"
                  title="Appel audio"
                >
                  <Phone className="w-4 h-4" />
                </button>
                <button
                  onClick={() => startCall(partner.id, partner.fullName, 'VIDEO')}
                  className="p-2 rounded-lg text-[#0B3D2E] hover:bg-[#F7F8F7] border border-[#E8ECEA] transition cursor-pointer"
                  title="Appel vidéo"
                >
                  <Video className="w-4 h-4" />
                </button>
              </div>
            </header>

            {/* MITM Security Warning Banner if peer key changed */}
            {keyWarning && (
              <div className="bg-amber-50 border-b border-amber-200 p-3.5 px-4 flex flex-col sm:flex-row items-start justify-between gap-3 text-amber-900 animate-fadeIn">
                <div className="flex items-start gap-2.5">
                  <AlertTriangle className="w-5 h-5 text-amber-600 shrink-0 mt-0.5" />
                  <div>
                    <h4 className="text-xs font-bold text-amber-950">
                      Avertissement de sécurité E2EE : La clé publique de cet interlocuteur a changé
                    </h4>
                    <p className="text-[11px] text-amber-800 mt-0.5">
                      L'empreinte enregistrée pour cet utilisateur a été modifiée. Cela peut être dû à un renouvellement légitime ou à une tentative d'interception.
                    </p>
                    <div className="mt-1.5 font-mono text-[10px] space-y-0.5 bg-amber-100/70 p-2 rounded border border-amber-200">
                      <div>Ancienne empreinte : <span className="font-bold">{keyWarning.previousFingerprint}</span></div>
                      <div>Nouvelle empreinte : <span className="font-bold">{keyWarning.currentFingerprint}</span></div>
                    </div>
                  </div>
                </div>
                <div className="flex items-center gap-2 shrink-0 self-end sm:self-center">
                  <button
                    onClick={handleTrustKey}
                    className="px-3 py-1.5 bg-[#0B3D2E] hover:bg-[#18A66A] text-white text-xs font-semibold rounded-lg shadow-xs transition cursor-pointer"
                  >
                    Faire confiance à la nouvelle clé
                  </button>
                  <button
                    onClick={() => {
                      setActiveConv(null);
                      setKeyWarning(null);
                    }}
                    className="px-3 py-1.5 bg-white border border-amber-300 text-amber-800 hover:bg-amber-100 text-xs font-medium rounded-lg transition cursor-pointer"
                  >
                    Fermer
                  </button>
                </div>
              </div>
            )}

            {/* Messages body */}
            <div className="flex-1 overflow-y-auto p-4 space-y-3 bg-[#F7F8F7]/50">
              <div className="text-center my-2">
                <span className="inline-flex items-center gap-1 px-3 py-1 bg-white border border-[#E8ECEA] rounded-full text-[10px] text-[#69736D]">
                  <Lock className="w-3 h-3 text-[#18A66A]" /> Les messages de cette conversation sont chiffrés de bout en bout.
                </span>
              </div>

              {messages.map((m) => {
                const isMe = m.senderId === user?.id;
                return (
                  <div key={m.id} className={`flex ${isMe ? 'justify-end' : 'justify-start'}`}>
                    <div
                      className={`max-w-md px-3.5 py-2 rounded-xl text-xs ${
                        isMe
                          ? 'bg-[#0B3D2E] text-white rounded-br-none'
                          : 'bg-white border border-[#E8ECEA] text-[#0A0A0A] rounded-bl-none'
                      }`}
                    >
                      <p className="whitespace-pre-line">{m.decryptedText || '[Message chiffré]'}</p>
                      <span
                        className={`text-[9px] mt-1 block text-right ${
                          isMe ? 'text-white/60' : 'text-[#69736D]'
                        }`}
                      >
                        {new Date(m.createdAt).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })}
                      </span>
                    </div>
                  </div>
                );
              })}
              <div ref={messagesEndRef} />
            </div>

            {/* Message input footer */}
            <footer className="p-3 border-t border-[#E8ECEA] bg-white">
              <form onSubmit={handleSendMessage} className="flex gap-2">
                <input
                  type="text"
                  placeholder={keyWarning ? "Validez la nouvelle clé de chiffrement pour envoyer un message..." : "Écrire un message chiffré..."}
                  disabled={Boolean(keyWarning)}
                  value={inputMessage}
                  onChange={(e) => setInputMessage(e.target.value)}
                  className="flex-1 px-3.5 py-2 text-xs border border-[#E8ECEA] rounded-lg focus:outline-none focus:border-[#18A66A] disabled:bg-gray-100 disabled:cursor-not-allowed"
                />
                <button
                  type="submit"
                  disabled={sending || !inputMessage.trim() || Boolean(keyWarning)}
                  className="px-4 py-2 bg-[#0B3D2E] hover:bg-[#18A66A] text-white rounded-lg text-xs font-medium transition cursor-pointer disabled:opacity-50 flex items-center gap-1.5 disabled:cursor-not-allowed"
                >
                  <Send className="w-3.5 h-3.5" />
                </button>
              </form>
            </footer>
          </>
        ) : (
          <div className="flex-1 flex flex-col items-center justify-center p-8 text-center text-xs text-[#69736D]">
            <Lock className="w-8 h-8 text-[#A8B0AC] mb-2" />
            <p className="font-semibold text-[#0A0A0A]">Messagerie privée chiffrée</p>
            <p className="mt-1 max-w-xs">
              Sélectionnez une conversation ou initiez un échange avec un membre de votre établissement.
            </p>
          </div>
        )}
      </div>

      {/* Directory Search Modal */}
      {showSearchModal && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/40 backdrop-blur-xs p-4">
          <div className="bg-white rounded-xl border border-[#E8ECEA] max-w-md w-full p-5 shadow-xl">
            <h3 className="text-sm font-bold text-[#0A0A0A] mb-3">Nouvelle conversation chiffrée</h3>
            <input
              type="text"
              placeholder="Rechercher par nom ou matricule..."
              value={searchQuery}
              onChange={(e) => handleSearchUsers(e.target.value)}
              className="w-full px-3 py-2 text-xs border border-[#E8ECEA] rounded-lg focus:outline-none focus:border-[#18A66A] mb-3"
            />
            <div className="max-h-60 overflow-y-auto space-y-1">
              {directoryUsers.length === 0 ? (
                <div className="text-xs text-[#69736D] text-center py-4">Aucun utilisateur trouvé.</div>
              ) : (
                directoryUsers.map((u) => (
                  <button
                    key={u.id}
                    onClick={() => handleStartNewConv(u)}
                    className="w-full text-left p-2 rounded-lg hover:bg-[#F7F8F7] flex items-center justify-between transition cursor-pointer"
                  >
                    <div>
                      <span className="text-xs font-semibold text-[#0A0A0A] block">{u.fullName}</span>
                      <span className="text-[10px] text-[#69736D]">{u.role} · {u.institutionalId}</span>
                    </div>
                    <span className="text-xs text-[#18A66A] font-medium">Contacter</span>
                  </button>
                ))
              )}
            </div>
            <div className="mt-4 pt-3 border-t border-[#E8ECEA] text-right">
              <button
                onClick={() => setShowSearchModal(false)}
                className="px-3 py-1.5 text-xs text-[#69736D] hover:text-[#0A0A0A] cursor-pointer"
              >
                Fermer
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
