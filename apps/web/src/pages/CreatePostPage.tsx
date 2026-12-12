import { useEffect, useState, type FormEvent } from 'react';
import { Link } from 'react-router-dom';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import {
  INSTAGRAM_CAPTION_LIMIT,
  TONE_OPTIONS,
  type CaptionVariantDTO,
  type Platform,
  type PostDTO,
} from '@postpilot/shared';
import {
  ArrowRight,
  CheckCircle2,
  Layers,
  Loader2,
  RefreshCw,
  Save,
  Send,
  Sparkles,
  X,
} from 'lucide-react';
import { api, ApiClientError } from '../lib/api.ts';
import { useToast } from '../components/ToastProvider.tsx';
import { HighlightedText, ValidationPanel } from '../components/ClaimsHighlighter.tsx';
import { PlatformBadge, PostStatusBadge } from '../components/StatusBadge.tsx';

export function CreatePostPage() {
  const { notify } = useToast();
  const queryClient = useQueryClient();

  const { data: businessesData } = useQuery({
    queryKey: ['businesses'],
    queryFn: () => api.listBusinesses(),
  });

  const [selectedBusinessId, setSelectedBusinessId] = useState('');
  const [businessName, setBusinessName] = useState('');
  const [industry, setIndustry] = useState('');
  const [description, setDescription] = useState('');
  const [topic, setTopic] = useState('');
  const [targetAudience, setTargetAudience] = useState('');
  const [tone, setTone] = useState('friendly');
  const [platforms, setPlatforms] = useState<Platform[]>(['FACEBOOK', 'INSTAGRAM']);

  const [post, setPost] = useState<PostDTO | null>(null);
  const [activePlatform, setActivePlatform] = useState<Platform>('FACEBOOK');
  const [caption, setCaption] = useState('');
  const [hashtags, setHashtags] = useState<string[]>([]);
  const [newHashtag, setNewHashtag] = useState('');
  const [cta, setCta] = useState('');
  const [regenInstruction, setRegenInstruction] = useState('');
  const [variants, setVariants] = useState<CaptionVariantDTO[]>([]);
  const [generateError, setGenerateError] = useState<string | null>(null);

  // Pre-fill first saved brand profile when loaded
  useEffect(() => {
    const first = businessesData?.businesses[0];
    if (first && !selectedBusinessId && !businessName) {
      setSelectedBusinessId(first.id);
      setBusinessName(first.name);
      setIndustry(first.industry);
      setDescription(first.description);
      setTone(first.defaultTone || 'friendly');
    }
  }, [businessesData, selectedBusinessId, businessName]);

  const syncEditorFromPost = (nextPost: PostDTO, platformToSelect?: Platform) => {
    setPost(nextPost);
    const availablePlatforms = Array.from(
      new Set((nextPost.versions ?? []).map((v) => v.platform)),
    );
    const chosen =
      platformToSelect && availablePlatforms.includes(platformToSelect)
        ? platformToSelect
        : availablePlatforms[0] ?? 'FACEBOOK';
    setActivePlatform(chosen);
    const latest = (nextPost.versions ?? []).find((v) => v.platform === chosen);
    if (latest) {
      setCaption(latest.caption);
      setHashtags(latest.hashtags);
      setCta(latest.cta);
    }
  };

  const switchPlatformTab = (platform: Platform) => {
    setActivePlatform(platform);
    setVariants([]);
    const latest = (post?.versions ?? []).find((v) => v.platform === platform);
    if (latest) {
      setCaption(latest.caption);
      setHashtags(latest.hashtags);
      setCta(latest.cta);
    }
  };

  const generateMutation = useMutation({
    mutationFn: () =>
      api.generatePost({
        ...(selectedBusinessId ? { businessId: selectedBusinessId } : {}),
        businessName,
        industry,
        description,
        topic,
        targetAudience,
        tone,
        platforms,
      }),
    onSuccess: (res) => {
      setGenerateError(null);
      syncEditorFromPost(res.post);
      void queryClient.invalidateQueries({ queryKey: ['posts'] });
      void queryClient.invalidateQueries({ queryKey: ['businesses'] });
      notify({
        variant: 'success',
        title: 'AI draft generated & validated',
        description: 'Review claims warnings or edit before submitting for approval.',
      });
    },
    onError: (err) => {
      const msg = err instanceof ApiClientError ? err.message : 'AI generation failed';
      setGenerateError(msg);
      notify({ variant: 'error', title: 'Generation failed', description: msg });
    },
  });

  const saveEditMutation = useMutation({
    mutationFn: () =>
      api.editPost(post!.id, {
        platform: activePlatform,
        caption,
        hashtags,
        cta,
      }),
    onSuccess: (res) => {
      syncEditorFromPost(res.post, activePlatform);
      void queryClient.invalidateQueries({ queryKey: ['posts'] });
      notify({ variant: 'success', title: 'Draft saved & claims re-validated' });
    },
    onError: (err) => {
      notify({
        variant: 'error',
        title: 'Save failed',
        description: err instanceof ApiClientError ? err.message : 'Could not save draft',
      });
    },
  });

  const regenerateMutation = useMutation({
    mutationFn: (scope: 'all' | 'caption' | 'hashtags' | 'cta') =>
      api.regeneratePost(post!.id, {
        scope,
        platform: activePlatform,
        instruction: regenInstruction.trim() || undefined,
      }),
    onSuccess: (res) => {
      syncEditorFromPost(res.post, activePlatform);
      notify({ variant: 'success', title: 'Regenerated & validated' });
    },
    onError: (err) => {
      notify({
        variant: 'error',
        title: 'Regeneration failed',
        description: err instanceof ApiClientError ? err.message : 'AI request failed',
      });
    },
  });

  const variantsMutation = useMutation({
    mutationFn: () => api.generateVariants(post!.id, { platform: activePlatform, count: 3 }),
    onSuccess: (res) => {
      setVariants(res.variants);
      notify({
        variant: 'success',
        title: `Generated ${res.variants.length} A/B/C variants`,
        description: 'Pick an option below to apply it to your draft.',
      });
    },
    onError: (err) => {
      notify({
        variant: 'error',
        title: 'Variant generation failed',
        description: err instanceof ApiClientError ? err.message : 'AI request failed',
      });
    },
  });

  const applyVariant = (variant: CaptionVariantDTO) => {
    setCaption(variant.caption);
    setCta(variant.cta);
    setVariants([]);
    api
      .editPost(post!.id, {
        platform: activePlatform,
        caption: variant.caption,
        hashtags,
        cta: variant.cta,
      })
      .then((res) => {
        syncEditorFromPost(res.post, activePlatform);
        notify({ variant: 'success', title: `Applied "${variant.angle}" variant` });
      })
      .catch(() => {
        notify({ variant: 'info', title: `Loaded "${variant.angle}" into editor` });
      });
  };

  const submitMutation = useMutation({
    mutationFn: () => api.submitPost(post!.id),
    onSuccess: (res) => {
      syncEditorFromPost(res.post, activePlatform);
      notify({
        variant: 'success',
        title: 'Submitted for approval',
        description: 'Open Post Detail to approve and publish.',
      });
    },
    onError: (err) => {
      notify({
        variant: 'error',
        title: 'Submit failed',
        description: err instanceof ApiClientError ? err.message : 'Could not submit post',
      });
    },
  });

  const handleBusinessChange = (id: string) => {
    setSelectedBusinessId(id);
    if (!id) return;
    const found = businessesData?.businesses.find((b) => b.id === id);
    if (found) {
      setBusinessName(found.name);
      setIndustry(found.industry);
      setDescription(found.description);
      setTone(found.defaultTone);
    }
  };

  const togglePlatform = (p: Platform) => {
    setPlatforms((prev) =>
      prev.includes(p) ? (prev.length > 1 ? prev.filter((x) => x !== p) : prev) : [...prev, p],
    );
  };

  const addHashtag = () => {
    const clean = newHashtag.trim().replace(/^#+/, '');
    if (!clean) return;
    const tag = `#${clean.replace(/\s+/g, '')}`;
    if (!hashtags.includes(tag)) {
      setHashtags((prev) => [...prev, tag]);
    }
    setNewHashtag('');
  };

  const handleSubmitForm = (e: FormEvent) => {
    e.preventDefault();
    generateMutation.mutate();
  };

  const activeVersion = (post?.versions ?? []).find((v) => v.platform === activePlatform);
  const availablePlatforms = Array.from(
    new Set((post?.versions ?? []).map((v) => v.platform)),
  );
  const isIgOverLimit =
    activePlatform === 'INSTAGRAM' && caption.length > INSTAGRAM_CAPTION_LIMIT;

  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-xl font-semibold tracking-tight">Create Post</h1>
        <p className="text-sm text-slate-500 dark:text-slate-400">
          Enter your brand context and campaign brief to generate compliant Facebook & Instagram copy.
        </p>
      </div>

      <div className="grid grid-cols-1 gap-6 lg:grid-cols-12">
        {/* Left: Input Form */}
        <form
          onSubmit={handleSubmitForm}
          className="space-y-4 rounded-lg border border-slate-200 bg-white p-5 lg:col-span-5 dark:border-slate-800 dark:bg-slate-900"
        >
          <div className="flex items-center justify-between">
            <h2 className="text-sm font-semibold">Campaign Brief</h2>
            {businessesData && businessesData.businesses.length > 0 && (
              <select
                value={selectedBusinessId}
                onChange={(e) => handleBusinessChange(e.target.value)}
                className="max-w-[190px] rounded-md border border-slate-300 bg-white px-2.5 py-1 text-xs dark:border-slate-700 dark:bg-slate-950"
              >
                <option value="">New brand profile</option>
                {businessesData.businesses.map((b) => (
                  <option key={b.id} value={b.id}>
                    {b.name}
                  </option>
                ))}
              </select>
            )}
          </div>

          <div>
            <label className="block text-xs font-medium text-slate-700 dark:text-slate-300">
              Business Name
            </label>
            <input
              required
              minLength={2}
              value={businessName}
              onChange={(e) => {
                setSelectedBusinessId('');
                setBusinessName(e.target.value);
              }}
              placeholder="e.g., Verdant Roast Coffee"
              className="mt-1 w-full rounded-md border border-slate-300 bg-white px-3 py-2 text-sm focus:border-indigo-500 focus:outline-none dark:border-slate-700 dark:bg-slate-950"
            />
          </div>

          <div>
            <label className="block text-xs font-medium text-slate-700 dark:text-slate-300">
              Industry
            </label>
            <input
              required
              minLength={2}
              value={industry}
              onChange={(e) => setIndustry(e.target.value)}
              placeholder="e.g., Specialty Coffee & Roastery"
              className="mt-1 w-full rounded-md border border-slate-300 bg-white px-3 py-2 text-sm focus:border-indigo-500 focus:outline-none dark:border-slate-700 dark:bg-slate-950"
            />
          </div>

          <div>
            <label className="block text-xs font-medium text-slate-700 dark:text-slate-300">
              Business Description (Source of truth for claims validator)
            </label>
            <textarea
              required
              minLength={10}
              rows={3}
              value={description}
              onChange={(e) => setDescription(e.target.value)}
              placeholder="Describe verified products, sourcing, location, and factual claims..."
              className="mt-1 w-full rounded-md border border-slate-300 bg-white px-3 py-2 text-sm focus:border-indigo-500 focus:outline-none dark:border-slate-700 dark:bg-slate-950"
            />
          </div>

          <div>
            <label className="block text-xs font-medium text-slate-700 dark:text-slate-300">
              Topic / Campaign Focus
            </label>
            <input
              required
              minLength={3}
              value={topic}
              onChange={(e) => setTopic(e.target.value)}
              placeholder="e.g., Launch of our autumn Ethiopian single-origin roast"
              className="mt-1 w-full rounded-md border border-slate-300 bg-white px-3 py-2 text-sm focus:border-indigo-500 focus:outline-none dark:border-slate-700 dark:bg-slate-950"
            />
          </div>

          <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
            <div>
              <label className="block text-xs font-medium text-slate-700 dark:text-slate-300">
                Target Audience
              </label>
              <input
                required
                minLength={3}
                value={targetAudience}
                onChange={(e) => setTargetAudience(e.target.value)}
                placeholder="e.g., Remote workers & coffee lovers"
                className="mt-1 w-full rounded-md border border-slate-300 bg-white px-3 py-2 text-sm focus:border-indigo-500 focus:outline-none dark:border-slate-700 dark:bg-slate-950"
              />
            </div>

            <div>
              <label className="block text-xs font-medium text-slate-700 dark:text-slate-300">
                Tone
              </label>
              <select
                value={tone}
                onChange={(e) => setTone(e.target.value)}
                className="mt-1 w-full rounded-md border border-slate-300 bg-white px-3 py-2 text-sm capitalize focus:border-indigo-500 focus:outline-none dark:border-slate-700 dark:bg-slate-950"
              >
                {TONE_OPTIONS.map((t) => (
                  <option key={t} value={t}>
                    {t}
                  </option>
                ))}
              </select>
            </div>
          </div>

          <div>
            <span className="block text-xs font-medium text-slate-700 dark:text-slate-300">
              Target Platforms
            </span>
            <div className="mt-1.5 flex gap-3">
              {(['FACEBOOK', 'INSTAGRAM'] as const).map((p) => (
                <label
                  key={p}
                  className="flex cursor-pointer items-center gap-2 rounded-md border border-slate-200 px-3 py-1.5 text-xs font-medium dark:border-slate-700"
                >
                  <input
                    type="checkbox"
                    checked={platforms.includes(p)}
                    onChange={() => togglePlatform(p)}
                    className="rounded border-slate-300 text-indigo-600"
                  />
                  {p === 'FACEBOOK' ? 'Facebook' : 'Instagram'}
                </label>
              ))}
            </div>
          </div>

          <button
            type="submit"
            disabled={generateMutation.isPending}
            className="flex w-full items-center justify-center gap-2 rounded-md bg-indigo-600 px-4 py-2 text-sm font-medium text-white hover:bg-indigo-700 disabled:opacity-50"
          >
            {generateMutation.isPending ? (
              <>
                <Loader2 className="h-4 w-4 animate-spin" />
                Generating & running compliance check...
              </>
            ) : (
              <>
                <Sparkles className="h-4 w-4" />
                Generate Content
              </>
            )}
          </button>
        </form>

        {/* Right: AI Output & Editor */}
        <div className="rounded-lg border border-slate-200 bg-white p-5 lg:col-span-7 dark:border-slate-800 dark:bg-slate-900">
          {generateError && !post && (
            <div className="rounded-md border border-rose-200 bg-rose-50 p-4 text-sm text-rose-800 dark:border-rose-900 dark:bg-rose-950/40 dark:text-rose-200">
              <p className="font-semibold">AI Generation Error</p>
              <p className="mt-1 text-xs">{generateError}</p>
              <button
                type="button"
                onClick={() => generateMutation.mutate()}
                className="mt-3 inline-flex items-center gap-1.5 rounded-md bg-rose-600 px-3 py-1.5 text-xs font-medium text-white hover:bg-rose-700"
              >
                <RefreshCw className="h-3.5 w-3.5" /> Retry Generation
              </button>
            </div>
          )}

          {!post && !generateMutation.isPending && !generateError && (
            <div className="flex h-full min-h-[380px] flex-col items-center justify-center text-center">
              <Sparkles className="h-8 w-8 text-slate-300 dark:text-slate-700" />
              <p className="mt-3 text-sm font-medium text-slate-700 dark:text-slate-300">
                Ready to draft your campaign
              </p>
              <p className="mt-1 max-w-sm text-xs text-slate-500 dark:text-slate-400">
                Fill in your business details on the left and click Generate Content. Every draft is
                automatically audited for unsupported claims.
              </p>
            </div>
          )}

          {generateMutation.isPending && !post && (
            <div className="space-y-4 py-8">
              <div className="h-6 w-1/3 animate-pulse rounded bg-slate-200 dark:bg-slate-800" />
              <div className="h-32 animate-pulse rounded bg-slate-100 dark:bg-slate-800/70" />
              <div className="h-12 animate-pulse rounded bg-slate-100 dark:bg-slate-800/70" />
            </div>
          )}

          {post && (
            <div className="space-y-4">
              <div className="flex flex-wrap items-center justify-between gap-2 border-b border-slate-200 pb-3 dark:border-slate-800">
                <div className="flex items-center gap-2">
                  {availablePlatforms.map((p) => (
                    <button
                      key={p}
                      type="button"
                      onClick={() => switchPlatformTab(p)}
                      className={`rounded-md px-3 py-1.5 text-xs font-medium transition-colors ${
                        activePlatform === p
                          ? 'bg-slate-900 text-white dark:bg-slate-100 dark:text-slate-900'
                          : 'bg-slate-100 text-slate-700 hover:bg-slate-200 dark:bg-slate-800 dark:text-slate-300'
                      }`}
                    >
                      {p === 'FACEBOOK' ? 'Facebook' : 'Instagram'}
                    </button>
                  ))}
                  <PostStatusBadge status={post.status} />
                </div>

                <Link
                  to={`/posts/${post.id}`}
                  className="inline-flex items-center gap-1 text-xs font-medium text-indigo-600 hover:underline dark:text-indigo-400"
                >
                  Open Post Detail <ArrowRight className="h-3.5 w-3.5" />
                </Link>
              </div>

              {activeVersion?.validationResult && (
                <ValidationPanel validation={activeVersion.validationResult} />
              )}

              {/* Inline preview with highlighted claims when flagged */}
              {activeVersion?.validationResult?.flags.length ? (
                <div className="rounded-md border border-slate-200 bg-slate-50 p-3 text-xs leading-relaxed dark:border-slate-800 dark:bg-slate-950">
                  <p className="mb-1 text-[11px] font-semibold uppercase tracking-wide text-slate-500">
                    Highlighted Compliance Preview
                  </p>
                  <p className="whitespace-pre-wrap">
                    <HighlightedText
                      text={caption}
                      flags={activeVersion.validationResult.flags}
                    />
                  </p>
                </div>
              ) : null}

              <div>
                <div className="flex items-center justify-between">
                  <label className="text-xs font-medium text-slate-700 dark:text-slate-300">
                    Caption <PlatformBadge platform={activePlatform} />
                  </label>
                  <span
                    className={`text-xs ${
                      isIgOverLimit
                        ? 'font-semibold text-rose-600'
                        : 'text-slate-500 dark:text-slate-400'
                    }`}
                  >
                    {caption.length}
                    {activePlatform === 'INSTAGRAM' ? ` / ${INSTAGRAM_CAPTION_LIMIT} chars` : ' chars'}
                  </span>
                </div>
                <textarea
                  rows={6}
                  value={caption}
                  onChange={(e) => setCaption(e.target.value)}
                  className="mt-1.5 w-full rounded-md border border-slate-300 bg-white px-3 py-2 text-sm leading-relaxed focus:border-indigo-500 focus:outline-none dark:border-slate-700 dark:bg-slate-950"
                />
              </div>

              <div>
                <label className="block text-xs font-medium text-slate-700 dark:text-slate-300">
                  Call to Action (CTA)
                </label>
                <input
                  value={cta}
                  onChange={(e) => setCta(e.target.value)}
                  className="mt-1 w-full rounded-md border border-slate-300 bg-white px-3 py-2 text-sm focus:border-indigo-500 focus:outline-none dark:border-slate-700 dark:bg-slate-950"
                />
              </div>

              <div>
                <label className="block text-xs font-medium text-slate-700 dark:text-slate-300">
                  Hashtags ({hashtags.length})
                </label>
                <div className="mt-1.5 flex flex-wrap gap-1.5">
                  {hashtags.map((tag) => (
                    <span
                      key={tag}
                      className="inline-flex items-center gap-1 rounded-md border border-slate-200 bg-slate-100 px-2 py-0.5 text-xs text-slate-700 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-300"
                    >
                      {tag}
                      <button
                        type="button"
                        onClick={() => setHashtags((prev) => prev.filter((t) => t !== tag))}
                        className="text-slate-400 hover:text-slate-700 dark:hover:text-slate-200"
                        aria-label={`Remove ${tag}`}
                      >
                        <X className="h-3 w-3" />
                      </button>
                    </span>
                  ))}
                </div>
                <div className="mt-2 flex gap-2">
                  <input
                    value={newHashtag}
                    onChange={(e) => setNewHashtag(e.target.value)}
                    onKeyDown={(e) => {
                      if (e.key === 'Enter') {
                        e.preventDefault();
                        addHashtag();
                      }
                    }}
                    placeholder="Add hashtag..."
                    className="flex-1 rounded-md border border-slate-300 bg-white px-2.5 py-1 text-xs focus:border-indigo-500 focus:outline-none dark:border-slate-700 dark:bg-slate-950"
                  />
                  <button
                    type="button"
                    onClick={addHashtag}
                    className="rounded-md border border-slate-300 px-2.5 py-1 text-xs font-medium hover:bg-slate-50 dark:border-slate-700 dark:hover:bg-slate-800"
                  >
                    Add
                  </button>
                </div>
              </div>

              {/* Regenerate Controls */}
              <div className="rounded-md border border-slate-200 bg-slate-50 p-3 dark:border-slate-800 dark:bg-slate-950">
                <p className="text-xs font-medium text-slate-700 dark:text-slate-300">
                  Regenerate with AI
                </p>
                <input
                  value={regenInstruction}
                  onChange={(e) => setRegenInstruction(e.target.value)}
                  placeholder='Optional instruction (e.g., "make it shorter" or "more playful")'
                  className="mt-1.5 w-full rounded-md border border-slate-300 bg-white px-2.5 py-1.5 text-xs focus:border-indigo-500 focus:outline-none dark:border-slate-700 dark:bg-slate-900"
                />
                <div className="mt-2 flex flex-wrap gap-1.5">
                  {(['all', 'caption', 'hashtags', 'cta'] as const).map((scope) => (
                    <button
                      key={scope}
                      type="button"
                      disabled={regenerateMutation.isPending}
                      onClick={() => regenerateMutation.mutate(scope)}
                      className="inline-flex items-center gap-1 rounded-md border border-slate-300 bg-white px-2.5 py-1 text-xs font-medium capitalize text-slate-700 hover:bg-slate-100 disabled:opacity-50 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-300 dark:hover:bg-slate-800"
                    >
                      <RefreshCw
                        className={`h-3 w-3 ${regenerateMutation.isPending ? 'animate-spin' : ''}`}
                      />
                      {scope === 'all' ? 'Full Post' : scope}
                    </button>
                  ))}
                  <button
                    type="button"
                    disabled={variantsMutation.isPending}
                    onClick={() => variantsMutation.mutate()}
                    className="inline-flex items-center gap-1 rounded-md border border-indigo-300 bg-indigo-50 px-2.5 py-1 text-xs font-medium text-indigo-700 hover:bg-indigo-100 disabled:opacity-50 dark:border-indigo-800 dark:bg-indigo-950/60 dark:text-indigo-300"
                  >
                    <Layers className="h-3 w-3" />
                    {variantsMutation.isPending ? 'Generating A/B...' : 'A/B Variants (3)'}
                  </button>
                </div>

                {variants.length > 0 && (
                  <div className="mt-3 space-y-2 border-t border-slate-200 pt-3 dark:border-slate-800">
                    <p className="text-xs font-semibold text-slate-700 dark:text-slate-300">
                      Choose a Caption Variant ({activePlatform})
                    </p>
                    <div className="grid grid-cols-1 gap-2">
                      {variants.map((v, idx) => (
                        <div
                          key={`${v.angle}-${idx}`}
                          className="rounded-md border border-slate-200 bg-white p-3 text-xs dark:border-slate-700 dark:bg-slate-900"
                        >
                          <div className="flex items-center justify-between gap-2">
                            <span className="font-semibold text-indigo-700 dark:text-indigo-400">
                              Option {idx + 1}: {v.angle}
                            </span>
                            <div className="flex items-center gap-2">
                              {v.validationResult.blocked ? (
                                <span className="rounded bg-rose-100 px-1.5 py-0.5 text-[10px] font-medium text-rose-700 dark:bg-rose-950 dark:text-rose-300">
                                  Blocked Claim
                                </span>
                              ) : (
                                <span className="rounded bg-emerald-100 px-1.5 py-0.5 text-[10px] font-medium text-emerald-700 dark:bg-emerald-950 dark:text-emerald-300">
                                  Compliant
                                </span>
                              )}
                              <button
                                type="button"
                                onClick={() => applyVariant(v)}
                                className="rounded bg-indigo-600 px-2 py-0.5 text-[11px] font-medium text-white hover:bg-indigo-700"
                              >
                                Use Variant
                              </button>
                            </div>
                          </div>
                          <p className="mt-1.5 whitespace-pre-wrap text-slate-700 dark:text-slate-300">
                            {v.caption}
                          </p>
                          <p className="mt-1 font-medium text-slate-500">CTA: {v.cta}</p>
                        </div>
                      ))}
                    </div>
                  </div>
                )}
              </div>

              {/* Actions */}
              <div className="flex flex-wrap items-center justify-between gap-2 border-t border-slate-200 pt-3 dark:border-slate-800">
                <span className="text-xs text-slate-500 dark:text-slate-400">
                  {activeVersion
                    ? `Version ${activeVersion.versionNo} · ${activeVersion.source}${
                        activeVersion.model ? ` (${activeVersion.model})` : ''
                      }`
                    : ''}
                </span>
                <div className="flex flex-wrap gap-2">
                  <button
                    type="button"
                    disabled={saveEditMutation.isPending}
                    onClick={() => saveEditMutation.mutate()}
                    className="inline-flex items-center gap-1.5 rounded-md border border-slate-300 bg-white px-3 py-1.5 text-xs font-medium text-slate-700 hover:bg-slate-50 disabled:opacity-50 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-200 dark:hover:bg-slate-800"
                  >
                    <Save className="h-3.5 w-3.5" />
                    Save Draft & Re-validate
                  </button>
                  {post.status === 'DRAFT' || post.status === 'REJECTED' ? (
                    <button
                      type="button"
                      disabled={submitMutation.isPending}
                      onClick={() => submitMutation.mutate()}
                      className="inline-flex items-center gap-1.5 rounded-md bg-indigo-600 px-3.5 py-1.5 text-xs font-medium text-white hover:bg-indigo-700 disabled:opacity-50"
                    >
                      <Send className="h-3.5 w-3.5" />
                      Submit for Approval
                    </button>
                  ) : (
                    <Link
                      to={`/posts/${post.id}`}
                      className="inline-flex items-center gap-1.5 rounded-md bg-emerald-600 px-3.5 py-1.5 text-xs font-medium text-white hover:bg-emerald-700"
                    >
                      <CheckCircle2 className="h-3.5 w-3.5" />
                      Review & Publish
                    </Link>
                  )}
                </div>
              </div>
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
