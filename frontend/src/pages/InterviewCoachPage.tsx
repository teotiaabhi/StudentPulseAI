import React, { useCallback, useEffect, useState } from 'react';
import { Bar, BarChart, CartesianGrid, ResponsiveContainer, Tooltip, XAxis, YAxis } from 'recharts';
import { CheckCircle2, Info, MessageSquareCode, RefreshCw, Send, Sparkles, Trash2 } from 'lucide-react';
import { Badge, Button, Card, EmptyState, Modal, ProgressBar, Skeleton } from '@/components/ui/Primitives';
import { useApp } from '@/context/AppContext';
import { api } from '@/services/api';
import type { AIStatusPayload, InterviewFeedbackPayload, InterviewSessionItem } from '@/types';

const ROLES = ['Software Engineer', 'SOC Analyst', 'Data Analyst', 'Cloud Engineer'];
const DIFFICULTIES = ['Beginner', 'Intermediate', 'Advanced'];
const CATEGORIES = ['Technical', 'Behavioral', 'Problem Solving', 'HR', 'Communication'];

function modeLabel(mode: string): string {
  if (mode === 'demo-sample') return 'Demo / Sample Data';
  if (mode === 'ai-groq') return 'Live Groq AI';
  if (mode === 'ai-gemini') return 'Gemini AI';
  if (mode === 'ai-huggingface') return 'Hugging Face AI';
  if (mode === 'deterministic-fallback') return 'Deterministic Fallback';
  return 'Deterministic Rubric';
}

function providerStatusLabel(status: AIStatusPayload): { label: string; variant: 'emerald' | 'amber' | 'neutral' } {
  const operatingMode = status.operating_mode || (status.configured ? 'provider-unverified' : 'provider-unavailable');
  if (operatingMode === 'demo') return { label: 'Demo / Sample Data — no live AI generation', variant: 'neutral' };
  if (operatingMode.startsWith('live-')) {
    const providerName = status.active_provider === 'huggingface'
      ? 'Hugging Face'
      : status.active_provider.charAt(0).toUpperCase() + status.active_provider.slice(1);
    return { label: `Live ${providerName} AI (${status.active_model || 'active'})`, variant: 'emerald' };
  }
  if (operatingMode === 'provider-unavailable') {
    return { label: 'Provider unavailable — deterministic rubric active', variant: 'amber' };
  }
  if (operatingMode === 'deterministic-fallback') {
    return { label: 'Deterministic fallback active', variant: 'amber' };
  }
  if (operatingMode === 'provider-unverified') {
    const providerName = status.active_provider === 'huggingface'
      ? 'Hugging Face'
      : status.active_provider.charAt(0).toUpperCase() + status.active_provider.slice(1);
    return { label: `${providerName} configured — live status unverified`, variant: 'neutral' };
  }
  return { label: 'Deterministic rubric active', variant: 'neutral' };
}

export default function InterviewCoachPage() {
  const { user, dataMode, toast } = useApp();
  const [tab, setTab] = useState<'practice' | 'history'>('practice');
  const [targetRole, setTargetRole] = useState(dataMode === 'demo' ? 'Security Engineer' : user?.target_role || 'Software Engineer');
  const [difficulty, setDifficulty] = useState('Intermediate');
  const [category, setCategory] = useState('Technical');
  const [question, setQuestion] = useState('');
  const [expectedConcepts, setExpectedConcepts] = useState<string[]>([]);
  const [answer, setAnswer] = useState('');
  const [generating, setGenerating] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [submitError, setSubmitError] = useState('');
  const [aiStatus, setAiStatus] = useState<AIStatusPayload | null>(null);
  const [feedback, setFeedback] = useState<{
    relevance_score: number;
    technical_accuracy_score: number;
    clarity_score: number;
    structure_score: number;
    overall_score: number;
    matched_concepts: string[];
    areas_to_improve: string[];
    suggested_approach: string;
    evaluation_mode: string;
    ai_provider: string;
    ai_model?: string;
    feedback_payload?: InterviewFeedbackPayload;
    note: string;
  } | null>(null);

  const [sessions, setSessions] = useState<InterviewSessionItem[]>([]);
  const [loadingHistory, setLoadingHistory] = useState(true);
  const [inspectedSession, setInspectedSession] = useState<InterviewSessionItem | null>(null);

  const loadHistory = useCallback(async () => {
    try {
      const res = await api.getInterviews();
      setSessions(res.sessions);
    } catch {
      toast('Failed to load interview history', 'error');
    } finally {
      setLoadingHistory(false);
    }
  }, [toast]);

  const handleGenerateQuestion = useCallback(async (r = targetRole, d = difficulty, c = category) => {
    setGenerating(true);
    setFeedback(null);
    setSubmitError('');
    if (dataMode === 'demo') {
      setQuestion('A web application exposes an administrative API. How would you assess and reduce the risk of broken access control?');
      setExpectedConcepts(['Object-level authorization', 'Least privilege', 'Negative tests', 'Audit logging']);
      setAnswer('');
      setGenerating(false);
      return;
    }
    try {
      const res = await api.generateQuestion({ target_role: r, difficulty: d, category: c });
      setQuestion(res.question);
      setExpectedConcepts(res.expected_concepts);
      setAnswer('');
    } catch {
      toast('Could not generate interview question', 'error');
    } finally {
      setGenerating(false);
    }
  }, [category, dataMode, difficulty, targetRole, toast]);

  useEffect(() => {
    loadHistory();
    if (dataMode === 'demo') {
      setAiStatus({
        configured: false,
        active_provider: 'none',
        active_model: '',
        live_generation_succeeded: false,
        operating_mode: 'demo',
        mode_label: 'Demo / Sample Data',
        providers: {},
      });
      void handleGenerateQuestion(targetRole, difficulty, category);
      return;
    }
    void handleGenerateQuestion(targetRole, difficulty, category);
    api.getAiStatus().then(setAiStatus).catch(() => {});
  }, [category, dataMode, difficulty, handleGenerateQuestion, loadHistory, targetRole]);

  const handleSubmitAnswer = async (e: React.FormEvent) => {
    e.preventDefault();
    setSubmitError('');
    if (answer.trim().length < 10) {
      toast('Please write at least a brief structured answer before submitting.', 'info');
      return;
    }
    setSubmitting(true);
    try {
      const res = await api.submitInterview({
        target_role: targetRole,
        difficulty,
        category,
        question,
        answer: answer.trim(),
      });
      setFeedback(res);
      if (res.evaluation_mode.startsWith('ai-')) {
        setAiStatus((current) => current ? {
          ...current,
          configured: true,
          active_provider: res.ai_provider,
          active_model: res.ai_model,
          live_generation_succeeded: true,
          operating_mode: `live-${res.ai_provider}`,
          mode_label: `live-${res.ai_provider}`,
        } : current);
      } else if (res.evaluation_mode === 'deterministic-fallback') {
        setAiStatus((current) => current ? {
          ...current,
          operating_mode: 'provider-unavailable',
          mode_label: 'provider-unavailable',
        } : current);
      }
      toast(`${dataMode === 'demo' ? 'Demo practice' : 'Mock interview'} scored: ${res.overall_score}% (${modeLabel(res.evaluation_mode)})`, 'success');
      await loadHistory();
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'Failed to evaluate answer';
      setSubmitError(msg);
      toast(msg, 'error');
    } finally {
      setSubmitting(false);
    }
  };

  const handleDeleteSession = async (id: number) => {
    if (!window.confirm('Delete this interview session from your history?')) return;
    try {
      await api.deleteInterview(id);
      toast('Interview session deleted', 'info');
      if (inspectedSession?.id === id) setInspectedSession(null);
      await loadHistory();
    } catch {
      toast('Failed to delete interview session', 'error');
    }
  };

  const historyChartData = [...sessions]
    .reverse()
    .map((s, idx) => ({ name: `#${idx + 1} ${s.category.slice(0, 4)}`, score: s.overall_score }));

  const rich = feedback?.feedback_payload;
  const dims = rich?.evaluation_dimensions;
  const providerStatus = aiStatus ? providerStatusLabel(aiStatus) : null;

  return (
    <div className="space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div>
          <div className="flex flex-wrap items-center gap-2">
            <h1 className="font-display text-2xl font-bold text-slate-900">AI Interview Coach</h1>
            {aiStatus && (
              <Badge variant={providerStatus?.variant || 'neutral'}>{providerStatus?.label}</Badge>
            )}
          </div>
          <p className="text-sm text-slate-500 mt-0.5">
            Practice role-specific prompts. AI practice feedback is distinct from verified practical skills.
          </p>
        </div>
        <div className="flex rounded-xl border border-slate-200 bg-white p-1 self-start">
          <button
            onClick={() => setTab('practice')}
            className={`rounded-lg px-3.5 py-1.5 text-xs font-semibold cursor-pointer ${
              tab === 'practice' ? 'bg-[#4338CA] text-white' : 'text-slate-600 hover:text-slate-900'
            }`}
          >
            Practice Studio
          </button>
          <button
            onClick={() => setTab('history')}
            className={`rounded-lg px-3.5 py-1.5 text-xs font-semibold cursor-pointer ${
              tab === 'history' ? 'bg-[#4338CA] text-white' : 'text-slate-600 hover:text-slate-900'
            }`}
          >
            History & Analytics ({sessions.length})
          </button>
        </div>
      </div>

      {tab === 'practice' ? (
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
          <Card className="lg:col-span-7 p-6 space-y-5">
            <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1">Target Role</label>
                <select value={targetRole} onChange={(e) => setTargetRole(e.target.value)} className="w-full rounded-xl border border-slate-200 bg-white px-3 py-2 text-xs font-medium">
                  {ROLES.map((r) => (
                    <option key={r}>{r}</option>
                  ))}
                </select>
              </div>
              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1">Difficulty</label>
                <select value={difficulty} onChange={(e) => setDifficulty(e.target.value)} className="w-full rounded-xl border border-slate-200 bg-white px-3 py-2 text-xs font-medium">
                  {DIFFICULTIES.map((d) => (
                    <option key={d}>{d}</option>
                  ))}
                </select>
              </div>
              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1">Category</label>
                <select value={category} onChange={(e) => setCategory(e.target.value)} className="w-full rounded-xl border border-slate-200 bg-white px-3 py-2 text-xs font-medium">
                  {CATEGORIES.map((c) => (
                    <option key={c}>{c}</option>
                  ))}
                </select>
              </div>
            </div>

            <div className="rounded-2xl bg-[#0F172A] text-white p-5">
              <div className="flex items-center justify-between gap-2 mb-2">
                <Badge variant="dark" className="bg-indigo-500/20 text-sky-300 border-indigo-400/30">
                  {category} • {difficulty}
                </Badge>
                <button
                  type="button"
                  onClick={() => handleGenerateQuestion(targetRole, difficulty, category)}
                  disabled={generating}
                  className="inline-flex items-center gap-1.5 text-xs font-medium text-sky-300 hover:text-white cursor-pointer"
                >
                  <RefreshCw className={`h-3.5 w-3.5 ${generating ? 'animate-spin' : ''}`} /> New Prompt
                </button>
              </div>
              <p className="text-sm sm:text-base font-medium leading-relaxed">{question || 'Loading prompt...'}</p>
              {expectedConcepts.length > 0 && (
                <p className="mt-3 text-[11px] text-slate-400">
                  Focus areas: {expectedConcepts.slice(0, 4).join(' • ')}
                </p>
              )}
            </div>

            <form onSubmit={handleSubmitAnswer} className="space-y-3">
              {submitError && (
                <div className="rounded-xl border border-rose-200 bg-rose-50 px-3.5 py-2.5 text-xs text-rose-700">{submitError}</div>
              )}
              <div className="flex items-center justify-between">
                <label className="text-xs font-semibold text-slate-700">Your Structured Response</label>
                <span className="text-[11px] text-slate-400 tabular-nums">
                  {answer.trim() ? answer.trim().split(/\s+/).length : 0} words
                </span>
              </div>
              <textarea
                rows={7}
                value={answer}
                onChange={(e) => setAnswer(e.target.value)}
                placeholder="Structure your answer clearly (e.g., First, mechanism & trade-offs, complexity or STAR outcome)..."
                className="w-full rounded-xl border border-slate-200 px-3.5 py-3 text-sm focus:border-indigo-500 focus:outline-none"
              />
              <div className="flex flex-wrap items-center justify-between gap-3">
                <span className="inline-flex items-center gap-1.5 text-[11px] text-slate-500">
                  <Info className="h-3.5 w-3.5 text-slate-400" />
                  {dataMode === 'demo'
                    ? 'Session-only sample rubric; your answer is not sent to AI or the backend and never verifies skills.'
                    : 'Voice/audio confidence is not measured. Practice scores do not auto-verify skills.'}
                </span>
                <Button type="submit" disabled={submitting}>
                  <Send className="h-4 w-4" />
                  {submitting ? 'Evaluating...' : dataMode === 'demo' ? 'Get Sample Feedback' : 'Submit for Feedback'}
                </Button>
              </div>
            </form>
          </Card>

          <Card className="lg:col-span-5 p-6">
            {submitting ? (
              <div className="space-y-4 py-8">
                <Skeleton className="h-12 w-full" />
                <Skeleton className="h-28 w-full" />
                <Skeleton className="h-28 w-full" />
              </div>
            ) : !feedback ? (
              <div className="h-full flex flex-col items-center justify-center text-center py-12">
                <div className="h-12 w-12 rounded-2xl bg-indigo-50 text-[#4338CA] flex items-center justify-center mb-3">
                  <MessageSquareCode className="h-6 w-6" />
                </div>
                <h3 className="font-display text-base font-bold text-slate-900">Structured Rubric Feedback</h3>
                <p className="mt-1.5 max-w-xs text-xs text-slate-500 leading-relaxed">
                  Submit an answer to inspect technical correctness, conceptual understanding, clarity, missing concepts, and an improved sample answer.
                </p>
              </div>
            ) : (
              <div className="space-y-4">
                <div className="flex items-center justify-between border-b border-slate-100 pb-3">
                  <div>
                    <p className="text-xs text-slate-500">Overall Practice Score</p>
                    <p className="font-display text-3xl font-extrabold tabular-nums text-slate-900">{feedback.overall_score}%</p>
                  </div>
                  <Badge variant={feedback.evaluation_mode.startsWith('ai-') ? 'emerald' : 'amber'}>
                    <Sparkles className="h-3 w-3" /> {modeLabel(feedback.evaluation_mode)}
                  </Badge>
                </div>

                {rich?.overall_evaluation && (
                  <p className="text-xs text-slate-700 leading-relaxed">{rich.overall_evaluation}</p>
                )}

                <div className="space-y-2.5">
                  {(dims
                    ? [
                        { label: 'Technical Correctness', val: dims.technical_correctness },
                        { label: 'Conceptual Understanding', val: dims.conceptual_understanding },
                        { label: 'Clarity of Explanation', val: dims.clarity_of_explanation },
                        { label: 'Problem-Solving Approach', val: dims.problem_solving_approach },
                        { label: 'Communication Quality', val: dims.communication_quality },
                      ]
                    : [
                        { label: 'Answer Relevance', val: feedback.relevance_score },
                        { label: 'Technical Accuracy', val: feedback.technical_accuracy_score },
                        { label: 'Clarity', val: feedback.clarity_score },
                        { label: 'Structure', val: feedback.structure_score },
                      ]
                  ).map((m) => (
                    <div key={m.label}>
                      <div className="flex justify-between text-xs mb-1">
                        <span className="font-medium text-slate-700">{m.label}</span>
                        <span className="font-semibold tabular-nums text-slate-900">{m.val}%</span>
                      </div>
                      <ProgressBar value={m.val} color={m.val >= 78 ? 'emerald' : m.val >= 65 ? 'indigo' : 'amber'} />
                    </div>
                  ))}
                </div>

                {rich?.strengths && rich.strengths.length > 0 && (
                  <div className="rounded-xl bg-emerald-50/70 border border-emerald-100 p-3">
                    <p className="text-xs font-semibold text-emerald-900 mb-1">Strengths</p>
                    <ul className="space-y-0.5 text-xs text-emerald-800">
                      {rich.strengths.map((s, i) => (
                        <li key={i}>• {s}</li>
                      ))}
                    </ul>
                  </div>
                )}

                <div className="rounded-xl bg-amber-50/70 border border-amber-100 p-3">
                  <p className="text-xs font-semibold text-slate-900 mb-1">Weaknesses & Areas to Improve</p>
                  <ul className="space-y-0.5 text-xs text-slate-700">
                    {(rich?.weaknesses || feedback.areas_to_improve).map((item, i) => (
                      <li key={i}>• {item}</li>
                    ))}
                  </ul>
                  {rich?.missing_concepts && rich.missing_concepts.length > 0 && (
                    <div className="mt-2 flex flex-wrap gap-1">
                      {rich.missing_concepts.map((mc) => (
                        <Badge key={mc} variant="rose">Missing: {mc}</Badge>
                      ))}
                    </div>
                  )}
                </div>

                <div className="rounded-xl bg-indigo-50/70 border border-indigo-100 p-3">
                  <p className="text-xs font-semibold text-indigo-950 mb-1">Improved Sample Answer</p>
                  <p className="text-xs text-indigo-900 leading-relaxed">
                    {rich?.improved_sample_answer || feedback.suggested_approach}
                  </p>
                </div>

                {rich?.learning_recommendations && rich.learning_recommendations.length > 0 && (
                  <div className="rounded-xl bg-slate-50 border border-slate-200 p-3">
                    <p className="text-xs font-semibold text-slate-800 mb-1">Learning Recommendations</p>
                    <ul className="space-y-0.5 text-xs text-slate-600">
                      {rich.learning_recommendations.map((lr, i) => (
                        <li key={i}>• {lr}</li>
                      ))}
                    </ul>
                  </div>
                )}

                <p className="text-[11px] text-slate-500 flex items-start gap-1.5">
                  <CheckCircle2 className="h-3.5 w-3.5 text-emerald-500 shrink-0 mt-0.5" />
                  <span>{rich?.ai_notice || feedback.note}</span>
                </p>
              </div>
            )}
          </Card>
        </div>
      ) : (
        <div className="space-y-6">
          <Card className="p-6">
            <h2 className="font-display text-base font-bold text-slate-900 mb-4">Interview Rubric Progression</h2>
            {loadingHistory ? (
              <Skeleton className="h-56" />
            ) : sessions.length === 0 ? (
              <EmptyState
                icon={<MessageSquareCode className="h-5 w-5" />}
                title="No interview sessions yet"
                description="Complete a mock interview in Practice Studio to track your rubric scores over time."
                action={<Button size="sm" onClick={() => setTab('practice')}>Go to Practice Studio</Button>}
              />
            ) : (
              <div className="h-56">
                <ResponsiveContainer width="100%" height="100%">
                  <BarChart data={historyChartData}>
                    <CartesianGrid strokeDasharray="3 3" stroke="#E2E8F0" vertical={false} />
                    <XAxis dataKey="name" tick={{ fontSize: 11, fill: '#64748B' }} />
                    <YAxis domain={[0, 100]} tick={{ fontSize: 11, fill: '#64748B' }} />
                    <Tooltip contentStyle={{ borderRadius: 12, fontSize: 12 }} />
                    <Bar dataKey="score" fill="#4338CA" radius={[6, 6, 0, 0]} barSize={32} />
                  </BarChart>
                </ResponsiveContainer>
              </div>
            )}
          </Card>

          <div className="space-y-3">
            {sessions.map((s) => (
              <Card key={s.id} className="p-5">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div className="flex flex-wrap items-center gap-2">
                    <Badge variant="indigo">{s.target_role}</Badge>
                    <Badge variant="neutral">{s.category} • {s.difficulty}</Badge>
                    <Badge variant={s.evaluation_mode.startsWith('ai-') ? 'emerald' : 'violet'}>
                      {modeLabel(s.evaluation_mode)}
                    </Badge>
                    <span className="text-xs text-slate-400">{s.created_at}</span>
                  </div>
                  <div className="flex items-center gap-2">
                    <span className="font-display text-lg font-bold tabular-nums text-slate-900">{s.overall_score}%</span>
                    <Button size="sm" variant="outline" onClick={() => setInspectedSession(s)}>
                      Review Feedback
                    </Button>
                    <button
                      onClick={() => handleDeleteSession(s.id)}
                      className="rounded-lg p-1.5 text-slate-400 hover:bg-rose-50 hover:text-rose-600 cursor-pointer"
                      aria-label="Delete interview session"
                    >
                      <Trash2 className="h-4 w-4" />
                    </button>
                  </div>
                </div>
                <p className="mt-2.5 text-sm font-semibold text-slate-900">{s.question}</p>
                <p className="mt-1.5 text-xs text-slate-600 line-clamp-2">{s.answer}</p>
                <div className="mt-3 grid grid-cols-2 sm:grid-cols-4 gap-2 text-[11px] text-slate-600">
                  <div className="rounded-lg bg-slate-50 px-2.5 py-1.5">Relevance: <b className="tabular-nums">{s.relevance_score}%</b></div>
                  <div className="rounded-lg bg-slate-50 px-2.5 py-1.5">Accuracy: <b className="tabular-nums">{s.technical_accuracy_score}%</b></div>
                  <div className="rounded-lg bg-slate-50 px-2.5 py-1.5">Clarity: <b className="tabular-nums">{s.clarity_score}%</b></div>
                  <div className="rounded-lg bg-slate-50 px-2.5 py-1.5">Structure: <b className="tabular-nums">{s.structure_score}%</b></div>
                </div>
              </Card>
            ))}
          </div>
        </div>
      )}

      <Modal
        open={Boolean(inspectedSession)}
        onClose={() => setInspectedSession(null)}
        title="Interview Session Feedback"
        subtitle={
          inspectedSession
            ? `${inspectedSession.target_role} • ${inspectedSession.category} • ${modeLabel(inspectedSession.evaluation_mode)}`
            : ''
        }
      >
        {inspectedSession && (
          <div className="space-y-4 text-xs">
            <div>
              <p className="font-semibold text-slate-700 mb-1">Question</p>
              <p className="text-slate-900 font-medium">{inspectedSession.question}</p>
            </div>
            <div>
              <p className="font-semibold text-slate-700 mb-1">Your Answer</p>
              <p className="rounded-xl bg-slate-50 p-3 text-slate-700">{inspectedSession.answer}</p>
            </div>
            {inspectedSession.feedback_payload?.overall_evaluation && (
              <p className="text-slate-700">{inspectedSession.feedback_payload.overall_evaluation}</p>
            )}
            {inspectedSession.areas_to_improve.length > 0 && (
              <div className="rounded-xl bg-amber-50/70 border border-amber-100 p-3">
                <p className="font-semibold text-slate-900 mb-1">Weaknesses / Improvements</p>
                <ul className="space-y-0.5 text-slate-700">
                  {inspectedSession.areas_to_improve.map((a, i) => (
                    <li key={i}>• {a}</li>
                  ))}
                </ul>
              </div>
            )}
            <div className="rounded-xl bg-indigo-50/70 border border-indigo-100 p-3">
              <p className="font-semibold text-indigo-950 mb-1">Improved Approach</p>
              <p className="text-indigo-900">{inspectedSession.suggested_approach}</p>
            </div>
          </div>
        )}
      </Modal>
    </div>
  );
}
