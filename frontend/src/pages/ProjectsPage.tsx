import React, { useCallback, useEffect, useState } from 'react';
import { useSearchParams } from 'react-router-dom';
import { CheckCircle2, ExternalLink, FolderGit2, GitBranch, Pencil, Plus, Sparkles, Trash2 } from 'lucide-react';
import { Badge, Button, Card, EmptyState, Modal, ProgressBar, Skeleton } from '@/components/ui/Primitives';
import { useApp } from '@/context/AppContext';
import { api } from '@/services/api';
import type { ProjectItem } from '@/types';

export default function ProjectsPage() {
  const { dataMode, toast } = useApp();
  const [searchParams] = useSearchParams();
  const [loading, setLoading] = useState(true);
  const [projects, setProjects] = useState<ProjectItem[]>([]);
  const [detailProject, setDetailProject] = useState<ProjectItem | null>(null);
  const [formOpen, setFormOpen] = useState(false);
  const [editingId, setEditingId] = useState<number | null>(null);

  // Form state
  const [name, setName] = useState('');
  const [description, setDescription] = useState('');
  const [technologies, setTechnologies] = useState('');
  const [githubUrl, setGithubUrl] = useState('');
  const [liveUrl, setLiveUrl] = useState('');
  const [status, setStatus] = useState('Completed');
  const [skillsDemonstrated, setSkillsDemonstrated] = useState('');
  const [evidenceSummary, setEvidenceSummary] = useState('');
  const [outcomes, setOutcomes] = useState('');
  const [attachmentLabel, setAttachmentLabel] = useState('');
  const [attachmentUrl, setAttachmentUrl] = useState('');
  const [saving, setSaving] = useState(false);

  const loadProjects = useCallback(async () => {
    try {
      const res = await api.getProjects();
      setProjects(res.projects);
      const sel = searchParams.get('selected');
      if (sel) {
        try {
          const item = await api.getProject(Number(sel));
          setDetailProject(item);
        } catch {
          // ignore invalid selected id
        }
      }
    } catch {
      toast('Failed to load projects', 'error');
    } finally {
      setLoading(false);
    }
  }, [searchParams, toast]);

  useEffect(() => {
    loadProjects();
  }, [dataMode, loadProjects]);

  const handleOpenDetail = async (id: number) => {
    try {
      const fresh = await api.getProject(id);
      setDetailProject(fresh);
    } catch {
      toast('Could not load project details', 'error');
    }
  };

  const openCreate = () => {
    setEditingId(null);
    setName('');
    setDescription('');
    setTechnologies('');
    setGithubUrl('');
    setLiveUrl('');
    setStatus('Completed');
    setSkillsDemonstrated('Python, SQL');
    setEvidenceSummary('');
    setOutcomes('');
    setAttachmentLabel('');
    setAttachmentUrl('');
    setFormOpen(true);
  };

  const openEdit = (p: ProjectItem) => {
    setEditingId(p.id);
    setName(p.name);
    setDescription(p.description);
    setTechnologies(p.technologies.join(', '));
    setGithubUrl(p.github_url);
    setLiveUrl(p.live_url);
    setStatus(p.status);
    setSkillsDemonstrated(p.skills_demonstrated.join(', '));
    setEvidenceSummary(p.evidence_summary);
    setOutcomes(p.outcomes);
    setAttachmentLabel(p.evidence_attachments[0]?.label || '');
    setAttachmentUrl(p.evidence_attachments[0]?.url || '');
    setFormOpen(true);
  };

  const handleDelete = async (p: ProjectItem) => {
    const prompt = dataMode === 'demo'
      ? `Delete Demo project "${p.name}" from this tab session?`
      : `Delete project "${p.name}"? Any verified skill evidence linked from this project will also be removed.`;
    if (!window.confirm(prompt)) {
      return;
    }
    try {
      await api.deleteProject(p.id);
      toast('Project deleted', 'info');
      if (detailProject?.id === p.id) setDetailProject(null);
      await loadProjects();
    } catch (err) {
      toast(err instanceof Error ? err.message : 'Failed to delete project', 'error');
    }
  };

  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!name.trim() || !description.trim()) return;
    setSaving(true);
    const payload = {
      name: name.trim(),
      description: description.trim(),
      technologies: technologies.split(',').map((s) => s.trim()).filter(Boolean),
      github_url: githubUrl.trim(),
      live_url: liveUrl.trim(),
      status,
      skills_demonstrated: skillsDemonstrated.split(',').map((s) => s.trim()).filter(Boolean),
      evidence_summary: evidenceSummary.trim(),
      evidence_attachments: attachmentLabel.trim()
        ? [{ label: attachmentLabel.trim(), url: attachmentUrl.trim() || 'https://github.com', type: 'Evidence' }]
        : [],
      outcomes: outcomes.trim(),
    };
    try {
      if (editingId) {
        await api.updateProject(editingId, payload);
        toast(dataMode === 'demo' ? 'Demo project updated; it was not evaluated or verified.' : 'Project updated and re-evaluated', dataMode === 'demo' ? 'info' : 'success');
      } else {
        await api.createProject(payload);
        toast(dataMode === 'demo' ? 'Demo project added to this tab session; no skill evidence was verified.' : 'Project added and mapped to verified skills', dataMode === 'demo' ? 'info' : 'success');
      }
      setFormOpen(false);
      await loadProjects();
    } catch (err) {
      toast(err instanceof Error ? err.message : 'Unable to save project', 'error');
    } finally {
      setSaving(false);
    }
  };

  if (loading) {
    return (
      <div className="grid grid-cols-1 md:grid-cols-2 gap-5">
        <Skeleton className="h-64" />
        <Skeleton className="h-64" />
      </div>
    );
  }

  return (
    <div className="space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div>
          <h1 className="font-display text-2xl font-bold text-slate-900">Projects & Evidence</h1>
          <p className="text-sm text-slate-500 mt-0.5">
            Showcase shipped work, attach technical proof, and turn project outcomes into verified skill evidence.
          </p>
        </div>
        <Button onClick={openCreate}>
          <Plus className="h-4 w-4" /> Add Project
        </Button>
      </div>

      {projects.length === 0 ? (
        <EmptyState
          icon={<FolderGit2 className="h-5 w-5" />}
          title="No projects tracked yet"
          description="Add a completed or in-progress project with repository links and demonstrated skills."
          action={<Button onClick={openCreate}>Add Your First Project</Button>}
        />
      ) : (
        <div className="grid grid-cols-1 md:grid-cols-2 gap-5">
          {projects.map((p) => (
            <Card key={p.id} className="p-6 flex flex-col justify-between">
              <div>
                <div className="flex items-start justify-between gap-3">
                  <div className="min-w-0">
                    <div className="flex flex-wrap items-center gap-2">
                      <h2 className="font-display text-lg font-bold text-slate-900 truncate">{p.name}</h2>
                      <Badge variant={p.status === 'Completed' ? 'emerald' : 'amber'}>{p.status}</Badge>
                    </div>
                  </div>
                  <div className="flex items-center gap-1 shrink-0">
                    <button
                      onClick={() => openEdit(p)}
                      className="rounded-lg p-1.5 text-slate-400 hover:bg-slate-100 hover:text-slate-700 cursor-pointer"
                      aria-label="Edit project"
                    >
                      <Pencil className="h-4 w-4" />
                    </button>
                    <button
                      onClick={() => handleDelete(p)}
                      className="rounded-lg p-1.5 text-slate-400 hover:bg-rose-50 hover:text-rose-600 cursor-pointer"
                      aria-label="Delete project"
                    >
                      <Trash2 className="h-4 w-4" />
                    </button>
                  </div>
                </div>

                <p className="mt-2.5 text-xs sm:text-sm text-slate-600 leading-relaxed line-clamp-3">{p.description}</p>

                <div className="mt-4 flex flex-wrap gap-1.5">
                  {p.technologies.map((tech) => (
                    <Badge key={tech} variant="neutral">{tech}</Badge>
                  ))}
                </div>

                <div className="mt-4 rounded-xl bg-slate-50 p-3 border border-slate-100">
                  <div className="flex items-center justify-between text-xs mb-1.5">
                    <span className="font-semibold text-slate-700 flex items-center gap-1">
                      <Sparkles className="h-3.5 w-3.5 text-[#7C3AED]" /> Evidence Evaluation
                    </span>
                    <span className="font-bold tabular-nums text-slate-900">{p.evaluation_score ?? 0}/100</span>
                  </div>
                  <ProgressBar value={p.evaluation_score ?? 0} color={(p.evaluation_score ?? 0) >= 80 ? 'emerald' : 'indigo'} />
                </div>

                <div className="mt-3 flex flex-wrap items-center gap-1.5 text-[11px] text-slate-500">
                  <span className="font-semibold text-slate-700">Skills verified:</span>
                  {p.skills_demonstrated.map((sk) => (
                    <Badge key={sk} variant="indigo">{sk}</Badge>
                  ))}
                </div>
              </div>

              <div className="mt-5 pt-4 border-t border-slate-100 flex items-center justify-between gap-3">
                <div className="flex items-center gap-3">
                  {p.github_url && (
                    <a href={p.github_url} target="_blank" rel="noreferrer" className="inline-flex items-center gap-1 text-xs font-medium text-slate-600 hover:text-slate-900">
                      <GitBranch className="h-3.5 w-3.5" /> GitHub
                    </a>
                  )}
                  {p.live_url && (
                    <a href={p.live_url} target="_blank" rel="noreferrer" className="inline-flex items-center gap-1 text-xs font-medium text-[#4338CA] hover:underline">
                      <ExternalLink className="h-3.5 w-3.5" /> Live
                    </a>
                  )}
                </div>
                <Button size="sm" variant="outline" onClick={() => handleOpenDetail(p.id)}>
                  View Details
                </Button>
              </div>
            </Card>
          ))}
        </div>
      )}

      <Modal
        open={Boolean(detailProject)}
        onClose={() => setDetailProject(null)}
        title={detailProject?.name || ''}
        subtitle={detailProject ? `${detailProject.status} • Evidence Score: ${detailProject.evaluation_score ?? 0}/100` : ''}
      >
        {detailProject && (
          <div className="space-y-4 text-sm">
            <p className="text-slate-700 leading-relaxed">{detailProject.description}</p>
            {detailProject.outcomes && (
              <div className="rounded-xl bg-emerald-50/70 border border-emerald-100 p-3.5">
                <p className="text-xs font-semibold text-emerald-900">Measured Outcomes</p>
                <p className="text-xs text-emerald-800 mt-1">{detailProject.outcomes}</p>
              </div>
            )}
            {detailProject.evidence_summary && (
              <div>
                <p className="text-xs font-semibold text-slate-700 mb-1">Evidence Summary</p>
                <p className="text-xs text-slate-600">{detailProject.evidence_summary}</p>
              </div>
            )}
            {detailProject.evidence_attachments.length > 0 && (
              <div>
                <p className="text-xs font-semibold text-slate-700 mb-1.5">Supporting Artifacts</p>
                <div className="space-y-1.5">
                  {detailProject.evidence_attachments.map((att, idx) => (
                    <a key={idx} href={att.url} target="_blank" rel="noreferrer" className="flex items-center justify-between rounded-lg border border-slate-200 px-3 py-2 text-xs hover:bg-slate-50">
                      <span className="font-medium text-slate-800">{att.label}</span>
                      <Badge variant="indigo">{att.type}</Badge>
                    </a>
                  ))}
                </div>
              </div>
            )}
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 pt-2">
              <div className="rounded-xl bg-slate-50 p-3 border border-slate-100">
                <p className="text-xs font-semibold text-slate-800 mb-1.5">Evaluation Strengths</p>
                <ul className="space-y-1 text-xs text-slate-600">
                  {(detailProject.evaluation_notes?.strengths || []).map((s, i) => (
                    <li key={i} className="flex items-start gap-1.5">
                      <CheckCircle2 className="h-3.5 w-3.5 text-emerald-500 shrink-0 mt-0.5" />
                      <span>{s}</span>
                    </li>
                  ))}
                </ul>
              </div>
              <div className="rounded-xl bg-amber-50/50 p-3 border border-amber-100">
                <p className="text-xs font-semibold text-slate-800 mb-1.5">Suggested Enhancements</p>
                <ul className="space-y-1 text-xs text-slate-600">
                  {(detailProject.evaluation_notes?.gaps || ['No major evidence gaps detected.']).map((g, i) => (
                    <li key={i}>• {g}</li>
                  ))}
                </ul>
              </div>
            </div>
          </div>
        )}
      </Modal>

      <Modal
        open={formOpen}
        onClose={() => setFormOpen(false)}
        title={editingId ? 'Edit Project Evidence' : 'Add Project & Evidence'}
        subtitle="Completed projects automatically contribute verified evidence to demonstrated skills"
      >
        <form onSubmit={handleSave} className="space-y-3.5">
          <div>
            <label className="block text-xs font-semibold text-slate-700 mb-1">Project Name</label>
            <input value={name} onChange={(e) => setName(e.target.value)} className="w-full rounded-xl border border-slate-200 px-3 py-2 text-sm" required />
          </div>
          <div>
            <label className="block text-xs font-semibold text-slate-700 mb-1">Description</label>
            <textarea rows={2} value={description} onChange={(e) => setDescription(e.target.value)} className="w-full rounded-xl border border-slate-200 px-3 py-2 text-sm" required />
          </div>
          <div className="grid grid-cols-2 gap-3">
            <div>
              <label className="block text-xs font-semibold text-slate-700 mb-1">Technologies (comma separated)</label>
              <input value={technologies} onChange={(e) => setTechnologies(e.target.value)} placeholder="Python, FastAPI, Docker" className="w-full rounded-xl border border-slate-200 px-3 py-2 text-sm" />
            </div>
            <div>
              <label className="block text-xs font-semibold text-slate-700 mb-1">Status</label>
              <select value={status} onChange={(e) => setStatus(e.target.value)} className="w-full rounded-xl border border-slate-200 px-3 py-2 text-sm bg-white">
                <option>Completed</option>
                <option>In Progress</option>
                <option>Planned</option>
              </select>
            </div>
          </div>
          <div className="grid grid-cols-2 gap-3">
            <div>
              <label className="block text-xs font-semibold text-slate-700 mb-1">GitHub URL (https://...)</label>
              <input value={githubUrl} onChange={(e) => setGithubUrl(e.target.value)} placeholder="https://github.com/..." className="w-full rounded-xl border border-slate-200 px-3 py-2 text-sm" />
            </div>
            <div>
              <label className="block text-xs font-semibold text-slate-700 mb-1">Live URL (https://...)</label>
              <input value={liveUrl} onChange={(e) => setLiveUrl(e.target.value)} placeholder="https://..." className="w-full rounded-xl border border-slate-200 px-3 py-2 text-sm" />
            </div>
          </div>
          <div>
            <label className="block text-xs font-semibold text-slate-700 mb-1">Skills Demonstrated (comma separated)</label>
            <input value={skillsDemonstrated} onChange={(e) => setSkillsDemonstrated(e.target.value)} placeholder="Python, SQL" className="w-full rounded-xl border border-slate-200 px-3 py-2 text-sm" />
          </div>
          <div>
            <label className="block text-xs font-semibold text-slate-700 mb-1">Evidence Summary & Benchmarks</label>
            <input value={evidenceSummary} onChange={(e) => setEvidenceSummary(e.target.value)} placeholder="e.g., 18 pytest unit tests, <45ms latency" className="w-full rounded-xl border border-slate-200 px-3 py-2 text-sm" />
          </div>
          <div>
            <label className="block text-xs font-semibold text-slate-700 mb-1">Measured Outcomes</label>
            <input value={outcomes} onChange={(e) => setOutcomes(e.target.value)} placeholder="e.g., Reduced false positives by 32%" className="w-full rounded-xl border border-slate-200 px-3 py-2 text-sm" />
          </div>
          <div className="grid grid-cols-2 gap-3">
            <div>
              <label className="block text-xs font-semibold text-slate-700 mb-1">Supporting Attachment Label</label>
              <input value={attachmentLabel} onChange={(e) => setAttachmentLabel(e.target.value)} placeholder="Architecture Doc / Report" className="w-full rounded-xl border border-slate-200 px-3 py-2 text-sm" />
            </div>
            <div>
              <label className="block text-xs font-semibold text-slate-700 mb-1">Attachment URL</label>
              <input value={attachmentUrl} onChange={(e) => setAttachmentUrl(e.target.value)} placeholder="https://..." className="w-full rounded-xl border border-slate-200 px-3 py-2 text-sm" />
            </div>
          </div>
          <div className="flex justify-end gap-2 pt-2">
            <Button type="button" variant="outline" onClick={() => setFormOpen(false)}>Cancel</Button>
            <Button type="submit" disabled={saving}>{saving ? 'Evaluating...' : editingId ? 'Update Project' : 'Save & Evaluate'}</Button>
          </div>
        </form>
      </Modal>
    </div>
  );
}
