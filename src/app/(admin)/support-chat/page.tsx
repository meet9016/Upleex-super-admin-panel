"use client";

import React, { useCallback, useEffect, useRef, useState } from "react";
import {
  Bot,
  CheckCircle2,
  Headset,
  Loader2,
  Mail,
  MessageSquare,
  Phone,
  RefreshCw,
  RotateCcw,
  Search,
  Send,
  User as UserIcon,
} from "lucide-react";
import { apiService } from "@/services/api";
import { toast } from "react-toastify";

interface SupportConversation {
  _id: string;
  sessionId: string;
  userId?: string | null;
  displayName: string;
  email?: string;
  phone?: string;
  status: "open" | "resolved";
  mode: "bot" | "admin";
  lastMessage: string;
  lastMessageBy: "user" | "bot" | "admin";
  lastMessageAt: string;
  unreadByAdmin: number;
  unreadByUser: number;
}

interface SupportMessage {
  _id: string;
  conversationId: string;
  senderType: "user" | "bot" | "admin";
  senderName?: string;
  message: string;
  createdAt: string;
}

const formatRelativeTime = (dateStr?: string) => {
  if (!dateStr) return "";
  const date = new Date(dateStr);
  if (Number.isNaN(date.getTime())) return "";
  const now = new Date();
  const diffMs = now.getTime() - date.getTime();
  const diffMin = Math.floor(diffMs / 60000);
  if (diffMin < 1) return "Just now";
  if (diffMin < 60) return `${diffMin}m ago`;
  const diffHr = Math.floor(diffMin / 60);
  if (diffHr < 24) return `${diffHr}h ago`;
  return date.toLocaleDateString("en-IN", { day: "2-digit", month: "short" });
};

const formatTime = (dateStr?: string) => {
  if (!dateStr) return "";
  const d = new Date(dateStr);
  if (Number.isNaN(d.getTime())) return "";
  return d.toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" });
};

export default function SupportChatPage() {
  const [conversations, setConversations] = useState<SupportConversation[]>([]);
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [selectedConv, setSelectedConv] = useState<SupportConversation | null>(null);
  const [messages, setMessages] = useState<SupportMessage[]>([]);
  const [searchText, setSearchText] = useState("");
  const [statusFilter, setStatusFilter] = useState<"all" | "open" | "resolved">("all");
  const [loadingList, setLoadingList] = useState(true);
  const [loadingMessages, setLoadingMessages] = useState(false);
  const [replyText, setReplyText] = useState("");
  const [sending, setSending] = useState(false);
  const [updatingStatus, setUpdatingStatus] = useState(false);

  const selectedIdRef = useRef<string | null>(null);
  const messagesEndRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    selectedIdRef.current = selectedId;
  }, [selectedId]);

  const scrollToBottom = useCallback(() => {
    setTimeout(() => {
      messagesEndRef.current?.scrollIntoView({ behavior: "smooth" });
    }, 60);
  }, []);

  const fetchConversations = useCallback(
    async (silent = false) => {
      try {
        if (!silent) setLoadingList(true);
        const res = (await apiService.getSupportConversations({
          search: searchText || undefined,
          status: statusFilter,
        })) as any;
        if (res?.success) {
          const list: SupportConversation[] = res.data || [];
          setConversations(list);
          if (selectedIdRef.current) {
            const match = list.find((c) => c._id === selectedIdRef.current);
            if (match) setSelectedConv(match);
          }
        }
      } catch {
        if (!silent) toast.error("Failed to load support chats");
      } finally {
        if (!silent) setLoadingList(false);
      }
    },
    [searchText, statusFilter]
  );

  useEffect(() => {
    fetchConversations(false);
  }, [fetchConversations]);

  const selectConversation = useCallback(
    async (convId: string) => {
      setSelectedId(convId);
      setLoadingMessages(true);
      try {
        const res = (await apiService.getSupportConversationMessages(convId)) as any;
        if (res?.success && res?.data) {
          setSelectedConv(res.data.conversation);
          setMessages(res.data.messages || []);
          setConversations((prev) =>
            prev.map((c) => (c._id === convId ? { ...c, unreadByAdmin: 0 } : c))
          );
          scrollToBottom();
        }
      } catch {
        toast.error("Failed to load conversation messages");
      } finally {
        setLoadingMessages(false);
      }
    },
    [scrollToBottom]
  );

  // Listen to real-time socket events dispatched by SocketHandler
  useEffect(() => {
    const onUserMessage = (e: Event) => {
      const detail = (e as CustomEvent).detail;
      const incomingConv: SupportConversation | undefined = detail?.conversation;
      const incomingMsg: SupportMessage | undefined = detail?.message;
      const botReply: SupportMessage | undefined = detail?.botReply;

      if (!incomingConv) {
        fetchConversations(true);
        return;
      }

      const isCurrentlySelected = selectedIdRef.current === incomingConv._id;

      setConversations((prev) => {
        const exists = prev.some((c) => c._id === incomingConv._id);
        const updated = isCurrentlySelected
          ? { ...incomingConv, unreadByAdmin: 0 }
          : incomingConv;
        const filtered = exists
          ? prev.map((c) => (c._id === incomingConv._id ? updated : c))
          : [updated, ...prev];
        return [...filtered].sort(
          (a, b) =>
            new Date(b.lastMessageAt).getTime() - new Date(a.lastMessageAt).getTime()
        );
      });

      if (isCurrentlySelected) {
        setSelectedConv({ ...incomingConv, unreadByAdmin: 0 });
        setMessages((prev) => {
          const next = [...prev];
          if (incomingMsg && !next.some((m) => m._id === incomingMsg._id)) {
            next.push(incomingMsg);
          }
          if (botReply && !next.some((m) => m._id === botReply._id)) {
            next.push(botReply);
          }
          return next;
        });
        scrollToBottom();
        // Mark read in backend silently
        apiService.getSupportConversationMessages(incomingConv._id).catch(() => {});
      } else {
        toast.info(`New chat message from ${incomingConv.displayName}`, {
          toastId: `chat_${incomingConv._id}`,
        });
      }
    };

    const onConvUpdated = (e: Event) => {
      const detail = (e as CustomEvent).detail;
      const updatedConv: SupportConversation | undefined = detail?.conversation;
      const newMsg: SupportMessage | undefined = detail?.message;

      if (!updatedConv) return;

      setConversations((prev) => {
        const exists = prev.some((c) => c._id === updatedConv._id);
        const list = exists
          ? prev.map((c) => (c._id === updatedConv._id ? updatedConv : c))
          : [updatedConv, ...prev];
        return [...list].sort(
          (a, b) =>
            new Date(b.lastMessageAt).getTime() - new Date(a.lastMessageAt).getTime()
        );
      });

      if (selectedIdRef.current === updatedConv._id) {
        setSelectedConv(updatedConv);
        if (newMsg) {
          setMessages((prev) => {
            if (prev.some((m) => m._id === newMsg._id)) return prev;
            return [...prev, newMsg];
          });
          scrollToBottom();
        }
      }
    };

    window.addEventListener("support_chat_user_message", onUserMessage);
    window.addEventListener("support_chat_conversation_updated", onConvUpdated);
    return () => {
      window.removeEventListener("support_chat_user_message", onUserMessage);
      window.removeEventListener("support_chat_conversation_updated", onConvUpdated);
    };
  }, [fetchConversations, scrollToBottom]);

  const handleSendReply = async (e?: React.FormEvent) => {
    if (e) e.preventDefault();
    if (!selectedId || !replyText.trim() || sending) return;

    const text = replyText.trim();
    setReplyText("");
    setSending(true);

    try {
      const res = (await apiService.replySupportConversation(selectedId, text)) as any;
      if (res?.success && res?.data) {
        const { conversation: updatedConv, message: adminMsg } = res.data;
        if (updatedConv) {
          setSelectedConv(updatedConv);
          setConversations((prev) =>
            prev
              .map((c) => (c._id === updatedConv._id ? updatedConv : c))
              .sort(
                (a, b) =>
                  new Date(b.lastMessageAt).getTime() -
                  new Date(a.lastMessageAt).getTime()
              )
          );
        }
        if (adminMsg) {
          setMessages((prev) => {
            if (prev.some((m) => m._id === adminMsg._id)) return prev;
            return [...prev, adminMsg];
          });
        }
        scrollToBottom();
      }
    } catch (error: any) {
      toast.error(error?.message || "Failed to send reply");
      setReplyText(text);
    } finally {
      setSending(false);
    }
  };

  const handleToggleStatus = async () => {
    if (!selectedConv || updatingStatus) return;
    const nextStatus = selectedConv.status === "open" ? "resolved" : "open";
    setUpdatingStatus(true);
    try {
      const res = (await apiService.updateSupportConversationStatus(
        selectedConv._id,
        nextStatus,
        nextStatus === "open" ? "admin" : undefined
      )) as any;
      if (res?.success && res?.data) {
        setSelectedConv(res.data);
        setConversations((prev) =>
          prev.map((c) => (c._id === res.data._id ? res.data : c))
        );
        toast.success(
          nextStatus === "resolved" ? "Conversation marked resolved" : "Conversation reopened"
        );
      }
    } catch {
      toast.error("Failed to update status");
    } finally {
      setUpdatingStatus(false);
    }
  };

  const handleKeyDown = (e: React.KeyboardEvent<HTMLTextAreaElement>) => {
    if (e.key === "Enter" && !e.shiftKey) {
      e.preventDefault();
      handleSendReply();
    }
  };

  const totalUnread = conversations.reduce((sum, c) => sum + (c.unreadByAdmin || 0), 0);

  return (
    <div className="space-y-4">
      <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-2">
        <div>
          <h1 className="text-2xl font-bold text-slate-800 flex items-center gap-2.5">
            <span>Support Chat</span>
            {totalUnread > 0 && (
              <span className="px-2.5 py-0.5 text-xs font-bold bg-red-500 text-white rounded-full">
                {totalUnread} unread
              </span>
            )}
          </h1>
          <p className="text-sm text-slate-500">
            Live conversations from the User Panel chatbot
          </p>
        </div>
        <button
          type="button"
          onClick={() => fetchConversations(false)}
          className="inline-flex items-center gap-2 px-3.5 py-2 text-sm font-medium bg-white border border-slate-200 rounded-xl text-slate-700 hover:bg-slate-50 transition-colors cursor-pointer self-start"
        >
          <RefreshCw size={15} className={loadingList ? "animate-spin" : ""} />
          Refresh
        </button>
      </div>

      <div className="bg-white border border-slate-200 rounded-2xl shadow-sm overflow-hidden grid grid-cols-1 lg:grid-cols-12 h-[calc(100vh-200px)] min-h-[540px]">
        {/* Left Conversation List */}
        <div className="lg:col-span-4 border-b lg:border-b-0 lg:border-r border-slate-200 flex flex-col h-full min-h-0">
          <div className="p-3.5 border-b border-slate-100 space-y-2.5 shrink-0">
            <div className="relative">
              <Search
                size={16}
                className="absolute left-3 top-1/2 -translate-y-1/2 text-slate-400"
              />
              <input
                type="text"
                placeholder="Search user name, phone, email..."
                value={searchText}
                onChange={(e) => setSearchText(e.target.value)}
                className="w-full pl-9 pr-3 py-2 text-sm bg-slate-50 border border-slate-200 rounded-xl focus:outline-none focus:border-blue-500"
              />
            </div>

            <div className="flex gap-1.5">
              {(["all", "open", "resolved"] as const).map((tab) => (
                <button
                  key={tab}
                  type="button"
                  onClick={() => setStatusFilter(tab)}
                  className={`flex-1 py-1.5 text-xs font-semibold rounded-lg capitalize transition-colors cursor-pointer ${
                    statusFilter === tab
                      ? "bg-blue-600 text-white"
                      : "bg-slate-100 text-slate-600 hover:bg-slate-200"
                  }`}
                >
                  {tab}
                </button>
              ))}
            </div>
          </div>

          <div className="flex-1 overflow-y-auto divide-y divide-slate-100">
            {loadingList ? (
              <div className="h-48 flex items-center justify-center text-slate-400 gap-2">
                <Loader2 size={18} className="animate-spin" />
                <span className="text-sm">Loading chats...</span>
              </div>
            ) : conversations.length === 0 ? (
              <div className="h-64 flex flex-col items-center justify-center text-center px-6">
                <div className="w-12 h-12 rounded-full bg-slate-100 flex items-center justify-center mb-3">
                  <MessageSquare size={22} className="text-slate-400" />
                </div>
                <p className="text-sm font-medium text-slate-700">No conversations yet</p>
                <p className="text-xs text-slate-400 mt-1">
                  User messages from the chatbot will appear here in real time.
                </p>
              </div>
            ) : (
              conversations.map((conv) => {
                const isSelected = selectedId === conv._id;
                const initials = (conv.displayName || "U")
                  .split(" ")
                  .map((p) => p[0])
                  .join("")
                  .slice(0, 2)
                  .toUpperCase();

                return (
                  <button
                    key={conv._id}
                    type="button"
                    onClick={() => selectConversation(conv._id)}
                    className={`w-full text-left p-3.5 hover:bg-slate-50 transition-colors flex items-start gap-3 cursor-pointer ${
                      isSelected ? "bg-blue-50/70 border-l-4 border-l-blue-600" : ""
                    }`}
                  >
                    <div className="w-10 h-10 rounded-full bg-gradient-to-br from-indigo-500 to-blue-600 text-white font-bold text-xs flex items-center justify-center shrink-0">
                      {initials}
                    </div>
                    <div className="flex-1 min-w-0">
                      <div className="flex items-center justify-between gap-2">
                        <p className="text-sm font-semibold text-slate-800 truncate">
                          {conv.displayName}
                        </p>
                        <span className="text-[11px] text-slate-400 whitespace-nowrap">
                          {formatRelativeTime(conv.lastMessageAt)}
                        </span>
                      </div>

                      {(conv.phone || conv.email) && (
                        <p className="text-[11px] text-slate-400 truncate">
                          {conv.phone || conv.email}
                        </p>
                      )}

                      <div className="flex items-center justify-between gap-2 mt-1">
                        <p className="text-xs text-slate-600 truncate">
                          {conv.lastMessageBy === "admin" && (
                            <span className="text-blue-600 font-medium">You: </span>
                          )}
                          {conv.lastMessage || "Started a conversation"}
                        </p>
                        {conv.unreadByAdmin > 0 && (
                          <span className="px-1.5 py-0.5 min-w-[20px] text-center text-[10px] font-bold bg-red-500 text-white rounded-full shrink-0">
                            {conv.unreadByAdmin}
                          </span>
                        )}
                      </div>

                      <div className="flex items-center gap-1.5 mt-1.5">
                        <span
                          className={`text-[10px] font-medium px-2 py-0.5 rounded-full ${
                            conv.mode === "admin"
                              ? "bg-emerald-100 text-emerald-700"
                              : "bg-indigo-100 text-indigo-700"
                          }`}
                        >
                          {conv.mode === "admin" ? "Live Admin" : "Bot Mode"}
                        </span>
                        <span
                          className={`text-[10px] font-medium px-2 py-0.5 rounded-full ${
                            conv.status === "resolved"
                              ? "bg-slate-200 text-slate-600"
                              : "bg-amber-100 text-amber-700"
                          }`}
                        >
                          {conv.status === "resolved" ? "Resolved" : "Open"}
                        </span>
                        {!conv.userId && (
                          <span className="text-[10px] font-medium px-2 py-0.5 rounded-full bg-slate-100 text-slate-500">
                            Guest
                          </span>
                        )}
                      </div>
                    </div>
                  </button>
                );
              })
            )}
          </div>
        </div>

        {/* Right Chat Thread */}
        <div className="lg:col-span-8 flex flex-col h-full min-h-0 bg-slate-50/50">
          {!selectedConv ? (
            <div className="flex-1 flex flex-col items-center justify-center text-center p-8">
              <div className="w-16 h-16 rounded-2xl bg-blue-50 text-blue-600 flex items-center justify-center mb-4">
                <Headset size={30} />
              </div>
              <h2 className="text-lg font-semibold text-slate-800">
                Select a conversation
              </h2>
              <p className="text-sm text-slate-500 max-w-sm mt-1">
                Choose any user chat from the left list to view messages and reply directly.
              </p>
            </div>
          ) : (
            <>
              {/* Chat Header */}
              <div className="bg-white border-b border-slate-200 px-5 py-3.5 flex flex-wrap items-center justify-between gap-3 shrink-0">
                <div className="flex items-center gap-3 min-w-0">
                  <div className="w-10 h-10 rounded-full bg-indigo-100 text-indigo-700 flex items-center justify-center shrink-0">
                    <UserIcon size={18} />
                  </div>
                  <div className="min-w-0">
                    <div className="flex items-center gap-2">
                      <h2 className="font-semibold text-slate-800 truncate">
                        {selectedConv.displayName}
                      </h2>
                      <span
                        className={`text-[11px] font-semibold px-2 py-0.5 rounded-full ${
                          selectedConv.userId
                            ? "bg-blue-100 text-blue-700"
                            : "bg-slate-100 text-slate-600"
                        }`}
                      >
                        {selectedConv.userId ? "Registered User" : "Guest"}
                      </span>
                    </div>
                    <div className="flex flex-wrap items-center gap-3 text-xs text-slate-500 mt-0.5">
                      {selectedConv.phone && (
                        <span className="flex items-center gap-1">
                          <Phone size={12} /> {selectedConv.phone}
                        </span>
                      )}
                      {selectedConv.email && (
                        <span className="flex items-center gap-1">
                          <Mail size={12} /> {selectedConv.email}
                        </span>
                      )}
                    </div>
                  </div>
                </div>

                <button
                  type="button"
                  onClick={handleToggleStatus}
                  disabled={updatingStatus}
                  className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl text-xs font-semibold transition-colors cursor-pointer ${
                    selectedConv.status === "open"
                      ? "bg-emerald-50 text-emerald-700 border border-emerald-200 hover:bg-emerald-100"
                      : "bg-amber-50 text-amber-700 border border-amber-200 hover:bg-amber-100"
                  }`}
                >
                  {selectedConv.status === "open" ? (
                    <>
                      <CheckCircle2 size={14} /> Mark Resolved
                    </>
                  ) : (
                    <>
                      <RotateCcw size={14} /> Reopen Chat
                    </>
                  )}
                </button>
              </div>

              {/* Messages */}
              <div className="relative flex-1 min-h-0 flex flex-col bg-[#F4F7FB]">
                <div
                  className="pointer-events-none absolute inset-0 bg-repeat opacity-95"
                  style={{
                    backgroundImage: "url('/images/chat-bg.jpg')",
                    backgroundSize: "400px auto",
                  }}
                />
                <div className="relative z-10 flex-1 overflow-y-auto p-5 space-y-3">
                {loadingMessages ? (
                  <div className="h-full flex items-center justify-center text-slate-400 gap-2">
                    <Loader2 size={20} className="animate-spin" />
                    <span className="text-sm">Loading messages...</span>
                  </div>
                ) : messages.length === 0 ? (
                  <div className="h-full flex items-center justify-center text-slate-400 text-sm">
                    No messages in this conversation yet.
                  </div>
                ) : (
                  messages.map((msg) => {
                    const isUser = msg.senderType === "user";
                    const isBot = msg.senderType === "bot";

                    if (isUser) {
                      return (
                        <div key={msg._id} className="flex items-start gap-2.5">
                          <div className="w-8 h-8 rounded-full bg-slate-200 text-slate-700 flex items-center justify-center shrink-0 mt-0.5">
                            <UserIcon size={15} />
                          </div>
                          <div className="max-w-[75%] bg-white border border-slate-200 rounded-2xl rounded-tl-sm px-4 py-2.5 shadow-xs">
                            <p className="text-[11px] font-semibold text-slate-600 mb-0.5">
                              {msg.senderName || selectedConv.displayName}
                            </p>
                            <p className="text-sm text-slate-800 whitespace-pre-wrap break-words">
                              {msg.message}
                            </p>
                            <p className="text-[10px] text-slate-400 mt-1">
                              {formatTime(msg.createdAt)}
                            </p>
                          </div>
                        </div>
                      );
                    }

                    return (
                      <div key={msg._id} className="flex justify-end">
                        <div
                          className={`max-w-[75%] rounded-2xl rounded-tr-sm px-4 py-2.5 shadow-xs ${
                            isBot
                              ? "bg-indigo-50 border border-indigo-200 text-slate-800"
                              : "bg-gradient-to-r from-blue-600 to-indigo-600 text-white"
                          }`}
                        >
                          <div className="flex items-center gap-1.5 mb-0.5">
                            {isBot ? (
                              <Bot size={12} className="text-indigo-600" />
                            ) : (
                              <Headset size={12} className="text-blue-100" />
                            )}
                            <p
                              className={`text-[11px] font-semibold ${
                                isBot ? "text-indigo-600" : "text-blue-100"
                              }`}
                            >
                              {isBot
                                ? "Auto Bot Reply"
                                : msg.senderName || "Admin"}
                            </p>
                          </div>
                          <p className="text-sm whitespace-pre-wrap break-words">
                            {msg.message}
                          </p>
                          <p
                            className={`text-[10px] text-right mt-1 ${
                              isBot ? "text-slate-400" : "text-blue-100"
                            }`}
                          >
                            {formatTime(msg.createdAt)}
                          </p>
                        </div>
                      </div>
                    );
                  })
                )}
                <div ref={messagesEndRef} />
                </div>
              </div>

              {/* Reply Input */}
              <form
                onSubmit={handleSendReply}
                className="bg-white border-t border-slate-200 p-4 shrink-0"
              >
                <div className="flex items-end gap-3">
                  <textarea
                    rows={2}
                    value={replyText}
                    onChange={(e) => setReplyText(e.target.value)}
                    onKeyDown={handleKeyDown}
                    placeholder="Type your reply to the user..."
                    className="flex-1 px-4 py-2.5 text-sm bg-slate-50 border border-slate-200 rounded-xl resize-none focus:outline-none focus:border-blue-500 focus:bg-white transition-colors"
                  />
                  <button
                    type="submit"
                    disabled={!replyText.trim() || sending}
                    className="h-11 px-5 rounded-xl bg-blue-600 hover:bg-blue-700 text-white font-semibold text-sm flex items-center gap-2 disabled:opacity-50 transition-colors cursor-pointer shrink-0"
                  >
                    {sending ? (
                      <Loader2 size={16} className="animate-spin" />
                    ) : (
                      <Send size={16} />
                    )}
                    <span>Send</span>
                  </button>
                </div>
              </form>
            </>
          )}
        </div>
      </div>
    </div>
  );
}
