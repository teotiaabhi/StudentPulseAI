import React, { useCallback, useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { motion } from 'framer-motion';
import {
  Area,
  AreaChart,
  CartesianGrid,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts';
import {
  ArrowUpRight,
  BookOpen,
  BrainCircuit,
  CheckCircle2,
  Circle,
  Clock,
  FolderGit2,
  Info,
  MessageSquareCode,
  Pencil,
  Plus,
  Sparkles,
  Target,
  Trash2,
  TrendingUp,
} from 'lucide-react';
import { Badge, Button, Card, EmptyState, Modal, ProgressBar, ReadinessGauge, Skeleton } from '@/components/ui/Primitives';
import { useApp } from '@/context/AppContext';
import { api } from '@/services/api';
import type { DashboardPayload, GoalItem } from '@/types';

export default function DashboardPage() {
  const { dataMode, toast } = useApp();
  const [data, setData] = useState<DashboardPayload | null>(null);
  const [loading, setLoading] = useState(true);
  const [goalModalOpen, setGoalModalOpen] = useState(false);
  const [goalTitle, setGoalTitle] = useState('');
  const [goalCurrent, setGoalCurrent] = useState('0');
  const [goalTarget, setGoalTarget] = useState('100');
  const [goalUnit, setGoalUnit] = useState('%');
  const [goalDueDate, setGoalDueDate] = useState('');
  const [editingGoalId, setEditingGoalId] = useState<number | null>(null);

  const loadDashboard = useCallback(async () => {
    try {
      const payload = await api.getDashboard();
      setData(payload);
    } catch (err) {
      toast(err instanceof Error ? err.message : 'Unable to load dashboard', 'error');
    } finally {
      setLoading(false);
    }
  }, [toast]);

  useEffect(() => {
    loadDashboard();
  }, [dataMode, loadDashboard]);

  const handleToggleAction = async (id: number, current: boolean) => {
    try {
      await api.toggleAction(id, !current);
      setData((prev) =>
        prev
          ? {
              ...prev,
              action_plan: prev.action_plan.map((item) =>
                item.id === id ? { ...item, completed: !current, due_label: !current ? 'Completed' : 'Active' } : item
              ),
            }
          : prev
      );
      toast(!current ? 'Action marked completed' : 'Action reopened', 'success');
    } catch {
      toast('Could not update action status', 'error');
    }
  };

  const handleSaveGoal = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!goalTitle.trim()) return;
    try {
      if (editingGoalId !== null) {
        await api.updateGoal(editingGoalId, {
          title: goalTitle.trim(),
          current_value: Number(goalCurrent) || 0,
          target_value: Number(goalTarget) || 100,
        });
        toast('Goal updated', 'success');
      } else {
        await api.createGoal({
          title: goalTitle.trim(),
          current_value: Number(goalCurrent) || 0,
          target_value: Number(goalTarget) || 100,
          unit: goalUnit,
          due_date: goalDueDate,
        });
        toast('Goal added', 'success');
      }
      setGoalModalOpen(false);
      setGoalTitle('');
      setEditingGoalId(null);
      await loadDashboard();
    } catch {
      toast('Could not create goal', 'error');
    }
  };

  const handleEditGoal = (goal: GoalItem) => {
    setEditingGoalId(goal.id);
    setGoalTitle(goal.title);
    setGoalCurrent(String(goal.current));
    setGoalTarget(String(goal.target));
    setGoalUnit(goal.unit);
    setGoalDueDate(goal.due_date);
    setGoalModalOpen(true);
  };

  const handleNewGoal = () => {
    setEditingGoalId(null);
    setGoalTitle('');
    setGoalCurrent('0');
    setGoalTarget('100');
    setGoalUnit('%');
    setGoalDueDate('');
    setGoalModalOpen(true);
  };

  const handleDeleteGoal = async (id: number) => {
    if (!window.confirm('Delete this goal?')) return;
    try {
      await api.deleteGoal(id);
      toast('Goal removed', 'info');
      await loadDashboard();
    } catch {
      toast('Could not delete goal', 'error');
    }
  };

  if (loading || !data) {
    return (
      <div className="space-y-6">
        <Skeleton className="h-36 w-full" />
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
          <Skeleton className="h-28" />
          <Skeleton className="h-28" />
          <Skeleton className="h-28" />
          <Skeleton className="h-28" />
        </div>
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
          <Skeleton className="h-80 lg:col-span-7" />
          <Skeleton className="h-80 lg:col-span-5" />
        </div>
      </div>
    );
  }

  const { user, readiness, skills_overview, academic_trend, recommendations, action_plan, recent_activity, upcoming_goals } = data;
  const dims = readiness.dimensions;

  return (
    <motion.div initial={{ opacity: 0, y: 8 }} animate={{ opacity: 1, y: 0 }} className="space-y-6">
      {/* 1 & 2. Welcome Banner + Overall Career Readiness Gauge */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
        <Card className="lg:col-span-8 p-6 sm:p-7 flex flex-col justify-between bg-gradient-to-br from-white via-white to-indigo-50/40">
          <div>
            <div className="flex flex-wrap items-center gap-2">
              <Badge variant="indigo">
                <Sparkles className="h-3 w-3" /> {user.target_role} Track
              </Badge>
              <Badge variant="neutral">
                {readiness.coverage_percent}% Evidence Coverage
              </Badge>
              {user.profile_completeness && (
                <Badge variant="emerald">
                  {user.profile_completeness.percent}% Profile Complete
                </Badge>
              )}
            </div>
            <h1 className="mt-3 font-display text-2xl sm:text-3xl font-bold tracking-tight text-slate-900">
              Welcome back, {user.full_name}
            </h1>
            <p className="mt-1.5 text-sm text-slate-600 max-w-2xl">
              {user.degree || 'Degree'} • Semester {user.semester} • {user.college || 'Complete your profile in Settings'}. {readiness.explanation}
            </p>
          </div>

          <div className="mt-6 flex flex-wrap items-center gap-3">
            <Link to="/app/academics">
              <Button size="sm">Log Assessment</Button>
            </Link>
            <Link to="/app/projects">
              <Button size="sm" variant="outline">Add Project</Button>
            </Link>
            <Link to="/app/interview">
              <Button size="sm" variant="outline">Start Mock Interview</Button>
            </Link>
            <Link to="/app/insights" className="text-xs font-semibold text-[#4338CA] hover:underline inline-flex items-center gap-1 ml-1">
              View full diagnostic <ArrowUpRight className="h-3.5 w-3.5" />
            </Link>
          </div>
        </Card>

        <Card className="lg:col-span-4 p-6 bg-[#0F172A] text-white border-slate-800 flex flex-col items-center justify-center text-center">
          <ReadinessGauge score={readiness.overall_score} size={160} label="Career Readiness" dark />
          <div className="mt-3 flex items-center gap-1.5 text-[11px] text-sky-300 bg-sky-500/10 border border-sky-500/20 rounded-full px-3 py-1">
            <Info className="h-3 w-3 shrink-0" />
            <span>{readiness.score_label}</span>
          </div>
          <p className="mt-2 text-xs text-slate-400">
            Role Benchmark: <span className="text-white font-semibold tabular-nums">{readiness.target_benchmark}/100</span>
          </p>
        </Card>
      </div>

      {/* 3. Four Summary Cards */}
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
        <Card className="p-5">
          <div className="flex items-center justify-between">
            <span className="text-xs font-medium text-slate-500">Academic Performance</span>
            <div className="rounded-lg bg-indigo-50 p-2 text-[#4338CA]">
              <BookOpen className="h-4 w-4" />
            </div>
          </div>
          <p className="mt-3 font-display text-2xl font-bold tabular-nums text-slate-900">
            {dims.academic?.score !== null && dims.academic?.score !== undefined ? `${dims.academic.score}%` : 'No data'}
          </p>
          <p className="mt-1 text-xs text-slate-500">
            {dims.academic && dims.academic.score !== null
              ? `${dims.academic.trend_delta >= 0 ? '+' : ''}${dims.academic.trend_delta}% trend • ${dims.academic.count} records`
              : 'Log assessments to compute'}
          </p>
        </Card>

        <Card className="p-5">
          <div className="flex items-center justify-between">
            <span className="text-xs font-medium text-slate-500">Technical Skills</span>
            <div className="rounded-lg bg-violet-50 p-2 text-[#7C3AED]">
              <Target className="h-4 w-4" />
            </div>
          </div>
          <p className="mt-3 font-display text-2xl font-bold tabular-nums text-slate-900">
            {dims.skills?.score !== null && dims.skills?.score !== undefined ? `${dims.skills.score}%` : 'No data'}
          </p>
          <p className="mt-1 text-xs text-slate-500">
            {dims.skills
              ? `${dims.skills.verified_skills_count} of ${dims.skills.total_skills_count} skills verified`
              : 'Add skills & attach evidence'}
          </p>
        </Card>

        <Card className="p-5">
          <div className="flex items-center justify-between">
            <span className="text-xs font-medium text-slate-500">Project Readiness</span>
            <div className="rounded-lg bg-emerald-50 p-2 text-emerald-600">
              <FolderGit2 className="h-4 w-4" />
            </div>
          </div>
          <p className="mt-3 font-display text-2xl font-bold tabular-nums text-slate-900">
            {dims.projects ? `${dims.projects.score}%` : 'No data'}
          </p>
          <p className="mt-1 text-xs text-slate-500">
            {dims.projects
              ? `${dims.projects.completed_projects} completed • ${dims.projects.total_projects} total`
              : 'Add a project with evidence'}
          </p>
        </Card>

        <Card className="p-5">
          <div className="flex items-center justify-between">
            <span className="text-xs font-medium text-slate-500">Interview Readiness</span>
            <div className="rounded-lg bg-sky-50 p-2 text-sky-600">
              <MessageSquareCode className="h-4 w-4" />
            </div>
          </div>
          <p className="mt-3 font-display text-2xl font-bold tabular-nums text-slate-900">
            {dims.interview ? `${dims.interview.score}%` : 'No data'}
          </p>
          <p className="mt-1 text-xs text-slate-500">
            {dims.interview
              ? `${dims.interview.sessions_count} sessions • latest ${dims.interview.latest_score}%`
              : 'Complete a mock interview'}
          </p>
        </Card>
      </div>

      {/* 4 & 5. Skill Overview + Academic Performance Trend Chart */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
        <Card className="lg:col-span-5 p-6">
          <div className="flex items-center justify-between mb-4">
            <div>
              <h2 className="font-display text-base font-bold text-slate-900">Skill Overview</h2>
              <p className="text-xs text-slate-500">Verified evidence levels (self-claims separated)</p>
            </div>
            <Link to="/app/skills" className="text-xs font-semibold text-[#4338CA] hover:underline">
              Details
            </Link>
          </div>
          {skills_overview.length === 0 ? (
            <EmptyState
              icon={<Target className="h-5 w-5" />}
              title="No skills recorded"
              description="Add skills and back them up with assessment or project evidence."
              action={<Link to="/app/skills"><Button size="sm">Manage Skills</Button></Link>}
            />
          ) : (
            <div className="space-y-4">
              {skills_overview.slice(0, 6).map((sk) => {
                const val = sk.verified_level ?? 0;
                const color = val >= 78 ? 'emerald' : val >= 65 ? 'indigo' : val > 0 ? 'amber' : 'rose';
                return (
                  <div key={sk.id}>
                    <div className="flex items-center justify-between text-xs mb-1.5">
                      <span className="font-semibold text-slate-800">{sk.name}</span>
                      <span className="text-slate-500 tabular-nums">
                        {sk.verified_level !== null ? `${sk.verified_level}% verified` : 'Unverified'}
                      </span>
                    </div>
                    <ProgressBar value={val} color={color} />
                  </div>
                );
              })}
            </div>
          )}
        </Card>

        <Card className="lg:col-span-7 p-6">
          <div className="flex items-center justify-between mb-4">
            <div>
              <h2 className="font-display text-base font-bold text-slate-900">Academic Performance Trend</h2>
              <p className="text-xs text-slate-500">Normalized percentage across exams, labs, and quizzes</p>
            </div>
            <Link to="/app/academics" className="inline-flex items-center gap-1 text-xs font-semibold text-[#4338CA] hover:underline">
              <TrendingUp className="h-3.5 w-3.5" /> Full History
            </Link>
          </div>
          {academic_trend.length === 0 ? (
            <EmptyState
              icon={<BookOpen className="h-5 w-5" />}
              title="No percentage assessments yet"
              description="Log an exam, quiz, or lab score to visualize your performance trajectory."
              action={<Link to="/app/academics"><Button size="sm">Add Assessment</Button></Link>}
            />
          ) : (
            <div className="h-64 w-full">
              <ResponsiveContainer width="100%" height="100%">
                <AreaChart data={academic_trend} margin={{ top: 8, right: 12, left: -16, bottom: 0 }}>
                  <defs>
                    <linearGradient id="acadFill" x1="0" y1="0" x2="0" y2="1">
                      <stop offset="5%" stopColor="#4338CA" stopOpacity={0.22} />
                      <stop offset="95%" stopColor="#4338CA" stopOpacity={0.01} />
                    </linearGradient>
                  </defs>
                  <CartesianGrid strokeDasharray="3 3" stroke="#E2E8F0" vertical={false} />
                  <XAxis dataKey="date" tick={{ fontSize: 11, fill: '#64748B' }} axisLine={false} tickLine={false} />
                  <YAxis domain={[0, 100]} tick={{ fontSize: 11, fill: '#64748B' }} axisLine={false} tickLine={false} />
                  <Tooltip
                    contentStyle={{ borderRadius: 12, border: '1px solid #E2E8F0', fontSize: 12 }}
                    formatter={(value) => [`${value}%`, 'Score']}
                  />
                  <Area
                    type="monotone"
                    dataKey="score"
                    stroke="#4338CA"
                    strokeWidth={2.5}
                    fill="url(#acadFill)"
                    activeDot={{ r: 5, fill: '#7C3AED' }}
                  />
                </AreaChart>
              </ResponsiveContainer>
            </div>
          )}
        </Card>
      </div>

      {/* 6 & 7. AI Recommendations + Priority Action Plan */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
        <Card className="lg:col-span-6 p-6">
          <div className="flex items-center justify-between mb-4">
            <div className="flex items-center gap-2">
              <BrainCircuit className="h-4 w-4 text-[#7C3AED]" />
              <h2 className="font-display text-base font-bold text-slate-900">AI Recommendations</h2>
            </div>
            <Badge variant="violet">Evidence-Grounded</Badge>
          </div>
          <div className="space-y-3">
            {recommendations.map((rec) => (
              <div key={rec.id} className="rounded-xl border border-slate-100 bg-slate-50/70 p-4">
                <div className="flex items-center justify-between gap-2">
                  <span className="text-xs font-semibold text-slate-900">{rec.title}</span>
                  <Badge variant={rec.priority === 'High' ? 'rose' : 'amber'}>{rec.priority}</Badge>
                </div>
                <p className="mt-1.5 text-xs leading-relaxed text-slate-600">{rec.insight}</p>
                <p className="mt-2 text-[11px] font-medium text-[#4338CA]">Source: {rec.source_evidence}</p>
              </div>
            ))}
          </div>
        </Card>

        <Card className="lg:col-span-6 p-6">
          <div className="flex items-center justify-between mb-4">
            <div>
              <h2 className="font-display text-base font-bold text-slate-900">Priority Action Plan</h2>
              <p className="text-xs text-slate-500">Click items to update progress in real time</p>
            </div>
            <Link to="/app/insights" className="text-xs font-semibold text-[#4338CA] hover:underline">
              Manage All
            </Link>
          </div>
          {action_plan.length === 0 ? (
            <EmptyState
              icon={<CheckCircle2 className="h-5 w-5" />}
              title="No action items yet"
              description="Add personalized development tasks in AI Insights."
              action={<Link to="/app/insights"><Button size="sm">Create Action</Button></Link>}
            />
          ) : (
            <div className="space-y-2.5">
              {action_plan.map((item) => (
                <button
                  key={item.id}
                  onClick={() => handleToggleAction(item.id, item.completed)}
                  className="flex w-full items-start gap-3 rounded-xl border border-slate-100 bg-white p-3.5 text-left hover:border-indigo-200 transition-colors cursor-pointer"
                >
                  {item.completed ? (
                    <CheckCircle2 className="h-5 w-5 text-emerald-500 shrink-0 mt-0.5" />
                  ) : (
                    <Circle className="h-5 w-5 text-slate-300 shrink-0 mt-0.5" />
                  )}
                  <div className="flex-1 min-w-0">
                    <p className={`text-xs font-semibold ${item.completed ? 'line-through text-slate-400' : 'text-slate-900'}`}>
                      {item.title}
                    </p>
                    <div className="mt-1 flex flex-wrap items-center gap-2 text-[11px] text-slate-500">
                      <span className="inline-flex items-center gap-1">
                        <Clock className="h-3 w-3" /> {item.estimated_time}
                      </span>
                      <span>•</span>
                      <span>{item.due_label}</span>
                    </div>
                  </div>
                  <Badge variant={item.completed ? 'emerald' : item.priority === 'High' ? 'rose' : 'amber'}>
                    {item.completed ? 'Done' : item.priority}
                  </Badge>
                </button>
              ))}
            </div>
          )}
        </Card>
      </div>

      {/* 8 & 9. Recent Activity + Upcoming Goals (DB CRUD) */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
        <Card className="lg:col-span-7 p-6">
          <h2 className="font-display text-base font-bold text-slate-900 mb-4">Recent Activity</h2>
          {recent_activity.length === 0 ? (
            <p className="text-xs text-slate-500 py-6 text-center">No activity logged yet. Your actions will appear here.</p>
          ) : (
            <div className="divide-y divide-slate-100">
              {recent_activity.map((act) => (
                <div key={act.id} className="py-3 first:pt-0 last:pb-0 flex items-center justify-between gap-4">
                  <div>
                    <p className="text-xs font-semibold text-slate-800">{act.title}</p>
                    <p className="text-[11px] text-slate-500 mt-0.5">{act.detail}</p>
                  </div>
                  <span className="text-[11px] text-slate-400 whitespace-nowrap">{act.timestamp_label}</span>
                </div>
              ))}
            </div>
          )}
        </Card>

        <Card className="lg:col-span-5 p-6">
          <div className="flex items-center justify-between mb-4">
            <h2 className="font-display text-base font-bold text-slate-900">Upcoming Goals</h2>
            <Button size="sm" variant="outline" onClick={handleNewGoal}>
              <Plus className="h-3.5 w-3.5" /> Add Goal
            </Button>
          </div>
          {upcoming_goals.length === 0 ? (
            <p className="text-xs text-slate-500 py-6 text-center">No goals defined yet. Add a target milestone to track.</p>
          ) : (
            <div className="space-y-4">
              {upcoming_goals.map((g) => (
                <div key={g.id} className="group">
                  <div className="flex items-center justify-between text-xs mb-1.5">
                    <span className="font-semibold text-slate-800">{g.title}</span>
                    <div className="flex items-center gap-2">
                      <span className="tabular-nums text-slate-500">
                        {g.current} / {g.target} {g.unit}
                      </span>
                      <button
                        onClick={() => handleEditGoal(g)}
                        className="text-slate-300 hover:text-indigo-600 cursor-pointer"
                        aria-label="Edit goal"
                      >
                        <Pencil className="h-3.5 w-3.5" />
                      </button>
                      <button
                        onClick={() => handleDeleteGoal(g.id)}
                        className="text-slate-300 hover:text-rose-600 cursor-pointer"
                        aria-label="Delete goal"
                      >
                        <Trash2 className="h-3.5 w-3.5" />
                      </button>
                    </div>
                  </div>
                  <ProgressBar value={g.current} max={g.target} color={g.completed ? 'emerald' : 'violet'} />
                </div>
              ))}
            </div>
          )}
        </Card>
      </div>

      <Modal open={goalModalOpen} onClose={() => setGoalModalOpen(false)} title={editingGoalId === null ? 'Create Career Goal' : 'Edit Career Goal'}>
        <form onSubmit={handleSaveGoal} className="space-y-4">
          <div>
            <label className="block text-xs font-semibold text-slate-700 mb-1">Goal Title</label>
            <input value={goalTitle} onChange={(e) => setGoalTitle(e.target.value)} placeholder="e.g., Complete 3 system design mocks" className="w-full rounded-xl border border-slate-200 px-3 py-2 text-sm" required />
          </div>
          <div className="grid grid-cols-2 gap-3">
            <div>
              <label className="block text-xs font-semibold text-slate-700 mb-1">Current Value</label>
              <input type="number" min={0} value={goalCurrent} onChange={(e) => setGoalCurrent(e.target.value)} className="w-full rounded-xl border border-slate-200 px-3 py-2 text-sm" />
            </div>
            <div>
              <label className="block text-xs font-semibold text-slate-700 mb-1">Target Value</label>
              <input type="number" min={1} value={goalTarget} onChange={(e) => setGoalTarget(e.target.value)} className="w-full rounded-xl border border-slate-200 px-3 py-2 text-sm" required />
            </div>
            <div>
              <label className="block text-xs font-semibold text-slate-700 mb-1">Unit</label>
              <input value={goalUnit} onChange={(e) => setGoalUnit(e.target.value)} placeholder="sessions / % / pts" className="w-full rounded-xl border border-slate-200 px-3 py-2 text-sm" />
            </div>
          </div>
          {editingGoalId === null && (
            <div>
              <label className="block text-xs font-semibold text-slate-700 mb-1">Due Date</label>
              <input type="date" value={goalDueDate} onChange={(e) => setGoalDueDate(e.target.value)} className="w-full rounded-xl border border-slate-200 px-3 py-2 text-sm" />
            </div>
          )}
          <div className="flex justify-end gap-2">
            <Button type="button" variant="outline" onClick={() => setGoalModalOpen(false)}>Cancel</Button>
            <Button type="submit">{editingGoalId === null ? 'Save Goal' : 'Update Goal'}</Button>
          </div>
        </form>
      </Modal>
    </motion.div>
  );
}
