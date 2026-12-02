'use client';

import { supabase } from '@/lib/supabase';
import { useRouter } from 'next/navigation';
import { useState, FormEvent } from 'react';
import ConsoleBackground from '@/components/ui/ConsoleBackground';

export default function LoginPage() {
  const router = useRouter();
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [error, setError] = useState('');
  const [loading, setLoading] = useState(false);

  const handleSignIn = async (e: FormEvent) => {
    e.preventDefault();
    setLoading(true);
    setError('');

    const { error: signInError } = await supabase.auth.signInWithPassword({
      email,
      password,
    });

    if (signInError) {
      setError(signInError.message);
      setLoading(false);
      return;
    }

    router.push('/dashboard');
  };

  return (
    <div className="min-h-screen flex items-center justify-center px-6">
      <ConsoleBackground />
      <div className="relative z-10 w-full max-w-[380px]">
        <div className="flex items-center gap-2.5 mb-6">
          <span className="w-6 h-6 grid place-items-center border border-primary text-primary text-[12px] font-bold rounded-[3px]">
            V
          </span>
          <span className="font-bold tracking-tight">vexabots</span>
          <span className="text-[10.5px] tracking-[0.14em] uppercase text-ink-3">outreach</span>
        </div>

        <div className="panel p-6">
          <div className="eyebrow mb-1">authentication required</div>
          <h1 className="text-[17px] mb-5">
            <span className="text-primary">$</span> sign in to console
          </h1>

          <form onSubmit={handleSignIn} className="space-y-4">
            <div>
              <label htmlFor="email" className="eyebrow block mb-1.5">
                email
              </label>
              <input
                id="email"
                type="email"
                value={email}
                onChange={(e) => setEmail(e.target.value)}
                className="w-full rounded-[3px] px-3 py-2 text-[12.5px] bg-card border border-border text-foreground placeholder:text-ink-3 focus:outline-none focus:border-primary transition-colors"
                placeholder="you@company.com"
                required
              />
            </div>

            <div>
              <label htmlFor="password" className="eyebrow block mb-1.5">
                password
              </label>
              <input
                id="password"
                type="password"
                value={password}
                onChange={(e) => setPassword(e.target.value)}
                className="w-full rounded-[3px] px-3 py-2 text-[12.5px] bg-card border border-border text-foreground placeholder:text-ink-3 focus:outline-none focus:border-primary transition-colors"
                placeholder="enter your password"
                required
              />
            </div>

            {error && (
              <div className="rounded-[3px] px-3 py-2 text-[11.5px] border border-red/40 bg-red/10 text-red">
                ! {error}
              </div>
            )}

            <button
              type="submit"
              disabled={loading}
              className="w-full font-bold rounded-[3px] px-4 py-2.5 text-[12.5px] bg-primary text-primary-foreground hover:brightness-110 transition disabled:opacity-50"
            >
              {loading ? 'authenticating...' : '[ sign in ]'}
            </button>
          </form>
        </div>

        <p className="text-[10.5px] mt-5 text-ink-3">
          vexabots ai automation agency &middot; internal tool
        </p>
      </div>
    </div>
  );
}
