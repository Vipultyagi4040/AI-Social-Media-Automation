import { useState, type FormEvent } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { TONE_OPTIONS } from '@postpilot/shared';
import { api, ApiClientError } from '../lib/api.ts';
import { useToast } from '../components/ToastProvider.tsx';

export function SettingsPage() {
  const { notify } = useToast();
  const queryClient = useQueryClient();

  const { data: mockSettings } = useQuery({
    queryKey: ['mock-settings'],
    queryFn: () => api.getMockSettings(),
  });

  const { data: businessesData } = useQuery({
    queryKey: ['businesses'],
    queryFn: () => api.listBusinesses(),
  });

  const [name, setName] = useState('');
  const [industry, setIndustry] = useState('');
  const [description, setDescription] = useState('');
  const [defaultTone, setDefaultTone] = useState('professional');

  const updateMockMutation = useMutation({
    mutationFn: (body: { forceFail?: boolean; failureRate?: number }) =>
      api.updateMockSettings(body),
    onSuccess: () => {
      void queryClient.invalidateQueries({ queryKey: ['mock-settings'] });
      notify({ variant: 'success', title: 'Mock provider settings updated' });
    },
    onError: (err) => {
      notify({
        variant: 'error',
        title: 'Update failed',
        description: err instanceof ApiClientError ? err.message : 'Unable to save settings',
      });
    },
  });

  const createBusinessMutation = useMutation({
    mutationFn: () =>
      api.createBusiness({
        name,
        industry,
        description,
        defaultTone,
      }),
    onSuccess: () => {
      setName('');
      setIndustry('');
      setDescription('');
      void queryClient.invalidateQueries({ queryKey: ['businesses'] });
      notify({ variant: 'success', title: 'Brand profile saved' });
    },
    onError: (err) => {
      notify({
        variant: 'error',
        title: 'Failed to save brand profile',
        description: err instanceof ApiClientError ? err.message : 'Check fields',
      });
    },
  });

  const handleCreateBusiness = (e: FormEvent) => {
    e.preventDefault();
    createBusinessMutation.mutate();
  };

  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-xl font-semibold tracking-tight">Settings</h1>
        <p className="text-sm text-slate-500 dark:text-slate-400">
          Manage brand voice profiles and Mock Publishing Provider failure simulation.
        </p>
      </div>

      {/* Mock Provider Controls */}
      <div className="rounded-lg border border-slate-200 bg-white p-5 dark:border-slate-800 dark:bg-slate-900">
        <h2 className="text-sm font-semibold">Mock Publishing Provider Controls</h2>
        <p className="mt-1 text-xs text-slate-500 dark:text-slate-400">
          Toggle &ldquo;Force Fail&rdquo; to observe BullMQ exponential backoff retries and the
          terminal FAILED state, then test manual Retry from Job Details.
        </p>

        {mockSettings && (
          <div className="mt-4 space-y-4">
            <div className="flex items-center justify-between rounded-md border border-slate-200 p-3 dark:border-slate-800">
              <div>
                <p className="text-sm font-medium">Force Fail Mode</p>
                <p className="text-xs text-slate-500 dark:text-slate-400">
                  When enabled, every publish attempt fails immediately so retries can be inspected.
                </p>
              </div>
              <button
                type="button"
                role="switch"
                aria-checked={mockSettings.forceFail}
                onClick={() => updateMockMutation.mutate({ forceFail: !mockSettings.forceFail })}
                className={`relative inline-flex h-6 w-11 shrink-0 cursor-pointer rounded-full border-2 border-transparent transition-colors ${
                  mockSettings.forceFail ? 'bg-rose-600' : 'bg-slate-300 dark:bg-slate-700'
                }`}
              >
                <span
                  className={`inline-block h-5 w-5 transform rounded-full bg-white shadow transition ${
                    mockSettings.forceFail ? 'translate-x-5' : 'translate-x-0'
                  }`}
                />
              </button>
            </div>

            <div>
              <div className="flex justify-between text-xs font-medium">
                <span>Random Simulated Failure Rate</span>
                <span>{Math.round(mockSettings.failureRate * 100)}%</span>
              </div>
              <input
                type="range"
                min={0}
                max={100}
                step={10}
                value={Math.round(mockSettings.failureRate * 100)}
                onChange={(e) =>
                  updateMockMutation.mutate({ failureRate: Number(e.target.value) / 100 })
                }
                className="mt-2 w-full accent-indigo-600"
              />
            </div>
          </div>
        )}
      </div>

      {/* Brand Profiles */}
      <div className="grid grid-cols-1 gap-6 lg:grid-cols-2">
        <div className="rounded-lg border border-slate-200 bg-white p-5 dark:border-slate-800 dark:bg-slate-900">
          <h2 className="text-sm font-semibold">Saved Brand Profiles</h2>
          {!businessesData?.businesses.length ? (
            <p className="mt-3 text-xs text-slate-500">No brand profiles saved yet.</p>
          ) : (
            <ul className="mt-3 space-y-3">
              {businessesData.businesses.map((b) => (
                <li
                  key={b.id}
                  className="rounded-md border border-slate-200 p-3 text-xs dark:border-slate-800"
                >
                  <div className="flex items-center justify-between">
                    <span className="font-semibold text-slate-900 dark:text-slate-100">
                      {b.name}
                    </span>
                    <span className="rounded bg-slate-100 px-2 py-0.5 capitalize text-slate-600 dark:bg-slate-800 dark:text-slate-400">
                      {b.defaultTone}
                    </span>
                  </div>
                  <p className="mt-0.5 text-slate-500">{b.industry}</p>
                  <p className="mt-1.5 text-slate-600 dark:text-slate-400">{b.description}</p>
                </li>
              ))}
            </ul>
          )}
        </div>

        <form
          onSubmit={handleCreateBusiness}
          className="space-y-3 rounded-lg border border-slate-200 bg-white p-5 dark:border-slate-800 dark:bg-slate-900"
        >
          <h2 className="text-sm font-semibold">Add Brand Profile</h2>
          <div>
            <label className="block text-xs font-medium">Business Name</label>
            <input
              required
              minLength={2}
              value={name}
              onChange={(e) => setName(e.target.value)}
              className="mt-1 w-full rounded-md border border-slate-300 bg-white px-3 py-1.5 text-sm dark:border-slate-700 dark:bg-slate-950"
            />
          </div>
          <div>
            <label className="block text-xs font-medium">Industry</label>
            <input
              required
              minLength={2}
              value={industry}
              onChange={(e) => setIndustry(e.target.value)}
              className="mt-1 w-full rounded-md border border-slate-300 bg-white px-3 py-1.5 text-sm dark:border-slate-700 dark:bg-slate-950"
            />
          </div>
          <div>
            <label className="block text-xs font-medium">Description</label>
            <textarea
              required
              minLength={10}
              rows={3}
              value={description}
              onChange={(e) => setDescription(e.target.value)}
              className="mt-1 w-full rounded-md border border-slate-300 bg-white px-3 py-1.5 text-sm dark:border-slate-700 dark:bg-slate-950"
            />
          </div>
          <div>
            <label className="block text-xs font-medium">Default Tone</label>
            <select
              value={defaultTone}
              onChange={(e) => setDefaultTone(e.target.value)}
              className="mt-1 w-full rounded-md border border-slate-300 bg-white px-3 py-1.5 text-sm capitalize dark:border-slate-700 dark:bg-slate-950"
            >
              {TONE_OPTIONS.map((t) => (
                <option key={t} value={t}>
                  {t}
                </option>
              ))}
            </select>
          </div>
          <button
            type="submit"
            disabled={createBusinessMutation.isPending}
            className="rounded-md bg-indigo-600 px-4 py-1.5 text-xs font-medium text-white hover:bg-indigo-700"
          >
            {createBusinessMutation.isPending ? 'Saving...' : 'Create Brand Profile'}
          </button>
        </form>
      </div>
    </div>
  );
}
