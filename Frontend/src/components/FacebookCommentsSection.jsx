import React, { useState, useEffect } from 'react';
import {
  MessageSquare,
  FileText,
  RefreshCw,
  ExternalLink,
  Clock,
  AlertTriangle,
  Bell,
  ChevronDown,
  ChevronUp,
} from 'lucide-react';
import { apiService } from '../services/api';

const SEEN_COMMENTS_KEY = 'mira_seen_comment_keys_v1';

function formatCommentTime(createdTime) {
  if (!createdTime) return 'সময় পাওয়া যায়নি';
  const date = new Date(createdTime);
  if (Number.isNaN(date.getTime())) return 'সময় পাওয়া যায়নি';
  return date.toLocaleString(undefined, {
    year: 'numeric',
    month: 'short',
    day: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
  });
}

function getFacebookPostUrl(post) {
  if (post?.platformPostUrl) return post.platformPostUrl;
  const fbPlatform = (post?.platforms || []).find(
    (p) => (p.platform || '').toLowerCase() === 'facebook' && p.platformPostUrl
  );
  return fbPlatform?.platformPostUrl || null;
}

function getCommentKey(c, idx) {
  return c.id || `${c.postId}-${c.authorName || c.author || 'u'}-${c.createdAt || c.createdTime || idx}`;
}

function loadSeenKeys() {
  try {
    const raw = localStorage.getItem(SEEN_COMMENTS_KEY);
    return raw ? new Set(JSON.parse(raw)) : new Set();
  } catch {
    return new Set();
  }
}

function saveSeenKeys(keysSet) {
  try {
    localStorage.setItem(SEEN_COMMENTS_KEY, JSON.stringify(Array.from(keysSet)));
  } catch {
    // ignore storage errors
  }
}

export default function FacebookCommentsSection() {
  const [comments, setComments] = useState([]);
  const [posts, setPosts] = useState([]);
  const [activePanel, setActivePanel] = useState(null); // null | 'comments' | 'posts'
  const [unreadCount, setUnreadCount] = useState(0);
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [error, setError] = useState(null);

  const loadData = async (isRefresh = false) => {
    if (isRefresh) setRefreshing(true);
    else setLoading(true);
    setError(null);

    try {
      const postsRes = await apiService.getPosts();
      const allPosts = postsRes?.posts || postsRes?.data || (Array.isArray(postsRes) ? postsRes : []);
      const publishedPosts = allPosts.filter(
        (p) => (p.status || '').toLowerCase() === 'published' || Boolean(getFacebookPostUrl(p))
      );

      setPosts(publishedPosts);

      const results = await Promise.allSettled(
        publishedPosts.slice(0, 15).map(async (post) => {
          const postId = post.internalPostId || post.id || post.internalId || post._id || post.postId;
          const res = await apiService.getPostComments(postId, null, 25);
          const postUrl = getFacebookPostUrl(post);
          const postTitle = post.content || post.body || post.title || 'Facebook Post';
          return (res?.comments || []).map((c) => ({
            ...c,
            postId,
            postTitle: postTitle.length > 70 ? `${postTitle.slice(0, 70)}...` : postTitle,
            postUrl,
          }));
        })
      );

      const fulfilled = results.filter((r) => r.status === 'fulfilled');
      if (publishedPosts.length > 0 && fulfilled.length === 0) {
        const firstErr = results.find((r) => r.status === 'rejected')?.reason;
        setError(firstErr?.response?.data?.error || firstErr?.message || 'Could not load comments.');
      }

      const merged = fulfilled.flatMap((r) => r.value);
      merged.sort((a, b) => {
        const ta = a.createdAt || a.createdTime ? new Date(a.createdAt || a.createdTime).getTime() : 0;
        const tb = b.createdAt || b.createdTime ? new Date(b.createdAt || b.createdTime).getTime() : 0;
        return (Number.isNaN(tb) ? 0 : tb) - (Number.isNaN(ta) ? 0 : ta);
      });

      setComments(merged);

      const seen = loadSeenKeys();
      if (activePanel === 'comments') {
        merged.forEach((c, idx) => seen.add(getCommentKey(c, idx)));
        saveSeenKeys(seen);
        setUnreadCount(0);
      } else {
        const unseen = merged.filter((c, idx) => !seen.has(getCommentKey(c, idx))).length;
        setUnreadCount(unseen);
      }
    } catch (err) {
      setError(err?.response?.data?.error || err.message || 'Failed to load Facebook data.');
    } finally {
      setLoading(false);
      setRefreshing(false);
    }
  };

  useEffect(() => {
    loadData();
  }, []);

  const handleToggleComments = () => {
    if (activePanel === 'comments') {
      setActivePanel(null);
      return;
    }
    setActivePanel('comments');
    const seen = loadSeenKeys();
    comments.forEach((c, idx) => seen.add(getCommentKey(c, idx)));
    saveSeenKeys(seen);
    setUnreadCount(0);
  };

  const handleTogglePosts = () => {
    setActivePanel((prev) => (prev === 'posts' ? null : 'posts'));
  };

  return (
    <div className="glass-panel p-5 rounded-2xl border border-slate-800 space-y-4">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 flex-1">
          {/* Left: Facebook Comments Button with Unread Notification Badge */}
          <button
            type="button"
            onClick={handleToggleComments}
            className={`flex items-center justify-between p-3.5 rounded-xl border transition-colors text-left ${
              activePanel === 'comments'
                ? 'bg-sky-500/15 border-sky-500/40 text-slate-100'
                : 'bg-slate-900/60 hover:bg-slate-800/70 border-slate-800 text-slate-200'
            }`}
          >
            <div className="flex items-center gap-2.5">
              <MessageSquare className="w-4 h-4 text-sky-400" />
              <span className="text-sm font-semibold">Facebook Comments</span>
              <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-xs font-semibold bg-slate-800 text-slate-300 border border-slate-700">
                <Bell className={`w-3 h-3 ${unreadCount > 0 ? 'text-amber-400' : 'text-slate-400'}`} />
                <span className={unreadCount > 0 ? 'text-amber-400' : 'text-slate-400'}>
                  {unreadCount}
                </span>
              </span>
            </div>
            {activePanel === 'comments' ? (
              <ChevronUp className="w-4 h-4 text-slate-400" />
            ) : (
              <ChevronDown className="w-4 h-4 text-slate-400" />
            )}
          </button>

          {/* Right: Published Posts Button */}
          <button
            type="button"
            onClick={handleTogglePosts}
            className={`flex items-center justify-between p-3.5 rounded-xl border transition-colors text-left ${
              activePanel === 'posts'
                ? 'bg-emerald-500/15 border-emerald-500/40 text-slate-100'
                : 'bg-slate-900/60 hover:bg-slate-800/70 border-slate-800 text-slate-200'
            }`}
          >
            <div className="flex items-center gap-2.5">
              <FileText className="w-4 h-4 text-emerald-400" />
              <span className="text-sm font-semibold">Published Posts</span>
              <span className="px-2 py-0.5 rounded-full text-xs font-semibold bg-slate-800 text-slate-300 border border-slate-700">
                {posts.length}
              </span>
            </div>
            {activePanel === 'posts' ? (
              <ChevronUp className="w-4 h-4 text-slate-400" />
            ) : (
              <ChevronDown className="w-4 h-4 text-slate-400" />
            )}
          </button>
        </div>

        <button
          type="button"
          onClick={() => loadData(true)}
          disabled={refreshing || loading}
          className="inline-flex items-center gap-1.5 px-3 py-2 rounded-xl text-xs font-medium bg-slate-800/80 hover:bg-slate-700/80 text-slate-200 border border-slate-700/70 transition-colors disabled:opacity-50 self-start sm:self-center shrink-0"
        >
          <RefreshCw className={`w-3.5 h-3.5 ${refreshing ? 'animate-spin' : ''}`} />
          Refresh
        </button>
      </div>

      {error && (
        <div className="p-3 rounded-xl bg-rose-500/10 border border-rose-500/20 text-rose-300 text-xs flex items-center gap-2">
          <AlertTriangle className="w-4 h-4 shrink-0" />
          <span>{error}</span>
        </div>
      )}

      {/* Expanded Comments Panel */}
      {activePanel === 'comments' && (
        <div className="pt-2 border-t border-slate-800/80">
          {loading ? (
            <div className="py-6 text-center text-xs text-slate-400">Loading comments...</div>
          ) : comments.length === 0 ? (
            <div className="py-6 text-center text-xs text-slate-400">
              এখনো কোনো Facebook কমেন্ট পাওয়া যায়নি।
            </div>
          ) : (
            <div className="space-y-2.5 max-h-[380px] overflow-y-auto pr-1">
              {comments.map((comment, idx) => {
                const author = comment.authorName || comment.author || 'Facebook User';
                const text = comment.message || comment.text || '';
                return (
                  <div
                    key={getCommentKey(comment, idx)}
                    className="p-3.5 rounded-xl bg-slate-900/60 border border-slate-800/80 flex flex-col sm:flex-row sm:items-center justify-between gap-3"
                  >
                    <div className="space-y-1 min-w-0">
                      <div className="flex flex-wrap items-center gap-2">
                        <span className="text-sm font-medium text-slate-100">{author}</span>
                        <span className="text-[11px] text-slate-400 inline-flex items-center gap-1">
                          <Clock className="w-3 h-3" />
                          {formatCommentTime(comment.createdAt || comment.createdTime)}
                        </span>
                      </div>
                      <p className="text-sm text-slate-200 break-words">{text}</p>
                      <p className="text-[11px] text-slate-400 truncate">
                        Post: {comment.postTitle}
                      </p>
                    </div>

                    {comment.postUrl && (
                      <a
                        href={comment.postUrl}
                        target="_blank"
                        rel="noopener noreferrer"
                        className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-medium bg-sky-500/10 hover:bg-sky-500/20 text-sky-400 border border-sky-500/20 transition-colors shrink-0 self-start sm:self-center"
                      >
                        <ExternalLink className="w-3.5 h-3.5" />
                        Open Facebook Post
                      </a>
                    )}
                  </div>
                );
              })}
            </div>
          )}
        </div>
      )}

      {/* Expanded Published Posts Panel */}
      {activePanel === 'posts' && (
        <div className="pt-2 border-t border-slate-800/80">
          {loading ? (
            <div className="py-6 text-center text-xs text-slate-400">Loading posts...</div>
          ) : posts.length === 0 ? (
            <div className="py-6 text-center text-xs text-slate-400">
              এখনো কোনো প্রকাশিত পোস্ট পাওয়া যায়নি।
            </div>
          ) : (
            <div className="space-y-2.5 max-h-[380px] overflow-y-auto pr-1">
              {posts.map((post, idx) => {
                const postUrl = getFacebookPostUrl(post);
                const postTitle = post.content || post.body || post.title || 'Facebook Post';
                return (
                  <div
                    key={post.internalPostId || post.id || idx}
                    className="p-3.5 rounded-xl bg-slate-900/60 border border-slate-800/80 flex flex-col sm:flex-row sm:items-center justify-between gap-3"
                  >
                    <p className="text-sm text-slate-200 truncate min-w-0">{postTitle}</p>

                    {postUrl && (
                      <a
                        href={postUrl}
                        target="_blank"
                        rel="noopener noreferrer"
                        className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-medium bg-emerald-500/10 hover:bg-emerald-500/20 text-emerald-400 border border-emerald-500/20 transition-colors shrink-0 self-start sm:self-center"
                      >
                        <ExternalLink className="w-3.5 h-3.5" />
                        Live Post Link
                      </a>
                    )}
                  </div>
                );
              })}
            </div>
          )}
        </div>
      )}
    </div>
  );
}
