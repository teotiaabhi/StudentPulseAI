import React, { useCallback, useEffect, useMemo, useState } from 'react';
import {
  Bar,
  BarChart,
  CartesianGrid,
  Legend,
  PolarAngleAxis,
  PolarGrid,
  PolarRadiusAxis,
  Radar,
  RadarChart,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts';
import { AlertTriangle, CheckCircle2, FileCheck2, Pencil, Plus, ShieldCheck, Target, Trash2 } from 'lucide-react';
import { Badge, Button, Card, EmptyState, Modal, ProgressBar, Skeleton } from '@/components/ui/Primitives';
import { useApp } from '@/context/AppContext';
import { api } from '@/services/api';
import type { SkillMetric } from '@/types';

const CATEGORIES = ['All', 'Programming', 'Cybersecurity', 'Databases', 'Cloud Computing', 'Communication', 'Problem Solving'];

export default function SkillsPage() {
  const { dataMode, toast } = useApp();
  const [loading, setLoading] = useState(true);
  const [targetRole, setTargetRole] = useState('Software Engineer');
  const [skills, setSkills] = useState<SkillMetric[]>([]);
  const [radarData, setRadarData] = useState<{ skill: string; verified: number; self_reported: number; target: number }[]>([]);
  const [categoryDist, setCategoryDist] = useState<{ category: string; verified_avg: number; count: number }[]>([]);
  const [categoryFilter, setCategoryFilter] = useState('All');

  // Skill Add/Edit Modal
  const [skillModalOpen, setSkillModalOpen] = useState(false);
  const [editingSkillId, setEditingSkillId] = useState<number | null>(null);
  const [skillName, setSkillName] = useState('');
  const [skillCategory, setSkillCategory] = useState('Programming');
  const [selfLevel, setSelfLevel] = useState(65);

  // Evidence Modal
  const [evidenceSkill, setEvidenceSkill] = useState<SkillMetric | null>(null);
  const [evTitle, setEvTitle] = useState('');
  const [evType, setEvType] = useState('certification');
  const [evScore, setEvScore] = useState('78');

  const loadSkills = useCallback(async () => {
    try {
      const res = await api.getSkills();
      setTargetRole(res.target_role);
      setSkills(res.skills);
      setRadarData(res.radar_data);
      setCategoryDist(res.category_distribution);
    } catch {
      toast('Could not load skill intelligence', 'error');
    } finally {
      setLoading(false);
    }
  }, [toast]);

  useEffect(() => {
    loadSkills();
  }, [dataMode, loadSkills]);

  const filteredSkills = useMemo(
    () => (categoryFilter === 'All' ? skills : skills.filter((s) => s.category === categoryFilter)),
    [skills, categoryFilter]
  );

  const openAddSkill = () => {
    setEditingSkillId(null);
    setSkillName('');
    setSkillCategory('Programming');
    setSelfLevel(60);
    setSkillModalOpen(true);
  };

  const openEditSkill = (sk: SkillMetric) => {
    setEditingSkillId(sk.id);
    setSkillName(sk.name);
    setSkillCategory(sk.category);
    setSelfLevel(sk.self_reported_level);
    setSkillModalOpen(true);
  };

  const handleSaveSkill = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!skillName.trim()) return;
    try {
      if (editingSkillId) {
        await api.updateSkill(editingSkillId, {
          name: skillName.trim(),
          category: skillCategory,
          self_reported_level: selfLevel,
        });
        toast('Skill updated', 'success');
      } else {
        await api.createSkill({ name: skillName.trim(), category: skillCategory, self_reported_level: selfLevel });
        toast('Skill claim saved (unverified until evidence is attached)', 'info');
      }
      setSkillModalOpen(false);
      await loadSkills();
    } catch (err) {
      toast(err instanceof Error ? err.message : 'Failed to save skill', 'error');
    }
  };

  const handleDeleteSkill = async (sk: SkillMetric) => {
    const prompt = dataMode === 'demo'
      ? `Delete Demo skill "${sk.name}" and its sample evidence from this tab session?`
      : `Delete skill "${sk.name}" and all its linked evidence?`;
    if (!window.confirm(prompt)) return;
    try {
      await api.deleteSkill(sk.id);
      toast(`Deleted ${sk.name}`, 'info');
      await loadSkills();
    } catch {
      toast('Failed to delete skill', 'error');
    }
  };

  const handleAddEvidence = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!evidenceSkill || !evTitle.trim()) return;
    try {
      await api.addSkillEvidence(evidenceSkill.id, {
        source_type: evType,
        title: evTitle.trim(),
        score_contribution: Number(evScore),
        recorded_at: new Date().toISOString().slice(0, 10),
      });
      toast(`Evidence added for ${evidenceSkill.name}; it remains unverified until linked to a trusted record.`, 'info');
      setEvidenceSkill(null);
      setEvTitle('');
      await loadSkills();
    } catch {
      toast('Failed to attach evidence', 'error');
    }
  };

  const handleDeleteEvidence = async (skillId: number, evidenceId: number) => {
    if (!window.confirm('Remove this evidence artifact from the skill?')) return;
    try {
      await api.deleteSkillEvidence(skillId, evidenceId);
      toast('Evidence removed', 'info');
      await loadSkills();
    } catch {
      toast('Failed to delete evidence', 'error');
    }
  };

  if (loading) {
    return (
      <div className="space-y-5">
        <Skeleton className="h-24 w-full" />
        <Skeleton className="h-80 w-full" />
      </div>
    );
  }

  return (
    <div className="space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div>
          <h1 className="font-display text-2xl font-bold text-slate-900">Skill Intelligence</h1>
          <p className="text-sm text-slate-500 mt-0.5">
            Only server-linked assessment and project records contribute to the verified score. Those records reflect saved entries, not independent institutional verification.
          </p>
        </div>
        <Button onClick={openAddSkill}>
          <Plus className="h-4 w-4" /> Add Skill Claim
        </Button>
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
        <Card className="lg:col-span-6 p-6">
          <div className="flex items-center justify-between mb-3">
            <div>
              <h2 className="font-display text-base font-bold text-slate-900">Verified vs. {targetRole} Benchmark</h2>
              <p className="text-xs text-slate-500">Radar gap comparison across target role competencies</p>
            </div>
            <Badge variant="indigo">Radar</Badge>
          </div>
          <div className="h-72">
            <ResponsiveContainer width="100%" height="100%">
              <RadarChart data={radarData}>
                <PolarGrid stroke="#E2E8F0" />
                <PolarAngleAxis dataKey="skill" tick={{ fontSize: 11, fill: '#334155' }} />
                <PolarRadiusAxis domain={[0, 100]} tick={{ fontSize: 10 }} />
                <Radar name="Target Benchmark" dataKey="target" stroke="#94A3B8" fill="#94A3B8" fillOpacity={0.12} />
                <Radar name="Verified Evidence" dataKey="verified" stroke="#4338CA" fill="#4338CA" fillOpacity={0.3} />
                <Legend wrapperStyle={{ fontSize: 12 }} />
                <Tooltip contentStyle={{ borderRadius: 12, fontSize: 12 }} />
              </RadarChart>
            </ResponsiveContainer>
          </div>
        </Card>

        <Card className="lg:col-span-6 p-6">
          <div className="flex items-center justify-between mb-3">
            <div>
              <h2 className="font-display text-base font-bold text-slate-900">Category Proficiency Distribution</h2>
              <p className="text-xs text-slate-500">Average verified mastery per technical domain</p>
            </div>
            <Badge variant="violet">Verified Only</Badge>
          </div>
          {categoryDist.length === 0 ? (
            <p className="py-24 text-center text-xs text-slate-500">Add skills and attach evidence to visualize category distribution.</p>
          ) : (
            <div className="h-72">
              <ResponsiveContainer width="100%" height="100%">
                <BarChart data={categoryDist} margin={{ top: 10, right: 12, left: -12, bottom: 16 }}>
                  <CartesianGrid strokeDasharray="3 3" stroke="#E2E8F0" vertical={false} />
                  <XAxis dataKey="category" tick={{ fontSize: 10, fill: '#475569' }} interval={0} angle={-15} textAnchor="end" />
                  <YAxis domain={[0, 100]} tick={{ fontSize: 11, fill: '#64748B' }} />
                  <Tooltip contentStyle={{ borderRadius: 12, fontSize: 12 }} />
                  <Bar dataKey="verified_avg" name="Verified Avg %" fill="#7C3AED" radius={[6, 6, 0, 0]} barSize={28} />
                </BarChart>
              </ResponsiveContainer>
            </div>
          )}
        </Card>
      </div>

      <div className="flex flex-wrap gap-2">
        {CATEGORIES.map((cat) => (
          <button
            key={cat}
            onClick={() => setCategoryFilter(cat)}
            className={`rounded-full px-3.5 py-1.5 text-xs font-medium border cursor-pointer transition-colors ${
              categoryFilter === cat
                ? 'bg-[#4338CA] text-white border-[#4338CA]'
                : 'bg-white text-slate-600 border-slate-200 hover:bg-slate-50'
            }`}
          >
            {cat}
          </button>
        ))}
      </div>

      {filteredSkills.length === 0 ? (
        <EmptyState
          icon={<Target className="h-5 w-5" />}
          title="No skills in this category"
          description="Add a skill claim and link a saved assessment or completed project to calculate its system-linked score."
          action={<Button size="sm" onClick={openAddSkill}>Add Skill Claim</Button>}
        />
      ) : (
        <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
          {filteredSkills.map((sk) => {
            const verified = sk.verified_level !== null;
            return (
              <Card key={sk.id} className="p-5 flex flex-col justify-between">
                <div>
                  <div className="flex items-start justify-between gap-2">
                    <div>
                      <div className="flex items-center gap-2">
                        <h3 className="font-display text-base font-bold text-slate-900">{sk.name}</h3>
                        <Badge variant="neutral">{sk.category}</Badge>
                      </div>
                      <p className="text-xs text-slate-500 mt-1">
                        Self-reported baseline: <span className="font-semibold text-slate-700 tabular-nums">{sk.self_reported_level}%</span>
                      </p>
                    </div>
                    <div className="flex items-center gap-1">
                      <Badge variant={verified ? 'emerald' : 'amber'}>
                        {verified ? <ShieldCheck className="h-3 w-3" /> : <AlertTriangle className="h-3 w-3" />}
                        {sk.verification_status}
                      </Badge>
                    </div>
                  </div>

                  <div className="mt-4">
                    <div className="flex items-center justify-between text-xs mb-1.5">
                      <span className="font-medium text-slate-700">Verified Evidence Score</span>
                      <span className="font-bold tabular-nums text-slate-900">
                        {sk.verified_level !== null ? `${sk.verified_level}%` : '0% (Needs Proof)'}
                      </span>
                    </div>
                    <ProgressBar value={sk.verified_level ?? 0} color={verified ? 'emerald' : 'amber'} />
                  </div>

                  <div className="mt-4 space-y-1.5">
                    <p className="text-[11px] font-semibold uppercase tracking-wider text-slate-400">
                      Linked Evidence ({sk.evidences.length}) · {sk.evidence_count} counted
                    </p>
                    {sk.evidences.length === 0 ? (
                      <p className="text-xs text-amber-700 bg-amber-50/70 rounded-lg px-3 py-2 border border-amber-100">
                        Not counted toward the score until linked to a server-managed assessment or project record.
                      </p>
                    ) : (
                      sk.evidences.map((ev) => (
                        <div key={ev.id} className="flex items-center justify-between text-xs rounded-lg bg-slate-50 px-3 py-2 border border-slate-100">
                          <span className="flex items-center gap-1.5 text-slate-700 truncate">
                            {ev.verified && !ev.review_required ? (
                              <CheckCircle2 className="h-3.5 w-3.5 text-emerald-500 shrink-0" />
                            ) : (
                              <AlertTriangle className="h-3.5 w-3.5 text-amber-500 shrink-0" />
                            )}
                            <span className="truncate">
                              {ev.title} · {ev.review_required ? 'needs review' : ev.verified ? 'system-linked' : 'unverified'}
                            </span>
                          </span>
                          <div className="flex items-center gap-2 ml-2 shrink-0">
                            <span className="font-semibold tabular-nums text-slate-600">{ev.score_contribution}%</span>
                            <button
                              onClick={() => handleDeleteEvidence(sk.id, ev.id)}
                              className="text-slate-400 hover:text-rose-600 cursor-pointer"
                              aria-label="Remove evidence"
                            >
                              <Trash2 className="h-3.5 w-3.5" />
                            </button>
                          </div>
                        </div>
                      ))
                    )}
                  </div>
                </div>

                <div className="mt-4 pt-3 border-t border-slate-100 flex items-center justify-between">
                  <div className="flex items-center gap-1">
                    <button
                      onClick={() => openEditSkill(sk)}
                      className="rounded-lg p-1.5 text-slate-400 hover:bg-slate-100 hover:text-slate-700 cursor-pointer"
                      aria-label="Edit skill"
                    >
                      <Pencil className="h-4 w-4" />
                    </button>
                    <button
                      onClick={() => handleDeleteSkill(sk)}
                      className="rounded-lg p-1.5 text-slate-400 hover:bg-rose-50 hover:text-rose-600 cursor-pointer"
                      aria-label="Delete skill"
                    >
                      <Trash2 className="h-4 w-4" />
                    </button>
                  </div>
                  <Button size="sm" variant="outline" onClick={() => setEvidenceSkill(sk)}>
                    <FileCheck2 className="h-3.5 w-3.5" /> Attach Evidence
                  </Button>
                </div>
              </Card>
            );
          })}
        </div>
      )}

      <Modal
        open={skillModalOpen}
        onClose={() => setSkillModalOpen(false)}
        title={editingSkillId ? 'Edit Skill Claim' : 'Add Skill Claim'}
        subtitle="New skills start as Unverified until linked to concrete evidence"
      >
        <form onSubmit={handleSaveSkill} className="space-y-4">
          <div>
            <label className="block text-xs font-semibold text-slate-700 mb-1">Skill Name</label>
            <input value={skillName} onChange={(e) => setSkillName(e.target.value)} placeholder="e.g., Docker, Incident Response" className="w-full rounded-xl border border-slate-200 px-3 py-2 text-sm" required />
          </div>
          <div>
            <label className="block text-xs font-semibold text-slate-700 mb-1">Category</label>
            <select value={skillCategory} onChange={(e) => setSkillCategory(e.target.value)} className="w-full rounded-xl border border-slate-200 px-3 py-2 text-sm bg-white">
              {CATEGORIES.filter((c) => c !== 'All').map((c) => (
                <option key={c}>{c}</option>
              ))}
            </select>
          </div>
          <div>
            <label className="block text-xs font-semibold text-slate-700 mb-1">Self-Reported Familiarity: {selfLevel}%</label>
            <input type="range" min={10} max={100} value={selfLevel} onChange={(e) => setSelfLevel(Number(e.target.value))} className="w-full accent-[#4338CA]" />
          </div>
          <div className="flex justify-end gap-2">
            <Button type="button" variant="outline" onClick={() => setSkillModalOpen(false)}>Cancel</Button>
            <Button type="submit">{editingSkillId ? 'Update Skill' : 'Save Skill'}</Button>
          </div>
        </form>
      </Modal>

      <Modal
        open={Boolean(evidenceSkill)}
        onClose={() => setEvidenceSkill(null)}
        title={`Attach Evidence — ${evidenceSkill?.name || ''}`}
        subtitle={dataMode === 'demo'
          ? 'Demo evidence is a sample record and will remain unverified.'
          : 'Provide a verified lab, certification, or activity outcome'}
      >
        <form onSubmit={handleAddEvidence} className="space-y-4">
          <div>
            <label className="block text-xs font-semibold text-slate-700 mb-1">Evidence Type</label>
            <select value={evType} onChange={(e) => setEvType(e.target.value)} className="w-full rounded-xl border border-slate-200 px-3 py-2 text-sm bg-white">
              <option value="certification">Certification</option>
              <option value="activity">Hands-on Lab / CTF</option>
              <option value="assessment">Assessment</option>
              <option value="project">Project</option>
            </select>
          </div>
          <div>
            <label className="block text-xs font-semibold text-slate-700 mb-1">Evidence Title / Proof</label>
            <input value={evTitle} onChange={(e) => setEvTitle(e.target.value)} placeholder="e.g., AWS Cloud Practitioner Lab (85%)" className="w-full rounded-xl border border-slate-200 px-3 py-2 text-sm" required />
          </div>
          <div>
            <label className="block text-xs font-semibold text-slate-700 mb-1">Demonstrated Proficiency Score (0-100)</label>
            <input type="number" min={0} max={100} value={evScore} onChange={(e) => setEvScore(e.target.value)} className="w-full rounded-xl border border-slate-200 px-3 py-2 text-sm" required />
          </div>
          <div className="flex justify-end gap-2">
            <Button type="button" variant="outline" onClick={() => setEvidenceSkill(null)}>Cancel</Button>
            <Button type="submit">Verify Evidence</Button>
          </div>
        </form>
      </Modal>
    </div>
  );
}
