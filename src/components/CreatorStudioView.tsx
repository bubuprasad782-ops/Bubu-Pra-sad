import React, { useEffect, useState } from 'react';
import { ArrowDownToLine, CheckCircle2, Clock, Film, ShieldCheck, Sparkles, Wallet } from 'lucide-react';
import { apiFetch, formatCompactNumber, formatCurrency, formatRelativeTime } from '../lib/api';
import type { CreatorDashboardData, User } from '../types';

interface CreatorStudioViewProps {
  currentUser: User;
  onUserUpdated: (user: User) => void;
  onNotify: (msg: string) => void;
}

export function CreatorStudioView({ currentUser, onUserUpdated, onNotify }: CreatorStudioViewProps) {
  const [data, setData] = useState<CreatorDashboardData | null>(null);
  const [loading, setLoading] = useState(true);
  const [portfolioNote, setPortfolioNote] = useState('');
  const [pledge, setPledge] = useState(true);
  const [payoutDollars, setPayoutDollars] = useState('25');
  const [payoutMethod, setPayoutMethod] = useState('Direct Bank Transfer (ACH)');

  const loadDashboard = async () => {
    setLoading(true);
    try {
      const res = await apiFetch<CreatorDashboardData>('/api/creator/dashboard');
      setData(res);
    } catch (err: any) {
      onNotify(err.message);
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    loadDashboard();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const submitApplication = async (e: React.FormEvent) => {
    e.preventDefault();
    try {
      await apiFetch('/api/creator/apply', {
        method: 'POST',
        body: JSON.stringify({ portfolioNote, originalContentPledge: pledge }),
      });
      onUserUpdated({ ...currentUser, creator_status: 'pending' });
      onNotify('Creator monetization application submitted for Admin review.');
      loadDashboard();
    } catch (err: any) {
      onNotify(err.message);
    }
  };

  const requestPayout = async (e: React.FormEvent) => {
    e.preventDefault();
    const cents = Math.round(Number(payoutDollars) * 100);
    try {
      const res = await apiFetch<{ newBalanceCents: number }>('/api/creator/payout', {
        method: 'POST',
        body: JSON.stringify({ amountCents: cents, method: payoutMethod }),
      });
      onUserUpdated({ ...currentUser, wallet_balance_cents: res.newBalanceCents });
      onNotify(`Payout of $${Number(payoutDollars).toFixed(2)} processed!`);
      loadDashboard();
    } catch (err: any) {
      onNotify(err.message);
    }
  };

  if (loading || !data) {
    return <div className="py-16 text-center text-sm text-zinc-500">Loading Creator Studio...</div>;
  }

  const progressPct = Math.min(100, Math.round((data.followerCount / data.minFollowersRequired) * 100));

  return (
    <div className="space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
        <div>
          <h1 className="font-display text-2xl font-bold tracking-tight">Creator Studio & Wallet</h1>
          <p className="text-xs text-zinc-500 dark:text-zinc-400">
            Monetize original photography and vertical Reels. Payouts reflect genuine engagement; earnings are not guaranteed.
          </p>
        </div>
        <div className="text-xs font-semibold text-violet-600 dark:text-violet-400 capitalize">
          Status: {data.creatorStatus}
        </div>
      </div>

      {/* KPI Strip */}
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-3">
        <div className="p-4 rounded-2xl bg-white dark:bg-[#0F1017] border border-zinc-200 dark:border-zinc-800/80">
          <div className="flex items-center justify-between text-xs text-zinc-500">
            <span>Wallet Balance</span>
            <Wallet className="w-4 h-4 text-violet-500" />
          </div>
          <p className="text-2xl font-bold font-mono-num mt-1.5">{formatCurrency(data.walletBalanceCents)}</p>
        </div>
        <div className="p-4 rounded-2xl bg-white dark:bg-[#0F1017] border border-zinc-200 dark:border-zinc-800/80">
          <div className="flex items-center justify-between text-xs text-zinc-500">
            <span>Followers</span>
            <Sparkles className="w-4 h-4 text-blue-500" />
          </div>
          <p className="text-2xl font-bold font-mono-num mt-1.5">{data.followerCount.toLocaleString()}</p>
        </div>
        <div className="p-4 rounded-2xl bg-white dark:bg-[#0F1017] border border-zinc-200 dark:border-zinc-800/80">
          <div className="flex items-center justify-between text-xs text-zinc-500">
            <span>Total Reel Views</span>
            <Film className="w-4 h-4 text-violet-500" />
          </div>
          <p className="text-2xl font-bold font-mono-num mt-1.5">{formatCompactNumber(data.totalViews)}</p>
        </div>
        <div className="p-4 rounded-2xl bg-white dark:bg-[#0F1017] border border-zinc-200 dark:border-zinc-800/80">
          <div className="flex items-center justify-between text-xs text-zinc-500">
            <span>Fraud Shield</span>
            <ShieldCheck className="w-4 h-4 text-emerald-500" />
          </div>
          <p className="text-2xl font-bold capitalize mt-1.5">{data.fraudRiskLevel} risk</p>
        </div>
      </div>

      {/* Eligibility & Application Card */}
      {data.creatorStatus !== 'approved' && (
        <div className="p-5 rounded-2xl bg-white dark:bg-[#0F1017] border border-zinc-200 dark:border-zinc-800/80 space-y-4">
          <div className="flex items-center justify-between">
            <h2 className="font-display font-bold text-base">Monetization Eligibility (100 Followers Minimum)</h2>
            <span className="text-xs font-mono-num font-semibold text-violet-600 dark:text-violet-400">
              {data.followerCount} / {data.minFollowersRequired}
            </span>
          </div>

          <div className="w-full h-2.5 rounded-full bg-zinc-100 dark:bg-zinc-900 overflow-hidden">
            <div
              className="h-full bg-gradient-to-r from-violet-600 to-blue-600 transition-all duration-300"
              style={{ width: `${progressPct}%` }}
            />
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-3 gap-2 text-xs text-zinc-600 dark:text-zinc-400">
            <div className="flex items-center gap-1.5">
              <CheckCircle2 className={`w-4 h-4 ${data.eligible ? 'text-emerald-500' : 'text-zinc-400'}`} />
              <span>100+ real followers</span>
            </div>
            <div className="flex items-center gap-1.5">
              <CheckCircle2 className="w-4 h-4 text-emerald-500" />
              <span>Organic engagement ({data.engagementRate}%)</span>
            </div>
            <div className="flex items-center gap-1.5">
              <CheckCircle2 className="w-4 h-4 text-emerald-500" />
              <span>No fraud / spam strikes</span>
            </div>
          </div>

          {data.creatorStatus === 'pending' ? (
            <div className="p-3.5 rounded-xl bg-blue-500/10 border border-blue-500/20 text-xs text-blue-700 dark:text-blue-300 flex items-center gap-2">
              <Clock className="w-4 h-4 shrink-0" />
              <span>Your application is pending Admin review. You will be notified once approved.</span>
            </div>
          ) : data.eligible ? (
            <form onSubmit={submitApplication} className="space-y-3 pt-2 border-t border-zinc-200 dark:border-zinc-800">
              <textarea
                required
                rows={2}
                value={portfolioNote}
                onChange={(e) => setPortfolioNote(e.target.value)}
                placeholder="Describe your original photography or Reels niche..."
                className="w-full p-3 rounded-xl border border-zinc-200 dark:border-zinc-800 bg-zinc-50 dark:bg-zinc-900 text-sm"
              />
              <label className="flex items-center gap-2 text-xs text-zinc-600 dark:text-zinc-400 cursor-pointer">
                <input
                  type="checkbox"
                  checked={pledge}
                  onChange={(e) => setPledge(e.target.checked)}
                  className="accent-violet-600"
                />
                <span>I confirm all monetized posts and Reels are original work with genuine engagement.</span>
              </label>
              <button
                type="submit"
                className="px-5 py-2.5 rounded-xl bg-gradient-to-r from-violet-600 to-blue-600 text-white text-xs font-semibold"
              >
                Submit Monetization Application
              </button>
            </form>
          ) : (
            <p className="text-xs text-zinc-500">
              Grow to {data.minFollowersRequired - data.followerCount} more followers to unlock creator applications.
            </p>
          )}
        </div>
      )}

      {/* Payout & Wallet Ledger */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-5">
        <div className="lg:col-span-5 p-5 rounded-2xl bg-white dark:bg-[#0F1017] border border-zinc-200 dark:border-zinc-800/80 space-y-4">
          <h2 className="font-display font-bold text-base">Creator Wallet Payout</h2>
          <form onSubmit={requestPayout} className="space-y-3">
            <div>
              <label className="block text-xs text-zinc-500 mb-1">Amount (USD, min $10.00)</label>
              <input
                type="number"
                min={10}
                step="0.01"
                value={payoutDollars}
                onChange={(e) => setPayoutDollars(e.target.value)}
                className="w-full h-10 px-3 rounded-xl border border-zinc-200 dark:border-zinc-800 bg-zinc-50 dark:bg-zinc-900 text-sm font-mono-num"
              />
            </div>
            <div>
              <label className="block text-xs text-zinc-500 mb-1">Destination Method</label>
              <select
                value={payoutMethod}
                onChange={(e) => setPayoutMethod(e.target.value)}
                className="w-full h-10 px-3 rounded-xl border border-zinc-200 dark:border-zinc-800 bg-zinc-50 dark:bg-zinc-900 text-sm"
              >
                <option>Direct Bank Transfer (ACH)</option>
                <option>Instant Debit Card Payout</option>
                <option>International Wire</option>
              </select>
            </div>
            <button
              type="submit"
              disabled={data.creatorStatus !== 'approved' || data.walletBalanceCents < 1000}
              className="w-full h-10 rounded-xl bg-gradient-to-r from-violet-600 to-blue-600 text-white text-xs font-semibold flex items-center justify-center gap-1.5 disabled:opacity-40"
            >
              <ArrowDownToLine className="w-4 h-4" />
              <span>Withdraw Funds</span>
            </button>
          </form>
        </div>

        <div className="lg:col-span-7 p-5 rounded-2xl bg-white dark:bg-[#0F1017] border border-zinc-200 dark:border-zinc-800/80 space-y-3">
          <h2 className="font-display font-bold text-base">Payment & Reward History</h2>
          {data.transactions.length === 0 ? (
            <p className="text-xs text-zinc-500 py-6">No transactions yet. Publish Reels or receive Digital Gifts.</p>
          ) : (
            <div className="divide-y divide-zinc-100 dark:divide-zinc-800">
              {data.transactions.map((t) => (
                <div key={t.id} className="py-3 flex items-center justify-between gap-3 text-sm">
                  <div className="min-w-0">
                    <p className="font-medium truncate">{t.description}</p>
                    <p className="text-xs text-zinc-500">
                      {t.type.replace('_', ' ')} · {formatRelativeTime(t.created_at)}
                    </p>
                  </div>
                  <span
                    className={`font-mono-num font-semibold shrink-0 ${
                      t.amount_cents >= 0 ? 'text-emerald-600 dark:text-emerald-400' : 'text-zinc-500'
                    }`}
                  >
                    {t.amount_cents >= 0 ? `+${formatCurrency(t.amount_cents)}` : formatCurrency(t.amount_cents)}
                  </span>
                </div>
              ))}
            </div>
          )}
        </div>
      </div>

      {/* Per-Reel Analytics Table */}
      <div className="p-5 rounded-2xl bg-white dark:bg-[#0F1017] border border-zinc-200 dark:border-zinc-800/80 space-y-3">
        <h2 className="font-display font-bold text-base">Creator Video Analytics</h2>
        {data.reelsAnalytics.length === 0 ? (
          <p className="text-xs text-zinc-500">Upload a vertical Reel to view performance analytics.</p>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-left text-xs">
              <thead>
                <tr className="border-b border-zinc-200 dark:border-zinc-800 text-zinc-500">
                  <th className="py-2 pr-4">Reel</th>
                  <th className="py-2 px-3 text-right">Views</th>
                  <th className="py-2 px-3 text-right">Likes</th>
                  <th className="py-2 pl-3 text-right">Comments</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-zinc-100 dark:divide-zinc-800/60">
                {data.reelsAnalytics.map((r) => (
                  <tr key={r.id}>
                    <td className="py-2.5 pr-4 font-medium max-w-xs truncate">{r.caption || 'Untitled Reel'}</td>
                    <td className="py-2.5 px-3 text-right font-mono-num">{r.views_count.toLocaleString()}</td>
                    <td className="py-2.5 px-3 text-right font-mono-num">{r.likes_count.toLocaleString()}</td>
                    <td className="py-2.5 pl-3 text-right font-mono-num">{r.comments_count.toLocaleString()}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </div>
    </div>
  );
}
