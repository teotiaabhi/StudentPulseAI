import { useCallback, useEffect, useMemo, useState } from 'react';
import { Link, useNavigate, useParams, useSearchParams } from 'react-router-dom';
import {
  ArrowLeft,
  Ban,
  Check,
  Clock3,
  GraduationCap,
  Handshake,
  LoaderCircle,
  Search,
  Shield,
  Trophy,
  UserPlus,
  Users,
  X,
} from 'lucide-react';
import { useApp } from '@/context/AppContext';
import { api } from '@/services/api';
import type {
  CommunityBlockedUser,
  CommunityProfile,
  CommunityRequestItem,
  CommunitySettings,
} from '@/types';

type Tab = 'leaderboard' | 'discover' | 'network' | 'privacy';
type RankedProfile = CommunityProfile & { rank?: number; points?: number };
type Filters = { q: string; goal: string; skill: string; education: string };

const TAB_OPTIONS: { id: Tab; label: string; icon: typeof Trophy }[] = [
  { id: 'leaderboard', label: 'Leaderboard', icon: Trophy },
  { id: 'discover', label: 'Discover', icon: Search },
  { id: 'network', label: 'My Network', icon: Users },
  { id: 'privacy', label: 'Privacy', icon: Shield },
];

const EMPTY_FILTERS: Filters = { q: '', goal: '', skill: '', education: '' };
const DEFAULT_SETTINGS: CommunitySettings = {
  appear_on_leaderboard: false,
  allow_discovery: false,
  show_public_profile: false,
  share_career_goal: false,
  share_skills_interests: false,
  share_project_summaries: false,
  share_education: false,
  share_learning_milestones: false,
};
const DEMO_RANKING_METHODOLOGY: Record<string, string> = {
  projects: 'Demo only: completed project with evidence',
  verified_skills: 'Demo only: verified non-interview skill evidence',
  milestones: 'Demo only: completed learning milestone',
  assessments: 'Demo only: recorded assessment',
  note: 'Fictional data for demonstration; no live student data is used.',
};

const DEMO_PROFILES: (RankedProfile & { is_demo_profile: true })[] = [
  {
    id: 901,
    display_name: 'Maya Chen',
    avatar_initials: 'MC',
    is_public_profile: true,
    can_connect: true,
    bio: 'Fictional demo student exploring secure cloud systems.',
    career_goal: 'Cloud Security Engineer',
    education: { college: 'Demo University', degree: 'BSc Computer Science', specialization: 'Cybersecurity' },
    skills: [{ name: 'Python', verified: true }, { name: 'Cloud Security', verified: false }],
    interests: ['Threat modeling', 'Linux'],
    projects: [{ name: 'Secure Cloud Lab', summary: 'A fictional lab project for the demo.', technologies: ['Python', 'AWS'], github_url: '', live_url: '' }],
    milestones: [{ title: 'Completed cloud fundamentals', phase: 'Completed' }],
    leaderboard: { rank: 1, points: 72 },
    rank: 1,
    points: 72,
    is_demo_profile: true,
  },
  {
    id: 902,
    display_name: 'Arjun Rao',
    avatar_initials: 'AR',
    is_public_profile: true,
    can_connect: true,
    bio: 'Fictional demo student building privacy-first applications.',
    career_goal: 'Application Security Analyst',
    education: { college: 'Sample Institute', degree: 'BTech Information Technology', specialization: 'Application Security' },
    skills: [{ name: 'OWASP Top 10', verified: true }, { name: 'TypeScript', verified: false }],
    interests: ['Web security', 'Open source'],
    projects: [],
    milestones: [],
    leaderboard: { rank: 2, points: 58 },
    rank: 2,
    points: 58,
    is_demo_profile: true,
  },
  {
    id: 903,
    display_name: 'Noah Kim',
    avatar_initials: 'NK',
    is_public_profile: true,
    can_connect: true,
    bio: 'Fictional profile for demonstrating StudentPulse Community.',
    career_goal: 'Security Engineer',
    education: { college: 'Example College', degree: 'BSc Software Engineering', specialization: 'Networks' },
    skills: [{ name: 'Networking', verified: false }],
    interests: ['Incident response'],
    projects: [],
    milestones: [],
    leaderboard: { rank: 3, points: 42 },
    rank: 3,
    points: 42,
    is_demo_profile: true,
  },
];

const PRIVACY_OPTIONS: { key: keyof CommunitySettings; title: string; detail: string }[] = [
  { key: 'appear_on_leaderboard', title: 'Show my activity points', detail: 'Include your account in the opt-in activity leaderboard.' },
  { key: 'allow_discovery', title: 'Allow student discovery', detail: 'Let opted-in students find you and send connection requests.' },
  { key: 'show_public_profile', title: 'Show my public profile', detail: 'Show your name and selected details on your profile page.' },
  { key: 'share_career_goal', title: 'Share career goal', detail: 'Display your target role or career goal.' },
  { key: 'share_skills_interests', title: 'Share skills and interests', detail: 'Display your skills and technical interests.' },
  { key: 'share_project_summaries', title: 'Share completed project summaries', detail: 'Display summaries of completed projects only.' },
  { key: 'share_education', title: 'Share education', detail: 'Display your college, degree, and specialization.' },
  { key: 'share_learning_milestones', title: 'Share completed milestones', detail: 'Display completed learning milestones.' },
];

function isTab(value: string | null): value is Tab {
  return value === 'leaderboard' || value === 'discover' || value === 'network' || value === 'privacy';
}

function LastUpdated({ value }: { value: string }) {
  if (!value) return null;
  const date = new Date(value);
  return (
    <p className="text-xs text-slate-400">
      Updated {Number.isNaN(date.getTime()) ? 'recently' : date.toLocaleTimeString([], { hour: 'numeric', minute: '2-digit' })}
    </p>
  );
}

function ProfileCard({
  profile,
  onConnect,
  onBlock,
  onRemove,
  onReport,
  actionBusy = false,
  mode,
}: {
  profile: RankedProfile;
  onConnect?: () => Promise<void>;
  onBlock?: () => Promise<void>;
  onRemove?: () => Promise<void>;
  onReport?: (category: 'spam' | 'harassment' | 'impersonation' | 'other', description: string) => Promise<boolean>;
  actionBusy?: boolean;
  mode?: 'leaderboard' | 'discover' | 'network';
}) {
  const [reportOpen, setReportOpen] = useState(false);
  const [category, setCategory] = useState<'spam' | 'harassment' | 'impersonation' | 'other'>('other');
  const [description, setDescription] = useState('');
  const [reportBusy, setReportBusy] = useState(false);

  const submitReport = async () => {
    if (!onReport || reportBusy) return;
    setReportBusy(true);
    try {
      if (await onReport(category, description)) {
        setReportOpen(false);
        setDescription('');
      }
    } finally {
      setReportBusy(false);
    }
  };

  return (
    <article className="rounded-2xl border border-slate-200 bg-white p-5 shadow-sm">
      <div className="flex items-start gap-3">
        <div className="flex h-11 w-11 shrink-0 items-center justify-center rounded-full bg-indigo-100 font-semibold text-indigo-700">
          {profile.avatar_initials}
        </div>
        <div className="min-w-0 flex-1">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div>
              <h3 className="font-semibold text-slate-900">{profile.display_name}</h3>
              {profile.career_goal && <p className="mt-0.5 text-sm text-slate-500">{profile.career_goal}</p>}
            </div>
            {profile.rank && (
              <div className="rounded-xl bg-amber-50 px-3 py-1.5 text-right">
                <p className="text-xs font-semibold text-amber-800">#{profile.rank}</p>
                <p className="text-[11px] text-amber-700">{profile.points ?? 0} pts</p>
              </div>
            )}
          </div>
          {profile.bio && <p className="mt-3 text-sm leading-5 text-slate-600">{profile.bio}</p>}
          {profile.education && (
            <p className="mt-3 flex items-center gap-1.5 text-xs text-slate-500">
              <GraduationCap className="h-3.5 w-3.5" />
              {[profile.education.degree, profile.education.college].filter(Boolean).join(' · ')}
            </p>
          )}
          {!!profile.skills?.length && (
            <div className="mt-3 flex flex-wrap gap-1.5">
              {profile.skills.slice(0, 5).map((skill) => (
                <span key={skill.name} className="rounded-full bg-slate-100 px-2.5 py-1 text-[11px] text-slate-600">
                  {skill.name}{skill.verified ? ' · verified evidence' : ''}
                </span>
              ))}
            </div>
          )}
          {!!profile.interests?.length && (
            <p className="mt-2 text-xs text-slate-500">Interests: {profile.interests.slice(0, 4).join(', ')}</p>
          )}
          <div className="mt-4 flex flex-wrap items-center gap-2">
            {profile.is_public_profile && (
              <Link
                to={`/app/community/profile/${profile.id}`}
                className="rounded-lg border border-slate-200 px-3 py-1.5 text-xs font-medium text-slate-700 hover:bg-slate-50"
              >
                View profile
              </Link>
            )}
            {onConnect && profile.can_connect && (
              <button disabled={actionBusy} onClick={onConnect} className="inline-flex items-center gap-1.5 rounded-lg bg-indigo-600 px-3 py-1.5 text-xs font-medium text-white hover:bg-indigo-700 disabled:opacity-50">
                <UserPlus className="h-3.5 w-3.5" /> Connect
              </button>
            )}
            {mode === 'network' && onBlock && (
              <button onClick={onBlock} className="inline-flex items-center gap-1.5 rounded-lg border border-rose-200 px-3 py-1.5 text-xs font-medium text-rose-700 hover:bg-rose-50">
                <Ban className="h-3.5 w-3.5" /> Block
              </button>
            )}
            {mode === 'network' && onRemove && (
              <button onClick={onRemove} className="inline-flex items-center gap-1.5 rounded-lg border border-slate-200 px-3 py-1.5 text-xs font-medium text-slate-600 hover:bg-slate-50">
                <X className="h-3.5 w-3.5" /> Remove connection
              </button>
            )}
            {onReport && (
              <button onClick={() => setReportOpen((open) => !open)} className="text-xs text-slate-500 hover:text-rose-700">
                Report
              </button>
            )}
          </div>
          {reportOpen && onReport && (
            <div className="mt-3 grid gap-2 rounded-xl bg-slate-50 p-3 sm:grid-cols-[150px_1fr_auto]">
              <select value={category} onChange={(event) => setCategory(event.target.value as typeof category)} className="rounded-lg border border-slate-200 bg-white px-2 py-2 text-xs">
                <option value="other">Other</option>
                <option value="spam">Spam</option>
                <option value="harassment">Harassment</option>
                <option value="impersonation">Impersonation</option>
              </select>
              <textarea value={description} onChange={(event) => setDescription(event.target.value)} maxLength={1000} rows={2} placeholder="Optional details for the moderation report" className="rounded-lg border border-slate-200 bg-white px-3 py-2 text-xs" />
              <div className="flex gap-2 sm:flex-col">
                <button disabled={reportBusy} onClick={() => void submitReport()} className="rounded-lg bg-rose-600 px-3 py-2 text-xs font-medium text-white disabled:opacity-50">Submit</button>
                <button onClick={() => setReportOpen(false)} className="rounded-lg border border-slate-200 px-3 py-2 text-xs text-slate-600">Cancel</button>
              </div>
            </div>
          )}
        </div>
      </div>
    </article>
  );
}

function Listings({ variant, demo }: { variant: 'leaderboard' | 'discover'; demo: boolean }) {
  const { toast } = useApp();
  const [profiles, setProfiles] = useState<RankedProfile[]>([]);
  const [filters, setFilters] = useState<Filters>(EMPTY_FILTERS);
  const [draft, setDraft] = useState<Filters>(EMPTY_FILTERS);
  const [page, setPage] = useState(1);
  const [total, setTotal] = useState(0);
  const [myRank, setMyRank] = useState<{ rank: number; points: number } | null>(null);
  const [methodology, setMethodology] = useState<Record<string, string>>({});
  const [lastUpdated, setLastUpdated] = useState('');
  const [loading, setLoading] = useState(!demo);
  const [error, setError] = useState('');
  const [busyId, setBusyId] = useState<number | null>(null);
  const [blockedIds, setBlockedIds] = useState<number[]>([]);
  const pageSize = 12;
  const demoProfiles = useMemo(() => DEMO_PROFILES.filter((profile) => {
    const search = filters.q.trim().toLowerCase();
    const searchable = `${profile.display_name} ${profile.career_goal} ${profile.skills?.map((s) => s.name).join(' ')} ${profile.interests?.join(' ')} ${profile.education?.college} ${profile.education?.degree}`.toLowerCase();
    return !blockedIds.includes(profile.id)
      && (!search || searchable.includes(search))
      && (!filters.goal || profile.career_goal?.toLowerCase().includes(filters.goal.toLowerCase()))
      && (!filters.skill || profile.skills?.some((skill) => skill.name.toLowerCase().includes(filters.skill.toLowerCase())))
      && (!filters.education || `${profile.education?.college} ${profile.education?.degree}`.toLowerCase().includes(filters.education.toLowerCase()));
  }), [blockedIds, filters]);
  const visibleProfiles = demo ? demoProfiles : profiles;
  const visibleTotal = demo ? demoProfiles.length : total;
  const visibleMyRank = demo ? { rank: 8, points: 24 } : myRank;
  const visibleMethodology = demo ? DEMO_RANKING_METHODOLOGY : methodology;

  useEffect(() => {
    if (!demo) return;
    api.getCommunityBlocks()
      .then((result) => setBlockedIds(result.blocked.map((person) => person.id)))
      .catch((requestError: unknown) => {
        setError(requestError instanceof Error ? requestError.message : 'Demo block list could not be loaded.');
      });
  }, [demo]);

  const load = useCallback(async () => {
    try {
      const query = { page, page_size: pageSize, ...filters };
      if (variant === 'leaderboard') {
        const result = await api.getCommunityLeaderboard(query);
        setError('');
        setProfiles(result.entries);
        setTotal(result.total);
        setMyRank(result.my_rank);
        setMethodology(result.ranking_methodology);
        setLastUpdated(result.last_updated);
      } else {
        const result = await api.getCommunityDiscover(query);
        setError('');
        setProfiles(result.profiles);
        setTotal(result.total);
        setMyRank(null);
        setLastUpdated(new Date().toISOString());
      }
    } catch (requestError) {
      setError(requestError instanceof Error ? requestError.message : 'Community data could not be loaded.');
      setProfiles([]);
      setTotal(0);
    } finally {
      setLoading(false);
    }
  }, [filters, page, variant]);

  useEffect(() => {
    if (demo) return;
    const initialLoad = window.setTimeout(() => void load(), 0);
    const timer = window.setInterval(() => void load(), 60_000);
    return () => {
      window.clearTimeout(initialLoad);
      window.clearInterval(timer);
    };
  }, [demo, load]);

  const actOnProfile = async (id: number, action: 'connect' | 'block') => {
    setBusyId(id);
    try {
      if (demo) {
        if (action === 'connect') {
          await api.sendCommunityRequest(id);
          toast('Demo connection request saved for this tab session; no real student was contacted.', 'info');
        } else {
          await api.blockCommunityUser(id);
          const result = await api.getCommunityBlocks();
          setBlockedIds(result.blocked.map((person) => person.id));
          toast('Demo profile blocked for this tab session; no real user was affected.', 'info');
        }
      } else if (action === 'connect') {
        await api.sendCommunityRequest(id);
        toast('Connection request sent.');
      } else {
        await api.blockCommunityUser(id);
        toast('Student blocked and removed from your Community views.', 'info');
        await load();
      }
    } catch (requestError) {
      toast(requestError instanceof Error ? requestError.message : 'Community action failed.', 'error');
    } finally {
      setBusyId(null);
    }
  };

  const reportProfile = async (id: number, category: 'spam' | 'harassment' | 'impersonation' | 'other', description: string): Promise<boolean> => {
    if (demo) {
      toast('Demo: report action simulated; no report was submitted.', 'info');
      return true;
    }
    try {
      await api.reportCommunityUser(id, category, description);
      toast('Report submitted to moderators.');
      return true;
    } catch (requestError) {
      toast(requestError instanceof Error ? requestError.message : 'Report could not be submitted.', 'error');
      return false;
    }
  };

  const applyFilters = (event: React.FormEvent) => {
    event.preventDefault();
    setPage(1);
    setFilters({ q: draft.q.trim(), goal: draft.goal.trim(), skill: draft.skill.trim(), education: draft.education.trim() });
  };

  return (
    <section className="space-y-5">
      <div className="flex flex-wrap items-end justify-between gap-3">
        <div>
          <h2 className="text-xl font-semibold text-slate-900">{variant === 'leaderboard' ? 'Student leaderboard' : 'Discover students'}</h2>
          <p className="mt-1 text-sm text-slate-500">{variant === 'leaderboard' ? 'Rankings use activity points, not private academic marks or readiness scores.' : 'Profiles appear only when students opt in to discovery.'}</p>
        </div>
        {!demo && <LastUpdated value={lastUpdated} />}
      </div>
      {demo && <div className="rounded-xl border border-amber-200 bg-amber-50 px-4 py-3 text-xs text-amber-900">Fictional profiles only. Demo connections, blocks, and privacy choices are stored for this tab session and never contact real students.</div>}
      {variant === 'leaderboard' && visibleMyRank && (
        <div className="flex items-center gap-3 rounded-2xl bg-indigo-700 px-5 py-4 text-white">
          <Trophy className="h-5 w-5 text-amber-300" />
          <p className="text-sm">Your rank: <strong>#{visibleMyRank.rank}</strong> · {visibleMyRank.points} activity points</p>
        </div>
      )}
      <form onSubmit={applyFilters} className="grid gap-2 rounded-2xl border border-slate-200 bg-white p-4 sm:grid-cols-2 lg:grid-cols-5">
        <input aria-label="Search students" value={draft.q} onChange={(event) => setDraft({ ...draft, q: event.target.value })} placeholder="Name, goal, skill..." className="rounded-lg border border-slate-200 px-3 py-2 text-sm" />
        <input aria-label="Filter by career goal" value={draft.goal} onChange={(event) => setDraft({ ...draft, goal: event.target.value })} placeholder="Career goal" className="rounded-lg border border-slate-200 px-3 py-2 text-sm" />
        <input aria-label="Filter by skill" value={draft.skill} onChange={(event) => setDraft({ ...draft, skill: event.target.value })} placeholder="Skill" className="rounded-lg border border-slate-200 px-3 py-2 text-sm" />
        <input aria-label="Filter by education" value={draft.education} onChange={(event) => setDraft({ ...draft, education: event.target.value })} placeholder="Education" className="rounded-lg border border-slate-200 px-3 py-2 text-sm" />
        <button className="rounded-lg bg-slate-900 px-4 py-2 text-sm font-medium text-white hover:bg-slate-700">Apply filters</button>
      </form>
      {variant === 'leaderboard' && Object.keys(visibleMethodology).length > 0 && (
        <details className="rounded-xl border border-slate-200 bg-white px-4 py-3">
          <summary className="cursor-pointer text-sm font-medium text-slate-700">How points are calculated</summary>
          <ul className="mt-2 grid gap-1 text-xs text-slate-500 sm:grid-cols-2">
            {Object.entries(visibleMethodology).map(([key, value]) => <li key={key}><strong className="capitalize text-slate-700">{key.replaceAll('_', ' ')}:</strong> {value}</li>)}
          </ul>
        </details>
      )}
      {error && <div role="alert" className="rounded-xl border border-rose-200 bg-rose-50 px-4 py-3 text-sm text-rose-700">Community is unavailable: {error}. No demo data has been substituted.</div>}
      {loading ? (
        <div className="flex items-center justify-center gap-2 py-14 text-sm text-slate-500"><LoaderCircle className="h-4 w-4 animate-spin" /> Loading opted-in profiles…</div>
      ) : !error && visibleProfiles.length === 0 ? (
        <div className="rounded-2xl border border-dashed border-slate-300 bg-white px-5 py-12 text-center text-sm text-slate-500">No opted-in profiles match these filters.</div>
      ) : (
        <div className="grid gap-3 md:grid-cols-2">
          {visibleProfiles.map((profile) => (
            <ProfileCard
              key={profile.id}
              profile={profile}
              mode={variant}
              onConnect={profile.can_connect ? () => actOnProfile(profile.id, 'connect') : undefined}
              onBlock={variant === 'discover' ? () => actOnProfile(profile.id, 'block') : undefined}
              onReport={(category, description) => reportProfile(profile.id, category, description)}
              actionBusy={busyId === profile.id}
            />
          ))}
        </div>
      )}
      {!demo && !error && visibleTotal > pageSize && (
        <div className="flex items-center justify-between">
          <p className="text-xs text-slate-500">{visibleTotal} students</p>
          <div className="flex gap-2">
            <button disabled={page === 1 || loading} onClick={() => setPage((value) => value - 1)} className="rounded-lg border border-slate-200 px-3 py-2 text-xs disabled:opacity-40">Previous</button>
            <button disabled={page * pageSize >= total || loading} onClick={() => setPage((value) => value + 1)} className="rounded-lg border border-slate-200 px-3 py-2 text-xs disabled:opacity-40">Next</button>
          </div>
        </div>
      )}
      {busyId !== null && <span className="sr-only" aria-live="polite">Updating student {busyId}</span>}
    </section>
  );
}

function Network({ demo }: { demo: boolean }) {
  const { toast } = useApp();
  const [connections, setConnections] = useState<CommunityProfile[]>([]);
  const [requests, setRequests] = useState<{ sent: CommunityRequestItem[]; received: CommunityRequestItem[] }>({ sent: [], received: [] });
  const [blocked, setBlocked] = useState<CommunityBlockedUser[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [lastUpdated, setLastUpdated] = useState('');

  const load = useCallback(async () => {
    try {
      const [networkResult, requestResult, blockResult] = await Promise.all([
        api.getCommunityNetwork(),
        api.getCommunityRequests(),
        api.getCommunityBlocks(),
      ]);
      setError('');
      setConnections(networkResult.connections);
      setRequests(requestResult);
      setBlocked(blockResult.blocked);
      setLastUpdated(new Date().toISOString());
    } catch (requestError) {
      setError(requestError instanceof Error ? requestError.message : 'Network data could not be loaded.');
      setConnections([]);
      setRequests({ sent: [], received: [] });
      setBlocked([]);
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    const initialLoad = window.setTimeout(() => void load(), 0);
    const timer = window.setInterval(() => void load(), 30_000);
    return () => {
      window.clearTimeout(initialLoad);
      window.clearInterval(timer);
    };
  }, [load]);

  const requestAction = async (request: CommunityRequestItem, status: 'accepted' | 'declined' | 'cancel') => {
    try {
      if (status === 'cancel') await api.cancelCommunityRequest(request.id);
      else await api.updateCommunityRequest(request.id, status);
      toast(demo
        ? 'Demo connection request updated for this tab session.'
        : status === 'accepted' ? 'Connection request accepted.' : status === 'declined' ? 'Connection request declined.' : 'Request cancelled.',
      demo ? 'info' : 'success');
      await load();
    } catch (requestError) {
      toast(requestError instanceof Error ? requestError.message : 'Connection request could not be updated.', 'error');
    }
  };

  const blockUser = async (id: number) => {
    try {
      await api.blockCommunityUser(id);
      toast(demo ? 'Demo profile blocked for this tab session.' : 'Student blocked. Their profile and connection are hidden.', 'info');
      await load();
    } catch (requestError) {
      toast(requestError instanceof Error ? requestError.message : 'Student could not be blocked.', 'error');
    }
  };

  const unblockUser = async (id: number) => {
    try {
      await api.unblockCommunityUser(id);
      toast(demo ? 'Demo profile unblocked for this tab session.' : 'Student unblocked.');
      await load();
    } catch (requestError) {
      toast(requestError instanceof Error ? requestError.message : 'Student could not be unblocked.', 'error');
    }
  };

  const removeConnection = async (id: number) => {
    try {
      await api.removeCommunityConnection(id);
      toast(demo ? 'Demo connection removed for this tab session.' : 'Connection removed.', demo ? 'info' : 'success');
      await load();
    } catch (requestError) {
      toast(requestError instanceof Error ? requestError.message : 'Connection could not be removed.', 'error');
    }
  };

  const reportUser = async (id: number, category: 'spam' | 'harassment' | 'impersonation' | 'other', description: string): Promise<boolean> => {
    if (demo) {
      toast('Demo: report action simulated; no report was submitted.', 'info');
      return true;
    }
    try {
      await api.reportCommunityUser(id, category, description);
      toast('Report submitted to moderators.');
      return true;
    } catch (requestError) {
      toast(requestError instanceof Error ? requestError.message : 'Report could not be submitted.', 'error');
      return false;
    }
  };

  if (loading) return <div className="flex items-center justify-center gap-2 py-14 text-sm text-slate-500"><LoaderCircle className="h-4 w-4 animate-spin" /> Loading your network…</div>;
  return (
    <section className="space-y-6">
      <div className="flex flex-wrap items-end justify-between gap-3">
        <div><h2 className="text-xl font-semibold text-slate-900">My Network</h2><p className="mt-1 text-sm text-slate-500">Connections and requests are visible only to you and involved students.</p></div>
        {!demo && <LastUpdated value={lastUpdated} />}
      </div>
      {demo && <div className="rounded-xl border border-amber-200 bg-amber-50 px-4 py-3 text-xs text-amber-900">All listed profiles are fictional. Network changes are stored only for this tab session.</div>}
      {error && <div role="alert" className="rounded-xl border border-rose-200 bg-rose-50 px-4 py-3 text-sm text-rose-700">Network is unavailable: {error}. No demo data has been substituted.</div>}
      <div className="grid gap-6 lg:grid-cols-2">
        <div className="space-y-3">
          <h3 className="font-semibold text-slate-800">Connections ({connections.length})</h3>
          {connections.length ? connections.map((profile) => (
            <ProfileCard
              key={profile.id}
              profile={profile}
              mode="network"
              onBlock={() => blockUser(profile.id)}
              onRemove={() => removeConnection(profile.id)}
              onReport={(category, description) => reportUser(profile.id, category, description)}
            />
          )) : <p className="rounded-xl bg-white p-4 text-sm text-slate-500">No connections yet. Discover students who have opted in.</p>}
        </div>
        <div className="space-y-5">
          <div className="space-y-3">
            <h3 className="font-semibold text-slate-800">Received requests ({requests.received.length})</h3>
            {requests.received.length ? requests.received.map((request) => (
              <div key={request.id} className="rounded-xl border border-slate-200 bg-white p-4">
                <p className="font-medium text-slate-800">{request.profile.display_name}</p>
                <div className="mt-3 flex gap-2">
                  <button onClick={() => void requestAction(request, 'accepted')} className="inline-flex items-center gap-1 rounded-lg bg-emerald-600 px-3 py-1.5 text-xs font-medium text-white"><Check className="h-3.5 w-3.5" /> Accept</button>
                  <button onClick={() => void requestAction(request, 'declined')} className="inline-flex items-center gap-1 rounded-lg border border-slate-200 px-3 py-1.5 text-xs text-slate-600"><X className="h-3.5 w-3.5" /> Decline</button>
                </div>
              </div>
            )) : <p className="text-sm text-slate-500">No incoming requests.</p>}
          </div>
          <div className="space-y-3">
            <h3 className="font-semibold text-slate-800">Sent requests ({requests.sent.length})</h3>
            {requests.sent.length ? requests.sent.map((request) => (
              <div key={request.id} className="flex items-center justify-between gap-3 rounded-xl border border-slate-200 bg-white p-4">
                <div><p className="font-medium text-slate-800">{request.profile.display_name}</p><p className="mt-1 flex items-center gap-1 text-xs text-slate-500"><Clock3 className="h-3 w-3" /> Pending</p></div>
                <button onClick={() => void requestAction(request, 'cancel')} className="rounded-lg border border-slate-200 px-3 py-1.5 text-xs text-slate-600">Cancel</button>
              </div>
            )) : <p className="text-sm text-slate-500">No outgoing requests.</p>}
          </div>
        </div>
      </div>
      {
        <div className="space-y-3">
          <h3 className="font-semibold text-slate-800">Blocked students ({blocked.length})</h3>
          {blocked.length ? <div className="divide-y divide-slate-100 rounded-xl border border-slate-200 bg-white">{blocked.map((person) => (
            <div key={person.id} className="flex items-center justify-between gap-3 px-4 py-3">
              <span className="text-sm text-slate-700">{person.display_name}</span>
              <button onClick={() => void unblockUser(person.id)} className="rounded-lg border border-slate-200 px-3 py-1.5 text-xs text-slate-600">Unblock</button>
            </div>
          ))}</div> : <p className="text-sm text-slate-500">You have no blocked students.</p>}
        </div>
      }
    </section>
  );
}

function PrivacySettings({ demo }: { demo: boolean }) {
  const { toast } = useApp();
  const [settings, setSettings] = useState(DEFAULT_SETTINGS);
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState('');

  useEffect(() => {
    let active = true;
    api.getCommunitySettings().then(({ settings: loaded }) => {
      if (active) setSettings(loaded);
    }).catch((requestError: unknown) => {
      if (active) setError(requestError instanceof Error ? requestError.message : 'Privacy settings could not be loaded.');
    }).finally(() => {
      if (active) setLoading(false);
    });
    return () => { active = false; };
  }, [demo]);

  const toggle = (key: keyof CommunitySettings) => setSettings((current) => ({ ...current, [key]: !current[key] }));
  const save = async () => {
    setSaving(true);
    setError('');
    try {
      const result = await api.updateCommunitySettings(settings);
      setSettings(result.settings);
      toast(demo ? 'Demo privacy preferences saved for this tab session.' : 'Community privacy preferences saved.', demo ? 'info' : 'success');
    } catch (requestError) {
      const message = requestError instanceof Error ? requestError.message : 'Privacy settings could not be saved.';
      setError(message);
      toast(message, 'error');
    } finally {
      setSaving(false);
    }
  };

  if (loading) return <div className="flex items-center justify-center gap-2 py-14 text-sm text-slate-500"><LoaderCircle className="h-4 w-4 animate-spin" /> Loading privacy controls…</div>;
  return (
    <section className="space-y-5">
      <div><h2 className="text-xl font-semibold text-slate-900">Community privacy</h2><p className="mt-1 text-sm text-slate-500">Every visibility setting is opt-in. You can turn sharing off at any time.</p></div>
      {demo && <div className="rounded-xl border border-amber-200 bg-amber-50 px-4 py-3 text-xs text-amber-900">Demo privacy choices are saved for this tab session only and do not affect a real profile.</div>}
      {error && <div role="alert" className="rounded-xl border border-rose-200 bg-rose-50 px-4 py-3 text-sm text-rose-700">Settings could not be loaded or saved: {error}</div>}
      <div className="divide-y divide-slate-100 rounded-2xl border border-slate-200 bg-white px-5">
        {PRIVACY_OPTIONS.map(({ key, title, detail }) => (
          <label key={key} className="flex cursor-pointer items-center justify-between gap-5 py-4">
            <span><span className="block text-sm font-medium text-slate-800">{title}</span><span className="mt-1 block text-xs text-slate-500">{detail}</span></span>
            <input type="checkbox" checked={settings[key]} onChange={() => toggle(key)} className="h-4 w-4 accent-indigo-600" />
          </label>
        ))}
      </div>
      <div className="rounded-xl border border-slate-200 bg-slate-50 p-4 text-xs leading-5 text-slate-600">
        Community never shares academic marks, readiness scores, raw documents, contact details, or private network activity. Rankings use completed projects, verified non-interview skills, completed milestones, and recorded assessments only.
      </div>
      <button disabled={saving} onClick={() => void save()} className="rounded-xl bg-indigo-600 px-5 py-2.5 text-sm font-medium text-white hover:bg-indigo-700 disabled:opacity-50">{saving ? 'Saving…' : 'Save privacy settings'}</button>
    </section>
  );
}

export function CommunityPage() {
  const { user } = useApp();
  const [searchParams, setSearchParams] = useSearchParams();
  const tab = isTab(searchParams.get('tab')) ? searchParams.get('tab') as Tab : 'leaderboard';
  const demo = Boolean(user?.is_demo);
  const description = useMemo(() => demo ? 'A fictional preview of student networking. All changes remain in this tab session.' : 'Connect with students who choose to participate.', [demo]);

  return (
    <div className="space-y-6">
      <header className="rounded-3xl bg-gradient-to-br from-indigo-700 to-violet-700 p-6 text-white sm:p-8">
        <div className="flex items-start gap-4">
          <div className="rounded-2xl bg-white/15 p-3"><Handshake className="h-6 w-6" /></div>
          <div>
            <p className="text-xs font-semibold uppercase tracking-wider text-indigo-200">StudentPulse Community</p>
            <h1 className="mt-1 text-2xl font-bold">Learn and connect, on your terms</h1>
            <p className="mt-2 max-w-2xl text-sm text-indigo-100">{description} Sharing is off by default, and community scores are not academic or employability assessments.</p>
          </div>
        </div>
        <div className="mt-5 flex flex-wrap gap-2 text-[11px] text-indigo-50">
          <span className="rounded-full bg-white/10 px-3 py-1">Opt-in visibility</span>
          <span className="rounded-full bg-white/10 px-3 py-1">Private requests</span>
          <span className="rounded-full bg-white/10 px-3 py-1">Report and block</span>
        </div>
      </header>
      <nav aria-label="Community sections" className="flex flex-wrap gap-2">
        {TAB_OPTIONS.map(({ id, label, icon: Icon }) => (
          <button key={id} onClick={() => setSearchParams(id === 'leaderboard' ? {} : { tab: id })} aria-current={tab === id ? 'page' : undefined} className={`inline-flex items-center gap-2 rounded-xl px-4 py-2.5 text-sm font-medium ${tab === id ? 'bg-slate-900 text-white' : 'border border-slate-200 bg-white text-slate-600 hover:bg-slate-50'}`}>
            <Icon className="h-4 w-4" /> {label}
          </button>
        ))}
      </nav>
      {tab === 'leaderboard' && <Listings variant="leaderboard" demo={demo} />}
      {tab === 'discover' && <Listings variant="discover" demo={demo} />}
      {tab === 'network' && <Network demo={demo} />}
      {tab === 'privacy' && <PrivacySettings demo={demo} />}
    </div>
  );
}

export function CommunityProfilePage() {
  const { profileId } = useParams();
  const navigate = useNavigate();
  const { user, toast } = useApp();
  const demo = Boolean(user?.is_demo);
  const id = Number(profileId);
  const demoProfile = DEMO_PROFILES.find((profile) => profile.id === id);
  const [profile, setProfile] = useState<CommunityProfile | null>(demo ? demoProfile ?? null : null);
  const [loading, setLoading] = useState(!demo);
  const [error, setError] = useState('');

  useEffect(() => {
    if (demo || !Number.isInteger(id) || id < 1) return;
    let active = true;
    api.getCommunityProfile(id).then((result) => {
      if (active) setProfile(result);
    }).catch((requestError: unknown) => {
      if (active) setError(requestError instanceof Error ? requestError.message : 'This profile is not available.');
    }).finally(() => {
      if (active) setLoading(false);
    });
    return () => { active = false; };
  }, [demo, id]);

  const onConnect = async () => {
    if (!profile) return;
    try {
      await api.sendCommunityRequest(profile.id);
      toast(demo ? 'Demo request saved for this tab session; no real student was contacted.' : 'Connection request sent.', demo ? 'info' : 'success');
    } catch (requestError) {
      toast(requestError instanceof Error ? requestError.message : 'Connection request could not be sent.', 'error');
    }
  };

  const onBlock = async () => {
    if (!profile) return;
    try {
      await api.blockCommunityUser(profile.id);
      toast(demo ? 'Demo profile blocked for this tab session.' : 'Student blocked.', 'info');
      navigate('/app/community?tab=discover');
    } catch (requestError) {
      toast(requestError instanceof Error ? requestError.message : 'Student could not be blocked.', 'error');
    }
  };

  const onReport = async (category: 'spam' | 'harassment' | 'impersonation' | 'other', description: string): Promise<boolean> => {
    if (!profile) return false;
    if (demo) {
      toast('Demo: report action simulated; no report was submitted.', 'info');
      return true;
    }
    try {
      await api.reportCommunityUser(profile.id, category, description);
      toast('Report submitted to moderators.');
      return true;
    } catch (requestError) {
      toast(requestError instanceof Error ? requestError.message : 'Report could not be submitted.', 'error');
      return false;
    }
  };

  if (loading) return <div className="flex items-center justify-center gap-2 py-20 text-sm text-slate-500"><LoaderCircle className="h-4 w-4 animate-spin" /> Loading public profile…</div>;
  if (!profile || error) return <div className="space-y-4 rounded-2xl border border-slate-200 bg-white p-6"><p role="alert" className="text-sm text-slate-600">{demo ? 'This fictional demo profile is not available.' : `Public profile unavailable: ${error || 'Profile not found.'}`}</p><Link to="/app/community" className="inline-flex items-center gap-2 text-sm font-medium text-indigo-700"><ArrowLeft className="h-4 w-4" /> Back to Community</Link></div>;

  return (
    <div className="mx-auto max-w-3xl space-y-5">
      <Link to="/app/community" className="inline-flex items-center gap-2 text-sm font-medium text-indigo-700"><ArrowLeft className="h-4 w-4" /> Back to Community</Link>
      {demo && <div className="rounded-xl border border-amber-200 bg-amber-50 px-4 py-3 text-xs text-amber-900">Fictional demo profile — changes are saved in this tab session only.</div>}
      <div className="rounded-3xl border border-slate-200 bg-white p-6 sm:p-8">
        <div className="flex items-start gap-4">
          <div className="flex h-16 w-16 shrink-0 items-center justify-center rounded-2xl bg-indigo-100 text-lg font-bold text-indigo-700">{profile.avatar_initials}</div>
          <div className="min-w-0 flex-1">
            <h1 className="text-2xl font-bold text-slate-900">{profile.display_name}</h1>
            {profile.career_goal && <p className="mt-1 text-indigo-700">{profile.career_goal}</p>}
            {profile.bio && <p className="mt-3 text-sm leading-6 text-slate-600">{profile.bio}</p>}
            <div className="mt-4 flex flex-wrap gap-2">
              {profile.can_connect && <button onClick={() => void onConnect()} className="inline-flex items-center gap-2 rounded-xl bg-indigo-600 px-4 py-2 text-sm font-medium text-white"><UserPlus className="h-4 w-4" /> Connect</button>}
              <button onClick={() => void onBlock()} className="inline-flex items-center gap-2 rounded-xl border border-rose-200 px-4 py-2 text-sm font-medium text-rose-700"><Ban className="h-4 w-4" /> Block</button>
              <ReportInline onSubmit={onReport} />
            </div>
          </div>
        </div>
        {profile.leaderboard && <div className="mt-6 flex items-center gap-2 rounded-xl bg-amber-50 px-4 py-3 text-sm text-amber-900"><Trophy className="h-4 w-4" /> Activity rank #{profile.leaderboard.rank} · {profile.leaderboard.points} points</div>}
        <div className="mt-6 grid gap-5 sm:grid-cols-2">
          {profile.education && <div><h2 className="text-xs font-semibold uppercase tracking-wide text-slate-400">Education</h2><p className="mt-1 text-sm text-slate-700">{[profile.education.degree, profile.education.specialization, profile.education.college].filter(Boolean).join(' · ')}</p></div>}
          {!!profile.skills?.length && <div><h2 className="text-xs font-semibold uppercase tracking-wide text-slate-400">Skills</h2><p className="mt-1 text-sm text-slate-700">{profile.skills.map((skill) => `${skill.name}${skill.verified ? ' (verified evidence)' : ''}`).join(', ')}</p></div>}
          {!!profile.interests?.length && <div><h2 className="text-xs font-semibold uppercase tracking-wide text-slate-400">Interests</h2><p className="mt-1 text-sm text-slate-700">{profile.interests.join(', ')}</p></div>}
          {!!profile.projects?.length && <div className="sm:col-span-2"><h2 className="text-xs font-semibold uppercase tracking-wide text-slate-400">Completed projects</h2><div className="mt-2 space-y-2">{profile.projects.map((project) => <div key={project.name} className="rounded-xl bg-slate-50 p-3"><p className="font-medium text-slate-800">{project.name}</p>{project.summary && <p className="mt-1 text-sm text-slate-600">{project.summary}</p>}{project.technologies.length > 0 && <p className="mt-1 text-xs text-slate-500">{project.technologies.join(', ')}</p>}</div>)}</div></div>}
          {!!profile.milestones?.length && <div className="sm:col-span-2"><h2 className="text-xs font-semibold uppercase tracking-wide text-slate-400">Completed learning milestones</h2><ul className="mt-1 list-inside list-disc text-sm text-slate-700">{profile.milestones.map((milestone) => <li key={milestone.title}>{milestone.title}</li>)}</ul></div>}
        </div>
      </div>
    </div>
  );
}

function ReportInline({ onSubmit }: { onSubmit: (category: 'spam' | 'harassment' | 'impersonation' | 'other', description: string) => Promise<boolean> }) {
  const [open, setOpen] = useState(false);
  const [description, setDescription] = useState('');
  const [category, setCategory] = useState<'spam' | 'harassment' | 'impersonation' | 'other'>('other');
  const [busy, setBusy] = useState(false);

  const submit = async () => {
    setBusy(true);
    try {
      if (await onSubmit(category, description)) {
        setOpen(false);
        setDescription('');
      }
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="relative">
      <button onClick={() => setOpen((value) => !value)} className="rounded-xl border border-slate-200 px-4 py-2 text-sm text-slate-600">Report</button>
      {open && <div className="absolute z-10 mt-2 w-72 rounded-xl border border-slate-200 bg-white p-3 shadow-lg">
        <select value={category} onChange={(event) => setCategory(event.target.value as typeof category)} className="w-full rounded-lg border border-slate-200 px-2 py-2 text-xs"><option value="other">Other</option><option value="spam">Spam</option><option value="harassment">Harassment</option><option value="impersonation">Impersonation</option></select>
        <textarea value={description} onChange={(event) => setDescription(event.target.value)} maxLength={1000} rows={3} placeholder="Optional details" className="mt-2 w-full rounded-lg border border-slate-200 px-3 py-2 text-xs" />
        <div className="mt-2 flex justify-end gap-2"><button onClick={() => setOpen(false)} className="rounded-lg border border-slate-200 px-3 py-1.5 text-xs">Cancel</button><button disabled={busy} onClick={() => void submit()} className="rounded-lg bg-rose-600 px-3 py-1.5 text-xs text-white disabled:opacity-50">Submit report</button></div>
      </div>}
    </div>
  );
}

