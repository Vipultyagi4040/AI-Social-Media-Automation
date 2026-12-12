import { fireEvent, render, screen } from '@testing-library/react';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { LayoutDashboardIcon, FileTextIcon } from 'lucide-react';
import { MemoryRouter } from 'react-router-dom';
import { describe, expect, it, vi } from 'vitest';
import { HighlightedText, ValidationPanel } from '../components/ClaimsHighlighter.tsx';
import { JobStatusBadge, PostStatusBadge } from '../components/StatusBadge.tsx';
import { MultiLevelCollapsibleMenu } from '../components/ui/multi-level-collapsible-menu.tsx';
import { FullScreenSignup } from '../components/ui/full-screen-signup.tsx';
import { BeamsBackground } from '../components/ui/beams-background.tsx';
import { CalendarPage } from '../pages/CalendarPage.tsx';
import { LoginPage } from '../pages/LoginPage.tsx';

vi.mock('../components/AuthProvider.tsx', () => ({
  useAuth: () => ({
    user: null,
    loading: false,
    login: vi.fn(),
    register: vi.fn(),
    logout: vi.fn(),
  }),
}));

describe('PostPilot Frontend Components', () => {
  it('renders demo credentials on LoginPage', () => {
    render(
      <MemoryRouter>
        <LoginPage />
      </MemoryRouter>,
    );

    expect(screen.getByText(/Sign in to PostPilot/i)).toBeInTheDocument();
    expect(screen.getByText(/demo@postpilot.app/i)).toBeInTheDocument();
    expect(screen.getByText(/Demo@12345/i)).toBeInTheDocument();
  });

  it('highlights flagged claims inline and displays blocking alert for high severity', () => {
    const flags = [
      {
        claim: '100% effective',
        reason: 'Absolute guarantee claim is unsupported',
        severity: 'high' as const,
        layer: 'rule' as const,
      },
    ];

    render(
      <div>
        <HighlightedText text="Our brew is 100% effective every morning." flags={flags} />
        <ValidationPanel
          validation={{
            passed: false,
            blocked: true,
            summary: 'Approval blocked: 1 high-severity claim(s)',
            flags,
            checkedAt: new Date().toISOString(),
          }}
        />
      </div>,
    );

    const mark = screen.getByText('100% effective');
    expect(mark.tagName).toBe('MARK');
    expect(screen.getByText(/Approval blocked: 1 high-severity/i)).toBeInTheDocument();
  });

  it('renders post and job status badges', () => {
    render(
      <div>
        <PostStatusBadge status="APPROVED" />
        <JobStatusBadge status="PUBLISHED" />
        <JobStatusBadge status="FAILED" />
      </div>,
    );

    expect(screen.getByText('Approved')).toBeInTheDocument();
    expect(screen.getByText('Published')).toBeInTheDocument();
    expect(screen.getByText('Failed')).toBeInTheDocument();
  });

  it('expands multi-level collapsible menu and calls onSelect for leaf item', () => {
    const onSelect = vi.fn();
    render(
      <MultiLevelCollapsibleMenu
        items={[
          {
            id: 'dashboard',
            name: 'Dashboard',
            icon: <LayoutDashboardIcon />,
            items: [
              {
                id: 'overview',
                name: 'Overview',
                icon: <FileTextIcon />,
                to: '/',
              },
            ],
          },
        ]}
        selectedId={null}
        onSelect={onSelect}
      />,
    );

    expect(screen.queryByText('Overview')).not.toBeInTheDocument();
    fireEvent.click(screen.getByText('Dashboard'));
    const leaf = screen.getByText('Overview');
    expect(leaf).toBeInTheDocument();
    fireEvent.click(leaf);
    expect(onSelect).toHaveBeenCalledWith(expect.objectContaining({ id: 'overview', to: '/' }));
  });

  it('validates email and password in FullScreenSignup signup mode', () => {
    render(
      <MemoryRouter>
        <FullScreenSignup mode="signup" />
      </MemoryRouter>,
    );

    fireEvent.click(screen.getByRole('button', { name: /Create a new account/i }));
    expect(screen.getByText(/Please enter a valid email address/i)).toBeInTheDocument();
    expect(screen.getByText(/Password must be at least 8 characters/i)).toBeInTheDocument();
  });

  it('renders Content Calendar view with weekday headers', () => {
    const qc = new QueryClient({ defaultOptions: { queries: { retry: false } } });
    render(
      <QueryClientProvider client={qc}>
        <MemoryRouter>
          <CalendarPage />
        </MemoryRouter>
      </QueryClientProvider>,
    );

    expect(screen.getByRole('heading', { name: /Content Calendar/i })).toBeInTheDocument();
    expect(screen.getByText('Mon')).toBeInTheDocument();
    expect(screen.getByText('Sun')).toBeInTheDocument();
  });

  it('renders BeamsBackground standalone and with children', () => {
    const { rerender } = render(<BeamsBackground />);
    expect(screen.getByText(/Beams/i)).toBeInTheDocument();

    rerender(
      <BeamsBackground>
        <div>Section Content</div>
      </BeamsBackground>,
    );
    expect(screen.getByText('Section Content')).toBeInTheDocument();
  });
});
