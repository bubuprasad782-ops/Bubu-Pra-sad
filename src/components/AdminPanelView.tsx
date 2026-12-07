import React, { useEffect, useState } from 'react';
import { BadgeCheck, Ban, Check, Flag, Shield, Trash2, X } from 'lucide-react';
import { apiFetch, formatCurrency, formatRelativeTime } from '../lib/api';

interface AdminPanelViewProps {
  onNotify: (msg: string) => void;
}

interface AdminOverview {
  stats: {
    totalUsers: number;
    totalPosts: number;
    totalReels: number;
    openReports: number;
    pendingMonetization: number;
    totalPayoutVolumeCents: number;
  };
  users: any[];
  posts: any[];
  reports: any[];
  applications: any[];
  payments: any[];
}

export function AdminPanelView({ onNotify }: AdminPanelViewProps) {
  const [data, setData] = useState<AdminOverview | null>(null);
  const [tab, setTab] = useState<'users' | 'posts' | 'reports' | 'monetization' | 'payments'>('monetization');
  const [loading, setLoading] = useState(true);

  const loadAdmin = async () => {
    setLoading(true);
    try {
      const res = await apiFetch<AdminOverview>('/api/admin/overview');
      setData(res);
    } catch (err: any) {
      onNotify(err.message);
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    loadAdmin();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const userAction = async (id: number, action: string) => {
    await apiFetch(`/api/admin/users/${id}/action`, { method: 'POST', body: JSON.stringify({ action }) });
    onNotify(`User action "${action}" applied.`);
    loadAdmin();
  };

  const postAction = async (id: number, action: string) => {
    await apiFetch(`/api/admin/posts/${id}/action`, { method: 'POST', body: JSON.stringify({ action }) });
    onNotify(`Content action "${action}" applied.`);
    loadAdmin();
  };

  const reportAction = async (id: number, status: 'resolved' | 'dismissed') => {
    await apiFetch(`/api/admin/reports/${id}/action`, { method: 'POST', body: JSON.stringify({ status }) });
    onNotify(`Report marked ${status}.`);
    loadAdmin();
  };

  const reviewMonetization = async (id: number, decision: 'approved' | 'rejected') => {
    await apiFetch(`/api/admin/monetization/${id}/review`, {
      method: 'POST',
      body: JSON.stringify({
        decision,
        reviewNote: decision === 'approved' ? 'Original content and genuine engagement verified.' : 'Does not meet originality policy.',
      }),
    });
    onNotify(`Monetization request ${decision}.`);
    loadAdmin();
  };

  if (loading || !data) {
    return <div className="py-16 text-center text-sm text-zinc-500">Loading Operations Console...</div>;
  }

  return (
    <div className="space-y-6">
      <div className="flex items-center gap-3">
        <div className="w-10 h-10 rounded-xl bg-gradient-to-tr from-violet-600 to-blue-600 text-white flex items-center justify-center">
          <Shield className="w-5 h-5" />
        </div>
        <div>
          <h1 className="font-display text-2xl font-bold tracking-tight">VYGRAM Admin Console</h1>
          <p className="text-xs text-zinc-500">User moderation, content safety, monetization approvals, and payment ledger.</p>
        </div>
      </div>

      {/* Platform Analytics */}
      <div className="grid grid-cols-2 md:grid-cols-3 lg:grid-cols-6 gap-3">
        {[
          { label: 'Users', val: data.stats.totalUsers },
          { label: 'Photo Posts', val: data.stats.totalPosts },
          { label: 'Reels & Video', val: data.stats.totalReels },
          { label: 'Open Reports', val: data.stats.openReports },
          { label: 'Monetization Queue', val: data.stats.pendingMonetization },
          { label: 'Volume', val: formatCurrency(data.stats.totalPayoutVolumeCents) },
        ].map((k) => (
          <div key={k.label} className="p-3.5 rounded-2xl bg-white dark:bg-[#0F1017] border border-zinc-200 dark:border-zinc-800/80">
            <p className="text-[11px] text-zinc-500">{k.label}</p>
            <p className="text-xl font-bold font-mono-num mt-1">{k.val}</p>
          </div>
        ))}
      </div>

      {/* Admin Tabs */}
      <div className="flex items-center gap-1.5 overflow-x-auto no-scrollbar p-1 rounded-xl bg-zinc-100 dark:bg-[#0F1017] border border-zinc-200 dark:border-zinc-800">
        {[
          { id: 'monetization', label: `Monetization (${data.applications.length})` },
          { id: 'reports', label: `Reports (${data.reports.length})` },
          { id: 'users', label: `Users (${data.users.length})` },
          { id: 'posts', label: `Posts & Videos (${data.posts.length})` },
          { id: 'payments', label: `Payments (${data.payments.length})` },
        ].map((t) => (
          <button
            key={t.id}
            type="button"
            onClick={() => setTab(t.id as any)}
            className={`px-3.5 py-2 rounded-lg text-xs font-semibold whitespace-nowrap transition-colors ${
              tab === t.id
                ? 'bg-white dark:bg-zinc-800 text-zinc-950 dark:text-white shadow-sm'
                : 'text-zinc-500'
            }`}
          >
            {t.label}
          </button>
        ))}
      </div>

      {/* Tab Content */}
      <div className="bg-white dark:bg-[#0F1017] border border-zinc-200 dark:border-zinc-800/80 rounded-2xl p-4 md:p-5 overflow-x-auto">
        {tab === 'monetization' && (
          <div className="space-y-3">
            {data.applications.map((a) => (
              <div
                key={a.id}
                className="p-4 rounded-xl border border-zinc-200 dark:border-zinc-800 flex flex-col sm:flex-row sm:items-center justify-between gap-4"
              >
                <div className="space-y-1">
                  <div className="flex items-center gap-2 text-sm font-bold">
                    <span>@{a.username}</span>
                    <span className="text-xs font-mono-num text-zinc-500">
                      · {a.follower_count_snapshot} followers · {a.engagement_score}% engagement · Fraud risk: {a.fraud_risk_level}
                    </span>
                  </div>
                  <p className="text-xs text-zinc-600 dark:text-zinc-300">{a.portfolio_note}</p>
                  <p className="text-[11px] text-zinc-500 uppercase font-semibold">Status: {a.status}</p>
                </div>
                {a.status === 'pending' && (
                  <div className="flex items-center gap-2 shrink-0">
                    <button
                      type="button"
                      onClick={() => reviewMonetization(a.id, 'approved')}
                      className="px-3.5 py-2 rounded-lg bg-emerald-600 text-white text-xs font-semibold flex items-center gap-1"
                    >
                      <Check className="w-3.5 h-3.5" />
                      <span>Approve</span>
                    </button>
                    <button
                      type="button"
                      onClick={() => reviewMonetization(a.id, 'rejected')}
                      className="px-3.5 py-2 rounded-lg bg-red-600 text-white text-xs font-semibold flex items-center gap-1"
                    >
                      <X className="w-3.5 h-3.5" />
                      <span>Reject</span>
                    </button>
                  </div>
                )}
              </div>
            ))}
          </div>
        )}

        {tab === 'reports' && (
          <div className="space-y-3">
            {data.reports.map((r) => (
              <div key={r.id} className="p-4 rounded-xl border border-zinc-200 dark:border-zinc-800 flex items-center justify-between gap-4">
                <div>
                  <p className="text-sm font-semibold flex items-center gap-2">
                    <Flag className="w-4 h-4 text-amber-500" />
                    <span>
                      {r.target_type} #{r.target_id} reported by @{r.reporter_username}
                    </span>
                  </p>
                  <p className="text-xs text-zinc-500 mt-1">{r.reason}</p>
                  <p className="text-[11px] text-zinc-400 mt-1">Status: {r.status}</p>
                </div>
                {r.status === 'open' && (
                  <div className="flex gap-2">
                    <button
                      type="button"
                      onClick={() => reportAction(r.id, 'resolved')}
                      className="px-3 py-1.5 rounded-lg bg-violet-600 text-white text-xs font-semibold"
                    >
                      Resolve
                    </button>
                    <button
                      type="button"
                      onClick={() => reportAction(r.id, 'dismissed')}
                      className="px-3 py-1.5 rounded-lg bg-zinc-200 dark:bg-zinc-800 text-xs"
                    >
                      Dismiss
                    </button>
                  </div>
                )}
              </div>
            ))}
          </div>
        )}

        {tab === 'users' && (
          <table className="w-full text-left text-xs">
            <thead>
              <tr className="border-b border-zinc-200 dark:border-zinc-800 text-zinc-500">
                <th className="py-2 pr-4">User</th>
                <th className="py-2 px-3">Role</th>
                <th className="py-2 px-3 text-right">Followers</th>
                <th className="py-2 px-3">Creator</th>
                <th className="py-2 pl-3 text-right">Actions</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-zinc-100 dark:divide-zinc-800/60">
              {data.users.map((u) => (
                <tr key={u.id}>
                  <td className="py-3 pr-4">
                    <p className="font-semibold">
                      @{u.username} {u.is_verified === 1 && '✓'} {u.is_banned === 1 && '(Suspended)'}
                    </p>
                    <p className="text-zinc-500">{u.email}</p>
                  </td>
                  <td className="py-3 px-3 capitalize">{u.role}</td>
                  <td className="py-3 px-3 text-right font-mono-num">{u.followers_count}</td>
                  <td className="py-3 px-3 capitalize">{u.creator_status}</td>
                  <td className="py-3 pl-3 text-right space-x-1.5 whitespace-nowrap">
                    <button
                      type="button"
                      onClick={() => userAction(u.id, u.is_verified ? 'unverify' : 'verify')}
                      className="px-2.5 py-1 rounded-lg border border-zinc-200 dark:border-zinc-800 hover:border-blue-500 inline-flex items-center gap-1"
                    >
                      <BadgeCheck className="w-3.5 h-3.5 text-blue-500" />
                      <span>{u.is_verified ? 'Unverify' : 'Verify'}</span>
                    </button>
                    <button
                      type="button"
                      onClick={() => userAction(u.id, u.is_banned ? 'unban' : 'ban')}
                      className="px-2.5 py-1 rounded-lg border border-zinc-200 dark:border-zinc-800 text-red-500 inline-flex items-center gap-1"
                    >
                      <Ban className="w-3.5 h-3.5" />
                      <span>{u.is_banned ? 'Restore' : 'Suspend'}</span>
                    </button>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        )}

        {tab === 'posts' && (
          <div className="space-y-2.5">
            {data.posts.map((p) => (
              <div key={p.id} className="p-3 rounded-xl border border-zinc-200 dark:border-zinc-800 flex items-center justify-between gap-3 text-xs">
                <div className="min-w-0">
                  <p className="font-semibold">
                    @{p.username} · {p.type.toUpperCase()} {p.is_flagged === 1 ? '· Flagged' : ''}
                  </p>
                  <p className="text-zinc-500 truncate">{p.caption}</p>
                </div>
                <div className="flex items-center gap-2 shrink-0">
                  <button
                    type="button"
                    onClick={() => postAction(p.id, p.is_flagged ? 'unflag' : 'flag')}
                    className="px-2.5 py-1 rounded-lg bg-zinc-100 dark:bg-zinc-800"
                  >
                    {p.is_flagged ? 'Unflag' : 'Flag'}
                  </button>
                  <button
                    type="button"
                    onClick={() => postAction(p.id, 'delete')}
                    className="px-2.5 py-1 rounded-lg bg-red-600 text-white inline-flex items-center gap-1"
                  >
                    <Trash2 className="w-3.5 h-3.5" />
                    <span>Delete</span>
                  </button>
                </div>
              </div>
            ))}
          </div>
        )}

        {tab === 'payments' && (
          <table className="w-full text-left text-xs">
            <thead>
              <tr className="border-b border-zinc-200 dark:border-zinc-800 text-zinc-500">
                <th className="py-2 pr-4">Recipient</th>
                <th className="py-2 px-3">Type</th>
                <th className="py-2 px-3">Description</th>
                <th className="py-2 px-3 text-right">Amount</th>
                <th className="py-2 pl-3 text-right">When</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-zinc-100 dark:divide-zinc-800/60">
              {data.payments.map((tx) => (
                <tr key={tx.id}>
                  <td className="py-2.5 pr-4 font-semibold">@{tx.recipient_username}</td>
                  <td className="py-2.5 px-3 capitalize">{tx.type.replace('_', ' ')}</td>
                  <td className="py-2.5 px-3 text-zinc-500">{tx.description}</td>
                  <td className="py-2.5 px-3 text-right font-mono-num font-semibold">{formatCurrency(tx.amount_cents)}</td>
                  <td className="py-2.5 pl-3 text-right text-zinc-400">{formatRelativeTime(tx.created_at)}</td>
                </tr>
              ))}
            </tbody>
          </table>
        )}
      </div>
    </div>
  );
}
