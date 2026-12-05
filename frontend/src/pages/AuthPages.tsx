import React, { useEffect, useState, type FormEvent } from 'react';
import { Activity, ArrowLeft, ArrowRight, Eye, EyeOff, LoaderCircle, LockKeyhole, Mail, UserRound } from 'lucide-react';
import { Link, Navigate, useLocation, useNavigate } from 'react-router-dom';
import { Button, Card } from '@/components/ui/Primitives';
import { useApp } from '@/context/AppContext';
import { supabase } from '@/lib/supabase';

function AuthLayout({
  title,
  subtitle,
  children,
}: {
  title: string;
  subtitle: string;
  children: React.ReactNode;
}) {
  return (
    <div className="flex min-h-screen flex-col justify-center bg-gradient-to-br from-slate-950 via-indigo-950 to-violet-950 px-4 py-10 sm:px-6">
      <div className="mx-auto w-full max-w-md">
        <div className="mb-7 text-center">
          <Link to="/" className="inline-flex items-center justify-center gap-2.5">
            <div className="flex h-10 w-10 items-center justify-center rounded-xl bg-gradient-to-br from-indigo-500 to-violet-500 text-white shadow-lg shadow-indigo-950/30">
              <Activity className="h-5 w-5" />
            </div>
            <span className="font-display text-xl font-bold text-white">
              StudentPulse <span className="text-violet-300">AI</span>
            </span>
          </Link>
          <h1 className="mt-7 font-display text-2xl font-bold tracking-tight text-white">{title}</h1>
          <p className="mt-2 text-sm leading-6 text-indigo-100/75">{subtitle}</p>
        </div>
        <Card className="border-white/60 bg-white p-6 shadow-2xl shadow-black/20 sm:p-8">
          {children}
        </Card>
        <p className="mt-5 text-center text-xs text-indigo-100/60">
          Private by design · Your academic data stays yours
        </p>
      </div>
    </div>
  );
}

function AuthSetupNotice() {
  if (supabase) return null;
  return (
    <div role="alert" className="mb-5 rounded-xl border border-amber-200 bg-amber-50 px-3.5 py-3 text-xs leading-5 text-amber-900">
      Authentication configuration is missing. Add <code>VITE_SUPABASE_URL</code> and{' '}
      <code>VITE_SUPABASE_PUBLISHABLE_KEY</code> to <code>frontend/.env.local</code>, then restart the frontend.
    </div>
  );
}

function FormMessage({ children, type = 'error' }: { children: React.ReactNode; type?: 'error' | 'success' }) {
  return (
    <div
      role={type === 'error' ? 'alert' : 'status'}
      className={`rounded-xl border px-3.5 py-3 text-sm leading-5 ${
        type === 'error'
          ? 'border-rose-200 bg-rose-50 text-rose-700'
          : 'border-emerald-200 bg-emerald-50 text-emerald-800'
      }`}
    >
      {children}
    </div>
  );
}

function AuthInput({
  label,
  icon,
  right,
  ...inputProps
}: React.InputHTMLAttributes<HTMLInputElement> & {
  label: string;
  icon: React.ReactNode;
  right?: React.ReactNode;
}) {
  return (
    <label className="block space-y-1.5">
      <span className="text-sm font-medium text-slate-700">{label}</span>
      <span className="flex h-11 items-center gap-2.5 rounded-xl border border-slate-200 bg-white px-3.5 transition focus-within:border-indigo-400 focus-within:ring-4 focus-within:ring-indigo-100">
        <span className="shrink-0 text-slate-400">{icon}</span>
        <input
          {...inputProps}
          className="min-w-0 flex-1 border-0 bg-transparent p-0 text-sm text-slate-900 outline-none placeholder:text-slate-400 focus:ring-0"
        />
        {right}
      </span>
    </label>
  );
}

function PasswordInput({
  label,
  autoComplete,
  value,
  onChange,
}: {
  label: string;
  autoComplete: string;
  value: string;
  onChange: React.ChangeEventHandler<HTMLInputElement>;
}) {
  const [visible, setVisible] = useState(false);
  return (
    <AuthInput
      label={label}
      icon={<LockKeyhole className="h-4 w-4" />}
      type={visible ? 'text' : 'password'}
      autoComplete={autoComplete}
      required
      minLength={8}
      value={value}
      onChange={onChange}
      right={
        <button
          type="button"
          onClick={() => setVisible((current) => !current)}
          className="shrink-0 rounded-md p-1 text-slate-400 hover:text-slate-700"
          aria-label={visible ? 'Hide password' : 'Show password'}
        >
          {visible ? <EyeOff className="h-4 w-4" /> : <Eye className="h-4 w-4" />}
        </button>
      }
    />
  );
}

function GoogleSignInButton({ label }: { label: string }) {
  const { signInWithGoogle } = useApp();
  const [error, setError] = useState('');
  const [loading, setLoading] = useState(false);

  const handleSignIn = async () => {
    setError('');
    setLoading(true);
    try {
      await signInWithGoogle();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Google sign-in is unavailable.');
      setLoading(false);
    }
  };

  return (
    <div className="space-y-3">
      {error && <FormMessage>{error}</FormMessage>}
      <Button
        type="button"
        variant="outline"
        className="h-11 w-full justify-center rounded-xl border-slate-300 text-slate-700"
        onClick={() => void handleSignIn()}
        disabled={loading}
      >
        {loading ? (
          <LoaderCircle className="h-4 w-4 animate-spin" />
        ) : (
          <span aria-hidden="true" className="font-bold text-base text-[#4285F4]">G</span>
        )}
        {loading ? 'Connecting to Google...' : label}
      </Button>
    </div>
  );
}

function AuthDivider() {
  return (
    <div className="relative my-5">
      <div className="absolute inset-0 flex items-center"><span className="w-full border-t border-slate-200" /></div>
      <div className="relative flex justify-center">
        <span className="bg-white px-3 text-xs font-medium text-slate-400">OR CONTINUE WITH EMAIL</span>
      </div>
    </div>
  );
}

function AuthFooter({ children }: { children: React.ReactNode }) {
  return <div className="mt-6 border-t border-slate-100 pt-5 text-center text-sm text-slate-500">{children}</div>;
}

export function LoginPage() {
  const { user, loadingUser, signInWithEmail } = useApp();
  const navigate = useNavigate();
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);

  if (loadingUser) return <div className="flex min-h-screen items-center justify-center text-sm text-slate-500">Checking sign-in...</div>;
  if (user) return <Navigate to="/app" replace />;

  const handleSubmit = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    setError('');
    setBusy(true);
    try {
      await signInWithEmail(email, password);
      navigate('/app', { replace: true });
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not sign in. Please try again.');
    } finally {
      setBusy(false);
    }
  };

  return (
    <AuthLayout title="Welcome back" subtitle="Sign in to pick up where you left off.">
      <AuthSetupNotice />
      <GoogleSignInButton label="Continue with Google" />
      <AuthDivider />
      <form className="space-y-4" onSubmit={(event) => void handleSubmit(event)}>
        <AuthInput
          label="Email address"
          icon={<Mail className="h-4 w-4" />}
          type="email"
          autoComplete="email"
          placeholder="you@example.com"
          value={email}
          onChange={(event) => setEmail(event.target.value)}
          required
        />
        <PasswordInput
          label="Password"
          autoComplete="current-password"
          value={password}
          onChange={(event) => setPassword(event.target.value)}
        />
        <div className="-mt-1 flex justify-end">
          <Link to="/forgot-password" className="text-xs font-semibold text-indigo-700 hover:text-indigo-900">
            Forgot password?
          </Link>
        </div>
        {error && <FormMessage>{error}</FormMessage>}
        <Button type="submit" className="h-11 w-full rounded-xl" disabled={busy}>
          {busy && <LoaderCircle className="h-4 w-4 animate-spin" />}
          {busy ? 'Signing in...' : 'Sign in'}
        </Button>
      </form>
      <AuthFooter>
        New to StudentPulse?{' '}
        <Link to="/signup" className="font-semibold text-indigo-700 hover:underline">Create an account</Link>
      </AuthFooter>
      <div className="mt-4 text-center">
        <Link to="/" className="inline-flex items-center gap-1.5 text-xs font-medium text-slate-400 hover:text-slate-700">
          <ArrowLeft className="h-3.5 w-3.5" /> Back to home
        </Link>
      </div>
    </AuthLayout>
  );
}

export function SignupPage() {
  const { user, loadingUser, signUpWithEmail } = useApp();
  const navigate = useNavigate();
  const [fullName, setFullName] = useState('');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');
  const [error, setError] = useState('');
  const [notice, setNotice] = useState('');
  const [busy, setBusy] = useState(false);

  if (loadingUser) return <div className="flex min-h-screen items-center justify-center text-sm text-slate-500">Checking sign-in...</div>;
  if (user) return <Navigate to="/app" replace />;

  const handleSubmit = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    setError('');
    setNotice('');
    if (password !== confirmPassword) {
      setError('Your passwords do not match.');
      return;
    }
    setBusy(true);
    try {
      const signedIn = await signUpWithEmail(fullName, email, password);
      if (signedIn) {
        navigate('/app', { replace: true });
      } else {
        setNotice('If this email can be registered, a verification link will arrive shortly. Check your inbox, then follow the link to finish creating your account.');
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not create your account. Please try again.');
    } finally {
      setBusy(false);
    }
  };

  return (
    <AuthLayout title="Create your account" subtitle="Start with a private Demo workspace. Switch to My Data after setting up your profile.">
      <AuthSetupNotice />
      <GoogleSignInButton label="Sign up with Google" />
      <AuthDivider />
      <form className="space-y-4" onSubmit={(event) => void handleSubmit(event)}>
        <AuthInput
          label="Full name"
          icon={<UserRound className="h-4 w-4" />}
          type="text"
          autoComplete="name"
          placeholder="Your name"
          value={fullName}
          onChange={(event) => setFullName(event.target.value)}
          maxLength={255}
          required
        />
        <AuthInput
          label="Email address"
          icon={<Mail className="h-4 w-4" />}
          type="email"
          autoComplete="email"
          placeholder="you@example.com"
          value={email}
          onChange={(event) => setEmail(event.target.value)}
          required
        />
        <PasswordInput
          label="Password"
          autoComplete="new-password"
          value={password}
          onChange={(event) => setPassword(event.target.value)}
        />
        <label className="block space-y-1.5">
          <span className="text-sm font-medium text-slate-700">Confirm password</span>
          <span className="flex h-11 items-center gap-2.5 rounded-xl border border-slate-200 bg-white px-3.5 transition focus-within:border-indigo-400 focus-within:ring-4 focus-within:ring-indigo-100">
            <LockKeyhole className="h-4 w-4 shrink-0 text-slate-400" />
            <input
              type="password"
              autoComplete="new-password"
              minLength={8}
              value={confirmPassword}
              onChange={(event) => setConfirmPassword(event.target.value)}
              className="min-w-0 flex-1 border-0 bg-transparent p-0 text-sm text-slate-900 outline-none placeholder:text-slate-400 focus:ring-0"
              required
            />
          </span>
        </label>
        {error && <FormMessage>{error}</FormMessage>}
        {notice && <FormMessage type="success">{notice}</FormMessage>}
        <Button type="submit" className="h-11 w-full rounded-xl" disabled={busy}>
          {busy && <LoaderCircle className="h-4 w-4 animate-spin" />}
          {busy ? 'Creating account...' : 'Create account'}
        </Button>
        <p className="text-center text-xs leading-5 text-slate-400">
          By creating an account, you agree to use your own verified email address.
        </p>
      </form>
      <AuthFooter>
        Already have an account?{' '}
        <Link to="/login" className="font-semibold text-indigo-700 hover:underline">Sign in</Link>
      </AuthFooter>
    </AuthLayout>
  );
}

export function ForgotPasswordPage() {
  const { sendPasswordReset } = useApp();
  const [email, setEmail] = useState('');
  const [error, setError] = useState('');
  const [sent, setSent] = useState(false);
  const [busy, setBusy] = useState(false);

  const handleSubmit = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    setError('');
    setBusy(true);
    try {
      await sendPasswordReset(email);
      setSent(true);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not request a password reset.');
    } finally {
      setBusy(false);
    }
  };

  return (
    <AuthLayout title="Reset your password" subtitle="We’ll send a secure reset link if an account matches that email.">
      <AuthSetupNotice />
      {sent ? (
        <FormMessage type="success">If an account exists for this address, a password reset link is on its way. Check your inbox.</FormMessage>
      ) : (
        <form className="space-y-4" onSubmit={(event) => void handleSubmit(event)}>
          <AuthInput
            label="Email address"
            icon={<Mail className="h-4 w-4" />}
            type="email"
            autoComplete="email"
            placeholder="you@example.com"
            value={email}
            onChange={(event) => setEmail(event.target.value)}
            required
          />
          {error && <FormMessage>{error}</FormMessage>}
          <Button type="submit" className="h-11 w-full rounded-xl" disabled={busy}>
            {busy && <LoaderCircle className="h-4 w-4 animate-spin" />}
            {busy ? 'Sending link...' : 'Send reset link'}
          </Button>
        </form>
      )}
      <AuthFooter>
        <Link to="/login" className="inline-flex items-center gap-1.5 font-semibold text-indigo-700 hover:underline">
          <ArrowLeft className="h-4 w-4" /> Back to sign in
        </Link>
      </AuthFooter>
    </AuthLayout>
  );
}

export function ResetPasswordPage() {
  const { updatePassword, toast } = useApp();
  const navigate = useNavigate();
  const [checking, setChecking] = useState(true);
  const [hasSession, setHasSession] = useState(false);
  const [password, setPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    let active = true;
    const checkSession = async () => {
      if (!supabase) {
        if (active) setChecking(false);
        return;
      }
      const { data, error: sessionError } = await supabase.auth.getSession();
      if (!active) return;
      setHasSession(!sessionError && Boolean(data.session));
      setChecking(false);
    };
    void checkSession();
    return () => {
      active = false;
    };
  }, []);

  const handleSubmit = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    setError('');
    if (password !== confirmPassword) {
      setError('Your passwords do not match.');
      return;
    }
    setBusy(true);
    try {
      await updatePassword(password);
      toast('Password updated successfully', 'success');
      navigate('/app', { replace: true });
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not update your password.');
    } finally {
      setBusy(false);
    }
  };

  return (
    <AuthLayout title="Choose a new password" subtitle="Use at least 8 characters and keep it private.">
      <AuthSetupNotice />
      {checking ? (
        <div className="flex items-center justify-center py-4 text-sm text-slate-500">
          <LoaderCircle className="mr-2 h-4 w-4 animate-spin" /> Checking reset link...
        </div>
      ) : !hasSession ? (
        <div className="space-y-4">
          <FormMessage>The reset link is invalid or has expired. Request a new one to continue.</FormMessage>
          <Link to="/forgot-password" className="inline-flex items-center gap-1.5 text-sm font-semibold text-indigo-700 hover:underline">
            Request another link <ArrowRight className="h-4 w-4" />
          </Link>
        </div>
      ) : (
        <form className="space-y-4" onSubmit={(event) => void handleSubmit(event)}>
          <PasswordInput
            label="New password"
            autoComplete="new-password"
            value={password}
            onChange={(event) => setPassword(event.target.value)}
          />
          <AuthInput
            label="Confirm new password"
            icon={<LockKeyhole className="h-4 w-4" />}
            type="password"
            autoComplete="new-password"
            minLength={8}
            value={confirmPassword}
            onChange={(event) => setConfirmPassword(event.target.value)}
            required
          />
          {error && <FormMessage>{error}</FormMessage>}
          <Button type="submit" className="h-11 w-full rounded-xl" disabled={busy}>
            {busy && <LoaderCircle className="h-4 w-4 animate-spin" />}
            {busy ? 'Updating password...' : 'Update password'}
          </Button>
        </form>
      )}
      <AuthFooter>
        <Link to="/login" className="inline-flex items-center gap-1.5 font-semibold text-indigo-700 hover:underline">
          <ArrowLeft className="h-4 w-4" /> Back to sign in
        </Link>
      </AuthFooter>
    </AuthLayout>
  );
}

export function AuthCallbackPage() {
  const navigate = useNavigate();
  const location = useLocation();
  const { refreshUser } = useApp();
  const [error, setError] = useState('');
  const isRecovery = new URLSearchParams(location.search).get('flow') === 'recovery';

  useEffect(() => {
    let active = true;
    const finishSignIn = async () => {
      try {
        if (!supabase) throw new Error('Authentication configuration is missing. Check frontend/.env.local and restart Vite.');
        const callbackParams = new URLSearchParams(location.search);
        if (callbackParams.has('error') || callbackParams.has('error_description')) {
          throw new Error('The authentication provider rejected this sign-in. Please try again.');
        }
        const { data, error: sessionError } = await supabase.auth.getSession();
        if (sessionError) throw new Error('The email link could not be verified. Request a new link and try again.');
        if (!data.session) throw new Error('The email link is invalid or expired. Request a new link and try again.');
        if (isRecovery) {
          if (active) navigate('/reset-password', { replace: true });
          return;
        }
        await refreshUser();
        if (active) navigate('/app', { replace: true });
      } catch (err) {
        if (active) setError(err instanceof Error ? err.message : 'Sign-in could not be completed.');
      }
    };
    void finishSignIn();
    return () => {
      active = false;
    };
  }, [isRecovery, location.search, navigate, refreshUser]);

  if (error) {
    return (
      <AuthLayout title="Sign-in could not be completed" subtitle="No successful login was assumed.">
        <FormMessage>{error}</FormMessage>
        <Link to={isRecovery ? '/forgot-password' : '/login'} className="mt-5 inline-flex items-center gap-1.5 text-sm font-semibold text-indigo-700 hover:underline">
          Try again <ArrowRight className="h-4 w-4" />
        </Link>
      </AuthLayout>
    );
  }

  return (
    <div className="flex min-h-screen items-center justify-center bg-[#F8FAFC] text-sm text-slate-500">
      <LoaderCircle className="mr-2 h-4 w-4 animate-spin" /> Verifying your email...
    </div>
  );
}

export function OnboardingPage() {
  const { user } = useApp();
  return <Navigate to={user?.onboarding_completed ? '/app' : '/app/documents?onboarding=1'} replace />;
}
