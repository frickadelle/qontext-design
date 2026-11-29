import { useState } from 'react';
import { Check, Loader2, Pencil, Plus, X } from 'lucide-react';
import type { ToneOfVoicePatch } from '../../lib/brandApi';
import type { BrandSystemProfile, BrandVoiceAxis } from '../../types/brandSystem';

interface ToneOfVoiceShowcaseProps {
  profile: BrandSystemProfile;
  onUpdateAxis?: (axisId: string, value: number) => void;
  onUpdateTone?: (patch: ToneOfVoicePatch) => void;
}

const DEFAULT_AXES: BrandVoiceAxis[] = [
  { id: 'formality', left: 'Formal', right: 'Casual', value: 3 },
  { id: 'seriousness', left: 'Serious', right: 'Playful', value: 2 },
  { id: 'directness', left: 'Reserved', right: 'Bold', value: 4 },
  { id: 'warmth', left: 'Technical', right: 'Warm', value: 3 },
];

export function ToneOfVoiceShowcase({
  profile,
  onUpdateAxis,
  onUpdateTone,
}: ToneOfVoiceShowcaseProps) {
  const { intent, tagline } = profile.master;
  const isUpdating = intent.toneStatus === 'extracting';
  const signals = intent.signals;
  const voiceRules = intent.voiceRules.filter(Boolean);
  const avoidList = (signals?.avoid ?? []).filter(Boolean);
  const ctaVerbs = (signals?.ctaVerbs ?? []).filter(Boolean);
  const axes = (signals?.axes && signals.axes.length > 0 ? signals.axes : DEFAULT_AXES).slice(0, 4);
  const examples = (signals?.examples ?? []).slice(0, 2);
  const canEdit = Boolean(onUpdateTone);

  // Value proposition inline edit
  const [editingTagline, setEditingTagline] = useState(false);
  const [taglineDraft, setTaglineDraft] = useState('');

  // Address / Headings inline edit
  const [editingMeta, setEditingMeta] = useState<'pronoun' | 'headingCase' | null>(null);
  const [metaDraft, setMetaDraft] = useState('');

  // CTA tags state
  const [addingCta, setAddingCta] = useState(false);
  const [ctaDraft, setCtaDraft] = useState('');
  const [editingCtaIdx, setEditingCtaIdx] = useState<number | null>(null);
  const [editingCtaDraft, setEditingCtaDraft] = useState('');

  // Do's & Don'ts state
  const [addingList, setAddingList] = useState<'do' | 'dont' | null>(null);
  const [listDraft, setListDraft] = useState('');
  const [editingRule, setEditingRule] = useState<{ kind: 'do' | 'dont'; index: number } | null>(null);
  const [ruleDraft, setRuleDraft] = useState('');

  const handleAxisChange = (axisId: string, nextValue: number) => {
    const clamped = Math.max(1, Math.min(5, Math.round(nextValue)));
    if (onUpdateTone) {
      const nextAxes = axes.map((ax) => (ax.id === axisId ? { ...ax, value: clamped } : ax));
      onUpdateTone({ axes: nextAxes });
    } else {
      onUpdateAxis?.(axisId, clamped);
    }
  };

  const commitTagline = () => {
    const cleaned = taglineDraft.replace(/\s+/g, ' ').trim();
    if (cleaned && cleaned !== tagline) {
      onUpdateTone?.({ tagline: cleaned });
    }
    setEditingTagline(false);
  };

  const commitMeta = (field: 'pronoun' | 'headingCase') => {
    const cleaned = metaDraft.replace(/\s+/g, ' ').trim();
    const current = field === 'pronoun' ? signals?.pronoun || 'You-focused' : signals?.headingCase || 'Sentence case';
    if (cleaned && cleaned !== current) {
      onUpdateTone?.({ [field]: cleaned });
    }
    setEditingMeta(null);
  };

  const commitAddCta = () => {
    const cleaned = ctaDraft.replace(/\s+/g, ' ').trim();
    if (cleaned && !ctaVerbs.some((v) => v.toLowerCase() === cleaned.toLowerCase())) {
      onUpdateTone?.({ ctaVerbs: [...ctaVerbs, cleaned] });
    }
    setCtaDraft('');
    setAddingCta(false);
  };

  const commitEditCta = (idx: number) => {
    const cleaned = editingCtaDraft.replace(/\s+/g, ' ').trim();
    if (cleaned && cleaned !== ctaVerbs[idx]) {
      const next = ctaVerbs.map((v, i) => (i === idx ? cleaned : v));
      onUpdateTone?.({ ctaVerbs: next });
    }
    setEditingCtaIdx(null);
  };

  const removeCta = (idx: number) => {
    onUpdateTone?.({ ctaVerbs: ctaVerbs.filter((_, i) => i !== idx) });
  };

  const commitAddRule = (kind: 'do' | 'dont') => {
    const cleaned = listDraft.replace(/\s+/g, ' ').trim();
    if (cleaned) {
      if (kind === 'do') {
        if (!voiceRules.some((r) => r.toLowerCase() === cleaned.toLowerCase())) {
          onUpdateTone?.({ voiceRules: [...voiceRules, cleaned] });
        }
      } else if (!avoidList.some((r) => r.toLowerCase() === cleaned.toLowerCase())) {
        onUpdateTone?.({ avoid: [...avoidList, cleaned] });
      }
    }
    setListDraft('');
    setAddingList(null);
  };

  const commitEditRule = (kind: 'do' | 'dont', idx: number) => {
    const cleaned = ruleDraft.replace(/\s+/g, ' ').trim();
    const list = kind === 'do' ? voiceRules : avoidList;
    if (cleaned && cleaned !== list[idx]) {
      const next = list.map((item, i) => (i === idx ? cleaned : item));
      onUpdateTone?.(kind === 'do' ? { voiceRules: next } : { avoid: next });
    }
    setEditingRule(null);
  };

  const removeRule = (kind: 'do' | 'dont', idx: number) => {
    if (kind === 'do') {
      onUpdateTone?.({ voiceRules: voiceRules.filter((_, i) => i !== idx) });
    } else {
      onUpdateTone?.({ avoid: avoidList.filter((_, i) => i !== idx) });
    }
  };

  return (
    <section
      id="tone"
      aria-labelledby="tone-heading"
      aria-busy={isUpdating}
      className="rounded-[12px] bg-[var(--card)] border border-[var(--border)] p-5 space-y-5"
    >
      <div className="flex items-center justify-between gap-2">
        <h2
          id="tone-heading"
          className="text-[14px] leading-[20px] font-medium text-[var(--foreground)]"
        >
          Tone of voice
        </h2>
        {isUpdating && (
          <Loader2
            className="w-3.5 h-3.5 animate-spin text-[var(--muted-foreground)]"
            strokeWidth={1.75}
            aria-label="Updating tone of voice"
          />
        )}
      </div>

      <div
        className={`space-y-5 transition-opacity duration-200 ${
          isUpdating ? 'opacity-50 pointer-events-none select-none' : 'opacity-100'
        }`}
      >
        {/* Value proposition */}
        <div className="rounded-[8px] bg-[var(--background)] border border-[var(--border)] px-3.5 py-2.5 space-y-1">
          <div className="flex items-center justify-between gap-2">
            <span className="text-[11px] text-[var(--muted-foreground)]">Value proposition</span>
            {canEdit && (
              <button
                type="button"
                title={editingTagline ? 'Save value proposition' : 'Edit value proposition'}
                onMouseDown={(e) => {
                  if (editingTagline) e.preventDefault();
                }}
                onClick={() => {
                  if (editingTagline) {
                    commitTagline();
                  } else {
                    setTaglineDraft(tagline || '');
                    setEditingTagline(true);
                  }
                }}
                className="w-5 h-5 rounded-[4px] flex items-center justify-center text-[var(--muted-foreground)] hover:text-[var(--foreground)] hover:bg-[var(--secondary)] transition-colors cursor-pointer"
              >
                {editingTagline ? (
                  <Check className="w-3 h-3" strokeWidth={1.75} />
                ) : (
                  <Pencil className="w-3 h-3" strokeWidth={1.5} />
                )}
              </button>
            )}
          </div>
          {editingTagline ? (
            <input
              type="text"
              value={taglineDraft}
              onChange={(e) => setTaglineDraft(e.target.value)}
              onBlur={commitTagline}
              onKeyDown={(e) => {
                if (e.key === 'Enter') {
                  e.preventDefault();
                  commitTagline();
                } else if (e.key === 'Escape') {
                  setEditingTagline(false);
                }
              }}
              aria-label="Value proposition"
              placeholder="One-line value proposition…"
              className="w-full h-7 px-2 rounded-[5px] bg-[var(--card)] border border-[var(--input)] focus:border-[var(--foreground)] text-[13px] text-[var(--foreground)] outline-none transition-colors"
              autoFocus
            />
          ) : (
            <button
              type="button"
              disabled={!canEdit}
              onClick={() => {
                if (!canEdit) return;
                setTaglineDraft(tagline || '');
                setEditingTagline(true);
              }}
              className={`w-full text-left text-[13px] leading-[19px] font-medium text-[var(--foreground)] ${
                canEdit ? 'hover:text-[var(--foreground)]/80 cursor-pointer' : 'cursor-default'
              }`}
            >
              {tagline || 'Add a concise value proposition'}
            </button>
          )}
        </div>

        {/* Core signals: Address, Headings, and Call to Actions (tag-array) */}
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
          {([
            {
              key: 'pronoun' as const,
              label: 'Address',
              value: signals?.pronoun || 'You-focused',
            },
            {
              key: 'headingCase' as const,
              label: 'Headings',
              value: signals?.headingCase || 'Sentence case',
            },
          ]).map((item) => {
            const isEditing = editingMeta === item.key;
            return (
              <div
                key={item.key}
                className="rounded-[8px] bg-[var(--background)] border border-[var(--border)] px-3.5 py-2.5 space-y-1"
              >
                <div className="flex items-center justify-between gap-2">
                  <span className="text-[11px] text-[var(--muted-foreground)]">{item.label}</span>
                  {canEdit && (
                    <button
                      type="button"
                      title={isEditing ? `Save ${item.label.toLowerCase()}` : `Edit ${item.label.toLowerCase()}`}
                      onMouseDown={(e) => {
                        if (isEditing) e.preventDefault();
                      }}
                      onClick={() => {
                        if (isEditing) {
                          commitMeta(item.key);
                        } else {
                          setMetaDraft(item.value);
                          setEditingMeta(item.key);
                        }
                      }}
                      className="w-5 h-5 rounded-[4px] flex items-center justify-center text-[var(--muted-foreground)] hover:text-[var(--foreground)] hover:bg-[var(--secondary)] transition-colors cursor-pointer"
                    >
                      {isEditing ? (
                        <Check className="w-3 h-3" strokeWidth={1.75} />
                      ) : (
                        <Pencil className="w-3 h-3" strokeWidth={1.5} />
                      )}
                    </button>
                  )}
                </div>
                {isEditing ? (
                  <input
                    type="text"
                    value={metaDraft}
                    onChange={(e) => setMetaDraft(e.target.value)}
                    onBlur={() => commitMeta(item.key)}
                    onKeyDown={(e) => {
                      if (e.key === 'Enter') {
                        e.preventDefault();
                        commitMeta(item.key);
                      } else if (e.key === 'Escape') {
                        setEditingMeta(null);
                      }
                    }}
                    aria-label={item.label}
                    className="w-full h-6 px-2 rounded-[5px] bg-[var(--card)] border border-[var(--input)] focus:border-[var(--foreground)] text-[12.5px] text-[var(--foreground)] outline-none transition-colors"
                    autoFocus
                  />
                ) : (
                  <div className="text-[13px] font-medium text-[var(--foreground)] truncate">
                    {item.value}
                  </div>
                )}
              </div>
            );
          })}
        </div>

        {/* Call to Actions — tag-array UI matching asset tagging pattern */}
        <div className="rounded-[8px] bg-[var(--background)] border border-[var(--border)] px-3.5 py-2.5 space-y-2">
          <div className="text-[11px] text-[var(--muted-foreground)]">Call to actions</div>
          <div className="flex flex-wrap items-center gap-1.5">
            {ctaVerbs.map((cta, idx) =>
              editingCtaIdx === idx ? (
                <input
                  key={`${cta}-${idx}`}
                  type="text"
                  value={editingCtaDraft}
                  onChange={(e) => setEditingCtaDraft(e.target.value)}
                  onBlur={() => commitEditCta(idx)}
                  onKeyDown={(e) => {
                    if (e.key === 'Enter') {
                      e.preventDefault();
                      commitEditCta(idx);
                    } else if (e.key === 'Escape') {
                      setEditingCtaIdx(null);
                    }
                  }}
                  aria-label="Edit CTA label"
                  className="w-28 h-6 px-2 rounded-[5px] bg-[var(--card)] border border-[var(--input)] focus:border-[var(--foreground)] text-[11px] text-[var(--foreground)] outline-none transition-colors"
                  autoFocus
                />
              ) : (
                <span
                  key={`${cta}-${idx}`}
                  className="inline-flex items-center gap-1 h-6 pl-2 pr-1 rounded-[5px] border bg-[var(--card)] border-[var(--border)] text-[11px] font-medium text-[var(--foreground)]"
                >
                  <button
                    type="button"
                    disabled={!canEdit}
                    onClick={() => {
                      if (!canEdit) return;
                      setEditingCtaIdx(idx);
                      setEditingCtaDraft(cta);
                    }}
                    className={canEdit ? 'cursor-pointer hover:underline' : 'cursor-default'}
                    title={canEdit ? 'Click to edit' : undefined}
                  >
                    {cta}
                  </button>
                  {canEdit && (
                    <button
                      type="button"
                      aria-label={`Remove ${cta} CTA`}
                      onClick={() => removeCta(idx)}
                      className="w-4 h-4 rounded-[3px] flex items-center justify-center text-[var(--muted-foreground)] hover:text-[var(--foreground)] hover:bg-[var(--secondary)] cursor-pointer"
                    >
                      <X className="w-2.5 h-2.5" strokeWidth={2} />
                    </button>
                  )}
                </span>
              )
            )}

            {canEdit &&
              (addingCta ? (
                <input
                  type="text"
                  value={ctaDraft}
                  onChange={(e) => setCtaDraft(e.target.value)}
                  onBlur={commitAddCta}
                  onKeyDown={(e) => {
                    if (e.key === 'Enter') {
                      e.preventDefault();
                      commitAddCta();
                    } else if (e.key === 'Escape') {
                      setCtaDraft('');
                      setAddingCta(false);
                    }
                  }}
                  placeholder="Add CTA…"
                  aria-label="New CTA label"
                  className="w-28 h-6 px-2 rounded-[5px] bg-[var(--card)] border border-[var(--input)] focus:border-[var(--foreground)] text-[11px] text-[var(--foreground)] placeholder:text-[var(--muted-foreground)] outline-none transition-colors"
                  autoFocus
                />
              ) : (
                <button
                  type="button"
                  onClick={() => {
                    setAddingCta(true);
                    setCtaDraft('');
                  }}
                  className="inline-flex items-center gap-1 h-6 px-2 rounded-[5px] border border-dashed border-[var(--border)] hover:border-[var(--input)] text-[11px] text-[var(--muted-foreground)] hover:text-[var(--foreground)] transition-colors cursor-pointer"
                >
                  <Plus className="w-2.5 h-2.5" strokeWidth={2} />
                  <span>CTA</span>
                </button>
              ))}
          </div>
        </div>

        {/* Interactive voice spectrum sliders */}
        {axes.length > 0 && (
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            {axes.map((axis) => {
              const clamped = Math.max(1, Math.min(5, Math.round(axis.value)));
              const pct = ((clamped - 1) / 4) * 100;
              const interactive = Boolean(onUpdateTone || onUpdateAxis);
              return (
                <div
                  key={axis.id}
                  className="rounded-[8px] bg-[var(--background)] border border-[var(--border)] px-3.5 py-2.5 space-y-2.5"
                >
                  <div className="flex items-center justify-between text-[12px]">
                    <span
                      className={
                        clamped <= 2
                          ? 'font-medium text-[var(--foreground)]'
                          : 'text-[var(--muted-foreground)]'
                      }
                    >
                      {axis.left}
                    </span>
                    <span
                      className={
                        clamped >= 4
                          ? 'font-medium text-[var(--foreground)]'
                          : 'text-[var(--muted-foreground)]'
                      }
                    >
                      {axis.right}
                    </span>
                  </div>

                  <div className="relative h-5 flex items-center">
                    {/* Track */}
                    <div className="w-full h-[3px] rounded-full bg-[var(--border)]" />
                    {/* Clickable step markers */}
                    <div className="absolute inset-0 flex items-center justify-between pointer-events-none">
                      {[1, 2, 3, 4, 5].map((step) => {
                        const isActive = step === clamped;
                        return (
                          <button
                            key={step}
                            type="button"
                            disabled={!interactive}
                            onClick={() => handleAxisChange(axis.id, step)}
                            aria-label={`${axis.left} to ${axis.right}: ${step} of 5`}
                            className={`pointer-events-auto rounded-full transition-all ${
                              interactive ? 'cursor-pointer' : 'cursor-default'
                            } ${
                              isActive
                                ? 'w-3.5 h-3.5 bg-[var(--foreground)] ring-2 ring-[var(--background)]'
                                : 'w-2 h-2 bg-[var(--muted-foreground)]/40 hover:bg-[var(--foreground)]/60'
                            }`}
                          />
                        );
                      })}
                    </div>
                    {/* Accessible draggable range slider */}
                    <input
                      type="range"
                      min={1}
                      max={5}
                      step={1}
                      value={clamped}
                      disabled={!interactive}
                      onChange={(e) => handleAxisChange(axis.id, Number(e.target.value))}
                      aria-label={`${axis.left} to ${axis.right}`}
                      aria-valuetext={`${clamped} of 5 (${axis.left} to ${axis.right})`}
                      style={{ left: 0, width: '100%' }}
                      className={`absolute inset-0 opacity-0 z-10 ${
                        interactive ? 'cursor-ew-resize' : 'cursor-default'
                      }`}
                    />
                    {/* Active thumb indicator synced with range position */}
                    <span
                      aria-hidden="true"
                      style={{ left: `${pct}%` }}
                      className="pointer-events-none absolute -translate-x-1/2 w-3.5 h-3.5 rounded-full bg-[var(--foreground)] ring-2 ring-[var(--background)] transition-[left] duration-150"
                    />
                  </div>
                </div>
              );
            })}
          </div>
        )}

        {/* Do's & Don'ts — compact editable chips */}
        <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
          {([
            { kind: 'do' as const, label: 'Do', items: voiceRules, emptyText: 'Add a voice rule' },
            { kind: 'dont' as const, label: "Don't", items: avoidList, emptyText: 'Add something to avoid' },
          ]).map((group) => (
            <div
              key={group.kind}
              className="rounded-[8px] bg-[var(--background)] border border-[var(--border)] px-3.5 py-3 space-y-2"
            >
              <div className="text-[11px] text-[var(--muted-foreground)]">{group.label}</div>
              <div className="flex flex-wrap items-center gap-1.5">
                {group.items.map((item, idx) => {
                  const isEditingThis =
                    editingRule?.kind === group.kind && editingRule.index === idx;
                  return isEditingThis ? (
                    <input
                      key={`${group.kind}-${idx}`}
                      type="text"
                      value={ruleDraft}
                      onChange={(e) => setRuleDraft(e.target.value)}
                      onBlur={() => commitEditRule(group.kind, idx)}
                      onKeyDown={(e) => {
                        if (e.key === 'Enter') {
                          e.preventDefault();
                          commitEditRule(group.kind, idx);
                        } else if (e.key === 'Escape') {
                          setEditingRule(null);
                        }
                      }}
                      aria-label={`Edit ${group.label} rule`}
                      className="w-full h-7 px-2 rounded-[5px] bg-[var(--card)] border border-[var(--input)] focus:border-[var(--foreground)] text-[12px] text-[var(--foreground)] outline-none transition-colors"
                      autoFocus
                    />
                  ) : (
                    <span
                      key={`${group.kind}-${idx}-${item}`}
                      className={`inline-flex items-center gap-1 max-w-full min-h-6 py-0.5 pl-2 pr-1 rounded-[5px] border text-[11.5px] leading-[16px] ${
                        group.kind === 'do'
                          ? 'bg-[var(--card)] border-[var(--border)] text-[var(--foreground)]'
                          : 'bg-[var(--card)] border-[var(--border)] text-[var(--muted-foreground)]'
                      }`}
                    >
                      <button
                        type="button"
                        disabled={!canEdit}
                        onClick={() => {
                          if (!canEdit) return;
                          setEditingRule({ kind: group.kind, index: idx });
                          setRuleDraft(item);
                        }}
                        className={`text-left break-words ${
                          canEdit ? 'cursor-pointer hover:text-[var(--foreground)]' : 'cursor-default'
                        }`}
                        title={canEdit ? 'Click to edit' : undefined}
                      >
                        {item}
                      </button>
                      {canEdit && (
                        <button
                          type="button"
                          aria-label={`Remove ${item}`}
                          onClick={() => removeRule(group.kind, idx)}
                          className="w-4 h-4 shrink-0 rounded-[3px] flex items-center justify-center text-[var(--muted-foreground)] hover:text-[var(--foreground)] hover:bg-[var(--secondary)] cursor-pointer"
                        >
                          <X className="w-2.5 h-2.5" strokeWidth={2} />
                        </button>
                      )}
                    </span>
                  );
                })}

                {canEdit &&
                  (addingList === group.kind ? (
                    <input
                      type="text"
                      value={listDraft}
                      onChange={(e) => setListDraft(e.target.value)}
                      onBlur={() => commitAddRule(group.kind)}
                      onKeyDown={(e) => {
                        if (e.key === 'Enter') {
                          e.preventDefault();
                          commitAddRule(group.kind);
                        } else if (e.key === 'Escape') {
                          setListDraft('');
                          setAddingList(null);
                        }
                      }}
                      placeholder={`${group.emptyText}…`}
                      aria-label={group.emptyText}
                      className="w-full h-7 px-2 rounded-[5px] bg-[var(--card)] border border-[var(--input)] focus:border-[var(--foreground)] text-[12px] text-[var(--foreground)] placeholder:text-[var(--muted-foreground)] outline-none transition-colors"
                      autoFocus
                    />
                  ) : (
                    <button
                      type="button"
                      onClick={() => {
                        setAddingList(group.kind);
                        setListDraft('');
                      }}
                      className="inline-flex items-center gap-1 h-6 px-2 rounded-[5px] border border-dashed border-[var(--border)] hover:border-[var(--input)] text-[11px] text-[var(--muted-foreground)] hover:text-[var(--foreground)] transition-colors cursor-pointer"
                    >
                      <Plus className="w-2.5 h-2.5" strokeWidth={2} />
                      <span>Add</span>
                    </button>
                  ))}
              </div>
            </div>
          ))}
        </div>

        {/* Concise Say / Avoid copy pairs */}
        {examples.length > 0 && (
          <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
            {examples.map((ex) => (
              <div
                key={`${ex.context}-${ex.say}`}
                className="rounded-[8px] bg-[var(--background)] border border-[var(--border)] px-3.5 py-2.5 space-y-1"
              >
                <div className="text-[11px] text-[var(--muted-foreground)]">{ex.context}</div>
                <div className="text-[12.5px] text-[var(--foreground)] leading-[18px]">
                  &ldquo;{ex.say}&rdquo;
                </div>
                <div className="text-[12px] text-[var(--muted-foreground)] line-through leading-[17px]">
                  &ldquo;{ex.avoid}&rdquo;
                </div>
              </div>
            ))}
          </div>
        )}
      </div>
    </section>
  );
}
