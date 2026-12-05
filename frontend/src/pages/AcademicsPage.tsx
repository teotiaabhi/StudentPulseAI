import React, { useCallback, useEffect, useMemo, useState } from 'react';
import { useSearchParams } from 'react-router-dom';
import {
  Bar,
  BarChart,
  CartesianGrid,
  Line,
  LineChart,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts';
import { BookOpen, BrainCircuit, Pencil, Plus, Trash2, TrendingUp } from 'lucide-react';
import { Badge, Button, Card, EmptyState, Modal, ProgressBar, Skeleton } from '@/components/ui/Primitives';
import { useApp } from '@/context/AppContext';
import { api } from '@/services/api';
import type { AssessmentItem } from '@/types';

export default function AcademicsPage() {
  const { dataMode, toast } = useApp();
  const [searchParams] = useSearchParams();
  const [loading, setLoading] = useState(true);
  const [assessments, setAssessments] = useState<AssessmentItem[]>([]);
  const [subjectBreakdown, setSubjectBreakdown] = useState<{ subject: string; average: number; count: number }[]>([]);
  const [explanation, setExplanation] = useState<{ summary: string; strengths: string[]; weaknesses: string[]; source_mode: string } | null>(null);
  const [subjectFilter, setSubjectFilter] = useState('All');
  const [selected, setSelected] = useState<AssessmentItem | null>(null);
  const [formOpen, setFormOpen] = useState(false);
  const [editingId, setEditingId] = useState<number | null>(null);

  // Add/Edit form state
  const [title, setTitle] = useState('');
  const [subject, setSubject] = useState('Data Structures');
  const [assessmentType, setAssessmentType] = useState('Exam');
  const [gradingType, setGradingType] = useState('percentage');
  const [score, setScore] = useState('82');
  const [maxScore, setMaxScore] = useState('100');
  const [weightage, setWeightage] = useState('');
  const [dateTaken, setDateTaken] = useState('2026-12-01');
  const [topicsStrong, setTopicsStrong] = useState('');
  const [topicsWeak, setTopicsWeak] = useState('');
  const [linkedSkills, setLinkedSkills] = useState('Data Structures');
  const [notes, setNotes] = useState('');
  const [submitting, setSubmitting] = useState(false);

  const loadData = useCallback(async () => {
    try {
      const res = await api.getAcademics();
      setAssessments(res.assessments);
      setSubjectBreakdown(res.subject_breakdown);
      setExplanation(res.explanation);
      const selectedId = searchParams.get('selected');
      if (selectedId) {
        const match = res.assessments.find((a) => a.id === Number(selectedId));
        if (match) setSelected(match);
      }
    } catch {
      toast('Failed to load academic records', 'error');
    } finally {
      setLoading(false);
    }
  }, [searchParams, toast]);

  useEffect(() => {
    loadData();
  }, [dataMode, loadData]);

  const subjects = useMemo(() => ['All', ...Array.from(new Set(assessments.map((a) => a.subject)))], [assessments]);
  const filtered = useMemo(
    () => (subjectFilter === 'All' ? assessments : assessments.filter((a) => a.subject === subjectFilter)),
    [assessments, subjectFilter]
  );

  const trendData = useMemo(
    () =>
      [...filtered]
        .filter((a) => a.grading_type === 'percentage')
        .sort((a, b) => a.date_taken.localeCompare(b.date_taken))
        .map((a) => ({ date: a.date_taken, title: a.title, percentage: a.percentage })),
    [filtered]
  );

  const openCreate = () => {
    setEditingId(null);
    setTitle('');
    setSubject('Data Structures');
    setAssessmentType('Exam');
    setGradingType('percentage');
    setScore('82');
    setMaxScore('100');
    setWeightage('');
    setDateTaken(new Date().toISOString().slice(0, 10));
    setTopicsStrong('');
    setTopicsWeak('');
    setLinkedSkills('');
    setNotes('');
    setFormOpen(true);
  };

  const openEdit = (a: AssessmentItem, e: React.MouseEvent) => {
    e.stopPropagation();
    setEditingId(a.id);
    setTitle(a.title);
    setSubject(a.subject);
    setAssessmentType(a.assessment_type);
    setGradingType(a.grading_type || 'percentage');
    setScore(String(a.score));
    setMaxScore(String(a.max_score));
    setWeightage(a.weightage !== null && a.weightage !== undefined ? String(a.weightage) : '');
    setDateTaken(a.date_taken);
    setTopicsStrong(a.topics_strong.join(', '));
    setTopicsWeak(a.topics_weak.join(', '));
    setLinkedSkills(a.linked_skills.join(', '));
    setNotes(a.notes);
    setFormOpen(true);
  };

  const handleDelete = async (a: AssessmentItem, e: React.MouseEvent) => {
    e.stopPropagation();
    const warning = dataMode === 'demo'
      ? `Delete Demo assessment "${a.title}" from this tab session?`
      : `Delete assessment "${a.title}"? Linked skill evidence from this assessment will also be removed.`;
    if (!window.confirm(warning)) {
      return;
    }
    try {
      await api.deleteAssessment(a.id);
      toast('Assessment deleted', 'info');
      if (selected?.id === a.id) setSelected(null);
      await loadData();
    } catch (err) {
      toast(err instanceof Error ? err.message : 'Failed to delete assessment', 'error');
    }
  };

  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!title.trim()) return;
    setSubmitting(true);
    const payload = {
      title: title.trim(),
      subject: subject.trim(),
      assessment_type: assessmentType,
      grading_type: gradingType,
      score: Number(score),
      max_score: Number(maxScore) || (gradingType === 'percentage' ? 100 : 10),
      weightage: weightage.trim() ? Number(weightage) : null,
      date_taken: dateTaken,
      semester: 6,
      topics_strong: topicsStrong.split(',').map((s) => s.trim()).filter(Boolean),
      topics_weak: topicsWeak.split(',').map((s) => s.trim()).filter(Boolean),
      linked_skills: linkedSkills.split(',').map((s) => s.trim()).filter(Boolean),
      notes,
    };
    try {
      if (editingId) {
        await api.updateAssessment(editingId, payload);
        toast(dataMode === 'demo' ? 'Demo assessment updated for this tab session.' : 'Assessment updated', dataMode === 'demo' ? 'info' : 'success');
      } else {
        await api.createAssessment(payload);
        toast(dataMode === 'demo'
          ? 'Demo assessment added for this tab session; no verified evidence was created.'
          : 'Assessment logged & linked to skill evidence', dataMode === 'demo' ? 'info' : 'success');
      }
      setFormOpen(false);
      await loadData();
    } catch (err) {
      toast(err instanceof Error ? err.message : 'Failed to save assessment', 'error');
    } finally {
      setSubmitting(false);
    }
  };

  if (loading) {
    return (
      <div className="space-y-5">
        <Skeleton className="h-24 w-full" />
        <Skeleton className="h-72 w-full" />
      </div>
    );
  }

  return (
    <div className="space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div>
          <h1 className="font-display text-2xl font-bold text-slate-900">Academic Performance</h1>
          <p className="text-sm text-slate-500 mt-0.5">
            Track exams, labs, quizzes, and SGPA/CGPA separately with full CRUD and skill evidence linking.
          </p>
        </div>
        <Button onClick={openCreate}>
          <Plus className="h-4 w-4" /> Add Assessment
        </Button>
      </div>

      {explanation && (
        <Card className="p-5 bg-gradient-to-r from-indigo-50/70 via-white to-violet-50/60 border-indigo-100">
          <div className="flex items-start gap-3">
            <div className="rounded-xl bg-[#4338CA] p-2.5 text-white shrink-0">
              <BrainCircuit className="h-5 w-5" />
            </div>
            <div className="flex-1">
              <div className="flex flex-wrap items-center gap-2">
                <h2 className="text-sm font-bold text-slate-900">Performance Intelligence Summary</h2>
                <Badge variant="indigo">{explanation.source_mode}</Badge>
              </div>
              <p className="mt-1.5 text-xs sm:text-sm text-slate-700 leading-relaxed">{explanation.summary}</p>
              <div className="mt-3 flex flex-wrap gap-2">
                {explanation.strengths.slice(0, 3).map((s) => (
                  <Badge key={s} variant="emerald">Strength: {s}</Badge>
                ))}
                {explanation.weaknesses.slice(0, 3).map((w) => (
                  <Badge key={w} variant="rose">Review: {w}</Badge>
                ))}
              </div>
            </div>
          </div>
        </Card>
      )}

      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
        <Card className="lg:col-span-7 p-6">
          <div className="flex items-center justify-between mb-4">
            <h3 className="font-display text-base font-bold text-slate-900 flex items-center gap-2">
              <TrendingUp className="h-4 w-4 text-[#4338CA]" /> Score Trajectory Over Time
            </h3>
            <select
              value={subjectFilter}
              onChange={(e) => setSubjectFilter(e.target.value)}
              className="rounded-lg border border-slate-200 bg-white px-2.5 py-1.5 text-xs font-medium text-slate-700"
            >
              {subjects.map((sub) => (
                <option key={sub} value={sub}>{sub}</option>
              ))}
            </select>
          </div>
          {trendData.length === 0 ? (
            <p className="py-16 text-center text-xs text-slate-500">No percentage assessments to chart yet.</p>
          ) : (
            <div className="h-64">
              <ResponsiveContainer width="100%" height="100%">
                <LineChart data={trendData} margin={{ top: 8, right: 12, left: -16, bottom: 0 }}>
                  <CartesianGrid strokeDasharray="3 3" stroke="#E2E8F0" vertical={false} />
                  <XAxis dataKey="date" tick={{ fontSize: 11, fill: '#64748B' }} axisLine={false} tickLine={false} />
                  <YAxis domain={[0, 100]} tick={{ fontSize: 11, fill: '#64748B' }} axisLine={false} tickLine={false} />
                  <Tooltip contentStyle={{ borderRadius: 12, fontSize: 12 }} />
                  <Line type="monotone" dataKey="percentage" stroke="#4338CA" strokeWidth={2.5} dot={{ r: 4 }} />
                </LineChart>
              </ResponsiveContainer>
            </div>
          )}
        </Card>

        <Card className="lg:col-span-5 p-6">
          <h3 className="font-display text-base font-bold text-slate-900 mb-4">Subject-Wise Average</h3>
          {subjectBreakdown.length === 0 ? (
            <p className="py-16 text-center text-xs text-slate-500">Log assessments to view subject averages.</p>
          ) : (
            <div className="h-64">
              <ResponsiveContainer width="100%" height="100%">
                <BarChart data={subjectBreakdown} layout="vertical" margin={{ top: 0, right: 16, left: 10, bottom: 0 }}>
                  <CartesianGrid strokeDasharray="3 3" stroke="#E2E8F0" horizontal={false} />
                  <XAxis type="number" domain={[0, 100]} tick={{ fontSize: 11, fill: '#64748B' }} />
                  <YAxis type="category" dataKey="subject" width={115} tick={{ fontSize: 11, fill: '#334155' }} />
                  <Tooltip contentStyle={{ borderRadius: 12, fontSize: 12 }} />
                  <Bar dataKey="average" fill="#7C3AED" radius={[0, 6, 6, 0]} barSize={18} />
                </BarChart>
              </ResponsiveContainer>
            </div>
          )}
        </Card>
      </div>

      <Card className="p-6">
        <div className="flex items-center justify-between mb-4">
          <h3 className="font-display text-base font-bold text-slate-900">Assessment History</h3>
          <span className="text-xs text-slate-500">{filtered.length} records</span>
        </div>

        {filtered.length === 0 ? (
          <EmptyState
            icon={<BookOpen className="h-5 w-5" />}
            title="No assessments logged yet"
            description="Add an exam, lab, or quiz to populate performance trends and skill verification."
            action={<Button size="sm" onClick={openCreate}>Add Assessment</Button>}
          />
        ) : (
          <div className="space-y-3">
            {filtered.map((a) => (
              <div
                key={a.id}
                onClick={() => setSelected(a)}
                className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 rounded-xl border border-slate-100 bg-slate-50/60 p-4 hover:border-indigo-200 hover:bg-white cursor-pointer transition-all"
              >
                <div className="min-w-0">
                  <div className="flex flex-wrap items-center gap-2">
                    <h4 className="text-sm font-semibold text-slate-900">{a.title}</h4>
                    <Badge variant="indigo">{a.subject}</Badge>
                    <Badge variant="neutral">{a.assessment_type}</Badge>
                    {a.grading_type !== 'percentage' && (
                      <Badge variant="violet">{a.grading_type.toUpperCase()}: {a.score}</Badge>
                    )}
                  </div>
                  <p className="text-xs text-slate-500 mt-1">
                    {a.date_taken} • Linked skills: {a.linked_skills.join(', ') || 'None'}
                  </p>
                </div>

                <div className="flex items-center gap-3">
                  {a.grading_type === 'percentage' && (
                    <div className="w-36">
                      <ProgressBar value={a.percentage} color={a.percentage >= 80 ? 'emerald' : a.percentage >= 70 ? 'indigo' : 'amber'} showValue />
                    </div>
                  )}
                  <button
                    onClick={(e) => openEdit(a, e)}
                    className="rounded-lg p-1.5 text-slate-400 hover:bg-slate-100 hover:text-slate-700 cursor-pointer"
                    aria-label="Edit assessment"
                  >
                    <Pencil className="h-4 w-4" />
                  </button>
                  <button
                    onClick={(e) => handleDelete(a, e)}
                    className="rounded-lg p-1.5 text-slate-400 hover:bg-rose-50 hover:text-rose-600 cursor-pointer"
                    aria-label="Delete assessment"
                  >
                    <Trash2 className="h-4 w-4" />
                  </button>
                </div>
              </div>
            ))}
          </div>
        )}
      </Card>

      <Modal
        open={Boolean(selected)}
        onClose={() => setSelected(null)}
        title={selected?.title || ''}
        subtitle={selected ? `${selected.subject} • ${selected.assessment_type} • ${selected.date_taken}` : ''}
      >
        {selected && (
          <div className="space-y-4 text-sm">
            <div className="flex items-center justify-between rounded-xl bg-slate-50 p-4 border border-slate-100">
              <div>
                <p className="text-xs text-slate-500">Recorded Score ({selected.grading_type})</p>
                <p className="text-2xl font-bold tabular-nums text-slate-900">
                  {selected.grading_type === 'percentage' ? `${selected.percentage}%` : selected.score}{' '}
                  <span className="text-xs font-normal text-slate-500">({selected.score}/{selected.max_score})</span>
                </p>
              </div>
              <Badge variant="indigo">Semester {selected.semester}</Badge>
            </div>
            <div>
              <p className="text-xs font-semibold text-slate-700 mb-1.5">Topic Strengths</p>
              <div className="flex flex-wrap gap-1.5">
                {selected.topics_strong.length ? selected.topics_strong.map((t) => <Badge key={t} variant="emerald">{t}</Badge>) : <span className="text-xs text-slate-400">None specified</span>}
              </div>
            </div>
            <div>
              <p className="text-xs font-semibold text-slate-700 mb-1.5">Weak / Review Topics</p>
              <div className="flex flex-wrap gap-1.5">
                {selected.topics_weak.length ? selected.topics_weak.map((t) => <Badge key={t} variant="rose">{t}</Badge>) : <span className="text-xs text-slate-400">None flagged</span>}
              </div>
            </div>
            {selected.notes && (
              <div>
                <p className="text-xs font-semibold text-slate-700 mb-1">Reflection Notes</p>
                <p className="rounded-xl bg-slate-50 p-3 text-xs text-slate-600">{selected.notes}</p>
              </div>
            )}
          </div>
        )}
      </Modal>

      <Modal
        open={formOpen}
        onClose={() => setFormOpen(false)}
        title={editingId ? 'Edit Academic Assessment' : 'Log Academic Assessment'}
        subtitle="Percentage scores automatically update linked skill evidence"
      >
        <form onSubmit={handleSave} className="space-y-3.5">
          <div>
            <label className="block text-xs font-semibold text-slate-700 mb-1">Assessment Title</label>
            <input value={title} onChange={(e) => setTitle(e.target.value)} placeholder="e.g., Operating Systems Lab #3" className="w-full rounded-xl border border-slate-200 px-3 py-2 text-sm" required />
          </div>
          <div className="grid grid-cols-3 gap-3">
            <div>
              <label className="block text-xs font-semibold text-slate-700 mb-1">Subject</label>
              <input value={subject} onChange={(e) => setSubject(e.target.value)} className="w-full rounded-xl border border-slate-200 px-3 py-2 text-sm" required />
            </div>
            <div>
              <label className="block text-xs font-semibold text-slate-700 mb-1">Type</label>
              <select value={assessmentType} onChange={(e) => setAssessmentType(e.target.value)} className="w-full rounded-xl border border-slate-200 px-3 py-2 text-sm bg-white">
                <option>Exam</option>
                <option>Quiz</option>
                <option>Lab</option>
                <option>Assignment</option>
              </select>
            </div>
            <div>
              <label className="block text-xs font-semibold text-slate-700 mb-1">Scale</label>
              <select value={gradingType} onChange={(e) => setGradingType(e.target.value)} className="w-full rounded-xl border border-slate-200 px-3 py-2 text-sm bg-white">
                <option value="percentage">Percentage</option>
                <option value="sgpa">SGPA</option>
                <option value="cgpa">CGPA</option>
              </select>
            </div>
          </div>
          <div className="grid grid-cols-4 gap-3">
            <div>
              <label className="block text-xs font-semibold text-slate-700 mb-1">Score</label>
              <input type="number" step="0.01" value={score} onChange={(e) => setScore(e.target.value)} className="w-full rounded-xl border border-slate-200 px-3 py-2 text-sm" required />
            </div>
            <div>
              <label className="block text-xs font-semibold text-slate-700 mb-1">Max</label>
              <input type="number" step="0.01" value={maxScore} onChange={(e) => setMaxScore(e.target.value)} className="w-full rounded-xl border border-slate-200 px-3 py-2 text-sm" required />
            </div>
            <div>
              <label className="block text-xs font-semibold text-slate-700 mb-1">Weight %</label>
              <input type="number" step="0.1" value={weightage} onChange={(e) => setWeightage(e.target.value)} placeholder="Optional" className="w-full rounded-xl border border-slate-200 px-3 py-2 text-sm" />
            </div>
            <div>
              <label className="block text-xs font-semibold text-slate-700 mb-1">Date</label>
              <input type="date" value={dateTaken} onChange={(e) => setDateTaken(e.target.value)} className="w-full rounded-xl border border-slate-200 px-3 py-2 text-sm" required />
            </div>
          </div>
          <div className="grid grid-cols-2 gap-3">
            <div>
              <label className="block text-xs font-semibold text-slate-700 mb-1">Strong Topics</label>
              <input value={topicsStrong} onChange={(e) => setTopicsStrong(e.target.value)} placeholder="Trees, Hashing" className="w-full rounded-xl border border-slate-200 px-3 py-2 text-sm" />
            </div>
            <div>
              <label className="block text-xs font-semibold text-slate-700 mb-1">Weak Topics</label>
              <input value={topicsWeak} onChange={(e) => setTopicsWeak(e.target.value)} placeholder="Dynamic Programming" className="w-full rounded-xl border border-slate-200 px-3 py-2 text-sm" />
            </div>
          </div>
          <div>
            <label className="block text-xs font-semibold text-slate-700 mb-1">Linked Skills (comma separated)</label>
            <input value={linkedSkills} onChange={(e) => setLinkedSkills(e.target.value)} placeholder="Python, Data Structures" className="w-full rounded-xl border border-slate-200 px-3 py-2 text-sm" />
          </div>
          <div>
            <label className="block text-xs font-semibold text-slate-700 mb-1">Notes</label>
            <textarea rows={2} value={notes} onChange={(e) => setNotes(e.target.value)} className="w-full rounded-xl border border-slate-200 px-3 py-2 text-sm" />
          </div>
          <div className="flex justify-end gap-2 pt-2">
            <Button type="button" variant="outline" onClick={() => setFormOpen(false)}>Cancel</Button>
            <Button type="submit" disabled={submitting}>{submitting ? 'Saving...' : editingId ? 'Update Assessment' : 'Save Assessment'}</Button>
          </div>
        </form>
      </Modal>
    </div>
  );
}
