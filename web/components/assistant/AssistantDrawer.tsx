'use client';

import { useCallback, useEffect, useRef, useState, useSyncExternalStore, type CSSProperties } from 'react';
import { createPortal } from 'react-dom';
import { useRouter } from 'next/navigation';
import { ConfirmDialog } from '@/components/ConfirmDialog';
import { Composer } from '@/components/assistant/Composer';
import { ConversationList } from '@/components/assistant/ConversationList';
import {
  IconAgentRuntime,
  IconClose,
  IconCollapse,
  IconExpand,
  IconHistory,
  IconNewChat,
  IconSparkle,
} from '@/components/assistant/icons';
import {
  MessageThread,
  type ThreadBubble,
} from '@/components/assistant/MessageThread';
import {
  archiveChatConversation,
  ChatClientError,
  createChatConversation,
  listChatConversations,
  listChatMessages,
  runChatUserAction,
  setChatAccessTokenOverride,
  streamChatTurn,
  type ChatConversation,
  type ChatMessage,
} from '@/lib/api/chat';
import { ensurePublicChatSession, resetPublicChatSession } from '@/lib/api/public-chat';
import { agentRuntimeConfigured } from '@/lib/api/agent-runtime-chat';
import { agentRuntimeSessionUrl } from '@/lib/api/agent-runtime-link';
import { ASSISTANT_ASK_EVENT, type AssistantAskDetail } from '@/lib/assistant-ask';
import { useAuth } from '@/lib/auth/AuthProvider';
import {
  clearLastConversationId,
  readLastConversationId,
  writeLastConversationId,
} from '@/lib/chat/last-conversation';
import {
  isSafeAdminHref,
  mergeLinks,
  parseLinksFromAssistantText,
  parseToolLinks,
} from '@/lib/chat/links';
import {
  parseProposal,
  parseProposalOutcome,
  type ProposalCard,
  type ProposalOutcome,
} from '@/lib/chat/proposal';
import type { ProposalDecision } from '@/components/assistant/ProposalCardView';
import { titleFromFirstMessage } from '@/lib/chat/title';
import styles from '@/components/assistant/assistant.module.css';

/** Pone el resultado de Confirmar / Cancelar en su tarjeta (o lo deja suelto si no está). */
function applyOutcome(bubbles: ThreadBubble[], outcome: ProposalOutcome, key: string): ThreadBubble[] {
  const idx = bubbles.findIndex((item) => item.proposal?.id === outcome.proposalId);
  if (idx < 0) {
    return [...bubbles, { key, role: 'tool', content: outcome.message, outcome, links: outcome.links }];
  }
  return bubbles.map((item, index) =>
    index === idx
      ? { ...item, outcome, links: mergeLinks(item.links ?? [], outcome.links) }
      : item,
  );
}

function toBubbles(rows: ChatMessage[]): ThreadBubble[] {
  let bubbles: ThreadBubble[] = [];
  for (const row of rows) {
    if (row.role !== 'user' && row.role !== 'assistant' && row.role !== 'tool') {
      continue;
    }
    if (row.role === 'tool') {
      const outcome = parseProposalOutcome(row.toolResult);
      if (outcome) {
        bubbles = applyOutcome(bubbles, outcome, row.id);
        continue;
      }
    }
    bubbles.push({
      key: row.id,
      role: row.role,
      content: row.content,
      at: row.createdAt,
      toolName: row.toolName ?? undefined,
      proposal: row.role === 'tool' ? (parseProposal(row.toolResult) ?? undefined) : undefined,
      links:
        row.role === 'tool'
          ? parseToolLinks(row.toolResult ?? row.content)
          : row.role === 'assistant'
            ? parseLinksFromAssistantText(row.content)
            : undefined,
    });
  }
  return bubbles;
}

function statusMessage(error: unknown): string {
  if (error instanceof ChatClientError) {
    return error.message;
  }
  return 'No hay red.';
}

function subscribeNever(): () => void {
  return () => undefined;
}

const NEAR_BOTTOM_PX = 40;
const TICK_MS = 32;

function nextTypeChunk(queue: string): string {
  if (!queue) {
    return '';
  }
  const space = queue.indexOf(' ', 1);
  if (space > 0 && space <= 18) {
    return queue.slice(0, space + 1);
  }
  return queue.slice(0, Math.min(2, queue.length));
}

function isNearBottom(el: HTMLElement): boolean {
  return el.scrollHeight - el.scrollTop - el.clientHeight < NEAR_BOTTOM_PX;
}

/**
 * Botón burbuja + drawer del asistente. Caja y el resto siguen detrás.
 *
 * @remarks `staff`: JWT Staff. `public`: sesión anónima de la landing (solo
 * get_help). Misma UI. Tools en una línea. Archivar = DELETE C2. En `public`
 * se abre con `#asistente` o con `askAssistant` (abre y envía).
 */
export function AssistantLauncher({
  variant = 'staff',
}: {
  variant?: 'staff' | 'public';
}) {
  const router = useRouter();
  const { session } = useAuth();
  const tenantId = variant === 'public' ? 'public' : (session?.tenantId ?? '');
  const userId = variant === 'public' ? 'landing' : (session?.userId ?? '');
  const mounted = useSyncExternalStore(subscribeNever, () => true, () => false);

  const [open, setOpen] = useState(false);
  const [conversations, setConversations] = useState<ChatConversation[]>([]);
  const [activeId, setActiveId] = useState<string | null>(null);
  const [bubbles, setBubbles] = useState<ThreadBubble[]>([]);
  const [listLoading, setListLoading] = useState(false);
  const [threadLoading, setThreadLoading] = useState(false);
  const [streaming, setStreaming] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [archiveId, setArchiveId] = useState<string | null>(null);
  const [archiving, setArchiving] = useState(false);
  const [historyOpen, setHistoryOpen] = useState(false);
  const [expanded, setExpanded] = useState(false);
  const [proposalBusy, setProposalBusy] = useState(false);

  const threadRef = useRef<HTMLDivElement>(null);
  const activeIdRef = useRef<string | null>(null);
  const abortRef = useRef<AbortController | null>(null);
  const stickRef = useRef(true);
  const jumpingRef = useRef(false);
  const lastTouchYRef = useRef(0);
  const queueRef = useRef('');
  const tickRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const assistantKeyRef = useRef<string | null>(null);
  const sseOpenRef = useRef(false);

  const listBusy = listLoading || threadLoading || archiving;

  useEffect(() => {
    activeIdRef.current = activeId;
  }, [activeId]);

  useEffect(() => {
    return () => {
      abortRef.current?.abort();
      if (tickRef.current) {
        clearTimeout(tickRef.current);
      }
    };
  }, []);

  const scrollIfStuck = useCallback(() => {
    const el = threadRef.current;
    if (el && stickRef.current) {
      jumpingRef.current = true;
      el.scrollTop = el.scrollHeight;
      requestAnimationFrame(() => {
        jumpingRef.current = false;
      });
    }
  }, []);

  const drainQueue = useCallback(() => {
    if (tickRef.current) {
      clearTimeout(tickRef.current);
      tickRef.current = null;
    }
    const chunk = nextTypeChunk(queueRef.current);
    if (!chunk) {
      if (!sseOpenRef.current) {
        setStreaming(false);
      }
      return;
    }
    queueRef.current = queueRef.current.slice(chunk.length);
    const assistantKey = assistantKeyRef.current;
    setBubbles((prev) => {
      const idx = assistantKey
        ? prev.findIndex((item) => item.key === assistantKey)
        : -1;
      if (idx < 0) {
        const key = assistantKey ?? `local-assistant-${Date.now()}`;
        assistantKeyRef.current = key;
        return [
          ...prev,
          {
            key,
            role: 'assistant',
            content: chunk,
            links: parseLinksFromAssistantText(chunk),
          },
        ];
      }
      return prev.map((item, index) => {
        if (index !== idx) {
          return item;
        }
        const content = item.content + chunk;
        return {
          ...item,
          content,
          links: parseLinksFromAssistantText(content),
        };
      });
    });
    tickRef.current = setTimeout(drainQueue, TICK_MS);
  }, []);

  useEffect(() => {
    scrollIfStuck();
  }, [bubbles, streaming, scrollIfStuck]);

  useEffect(() => {
    if (!open) {
      return;
    }
    const node = threadRef.current;
    if (!node) {
      return;
    }
    const scroller: HTMLElement = node;
    function onScroll(): void {
      if (jumpingRef.current) {
        return;
      }
      stickRef.current = isNearBottom(scroller);
    }
    function onWheel(e: WheelEvent): void {
      if (e.deltaY < 0) {
        stickRef.current = false;
      }
    }
    function onTouchStart(e: TouchEvent): void {
      lastTouchYRef.current = e.touches[0]?.clientY ?? 0;
    }
    function onTouchMove(e: TouchEvent): void {
      const y = e.touches[0]?.clientY ?? lastTouchYRef.current;
      if (y - lastTouchYRef.current > 6) {
        stickRef.current = false;
      }
      lastTouchYRef.current = y;
    }
    scroller.addEventListener('scroll', onScroll, { passive: true });
    scroller.addEventListener('wheel', onWheel, { passive: true });
    scroller.addEventListener('touchstart', onTouchStart, { passive: true });
    scroller.addEventListener('touchmove', onTouchMove, { passive: true });
    return () => {
      scroller.removeEventListener('scroll', onScroll);
      scroller.removeEventListener('wheel', onWheel);
      scroller.removeEventListener('touchstart', onTouchStart);
      scroller.removeEventListener('touchmove', onTouchMove);
    };
  }, [open, expanded, bubbles.length]);

  useEffect(() => {
    if (!open) {
      return;
    }
    function onKey(event: KeyboardEvent): void {
      if (event.key !== 'Escape') {
        return;
      }
      if (historyOpen) {
        setHistoryOpen(false);
        return;
      }
      if (expanded) {
        setExpanded(false);
        return;
      }
      handleClose();
    }
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [open, historyOpen, expanded]);

  useEffect(() => {
    if (!open) {
      return;
    }
    const previous = document.body.style.overflow;
    document.body.style.overflow = 'hidden';
    return () => {
      document.body.style.overflow = previous;
    };
  }, [open]);

  const loadMessages = useCallback(async (id: string) => {
    setThreadLoading(true);
    setError(null);
    try {
      const rows = await listChatMessages(id);
      setBubbles(toBubbles(rows));
    } catch (err) {
      setError(statusMessage(err));
      setBubbles([]);
    } finally {
      setThreadLoading(false);
    }
  }, []);

  const selectConversation = useCallback(
    async (id: string, title?: string | null) => {
      activeIdRef.current = id;
      setActiveId(id);
      if (tenantId && userId) {
        writeLastConversationId(tenantId, userId, id);
      }
      await loadMessages(id);
    },
    [loadMessages, tenantId, userId],
  );

  const loadList = useCallback(
    async (preferId?: string | null) => {
      if (variant === 'staff' && (!tenantId || !userId)) {
        return;
      }
      setListLoading(true);
      setError(null);
      try {
        const items = await listChatConversations();
        setConversations(items);
        const last = preferId ?? readLastConversationId(tenantId, userId);
        const pick =
          (last && items.some((item) => item.id === last) ? last : null) ??
          items[0]?.id ??
          null;
        if (pick) {
          const picked = items.find((item) => item.id === pick);
          await selectConversation(pick, picked?.title);
        } else {
          activeIdRef.current = null;
          setActiveId(null);
          setBubbles([]);
        }
      } catch (err) {
        if (
          variant === 'public' &&
          err instanceof ChatClientError &&
          err.status === 401
        ) {
          resetPublicChatSession();
          const fresh = await ensurePublicChatSession();
          setChatAccessTokenOverride(fresh.token);
          const items = await listChatConversations();
          setConversations(items);
          const pick = items[0]?.id ?? null;
          if (pick) {
            const picked = items.find((item) => item.id === pick);
            await selectConversation(pick, picked?.title);
          } else {
            activeIdRef.current = null;
            setActiveId(null);
            setBubbles([]);
          }
          return;
        }
        setError(statusMessage(err));
        setConversations([]);
        activeIdRef.current = null;
        setActiveId(null);
        setBubbles([]);
      } finally {
        setListLoading(false);
      }
    },
    [selectConversation, tenantId, userId, variant],
  );

  const handleOpen = useCallback(async () => {
    setOpen(true);
    if (variant === 'public') {
      try {
        const session = await ensurePublicChatSession();
        setChatAccessTokenOverride(session.token);
        await loadList(session.conversation.id);
      } catch (err) {
        if (err instanceof ChatClientError && err.status === 401) {
          resetPublicChatSession();
          try {
            const session = await ensurePublicChatSession();
            setChatAccessTokenOverride(session.token);
            await loadList(session.conversation.id);
          } catch (retryErr) {
            setError(statusMessage(retryErr));
          }
        } else {
          setError(statusMessage(err));
        }
      }
      return;
    }
    await loadList();
  }, [loadList, variant]);

  const sendRef = useRef(handleSend);
  useEffect(() => {
    sendRef.current = handleSend;
  });

  useEffect(() => {
    if (variant !== 'public') {
      return;
    }
    function maybeOpen(): void {
      if (window.location.hash === '#asistente') {
        void handleOpen();
      }
    }
    function onAsk(event: Event): void {
      const message = (event as CustomEvent<AssistantAskDetail>).detail?.message?.trim();
      if (message) {
        void handleOpen().then(() => sendRef.current(message));
      }
    }
    maybeOpen();
    window.addEventListener('hashchange', maybeOpen);
    window.addEventListener(ASSISTANT_ASK_EVENT, onAsk);
    return () => {
      window.removeEventListener('hashchange', maybeOpen);
      window.removeEventListener(ASSISTANT_ASK_EVENT, onAsk);
    };
  }, [handleOpen, variant]);

  function handleClose(): void {
    abortRef.current?.abort();
    setHistoryOpen(false);
    setExpanded(false);
    setOpen(false);
  }

  function handleStop(): void {
    abortRef.current?.abort();
  }

  function handleOpenLink(href: string): void {
    if (variant === 'public' || !isSafeAdminHref(href)) {
      return;
    }
    handleClose();
    router.push(href);
  }

  async function handleNew(): Promise<void> {
    setError(null);
    try {
      const created = await createChatConversation();
      setConversations((prev) => [
        created,
        ...prev.filter((item) => item.id !== created.id),
      ]);
      await selectConversation(created.id, created.title);
      setBubbles([]);
    } catch (err) {
      setError(statusMessage(err));
    }
  }

  async function confirmArchive(): Promise<void> {
    if (!archiveId) {
      return;
    }
    setArchiving(true);
    setError(null);
    try {
      await archiveChatConversation(archiveId);
      const next = conversations.filter((item) => item.id !== archiveId);
      setConversations(next);
      if (activeId === archiveId) {
        const fallback = next[0]?.id ?? null;
        if (fallback) {
          await selectConversation(
            fallback,
            next.find((item) => item.id === fallback)?.title,
          );
        } else {
          activeIdRef.current = null;
          setActiveId(null);
          setBubbles([]);
          if (tenantId && userId) {
            clearLastConversationId(tenantId, userId);
          }
        }
      }
      setArchiveId(null);
    } catch (err) {
      setError(statusMessage(err));
    } finally {
      setArchiving(false);
    }
  }

  async function handleProposal(card: ProposalCard, decision: ProposalDecision): Promise<void> {
    const conversationId = activeIdRef.current;
    if (!conversationId || variant !== 'staff') {
      return;
    }
    setProposalBusy(true);
    setError(null);
    try {
      const result = await runChatUserAction(conversationId, card.confirmTool, {
        proposalId: card.id,
        decision,
      });
      const outcome = parseProposalOutcome(result.output);
      if (!outcome) {
        setError('El asistente no pudo confirmar. Probá de nuevo.');
        return;
      }
      setBubbles((prev) => applyOutcome(prev, outcome, result.message.id));
    } catch (err) {
      setError(statusMessage(err));
    } finally {
      setProposalBusy(false);
    }
  }

  async function handleSend(text: string): Promise<void> {
    setError(null);
    let conversationId = activeIdRef.current;
    abortRef.current?.abort();
    const controller = new AbortController();
    abortRef.current = controller;
    try {
      if (!conversationId) {
        const created = await createChatConversation();
        conversationId = created.id;
        setConversations((prev) => [created, ...prev]);
        activeIdRef.current = created.id;
        setActiveId(created.id);
        if (tenantId && userId) {
          writeLastConversationId(tenantId, userId, created.id);
        }
      }

      const id = conversationId;
      setConversations((prev) =>
        prev.map((item) =>
          item.id === id && !item.title?.trim()
            ? { ...item, title: titleFromFirstMessage(text) }
            : item,
        ),
      );

      const userKey = `local-user-${Date.now()}`;
      const assistantKey = `local-assistant-${Date.now()}`;
      assistantKeyRef.current = assistantKey;
      queueRef.current = '';
      if (tickRef.current) {
        clearTimeout(tickRef.current);
        tickRef.current = null;
      }
      stickRef.current = true;
      sseOpenRef.current = true;
      setBubbles((prev) => [
        ...prev,
        { key: userKey, role: 'user', content: text, at: new Date().toISOString() },
      ]);
      setStreaming(true);

      const outcome = await streamChatTurn(
        id,
        text,
        {
          onToolStart: (toolCallId, toolName) => {
            setBubbles((prev) => {
              if (prev.some((item) => item.key === toolCallId)) {
                return prev;
              }
              return [
                ...prev,
                {
                  key: toolCallId,
                  role: 'tool',
                  content: '',
                  toolName,
                  pending: true,
                },
              ];
            });
          },
          onToolDone: (toolCallId, toolName, output) => {
            const links = parseToolLinks(output);
            const proposal = parseProposal(output) ?? undefined;
            setBubbles((prev) =>
              prev.map((item) =>
                item.key === toolCallId
                  ? { ...item, toolName, pending: false, links, proposal }
                  : item,
              ),
            );
          },
          onTextDelta: (delta) => {
            if (!delta) {
              return;
            }
            queueRef.current += delta;
            if (!tickRef.current) {
              drainQueue();
            }
          },
          onStreamError: (message) => {
            if (message.trim()) {
              setError(message);
            }
          },
        },
        controller.signal,
      );

      const items = await listChatConversations();
      setConversations(items);
    } catch (err) {
      setError(statusMessage(err));
    } finally {
      sseOpenRef.current = false;
      if (abortRef.current === controller) {
        abortRef.current = null;
      }
      if (!queueRef.current && !tickRef.current) {
        setStreaming(false);
      }
    }
  }

  const helloName = session?.name?.trim().split(/\s+/)[0];
  const runtimeUrl =
    variant === 'staff' && agentRuntimeConfigured()
      ? agentRuntimeSessionUrl({
          baseUrl: process.env.NEXT_PUBLIC_AGENT_RUNTIME_URL,
          accessToken: session?.accessToken,
          refreshToken: session?.refreshToken,
        })
      : null;
  const isEmpty = !listLoading && !threadLoading && bubbles.length === 0;
  const disclaimer =
    variant === 'staff'
      ? 'Este asistente usa inteligencia artificial y puede equivocarse. No cambia nada sin que lo confirmes.'
      : 'Este asistente usa inteligencia artificial para responderte.';

  const overlay = (
    <>
      <div
        className={`${styles.root} ${open ? styles.rootOpen : ''} ${expanded ? styles.expanded : ''}`}
        hidden={!open}
      >
        <button
          type="button"
          className={`${styles.overlay} ${expanded ? styles.overlayHidden : ''}`}
          aria-label="Cerrar asistente"
          onClick={handleClose}
        />
        <aside
          id="assistant-panel"
          className={`${styles.panel} ${expanded ? styles.panelExpanded : ''}`}
          style={
            expanded
              ? ({
                  position: 'fixed',
                  inset: 0,
                  width: '100%',
                  height: '100dvh',
                  maxWidth: 'none',
                  borderLeft: 'none',
                } satisfies CSSProperties)
              : undefined
          }
          role="dialog"
          aria-modal="true"
          aria-labelledby="assistant-title"
        >
          <header className={styles.header}>
            <h2 id="assistant-title" className={styles.title}>
              <IconSparkle />
              Asistente
            </h2>
            <div className={styles.headerActions}>
              {variant === 'staff' && runtimeUrl ? (
                <button
                  type="button"
                  className={styles.iconBtn}
                  aria-label="Abrir Agent Runtime"
                  title="Abrir Agent Runtime"
                  onClick={() => window.open(runtimeUrl, '_blank', 'noopener,noreferrer')}
                >
                  <IconAgentRuntime />
                </button>
              ) : null}
              <button
                type="button"
                className={styles.iconBtn}
                aria-label={expanded ? 'Reducir asistente' : 'Expandir asistente'}
                title={expanded ? 'Reducir' : 'Expandir'}
                aria-pressed={expanded}
                onClick={() => setExpanded((value) => !value)}
              >
                {expanded ? <IconCollapse /> : <IconExpand />}
              </button>
              <button
                type="button"
                className={styles.iconBtn}
                aria-label="Cerrar asistente"
                onClick={handleClose}
              >
                <IconClose />
              </button>
            </div>
          </header>

          {error ? <p className={`err-msg ${styles.error}`}>{error}</p> : null}

          {historyOpen ? (
            <ConversationList
              items={conversations}
              activeId={activeId}
              disabled={listBusy || streaming}
              onBack={() => setHistoryOpen(false)}
              onSelect={(id) => {
                const item = conversations.find((row) => row.id === id);
                setHistoryOpen(false);
                void selectConversation(id, item?.title);
              }}
              onArchive={setArchiveId}
            />
          ) : (
            <div className={`${styles.main} ${isEmpty ? styles.mainEmpty : ''}`}>
              <div className={styles.toolbar}>
                {isEmpty ? null : (
                  <button
                    type="button"
                    className={styles.toolBtn}
                    aria-label="Nuevo chat"
                    title="Nuevo chat"
                    disabled={listBusy || streaming}
                    onClick={() => {
                      void handleNew();
                    }}
                  >
                    <IconNewChat />
                  </button>
                )}
                <button
                  type="button"
                  className={styles.toolBtn}
                  aria-label="Chats anteriores"
                  title="Chats anteriores"
                  onClick={() => setHistoryOpen(true)}
                >
                  <IconHistory />
                </button>
              </div>
              <div className={`${styles.threadWrap} app-scroll`} ref={threadRef}>
                {listLoading || threadLoading ? (
                  <p className="muted">Cargando…</p>
                ) : (
                  <MessageThread
                    items={bubbles}
                    streaming={streaming}
                    helloName={variant === 'staff' ? helloName : undefined}
                    disclaimer={disclaimer}
                    onOpenLink={handleOpenLink}
                    proposalBusy={proposalBusy}
                    onProposal={(card, decision) => {
                      void handleProposal(card, decision);
                    }}
                  />
                )}
              </div>
              <Composer
                disabled={listBusy}
                streaming={streaming}
                placeholder="Preguntame"
                onSend={(text) => void handleSend(text)}
                onStop={handleStop}
              />
            </div>
          )}
        </aside>
      </div>

      <ConfirmDialog
        open={archiveId !== null}
        title="Archivar conversación"
        description="Sale de la lista. No borra los mensajes."
        confirmLabel="Archivar"
        busy={archiving}
        onConfirm={() => {
          void confirmArchive();
        }}
        onCancel={() => setArchiveId(null)}
      />
    </>
  );

  return (
    <>
      {mounted
        ? createPortal(
            <button
              type="button"
              className={styles.fab}
              aria-expanded={open}
              aria-controls="assistant-panel"
              aria-label="Abrir asistente"
              title="Asistente"
              hidden={open}
              onClick={() => {
                void handleOpen();
              }}
            >
              <IconSparkle size={22} />
            </button>,
            document.body,
          )
        : null}
      {mounted ? createPortal(overlay, document.body) : null}
    </>
  );
}
