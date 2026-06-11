import { useEffect, useMemo, useRef, useState } from "react";
import { useWalletConnector } from "@orderly.network/hooks";

const CHAT_API_URL = "https://community.iamstarchild.com/1892-orderly-open-chat-backend";
const ROOM_ID = "global";

const coinLogos: Record<string, string> = {
  BTC: "https://raw.githubusercontent.com/spothq/cryptocurrency-icons/master/svg/color/btc.svg",
  ETH: "https://raw.githubusercontent.com/spothq/cryptocurrency-icons/master/svg/color/eth.svg",
  SOL: "https://raw.githubusercontent.com/spothq/cryptocurrency-icons/master/svg/color/sol.svg",
  USDC: "https://raw.githubusercontent.com/spothq/cryptocurrency-icons/master/svg/color/usdc.svg",
  ORDER: "https://oss.orderly.network/static/symbol_logo/ORDER.png",
  WOO: "https://oss.orderly.network/static/symbol_logo/WOO.png",
};

const emojiReactions = ["👍", "🔥", "😂", "💀"];
const coinReactions = ["BTC", "ETH", "SOL", "USDC", "ORDER", "WOO"];
const textTokenReactions = new Set<string>();

type Message = {
  id: string;
  roomId: string;
  walletAddress: string;
  displayName: string;
  text: string;
  createdAt: number;
  reactions: Record<string, number>;
  reactionsByUser?: Record<string, string>;
  replyToId?: string | null;
  replyPreview?: { id: string; displayName: string; text: string } | null;
};

type Burst = {
  id: number;
  messageId: string;
  reaction: string;
};

type PendingReply = {
  id: string;
  displayName: string;
  text: string;
};

function shortenAddress(address?: string) {
  if (!address) return "";
  return address.length > 14 ? address.slice(0, 6) + "..." + address.slice(-4) : address;
}

function isValidUsername(username: string) {
  return /^[a-zA-Z0-9_]{3,18}$/.test(username);
}


function formatChatTime(createdAt?: number) {
  if (!createdAt) return "";
  const date = new Date(createdAt);
  if (Number.isNaN(date.getTime())) return "";

  const now = Date.now();
  const diffMs = Math.max(0, now - date.getTime());
  const diffSeconds = Math.floor(diffMs / 1000);
  const diffMinutes = Math.floor(diffSeconds / 60);
  const diffHours = Math.floor(diffMinutes / 60);

  if (diffSeconds < 10) return "now";
  if (diffSeconds < 60) return `${diffSeconds}s`;
  if (diffMinutes < 60) return `${diffMinutes}m`;
  if (diffHours < 12) return `${diffHours}h`;

  const sameDay = new Date(now).toDateString() === date.toDateString();
  if (sameDay) {
    return date.toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" });
  }

  return date.toLocaleDateString([], { month: "short", day: "numeric" });
}

function formatChatTimestamp(createdAt?: number) {
  if (!createdAt) return "";
  const date = new Date(createdAt);
  if (Number.isNaN(date.getTime())) return "";
  return date.toLocaleString([], {
    year: "numeric",
    month: "short",
    day: "numeric",
    hour: "2-digit",
    minute: "2-digit",
    second: "2-digit",
  });
}

function ReactionIcon({ reaction }: { reaction: string }) {
  const src = coinLogos[reaction];
  if (src) {
    return <img src={src} alt={reaction} style={styles.coinIcon} />;
  }
  if (textTokenReactions.has(reaction)) {
    return <span style={styles.textTokenIcon}>{reaction}</span>;
  }
  return <span>{reaction}</span>;
}

async function apiGet<T>(path: string): Promise<T> {
  const response = await fetch(CHAT_API_URL + path);
  if (!response.ok) {
    const text = await response.text();
    try {
      const parsed = JSON.parse(text);
      throw new Error(parsed.detail || text);
    } catch {
      throw new Error(text || "Request failed");
    }
  }
  return response.json();
}

async function apiPost<T>(path: string, body: unknown): Promise<T> {
  const response = await fetch(CHAT_API_URL + path, {
    method: "POST",
    body: JSON.stringify(body),
  });
  if (!response.ok) {
    const text = await response.text();
    try {
      const parsed = JSON.parse(text);
      throw new Error(parsed.detail || text);
    } catch {
      throw new Error(text || "Request failed");
    }
  }
  return response.json();
}

export function OrderlyOpenChat() {
  const { wallet, connect, connecting } = useWalletConnector();
  const walletData = wallet as unknown as {
    address?: string;
    publicKey?: string;
    accounts?: Array<{ address?: string; publicKey?: string }>;
  } | undefined;
  const walletAddress = String(
    walletData?.accounts?.[0]?.address ||
    walletData?.accounts?.[0]?.publicKey ||
    walletData?.address ||
    walletData?.publicKey ||
    ""
  );
  const [open, setOpen] = useState(true);
  const [draft, setDraft] = useState("");
  const [messages, setMessages] = useState<Message[]>([]);
  const [username, setUsername] = useState("");
  const [usernameDraft, setUsernameDraft] = useState("");
  const [usernameError, setUsernameError] = useState("");
  const [editingUsername, setEditingUsername] = useState(false);
  const [openPickerFor, setOpenPickerFor] = useState<string | null>(null);
  const [bursts, setBursts] = useState<Burst[]>([]);
  const [status, setStatus] = useState("Connecting to chat");
  const [replyingTo, setReplyingTo] = useState<PendingReply | null>(null);
  const [highlightedMessageId, setHighlightedMessageId] = useState<string | null>(null);

  const [pillPos, setPillPos] = useState({ right: 20, bottom: 20 });
  const [panelSize, setPanelSize] = useState({ width: 340, height: 500 });

  const beginPillDrag = (event: React.MouseEvent<HTMLButtonElement>) => {
    if (event.button !== 0) return;
    const sx = event.clientX, sy = event.clientY;
    const start = pillPos;
    let moved = false;
    const onMove = (e: MouseEvent) => {
      const dx = e.clientX - sx, dy = e.clientY - sy;
      if (Math.abs(dx) + Math.abs(dy) > 3) moved = true;
      setPillPos({
        right: Math.min(Math.max(start.right - dx, 8), window.innerWidth - 80),
        bottom: Math.min(Math.max(start.bottom - dy, 8), window.innerHeight - 50),
      });
    };
    const onUp = () => {
      window.removeEventListener("mousemove", onMove);
      window.removeEventListener("mouseup", onUp);
      if (!moved) setOpen(true);
    };
    event.preventDefault();
    window.addEventListener("mousemove", onMove);
    window.addEventListener("mouseup", onUp);
  };

  const beginResize = (event: React.MouseEvent<HTMLButtonElement>) => {
    if (event.button !== 0) return;
    const sx = event.clientX, sy = event.clientY;
    const start = panelSize;
    const onMove = (e: MouseEvent) => {
      const dx = e.clientX - sx, dy = e.clientY - sy;
      setPanelSize({
        width: Math.min(Math.max(start.width - dx, 300), window.innerWidth - pillPos.right - 8),
        height: Math.min(Math.max(start.height - dy, 360), window.innerHeight - pillPos.bottom - 8),
      });
    };
    const onUp = () => {
      window.removeEventListener("mousemove", onMove);
      window.removeEventListener("mouseup", onUp);
    };
    event.preventDefault();
    event.stopPropagation();
    window.addEventListener("mousemove", onMove);
    window.addEventListener("mouseup", onUp);
  };

  const feedRef = useRef<HTMLDivElement | null>(null);

  const walletLabel = shortenAddress(walletAddress);
  const actorId = walletAddress ? walletAddress.toLowerCase() : "";
  const visibleMessages = useMemo(() => messages, [messages]);

  const newestMessageId = visibleMessages[visibleMessages.length - 1]?.id;

  const jumpToMessage = (messageId: string) => {
    const node = document.getElementById(`open-chat-message-${messageId}`);
    if (!node) return;
    node.scrollIntoView({ behavior: "smooth", block: "center" });
    setHighlightedMessageId(messageId);
    window.setTimeout(() => setHighlightedMessageId((current) => current === messageId ? null : current), 1100);
  };

  const startReply = (message: Message) => {
    setReplyingTo({ id: message.id, displayName: message.displayName, text: message.text });
    setOpenPickerFor(null);
  };

  useEffect(() => {
    const feed = feedRef.current;
    if (!feed) return;
    feed.scrollTo({ top: feed.scrollHeight, behavior: "smooth" });
  }, [messages.length]);

  useEffect(() => {
    let cancelled = false;

    apiGet<{ messages: Message[] }>(`/messages?room=${ROOM_ID}`)
      .then((data) => {
        if (!cancelled) {
          setMessages(data.messages || []);
          setStatus("");
        }
      })
      .catch(() => {
        if (!cancelled) setStatus("Chat backend is offline");
      });

    const refreshMessages = () => {
      apiGet<{ messages: Message[] }>(`/messages?room=${ROOM_ID}`)
        .then((data) => {
          if (!cancelled) {
            setMessages(data.messages || []);
            setStatus("");
          }
        })
        .catch(() => {
          if (!cancelled) setStatus("Chat backend is offline");
        });
    };

    const events = new EventSource(`${CHAT_API_URL}/stream?room=${ROOM_ID}`);
    events.onmessage = (event) => {
      const payload = JSON.parse(event.data);
      if (payload.messages) {
        setMessages(payload.messages);
        setStatus("");
      }
    };
    events.onerror = () => setStatus("Reconnecting to chat");

    const poller = window.setInterval(refreshMessages, 1500);

    return () => {
      cancelled = true;
      events.close();
      window.clearInterval(poller);
    };
  }, []);

  useEffect(() => {
    setUsername("");
    setUsernameDraft("");
    setEditingUsername(false);
    setUsernameError("");

    if (!walletAddress) return;

    apiGet<{ displayName: string }>(`/profile?wallet=${encodeURIComponent(walletAddress)}`)
      .then((profile) => {
        setUsername(profile.displayName || "");
        setUsernameDraft(profile.displayName || "");
      })
      .catch(() => setStatus("Could not load profile"));
  }, [walletAddress]);

  const submitUsername = async () => {
    const value = usernameDraft.trim();
    if (!walletAddress) return;
    if (!isValidUsername(value)) {
      setUsernameError("Use 3-18 letters, numbers, or underscores.");
      return;
    }

    try {
      const payload = await apiPost<{ displayName: string }>("/profile", {
        walletAddress,
        displayName: value,
      });
      setUsername(payload.displayName || value);
      setUsernameDraft(payload.displayName || value);
      setUsernameError("");
      setEditingUsername(false);
    } catch (error) {
      setUsernameError(error instanceof Error ? error.message : "Could not save username.");
    }
  };

  const send = async () => {
    const value = draft.trim();
    if (!value || !username || !walletAddress) return;
    setDraft("");

    try {
      const payload = await apiPost<{ messages: Message[] }>("/messages", {
        roomId: ROOM_ID,
        walletAddress,
        text: value,
        replyToId: replyingTo?.id,
      });
      if (payload.messages) setMessages(payload.messages);
      setReplyingTo(null);
    } catch {
      setStatus("Could not send message");
      setDraft(value);
    }
  };

  const reactToMessage = async (messageId: string, reaction: string) => {
    if (!walletAddress || !actorId) return;

    let previousReaction: string | undefined;
    setMessages((current) =>
      current.map((message) => {
        if (message.id !== messageId) return message;
        previousReaction = message.reactionsByUser?.[actorId];
        if (previousReaction === reaction) return message;

        const reactions = { ...(message.reactions || {}) };
        const reactionsByUser = { ...(message.reactionsByUser || {}) };

        if (previousReaction) {
          const nextCount = (reactions[previousReaction] || 0) - 1;
          if (nextCount > 0) reactions[previousReaction] = nextCount;
          else delete reactions[previousReaction];
        }

        reactions[reaction] = (reactions[reaction] || 0) + 1;
        reactionsByUser[actorId] = reaction;
        return { ...message, reactions, reactionsByUser };
      })
    );

    setOpenPickerFor(null);
    if (previousReaction === reaction) return;

    const burst = { id: Date.now() + Math.random(), messageId, reaction };
    setBursts((current) => [...current, burst]);
    setTimeout(() => {
      setBursts((current) => current.filter((item) => item.id !== burst.id));
    }, 900);

    try {
      const payload = await apiPost<{ messages: Message[] }>(`/messages/${messageId}/reactions`, {
        walletAddress,
        reaction,
      });
      if (payload.messages) setMessages(payload.messages);
    } catch {
      setStatus("Could not save reaction");
    }
  };

  if (!open) {
    return (
      <button
        style={{ ...styles.closedButton, right: pillPos.right, bottom: pillPos.bottom, cursor: "grab", userSelect: "none" }}
        onMouseDown={beginPillDrag}
        aria-label="Open or drag Open Chat"
      >
        <span>Orderly Open Chat</span>
        <span style={styles.liveDot} />
      </button>
    );
  }

  return (
    <section style={{ ...styles.shell, right: pillPos.right, bottom: pillPos.bottom, width: panelSize.width, height: panelSize.height }} aria-label="Orderly Open Chat">
      <style>{animationCss}</style>
      <button type="button" style={styles.resizeHandle} onMouseDown={beginResize} title="Drag to resize" aria-label="Resize Open Chat" />
      <header style={styles.header}>
        <div>
          <div style={styles.title}>Orderly Open Chat</div>
          <div style={styles.subtitle}>{walletLabel || status || "Connect wallet to chat"}</div>
        </div>
        <button style={styles.iconButton} onClick={() => setOpen(false)} aria-label="Collapse Open Chat">
          ×
        </button>
      </header>

      {!walletAddress ? (
        <div style={styles.dvdState}>
          <button style={styles.dvdButton} onClick={() => connect()} disabled={connecting}>
            {connecting ? "Connecting" : "Connect Wallet"}
          </button>
        </div>
      ) : !username || editingUsername ? (
        <div style={styles.emptyState}>
          <div style={styles.emptyTitle}>{username ? "Change username" : "Choose a username"}</div>
          <div style={styles.emptyText}>This name will be stored for {walletLabel} on the Open Chat backend.</div>
          <input
            style={styles.inputLarge}
            value={usernameDraft}
            onChange={(event) => {
              setUsernameDraft(event.target.value);
              setUsernameError("");
            }}
            placeholder="trader_name"
            maxLength={18}
          />
          {usernameError ? <div style={styles.error}>{usernameError}</div> : null}
          <div style={styles.actionRow}>
            <button style={styles.primaryButton} onClick={submitUsername}>{username ? "Update username" : "Save username"}</button>
            {username ? (
              <button
                style={styles.secondaryButton}
                onClick={() => {
                  setEditingUsername(false);
                  setUsernameDraft(username);
                  setUsernameError("");
                }}
              >
                Cancel
              </button>
            ) : null}
          </div>
        </div>
      ) : (
        <>
          <div style={styles.profileRow}>
            <span>Posting as</span>
            <strong>{username}</strong>
            <button
              style={styles.textButton}
              onClick={() => {
                setEditingUsername(true);
                setUsernameDraft(username);
              }}
            >
              edit
            </button>
          </div>

          {status ? <div style={styles.statusLine}>{status}</div> : null}

          <div ref={feedRef} className="open-chat-feed" style={styles.feed}>
            {visibleMessages.map((message) => {
              const messageBursts = bursts.filter((burst) => burst.messageId === message.id);
              const reactionEntries = Object.entries(message.reactions || {}).filter(([, count]) => count > 0);
              const selectedReaction = actorId ? message.reactionsByUser?.[actorId] : undefined;
              const isOwn = !!actorId && !!message.walletAddress && message.walletAddress.toLowerCase() === actorId;

              return (
                <div
                  key={message.id}
                  id={`open-chat-message-${message.id}`}
                  style={{
                    ...styles.message,
                    ...(isOwn ? styles.messageOwn : {}),
                    ...(message.id === newestMessageId ? { animation: "messageIn 260ms cubic-bezier(0.2, 0.9, 0.2, 1)" } : {}),
                    ...(highlightedMessageId === message.id ? styles.messageHighlighted : {}),
                  }}
                >
                  {messageBursts.map((burst) => (
                    <div key={burst.id} style={styles.burst}>
                      <ReactionIcon reaction={burst.reaction} />
                    </div>
                  ))}
                  <div style={styles.messageMeta}>
                    <span style={styles.user}>{message.displayName}</span>
                    <span style={styles.time} title={formatChatTimestamp(message.createdAt)}>{formatChatTime(message.createdAt)}</span>
                  </div>
                  {message.replyPreview ? (
                    <button style={styles.replyPreview} onClick={() => jumpToMessage(message.replyPreview!.id)}>
                      <span style={styles.replyPreviewName}>↩ {message.replyPreview.displayName}</span>
                      <span style={styles.replyPreviewText}>{message.replyPreview.text}</span>
                    </button>
                  ) : null}
                  <div style={styles.messageText}>{message.text}</div>

                  <div style={{ ...styles.reactionFooter, ...(isOwn ? styles.reactionFooterOwn : {}) }}>
                    <button
                      style={styles.replyButton}
                      onClick={() => startReply(message)}
                      aria-label="Reply"
                      title="Reply"
                    >
                      ↩
                    </button>
                    <button
                      style={styles.reactButton}
                      onClick={() => setOpenPickerFor(openPickerFor === message.id ? null : message.id)}
                      aria-label="Add reaction"
                      title="Add reaction"
                    >
                      ☺
                    </button>
                    <div style={styles.reactionList}>
                      {reactionEntries.map(([reaction, count]) => (
                        <button
                          key={reaction}
                          style={{
                            ...styles.reactionPill,
                            ...(selectedReaction === reaction ? styles.reactionPillSelected : {}),
                          }}
                          onClick={() => reactToMessage(message.id, reaction)}
                        >
                          <ReactionIcon reaction={reaction} />
                          <span>{count}</span>
                        </button>
                      ))}
                    </div>
                  </div>

                  {openPickerFor === message.id ? (
                    <div style={styles.picker}>
                      {emojiReactions.map((reaction) => (
                        <button key={reaction} style={styles.pickerButton} onClick={() => reactToMessage(message.id, reaction)}>
                          <ReactionIcon reaction={reaction} />
                        </button>
                      ))}
                      <div style={styles.pickerDivider} />
                      {coinReactions.map((reaction) => (
                        <button key={reaction} style={styles.coinButton} onClick={() => reactToMessage(message.id, reaction)}>
                          <ReactionIcon reaction={reaction} />
                          {!textTokenReactions.has(reaction) ? <span>{reaction}</span> : null}
                        </button>
                      ))}
                    </div>
                  ) : null}
                </div>
              );
            })}
          </div>

          {replyingTo ? (
            <div style={styles.replyComposer}>
              <button style={styles.replyComposerBody} onClick={() => jumpToMessage(replyingTo.id)}>
                <span style={styles.replyPreviewName}>Replying to {replyingTo.displayName}</span>
                <span style={styles.replyPreviewText}>{replyingTo.text}</span>
              </button>
              <button style={styles.replyCancel} onClick={() => setReplyingTo(null)} aria-label="Cancel reply">×</button>
            </div>
          ) : null}

          <form
            style={styles.form}
            onSubmit={(event) => {
              event.preventDefault();
              send();
            }}
          >
            <input
              style={styles.input}
              value={draft}
              onChange={(event) => setDraft(event.target.value)}
              placeholder="Message global chat"
              maxLength={160}
            />
            <button style={styles.sendButton} type="submit">
              Send
            </button>
          </form>
        </>
      )}
    </section>
  );
}

const animationCss = `
@keyframes openChatBurst {
  0% { opacity: 0; transform: translate3d(0, 8px, 0) scale(0.6) rotate(-8deg); }
  20% { opacity: 1; }
  100% { opacity: 0; transform: translate3d(-10px, -54px, 0) scale(1.35) rotate(10deg); }
}

@keyframes dvdFloatX {
  0% { left: 14px; }
  100% { left: calc(100% - 160px); }
}

@keyframes dvdFloatY {
  0% { top: 16px; }
  100% { top: calc(100% - 58px); }
}

@keyframes dvdTilt {
  0% { transform: rotate(-10deg); }
  50% { transform: rotate(8deg); }
  100% { transform: rotate(-6deg); }
}

@keyframes dvdGlow {
  0%, 100% { border-color: rgba(255,255,255,0.16); box-shadow: 0 12px 34px rgba(0,0,0,0.34); }
  50% { border-color: rgba(103,232,249,0.42); box-shadow: 0 14px 40px rgba(34,211,238,0.16); }
}

@keyframes messageIn {
  0% { opacity: 0; transform: translateY(10px) scale(0.985); background: rgba(255,255,255,0.075); }
  55% { opacity: 1; transform: translateY(-1px) scale(1); background: rgba(255,255,255,0.045); }
  100% { opacity: 1; transform: translateY(0) scale(1); background: transparent; }
}

.open-chat-feed {
  scrollbar-width: thin;
  scrollbar-color: rgba(71, 85, 105, 0.75) rgba(8, 10, 15, 0.35);
}

.open-chat-feed::-webkit-scrollbar {
  width: 8px;
}

.open-chat-feed::-webkit-scrollbar-track {
  background: rgba(8, 10, 15, 0.35);
  border-radius: 999px;
}

.open-chat-feed::-webkit-scrollbar-thumb {
  background: rgba(71, 85, 105, 0.75);
  border: 2px solid rgba(8, 10, 15, 0.35);
  border-radius: 999px;
}

.open-chat-feed::-webkit-scrollbar-thumb:hover {
  background: rgba(100, 116, 139, 0.9);
}

`;

const styles: Record<string, React.CSSProperties> = {
  resizeHandle: { position: "absolute", left: 0, top: 0, zIndex: 5, width: 22, height: 22, cursor: "nwse-resize", opacity: 0.6, background: "linear-gradient(315deg, transparent 0 45%, rgba(255,255,255,0.22) 46% 52%, transparent 53% 62%, rgba(255,255,255,0.15) 63% 69%, transparent 70%)" },
  shell: { position: "fixed", right: 20, bottom: 20, zIndex: 80, width: 340, maxWidth: "calc(100vw - 32px)", height: 500, display: "flex", flexDirection: "column", overflow: "hidden", border: "1px solid rgba(255,255,255,0.1)", borderRadius: 18, background: "rgba(10,12,18,0.68)", boxShadow: "0 18px 60px rgba(0,0,0,0.42)", backdropFilter: "blur(8px)", color: "#f4f7fb", fontFamily: "var(--oui-font-family, Manrope, ui-sans-serif, system-ui, -apple-system, BlinkMacSystemFont, sans-serif)" },
  header: { display: "flex", justifyContent: "space-between", alignItems: "center", padding: "14px 14px 12px", borderBottom: "1px solid rgba(255,255,255,0.07)" },
  title: { fontSize: 16, fontWeight: 600, letterSpacing: 0 },
  subtitle: { marginTop: 2, color: "#8d97a8", fontSize: 12 },
  iconButton: { width: 28, height: 28, borderRadius: 8, border: "1px solid rgba(255,255,255,0.08)", background: "rgba(255,255,255,0.03)", color: "#aeb7c6", cursor: "pointer", fontSize: 18, lineHeight: "24px" },
  profileRow: { display: "flex", alignItems: "center", gap: 6, padding: "4px 14px 8px", color: "#8d97a8", fontSize: 12 },
  textButton: { marginLeft: "auto", border: 0, background: "transparent", color: "#f4f7fb", cursor: "pointer", fontSize: 12, padding: 0 },
  statusLine: { padding: "0 14px 8px", color: "#8d97a8", fontSize: 12 },
  feed: { flex: 1, overflow: "auto", padding: "4px 12px 8px" },
  message: { position: "relative", padding: "10px 2px 11px", borderBottom: "1px solid rgba(255,255,255,0.055)" },

  messageHighlighted: { background: "rgba(255,255,255,0.08)", borderRadius: 10, paddingLeft: 8, paddingRight: 8 },
  replyButton: { width: 22, height: 22, display: "inline-flex", alignItems: "center", justifyContent: "center", border: "1px solid rgba(255,255,255,0.07)", borderRadius: 999, background: "rgba(255,255,255,0.03)", color: "#7f899a", cursor: "pointer", fontSize: 13, padding: 0 },
  replyPreview: { width: "100%", display: "flex", flexDirection: "column", alignItems: "flex-start", gap: 2, margin: "0 0 6px", padding: "0 0 0 9px", border: 0, borderLeft: "1px solid rgba(255,255,255,0.22)", borderRadius: 0, background: "transparent", color: "#aeb7c6", cursor: "pointer", textAlign: "left" },
  replyPreviewName: { color: "#d7deea", fontSize: 11, fontWeight: 500 },
  replyPreviewText: { color: "#7f899a", fontSize: 12, lineHeight: 1.28, maxWidth: "100%", overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" },
  replyComposer: { display: "flex", alignItems: "center", gap: 8, padding: "8px 12px 0", borderTop: "1px solid rgba(255,255,255,0.07)" },
  replyComposerBody: { flex: 1, minWidth: 0, display: "flex", flexDirection: "column", alignItems: "flex-start", gap: 2, padding: "0 0 0 9px", border: 0, borderLeft: "1px solid rgba(255,255,255,0.24)", borderRadius: 0, background: "transparent", color: "#aeb7c6", cursor: "pointer", textAlign: "left" },
  replyCancel: { width: 24, height: 24, border: 0, borderRadius: 999, background: "transparent", color: "#7f899a", cursor: "pointer", fontSize: 16 },
  messageMeta: { display: "flex", alignItems: "center", gap: 8, marginBottom: 3 },
  messageOwn: { display: "flex", flexDirection: "column", alignItems: "flex-end", textAlign: "right" },
  reactionFooterOwn: { flexDirection: "row-reverse" },
  user: { color: "#f4f7fb", fontSize: 12, fontWeight: 600 },
  time: { marginLeft: "auto", color: "#626b7a", fontSize: 11 },
  messageText: { color: "#aeb7c6", fontSize: 13, lineHeight: 1.38 },
  reactionFooter: { display: "flex", alignItems: "center", gap: 8, marginTop: 8, minHeight: 24 },
  reactionList: { display: "flex", alignItems: "center", gap: 5, flexWrap: "wrap", flex: 1 },
  reactionPill: { display: "inline-flex", alignItems: "center", gap: 4, height: 22, border: "1px solid rgba(255,255,255,0.08)", borderRadius: 999, background: "rgba(255,255,255,0.035)", color: "#cbd3df", padding: "0 7px", cursor: "pointer", fontSize: 12 },
  reactButton: { width: 20, height: 20, display: "inline-flex", alignItems: "center", justifyContent: "center", border: "1px solid rgba(255,255,255,0.055)", borderRadius: 999, background: "rgba(255,255,255,0.018)", color: "#687284", cursor: "pointer", fontSize: 11, padding: 0, opacity: 0.72 },
  reactionPillSelected: { border: "1px solid rgba(255,255,255,0.18)", background: "rgba(255,255,255,0.075)", color: "#f4f7fb" },
  picker: { display: "flex", alignItems: "center", gap: 6, marginTop: 8, padding: 8, border: "1px solid rgba(255,255,255,0.08)", borderRadius: 12, background: "rgba(255,255,255,0.035)", flexWrap: "wrap" },
  pickerButton: { width: 28, height: 28, display: "inline-flex", alignItems: "center", justifyContent: "center", border: "1px solid rgba(255,255,255,0.07)", borderRadius: 9, background: "rgba(255,255,255,0.03)", color: "#f4f7fb", cursor: "pointer", fontSize: 15 },
  coinButton: { height: 28, display: "inline-flex", alignItems: "center", gap: 5, border: "1px solid rgba(255,255,255,0.07)", borderRadius: 9, background: "rgba(255,255,255,0.03)", color: "#cbd3df", cursor: "pointer", fontSize: 11, padding: "0 7px" },
  pickerDivider: { width: 1, height: 22, background: "rgba(255,255,255,0.08)", margin: "0 2px" },
  coinIcon: { width: 15, height: 15, display: "inline-block", borderRadius: 999, verticalAlign: "middle" },
  textTokenIcon: { display: "inline-flex", alignItems: "center", justifyContent: "center", minWidth: 28, height: 14, borderRadius: 999, background: "rgba(255,255,255,0.08)", color: "#cbd3df", fontSize: 8, fontWeight: 750, letterSpacing: 0.2, padding: "0 4px", lineHeight: 1 },
  burst: { position: "absolute", right: 34, top: 32, zIndex: 2, animation: "openChatBurst 900ms ease-out forwards", pointerEvents: "none", filter: "drop-shadow(0 8px 18px rgba(0,0,0,0.4))" },
  form: { display: "flex", gap: 8, padding: 12, borderTop: "1px solid rgba(255,255,255,0.07)" },
  input: { flex: 1, minWidth: 0, height: 36, border: "1px solid rgba(255,255,255,0.09)", borderRadius: 10, background: "rgba(255,255,255,0.035)", color: "#f4f7fb", padding: "0 10px", outline: "none", fontSize: 13 },
  inputLarge: { width: "100%", boxSizing: "border-box", height: 38, border: "1px solid rgba(255,255,255,0.09)", borderRadius: 10, background: "rgba(255,255,255,0.035)", color: "#f4f7fb", padding: "0 10px", outline: "none", fontSize: 13 },
  actionRow: { display: "flex", gap: 8 },
  sendButton: { height: 36, border: "1px solid rgba(255,255,255,0.1)", borderRadius: 10, background: "#f4f7fb", color: "#0a0c12", padding: "0 12px", fontWeight: 600, cursor: "pointer", fontSize: 13 },
  primaryButton: { flex: 1, width: "100%", height: 38, border: "1px solid rgba(255,255,255,0.1)", borderRadius: 10, background: "#f4f7fb", color: "#0a0c12", padding: "0 12px", fontWeight: 600, cursor: "pointer", fontSize: 13 },
  secondaryButton: { height: 38, border: "1px solid rgba(255,255,255,0.1)", borderRadius: 10, background: "transparent", color: "#f4f7fb", padding: "0 12px", fontWeight: 600, cursor: "pointer", fontSize: 13 },


  dvdState: { position: "relative", flex: 1, overflow: "hidden", background: "radial-gradient(circle at 30% 20%, rgba(255,255,255,0.055), transparent 32%), rgba(255,255,255,0.015)" },
  dvdButton: { position: "absolute", width: 146, height: 42, display: "inline-flex", alignItems: "center", justifyContent: "center", border: "1px solid rgba(255,255,255,0.16)", borderRadius: 12, background: "linear-gradient(135deg, #f4f7fb, #b9c4d6)", color: "#0a0c12", fontWeight: 750, cursor: "pointer", fontSize: 13, letterSpacing: 0, animation: "dvdFloatX 5.4s linear infinite alternate, dvdFloatY 3.7s linear infinite alternate, dvdTilt 2.6s ease-in-out infinite alternate, dvdGlow 4.2s ease-in-out infinite" },
  loggedOutState: { flex: 1, display: "flex", flexDirection: "column", justifyContent: "space-between", gap: 12, padding: "12px 14px 14px", overflow: "hidden" },
  previewStack: { flex: 1, display: "flex", flexDirection: "column", gap: 8, justifyContent: "flex-end", minHeight: 0, WebkitMaskImage: "linear-gradient(to bottom, transparent 0%, black 24%, black 100%)", maskImage: "linear-gradient(to bottom, transparent 0%, black 24%, black 100%)" },
  previewMessage: { borderBottom: "1px solid rgba(255,255,255,0.055)", padding: "9px 2px 10px" },
  previewMeta: { display: "flex", alignItems: "center", gap: 8, marginBottom: 3 },
  previewUser: { color: "#f4f7fb", fontSize: 12, fontWeight: 600 },
  previewTime: { marginLeft: "auto", color: "#626b7a", fontSize: 11 },
  previewText: { color: "#aeb7c6", fontSize: 13, lineHeight: 1.38 },
  previewReactions: { display: "flex", gap: 5, marginTop: 8 },
  loginPanel: { border: "1px solid rgba(255,255,255,0.08)", borderRadius: 14, background: "rgba(255,255,255,0.035)", padding: 14, display: "flex", flexDirection: "column", gap: 9 },
  connectButton: { width: "100%", height: 36, border: "1px solid rgba(255,255,255,0.1)", borderRadius: 10, background: "#f4f7fb", color: "#0a0c12", padding: "0 12px", fontWeight: 600, cursor: "pointer", fontSize: 13 },
  emptyState: { flex: 1, display: "flex", flexDirection: "column", justifyContent: "center", gap: 10, padding: 22 },
  emptyTitle: { fontSize: 16, fontWeight: 600 },
  emptyText: { color: "#8d97a8", fontSize: 13, lineHeight: 1.45 },
  error: { color: "#ff8a8a", fontSize: 12 },
  closedButton: { position: "fixed", right: 20, bottom: 20, zIndex: 80, display: "flex", alignItems: "center", gap: 8, border: "1px solid rgba(255,255,255,0.1)", borderRadius: 999, background: "rgba(10,12,18,0.72)", boxShadow: "0 14px 40px rgba(0,0,0,0.36)", color: "#f4f7fb", padding: "10px 13px", cursor: "pointer", fontWeight: 600, fontSize: 13 },
  liveDot: { display: "inline-block", width: 6, height: 6, borderRadius: 999, background: "#22c55e" },
};
