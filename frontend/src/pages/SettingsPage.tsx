import React, { useEffect, useState } from 'react';
import { Bell, Lock, Save, User } from 'lucide-react';
import { Badge, Button, Card, ProgressBar, Skeleton } from '@/components/ui/Primitives';
import { useApp } from '@/context/AppContext';
import { api } from '@/services/api';
import type { UserProfile } from '@/types';

export default function SettingsPage() {
  const { user, dataMode, setUser, toast } = useApp();
  const [profile, setProfile] = useState<UserProfile | null>(null);
  const [loading, setLoading] = useState(true);
  const [fullName, setFullName] = useState('');
  const [headline, setHeadline] = useState('');
  const [bio, setBio] = useState('');
  const [college, setCollege] = useState('');
  const [degree, setDegree] = useState('');
  const [specialization, setSpecialization] = useState('');
  const [semester, setSemester] = useState(6);
  const [githubUrl, setGithubUrl] = useState('');
  const [linkedinUrl, setLinkedinUrl] = useState('');
  const [targetRole, setTargetRole] = useState('Software Engineer');
  const [careerGoals, setCareerGoals] = useState('');
  const [notifPrefs, setNotifPrefs] = useState<Record<string, boolean>>({});
  const [privacyPrefs, setPrivacyPrefs] = useState<Record<string, boolean>>({});
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    const load = async () => {
      try {
        const res = await api.getSettings();
        const u = res.user;
        setProfile(u);
        if (dataMode === 'real') setUser(u);
        setFullName(u.full_name);
        setHeadline(u.headline || '');
        setBio(u.bio || '');
        setCollege(u.college);
        setDegree(u.degree);
        setSpecialization(u.specialization || '');
        setSemester(u.semester);
        setGithubUrl(u.github_url || '');
        setLinkedinUrl(u.linkedin_url || '');
        setTargetRole(u.target_role);
        setCareerGoals(u.career_goals);
        setNotifPrefs(u.notification_prefs || {});
        setPrivacyPrefs(u.privacy_prefs || {});
      } catch {
        toast('Could not load settings', 'error');
      } finally {
        setLoading(false);
      }
    };
    load();
  }, [dataMode, setUser, toast]);

  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault();
    setSaving(true);
    try {
      const res = await api.updateSettings({
        full_name: fullName,
        headline,
        bio,
        college,
        degree,
        specialization,
        semester,
        github_url: githubUrl,
        linkedin_url: linkedinUrl,
        target_role: targetRole,
        career_goals: careerGoals,
        notification_prefs: notifPrefs,
        privacy_prefs: privacyPrefs,
      });
      setProfile(res.user);
      if (dataMode === 'real') setUser(res.user);
      toast('Profile & preferences saved', 'success');
    } catch (err) {
      toast(err instanceof Error ? err.message : 'Failed to save settings', 'error');
    } finally {
      setSaving(false);
    }
  };

  if (loading) {
    return (
      <div className="space-y-4">
        <Skeleton className="h-44" />
        <Skeleton className="h-44" />
      </div>
    );
  }

  const completeness = profile?.profile_completeness;

  return (
    <div className="space-y-6 max-w-4xl">
      <form onSubmit={handleSave} className="space-y-6">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
          <div>
            <h1 className="font-display text-2xl font-bold text-slate-900">Settings & Profile</h1>
            <p className="text-sm text-slate-500 mt-0.5">Manage your academic identity, target role, notifications, and security.</p>
          </div>
          <Button type="submit" disabled={saving}>
            <Save className="h-4 w-4" />
            {saving ? 'Saving...' : 'Save Changes'}
          </Button>
        </div>

        {dataMode === 'demo' && (
          <div className="rounded-xl border border-amber-200 bg-amber-50 px-4 py-3 text-xs text-amber-900">
            Demo profile values are session-only and isolated from your real account. They are cleared when this tab session ends.
          </div>
        )}
        {completeness && (
          <Card className="p-5">
            <div className="flex items-center justify-between text-xs mb-2">
              <span className="font-semibold text-slate-800">Profile Completeness</span>
              <span className="font-bold tabular-nums text-indigo-700">{completeness.percent}% ({completeness.completed_fields}/{completeness.total_fields} sections)</span>
            </div>
            <ProgressBar value={completeness.percent} color={completeness.percent >= 80 ? 'emerald' : 'indigo'} />
          </Card>
        )}

        <Card className="p-6 space-y-4">
          <div className="flex items-center gap-2 border-b border-slate-100 pb-3">
            <User className="h-4 w-4 text-[#4338CA]" />
            <h2 className="font-display text-base font-bold text-slate-900">Personal & Academic Information</h2>
          </div>
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <div>
              <label className="block text-xs font-semibold text-slate-700 mb-1">Full Name</label>
              <input value={fullName} onChange={(e) => setFullName(e.target.value)} className="w-full rounded-xl border border-slate-200 px-3 py-2 text-sm" required />
            </div>
            <div>
              <label className="block text-xs font-semibold text-slate-700 mb-1">Email (Account)</label>
              <input value={profile?.email || user?.email || ''} disabled className="w-full rounded-xl border border-slate-200 bg-slate-50 px-3 py-2 text-sm text-slate-500" />
            </div>
            <div className="sm:col-span-2">
              <label className="block text-xs font-semibold text-slate-700 mb-1">Headline</label>
              <input value={headline} onChange={(e) => setHeadline(e.target.value)} placeholder="e.g., B.Tech CSE • Backend & Cloud Security" className="w-full rounded-xl border border-slate-200 px-3 py-2 text-sm" />
            </div>
            <div className="sm:col-span-2">
              <label className="block text-xs font-semibold text-slate-700 mb-1">Bio</label>
              <textarea rows={2} value={bio} onChange={(e) => setBio(e.target.value)} className="w-full rounded-xl border border-slate-200 px-3 py-2 text-sm" />
            </div>
            <div>
              <label className="block text-xs font-semibold text-slate-700 mb-1">College / University</label>
              <input value={college} onChange={(e) => setCollege(e.target.value)} className="w-full rounded-xl border border-slate-200 px-3 py-2 text-sm" />
            </div>
            <div>
              <label className="block text-xs font-semibold text-slate-700 mb-1">Specialization</label>
              <input value={specialization} onChange={(e) => setSpecialization(e.target.value)} className="w-full rounded-xl border border-slate-200 px-3 py-2 text-sm" />
            </div>
            <div className="grid grid-cols-2 gap-3">
              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1">Degree</label>
                <input value={degree} onChange={(e) => setDegree(e.target.value)} className="w-full rounded-xl border border-slate-200 px-3 py-2 text-sm" />
              </div>
              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1">Semester</label>
                <select value={semester} onChange={(e) => setSemester(Number(e.target.value))} className="w-full rounded-xl border border-slate-200 px-3 py-2 text-sm bg-white">
                  {[1, 2, 3, 4, 5, 6, 7, 8].map((s) => (
                    <option key={s} value={s}>Sem {s}</option>
                  ))}
                </select>
              </div>
            </div>
            <div className="grid grid-cols-2 gap-3">
              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1">GitHub URL</label>
                <input value={githubUrl} onChange={(e) => setGithubUrl(e.target.value)} placeholder="https://github.com/..." className="w-full rounded-xl border border-slate-200 px-3 py-2 text-sm" />
              </div>
              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1">LinkedIn URL</label>
                <input value={linkedinUrl} onChange={(e) => setLinkedinUrl(e.target.value)} placeholder="https://linkedin.com/in/..." className="w-full rounded-xl border border-slate-200 px-3 py-2 text-sm" />
              </div>
            </div>
          </div>
        </Card>

        <Card className="p-6 space-y-4">
          <div className="flex items-center justify-between border-b border-slate-100 pb-3">
            <h2 className="font-display text-base font-bold text-slate-900">Career Preferences</h2>
            <Badge variant="indigo">Drives Skill Benchmarks</Badge>
          </div>
          <div>
            <label className="block text-xs font-semibold text-slate-700 mb-1">Target Job Role</label>
            <select value={targetRole} onChange={(e) => setTargetRole(e.target.value)} className="w-full sm:w-72 rounded-xl border border-slate-200 px-3 py-2 text-sm bg-white">
              <option>Software Engineer</option>
              <option>SOC Analyst</option>
              <option>Data Analyst</option>
              <option>Cloud Engineer</option>
            </select>
          </div>
          <div>
            <label className="block text-xs font-semibold text-slate-700 mb-1">Career Goals Statement</label>
            <textarea rows={3} value={careerGoals} onChange={(e) => setCareerGoals(e.target.value)} className="w-full rounded-xl border border-slate-200 px-3 py-2 text-sm" />
          </div>
        </Card>

        <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
          <Card className="p-6 space-y-3">
            <div className="flex items-center gap-2 border-b border-slate-100 pb-3">
              <Bell className="h-4 w-4 text-[#4338CA]" />
              <h2 className="font-display text-base font-bold text-slate-900">Notifications</h2>
            </div>
            {[
              { key: 'weekly_digest', label: 'Weekly readiness progress digest' },
              { key: 'skill_gap_alerts', label: 'New skill gap & unverified claim alerts' },
              { key: 'interview_reminders', label: 'Mock interview practice reminders' },
              { key: 'assessment_updates', label: 'Assessment trend updates' },
            ].map((item) => (
              <label key={item.key} className="flex items-center justify-between text-xs text-slate-700 py-1 cursor-pointer">
                <span>{item.label}</span>
                <input
                  type="checkbox"
                  checked={Boolean(notifPrefs[item.key])}
                  onChange={(e) => setNotifPrefs((p) => ({ ...p, [item.key]: e.target.checked }))}
                  className="h-4 w-4 accent-[#4338CA]"
                />
              </label>
            ))}
          </Card>

          <Card className="p-6 space-y-3">
            <div className="flex items-center gap-2 border-b border-slate-100 pb-3">
              <Lock className="h-4 w-4 text-[#7C3AED]" />
              <h2 className="font-display text-base font-bold text-slate-900">Privacy Controls</h2>
            </div>
            {[
              { key: 'profile_visible_to_recruiters', label: 'Allow verified skill portfolio sharing' },
              { key: 'share_anonymized_benchmarks', label: 'Contribute anonymized semester benchmarks' },
              { key: 'allow_ai_evidence_analysis', label: 'Allow external AI to analyze interview answers and structured academic records' },
            ].map((item) => (
              <label key={item.key} className="flex items-center justify-between text-xs text-slate-700 py-1 cursor-pointer">
                <span>{item.label}</span>
                <input
                  type="checkbox"
                  checked={Boolean(privacyPrefs[item.key])}
                  onChange={(e) => setPrivacyPrefs((p) => ({ ...p, [item.key]: e.target.checked }))}
                  className="h-4 w-4 accent-[#4338CA]"
                />
              </label>
            ))}
            <p className="text-[11px] leading-5 text-slate-500">
              This is off by default and can be withdrawn any time. When enabled, relevant structured records and submitted interview answers may be sent to the configured AI provider; raw uploaded document contents are not sent.
            </p>
          </Card>
        </div>
      </form>

      <Card className="flex items-center gap-3 p-6">
        <div className="flex items-center gap-2 border-b border-slate-100 pb-3">
          <Lock className="h-4 w-4 text-[#4338CA]" />
          <h2 className="font-display text-base font-bold text-slate-900">Google account authentication</h2>
        </div>
        <p className="text-xs text-slate-600">Sign-in and account recovery are handled by your linked Google account.</p>
      </Card>
    </div>
  );
}
