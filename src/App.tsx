import { useCallback, useEffect, useRef, useState } from 'react';
import {
  onAuthStateChanged,
  signInWithPopup,
  signOut,
  type User,
} from 'firebase/auth';
import { Check, Copy, PanelLeft, RefreshCw } from 'lucide-react';
import {
  auth,
  createChatThread,
  deleteChatThread,
  ensureUserProfile,
  googleProvider,
  listChatMessages,
  listUserChats,
  makeId,
  saveChatMessage,
  updateChatActivity,
  updateChatMessage,
  updateChatTitle,
} from './lib/firebase';
import { generateChatTitle, streamChatCompletion } from './lib/api';
import type { ChatMessage, ChatThread } from './types';
import { Sidebar } from './components/Sidebar';
import { Composer } from './components/Composer';
import { MarkdownContent } from './components/MarkdownContent';
import { SpaceBackdrop } from './components/SpaceBackdrop';
import { CosmicThinking } from './components/CosmicThinking';
import { SupportModal } from './components/SupportModal';
import { initLiquidGlassDeformation } from './lib/liquidGlass';

function getPreview(text: string): string {
  const flat = text.replace(/\s+/g, ' ').trim();
  return flat.length > 160 ? `${flat.slice(0, 157)}...` : flat;
}

export default function App() {
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);
  const [supportOpen, setSupportOpen] = useState(false);

  // Auth state
  const [user, setUser] = useState<User | null>(null);
  const [authReady, setAuthReady] = useState(false);
  const [authError, setAuthError] = useState<string | null>(null);

  // Chats & messages
  const [chats, setChats] = useState<ChatThread[]>([]);
  const [chatsLoading, setChatsLoading] = useState(false);
  const [activeChatId, setActiveChatId] = useState<string | null>(null);
  const [messages, setMessages] = useState<ChatMessage[]>([]);
  const [messagesLoading, setMessagesLoading] = useState(false);

  // Composer & UI state
  const [input, setInput] = useState('');
  const [busy, setBusy] = useState(false);
  const [copiedId, setCopiedId] = useState<string | null>(null);
  const [statusNotice, setStatusNotice] = useState<string | null>(null);

  const abortRef = useRef<AbortController | null>(null);
  const scrollEndRef = useRef<HTMLDivElement | null>(null);
  const messagesRef = useRef<ChatMessage[]>([]);
  const activeChatIdRef = useRef<string | null>(null);
  const userRef = useRef<User | null>(null);

  useEffect(() => {
    messagesRef.current = messages;
  }, [messages]);

  useEffect(() => {
    activeChatIdRef.current = activeChatId;
  }, [activeChatId]);

  useEffect(() => {
    userRef.current = user;
  }, [user]);

  // Subtle cursor-velocity motion blur + cosmic parallax + liquid glass deformation
  useEffect(() => {
    const cleanupGlass = initLiquidGlassDeformation();

    const prefersReduced =
      typeof window !== 'undefined' &&
      window.matchMedia?.('(prefers-reduced-motion: reduce)').matches;
    if (prefersReduced) {
      return cleanupGlass;
    }

    const root = document.documentElement;
    let lastX = window.innerWidth / 2;
    let lastY = window.innerHeight / 2;
    let lastT = performance.now();
    let targetBlur = 0;
    let currentBlur = 0;
    let targetPx = 0;
    let targetPy = 0;
    let currentPx = 0;
    let currentPy = 0;
    let rafId = 0;

    const onPointerMove = (e: PointerEvent) => {
      const now = performance.now();
      const dt = Math.max(8, now - lastT);
      const dx = e.clientX - lastX;
      const dy = e.clientY - lastY;
      const speed = Math.hypot(dx, dy) / dt;

      const blur = Math.min(1.55, Math.max(0, (speed - 0.3) * 0.62));
      targetBlur = Math.max(targetBlur * 0.68, blur);

      const nx = e.clientX / Math.max(1, window.innerWidth) - 0.5;
      const ny = e.clientY / Math.max(1, window.innerHeight) - 0.5;
      targetPx = -nx * 16;
      targetPy = -ny * 11;

      lastX = e.clientX;
      lastY = e.clientY;
      lastT = now;
    };

    const tick = () => {
      targetBlur *= 0.84;
      if (targetBlur < 0.015) targetBlur = 0;

      currentBlur += (targetBlur - currentBlur) * 0.22;
      if (currentBlur < 0.01) currentBlur = 0;

      currentPx += (targetPx - currentPx) * 0.075;
      currentPy += (targetPy - currentPy) * 0.075;

      root.style.setProperty('--kora-motion-blur', `${currentBlur.toFixed(2)}px`);
      root.style.setProperty('--kora-px', `${currentPx.toFixed(1)}px`);
      root.style.setProperty('--kora-py', `${currentPy.toFixed(1)}px`);

      rafId = window.requestAnimationFrame(tick);
    };

    window.addEventListener('pointermove', onPointerMove, { passive: true });
    rafId = window.requestAnimationFrame(tick);

    return () => {
      cleanupGlass();
      window.removeEventListener('pointermove', onPointerMove);
      window.cancelAnimationFrame(rafId);
      root.style.setProperty('--kora-motion-blur', '0px');
      root.style.setProperty('--kora-px', '0px');
      root.style.setProperty('--kora-py', '0px');
    };
  }, []);

  const scrollToBottom = useCallback((behavior: ScrollBehavior = 'smooth') => {
    scrollEndRef.current?.scrollIntoView({ behavior, block: 'end' });
  }, []);

  useEffect(() => {
    scrollToBottom(busy ? 'auto' : 'smooth');
  }, [messages.length, busy, scrollToBottom]);

  const loadChatsForUser = useCallback(async (uid: string) => {
    setChatsLoading(true);
    try {
      const list = await listUserChats(uid);
      setChats(list);
    } catch {
      setStatusNotice('Could not load chat history right now.');
    } finally {
      setChatsLoading(false);
    }
  }, []);

  const persistGuestChatIfNeeded = useCallback(
    async (signedInUser: User) => {
      const currentMessages = messagesRef.current;
      const currentChatId = activeChatIdRef.current;
      if (currentMessages.length === 0) return;

      const hasPersistedChat = Boolean(
        currentChatId && currentMessages.every((m) => m.ownerId === signedInUser.uid)
      );
      if (hasPersistedChat) return;

      const newChatId = makeId('chat');
      const firstUser = currentMessages.find((m) => m.role === 'user');
      const fallbackTitle = getPreview(firstUser?.content || 'New chat').slice(0, 48) || 'New chat';
      const lastMsg = currentMessages[currentMessages.length - 1];
      const preview = getPreview(lastMsg?.content || '');

      try {
        await createChatThread(signedInUser.uid, newChatId, fallbackTitle, preview, 0);
        const migrated: ChatMessage[] = [];
        for (const msg of currentMessages) {
          if (msg.streaming || msg.error) continue;
          const nextMsg: ChatMessage = {
            ...msg,
            id: msg.id || makeId('msg'),
            chatId: newChatId,
            ownerId: signedInUser.uid,
            kind: 'text',
          };
          await saveChatMessage(signedInUser.uid, newChatId, nextMsg);
          migrated.push(nextMsg);
        }
        await updateChatActivity(signedInUser.uid, newChatId, preview, migrated.length);
        setActiveChatId(newChatId);
        setMessages(migrated);
        await loadChatsForUser(signedInUser.uid);
      } catch {
        setStatusNotice('Could not save your current guest chat to your account.');
      }
    },
    [loadChatsForUser]
  );

  useEffect(() => {
    const unsubscribe = onAuthStateChanged(auth, async (nextUser) => {
      setUser(nextUser);
      setAuthReady(true);
      setAuthError(null);

      if (nextUser) {
        try {
          await ensureUserProfile({
            uid: nextUser.uid,
            displayName: nextUser.displayName,
            photoURL: nextUser.photoURL,
          });
          await persistGuestChatIfNeeded(nextUser);
          await loadChatsForUser(nextUser.uid);
        } catch {
          setStatusNotice('Signed in, but syncing history encountered an issue.');
        }
      } else {
        setChats([]);
      }
    });
    return unsubscribe;
  }, [loadChatsForUser, persistGuestChatIfNeeded]);

  useEffect(() => {
    if (!statusNotice) return;
    const t = window.setTimeout(() => setStatusNotice(null), 7000);
    return () => window.clearTimeout(t);
  }, [statusNotice]);

  const handleSignIn = async () => {
    setAuthError(null);
    try {
      await signInWithPopup(auth, googleProvider);
    } catch (err) {
      const code = (err as { code?: string })?.code || '';
      if (code === 'auth/popup-closed-by-user' || code === 'auth/cancelled-popup-request') {
        return;
      }
      console.error('Firebase Auth sign-in failed:', err);
      const host = typeof window !== 'undefined' ? window.location.hostname : 'this domain';
      let message = `Sign in could not be completed${code ? ` (${code})` : ''}.`;
      if (code === 'auth/unauthorized-domain') {
        message = `Sign-in is not authorized for ${host}. Add this domain in Firebase Console → Authentication → Settings → Authorized domains (auth/unauthorized-domain).`;
      } else if (code === 'auth/popup-blocked') {
        message = 'Your browser blocked the sign-in popup. Please allow popups for this site and try again.';
      } else if (code === 'auth/operation-not-allowed') {
        message = 'Google Sign-In is currently disabled in Firebase Authentication (auth/operation-not-allowed).';
      } else if (code === 'auth/network-request-failed') {
        message = 'Network error during sign-in. Please check your connection and try again.';
      }
      setAuthError(message);
      setStatusNotice(message);
    }
  };

  const handleSignOut = async () => {
    abortRef.current?.abort();
    setBusy(false);
    try {
      await signOut(auth);
      setActiveChatId(null);
      setMessages([]);
      setChats([]);
    } catch {
      setStatusNotice('Sign out failed. Please try again.');
    }
  };

  const handleNewChat = () => {
    abortRef.current?.abort();
    setBusy(false);
    setActiveChatId(null);
    setMessages([]);
    setInput('');
  };

  const handleSelectChat = async (chatId: string) => {
    if (chatId === activeChatId && !busy) return;
    abortRef.current?.abort();
    setBusy(false);
    setActiveChatId(chatId);

    const currentUser = userRef.current;
    if (!currentUser) return;

    setMessagesLoading(true);
    try {
      const loaded = await listChatMessages(currentUser.uid, chatId);
      setMessages(loaded);
    } catch {
      setStatusNotice('Could not open this conversation.');
    } finally {
      setMessagesLoading(false);
    }
  };

  const handleRenameChat = async (chatId: string, newTitle: string) => {
    const clean = newTitle.trim().slice(0, 120);
    if (!clean) return;
    setChats((prev) =>
      prev.map((c) => (c.id === chatId ? { ...c, title: clean, updatedAt: Date.now() } : c))
    );
    const currentUser = userRef.current;
    if (currentUser) {
      try {
        await updateChatTitle(currentUser.uid, chatId, clean);
      } catch {
        setStatusNotice('Could not rename this chat.');
        void loadChatsForUser(currentUser.uid);
      }
    }
  };

  const handleDeleteChat = async (chatId: string) => {
    const currentUser = userRef.current;
    setChats((prev) => prev.filter((c) => c.id !== chatId));
    if (activeChatId === chatId) {
      setActiveChatId(null);
      setMessages([]);
    }
    if (currentUser) {
      try {
        await deleteChatThread(currentUser.uid, chatId);
      } catch {
        setStatusNotice('Could not delete this chat.');
        void loadChatsForUser(currentUser.uid);
      }
    }
  };

  const handleStop = () => {
    abortRef.current?.abort();
  };

  const sendPrompt = async (rawText: string, regenerateAssistantId?: string) => {
    const prompt = rawText.trim();
    if (!prompt || busy) return;

    const currentUser = userRef.current;
    const ownerId = currentUser?.uid ?? 'guest';

    let chatId = activeChatIdRef.current;
    const isBrandNewChat = !chatId;
    if (!chatId) {
      chatId = makeId('chat');
      setActiveChatId(chatId);
      activeChatIdRef.current = chatId;
    }

    const now = Date.now();
    const initialTitle = getPreview(prompt).slice(0, 48) || 'New chat';

    let userMsg: ChatMessage | null = null;
    let assistantMsg: ChatMessage;
    let baseHistory: ChatMessage[];

    if (regenerateAssistantId) {
      const idx = messagesRef.current.findIndex((m) => m.id === regenerateAssistantId);
      if (idx === -1) return;
      assistantMsg = {
        ...messagesRef.current[idx],
        kind: 'text',
        content: '',
        streaming: true,
        error: false,
      };
      baseHistory = messagesRef.current.slice(0, idx);
      setMessages((prev) => prev.map((m) => (m.id === regenerateAssistantId ? assistantMsg : m)));
    } else {
      userMsg = {
        id: makeId('msg'),
        chatId,
        ownerId,
        role: 'user',
        kind: 'text',
        content: prompt,
        createdAt: now,
      };
      assistantMsg = {
        id: makeId('msg'),
        chatId,
        ownerId,
        role: 'assistant',
        kind: 'text',
        content: '',
        createdAt: now + 1,
        streaming: true,
      };
      baseHistory = [...messagesRef.current, userMsg];
      setMessages([...baseHistory, assistantMsg]);
      setInput('');
    }

    setBusy(true);

    if (currentUser && isBrandNewChat) {
      setChats((prev) => [
        {
          id: chatId!,
          ownerId: currentUser.uid,
          title: initialTitle,
          lastMessagePreview: getPreview(prompt),
          messageCount: 1,
          createdAt: now,
          updatedAt: now,
        },
        ...prev,
      ]);
      try {
        await createChatThread(currentUser.uid, chatId, initialTitle, getPreview(prompt), 0);
      } catch {
        setStatusNotice('Could not create chat in history.');
      }
    }

    if (currentUser && userMsg) {
      try {
        await saveChatMessage(currentUser.uid, chatId, userMsg);
      } catch {
        setStatusNotice('Could not save your message to history.');
      }
    }

    const titlePromise = isBrandNewChat ? generateChatTitle(prompt) : Promise.resolve(undefined);
    const controller = new AbortController();
    abortRef.current = controller;

    try {
      let streamedText = '';
      await streamChatCompletion(
        baseHistory,
        (delta) => {
          streamedText += delta;
          setMessages((prev) =>
            prev.map((m) =>
              m.id === assistantMsg.id ? { ...m, content: streamedText } : m
            )
          );
        },
        controller.signal
      );

      const finalContent = streamedText.trim();
      const finalMsg: ChatMessage = {
        ...assistantMsg,
        kind: 'text',
        content: finalContent || 'I did not receive a reply. Please try again.',
        streaming: false,
        error: !finalContent,
      };

      setMessages((prev) => prev.map((m) => (m.id === assistantMsg.id ? finalMsg : m)));

      if (currentUser && !finalMsg.error) {
        const resolvedTitle = await titlePromise;
        if (regenerateAssistantId) {
          await updateChatMessage(currentUser.uid, chatId, assistantMsg.id, finalMsg.content);
        } else {
          await saveChatMessage(currentUser.uid, chatId, finalMsg);
        }
        const finalCount = baseHistory.length + 1;
        await updateChatActivity(
          currentUser.uid,
          chatId,
          getPreview(finalMsg.content),
          finalCount,
          resolvedTitle
        );
        setChats((prev) => {
          const exists = prev.some((c) => c.id === chatId);
          const updated: ChatThread = {
            id: chatId!,
            ownerId: currentUser.uid,
            title:
              resolvedTitle ||
              prev.find((c) => c.id === chatId)?.title ||
              initialTitle,
            lastMessagePreview: getPreview(finalMsg.content),
            messageCount: finalCount,
            createdAt: prev.find((c) => c.id === chatId)?.createdAt || now,
            updatedAt: Date.now(),
          };
          return exists
            ? [updated, ...prev.filter((c) => c.id !== chatId)]
            : [updated, ...prev];
        });
      }
    } catch (err) {
      const isAborted =
        controller.signal.aborted ||
        (err instanceof Error && err.name === 'AbortError');

      if (isAborted) {
        const partial = messagesRef.current.find((m) => m.id === assistantMsg.id);
        setMessages((prev) =>
          prev.map((m) =>
            m.id === assistantMsg.id
              ? { ...m, streaming: false, content: partial?.content || '' }
              : m
          )
        );
        if (currentUser && partial?.content) {
          try {
            if (regenerateAssistantId) {
              await updateChatMessage(currentUser.uid, chatId, assistantMsg.id, partial.content);
            } else {
              await saveChatMessage(currentUser.uid, chatId, {
                ...assistantMsg,
                content: partial.content,
                streaming: false,
              });
            }
            await updateChatActivity(
              currentUser.uid,
              chatId,
              getPreview(partial.content),
              baseHistory.length + 1
            );
          } catch {
            // ignore
          }
        }
      } else {
        const errorMessage =
          err instanceof Error
            ? err.message
            : 'Something went wrong while contacting Kora.';
        setMessages((prev) =>
          prev.map((m) =>
            m.id === assistantMsg.id
              ? { ...m, content: errorMessage, streaming: false, error: true }
              : m
          )
        );
      }
    } finally {
      abortRef.current = null;
      setBusy(false);
    }
  };

  const handleCopyMessage = async (msg: ChatMessage) => {
    try {
      await navigator.clipboard.writeText(msg.content);
      setCopiedId(msg.id);
      window.setTimeout(() => setCopiedId(null), 1800);
    } catch {
      // clipboard unavailable
    }
  };

  const handleRegenerate = (assistantMsg: ChatMessage) => {
    const idx = messages.findIndex((m) => m.id === assistantMsg.id);
    if (idx <= 0) return;
    const prevUser = [...messages.slice(0, idx)].reverse().find((m) => m.role === 'user');
    if (!prevUser) return;
    void sendPrompt(prevUser.content, assistantMsg.id);
  };

  const isEmpty = messages.length === 0 && !messagesLoading;

  return (
    <div className="relative h-screen w-full overflow-hidden bg-[#030408] text-[#F2F4F8]">
      <SpaceBackdrop />

      <Sidebar
        mobileOpen={mobileMenuOpen}
        onCloseMobile={() => setMobileMenuOpen(false)}
        user={user}
        authLoading={!authReady}
        authError={authError}
        onSignIn={handleSignIn}
        onSignOut={handleSignOut}
        chats={chats}
        chatsLoading={chatsLoading}
        activeChatId={activeChatId}
        onSelectChat={handleSelectChat}
        onNewChat={handleNewChat}
        onRenameChat={handleRenameChat}
        onDeleteChat={handleDeleteChat}
        onOpenSupport={() => setSupportOpen(true)}
      />

      <button
        type="button"
        onClick={() => setMobileMenuOpen(true)}
        className="md:hidden fixed top-3 left-3 z-20 w-9 h-9 rounded-xl liquid-glass-btn flex items-center justify-center text-white/85 cursor-pointer"
        aria-label="Open menu"
      >
        <PanelLeft className="w-4 h-4" />
      </button>

      <main className="relative z-10 h-full w-full flex flex-col md:pl-[74px] kora-motion-layer">
        {statusNotice && (
          <div className="pt-4 px-4 shrink-0">
            <div className="max-w-[680px] mx-auto px-4 py-2 rounded-xl text-xs liquid-glass text-white/85">
              {statusNotice}
            </div>
          </div>
        )}

        {isEmpty ? (
          <div className="flex-1 flex flex-col items-center justify-center px-2">
            <Composer
              value={input}
              onChange={setInput}
              onSubmit={() => void sendPrompt(input)}
              onStop={handleStop}
              busy={busy}
              centered
            />
          </div>
        ) : (
          <>
            <div className="flex-1 min-h-0 overflow-y-auto kora-scroll">
              {messagesLoading ? (
                <div className="max-w-[680px] mx-auto px-4 py-14 space-y-6">
                  <div className="flex justify-end">
                    <div className="h-10 w-52 rounded-2xl liquid-glass animate-pulse" />
                  </div>
                  <div className="space-y-2.5 max-w-lg">
                    <div className="h-4 w-full rounded bg-white/10 animate-pulse" />
                    <div className="h-4 w-5/6 rounded bg-white/10 animate-pulse" />
                  </div>
                </div>
              ) : (
                <div className="max-w-[680px] mx-auto px-4 pt-12 pb-8 space-y-7">
                  {messages.map((msg) => {
                    if (msg.role === 'user') {
                      return (
                        <div key={msg.id} className="flex justify-end">
                          <div className="max-w-[82%] sm:max-w-[74%] rounded-[20px] px-4 py-2.5 liquid-glass text-[14.5px] leading-relaxed text-white whitespace-pre-wrap break-words">
                            {msg.content}
                          </div>
                        </div>
                      );
                    }

                    const isStreamingText = Boolean(msg.streaming);

                    return (
                      <div key={msg.id} className="group">
                        <div className="min-w-0">
                          {msg.error ? (
                            <div className="space-y-2">
                              <p className="text-[14.5px] text-red-300 leading-relaxed">
                                {msg.content}
                              </p>
                              <button
                                type="button"
                                onClick={() => handleRegenerate(msg)}
                                disabled={busy}
                                className="inline-flex items-center gap-1.5 text-xs font-medium text-white/65 hover:text-white transition-colors cursor-pointer"
                              >
                                <RefreshCw className="w-3.5 h-3.5" />
                                <span>Try again</span>
                              </button>
                            </div>
                          ) : isStreamingText && !msg.content ? (
                            <CosmicThinking label="Thinking" />
                          ) : (
                            <MarkdownContent
                              content={msg.content}
                              streaming={isStreamingText}
                            />
                          )}

                          {!msg.streaming && !msg.error && (
                            <div className="mt-2.5 flex items-center gap-3 opacity-80 sm:opacity-0 sm:group-hover:opacity-100 focus-within:opacity-100 transition-opacity text-xs text-white/45">
                              <button
                                type="button"
                                onClick={() => void handleCopyMessage(msg)}
                                className="inline-flex items-center gap-1 hover:text-white transition-colors cursor-pointer"
                                aria-label="Copy response"
                              >
                                {copiedId === msg.id ? (
                                  <>
                                    <Check className="w-3.5 h-3.5" />
                                    <span>Copied</span>
                                  </>
                                ) : (
                                  <>
                                    <Copy className="w-3.5 h-3.5" />
                                    <span>Copy</span>
                                  </>
                                )}
                              </button>

                              <button
                                type="button"
                                onClick={() => handleRegenerate(msg)}
                                disabled={busy}
                                className="inline-flex items-center gap-1 hover:text-white disabled:opacity-40 transition-colors cursor-pointer"
                                aria-label="Regenerate response"
                              >
                                <RefreshCw className="w-3.5 h-3.5" />
                                <span>Regenerate</span>
                              </button>
                            </div>
                          )}
                        </div>
                      </div>
                    );
                  })}

                  <div ref={scrollEndRef} />
                </div>
              )}
            </div>

            <div className="shrink-0">
              <Composer
                value={input}
                onChange={setInput}
                onSubmit={() => void sendPrompt(input)}
                onStop={handleStop}
                busy={busy}
              />
            </div>
          </>
        )}
      </main>

      {supportOpen && <SupportModal onClose={() => setSupportOpen(false)} />}
    </div>
  );
}
