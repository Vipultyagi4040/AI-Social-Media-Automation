import { BrowserRouter, Navigate, Route, Routes } from 'react-router-dom';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { AuthProvider, useAuth } from './components/AuthProvider.tsx';
import { ToastProvider } from './components/ToastProvider.tsx';
import { Layout } from './components/Layout.tsx';
import { BeamsBackground } from './components/ui/beams-background.tsx';
import { LoginPage } from './pages/LoginPage.tsx';
import { DashboardPage } from './pages/DashboardPage.tsx';
import { CreatePostPage } from './pages/CreatePostPage.tsx';
import { PostsPage } from './pages/PostsPage.tsx';
import { PostDetailPage } from './pages/PostDetailPage.tsx';
import { JobsPage } from './pages/JobsPage.tsx';
import { JobDetailPage } from './pages/JobDetailPage.tsx';
import { CalendarPage } from './pages/CalendarPage.tsx';
import { SettingsPage } from './pages/SettingsPage.tsx';
import type { ReactNode } from 'react';

const queryClient = new QueryClient({
  defaultOptions: {
    queries: {
      retry: 1,
      refetchOnWindowFocus: false,
    },
  },
});

function ProtectedRoute({ children }: { children: ReactNode }) {
  const { user, loading } = useAuth();
  if (loading) {
    return (
      <div className="flex min-h-screen items-center justify-center text-sm text-slate-500">
        Loading session...
      </div>
    );
  }
  if (!user) {
    return <Navigate to="/login" replace />;
  }
  return <>{children}</>;
}

export function App() {
  return (
    <QueryClientProvider client={queryClient}>
      <ToastProvider>
        <AuthProvider>
          <BrowserRouter>
            <BeamsBackground className="fixed inset-0 z-0 pointer-events-none" intensity="strong">
              {null}
            </BeamsBackground>
            <div className="relative z-10 min-h-screen">
              <Routes>
                <Route path="/login" element={<LoginPage mode="login" />} />
                <Route path="/signup" element={<LoginPage mode="signup" />} />
                <Route
                  element={
                    <ProtectedRoute>
                      <Layout />
                    </ProtectedRoute>
                  }
                >
                  <Route path="/" element={<DashboardPage />} />
                  <Route path="/create" element={<CreatePostPage />} />
                  <Route path="/posts" element={<PostsPage />} />
                  <Route path="/posts/:id" element={<PostDetailPage />} />
                  <Route path="/jobs" element={<JobsPage />} />
                  <Route path="/jobs/:id" element={<JobDetailPage />} />
                  <Route path="/calendar" element={<CalendarPage />} />
                  <Route path="/settings" element={<SettingsPage />} />
                </Route>
                <Route path="*" element={<Navigate to="/" replace />} />
              </Routes>
            </div>
          </BrowserRouter>
        </AuthProvider>
      </ToastProvider>
    </QueryClientProvider>
  );
}
