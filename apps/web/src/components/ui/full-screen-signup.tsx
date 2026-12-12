import { SunIcon as Sunburst } from 'lucide-react';
import { type FormEvent, useState } from 'react';
import { Link } from 'react-router-dom';

export interface FullScreenSignupProps {
  mode?: 'login' | 'signup';
  initialEmail?: string;
  initialPassword?: string;
  headline?: string;
  title?: string;
  subtitle?: string;
  submitLabel?: string;
  loading?: boolean;
  serverError?: string | null;
  demoCredentials?: {
    email: string;
    password: string;
  };
  onSubmit?: (email: string, password: string) => Promise<void> | void;
}

export const FullScreenSignup = ({
  mode = 'signup',
  initialEmail = '',
  initialPassword = '',
  headline = 'AI drafts, a human approves, a reliable queue publishes.',
  title,
  subtitle,
  submitLabel,
  loading = false,
  serverError = null,
  demoCredentials,
  onSubmit,
}: FullScreenSignupProps) => {
  const [email, setEmail] = useState(initialEmail);
  const [password, setPassword] = useState(initialPassword);
  const [emailError, setEmailError] = useState('');
  const [passwordError, setPasswordError] = useState('');

  const isLogin = mode === 'login';
  const minPasswordLen = isLogin ? 6 : 8;

  const validateEmail = (value: string) => {
    return /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(value);
  };

  const validatePassword = (value: string) => {
    return value.length >= minPasswordLen;
  };

  const handleSubmit = async (e: FormEvent) => {
    e.preventDefault();
    let valid = true;

    if (!validateEmail(email)) {
      setEmailError('Please enter a valid email address.');
      valid = false;
    } else {
      setEmailError('');
    }

    if (!validatePassword(password)) {
      setPasswordError(`Password must be at least ${minPasswordLen} characters.`);
      valid = false;
    } else {
      setPasswordError('');
    }

    if (valid && onSubmit) {
      await onSubmit(email, password);
    }
  };

  return (
    <div className="flex min-h-screen items-center justify-center overflow-hidden bg-slate-100 p-4 dark:bg-slate-950">
      <div className="relative flex w-full max-w-5xl flex-col overflow-hidden rounded-2xl shadow-xl md:flex-row">
        <div className="pointer-events-none absolute inset-0 z-[2] bg-gradient-to-t from-transparent to-black/80" />
        <div className="pointer-events-none absolute inset-y-0 left-0 z-[2] flex overflow-hidden backdrop-blur-2xl">
          <div className="h-[40rem] w-[4rem] bg-gradient-to-r from-[#ffffff00] via-[#000000] via-[69%] to-[#ffffff30] opacity-30" />
          <div className="h-[40rem] w-[4rem] bg-gradient-to-r from-[#ffffff00] via-[#000000] via-[69%] to-[#ffffff30] opacity-30" />
          <div className="h-[40rem] w-[4rem] bg-gradient-to-r from-[#ffffff00] via-[#000000] via-[69%] to-[#ffffff30] opacity-30" />
          <div className="h-[40rem] w-[4rem] bg-gradient-to-r from-[#ffffff00] via-[#000000] via-[69%] to-[#ffffff30] opacity-30" />
          <div className="h-[40rem] w-[4rem] bg-gradient-to-r from-[#ffffff00] via-[#000000] via-[69%] to-[#ffffff30] opacity-30" />
          <div className="h-[40rem] w-[4rem] bg-gradient-to-r from-[#ffffff00] via-[#000000] via-[69%] to-[#ffffff30] opacity-30" />
        </div>
        <div className="pointer-events-none absolute bottom-0 left-0 z-[1] h-[15rem] w-[15rem] rounded-full bg-orange-500" />
        <div className="pointer-events-none absolute bottom-0 left-8 z-[1] h-[5rem] w-[8rem] rounded-full bg-white" />

        <div className="relative flex flex-col justify-between overflow-hidden bg-black p-8 text-white md:w-1/2 md:rounded-bl-3xl md:p-12">
          <h1 className="relative z-10 text-2xl font-medium leading-tight tracking-tight md:text-3xl">
            {headline}
          </h1>
          <p className="relative z-10 mt-6 text-xs text-white/70">
            PostPilot — Social Content Generation, Claims Compliance & Reliable Publishing
          </p>
        </div>

        <div className="relative z-20 flex flex-col bg-secondary p-8 text-secondary-foreground md:w-1/2 md:p-12">
          <div className="mb-6 flex flex-col items-start">
            <div className="mb-4 text-orange-500">
              <Sunburst className="h-10 w-10" />
            </div>
            <h2 className="mb-2 text-3xl font-medium tracking-tight">
              {title ?? (isLogin ? 'Sign in to PostPilot' : 'Get Started')}
            </h2>
            <p className="text-left text-sm opacity-80">
              {subtitle ??
                (isLogin
                  ? 'Welcome back to PostPilot — sign in to manage campaigns'
                  : 'Welcome to PostPilot — create your workspace account')}
            </p>
          </div>

          {demoCredentials && (
            <div className="mb-5 rounded-lg border border-orange-500/30 bg-orange-500/10 p-3 text-xs">
              <div className="flex items-center justify-between gap-2">
                <span className="font-semibold text-foreground">Demo Credentials</span>
                <button
                  type="button"
                  onClick={() => {
                    setEmail(demoCredentials.email);
                    setPassword(demoCredentials.password);
                    setEmailError('');
                    setPasswordError('');
                  }}
                  className="rounded border border-orange-500/40 bg-white px-2 py-0.5 text-[11px] font-medium text-orange-600 hover:bg-orange-50 dark:bg-slate-900 dark:text-orange-400"
                >
                  Fill demo login
                </button>
              </div>
              <p className="mt-1 font-mono text-foreground/90">Email: {demoCredentials.email}</p>
              <p className="font-mono text-foreground/90">Password: {demoCredentials.password}</p>
            </div>
          )}

          {serverError && (
            <div
              role="alert"
              className="mb-4 rounded-lg border border-red-300 bg-red-50 px-3 py-2 text-xs text-red-700 dark:border-red-900 dark:bg-red-950/50 dark:text-red-300"
            >
              {serverError}
            </div>
          )}

          <form className="flex flex-col gap-4" onSubmit={handleSubmit} noValidate>
            <div>
              <label htmlFor="email" className="mb-2 block text-sm font-medium">
                Your email
              </label>
              <input
                type="email"
                id="email"
                placeholder="demo@postpilot.app"
                className={`w-full rounded-lg border bg-white px-3 py-2 text-sm text-black focus:outline-none focus:ring-1 focus:ring-orange-500 ${
                  emailError ? 'border-red-500' : 'border-gray-300'
                }`}
                value={email}
                onChange={(e) => setEmail(e.target.value)}
                aria-invalid={Boolean(emailError)}
                aria-describedby="email-error"
              />
              {emailError && (
                <p id="email-error" className="mt-1 text-xs text-red-500">
                  {emailError}
                </p>
              )}
            </div>

            <div>
              <label htmlFor="password" className="mb-2 block text-sm font-medium">
                {isLogin ? 'Password' : 'Create new password'}
              </label>
              <input
                type="password"
                id="password"
                className={`w-full rounded-lg border bg-white px-3 py-2 text-sm text-black focus:outline-none focus:ring-1 focus:ring-orange-500 ${
                  passwordError ? 'border-red-500' : 'border-gray-300'
                }`}
                value={password}
                onChange={(e) => setPassword(e.target.value)}
                aria-invalid={Boolean(passwordError)}
                aria-describedby="password-error"
              />
              {passwordError && (
                <p id="password-error" className="mt-1 text-xs text-red-500">
                  {passwordError}
                </p>
              )}
            </div>

            <button
              type="submit"
              disabled={loading}
              className="w-full rounded-lg bg-orange-500 px-4 py-2 font-medium text-white transition-colors hover:bg-orange-600 disabled:opacity-60"
            >
              {loading
                ? isLogin
                  ? 'Signing in...'
                  : 'Creating account...'
                : (submitLabel ?? (isLogin ? 'Sign in' : 'Create a new account'))}
            </button>

            <div className="text-center text-sm text-muted-foreground">
              {isLogin ? (
                <>
                  Don&apos;t have an account?{' '}
                  <Link to="/signup" className="font-medium text-secondary-foreground underline">
                    Create account
                  </Link>
                </>
              ) : (
                <>
                  Already have an account?{' '}
                  <Link to="/login" className="font-medium text-secondary-foreground underline">
                    Login
                  </Link>
                </>
              )}
            </div>
          </form>
        </div>
      </div>
    </div>
  );
};

export default FullScreenSignup;
