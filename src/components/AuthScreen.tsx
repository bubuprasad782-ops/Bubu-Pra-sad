import React, { useState } from 'react';
import { ArrowRight, CheckCircle2, Eye, EyeOff, Lock, Mail, Phone, ShieldCheck, User as UserIcon } from 'lucide-react';
import { apiFetch, setAuthToken } from '../lib/api';
import type { User } from '../types';

interface AuthScreenProps {
  onAuthenticated: (user: User) => void;
  darkMode: boolean;
  onToggleTheme: () => void;
}

type AuthView = 'login' | 'signup' | 'verify' | 'recover';

export function AuthScreen({ onAuthenticated, darkMode, onToggleTheme }: AuthScreenProps) {
  const [view, setView] = useState<AuthView>('login');
  const [contactType, setContactType] = useState<'email' | 'phone'>('email');
  const [identifier, setIdentifier] = useState('');
  const [password, setPassword] = useState('');
  const [showPassword, setShowPassword] = useState(false);

  // Signup & Profile Creation fields
  const [username, setUsername] = useState('');
  const [displayName, setDisplayName] = useState('');
  const [email, setEmail] = useState('');
  const [phone, setPhone] = useState('');
  const [bio, setBio] = useState('');

  // Verification & Recovery
  const [verifyUsername, setVerifyUsername] = useState('');
  const [verifyCode, setVerifyCode] = useState('');
  const [demoCodeHint, setDemoCodeHint] = useState('');
  const [recoverCode, setRecoverCode] = useState('');
  const [newPassword, setNewPassword] = useState('');
  const [recoverStep, setRecoverStep] = useState<'request' | 'reset'>('request');

  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');
  const [info, setInfo] = useState('');

  const handleLogin = async (e: React.FormEvent) => {
    e.preventDefault();
    setError('');
    setLoading(true);
    try {
      const data = await apiFetch<{ token: string; user: User }>('/api/auth/login', {
        method: 'POST',
        body: JSON.stringify({ identifier, password }),
      });
      setAuthToken(data.token);
      onAuthenticated(data.user);
    } catch (err: any) {
      setError(err.message);
    } finally {
      setLoading(false);
    }
  };

  const handleQuickDemo = async (demoUser: string) => {
    setError('');
    setLoading(true);
    try {
      const data = await apiFetch<{ token: string; user: User }>('/api/auth/login', {
        method: 'POST',
        body: JSON.stringify({ identifier: demoUser, password: 'Vygram2026!' }),
      });
      setAuthToken(data.token);
      onAuthenticated(data.user);
    } catch (err: any) {
      setError(err.message);
    } finally {
      setLoading(false);
    }
  };

  const handleSignup = async (e: React.FormEvent) => {
    e.preventDefault();
    setError('');
    setLoading(true);
    try {
      const res = await apiFetch<{ username: string; demoVerificationCode: string }>('/api/auth/signup', {
        method: 'POST',
        body: JSON.stringify({
          username,
          displayName,
          email: contactType === 'email' ? email : '',
          phone: contactType === 'phone' ? phone : '',
          password,
          bio,
        }),
      });
      setVerifyUsername(res.username);
      setDemoCodeHint(res.demoVerificationCode);
      setVerifyCode(res.demoVerificationCode);
      setView('verify');
      setInfo('Enter the 6-digit verification code to activate your VYGRAM account.');
    } catch (err: any) {
      setError(err.message);
    } finally {
      setLoading(false);
    }
  };

  const handleVerify = async (e: React.FormEvent) => {
    e.preventDefault();
    setError('');
    setLoading(true);
    try {
      const data = await apiFetch<{ token: string; user: User }>('/api/auth/verify', {
        method: 'POST',
        body: JSON.stringify({ username: verifyUsername, code: verifyCode }),
      });
      setAuthToken(data.token);
      onAuthenticated(data.user);
    } catch (err: any) {
      setError(err.message);
    } finally {
      setLoading(false);
    }
  };

  const handleRecover = async (e: React.FormEvent) => {
    e.preventDefault();
    setError('');
    setInfo('');
    setLoading(true);
    try {
      if (recoverStep === 'request') {
        const res = await apiFetch<{ demoResetCode: string }>('/api/auth/recover', {
          method: 'POST',
          body: JSON.stringify({ identifier }),
        });
        setDemoCodeHint(res.demoResetCode);
        setRecoverCode(res.demoResetCode);
        setRecoverStep('reset');
        setInfo('Recovery code issued. Set your new password below.');
      } else {
        await apiFetch('/api/auth/reset', {
          method: 'POST',
          body: JSON.stringify({ identifier, code: recoverCode, newPassword }),
        });
        setView('login');
        setRecoverStep('request');
        setInfo('Password updated. Sign in with your new credentials.');
      }
    } catch (err: any) {
      setError(err.message);
    } finally {
      setLoading(false);
    }
  };

  return (
    <div className="min-h-screen bg-white dark:bg-[#07070B] text-zinc-950 dark:text-zinc-50 flex flex-col lg:flex-row">
      {/* Left Editorial Visual Showcase */}
      <div className="relative lg:w-1/2 min-h-[260px] lg:min-h-screen bg-zinc-950 text-white overflow-hidden flex flex-col justify-between p-6 md:p-12">
        <img
          src="/src/assets/images/post_tokyo_rain_1796619237578.jpg"
          alt="Shibuya twilight documentary street photograph"
          referrerPolicy="no-referrer"
          className="absolute inset-0 w-full h-full object-cover opacity-55"
        />
        <div className="absolute inset-0 bg-gradient-to-t from-[#07070B] via-[#07070B]/60 to-violet-950/40" />

        <div className="relative z-10 flex items-center justify-between">
          <div className="flex items-center gap-3">
            <div className="w-9 h-9 rounded-xl bg-gradient-to-tr from-violet-600 to-blue-600 flex items-center justify-center shadow-lg shadow-violet-600/30">
              <svg viewBox="0 0 24 24" className="w-5 h-5 text-white" fill="none" stroke="currentColor" strokeWidth="2.2">
                <path d="M4 5l8 14L20 5" strokeLinecap="round" strokeLinejoin="round" />
                <circle cx="12" cy="9" r="2" fill="currentColor" stroke="none" />
              </svg>
            </div>
            <span className="font-display text-xl font-extrabold tracking-tight">VYGRAM</span>
          </div>
          <button
            type="button"
            onClick={onToggleTheme}
            className="px-3 py-1.5 rounded-lg text-xs font-medium bg-white/10 hover:bg-white/20 backdrop-blur-md transition-colors whitespace-nowrap"
          >
            {darkMode ? 'Light mode' : 'Dark mode'}
          </button>
        </div>

        <div className="relative z-10 max-w-lg my-8 lg:my-0">
          <p className="text-xs font-medium tracking-widest text-violet-300 uppercase mb-3">Share Your World</p>
          <h1 className="font-display text-3xl md:text-5xl font-bold tracking-tight leading-[1.08] text-balance">
            Visual storytelling, real-time circles, and creator equity.
          </h1>
          <p className="mt-4 text-sm md:text-base text-zinc-300 leading-relaxed max-w-md">
            Publish photography, vertical 9:16 Reels, and 24-hour Stories. Connect instantly over encrypted chats and monetize original work from 100 followers.
          </p>
          <div className="mt-6 flex flex-wrap items-center gap-4 text-xs text-zinc-300">
            <span>Photography & 9:16 Reels</span>
            <span aria-hidden="true">·</span>
            <span>Real-time Chat & Calls</span>
            <span aria-hidden="true">·</span>
            <span>Creator Wallet</span>
          </div>
        </div>

        <div className="relative z-10 hidden lg:flex items-center gap-4 text-xs text-zinc-400">
          <span>VYGRAM Cross-Platform Mobile & Web</span>
          <span aria-hidden="true">·</span>
          <span>Android & iOS Ready</span>
        </div>
      </div>

      {/* Right Authentication & Account Creation Form */}
      <div className="flex-1 flex items-center justify-center p-6 md:p-12">
        <div className="w-full max-w-md space-y-6">
          <div>
            <h2 className="font-display text-2xl font-bold tracking-tight">
              {view === 'login' && 'Sign in to VYGRAM'}
              {view === 'signup' && 'Create your VYGRAM profile'}
              {view === 'verify' && 'Verify your account'}
              {view === 'recover' && 'Recover your password'}
            </h2>
            <p className="mt-1 text-sm text-zinc-500 dark:text-zinc-400">
              {view === 'login' && 'Access your feed, Reels, Stories, and messages.'}
              {view === 'signup' && 'Sign up with your email or phone number.'}
              {view === 'verify' && `Confirm the verification code sent for @${verifyUsername}.`}
              {view === 'recover' && 'Reset access using your email, phone, or username.'}
            </p>
          </div>

          {error && (
            <div className="p-3 rounded-xl border border-red-500/30 bg-red-500/10 text-red-600 dark:text-red-400 text-sm">
              {error}
            </div>
          )}

          {info && (
            <div className="p-3 rounded-xl border border-blue-500/30 bg-blue-500/10 text-blue-700 dark:text-blue-300 text-sm">
              {info}
            </div>
          )}

          {view === 'login' && (
            <form onSubmit={handleLogin} className="space-y-4">
              <div>
                <label className="block text-xs font-medium text-zinc-600 dark:text-zinc-400 mb-1.5">
                  Email, phone, or username
                </label>
                <div className="relative">
                  <UserIcon className="w-4 h-4 text-zinc-400 absolute left-3.5 top-1/2 -translate-y-1/2" />
                  <input
                    type="text"
                    required
                    value={identifier}
                    onChange={(e) => setIdentifier(e.target.value)}
                    placeholder="aria@vygram.app or @aria.chen"
                    className="w-full h-11 pl-10 pr-4 rounded-xl border border-zinc-200 dark:border-zinc-800 bg-zinc-50 dark:bg-[#0F1017] text-sm focus:outline-none focus:ring-2 focus:ring-violet-600"
                  />
                </div>
              </div>

              <div>
                <div className="flex items-center justify-between mb-1.5">
                  <label className="text-xs font-medium text-zinc-600 dark:text-zinc-400">Password</label>
                  <button
                    type="button"
                    onClick={() => {
                      setError('');
                      setInfo('');
                      setView('recover');
                    }}
                    className="text-xs font-medium text-violet-600 dark:text-violet-400 hover:underline"
                  >
                    Forgot password?
                  </button>
                </div>
                <div className="relative">
                  <Lock className="w-4 h-4 text-zinc-400 absolute left-3.5 top-1/2 -translate-y-1/2" />
                  <input
                    type={showPassword ? 'text' : 'password'}
                    required
                    value={password}
                    onChange={(e) => setPassword(e.target.value)}
                    placeholder="Enter your password"
                    className="w-full h-11 pl-10 pr-11 rounded-xl border border-zinc-200 dark:border-zinc-800 bg-zinc-50 dark:bg-[#0F1017] text-sm focus:outline-none focus:ring-2 focus:ring-violet-600"
                  />
                  <button
                    type="button"
                    onClick={() => setShowPassword((s) => !s)}
                    aria-label="Toggle password visibility"
                    className="absolute right-3 top-1/2 -translate-y-1/2 text-zinc-400 hover:text-zinc-600 dark:hover:text-zinc-200"
                  >
                    {showPassword ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
                  </button>
                </div>
              </div>

              <button
                type="submit"
                disabled={loading}
                className="w-full h-11 rounded-xl bg-gradient-to-r from-violet-600 to-blue-600 hover:from-violet-500 hover:to-blue-500 text-white font-semibold text-sm flex items-center justify-center gap-2 transition-all active:scale-[0.99] disabled:opacity-50"
              >
                <span>{loading ? 'Signing in...' : 'Sign in'}</span>
                <ArrowRight className="w-4 h-4" />
              </button>

              <div className="pt-4 border-t border-zinc-200 dark:border-zinc-800/80">
                <p className="text-xs font-medium text-zinc-500 dark:text-zinc-400 mb-2.5">
                  Instant Demo Accounts (Real PostgreSQL/SQLite Sessions)
                </p>
                <div className="grid grid-cols-1 sm:grid-cols-3 gap-2">
                  <button
                    type="button"
                    disabled={loading}
                    onClick={() => handleQuickDemo('aria.chen')}
                    className="p-2.5 rounded-xl border border-zinc-200 dark:border-zinc-800 bg-zinc-50 dark:bg-[#0F1017] hover:border-violet-500/60 text-left transition-colors"
                  >
                    <p className="text-xs font-semibold truncate">@aria.chen</p>
                    <p className="text-[11px] text-zinc-500 truncate">Approved Creator</p>
                  </button>
                  <button
                    type="button"
                    disabled={loading}
                    onClick={() => handleQuickDemo('marcus.vance')}
                    className="p-2.5 rounded-xl border border-zinc-200 dark:border-zinc-800 bg-zinc-50 dark:bg-[#0F1017] hover:border-blue-500/60 text-left transition-colors"
                  >
                    <p className="text-xs font-semibold truncate">@marcus.vance</p>
                    <p className="text-[11px] text-zinc-500 truncate">Eligible (114+)</p>
                  </button>
                  <button
                    type="button"
                    disabled={loading}
                    onClick={() => handleQuickDemo('vygram.admin')}
                    className="p-2.5 rounded-xl border border-zinc-200 dark:border-zinc-800 bg-zinc-50 dark:bg-[#0F1017] hover:border-violet-500/60 text-left transition-colors"
                  >
                    <p className="text-xs font-semibold truncate">@vygram.admin</p>
                    <p className="text-[11px] text-zinc-500 truncate">Platform Admin</p>
                  </button>
                </div>
              </div>

              <p className="text-center text-sm text-zinc-500 dark:text-zinc-400 pt-2">
                New to VYGRAM?{' '}
                <button
                  type="button"
                  onClick={() => {
                    setError('');
                    setInfo('');
                    setView('signup');
                  }}
                  className="font-semibold text-violet-600 dark:text-violet-400 hover:underline"
                >
                  Create account
                </button>
              </p>
            </form>
          )}

          {view === 'signup' && (
            <form onSubmit={handleSignup} className="space-y-3.5">
              <div className="flex p-1 rounded-xl bg-zinc-100 dark:bg-[#0F1017] border border-zinc-200 dark:border-zinc-800">
                <button
                  type="button"
                  onClick={() => setContactType('email')}
                  className={`flex-1 py-2 text-xs font-medium rounded-lg flex items-center justify-center gap-1.5 transition-colors ${
                    contactType === 'email'
                      ? 'bg-white dark:bg-zinc-800 text-zinc-950 dark:text-white shadow-sm'
                      : 'text-zinc-500'
                  }`}
                >
                  <Mail className="w-3.5 h-3.5" />
                  <span>Email</span>
                </button>
                <button
                  type="button"
                  onClick={() => setContactType('phone')}
                  className={`flex-1 py-2 text-xs font-medium rounded-lg flex items-center justify-center gap-1.5 transition-colors ${
                    contactType === 'phone'
                      ? 'bg-white dark:bg-zinc-800 text-zinc-950 dark:text-white shadow-sm'
                      : 'text-zinc-500'
                  }`}
                >
                  <Phone className="w-3.5 h-3.5" />
                  <span>Phone</span>
                </button>
              </div>

              {contactType === 'email' ? (
                <input
                  type="email"
                  required
                  value={email}
                  onChange={(e) => setEmail(e.target.value)}
                  placeholder="Email address"
                  className="w-full h-11 px-4 rounded-xl border border-zinc-200 dark:border-zinc-800 bg-zinc-50 dark:bg-[#0F1017] text-sm focus:outline-none focus:ring-2 focus:ring-violet-600"
                />
              ) : (
                <input
                  type="tel"
                  required
                  value={phone}
                  onChange={(e) => setPhone(e.target.value)}
                  placeholder="Phone number (e.g. +14155550144)"
                  className="w-full h-11 px-4 rounded-xl border border-zinc-200 dark:border-zinc-800 bg-zinc-50 dark:bg-[#0F1017] text-sm focus:outline-none focus:ring-2 focus:ring-violet-600"
                />
              )}

              <div className="grid grid-cols-2 gap-3">
                <input
                  type="text"
                  required
                  value={username}
                  onChange={(e) => setUsername(e.target.value)}
                  placeholder="Username"
                  className="w-full h-11 px-4 rounded-xl border border-zinc-200 dark:border-zinc-800 bg-zinc-50 dark:bg-[#0F1017] text-sm focus:outline-none focus:ring-2 focus:ring-violet-600"
                />
                <input
                  type="text"
                  required
                  value={displayName}
                  onChange={(e) => setDisplayName(e.target.value)}
                  placeholder="Full name"
                  className="w-full h-11 px-4 rounded-xl border border-zinc-200 dark:border-zinc-800 bg-zinc-50 dark:bg-[#0F1017] text-sm focus:outline-none focus:ring-2 focus:ring-violet-600"
                />
              </div>

              <input
                type="password"
                required
                minLength={6}
                value={password}
                onChange={(e) => setPassword(e.target.value)}
                placeholder="Create password (6+ characters)"
                className="w-full h-11 px-4 rounded-xl border border-zinc-200 dark:border-zinc-800 bg-zinc-50 dark:bg-[#0F1017] text-sm focus:outline-none focus:ring-2 focus:ring-violet-600"
              />

              <input
                type="text"
                value={bio}
                onChange={(e) => setBio(e.target.value)}
                placeholder="Short bio (optional)"
                className="w-full h-11 px-4 rounded-xl border border-zinc-200 dark:border-zinc-800 bg-zinc-50 dark:bg-[#0F1017] text-sm focus:outline-none focus:ring-2 focus:ring-violet-600"
              />

              <button
                type="submit"
                disabled={loading}
                className="w-full h-11 rounded-xl bg-gradient-to-r from-violet-600 to-blue-600 hover:from-violet-500 hover:to-blue-500 text-white font-semibold text-sm flex items-center justify-center gap-2 disabled:opacity-50"
              >
                <span>{loading ? 'Creating profile...' : 'Continue & Verify'}</span>
                <ArrowRight className="w-4 h-4" />
              </button>

              <p className="text-center text-sm text-zinc-500 dark:text-zinc-400">
                Already have an account?{' '}
                <button
                  type="button"
                  onClick={() => {
                    setError('');
                    setView('login');
                  }}
                  className="font-semibold text-violet-600 dark:text-violet-400 hover:underline"
                >
                  Sign in
                </button>
              </p>
            </form>
          )}

          {view === 'verify' && (
            <form onSubmit={handleVerify} className="space-y-4">
              {demoCodeHint && (
                <div className="p-3 rounded-xl border border-violet-500/30 bg-violet-500/10 text-xs text-violet-700 dark:text-violet-300 flex items-center gap-2">
                  <ShieldCheck className="w-4 h-4 shrink-0" />
                  <span>Verification code: <strong className="font-mono-num">{demoCodeHint}</strong></span>
                </div>
              )}
              <input
                type="text"
                required
                value={verifyCode}
                onChange={(e) => setVerifyCode(e.target.value)}
                placeholder="6-digit verification code"
                className="w-full h-12 px-4 rounded-xl border border-zinc-200 dark:border-zinc-800 bg-zinc-50 dark:bg-[#0F1017] text-center font-mono-num text-lg tracking-widest focus:outline-none focus:ring-2 focus:ring-violet-600"
              />
              <button
                type="submit"
                disabled={loading}
                className="w-full h-11 rounded-xl bg-gradient-to-r from-violet-600 to-blue-600 text-white font-semibold text-sm flex items-center justify-center gap-2"
              >
                <CheckCircle2 className="w-4 h-4" />
                <span>{loading ? 'Verifying...' : 'Verify & Enter VYGRAM'}</span>
              </button>
            </form>
          )}

          {view === 'recover' && (
            <form onSubmit={handleRecover} className="space-y-4">
              {recoverStep === 'request' ? (
                <input
                  type="text"
                  required
                  value={identifier}
                  onChange={(e) => setIdentifier(e.target.value)}
                  placeholder="Enter your email, phone, or username"
                  className="w-full h-11 px-4 rounded-xl border border-zinc-200 dark:border-zinc-800 bg-zinc-50 dark:bg-[#0F1017] text-sm focus:outline-none focus:ring-2 focus:ring-violet-600"
                />
              ) : (
                <>
                  {demoCodeHint && (
                    <div className="p-3 rounded-xl border border-violet-500/30 bg-violet-500/10 text-xs text-violet-700 dark:text-violet-300">
                      Recovery code: <strong className="font-mono-num">{demoCodeHint}</strong>
                    </div>
                  )}
                  <input
                    type="text"
                    required
                    value={recoverCode}
                    onChange={(e) => setRecoverCode(e.target.value)}
                    placeholder="Recovery code"
                    className="w-full h-11 px-4 rounded-xl border border-zinc-200 dark:border-zinc-800 bg-zinc-50 dark:bg-[#0F1017] text-sm font-mono-num focus:outline-none focus:ring-2 focus:ring-violet-600"
                  />
                  <input
                    type="password"
                    required
                    minLength={6}
                    value={newPassword}
                    onChange={(e) => setNewPassword(e.target.value)}
                    placeholder="New password"
                    className="w-full h-11 px-4 rounded-xl border border-zinc-200 dark:border-zinc-800 bg-zinc-50 dark:bg-[#0F1017] text-sm focus:outline-none focus:ring-2 focus:ring-violet-600"
                  />
                </>
              )}

              <button
                type="submit"
                disabled={loading}
                className="w-full h-11 rounded-xl bg-gradient-to-r from-violet-600 to-blue-600 text-white font-semibold text-sm"
              >
                {recoverStep === 'request' ? 'Send Recovery Code' : 'Update Password'}
              </button>

              <button
                type="button"
                onClick={() => {
                  setRecoverStep('request');
                  setError('');
                  setView('login');
                }}
                className="w-full text-xs text-zinc-500 hover:text-zinc-900 dark:hover:text-white"
              >
                Back to sign in
              </button>
            </form>
          )}
        </div>
      </div>
    </div>
  );
}
