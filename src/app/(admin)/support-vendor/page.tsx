"use client";

import React, { useCallback, useEffect, useRef, useState } from "react";
import {
  Bot,
  Building2,
  CheckCircle2,
  FileCheck2,
  Headset,
  Loader2,
  Mail,
  MessageSquare,
  PackagePlus,
  Phone,
  RefreshCw,
  RotateCcw,
  Search,
  Send,
  Store,
} from "lucide-react";
import { apiService } from "@/services/api";
import { toast } from "react-toastify";

interface VendorSupportConversation {
  _id: string;
  participantType: "vendor";
  sessionId: string;
  vendorId?: string | null;
  businessName?: string;
  contactName?: string;
  vendorType?: string;
  kycStatus?: string;
  topic?: string;
  displayName: string;
  email?: string;
  phone?: string;
  status: "open" | "resolved";
  mode: "bot" | "admin";
  lastMessage: string;
  lastMessageBy: "vendor" | "bot" | "admin";
  lastMessageAt: string;
  unreadByAdmin: number;
  unreadByUser: number;
}

interface SupportMessage {
  _id: string;
  conversationId: string;
  senderType: "vendor" | "user" | "bot" | "admin";
  senderName?: string;
  topic?: string;
  message: string;
  createdAt: string;
}

const TOPIC_BADGE_MAP: Record<string, { label: string; className: string }> = {
  kyc: { label: "KYC Help", className: "bg-purple-100 text-purple-700" },
  product_upload: { label: "Product Upload", className: "bg-sky-100 text-sky-700" },
  service_upload: { label: "Service Upload", className: "bg-teal-100 text-teal-700" },
  payout_order: { label: "Payout / Order", className: "bg-orange-100 text-orange-700" },
  general: { label: "General", className: "bg-slate-100 text-slate-600" },
};

const getTopicBadge = (topic?: string) => {
  if (!topic) return null;
  return TOPIC_BADGE_MAP[topic] || { label: topic, className: "bg-slate-100 text-slate-600" };
};

const getKycBadgeClass = (kycStatus?: string) => {
  const s = String(kycStatus || "").toLowerCase();
  if (s === "approved") return "bg-emerald-100 text-emerald-700";
  if (s === "rejected") return "bg-red-100 text-red-700";
  if (s === "pending") return "bg-amber-100 text-amber-700";
  return "bg-slate-100 text-slate-600";
};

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

export default function SupportVendorPage() {
  const [conversations, setConversations] = useState<VendorSupportConversation[]>([]);
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [selectedConv, setSelectedConv] = useState<VendorSupportConversation | null>(null);
  const [messages, setMessages] = useState<SupportMessage[]>([]);
  const [searchText, setSearchText] = useState("");
  const [statusFilter, setStatusFilter] = useState<"all" | "open" | "resolved">("all");
  const [topicFilter, setTopicFilter] = useState<"all" | "kyc" | "product_upload" | "general">("all");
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
          type: "vendor",
          search: searchText || undefined,
          status: statusFilter,
          topic: topicFilter,
        })) as any;
        if (res?.success) {
          const list: VendorSupportConversation[] = res.data || [];
          setConversations(list);
          if (selectedIdRef.current) {
            const match = list.find((c) => c._id === selectedIdRef.current);
            if (match) setSelectedConv(match);
          }
        }
      } catch {
        if (!silent) toast.error("Failed to load vendor support chats");
      } finally {
        if (!silent) setLoadingList(false);
      }
    },
    [searchText, statusFilter, topicFilter]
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
        toast.error("Failed to load vendor messages");
      } finally {
        setLoadingMessages(false);
      }
    },
    [scrollToBottom]
  );

  // Listen to real-time vendor socket events dispatched by SocketHandler
  useEffect(() => {
    const onVendorMessage = (e: Event) => {
      const detail = (e as CustomEvent).detail;
      const incomingConv: VendorSupportConversation | undefined = detail?.conversation;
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
        apiService.getSupportConversationMessages(incomingConv._id).catch(() => {});
      } else {
        toast.info(`New vendor support message from ${incomingConv.displayName}`, {
          toastId: `vendor_chat_${incomingConv._id}`,
        });
      }
    };

    const onConvUpdated = (e: Event) => {
      const detail = (e as CustomEvent).detail;
      const updatedConv: VendorSupportConversation | undefined = detail?.conversation;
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

    window.addEventListener("support_chat_vendor_message", onVendorMessage);
    window.addEventListener("support_chat_vendor_conversation_updated", onConvUpdated);
    return () => {
      window.removeEventListener("support_chat_vendor_message", onVendorMessage);
      window.removeEventListener("support_chat_vendor_conversation_updated", onConvUpdated);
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
          nextStatus === "resolved" ? "Vendor ticket marked resolved" : "Vendor ticket reopened"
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
            <span>Support Vendor</span>
            {totalUnread > 0 && (
              <span className="px-2.5 py-0.5 text-xs font-bold bg-red-500 text-white rounded-full">
                {totalUnread} unread
              </span>
            )}
          </h1>
          <p className="text-sm text-slate-500">
            Live KYC & Product Upload support messages from the Vendor Panel chatbot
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
                placeholder="Search business, vendor name, phone..."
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

            <div className="flex gap-1.5 flex-wrap">
              {[
                { id: "all", label: "All Topics" },
                { id: "kyc", label: "KYC", icon: FileCheck2 },
                { id: "product_upload", label: "Product Upload", icon: PackagePlus },
                { id: "general", label: "General" },
              ].map((t) => {
                const Icon = t.icon;
                return (
                  <button
                    key={t.id}
                    type="button"
                    onClick={() => setTopicFilter(t.id as any)}
                    className={`inline-flex items-center gap-1 px-2.5 py-1 text-[11px] font-medium rounded-lg transition-colors cursor-pointer ${
                      topicFilter === t.id
                        ? "bg-indigo-600 text-white"
                        : "bg-slate-100 text-slate-600 hover:bg-slate-200"
                    }`}
                  >
                    {Icon && <Icon size={11} />}
                    {t.label}
                  </button>
                );
              })}
            </div>
          </div>

          <div className="flex-1 overflow-y-auto divide-y divide-slate-100">
            {loadingList ? (
              <div className="h-48 flex items-center justify-center text-slate-400 gap-2">
                <Loader2 size={18} className="animate-spin" />
                <span className="text-sm">Loading vendor chats...</span>
              </div>
            ) : conversations.length === 0 ? (
              <div className="h-64 flex flex-col items-center justify-center text-center px-6">
                <div className="w-12 h-12 rounded-full bg-slate-100 flex items-center justify-center mb-3">
                  <MessageSquare size={22} className="text-slate-400" />
                </div>
                <p className="text-sm font-medium text-slate-700">No vendor chats yet</p>
                <p className="text-xs text-slate-400 mt-1">
                  KYC & Product Upload queries from the Vendor Panel chatbot will appear here in real time.
                </p>
              </div>
            ) : (
              conversations.map((conv) => {
                const isSelected = selectedId === conv._id;
                const initials = (conv.displayName || "V")
                  .split(" ")
                  .map((p) => p[0])
                  .join("")
                  .slice(0, 2)
                  .toUpperCase();
                const topicBadge = getTopicBadge(conv.topic);

                return (
                  <button
                    key={conv._id}
                    type="button"
                    onClick={() => selectConversation(conv._id)}
                    className={`w-full text-left p-3.5 hover:bg-slate-50 transition-colors flex items-start gap-3 cursor-pointer ${
                      isSelected ? "bg-blue-50/70 border-l-4 border-l-blue-600" : ""
                    }`}
                  >
                    <div className="w-10 h-10 rounded-full bg-gradient-to-br from-indigo-600 to-sky-500 text-white font-bold text-xs flex items-center justify-center shrink-0">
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

                      {(conv.contactName || conv.phone || conv.email) && (
                        <p className="text-[11px] text-slate-400 truncate">
                          {[conv.contactName, conv.phone || conv.email].filter(Boolean).join(" • ")}
                        </p>
                      )}

                      <div className="flex items-center justify-between gap-2 mt-1">
                        <p className="text-xs text-slate-600 truncate">
                          {conv.lastMessageBy === "admin" && (
                            <span className="text-blue-600 font-medium">You: </span>
                          )}
                          {conv.lastMessage || "Started a support chat"}
                        </p>
                        {conv.unreadByAdmin > 0 && (
                          <span className="px-1.5 py-0.5 min-w-[20px] text-center text-[10px] font-bold bg-red-500 text-white rounded-full shrink-0">
                            {conv.unreadByAdmin}
                          </span>
                        )}
                      </div>

                      <div className="flex items-center flex-wrap gap-1.5 mt-1.5">
                        {topicBadge && (
                          <span
                            className={`text-[10px] font-medium px-2 py-0.5 rounded-full ${topicBadge.className}`}
                          >
                            {topicBadge.label}
                          </span>
                        )}
                        {conv.kycStatus && (
                          <span
                            className={`text-[10px] font-medium px-2 py-0.5 rounded-full capitalize ${getKycBadgeClass(
                              conv.kycStatus
                            )}`}
                          >
                            KYC: {conv.kycStatus}
                          </span>
                        )}
                        <span
                          className={`text-[10px] font-medium px-2 py-0.5 rounded-full ${
                            conv.status === "resolved"
                              ? "bg-slate-200 text-slate-600"
                              : "bg-amber-100 text-amber-700"
                          }`}
                        >
                          {conv.status === "resolved" ? "Resolved" : "Open"}
                        </span>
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
              <div className="w-16 h-16 rounded-2xl bg-indigo-50 text-indigo-600 flex items-center justify-center mb-4">
                <Store size={30} />
              </div>
              <h2 className="text-lg font-semibold text-slate-800">
                Select a vendor conversation
              </h2>
              <p className="text-sm text-slate-500 max-w-sm mt-1">
                Choose any vendor support chat from the left to view KYC or Product Upload queries and reply directly.
              </p>
            </div>
          ) : (
            <>
              {/* Chat Header */}
              <div className="bg-white border-b border-slate-200 px-5 py-3.5 flex flex-wrap items-center justify-between gap-3 shrink-0">
                <div className="flex items-center gap-3 min-w-0">
                  <div className="w-10 h-10 rounded-full bg-indigo-100 text-indigo-700 flex items-center justify-center shrink-0">
                    <Building2 size={18} />
                  </div>
                  <div className="min-w-0">
                    <div className="flex items-center flex-wrap gap-2">
                      <h2 className="font-semibold text-slate-800 truncate">
                        {selectedConv.displayName}
                      </h2>
                      {selectedConv.kycStatus && (
                        <span
                          className={`text-[11px] font-semibold px-2 py-0.5 rounded-full capitalize ${getKycBadgeClass(
                            selectedConv.kycStatus
                          )}`}
                        >
                          KYC: {selectedConv.kycStatus}
                        </span>
                      )}
                      {getTopicBadge(selectedConv.topic) && (
                        <span
                          className={`text-[11px] font-semibold px-2 py-0.5 rounded-full ${
                            getTopicBadge(selectedConv.topic)!.className
                          }`}
                        >
                          {getTopicBadge(selectedConv.topic)!.label}
                        </span>
                      )}
                    </div>
                    <div className="flex flex-wrap items-center gap-3 text-xs text-slate-500 mt-0.5">
                      {selectedConv.contactName && (
                        <span className="font-medium text-slate-600">
                          {selectedConv.contactName}
                        </span>
                      )}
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
                    No messages in this vendor conversation yet.
                  </div>
                ) : (
                  messages.map((msg) => {
                    const isVendor = msg.senderType === "vendor" || msg.senderType === "user";
                    const isBot = msg.senderType === "bot";

                    if (isVendor) {
                      return (
                        <div key={msg._id} className="flex items-start gap-2.5">
                          <div className="w-8 h-8 rounded-full bg-slate-200 text-slate-700 flex items-center justify-center shrink-0 mt-0.5">
                            <Store size={15} />
                          </div>
                          <div className="max-w-[75%] bg-white border border-slate-200 rounded-2xl rounded-tl-sm px-4 py-2.5 shadow-xs">
                            <div className="flex items-center gap-2 mb-0.5">
                              <p className="text-[11px] font-semibold text-slate-600">
                                {msg.senderName || selectedConv.displayName}
                              </p>
                              {msg.topic && getTopicBadge(msg.topic) && (
                                <span
                                  className={`text-[10px] font-medium px-1.5 py-0.2 rounded-full ${
                                    getTopicBadge(msg.topic)!.className
                                  }`}
                                >
                                  {getTopicBadge(msg.topic)!.label}
                                </span>
                              )}
                            </div>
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
                              {isBot ? "Auto Bot Reply" : msg.senderName || "Super Admin"}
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
                    placeholder="Type your reply to the vendor..."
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
