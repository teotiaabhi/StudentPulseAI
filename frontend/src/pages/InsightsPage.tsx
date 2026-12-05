import React, { useCallback, useEffect, useState } from 'react';
import { BrainCircuit, Check, CheckCircle2, Circle, Clock, Pencil, Plus, RefreshCw, Sparkles, Trash2, X } from 'lucide-react';
import { Badge, Button, Card, EmptyState, Modal, Skeleton } from '@/components/ui/Primitives';
import { useApp } from '@/context/AppContext';
import { api } from '@/services/api';
import type { AIStatusPayload, ActionItem, InsightItem } from '@/types';

function sourceModeDisplay(
  mode: string,
  operatingMode?: string
): { label: string; variant: 'emerald' | 'amber' | 'neutral' | 'violet' } {
  if (mode === 'demo') return { label: 'Demo / Sample Data', variant: 'neutral' };
  if (mode === 'ai-groq') return { label: 'Live Groq AI (Grounded)', variant: 'emerald' };
  if (mode === 'ai-gemini') return { label: 'Gemini AI (Grounded)', variant: 'emerald' };
  if (mode === 'ai-huggingface') return { label: 'Hugging Face AI', variant: 'emerald' };
  if (mode === 'deterministic-fallback') return { label: 'Deterministic Fallback', variant: 'amber' };
  if (mode === 'insufficient-data') return { label: 'Insufficient Data', variant: 'neutral' };
  if (mode === 'deterministic-engine' && operatingMode === 'provider-unavailable') {
    return { label: 'Provider unavailable · deterministic engine active', variant: 'amber' };
  }
  if (mode === 'deterministic-engine' && operatingMode === 'provider-unverified') {
    return { label: 'Deterministic Engine (AI disabled in privacy settings)', variant: 'violet' };
  }
  return { label: 'Deterministic Engine (AI Unconfigured)', variant: 'violet' };
}

export default function InsightsPage() {
  const { dataMode, toast } = useApp();
  const [loading, setLoading] = useState(true);
  const [regenerating, setRegenerating] = useState(false);
  const [targetRole, setTargetRole] = useState('');
  const [readinessScore, setReadinessScore] = useState<number | null>(null);
  const [coveragePercent, setCoveragePercent] = useState(0);
  const [sourceMode, setSourceMode] = useState('deterministic-engine');
  const [aiNotice, setAiNotice] = useState('');
  const [aiStatus, setAiStatus] = useState<AIStatusPayload | null>(null);
  const [insights, setInsights] = useState<InsightItem[]>([]);
  const [dismissedIds, setDismissedIds] = useState<string[]>([]);
  const [acceptedIds, setAcceptedIds] = useState<string[]>([]);
  const [actions, setActions] = useState<ActionItem[]>([]);

  const [modalOpen, setModalOpen] = useState(false);
  const [editingActionId, setEditingActionId] = useState<number | null>(null);
  const [title, setTitle] = useState('');
  const [priority, setPriority] = useState('High');
  const [estimatedTime, setEstimatedTime] = useState('2 hours');
  const [whyItMatters, setWhyItMatters] = useState('');
  const [expectedBenefit, setExpectedBenefit] = useState('');

  const applyPayload = (res: Awaited<ReturnType<typeof api.getInsights>>) => {
    setTargetRole(res.target_role);
    setReadinessScore(res.readiness_score);
    setCoveragePercent(res.coverage_percent);
    setSourceMode(res.source_mode);
    setAiNotice(res.ai_notice || '');
    setAiStatus(res.ai_status);
    setInsights(res.insights);
    setActions(res.action_items);
  };

  const loadData = useCallback(async () => {
    try {
      const res = await api.getInsights();
      applyPayload(res);
    } catch {
      toast('Failed to load insights', 'error');
    } finally {
      setLoading(false);
    }
  }, [toast]);

  useEffect(() => {
    loadData();
  }, [dataMode, loadData]);

  const handleRegenerate = async () => {
    setRegenerating(true);
    try {
      const res = await api.generateInsights();
      applyPayload(res);
      setDismissedIds([]);
      toast(dataMode === 'demo'
        ? 'Demo recommendations refreshed; no AI request was made.'
        : `Insights refreshed (${sourceModeDisplay(res.source_mode).label})`, 'info');
    } catch {
      toast('Could not refresh insights', 'error');
    } finally {
      setRegenerating(false);
    }
  };

  const handleAcceptRecommendation = async (ins: InsightItem) => {
    try {
      await api.createAction({
        title: ins.recommended_action.slice(0, 240),
        category: ins.type || 'AI Recommendation',
        priority: ins.priority || 'Medium',
        estimated_time: '2 hours',
        why_it_matters: ins.insight,
        expected_benefit: ins.expected_outcome,
        source_evidence: ins.source_evidence,
        due_label: 'This week',
      });
      setAcceptedIds((prev) => [...prev, ins.id]);
      toast('Recommendation added to your Action Plan', 'success');
      await loadData();
    } catch {
      toast('Could not convert recommendation to action item', 'error');
    }
  };

  const handleDismissRecommendation = (id: string) => {
    setDismissedIds((prev) => [...prev, id]);
    toast('Recommendation dismissed for this view', 'info');
  };

  const handleToggle = async (item: ActionItem) => {
    try {
      await api.toggleAction(item.id, !item.completed);
      setActions((prev) =>
        prev.map((a) =>
          a.id === item.id ? { ...a, completed: !item.completed, due_label: !item.completed ? 'Completed' : 'Active' } : a
        )
      );
      toast(!item.completed ? 'Action completed!' : 'Action reopened', 'success');
    } catch {
      toast('Could not update status', 'error');
    }
  };

  const openCreate = () => {
    setEditingActionId(null);
    setTitle('');
    setPriority('High');
    setEstimatedTime('2 hours');
    setWhyItMatters('');
    setExpectedBenefit('');
    setModalOpen(true);
  };

  const openEdit = (item: ActionItem, e: React.MouseEvent) => {
    e.stopPropagation();
    setEditingActionId(item.id);
    setTitle(item.title);
    setPriority(item.priority);
    setEstimatedTime(item.estimated_time);
    setWhyItMatters(item.why_it_matters);
    setExpectedBenefit(item.expected_benefit);
    setModalOpen(true);
  };

  const handleDelete = async (item: ActionItem, e: React.MouseEvent) => {
    e.stopPropagation();
    if (!window.confirm(`Delete action item "${item.title}"?`)) return;
    try {
      await api.deleteAction(item.id);
      toast('Action item deleted', 'info');
      await loadData();
    } catch {
      toast('Failed to delete action item', 'error');
    }
  };

  const handleSaveAction = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!title.trim()) return;
    try {
      if (editingActionId) {
        await api.updateAction(editingActionId, {
          title: title.trim(),
          priority,
          estimated_time: estimatedTime,
          why_it_matters: whyItMatters,
          expected_benefit: expectedBenefit,
        });
        toast('Action item updated', 'success');
      } else {
        await api.createAction({
          title: title.trim(),
          category: 'Custom Goal',
          priority,
          estimated_time: estimatedTime,
          why_it_matters: whyItMatters || 'Aligned with target career roadmap.',
          expected_benefit: expectedBenefit || 'Builds verifiable readiness evidence.',
          source_evidence: 'Student-defined goal',
          due_label: 'This week',
        });
        toast('Action item added to plan', 'success');
      }
      setModalOpen(false);
      await loadData();
    } catch {
      toast('Failed to save action item', 'error');
    }
  };

  if (loading) {
    return (
      <div className="space-y-5">
        <Skeleton className="h-28 w-full" />
        <Skeleton className="h-64 w-full" />
      </div>
    );
  }

  const operatingMode = aiStatus?.operating_mode || (aiStatus?.configured ? 'provider-unverified' : 'provider-unavailable');
  const modeBadge = sourceModeDisplay(sourceMode, operatingMode);
  const visibleInsights = insights.filter((i) => !dismissedIds.includes(i.id));

  return (
    <div className="space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div>
          <h1 className="font-display text-2xl font-bold text-slate-900">AI Insights & Action Plans</h1>
          <p className="text-sm text-slate-500 mt-0.5">
            {dataMode === 'demo'
              ? 'Fictional example recommendations; no live student data or AI generation is used.'
              : 'AI recommendations are grounded in your verified records; deterministic scores remain authoritative.'}
          </p>
        </div>
        <div className="flex flex-wrap gap-2">
          <Button variant="outline" onClick={handleRegenerate} disabled={regenerating}>
            <RefreshCw className={`h-4 w-4 ${regenerating ? 'animate-spin' : ''}`} />
            {regenerating ? 'Analyzing...' : 'Refresh Insights'}
          </Button>
          <Button onClick={openCreate}>
            <Plus className="h-4 w-4" /> Add Custom Action
          </Button>
        </div>
      </div>

      <Card className="p-5 bg-[#0F172A] text-white border-slate-800 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div className="flex items-start gap-3.5">
          <div className="rounded-xl bg-indigo-500/20 border border-indigo-400/30 p-2.5 text-sky-400">
            <BrainCircuit className="h-5 w-5" />
          </div>
          <div>
            <div className="flex flex-wrap items-center gap-2">
              <span className="text-sm font-semibold">Diagnostic Scope: {targetRole}</span>
              <Badge variant={modeBadge.variant}>{modeBadge.label}</Badge>
              {aiStatus && (
                <Badge variant="dark" className="border-slate-700 text-slate-300">
                  Provider: {operatingMode === 'live-groq'
                    ? `Live Groq AI (${aiStatus.active_model || ''})`
                    : operatingMode === 'provider-unavailable'
                      ? 'Unavailable'
                      : operatingMode === 'demo'
                        ? 'Not used in Demo'
                      : operatingMode === 'provider-unverified'
                        ? `${aiStatus.active_provider} configured, not verified`
                        : 'Deterministic fallback'}
                </Badge>
              )}
            </div>
            <p className="text-xs text-slate-300 mt-1">
              Deterministic Readiness: <b className="text-white tabular-nums">{readinessScore ?? 'Insufficient data'}{readinessScore !== null ? '/100' : ''}</b> • Evidence Coverage:{' '}
              <b className="text-white tabular-nums">{coveragePercent}%</b>
            </p>
            {aiNotice && <p className="text-[11px] text-sky-300 mt-1">{aiNotice}</p>}
          </div>
        </div>
      </Card>

      <div>
        <div className="flex items-center justify-between mb-3">
          <h2 className="font-display text-base font-bold text-slate-900 flex items-center gap-2">
            <Sparkles className="h-4 w-4 text-[#7C3AED]" /> Grounded Suggestions vs. Verified Facts
          </h2>
          <span className="text-[11px] text-slate-500">Suggestions require student acceptance before entering Action Plan</span>
        </div>

        {visibleInsights.length === 0 ? (
          <EmptyState
            icon={<Sparkles className="h-5 w-5" />}
            title="No active recommendations displayed"
            description="Click Refresh Insights to generate new recommendations from your stored student records."
            action={<Button size="sm" onClick={handleRegenerate}>Refresh Insights</Button>}
          />
        ) : (
          <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
            {visibleInsights.map((ins) => {
              const isAccepted = acceptedIds.includes(ins.id);
              return (
                <Card key={ins.id} className="p-5 flex flex-col justify-between">
                  <div>
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <div className="flex items-center gap-1.5">
                        <Badge variant="indigo">{ins.type}</Badge>
                        {ins.confidence_level && (
                          <Badge variant="neutral">Confidence: {ins.confidence_level}</Badge>
                        )}
                      </div>
                      <Badge variant={ins.priority === 'High' ? 'rose' : 'amber'}>{ins.priority} Priority</Badge>
                    </div>
                    <h3 className="mt-3 font-display text-base font-bold text-slate-900">{ins.title}</h3>
                    <p className="mt-1.5 text-xs sm:text-sm text-slate-600 leading-relaxed">{ins.insight}</p>
                  </div>

                  <div className="mt-4 pt-3 border-t border-slate-100 space-y-2 text-xs">
                    <p className="text-slate-700">
                      <span className="font-semibold">Suggested Action:</span> {ins.recommended_action}
                    </p>
                    <p className="text-emerald-700">
                      <span className="font-semibold">Expected Outcome:</span> {ins.expected_outcome}
                    </p>
                    <p className="text-[11px] text-slate-400">Supporting Evidence: {ins.source_evidence}</p>

                    <div className="pt-2 flex items-center justify-end gap-2">
                      <button
                        onClick={() => handleDismissRecommendation(ins.id)}
                        className="inline-flex items-center gap-1 rounded-lg border border-slate-200 px-2.5 py-1 text-[11px] font-medium text-slate-600 hover:bg-slate-50 cursor-pointer"
                      >
                        <X className="h-3 w-3" /> Dismiss
                      </button>
                      <button
                        onClick={() => handleAcceptRecommendation(ins)}
                        disabled={isAccepted}
                        className="inline-flex items-center gap-1 rounded-lg bg-[#4338CA] px-2.5 py-1 text-[11px] font-medium text-white hover:bg-[#3730A3] disabled:opacity-50 cursor-pointer"
                      >
                        <Check className="h-3 w-3" /> {isAccepted ? 'Added to Plan' : 'Accept to Plan'}
                      </button>
                    </div>
                  </div>
                </Card>
              );
            })}
          </div>
        )}
      </div>

      <Card className="p-6">
        <h2 className="font-display text-base font-bold text-slate-900 mb-4">Personalized Improvement Plan</h2>
        {actions.length === 0 ? (
          <EmptyState
            icon={<CheckCircle2 className="h-5 w-5" />}
            title="No improvement actions yet"
            description="Accept an AI recommendation above or add a custom action task."
            action={<Button size="sm" onClick={openCreate}>Add Action</Button>}
          />
        ) : (
          <div className="space-y-3">
            {actions.map((item) => (
              <div
                key={item.id}
                onClick={() => handleToggle(item)}
                className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 rounded-xl border border-slate-200/80 bg-slate-50/50 p-4 hover:border-indigo-200 hover:bg-white cursor-pointer transition-all"
              >
                <div className="flex items-start gap-3">
                  {item.completed ? (
                    <CheckCircle2 className="h-5 w-5 text-emerald-500 shrink-0 mt-0.5" />
                  ) : (
                    <Circle className="h-5 w-5 text-slate-300 shrink-0 mt-0.5" />
                  )}
                  <div>
                    <p className={`text-sm font-semibold ${item.completed ? 'line-through text-slate-400' : 'text-slate-900'}`}>
                      {item.title}
                    </p>
                    {item.why_it_matters && <p className="text-xs text-slate-600 mt-1">{item.why_it_matters}</p>}
                    {item.expected_benefit && <p className="text-xs text-emerald-700 mt-0.5">{item.expected_benefit}</p>}
                    <p className="text-[11px] text-slate-400 mt-1">Traceable to: {item.source_evidence}</p>
                  </div>
                </div>

                <div className="flex items-center gap-2 shrink-0">
                  <Badge variant={item.completed ? 'emerald' : item.priority === 'High' ? 'rose' : 'amber'}>
                    {item.completed ? 'Completed' : item.priority}
                  </Badge>
                  <span className="inline-flex items-center gap-1 text-xs text-slate-500">
                    <Clock className="h-3.5 w-3.5" /> {item.estimated_time}
                  </span>
                  <button
                    onClick={(e) => openEdit(item, e)}
                    className="rounded-lg p-1.5 text-slate-400 hover:bg-slate-100 hover:text-slate-700 cursor-pointer"
                    aria-label="Edit action"
                  >
                    <Pencil className="h-4 w-4" />
                  </button>
                  <button
                    onClick={(e) => handleDelete(item, e)}
                    className="rounded-lg p-1.5 text-slate-400 hover:bg-rose-50 hover:text-rose-600 cursor-pointer"
                    aria-label="Delete action"
                  >
                    <Trash2 className="h-4 w-4" />
                  </button>
                </div>
              </div>
            ))}
          </div>
        )}
      </Card>

      <Modal open={modalOpen} onClose={() => setModalOpen(false)} title={editingActionId ? 'Edit Action Item' : 'Add Action Plan Item'}>
        <form onSubmit={handleSaveAction} className="space-y-4">
          <div>
            <label className="block text-xs font-semibold text-slate-700 mb-1">Action Title</label>
            <input value={title} onChange={(e) => setTitle(e.target.value)} placeholder="e.g., Complete Splunk SIEM triage lab" className="w-full rounded-xl border border-slate-200 px-3 py-2 text-sm" required />
          </div>
          <div className="grid grid-cols-2 gap-3">
            <div>
              <label className="block text-xs font-semibold text-slate-700 mb-1">Priority</label>
              <select value={priority} onChange={(e) => setPriority(e.target.value)} className="w-full rounded-xl border border-slate-200 px-3 py-2 text-sm bg-white">
                <option>High</option>
                <option>Medium</option>
                <option>Low</option>
              </select>
            </div>
            <div>
              <label className="block text-xs font-semibold text-slate-700 mb-1">Estimated Time</label>
              <input value={estimatedTime} onChange={(e) => setEstimatedTime(e.target.value)} className="w-full rounded-xl border border-slate-200 px-3 py-2 text-sm" />
            </div>
          </div>
          <div>
            <label className="block text-xs font-semibold text-slate-700 mb-1">Why It Matters</label>
            <input value={whyItMatters} onChange={(e) => setWhyItMatters(e.target.value)} className="w-full rounded-xl border border-slate-200 px-3 py-2 text-sm" />
          </div>
          <div>
            <label className="block text-xs font-semibold text-slate-700 mb-1">Expected Benefit</label>
            <input value={expectedBenefit} onChange={(e) => setExpectedBenefit(e.target.value)} className="w-full rounded-xl border border-slate-200 px-3 py-2 text-sm" />
          </div>
          <div className="flex justify-end gap-2">
            <Button type="button" variant="outline" onClick={() => setModalOpen(false)}>Cancel</Button>
            <Button type="submit">{editingActionId ? 'Update Action' : 'Add Action'}</Button>
          </div>
        </form>
      </Modal>
    </div>
  );
}
