import { useState } from 'react';
import { Navigate, useNavigate } from 'react-router-dom';
import { useAuth } from '../components/AuthProvider.tsx';
import { FullScreenSignup } from '../components/ui/full-screen-signup.tsx';
import { ApiClientError } from '../lib/api.ts';

export function LoginPage({ mode = 'login' }: { mode?: 'login' | 'signup' }) {
  const { user, login, register } = useAuth();
  const navigate = useNavigate();
  const [error, setError] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);

  if (user) {
    return <Navigate to="/" replace />;
  }

  const handleSubmit = async (email: string, password: string) => {
    setError(null);
    setSubmitting(true);
    try {
      if (mode === 'signup') {
        await register(email, password);
      } else {
        await login(email, password);
      }
      navigate('/', { replace: true });
    } catch (err) {
      setError(
        err instanceof ApiClientError
          ? err.message
          : mode === 'signup'
            ? 'Unable to create account'
            : 'Unable to sign in',
      );
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <FullScreenSignup
      mode={mode}
      initialEmail={mode === 'login' ? 'demo@postpilot.app' : ''}
      initialPassword={mode === 'login' ? 'Demo@12345' : ''}
      demoCredentials={
        mode === 'login' ? { email: 'demo@postpilot.app', password: 'Demo@12345' } : undefined
      }
      loading={submitting}
      serverError={error}
      onSubmit={handleSubmit}
    />
  );
}
