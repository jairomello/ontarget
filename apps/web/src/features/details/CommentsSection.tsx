import { useCallback, useEffect, useState } from "react";
import { api, ApiError, formatDateTime } from "../../lib/api";
import type { CommentSummary, TaskComment } from "../../store/types";
import styles from "./CommentsSection.module.css";

const BODY_MAX_LENGTH = 2000;

/** Tempo relativo curto (ex.: "agora", "5 min", "2 h", "3 d"). */
function relativeTime(timestamp: number): string {
  const diff = Date.now() - timestamp;
  const minutes = Math.floor(diff / 60_000);
  if (minutes < 1) return "agora";
  if (minutes < 60) return `${minutes} min`;
  const hours = Math.floor(minutes / 60);
  if (hours < 24) return `${hours} h`;
  const days = Math.floor(hours / 24);
  if (days < 30) return `${days} d`;
  return formatDateTime(timestamp);
}

interface CommentsSectionProps {
  projectId: string;
  taskId: string;
  currentUserId: string;
  isAdmin: boolean;
}

/**
 * Seção de comentários em tarefas (specs/task-comments): threads de 2 níveis,
 * likes por usuário, autoria e data-hora. Respostas carregadas sob demanda.
 */
export function CommentsSection({ projectId, taskId, currentUserId, isAdmin }: CommentsSectionProps) {
  const [threads, setThreads] = useState<TaskComment[]>([]);
  const [summary, setSummary] = useState<CommentSummary>({ commentsCount: 0, repliesCount: 0, likesCount: 0 });
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [composerText, setComposerText] = useState("");
  const [submitting, setSubmitting] = useState(false);
  const [replyingTo, setReplyingTo] = useState<string | null>(null);
  const [replyText, setReplyText] = useState("");
  const [editingId, setEditingId] = useState<string | null>(null);
  const [editText, setEditText] = useState("");
  const [repliesByRoot, setRepliesByRoot] = useState<Record<string, TaskComment[]>>({});
  const [expandedReplies, setExpandedReplies] = useState<Set<string>>(new Set());

  const load = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const result = await api.listComments(projectId, taskId);
      setThreads(result.data);
      setSummary(result.summary);
    } catch (caught) {
      setError(caught instanceof ApiError ? caught.message : "Erro ao carregar comentários");
    } finally {
      setLoading(false);
    }
  }, [projectId, taskId]);

  useEffect(() => {
    void load();
  }, [load]);

  const createComment = async (body: string, parentId?: string | null) => {
    if (submitting || !body.trim()) return;
    setSubmitting(true);
    setError(null);
    try {
      const { comment } = await api.createComment(projectId, taskId, { body: body.trim(), parentId });
      if (parentId) {
        setRepliesByRoot((prev) => ({
          ...prev,
          [parentId]: [...(prev[parentId] ?? []), comment],
        }));
        setThreads((prev) =>
          prev.map((t) => (t.id === parentId ? { ...t, replyCount: (t.replyCount ?? 0) + 1 } : t)),
        );
        setExpandedReplies((prev) => new Set(prev).add(parentId));
        setReplyingTo(null);
        setReplyText("");
      } else {
        setThreads((prev) => [comment, ...prev]);
        setComposerText("");
      }
      setSummary((prev) => ({
        ...prev,
        commentsCount: prev.commentsCount + 1,
        repliesCount: parentId ? prev.repliesCount + 1 : prev.repliesCount,
      }));
    } catch (caught) {
      setError(caught instanceof ApiError ? caught.message : "Erro ao criar comentário");
    } finally {
      setSubmitting(false);
    }
  };

  const toggleLike = async (comment: TaskComment, isReply: boolean, rootId?: string) => {
    const optimistic = !comment.likedByMe;
    const update = (c: TaskComment) =>
      c.id === comment.id
        ? { ...c, likedByMe: optimistic, likesCount: c.likesCount + (optimistic ? 1 : -1) }
        : c;

    if (isReply && rootId) {
      setRepliesByRoot((prev) => ({
        ...prev,
        [rootId]: (prev[rootId] ?? []).map(update),
      }));
    } else {
      setThreads((prev) => prev.map(update));
    }

    try {
      const result = optimistic
        ? await api.likeComment(projectId, taskId, comment.id)
        : await api.unlikeComment(projectId, taskId, comment.id);
      const sync = (c: TaskComment) =>
        c.id === comment.id
          ? { ...c, likedByMe: result.likedByMe, likesCount: result.likesCount, likes: result.likes }
          : c;
      if (isReply && rootId) {
        setRepliesByRoot((prev) => ({ ...prev, [rootId]: (prev[rootId] ?? []).map(sync) }));
      } else {
        setThreads((prev) => prev.map(sync));
      }
    } catch {
      // reverte em erro
      if (isReply && rootId) {
        setRepliesByRoot((prev) => ({ ...prev, [rootId]: (prev[rootId] ?? []).map(update) }));
      } else {
        setThreads((prev) => prev.map(update));
      }
    }
  };

  const saveEdit = async (commentId: string, isReply: boolean, rootId?: string) => {
    if (!editText.trim()) return;
    try {
      const { comment } = await api.updateComment(projectId, taskId, commentId, editText.trim());
      const update = (c: TaskComment) => (c.id === commentId ? comment : c);
      if (isReply && rootId) {
        setRepliesByRoot((prev) => ({ ...prev, [rootId]: (prev[rootId] ?? []).map(update) }));
      } else {
        setThreads((prev) => prev.map(update));
      }
      setEditingId(null);
      setEditText("");
    } catch (caught) {
      setError(caught instanceof ApiError ? caught.message : "Erro ao editar");
    }
  };

  const deleteComment = async (comment: TaskComment, isReply: boolean, rootId?: string) => {
    if (!window.confirm("Excluir este comentário?")) return;
    try {
      await api.deleteComment(projectId, taskId, comment.id);
      if (isReply && rootId) {
        setRepliesByRoot((prev) => ({
          ...prev,
          [rootId]: (prev[rootId] ?? []).filter((c) => c.id !== comment.id),
        }));
        setThreads((prev) =>
          prev.map((t) => (t.id === rootId ? { ...t, replyCount: Math.max(0, (t.replyCount ?? 1) - 1) } : t)),
        );
      } else {
        setThreads((prev) => prev.filter((t) => t.id !== comment.id));
        setRepliesByRoot((prev) => {
          const next = { ...prev };
          delete next[comment.id];
          return next;
        });
      }
      setSummary((prev) => ({
        ...prev,
        commentsCount: Math.max(0, prev.commentsCount - 1),
        repliesCount: isReply ? Math.max(0, prev.repliesCount - 1) : prev.repliesCount,
      }));
    } catch (caught) {
      setError(caught instanceof ApiError ? caught.message : "Erro ao excluir");
    }
  };

  const loadReplies = async (rootId: string) => {
    if (expandedReplies.has(rootId)) {
      setExpandedReplies((prev) => {
        const next = new Set(prev);
        next.delete(rootId);
        return next;
      });
      return;
    }
    try {
      const { data } = await api.listCommentReplies(projectId, taskId, rootId);
      setRepliesByRoot((prev) => ({ ...prev, [rootId]: data }));
      setExpandedReplies((prev) => new Set(prev).add(rootId));
    } catch (caught) {
      setError(caught instanceof ApiError ? caught.message : "Erro ao carregar respostas");
    }
  };

  const renderComment = (comment: TaskComment, isReply: boolean, rootId?: string) => {
    const isAuthor = comment.author?.id === currentUserId;
    const canDelete = isAuthor || isAdmin;
    const isEditing = editingId === comment.id;

    return (
      <div key={comment.id} className={isReply ? styles.reply : styles.comment} data-testid="comment-item">
        <div className={styles.commentHeader}>
          <span className={styles.author}>{comment.author?.name ?? "Desconhecido"}</span>
          <span className={styles.time} title={formatDateTime(comment.createdAt)}>
            {relativeTime(comment.createdAt)}
          </span>
          {comment.editedAt && <span className={styles.edited}>(editado)</span>}
        </div>

        {isEditing ? (
          <div className={styles.editComposer}>
            <textarea
              className={styles.textarea}
              value={editText}
              onChange={(e) => setEditText(e.target.value)}
              maxLength={BODY_MAX_LENGTH}
              rows={2}
              autoFocus
              data-testid="comment-edit-composer"
            />
            <div className={styles.composerActions}>
              <button type="button" className={styles.btnPrimary} onClick={() => void saveEdit(comment.id, isReply, rootId)}>
                Salvar
              </button>
              <button type="button" className={styles.btnGhost} onClick={() => setEditingId(null)}>
                Cancelar
              </button>
            </div>
          </div>
        ) : (
          <p className={styles.body}>{comment.body}</p>
        )}

        <div className={styles.actions}>
          <button
            type="button"
            className={`${styles.actionBtn} ${comment.likedByMe ? styles.liked : ""}`}
            onClick={() => void toggleLike(comment, isReply, rootId)}
            aria-pressed={comment.likedByMe}
            title={comment.likes && comment.likes.length > 0 ? `Curtido por: ${comment.likes.join(", ")}` : undefined}
            data-testid="comment-like"
          >
            <svg width="14" height="14" viewBox="0 0 24 24" fill={comment.likedByMe ? "currentColor" : "none"} stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
              <path d="M7 10v12M15 5.88 14 10h5.83a2 2 0 0 1 1.92 2.56l-2.33 8A2 2 0 0 1 17.5 22H4a2 2 0 0 1-2-2v-8a2 2 0 0 1 2-2h2.76a2 2 0 0 0 1.79-1.11L12 2a3.13 3.13 0 0 1 3 3.88Z" />
            </svg>
            {comment.likesCount > 0 && <span>{comment.likesCount}</span>}
          </button>
          {!isReply && (
            <button
              type="button"
              className={styles.actionBtn}
              onClick={() => {
                setReplyingTo(replyingTo === comment.id ? null : comment.id);
                setReplyText("");
              }}
              data-testid="comment-reply"
            >
              Responder
            </button>
          )}
          {isAuthor && !isEditing && (
            <button
              type="button"
              className={styles.actionBtn}
              onClick={() => {
                setEditingId(comment.id);
                setEditText(comment.body);
              }}
              data-testid="comment-edit"
            >
              Editar
            </button>
          )}
          {canDelete && (
            <button
              type="button"
              className={`${styles.actionBtn} ${styles.danger}`}
              onClick={() => void deleteComment(comment, isReply, rootId)}
              data-testid="comment-delete"
            >
              Excluir
            </button>
          )}
        </div>

        {!isReply && replyingTo === comment.id && (
          <div className={styles.replyComposer}>
            <textarea
              className={styles.textarea}
              value={replyText}
              onChange={(e) => setReplyText(e.target.value)}
              placeholder="Escreva uma resposta…"
              maxLength={BODY_MAX_LENGTH}
              rows={2}
              autoFocus
              data-testid="comment-reply-composer"
            />
            <div className={styles.composerActions}>
              <button
                type="button"
                className={styles.btnPrimary}
                disabled={submitting || !replyText.trim()}
                onClick={() => void createComment(replyText, comment.id)}
              >
                Responder
              </button>
              <button type="button" className={styles.btnGhost} onClick={() => setReplyingTo(null)}>
                Cancelar
              </button>
            </div>
          </div>
        )}

        {!isReply && (comment.replyCount ?? 0) > 0 && (
          <button
            type="button"
            className={styles.showReplies}
            onClick={() => void loadReplies(comment.id)}
            data-testid="comment-show-replies"
          >
            {expandedReplies.has(comment.id)
              ? "Ocultar respostas"
              : `Ver ${comment.replyCount} resposta${comment.replyCount === 1 ? "" : "s"}`}
          </button>
        )}

        {!isReply && expandedReplies.has(comment.id) && (
          <div className={styles.replies}>
            {(repliesByRoot[comment.id] ?? []).map((reply) => renderComment(reply, true, comment.id))}
          </div>
        )}
      </div>
    );
  };

  return (
    <div className={styles.container} data-testid="comments-section">
      <div className={styles.summary}>
        {summary.commentsCount} comentário{summary.commentsCount === 1 ? "" : "s"}
        {summary.likesCount > 0 && ` · ${summary.likesCount} curtida${summary.likesCount === 1 ? "" : "s"}`}
      </div>

      <div className={styles.composer}>
        <textarea
          className={styles.textarea}
          value={composerText}
          onChange={(e) => setComposerText(e.target.value)}
          placeholder="Escreva um comentário…"
          maxLength={BODY_MAX_LENGTH}
          rows={2}
          data-testid="comment-composer"
        />
        <div className={styles.composerFooter}>
          <span className={styles.counter}>
            {composerText.length}/{BODY_MAX_LENGTH}
          </span>
          <button
            type="button"
            className={styles.btnPrimary}
            disabled={submitting || !composerText.trim()}
            onClick={() => void createComment(composerText)}
            data-testid="comment-submit"
          >
            Comentar
          </button>
        </div>
      </div>

      {error && <p className={styles.error} role="alert">{error}</p>}

      {loading ? (
        <p className={styles.empty}>Carregando…</p>
      ) : threads.length === 0 ? (
        <p className={styles.empty} data-testid="comments-empty">
          Nenhum comentário ainda.
        </p>
      ) : (
        <div className={styles.list}>{threads.map((thread) => renderComment(thread, false))}</div>
      )}
    </div>
  );
}
