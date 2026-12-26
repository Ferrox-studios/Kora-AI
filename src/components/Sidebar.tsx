import { useMemo, useState } from 'react';
import type { User } from 'firebase/auth';
import {
  Check,
  History,
  LogIn,
  LogOut,
  Mail,
  Pencil,
  Plus,
  Search,
  Trash2,
  X,
} from 'lucide-react';
import type { ChatThread } from '../types';
import { KoraMark } from './KoraMark';

interface SidebarProps {
  mobileOpen: boolean;
  onCloseMobile: () => void;
  user: User | null;
  authLoading: boolean;
  authError: string | null;
  onSignIn: () => void;
  onSignOut: () => void;
  chats: ChatThread[];
  chatsLoading: boolean;
  activeChatId: string | null;
  onSelectChat: (chatId: string) => void;
  onNewChat: () => void;
  onRenameChat: (chatId: string, newTitle: string) => void;
  onDeleteChat: (chatId: string) => void;
  onOpenSupport: () => void;
}

interface GroupedChats {
  label: string;
  items: ChatThread[];
}

function groupChatsByDate(chats: ChatThread[]): GroupedChats[] {
  const now = new Date();
  const startOfToday = new Date(now.getFullYear(), now.getMonth(), now.getDate()).getTime();
  const startOfYesterday = startOfToday - 86_400_000;
  const startOfLast7Days = startOfToday - 7 * 86_400_000;

  const today: ChatThread[] = [];
  const yesterday: ChatThread[] = [];
  const lastWeek: ChatThread[] = [];
  const older: ChatThread[] = [];

  for (const chat of chats) {
    if (chat.updatedAt >= startOfToday) {
      today.push(chat);
    } else if (chat.updatedAt >= startOfYesterday) {
      yesterday.push(chat);
    } else if (chat.updatedAt >= startOfLast7Days) {
      lastWeek.push(chat);
    } else {
      older.push(chat);
    }
  }

  return [
    { label: 'Today', items: today },
    { label: 'Yesterday', items: yesterday },
    { label: 'Previous 7 days', items: lastWeek },
    { label: 'Older', items: older },
  ].filter((g) => g.items.length > 0);
}

export function Sidebar({
  mobileOpen,
  onCloseMobile,
  user,
  authLoading,
  authError,
  onSignIn,
  onSignOut,
  chats,
  chatsLoading,
  activeChatId,
  onSelectChat,
  onNewChat,
  onRenameChat,
  onDeleteChat,
  onOpenSupport,
}: SidebarProps) {
  const [hovered, setHovered] = useState(false);
  const [searchQuery, setSearchQuery] = useState('');
  const [editingId, setEditingId] = useState<string | null>(null);
  const [draftTitle, setDraftTitle] = useState('');

  const isExpanded = hovered || mobileOpen || editingId !== null;

  const filteredChats = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    if (!q) return chats;
    return chats.filter(
      (c) =>
        c.title.toLowerCase().includes(q) ||
        c.lastMessagePreview.toLowerCase().includes(q)
    );
  }, [chats, searchQuery]);

  const groups = useMemo(() => groupChatsByDate(filteredChats), [filteredChats]);

  const startEditing = (chat: ChatThread) => {
    setEditingId(chat.id);
    setDraftTitle(chat.title);
  };

  const commitEditing = () => {
    if (editingId && draftTitle.trim()) {
      onRenameChat(editingId, draftTitle.trim());
    }
    setEditingId(null);
    setDraftTitle('');
  };

  return (
    <>
      {mobileOpen && (
        <div
          className="fixed inset-0 z-30 bg-black/50 backdrop-blur-sm md:hidden"
          onClick={onCloseMobile}
          aria-hidden="true"
        />
      )}

      <div
        className={`fixed top-3 bottom-3 left-3 z-40 transition-transform duration-300 ease-[cubic-bezier(0.16,1,0.3,1)] ${
          mobileOpen
            ? 'translate-x-0'
            : '-translate-x-[135%] md:translate-x-0'
        }`}
      >
        <aside
          onMouseEnter={() => setHovered(true)}
          onMouseLeave={() => {
            if (editingId === null) setHovered(false);
          }}
          onFocus={() => setHovered(true)}
          className={`h-full flex flex-col rounded-[22px] liquid-glass-rail kora-motion-layer overflow-hidden ${
            mobileOpen
              ? 'w-[236px]'
              : isExpanded
                ? 'w-[236px]'
                : 'w-[54px]'
          }`}
          aria-label="Sidebar navigation"
        >
          {/* Top brand mark (only place Kora logo + name live) */}
          <div className="flex items-center justify-between px-[9px] pt-2.5 pb-2 shrink-0">
            <button
              type="button"
              onClick={() => {
                onNewChat();
                onCloseMobile();
              }}
              className="flex items-center gap-2.5 h-9 rounded-xl cursor-pointer min-w-0"
              title="Kora"
              aria-label="Kora home"
            >
              <KoraMark className="w-9 h-9" />
              <span
                className={`font-display text-[15px] font-semibold tracking-tight text-white whitespace-nowrap transition-opacity duration-200 ${
                  isExpanded ? 'opacity-100 delay-75' : 'opacity-0 pointer-events-none'
                }`}
              >
                Kora
              </span>
            </button>

            {mobileOpen && (
              <button
                type="button"
                onClick={onCloseMobile}
                className="md:hidden w-8 h-8 rounded-xl liquid-glass-btn flex items-center justify-center text-white/75 hover:text-white cursor-pointer shrink-0"
                aria-label="Close sidebar"
              >
                <X className="w-4 h-4" />
              </button>
            )}
          </div>

          {/* Actions */}
          <div className="px-[9px] space-y-2 shrink-0">
            <button
              type="button"
              onClick={() => {
                onNewChat();
                onCloseMobile();
              }}
              title="New chat"
              aria-label="New chat"
              className={`w-full h-9 rounded-xl liquid-glass-btn flex items-center text-white/90 hover:text-white cursor-pointer overflow-hidden ${
                isExpanded ? 'px-2.5 gap-2.5 justify-start' : 'justify-center'
              }`}
            >
              <Plus className="w-4 h-4 shrink-0" />
              {isExpanded && (
                <span className="text-[13px] font-medium whitespace-nowrap">
                  New chat
                </span>
              )}
            </button>

            {user && chats.length > 0 && (
              isExpanded ? (
                <div className="relative">
                  <Search className="w-3.5 h-3.5 absolute left-2.5 top-1/2 -translate-y-1/2 text-white/45 pointer-events-none" />
                  <input
                    type="text"
                    value={searchQuery}
                    onChange={(e) => setSearchQuery(e.target.value)}
                    placeholder="Search chats"
                    aria-label="Search chats"
                    className="w-full h-8 pl-8 pr-6 rounded-xl bg-white/[0.06] border border-white/[0.1] focus:border-white/[0.28] focus:bg-white/[0.1] text-xs text-white placeholder:text-white/40 focus:outline-none transition-colors"
                  />
                  {searchQuery && (
                    <button
                      type="button"
                      onClick={() => setSearchQuery('')}
                      className="absolute right-2 top-1/2 -translate-y-1/2 p-0.5 text-white/45 hover:text-white cursor-pointer"
                      aria-label="Clear search"
                    >
                      <X className="w-3 h-3" />
                    </button>
                  )}
                </div>
              ) : (
                <div
                  className="w-9 h-9 mx-auto rounded-xl liquid-glass-btn flex items-center justify-center text-white/70"
                  title="Search chats"
                  aria-hidden="true"
                >
                  <Search className="w-4 h-4" />
                </div>
              )
            )}

            {!isExpanded && (
              <div
                className="w-9 h-9 mx-auto rounded-xl liquid-glass-btn flex items-center justify-center text-white/70"
                title="History"
                aria-hidden="true"
              >
                <History className="w-4 h-4" />
              </div>
            )}
          </div>

          {/* Expanded history list */}
          <div
            className={`flex-1 min-h-0 overflow-y-auto px-2.5 py-3 kora-scroll transition-opacity duration-200 ${
              isExpanded ? 'opacity-100 delay-75' : 'opacity-0 pointer-events-none'
            }`}
          >
            {isExpanded && (
              !user ? (
                <div className="px-2 py-2">
                  <p className="text-[11px] font-medium text-white/75 mb-1">
                    History
                  </p>
                  <p className="text-[11px] leading-relaxed text-white/45">
                    Sign in with Google to save and revisit your past chats.
                  </p>
                </div>
              ) : chatsLoading ? (
                <div className="space-y-1.5 px-1" aria-label="Loading history">
                  {[0, 1, 2, 3].map((idx) => (
                    <div
                      key={idx}
                      className="h-8 rounded-lg bg-white/[0.06] animate-pulse"
                    />
                  ))}
                </div>
              ) : groups.length === 0 ? (
                <div className="px-2 py-2 text-[11px] text-white/45 leading-relaxed">
                  {searchQuery
                    ? 'No chats match your search.'
                    : 'Your saved chats will appear here.'}
                </div>
              ) : (
                <div className="space-y-4 pb-2">
                  {groups.map((group) => (
                    <div key={group.label}>
                      <p className="px-2 pb-1 text-[10.5px] font-medium text-white/40 whitespace-nowrap">
                        {group.label}
                      </p>
                      <ul className="space-y-0.5">
                        {group.items.map((chat) => {
                          const isActive = chat.id === activeChatId;
                          const isEditing = chat.id === editingId;

                          return (
                            <li key={chat.id} className="group relative">
                              {isEditing ? (
                                <div className="flex items-center gap-1 px-2 py-1 rounded-lg bg-white/[0.12] border border-white/[0.3]">
                                  <input
                                    type="text"
                                    value={draftTitle}
                                    onChange={(e) => setDraftTitle(e.target.value)}
                                    onKeyDown={(e) => {
                                      if (e.key === 'Enter') commitEditing();
                                      if (e.key === 'Escape') {
                                        setEditingId(null);
                                        setDraftTitle('');
                                      }
                                    }}
                                    autoFocus
                                    className="flex-1 min-w-0 bg-transparent text-xs text-white focus:outline-none"
                                  />
                                  <button
                                    type="button"
                                    onClick={commitEditing}
                                    className="p-0.5 text-white hover:opacity-80 cursor-pointer"
                                    aria-label="Save title"
                                  >
                                    <Check className="w-3.5 h-3.5" />
                                  </button>
                                </div>
                              ) : (
                                <div
                                  className={`flex items-center rounded-lg transition-colors ${
                                    isActive
                                      ? 'bg-white/[0.15] text-white border border-white/[0.16]'
                                      : 'text-white/75 border border-transparent hover:bg-white/[0.08] hover:text-white'
                                  }`}
                                >
                                  <button
                                    type="button"
                                    onClick={() => {
                                      onSelectChat(chat.id);
                                      onCloseMobile();
                                    }}
                                    className="flex-1 min-w-0 text-left px-2 py-1.5 text-[12.5px] truncate cursor-pointer"
                                    title={chat.title}
                                  >
                                    {chat.title}
                                  </button>

                                  <div
                                    className={`flex items-center pr-1 gap-0.5 shrink-0 transition-opacity ${
                                      isActive
                                        ? 'opacity-100'
                                        : 'opacity-0 group-hover:opacity-100 focus-within:opacity-100'
                                    }`}
                                  >
                                    <button
                                      type="button"
                                      onClick={(e) => {
                                        e.stopPropagation();
                                        startEditing(chat);
                                      }}
                                      className="p-1 rounded hover:bg-white/10 text-white/55 hover:text-white cursor-pointer"
                                      aria-label="Rename chat"
                                    >
                                      <Pencil className="w-3 h-3" />
                                    </button>
                                    <button
                                      type="button"
                                      onClick={(e) => {
                                        e.stopPropagation();
                                        onDeleteChat(chat.id);
                                      }}
                                      className="p-1 rounded hover:bg-white/10 text-white/55 hover:text-red-300 cursor-pointer"
                                      aria-label="Delete chat"
                                    >
                                      <Trash2 className="w-3 h-3" />
                                    </button>
                                  </div>
                                </div>
                              )}
                            </li>
                          );
                        })}
                      </ul>
                    </div>
                  ))}
                </div>
              )
            )}
          </div>

          {/* Support & account footer */}
          <div className="px-[9px] py-2.5 border-t border-white/[0.08] shrink-0 space-y-2">

            <button
              type="button"
              onClick={() => {
                onOpenSupport();
                onCloseMobile();
              }}
              title="Support"
              aria-label="Contact support"
              className={`w-full h-9 rounded-xl liquid-glass-btn text-white/80 hover:text-white flex items-center cursor-pointer overflow-hidden ${
                isExpanded ? 'px-2.5 gap-2.5 justify-start' : 'justify-center'
              }`}
            >
              <Mail className="w-4 h-4 shrink-0" />
              {isExpanded && (
                <span className="text-[13px] font-medium whitespace-nowrap">
                  Support
                </span>
              )}
            </button>

            {authError && isExpanded && (
              <p className="text-[11px] text-red-300 px-1 leading-snug">
                {authError}
              </p>
            )}

            {authLoading ? (
              <div className="w-9 h-9 rounded-xl bg-white/[0.08] animate-pulse" />
            ) : user ? (
              <div
                className={`flex items-center ${
                  isExpanded ? 'justify-between gap-2' : 'justify-center'
                }`}
              >
                <div className="flex items-center gap-2.5 min-w-0">
                  {user.photoURL ? (
                    <img
                      src={user.photoURL}
                      alt={user.displayName || 'Account avatar'}
                      referrerPolicy="no-referrer"
                      className="w-9 h-9 rounded-xl object-cover shrink-0 border border-white/20"
                    />
                  ) : (
                    <div className="w-9 h-9 rounded-xl liquid-glass-btn text-white flex items-center justify-center text-xs font-semibold shrink-0">
                      {(user.displayName || user.email || 'U').slice(0, 1).toUpperCase()}
                    </div>
                  )}
                  {isExpanded && (
                    <p className="text-xs font-medium text-white truncate whitespace-nowrap">
                      {user.displayName || 'Signed in'}
                    </p>
                  )}
                </div>

                {isExpanded && (
                  <button
                    type="button"
                    onClick={onSignOut}
                    className="w-8 h-8 rounded-xl liquid-glass-btn text-white/75 hover:text-white flex items-center justify-center cursor-pointer shrink-0"
                    title="Sign out"
                    aria-label="Sign out"
                  >
                    <LogOut className="w-3.5 h-3.5" />
                  </button>
                )}
              </div>
            ) : (
              <button
                type="button"
                onClick={onSignIn}
                title="Sign in with Google"
                aria-label="Sign in with Google"
                className={`w-full h-9 rounded-xl liquid-glass-btn text-white flex items-center cursor-pointer overflow-hidden ${
                  isExpanded ? 'px-2.5 gap-2.5 justify-start' : 'justify-center'
                }`}
              >
                <LogIn className="w-4 h-4 shrink-0" />
                {isExpanded && (
                  <span className="text-[13px] font-medium whitespace-nowrap">
                    Sign in
                  </span>
                )}
              </button>
            )}
          </div>
        </aside>
      </div>
    </>
  );
}
