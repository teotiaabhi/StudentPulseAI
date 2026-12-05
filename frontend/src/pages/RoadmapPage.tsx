import React, { useCallback, useEffect, useState } from 'react';
import { Award, CheckCircle2, Circle, Compass, FolderGit2, Layers, Pencil, Plus, Trash2 } from 'lucide-react';
import { Badge, Button, Card, Modal, ProgressBar, Skeleton } from '@/components/ui/Primitives';
import { useApp } from '@/context/AppContext';
import { api } from '@/services/api';

export default function RoadmapPage() {
  const { user, dataMode, toast } = useApp();
  const [loading, setLoading] = useState(true);
  const [availableRoles, setAvailableRoles] = useState<string[]>([]);
  const [selectedRole, setSelectedRole] = useState(user?.target_role || 'Software Engineer');
  const [summary, setSummary] = useState('');
  const [comparison, setComparison] = useState<
    { skill: string; category: string; current_verified: number; target: number; met: boolean }[]
  >([]);
  const [milestones, setMilestones] = useState<
    {
      step: number;
      phase: string;
      title: string;
      description: string;
      required_skills: string[];
      recommended_project: string;
      certification: string;
      progress_percent: number;
      status: string;
    }[]
  >([]);
  const [customMilestones, setCustomMilestones] = useState<
    {
      id: number;
      target_role: string;
      phase: string;
      title: string;
      description: string;
      recommended_project: string;
      certification: string;
      completed: boolean;
    }[]
  >([]);

  const [addOpen, setAddOpen] = useState(false);
  const [editingMilestoneId, setEditingMilestoneId] = useState<number | null>(null);
  const [msPhase, setMsPhase] = useState('Portfolio Polish');
  const [msTitle, setMsTitle] = useState('');
  const [msDesc, setMsDesc] = useState('');
  const [msProject, setMsProject] = useState('');
  const [msCert, setMsCert] = useState('');

  const loadRoadmap = useCallback(async (role?: string) => {
    setLoading(true);
    try {
      const res = await api.getRoadmap(role);
      setAvailableRoles(res.available_roles);
      setSelectedRole(res.selected_role);
      setSummary(res.summary);
      setComparison(res.skill_comparison);
      setMilestones(res.milestones);
      setCustomMilestones(res.custom_milestones);
    } catch {
      toast('Failed to load career roadmap', 'error');
    } finally {
      setLoading(false);
    }
  }, [toast]);

  useEffect(() => {
    loadRoadmap(selectedRole);
  }, [dataMode, loadRoadmap, selectedRole]);

  const handleAddMilestone = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!msTitle.trim()) return;
    try {
      if (editingMilestoneId !== null) {
        await api.updateMilestone(editingMilestoneId, { title: msTitle.trim(), description: msDesc.trim() });
        toast('Custom milestone updated', 'success');
      } else {
        await api.createMilestone({
          target_role: selectedRole,
          phase: msPhase,
          title: msTitle.trim(),
          description: msDesc.trim(),
          recommended_project: msProject.trim(),
          certification: msCert.trim(),
        });
        toast('Custom milestone added', 'success');
      }
      setAddOpen(false);
      setEditingMilestoneId(null);
      setMsTitle('');
      setMsDesc('');
      setMsProject('');
      setMsCert('');
      await loadRoadmap(selectedRole);
    } catch {
      toast('Could not create milestone', 'error');
    }
  };

  const openNewMilestone = () => {
    setEditingMilestoneId(null);
    setMsPhase('Portfolio Polish');
    setMsTitle('');
    setMsDesc('');
    setMsProject('');
    setMsCert('');
    setAddOpen(true);
  };

  const openEditMilestone = (milestone: (typeof customMilestones)[number]) => {
    setEditingMilestoneId(milestone.id);
    setMsPhase(milestone.phase);
    setMsTitle(milestone.title);
    setMsDesc(milestone.description);
    setMsProject(milestone.recommended_project);
    setMsCert(milestone.certification);
    setAddOpen(true);
  };

  const handleToggleMilestone = async (id: number, current: boolean) => {
    try {
      await api.updateMilestone(id, { completed: !current });
      await loadRoadmap(selectedRole);
    } catch {
      toast('Could not update milestone', 'error');
    }
  };

  const handleDeleteMilestone = async (id: number) => {
    if (!window.confirm('Delete this custom milestone?')) return;
    try {
      await api.deleteMilestone(id);
      toast('Milestone deleted', 'info');
      await loadRoadmap(selectedRole);
    } catch {
      toast('Could not delete milestone', 'error');
    }
  };

  if (loading) {
    return (
      <div className="space-y-5">
        <Skeleton className="h-28 w-full" />
        <Skeleton className="h-80 w-full" />
      </div>
    );
  }

  return (
    <div className="space-y-6">
      <div className="flex flex-col md:flex-row md:items-center justify-between gap-4">
        <div>
          <h1 className="font-display text-2xl font-bold text-slate-900">Career Roadmap</h1>
          <p className="text-sm text-slate-500 mt-0.5">
            Compare your verified evidence against role requirements and manage your personal milestones.
          </p>
        </div>

        <div className="flex flex-wrap gap-2">
          {availableRoles.map((r) => (
            <button
              key={r}
              onClick={() => setSelectedRole(r)}
              className={`rounded-xl px-3.5 py-2 text-xs font-semibold border cursor-pointer transition-colors ${
                selectedRole === r
                  ? 'bg-[#4338CA] text-white border-[#4338CA]'
                  : 'bg-white text-slate-600 border-slate-200 hover:bg-slate-50'
              }`}
            >
              {r}
            </button>
          ))}
        </div>
      </div>

      <Card className="p-6 bg-gradient-to-r from-[#0F172A] to-indigo-950 text-white border-slate-800">
        <div className="flex items-start gap-3.5">
          <div className="rounded-xl bg-white/10 p-2.5 text-sky-300">
            <Compass className="h-5 w-5" />
          </div>
          <div>
            <Badge variant="dark" className="border-indigo-400/30 text-sky-300">Role Blueprint (Reference Benchmark)</Badge>
            <h2 className="mt-2 font-display text-xl font-bold">{selectedRole}</h2>
            <p className="mt-1 text-sm text-slate-300 max-w-3xl">{summary}</p>
          </div>
        </div>
      </Card>

      <Card className="p-6">
        <h3 className="font-display text-base font-bold text-slate-900 mb-4 flex items-center gap-2">
          <Layers className="h-4 w-4 text-[#4338CA]" /> Current Verified vs. Target Role Requirements
        </h3>
        <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
          {comparison.map((item) => (
            <div key={item.skill} className="rounded-xl border border-slate-100 bg-slate-50/70 p-4">
              <div className="flex items-center justify-between text-xs mb-2">
                <div>
                  <span className="font-semibold text-slate-900">{item.skill}</span>
                  <span className="text-slate-400 ml-2">({item.category})</span>
                </div>
                <Badge variant={item.met ? 'emerald' : 'amber'}>
                  {item.current_verified}% / {item.target}% target
                </Badge>
              </div>
              <ProgressBar value={item.current_verified} max={item.target} color={item.met ? 'emerald' : 'indigo'} />
            </div>
          ))}
        </div>
      </Card>

      {/* Personal Custom Milestones */}
      <Card className="p-6">
        <div className="flex items-center justify-between mb-4">
          <div>
            <h3 className="font-display text-base font-bold text-slate-900">Your Personal Milestones ({selectedRole})</h3>
            <p className="text-xs text-slate-500">{dataMode === 'demo' ? 'Saved for this browser tab session only' : 'Custom goals saved to your account'}</p>
          </div>
          <Button size="sm" onClick={openNewMilestone}>
            <Plus className="h-4 w-4" /> Add Milestone
          </Button>
        </div>
        {customMilestones.length === 0 ? (
          <p className="text-xs text-slate-500 py-4">No custom milestones added for {selectedRole} yet.</p>
        ) : (
          <div className="space-y-3">
            {customMilestones.map((cm) => (
              <div key={cm.id} className="flex items-start justify-between gap-4 rounded-xl border border-slate-200/80 p-4">
                <button onClick={() => handleToggleMilestone(cm.id, cm.completed)} className="flex items-start gap-3 text-left cursor-pointer flex-1">
                  {cm.completed ? (
                    <CheckCircle2 className="h-5 w-5 text-emerald-500 shrink-0 mt-0.5" />
                  ) : (
                    <Circle className="h-5 w-5 text-slate-300 shrink-0 mt-0.5" />
                  )}
                  <div>
                    <div className="flex items-center gap-2">
                      <Badge variant="violet">{cm.phase}</Badge>
                      <span className={`text-sm font-semibold ${cm.completed ? 'line-through text-slate-400' : 'text-slate-900'}`}>{cm.title}</span>
                    </div>
                    {cm.description && <p className="text-xs text-slate-600 mt-1">{cm.description}</p>}
                  </div>
                </button>
                <div className="flex items-center gap-1">
                  <button onClick={() => openEditMilestone(cm)} className="text-slate-400 hover:text-indigo-600 p-1 cursor-pointer" aria-label="Edit milestone">
                    <Pencil className="h-4 w-4" />
                  </button>
                  <button onClick={() => handleDeleteMilestone(cm.id)} className="text-slate-400 hover:text-rose-600 p-1 cursor-pointer" aria-label="Delete milestone">
                    <Trash2 className="h-4 w-4" />
                  </button>
                </div>
              </div>
            ))}
          </div>
        )}
      </Card>

      <div className="space-y-4">
        <h3 className="font-display text-base font-bold text-slate-900">Role Benchmark Timeline</h3>
        <div className="relative space-y-5 pl-6 before:absolute before:left-2.5 before:top-3 before:bottom-3 before:w-0.5 before:bg-slate-200">
          {milestones.map((ms) => (
            <div key={ms.step} className="relative">
              <span
                className={`absolute -left-6 top-5 flex h-5 w-5 items-center justify-center rounded-full border-2 ${
                  ms.status === 'Completed'
                    ? 'border-emerald-500 bg-emerald-500 text-white'
                    : ms.status === 'In Progress'
                      ? 'border-[#4338CA] bg-white text-[#4338CA]'
                      : 'border-slate-300 bg-white text-slate-400'
                }`}
              >
                {ms.status === 'Completed' ? <CheckCircle2 className="h-3 w-3" /> : <span className="text-[10px] font-bold">{ms.step}</span>}
              </span>

              <Card className="p-5 sm:p-6">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div className="flex items-center gap-2">
                    <Badge variant="indigo">Phase {ms.step}: {ms.phase}</Badge>
                    <Badge variant={ms.status === 'Completed' ? 'emerald' : ms.status === 'In Progress' ? 'violet' : 'neutral'}>
                      {ms.status}
                    </Badge>
                  </div>
                  <span className="text-xs font-bold tabular-nums text-slate-700">{ms.progress_percent}% Ready</span>
                </div>

                <h4 className="mt-3 font-display text-lg font-bold text-slate-900">{ms.title}</h4>
                <p className="mt-1 text-sm text-slate-600">{ms.description}</p>

                <div className="mt-4 grid grid-cols-1 sm:grid-cols-2 gap-3 text-xs">
                  <div className="rounded-xl bg-slate-50 p-3 border border-slate-100 flex items-start gap-2.5">
                    <FolderGit2 className="h-4 w-4 text-[#4338CA] shrink-0 mt-0.5" />
                    <div>
                      <p className="font-semibold text-slate-800">Recommended Project</p>
                      <p className="text-slate-600 mt-0.5">{ms.recommended_project}</p>
                    </div>
                  </div>
                  <div className="rounded-xl bg-slate-50 p-3 border border-slate-100 flex items-start gap-2.5">
                    <Award className="h-4 w-4 text-[#7C3AED] shrink-0 mt-0.5" />
                    <div>
                      <p className="font-semibold text-slate-800">Suggested Certification</p>
                      <p className="text-slate-600 mt-0.5">{ms.certification}</p>
                    </div>
                  </div>
                </div>
              </Card>
            </div>
          ))}
        </div>
      </div>

      <Modal open={addOpen} onClose={() => setAddOpen(false)} title={`${editingMilestoneId === null ? 'Add' : 'Edit'} Milestone — ${selectedRole}`}>
        <form onSubmit={handleAddMilestone} className="space-y-4">
          {editingMilestoneId === null && <div>
            <label className="block text-xs font-semibold text-slate-700 mb-1">Phase Label</label>
            <input value={msPhase} onChange={(e) => setMsPhase(e.target.value)} className="w-full rounded-xl border border-slate-200 px-3 py-2 text-sm" required />
          </div>}
          <div>
            <label className="block text-xs font-semibold text-slate-700 mb-1">Milestone Title</label>
            <input value={msTitle} onChange={(e) => setMsTitle(e.target.value)} placeholder="e.g., Deploy FastAPI app to Render/Fly" className="w-full rounded-xl border border-slate-200 px-3 py-2 text-sm" required />
          </div>
          <div>
            <label className="block text-xs font-semibold text-slate-700 mb-1">Description</label>
            <textarea rows={2} value={msDesc} onChange={(e) => setMsDesc(e.target.value)} className="w-full rounded-xl border border-slate-200 px-3 py-2 text-sm" />
          </div>
          {editingMilestoneId === null && (
            <div className="grid grid-cols-2 gap-3">
              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1">Project Idea</label>
                <input value={msProject} onChange={(e) => setMsProject(e.target.value)} className="w-full rounded-xl border border-slate-200 px-3 py-2 text-sm" />
              </div>
              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1">Certification</label>
                <input value={msCert} onChange={(e) => setMsCert(e.target.value)} className="w-full rounded-xl border border-slate-200 px-3 py-2 text-sm" />
              </div>
            </div>
          )}
          <div className="flex justify-end gap-2">
            <Button type="button" variant="outline" onClick={() => setAddOpen(false)}>Cancel</Button>
            <Button type="submit">{editingMilestoneId === null ? 'Save Milestone' : 'Update Milestone'}</Button>
          </div>
        </form>
      </Modal>
    </div>
  );
}
