import type {
  ActionItem,
  AssessmentItem,
  CommunityBlockedUser,
  CommunityProfile,
  CommunityRequestItem,
  CommunitySettings,
  DashboardPayload,
  GoalItem,
  InsightItem,
  InterviewSessionItem,
  NotificationItem,
  ProjectItem,
  SkillEvidenceItem,
  SkillMetric,
  UploadedDocumentItem,
  UserProfile,
} from '@/types';
import { getDemoResponse } from '@/services/demoFixtures';

interface DemoMilestone {
  id: number;
  target_role: string;
  phase: string;
  title: string;
  description: string;
  required_skills: string[];
  recommended_project: string;
  certification: string;
  completed: boolean;
}

interface DemoState {
  version: 1;
  profile: UserProfile;
  assessments: AssessmentItem[];
  skills: SkillMetric[];
  projects: ProjectItem[];
  goals: GoalItem[];
  actions: ActionItem[];
  milestones: DemoMilestone[];
  notifications: NotificationItem[];
  documents: UploadedDocumentItem[];
  interviews: InterviewSessionItem[];
  communitySettings: CommunitySettings;
  communityConnections: CommunityProfile[];
  communityRequests: { sent: CommunityRequestItem[]; received: CommunityRequestItem[] };
  communityBlocks: CommunityBlockedUser[];
}

type JsonRecord = Record<string, unknown>;

const COMMUNITY_PROFILES: CommunityProfile[] = [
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
    projects: [],
    milestones: [],
    leaderboard: { rank: 1, points: 72 },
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
  },
];

const DEFAULT_COMMUNITY_SETTINGS: CommunitySettings = {
  appear_on_leaderboard: false,
  allow_discovery: false,
  show_public_profile: false,
  share_career_goal: false,
  share_skills_interests: false,
  share_project_summaries: false,
  share_education: false,
  share_learning_milestones: false,
};

function clone<T>(value: T): T {
  return JSON.parse(JSON.stringify(value)) as T;
}

function isRecord(value: unknown): value is JsonRecord {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

function isDemoState(value: unknown): value is DemoState {
  if (!isRecord(value) || value.version !== 1) return false;
  const arrayFields = [
    'assessments',
    'skills',
    'projects',
    'goals',
    'actions',
    'milestones',
    'notifications',
    'documents',
    'interviews',
    'communityConnections',
    'communityBlocks',
  ];
  return arrayFields.every((field) => Array.isArray(value[field]))
    && isRecord(value.profile)
    && isRecord(value.communitySettings)
    && isRecord(value.communityRequests)
    && Array.isArray(value.communityRequests.sent)
    && Array.isArray(value.communityRequests.received);
}

function storageKey(user: UserProfile | null): string {
  return `studentpulse.demo.v1.${user?.id ?? 0}`;
}

function profileSeed(user: UserProfile | null): UserProfile {
  const profile = (getDemoResponse('/settings', null) as { user: UserProfile }).user;
  return {
    ...profile,
    id: user?.id ?? 0,
    email: 'demo@example.invalid',
    full_name: 'Demo Student',
    avatar_url: '',
    is_demo: true,
  };
}

function createInitialState(user: UserProfile | null): DemoState {
  const dashboard = getDemoResponse('/dashboard/overview', user) as DashboardPayload;
  const academics = getDemoResponse('/academics', user) as { assessments: AssessmentItem[] };
  const skills = getDemoResponse('/skills', user) as { skills: SkillMetric[] };
  const projects = getDemoResponse('/projects', user) as { projects: ProjectItem[] };
  const insights = getDemoResponse('/insights', user) as { action_items: ActionItem[] };
  const roadmap = getDemoResponse('/roadmap', user) as { custom_milestones: DemoMilestone[] };
  const documents = getDemoResponse('/documents', user) as { documents: UploadedDocumentItem[] };
  const privacy = getDemoResponse('/community/settings', user) as { settings: CommunitySettings };

  return {
    version: 1,
    profile: profileSeed(user),
    assessments: clone(academics.assessments),
    skills: clone(skills.skills),
    projects: clone(projects.projects),
    goals: clone(dashboard.upcoming_goals),
    actions: clone(insights.action_items),
    milestones: clone(roadmap.custom_milestones),
    notifications: [],
    documents: clone(documents.documents),
    interviews: [],
    communitySettings: clone(privacy.settings || DEFAULT_COMMUNITY_SETTINGS),
    communityConnections: clone(COMMUNITY_PROFILES.slice(0, 2)),
    communityRequests: {
      received: [{
        id: 9901,
        status: 'pending',
        created_at: new Date().toISOString(),
        profile: clone(COMMUNITY_PROFILES[2]),
        is_incoming: true,
      }],
      sent: [{
        id: 9902,
        status: 'pending',
        created_at: new Date().toISOString(),
        profile: clone(COMMUNITY_PROFILES[0]),
        is_incoming: false,
      }],
    },
    communityBlocks: [],
  };
}

function loadState(user: UserProfile | null): DemoState {
  const key = storageKey(user);
  const stored = window.sessionStorage.getItem(key);
  if (stored === null) {
    const initial = createInitialState(user);
    window.sessionStorage.setItem(key, JSON.stringify(initial));
    return initial;
  }

  let parsed: unknown;
  try {
    parsed = JSON.parse(stored) as unknown;
  } catch {
    throw new Error('Demo session data is invalid. Clear this tab session and try again.');
  }
  if (!isDemoState(parsed)) {
    throw new Error('Demo session data has an unsupported format. Clear this tab session and try again.');
  }
  return parsed;
}

function persistState(user: UserProfile | null, state: DemoState): void {
  window.sessionStorage.setItem(storageKey(user), JSON.stringify(state));
}

function nextId(items: { id: number }[]): number {
  return Math.max(0, ...items.map((item) => item.id)) + 1;
}

function bodyRecord(options: RequestInit): JsonRecord {
  if (typeof options.body !== 'string') return {};
  try {
    const parsed: unknown = JSON.parse(options.body);
    return isRecord(parsed) ? parsed : {};
  } catch {
    throw new Error('Demo request body is not valid JSON.');
  }
}

function stringValue(body: JsonRecord, key: string, fallback = ''): string {
  const value = body[key];
  return typeof value === 'string' ? value : fallback;
}

function numberValue(body: JsonRecord, key: string, fallback = 0): number {
  const value = body[key];
  return typeof value === 'number' && Number.isFinite(value) ? value : fallback;
}

function booleanValue(body: JsonRecord, key: string, fallback = false): boolean {
  return typeof body[key] === 'boolean' ? body[key] as boolean : fallback;
}

function stringArray(body: JsonRecord, key: string): string[] {
  const value = body[key];
  return Array.isArray(value) ? value.filter((item): item is string => typeof item === 'string') : [];
}

function pathParts(path: string): { route: string; query: URLSearchParams } {
  const parsed = new URL(path, 'https://studentpulse.invalid');
  return { route: parsed.pathname, query: parsed.searchParams };
}

function percent(assessment: AssessmentItem): number {
  return assessment.grading_type === 'percentage'
    ? (assessment.max_score ? (assessment.score / assessment.max_score) * 100 : assessment.score)
    : assessment.score;
}

function updateSkillSummary(skill: SkillMetric): SkillMetric {
  return {
    ...skill,
    verified_level: null,
    effective_score: skill.self_reported_level,
    verification_status: 'Self-reported',
    evidence_count: 0,
    review_required_count: 0,
    evidences: skill.evidences.map((evidence) => ({ ...evidence, verified: false })),
  };
}

function makeDashboard(state: DemoState, user: UserProfile | null): DashboardPayload {
  const dashboard = clone(getDemoResponse('/dashboard/overview', user) as DashboardPayload);
  dashboard.user = clone(state.profile);
  dashboard.skills_overview = clone(state.skills);
  dashboard.academic_trend = state.assessments.map((assessment) => ({
    id: assessment.id,
    date: assessment.date_taken,
    label: assessment.title,
    subject: assessment.subject,
    score: percent(assessment),
  }));
  dashboard.action_plan = clone(state.actions);
  dashboard.upcoming_goals = clone(state.goals);
  dashboard.unread_notifications_count = state.notifications.filter((item) => !item.is_read).length;
  dashboard.document_stats = {
    total: state.documents.length,
    completed: state.documents.filter((item) => item.processing_status === 'Completed').length,
    needs_review: state.documents.filter((item) => item.processing_status === 'Needs Review').length,
  };
  const academicScores = state.assessments.map(percent);
  const academicAverage = academicScores.length
    ? Math.round(academicScores.reduce((sum, score) => sum + score, 0) / academicScores.length)
    : null;
  dashboard.readiness.dimensions.academic = {
    score: academicAverage,
    count: state.assessments.length,
    trend_delta: 0,
    latest_score: academicScores.length ? Math.round(academicScores[academicScores.length - 1]) : null,
  };
  dashboard.readiness.dimensions.skills = {
    score: state.skills.length
      ? Math.round(state.skills.reduce((sum, skill) => sum + skill.self_reported_level, 0) / state.skills.length)
      : null,
    verified_skills_count: 0,
    total_skills_count: state.skills.length,
  };
  dashboard.readiness.dimensions.projects = {
    score: state.projects.length ? 60 : 0,
    total_projects: state.projects.length,
    completed_projects: state.projects.filter((project) => project.status === 'Completed').length,
  };
  dashboard.readiness.dimensions.interview = {
    score: state.interviews.length
      ? Math.round(state.interviews.reduce((sum, interview) => sum + interview.overall_score, 0) / state.interviews.length)
      : 0,
    sessions_count: state.interviews.length,
    latest_score: state.interviews[0]?.overall_score ?? 0,
  };
  dashboard.readiness.explanation = 'Demo-only summary calculated from fictional and session-only sample records.';
  return dashboard;
}

function communityProfile(id: number): CommunityProfile {
  const profile = COMMUNITY_PROFILES.find((item) => item.id === id);
  if (!profile) throw new Error('Demo community profile was not found.');
  return clone(profile);
}

function handleCommunity(
  route: string,
  method: string,
  body: JsonRecord,
  state: DemoState,
  query: URLSearchParams,
): unknown {
  if (route === '/community/settings') {
    if (method === 'GET') return { settings: clone(state.communitySettings) };
    if (method === 'PATCH') {
      state.communitySettings = { ...state.communitySettings, ...body } as CommunitySettings;
      return { settings: clone(state.communitySettings) };
    }
  }
  if (route === '/community/leaderboard' || route === '/community/discover') {
    const search = (query.get('q') || '').toLowerCase();
    const goal = (query.get('goal') || '').toLowerCase();
    const skill = (query.get('skill') || '').toLowerCase();
    const education = (query.get('education') || '').toLowerCase();
    const profiles = COMMUNITY_PROFILES.filter((profile) => {
      const searchable = `${profile.display_name} ${profile.career_goal} ${profile.skills?.map((item) => item.name).join(' ')} ${profile.interests?.join(' ')} ${profile.education?.college} ${profile.education?.degree}`.toLowerCase();
      return (!search || searchable.includes(search))
        && (!goal || profile.career_goal?.toLowerCase().includes(goal))
        && (!skill || profile.skills?.some((item) => item.name.toLowerCase().includes(skill)))
        && (!education || `${profile.education?.college} ${profile.education?.degree}`.toLowerCase().includes(education));
    });
    const page = Math.max(1, Number(query.get('page')) || 1);
    const pageSize = Math.min(50, Math.max(1, Number(query.get('page_size')) || 12));
    const start = (page - 1) * pageSize;
    const pageProfiles = profiles.slice(start, start + pageSize);
    if (route.endsWith('leaderboard')) {
      return {
        entries: pageProfiles,
        page,
        page_size: pageSize,
        total: profiles.length,
        my_rank: { rank: 8, points: 24 },
        ranking_methodology: {
          projects: 'Demo-only fictional activity points.',
          note: 'Fictional profiles; no real student data is used.',
        },
        last_updated: new Date().toISOString(),
      };
    }
    return { profiles: pageProfiles, page, page_size: pageSize, total: profiles.length };
  }
  if (route.startsWith('/community/profiles/')) {
    return communityProfile(Number(route.split('/').pop()));
  }
  if (route === '/community/network') {
    return { connections: clone(state.communityConnections) };
  }
  if (route === '/community/requests') {
    if (method === 'GET') return clone(state.communityRequests);
    if (method === 'POST') {
      const id = numberValue(body, 'recipient_user_id');
      const request: CommunityRequestItem = {
        id: nextId([...state.communityRequests.sent, ...state.communityRequests.received]),
        status: 'pending',
        created_at: new Date().toISOString(),
        profile: communityProfile(id),
        is_incoming: false,
      };
      state.communityRequests.sent.unshift(request);
      return { id: request.id, status: request.status };
    }
  }
  if (route === '/community/blocks') return { blocked: clone(state.communityBlocks) };
  if (route.startsWith('/community/requests/')) {
    const id = Number(route.split('/').pop());
    const request = [...state.communityRequests.sent, ...state.communityRequests.received].find((item) => item.id === id);
    if (!request) throw new Error('Demo connection request was not found.');
    if (method === 'PATCH') {
      const status = stringValue(body, 'status');
      if (status !== 'accepted' && status !== 'declined') throw new Error('Unsupported demo request status.');
      if (status === 'accepted') {
        state.communityConnections.push(clone(request.profile));
      }
      state.communityRequests.sent = state.communityRequests.sent.filter((item) => item.id !== id);
      state.communityRequests.received = state.communityRequests.received.filter((item) => item.id !== id);
      return { id, status };
    }
    if (method === 'DELETE') {
      state.communityRequests.sent = state.communityRequests.sent.filter((item) => item.id !== id);
      state.communityRequests.received = state.communityRequests.received.filter((item) => item.id !== id);
      return undefined;
    }
  }
  if (route.startsWith('/community/network/')) {
    const id = Number(route.split('/').pop());
    state.communityConnections = state.communityConnections.filter((item) => item.id !== id);
    return undefined;
  }
  if (route.startsWith('/community/blocks/')) {
    const id = Number(route.split('/').pop());
    if (method === 'POST') {
      const profile = communityProfile(id);
      if (!state.communityBlocks.some((item) => item.id === id)) {
        state.communityBlocks.push({ id, display_name: profile.display_name });
      }
      state.communityConnections = state.communityConnections.filter((item) => item.id !== id);
      state.communityRequests.sent = state.communityRequests.sent.filter((item) => item.profile.id !== id);
      state.communityRequests.received = state.communityRequests.received.filter((item) => item.profile.id !== id);
      return { status: 'blocked' };
    }
    if (method === 'DELETE') {
      state.communityBlocks = state.communityBlocks.filter((item) => item.id !== id);
      return undefined;
    }
  }
  if (route === '/community/reports' && method === 'POST') {
    return { id: nextId([]) };
  }
  throw new Error('This community action is not available in Demo mode.');
}

export function handleDemoRequest<T>(
  path: string,
  options: RequestInit,
  user: UserProfile | null,
): T {
  const { route, query } = pathParts(path);
  const method = (options.method || 'GET').toUpperCase();
  const body = bodyRecord(options);
  const state = loadState(user);
  let result: unknown;
  let changed = method !== 'GET';

  if (route === '/dashboard' || route === '/dashboard/overview') {
    result = makeDashboard(state, user);
  } else if (route === '/academics') {
    if (method === 'GET') {
      const assessments = state.assessments.filter((item) => !query.get('subject') || item.subject === query.get('subject'));
      const bySubject = new Map<string, number[]>();
      state.assessments.forEach((item) => {
        const values = bySubject.get(item.subject) || [];
        values.push(percent(item));
        bySubject.set(item.subject, values);
      });
      result = {
        total: assessments.length,
        assessments: clone(assessments),
        subject_breakdown: Array.from(bySubject.entries()).map(([subject, values]) => ({
          subject,
          average: Math.round(values.reduce((sum, value) => sum + value, 0) / values.length),
          count: values.length,
        })),
        explanation: {
          summary: 'Session-only Demo results; no real academic record is represented.',
          strengths: [],
          weaknesses: [],
          source_mode: 'demo',
        },
      };
    } else if (method === 'POST') {
      const score = numberValue(body, 'score');
      const maxScore = numberValue(body, 'max_score', 100);
      const item: AssessmentItem = {
        id: nextId(state.assessments),
        title: stringValue(body, 'title'),
        subject: stringValue(body, 'subject'),
        assessment_type: stringValue(body, 'assessment_type', 'Assessment'),
        grading_type: stringValue(body, 'grading_type', 'percentage'),
        score,
        max_score: maxScore,
        weightage: typeof body.weightage === 'number' ? body.weightage : null,
        percentage: maxScore ? (score / maxScore) * 100 : score,
        date_taken: stringValue(body, 'date_taken', new Date().toISOString().slice(0, 10)),
        semester: numberValue(body, 'semester', 1),
        topics_strong: stringArray(body, 'topics_strong'),
        topics_weak: stringArray(body, 'topics_weak'),
        linked_skills: stringArray(body, 'linked_skills'),
        notes: stringValue(body, 'notes'),
      };
      state.assessments.unshift(item);
      result = { ...item, message: 'Added to this Demo session only; no verified evidence was created.' };
    }
  } else if (route.startsWith('/academics/')) {
    const id = Number(route.split('/').pop());
    const index = state.assessments.findIndex((item) => item.id === id);
    if (index < 0) throw new Error('Demo assessment was not found.');
    if (method === 'GET') result = clone(state.assessments[index]);
    else if (method === 'PUT') {
      const updated = { ...state.assessments[index], ...body } as AssessmentItem;
      updated.percentage = updated.max_score ? (updated.score / updated.max_score) * 100 : updated.score;
      state.assessments[index] = updated;
      result = clone(updated);
    } else if (method === 'DELETE') {
      state.assessments.splice(index, 1);
      result = undefined;
    }
  } else if (route === '/skills') {
    if (method === 'GET') {
      result = {
        target_role: state.profile.target_role,
        skills: clone(state.skills),
        radar_data: state.skills.map((skill) => ({
          skill: skill.name,
          verified: 0,
          self_reported: skill.self_reported_level,
          target: 80,
        })),
        category_distribution: Array.from(new Set(state.skills.map((skill) => skill.category))).map((category) => ({
          category,
          verified_avg: 0,
          count: state.skills.filter((skill) => skill.category === category).length,
        })),
      };
    } else if (method === 'POST') {
      const skill = updateSkillSummary({
        id: nextId(state.skills),
        name: stringValue(body, 'name'),
        category: stringValue(body, 'category', 'Other'),
        self_reported_level: numberValue(body, 'self_reported_level'),
        verified_level: null,
        effective_score: numberValue(body, 'self_reported_level'),
        verification_status: 'Self-reported',
        evidence_count: 0,
        evidences: [],
      });
      state.skills.push(skill);
      result = clone(skill);
    }
  } else if (route.startsWith('/skills/')) {
    const parts = route.split('/');
    const skillId = Number(parts[2]);
    const skillIndex = state.skills.findIndex((item) => item.id === skillId);
    if (skillIndex < 0) throw new Error('Demo skill was not found.');
    const evidenceIndex = parts[3] === 'evidence' ? Number(parts[4]) : -1;
    if (parts[3] === 'evidence' && method === 'POST') {
      const evidence: SkillEvidenceItem = {
        id: nextId(state.skills[skillIndex].evidences),
        source_type: stringValue(body, 'source_type', 'sample'),
        title: stringValue(body, 'title'),
        score_contribution: numberValue(body, 'score_contribution'),
        verified: false,
        recorded_at: stringValue(body, 'recorded_at', new Date().toISOString().slice(0, 10)),
      };
      const updated = updateSkillSummary({
        ...state.skills[skillIndex],
        evidences: [...state.skills[skillIndex].evidences, evidence],
      });
      state.skills[skillIndex] = updated;
      result = clone(updated);
    } else if (parts[3] === 'evidence' && method === 'DELETE') {
      const updated = updateSkillSummary({
        ...state.skills[skillIndex],
        evidences: state.skills[skillIndex].evidences.filter((item) => item.id !== evidenceIndex),
      });
      state.skills[skillIndex] = updated;
      result = undefined;
    } else if (method === 'PUT') {
      const current = state.skills[skillIndex];
      state.skills[skillIndex] = updateSkillSummary({
        ...current,
        name: stringValue(body, 'name', current.name),
        category: stringValue(body, 'category', current.category),
        self_reported_level: numberValue(body, 'self_reported_level', current.self_reported_level),
      });
      result = clone(state.skills[skillIndex]);
    } else if (method === 'DELETE') {
      state.skills.splice(skillIndex, 1);
      result = undefined;
    }
  } else if (route === '/projects') {
    if (method === 'GET') result = { projects: clone(state.projects) };
    else if (method === 'POST') {
      const project: ProjectItem = {
        id: nextId(state.projects),
        name: stringValue(body, 'name'),
        description: stringValue(body, 'description'),
        technologies: stringArray(body, 'technologies'),
        github_url: stringValue(body, 'github_url'),
        live_url: stringValue(body, 'live_url'),
        status: stringValue(body, 'status', 'Planned'),
        skills_demonstrated: stringArray(body, 'skills_demonstrated'),
        evidence_summary: stringValue(body, 'evidence_summary'),
        evidence_attachments: Array.isArray(body.evidence_attachments) ? body.evidence_attachments as ProjectItem['evidence_attachments'] : [],
        outcomes: stringValue(body, 'outcomes'),
        evaluation_score: null,
        evaluation_notes: { strengths: [], gaps: ['Demo project is not evaluated or verified.'] },
      };
      state.projects.unshift(project);
      result = clone(project);
    }
  } else if (route.startsWith('/projects/')) {
    const id = Number(route.split('/').pop());
    const index = state.projects.findIndex((item) => item.id === id);
    if (index < 0) throw new Error('Demo project was not found.');
    if (method === 'GET') result = clone(state.projects[index]);
    else if (method === 'PUT') {
      state.projects[index] = { ...state.projects[index], ...body } as ProjectItem;
      result = clone(state.projects[index]);
    } else if (method === 'DELETE') {
      state.projects.splice(index, 1);
      result = undefined;
    }
  } else if (route === '/goals') {
    if (method === 'POST') {
      const goal: GoalItem = {
        id: nextId(state.goals),
        title: stringValue(body, 'title'),
        metric_type: stringValue(body, 'metric_type', 'custom'),
        current: numberValue(body, 'current_value'),
        target: numberValue(body, 'target_value', 100),
        unit: stringValue(body, 'unit', 'unit'),
        due_date: stringValue(body, 'due_date'),
        completed: false,
      };
      state.goals.unshift(goal);
      result = { id: goal.id, title: goal.title };
    }
  } else if (route.startsWith('/goals/')) {
    const id = Number(route.split('/').pop());
    const index = state.goals.findIndex((item) => item.id === id);
    if (index < 0) throw new Error('Demo goal was not found.');
    if (method === 'PUT') {
      const payload = {
        ...state.goals[index],
        title: stringValue(body, 'title', state.goals[index].title),
        current: numberValue(body, 'current_value', state.goals[index].current),
        target: numberValue(body, 'target_value', state.goals[index].target),
        completed: booleanValue(body, 'completed', state.goals[index].completed),
      };
      state.goals[index] = payload;
      result = { id, completed: payload.completed };
    } else if (method === 'DELETE') {
      state.goals.splice(index, 1);
      result = undefined;
    }
  } else if (route === '/actions') {
    if (method === 'POST') {
      const action: ActionItem = {
        id: nextId(state.actions),
        title: stringValue(body, 'title'),
        category: stringValue(body, 'category', 'Custom Goal'),
        priority: stringValue(body, 'priority', 'Medium'),
        estimated_time: stringValue(body, 'estimated_time', '2 hours'),
        why_it_matters: stringValue(body, 'why_it_matters'),
        expected_benefit: stringValue(body, 'expected_benefit'),
        source_evidence: stringValue(body, 'source_evidence', 'Demo session item'),
        completed: false,
        due_label: stringValue(body, 'due_label', 'This week'),
      };
      state.actions.unshift(action);
      result = { id: action.id, title: action.title };
    }
  } else if (route.startsWith('/actions/')) {
    const id = Number(route.split('/').pop());
    const index = state.actions.findIndex((item) => item.id === id);
    if (index < 0) throw new Error('Demo action was not found.');
    if (method === 'PUT' || method === 'PATCH') {
      state.actions[index] = {
        ...state.actions[index],
        title: stringValue(body, 'title', state.actions[index].title),
        priority: stringValue(body, 'priority', state.actions[index].priority),
        estimated_time: stringValue(body, 'estimated_time', state.actions[index].estimated_time),
        why_it_matters: stringValue(body, 'why_it_matters', state.actions[index].why_it_matters),
        expected_benefit: stringValue(body, 'expected_benefit', state.actions[index].expected_benefit),
        completed: booleanValue(body, 'completed', state.actions[index].completed),
      };
      result = { id, title: state.actions[index].title, completed: state.actions[index].completed };
    } else if (method === 'DELETE') {
      state.actions.splice(index, 1);
      result = undefined;
    }
  } else if (route === '/interviews') {
    result = { sessions: clone(state.interviews) };
  } else if (route === '/interviews/question' && method === 'POST') {
    result = {
      question: 'A web application exposes an administrative API. How would you assess and reduce the risk of broken access control?',
      expected_concepts: ['Object-level authorization', 'Least privilege', 'Negative tests', 'Audit logging'],
      target_role: stringValue(body, 'target_role', 'Security Engineer'),
      difficulty: stringValue(body, 'difficulty', 'Intermediate'),
      category: stringValue(body, 'category', 'Technical'),
    };
  } else if (route === '/interviews/submit' && method === 'POST') {
    const answer = stringValue(body, 'answer').trim();
    if (answer.length < 10) throw new Error('Please write at least a brief structured answer before submitting.');
    const session: InterviewSessionItem = {
      id: nextId(state.interviews),
      target_role: stringValue(body, 'target_role', 'Security Engineer'),
      difficulty: stringValue(body, 'difficulty', 'Intermediate'),
      category: stringValue(body, 'category', 'Technical'),
      question: stringValue(body, 'question'),
      answer,
      relevance_score: 72,
      technical_accuracy_score: 68,
      clarity_score: Math.min(90, 50 + Math.round(answer.length / 30)),
      structure_score: answer.includes('\n') ? 76 : 62,
      overall_score: 68,
      areas_to_improve: ['Explain how authorization is checked for every requested object.', 'Include negative tests and audit logging in the mitigation plan.'],
      suggested_approach: 'Define the access-control boundary, test both authorized and unauthorized object IDs, enforce least privilege server-side, and log security-relevant decisions.',
      evaluation_mode: 'demo-sample',
      ai_provider: 'none',
      feedback_payload: {
        overall_evaluation: 'Demo rubric only; this sample feedback is not generated by AI.',
        evaluation_dimensions: {
          technical_correctness: 68,
          conceptual_understanding: 70,
          clarity_of_explanation: 68,
          problem_solving_approach: 66,
          communication_quality: 70,
        },
        strengths: ['The response addresses authorization risk.'],
        weaknesses: ['Add a concrete negative-test strategy.'],
        missing_concepts: ['Object-level authorization checks'],
        improved_sample_answer: 'Keep authorization checks on the server and verify access to each requested object.',
        learning_recommendations: ['Review object-level authorization testing.'],
        ai_notice: 'Demo sample feedback only. Your answer stays in this tab session and is not sent to an AI provider or backend.',
      },
      created_at: new Date().toISOString(),
    };
    state.interviews.unshift(session);
    result = {
      session_id: session.id,
      relevance_score: session.relevance_score,
      technical_accuracy_score: session.technical_accuracy_score,
      clarity_score: session.clarity_score,
      structure_score: session.structure_score,
      overall_score: session.overall_score,
      matched_concepts: ['Authorization risk'],
      areas_to_improve: session.areas_to_improve,
      suggested_approach: session.suggested_approach,
      evaluation_mode: session.evaluation_mode,
      ai_provider: 'none',
      feedback_payload: session.feedback_payload,
      note: 'Demo sample only; no live AI evaluation was performed.',
    };
  } else if (route.startsWith('/interviews/')) {
    const id = Number(route.split('/').pop());
    if (method !== 'DELETE') throw new Error('This interview action is not available in Demo mode.');
    state.interviews = state.interviews.filter((item) => item.id !== id);
    result = undefined;
  } else if (route === '/ai/status') {
    result = getDemoResponse(path, user);
  } else if (route === '/insights' || route === '/insights/generate') {
    const insightResponse = getDemoResponse('/insights', user) as {
      target_role: string;
      readiness_score: number | null;
      calculation_status?: string;
      coverage_percent: number;
      ai_status: unknown;
      ai_provider?: string;
      ai_notice?: string;
      insights: InsightItem[];
      source_mode: string;
    };
    result = {
      ...insightResponse,
      target_role: state.profile.target_role,
      insights: clone(insightResponse.insights),
      action_items: clone(state.actions),
    };
  } else if (route === '/roadmap') {
    const roadmap = getDemoResponse('/roadmap', user) as Record<string, unknown> & { custom_milestones: DemoMilestone[] };
    const selectedRole = query.get('role') || state.profile.target_role;
    result = {
      ...roadmap,
      selected_role: selectedRole,
      custom_milestones: clone(state.milestones.filter((item) => item.target_role === selectedRole)),
    };
  } else if (route === '/roadmap/milestones' && method === 'POST') {
    const milestone: DemoMilestone = {
      id: nextId(state.milestones),
      target_role: stringValue(body, 'target_role', state.profile.target_role),
      phase: stringValue(body, 'phase', 'Portfolio Polish'),
      title: stringValue(body, 'title'),
      description: stringValue(body, 'description'),
      required_skills: [],
      recommended_project: stringValue(body, 'recommended_project'),
      certification: stringValue(body, 'certification'),
      completed: false,
    };
    state.milestones.push(milestone);
    result = { id: milestone.id, title: milestone.title };
  } else if (route.startsWith('/roadmap/milestones/')) {
    const id = Number(route.split('/').pop());
    const index = state.milestones.findIndex((item) => item.id === id);
    if (index < 0) throw new Error('Demo milestone was not found.');
    if (method === 'PUT') {
      state.milestones[index] = {
        ...state.milestones[index],
        title: stringValue(body, 'title', state.milestones[index].title),
        description: stringValue(body, 'description', state.milestones[index].description),
        completed: booleanValue(body, 'completed', state.milestones[index].completed),
      };
      result = { id, completed: state.milestones[index].completed };
    } else if (method === 'DELETE') {
      state.milestones.splice(index, 1);
      result = undefined;
    }
  } else if (route === '/notifications') {
    if (method === 'GET') {
      result = {
        unread_count: state.notifications.filter((item) => !item.is_read).length,
        notifications: clone(state.notifications),
      };
    } else if (method === 'POST') {
      const notification: NotificationItem = {
        id: nextId(state.notifications),
        category: stringValue(body, 'category', 'Demo'),
        title: stringValue(body, 'title', 'Demo notification'),
        message: stringValue(body, 'message'),
        link_path: stringValue(body, 'link_path'),
        is_read: false,
        created_at: new Date().toISOString(),
      };
      state.notifications.unshift(notification);
      result = clone(notification);
    }
  } else if (route === '/notifications/read-all' && method === 'PATCH') {
    state.notifications = state.notifications.map((item) => ({ ...item, is_read: true }));
    result = { message: 'All Demo notifications marked read for this session.' };
  } else if (route.startsWith('/notifications/')) {
    const parts = route.split('/');
    const id = Number(parts[2]);
    const index = state.notifications.findIndex((item) => item.id === id);
    if (index < 0) throw new Error('Demo notification was not found.');
    if (parts[3] === 'read' && method === 'PATCH') {
      state.notifications[index] = { ...state.notifications[index], is_read: true };
      result = { id, is_read: true };
    } else if (method === 'DELETE') {
      state.notifications.splice(index, 1);
      result = undefined;
    }
  } else if (route === '/settings' || route === '/profile') {
    if (method === 'GET') result = { user: clone(state.profile) };
    else if (method === 'PUT') {
      state.profile = { ...state.profile, ...body, data_mode: 'demo', is_demo: true } as UserProfile;
      result = { user: clone(state.profile) };
    }
  } else if (route === '/documents') {
    result = { documents: clone(state.documents) };
  } else if (route.startsWith('/documents/')) {
    const parts = route.split('/');
    const id = Number(parts[2]);
    const index = state.documents.findIndex((item) => item.id === id);
    if (index < 0) throw new Error('Demo document was not found.');
    if (parts[3] === 'fields' && method === 'PATCH') {
      const fieldId = Number(parts[4]);
      const fieldIndex = state.documents[index].extracted_fields.findIndex((item) => item.id === fieldId);
      if (fieldIndex < 0) throw new Error('Demo extracted field was not found.');
      const document = state.documents[index];
      const extractedFields = [...document.extracted_fields];
      extractedFields[fieldIndex] = {
        ...extractedFields[fieldIndex],
        field_value: stringValue(body, 'field_value', extractedFields[fieldIndex].field_value),
        review_status: stringValue(body, 'action') === 'confirm' ? 'confirmed' : 'rejected',
      };
      state.documents[index] = { ...document, extracted_fields: extractedFields };
      result = clone(state.documents[index]);
    } else if (method === 'GET') result = clone(state.documents[index]);
    else if (method === 'PATCH') {
      state.documents[index] = { ...state.documents[index], category: stringValue(body, 'category', state.documents[index].category) };
      result = clone(state.documents[index]);
    } else if (method === 'DELETE') {
      state.documents.splice(index, 1);
      result = undefined;
    }
  } else if (route.startsWith('/community/')) {
    result = handleCommunity(route, method, body, state, query);
  } else if (route.startsWith('/search')) {
    const term = (query.get('q') || '').toLowerCase();
    const results = [
      ...state.assessments.map((item) => ({ type: 'assessment', id: item.id, title: item.title, subtitle: item.subject, path: `/app/academics?selected=${item.id}` })),
      ...state.projects.map((item) => ({ type: 'project', id: item.id, title: item.name, subtitle: item.status, path: `/app/projects?selected=${item.id}` })),
      ...state.skills.map((item) => ({ type: 'skill', id: item.id, title: item.name, subtitle: item.category, path: '/app/skills' })),
    ].filter((item) => `${item.title} ${item.subtitle}`.toLowerCase().includes(term));
    result = { query: query.get('q') || '', results };
  } else {
    throw new Error('No session-only Demo action is available for this view.');
  }

  if (changed) persistState(user, state);
  return result as T;
}

export function createDemoDocumentMetadata(
  file: Pick<File, 'name' | 'type' | 'size'>,
  category: string,
  user: UserProfile | null,
): UploadedDocumentItem {
  const state = loadState(user);
  const extension = file.name.includes('.') ? `.${file.name.split('.').pop() || ''}` : '';
  const document: UploadedDocumentItem = {
    id: nextId(state.documents),
    original_filename: file.name,
    category,
    mime_type: file.type || 'application/octet-stream',
    extension,
    file_size: file.size,
    processing_status: 'Demo metadata only',
    page_count: 0,
    extracted_text: 'Demo metadata only. File content was not read, uploaded, or stored.',
    error_reason: '',
    created_at: new Date().toISOString(),
    extracted_fields: [],
  };
  state.documents.unshift(document);
  persistState(user, state);
  return clone(document);
}
