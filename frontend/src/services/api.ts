import type {
  AIStatusPayload,
  AssessmentItem,
  CommunityBlockedUser,
  CommunityProfile,
  CommunityRequestItem,
  CommunitySettings,
  DashboardPayload,
  InsightItem,
  InterviewFeedbackPayload,
  InterviewSessionItem,
  NotificationItem,
  ProjectItem,
  SkillMetric,
  UploadedDocumentItem,
  UserProfile,
} from '@/types';
import { createDemoDocumentMetadata, handleDemoRequest } from '@/services/demoStore';
import { supabase } from '@/lib/supabase';

const API_BASE = (import.meta.env.VITE_API_URL as string | undefined) || '/api/v1';
let clientMode: 'demo' | 'real' = 'demo';
let signedInUser: UserProfile | null = null;

export function setClientDataMode(mode: 'demo' | 'real', user: UserProfile | null) {
  clientMode = mode;
  signedInUser = user;
}

async function request<T>(path: string, options: RequestInit = {}): Promise<T> {
  const isSetupRequest = path.includes('setup=1');
  const bypassDemoData = path.startsWith('/auth/') || path.startsWith('/health') || isSetupRequest;

  if (clientMode === 'demo' && !bypassDemoData) {
    return handleDemoRequest<T>(path, options, signedInUser);
  }

  const headers = new Headers(options.headers);
  const isFormData = typeof FormData !== 'undefined' && options.body instanceof FormData;
  if (options.body && !isFormData && !headers.has('Content-Type')) {
    headers.set('Content-Type', 'application/json');
  }
  const sessionResult = supabase ? await supabase.auth.getSession() : null;
  if (sessionResult?.error) {
    throw new Error('Could not read the Supabase session.');
  }
  const token = sessionResult?.data.session?.access_token;
  if (token) {
    headers.set('Authorization', `Bearer ${token}`);
  }

  const res = await fetch(`${API_BASE}${path}`, {
    ...options,
    headers,
  });

  if (!res.ok) {
    let msg = `Request failed (${res.status})`;
    try {
      const body = await res.json();
      if (body?.detail) {
        msg = typeof body.detail === 'string' ? body.detail : JSON.stringify(body.detail);
      }
    } catch {
      // ignore json parse error
    }
    throw new Error(msg);
  }

  if (res.status === 204) {
    return undefined as T;
  }
  return res.json() as Promise<T>;
}

export const api = {
  health: () => request<{ status: string; llm_configured: boolean; ai: AIStatusPayload }>('/health'),
  getAiStatus: () => request<AIStatusPayload>('/ai/status'),

  // Auth & Account
  me: () => request<{ user: UserProfile }>('/auth/me'),
  updateDataMode: (mode: 'demo' | 'real') =>
    request<{ user: UserProfile }>('/auth/data-mode', {
      method: 'PATCH',
      body: JSON.stringify({ mode }),
    }),

  completeOnboarding: (payload: {
    college: string;
    degree: string;
    semester: number;
    technical_interests: string[];
    current_skills: { name: string; category: string; self_reported_level: number }[];
    target_role: string;
    career_goals: string;
  }) =>
    request<{ user: UserProfile }>('/onboarding?setup=1', {
      method: 'POST',
      body: JSON.stringify(payload),
    }),

  // Dashboard, Goals & Search
  getDashboard: () => request<DashboardPayload>('/dashboard/overview'),
  createGoal: (payload: {
    title: string;
    metric_type?: string;
    current_value?: number;
    target_value: number;
    unit?: string;
    due_date?: string;
  }) =>
    request<{ id: number; title: string }>('/goals', {
      method: 'POST',
      body: JSON.stringify(payload),
    }),
  updateGoal: (id: number, payload: { title?: string; current_value?: number; target_value?: number; completed?: boolean }) =>
    request<{ id: number; completed: boolean }>(`/goals/${id}`, {
      method: 'PUT',
      body: JSON.stringify(payload),
    }),
  deleteGoal: (id: number) =>
    request<void>(`/goals/${id}`, {
      method: 'DELETE',
    }),
  search: (q: string) =>
    request<{ query: string; results: { type: string; id: number; title: string; subtitle: string; path: string }[] }>(
      `/search?q=${encodeURIComponent(q)}`
    ),

  // Academics (Full CRUD)
  getAcademics: (subject?: string) =>
    request<{
      total: number;
      assessments: AssessmentItem[];
      subject_breakdown: { subject: string; average: number; count: number }[];
      explanation: { summary: string; strengths: string[]; weaknesses: string[]; source_mode: string };
    }>(`/academics${subject && subject !== 'All' ? `?subject=${encodeURIComponent(subject)}` : ''}`),
  getAssessment: (id: number) => request<AssessmentItem>(`/academics/${id}`),
  createAssessment: (payload: {
    title: string;
    subject: string;
    assessment_type: string;
    grading_type?: string;
    score: number;
    max_score: number;
    weightage?: number | null;
    date_taken: string;
    semester: number;
    topics_strong: string[];
    topics_weak: string[];
    linked_skills: string[];
    notes: string;
  }) =>
    request<AssessmentItem & { message: string }>('/academics', {
      method: 'POST',
      body: JSON.stringify(payload),
    }),
  updateAssessment: (id: number, payload: Partial<AssessmentItem>) =>
    request<AssessmentItem>(`/academics/${id}`, {
      method: 'PUT',
      body: JSON.stringify(payload),
    }),
  deleteAssessment: (id: number) =>
    request<void>(`/academics/${id}`, {
      method: 'DELETE',
    }),

  // Skills & Evidence (Full CRUD)
  getSkills: () =>
    request<{
      target_role: string;
      skills: SkillMetric[];
      radar_data: { skill: string; verified: number; self_reported: number; target: number }[];
      category_distribution: { category: string; verified_avg: number; count: number }[];
    }>('/skills'),
  createSkill: (payload: { name: string; category: string; self_reported_level: number }) =>
    request<SkillMetric>('/skills', {
      method: 'POST',
      body: JSON.stringify(payload),
    }),
  updateSkill: (id: number, payload: { name?: string; category?: string; self_reported_level?: number }) =>
    request<SkillMetric>(`/skills/${id}`, {
      method: 'PUT',
      body: JSON.stringify(payload),
    }),
  deleteSkill: (id: number) =>
    request<void>(`/skills/${id}`, {
      method: 'DELETE',
    }),
  addSkillEvidence: (
    skillId: number,
    payload: { source_type: string; title: string; score_contribution: number; recorded_at: string }
  ) =>
    request<SkillMetric>(`/skills/${skillId}/evidence`, {
      method: 'POST',
      body: JSON.stringify(payload),
    }),
  deleteSkillEvidence: (skillId: number, evidenceId: number) =>
    request<void>(`/skills/${skillId}/evidence/${evidenceId}`, {
      method: 'DELETE',
    }),

  // Projects (Full CRUD)
  getProjects: () => request<{ projects: ProjectItem[] }>('/projects'),
  getProject: (id: number) => request<ProjectItem>(`/projects/${id}`),
  createProject: (payload: Omit<ProjectItem, 'id' | 'evaluation_score' | 'evaluation_notes'>) =>
    request<ProjectItem>('/projects', {
      method: 'POST',
      body: JSON.stringify(payload),
    }),
  updateProject: (id: number, payload: Partial<Omit<ProjectItem, 'id' | 'evaluation_score' | 'evaluation_notes'>>) =>
    request<ProjectItem>(`/projects/${id}`, {
      method: 'PUT',
      body: JSON.stringify(payload),
    }),
  deleteProject: (id: number) =>
    request<void>(`/projects/${id}`, {
      method: 'DELETE',
    }),

  // Interviews (Full CRUD)
  getInterviews: () => request<{ sessions: InterviewSessionItem[] }>('/interviews'),
  deleteInterview: (id: number) =>
    request<void>(`/interviews/${id}`, {
      method: 'DELETE',
    }),
  generateQuestion: (payload: { target_role: string; difficulty: string; category: string }) =>
    request<{
      question: string;
      expected_concepts: string[];
      target_role: string;
      difficulty: string;
      category: string;
    }>('/interviews/question', {
      method: 'POST',
      body: JSON.stringify(payload),
    }),
  submitInterview: (payload: {
    target_role: string;
    difficulty: string;
    category: string;
    question: string;
    answer: string;
  }) =>
    request<{
      session_id: number;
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
    }>('/interviews/submit', {
      method: 'POST',
      body: JSON.stringify(payload),
    }),

  // Insights & Actions (Full CRUD)
  getInsights: () =>
    request<{
      target_role: string;
      readiness_score: number | null;
      calculation_status?: string;
      coverage_percent: number;
      ai_status: AIStatusPayload;
      ai_provider?: string;
      ai_model?: string;
      ai_notice?: string;
      insights: InsightItem[];
      action_items: {
        id: number;
        title: string;
        category: string;
        priority: string;
        estimated_time: string;
        why_it_matters: string;
        expected_benefit: string;
        source_evidence: string;
        completed: boolean;
        due_label: string;
      }[];
      source_mode: string;
    }>('/insights'),
  generateInsights: () =>
    request<{
      target_role: string;
      readiness_score: number | null;
      calculation_status?: string;
      coverage_percent: number;
      ai_status: AIStatusPayload;
      ai_provider?: string;
      ai_model?: string;
      ai_notice?: string;
      insights: InsightItem[];
      action_items: {
        id: number;
        title: string;
        category: string;
        priority: string;
        estimated_time: string;
        why_it_matters: string;
        expected_benefit: string;
        source_evidence: string;
        completed: boolean;
        due_label: string;
      }[];
      source_mode: string;
    }>('/insights/generate', { method: 'POST' }),
  createAction: (payload: {
    title: string;
    category: string;
    priority: string;
    estimated_time: string;
    why_it_matters: string;
    expected_benefit: string;
    source_evidence: string;
    due_label: string;
  }) =>
    request<{ id: number; title: string }>('/actions', {
      method: 'POST',
      body: JSON.stringify(payload),
    }),
  updateAction: (
    id: number,
    payload: { title?: string; priority?: string; estimated_time?: string; why_it_matters?: string; expected_benefit?: string; completed?: boolean }
  ) =>
    request<{ id: number; title: string; completed: boolean }>(`/actions/${id}`, {
      method: 'PUT',
      body: JSON.stringify(payload),
    }),
  toggleAction: (id: number, completed: boolean) =>
    request<{ id: number; completed: boolean }>(`/actions/${id}`, {
      method: 'PATCH',
      body: JSON.stringify({ completed }),
    }),
  deleteAction: (id: number) =>
    request<void>(`/actions/${id}`, {
      method: 'DELETE',
    }),

  // Roadmap & Custom Milestones (Full CRUD)
  getRoadmap: (role?: string) =>
    request<{
      available_roles: string[];
      selected_role: string;
      summary: string;
      skill_comparison: { skill: string; category: string; current_verified: number; target: number; met: boolean }[];
      milestones: {
        step: number;
        phase: string;
        title: string;
        description: string;
        required_skills: string[];
        recommended_project: string;
        certification: string;
        progress_percent: number;
        status: string;
      }[];
      custom_milestones: {
        id: number;
        target_role: string;
        phase: string;
        title: string;
        description: string;
        required_skills: string[];
        recommended_project: string;
        certification: string;
        completed: boolean;
      }[];
    }>(`/roadmap${role ? `?role=${encodeURIComponent(role)}` : ''}`),
  createMilestone: (payload: {
    target_role: string;
    phase: string;
    title: string;
    description: string;
    recommended_project?: string;
    certification?: string;
  }) =>
    request<{ id: number; title: string }>('/roadmap/milestones', {
      method: 'POST',
      body: JSON.stringify(payload),
    }),
  updateMilestone: (id: number, payload: { completed?: boolean; title?: string; description?: string }) =>
    request<{ id: number; completed: boolean }>(`/roadmap/milestones/${id}`, {
      method: 'PUT',
      body: JSON.stringify(payload),
    }),
  deleteMilestone: (id: number) =>
    request<void>(`/roadmap/milestones/${id}`, {
      method: 'DELETE',
    }),

  // Notifications
  getNotifications: () => request<{ unread_count: number; notifications: NotificationItem[] }>('/notifications'),
  createDemoNotification: (payload: { title: string; message: string; category?: string; link_path?: string }) =>
    request<NotificationItem>('/notifications', {
      method: 'POST',
      body: JSON.stringify(payload),
    }),
  markNotificationRead: (id: number) => request<{ id: number; is_read: boolean }>(`/notifications/${id}/read`, { method: 'PATCH' }),
  markAllNotificationsRead: () => request<{ message: string }>('/notifications/read-all', { method: 'PATCH' }),
  deleteNotification: (id: number) => request<void>(`/notifications/${id}`, { method: 'DELETE' }),

  // Settings & Profile
  getSettings: () => request<{ user: UserProfile }>('/settings'),
  updateSettings: (payload: Partial<UserProfile>) =>
    request<{ user: UserProfile }>('/settings', {
      method: 'PUT',
      body: JSON.stringify(payload),
    }),
  getCommunitySettings: () => request<{ settings: CommunitySettings }>('/community/settings'),
  updateCommunitySettings: (payload: Partial<CommunitySettings>) =>
    request<{ settings: CommunitySettings }>('/community/settings', {
      method: 'PATCH',
      body: JSON.stringify(payload),
    }),
  getCommunityLeaderboard: (filters: {
    page?: number;
    page_size?: number;
    q?: string;
    goal?: string;
    skill?: string;
    education?: string;
  } = {}) => {
    const params = new URLSearchParams();
    Object.entries(filters).forEach(([key, value]) => {
      if (value !== undefined && value !== '') params.set(key, String(value));
    });
    const suffix = params.toString();
    return request<{
      entries: (CommunityProfile & { rank: number; points: number })[];
      page: number;
      page_size: number;
      total: number;
      my_rank: { rank: number; points: number } | null;
      ranking_methodology: Record<string, string>;
      last_updated: string;
    }>(`/community/leaderboard${suffix ? `?${suffix}` : ''}`);
  },
  getCommunityDiscover: (filters: {
    page?: number;
    page_size?: number;
    q?: string;
    goal?: string;
    skill?: string;
    education?: string;
  } = {}) => {
    const params = new URLSearchParams();
    Object.entries(filters).forEach(([key, value]) => {
      if (value !== undefined && value !== '') params.set(key, String(value));
    });
    const suffix = params.toString();
    return request<{ profiles: CommunityProfile[]; page: number; page_size: number; total: number }>(
      `/community/discover${suffix ? `?${suffix}` : ''}`
    );
  },
  getCommunityProfile: (id: number) => request<CommunityProfile>(`/community/profiles/${id}`),
  getCommunityNetwork: () => request<{ connections: CommunityProfile[] }>('/community/network'),
  getCommunityRequests: () =>
    request<{ sent: CommunityRequestItem[]; received: CommunityRequestItem[] }>('/community/requests'),
  getCommunityBlocks: () => request<{ blocked: CommunityBlockedUser[] }>('/community/blocks'),
  sendCommunityRequest: (recipient_user_id: number) =>
    request<{ id: number; status: string }>('/community/requests', {
      method: 'POST',
      body: JSON.stringify({ recipient_user_id }),
    }),
  updateCommunityRequest: (id: number, status: 'accepted' | 'declined') =>
    request<{ id: number; status: string }>(`/community/requests/${id}`, {
      method: 'PATCH',
      body: JSON.stringify({ status }),
    }),
  cancelCommunityRequest: (id: number) =>
    request<void>(`/community/requests/${id}`, { method: 'DELETE' }),
  removeCommunityConnection: (userId: number) =>
    request<void>(`/community/network/${userId}`, { method: 'DELETE' }),
  blockCommunityUser: (userId: number) =>
    request<{ status: string }>(`/community/blocks/${userId}`, { method: 'POST' }),
  unblockCommunityUser: (userId: number) =>
    request<void>(`/community/blocks/${userId}`, { method: 'DELETE' }),
  reportCommunityUser: (reported_user_id: number, category: 'spam' | 'harassment' | 'impersonation' | 'other', description: string) =>
    request<{ id: number }>('/community/reports', {
      method: 'POST',
      body: JSON.stringify({ reported_user_id, category, description }),
    }),

  // Documents (Secure Upload & CRUD)
  getDocuments: (setup = false) => request<{ documents: UploadedDocumentItem[] }>(`/documents${setup ? '?setup=1' : ''}`),
  getDocument: (id: number, setup = false) => request<UploadedDocumentItem>(`/documents/${id}${setup ? '?setup=1' : ''}`),
  uploadDocument: async (file: File, category: string, setup = false): Promise<UploadedDocumentItem> => {
    if (clientMode === 'demo' && !setup) {
      return createDemoDocumentMetadata(file, category, signedInUser);
    }
    const formData = new FormData();
    formData.append('file', file);
    formData.append('category', category);
    const sessionResult = supabase ? await supabase.auth.getSession() : null;
    if (sessionResult?.error) throw new Error('Could not read the Supabase session.');
    const token = sessionResult?.data.session?.access_token;
    const res = await fetch(`${API_BASE}/documents${setup ? '?setup=1' : ''}`, {
      method: 'POST',
      headers: token ? { Authorization: `Bearer ${token}` } : {},
      body: formData,
    });
    if (!res.ok) {
      let msg = `Upload failed (${res.status})`;
      try {
        const b = await res.json();
        if (b?.detail) msg = b.detail;
      } catch {
        // ignore
      }
      throw new Error(msg);
    }
    return res.json() as Promise<UploadedDocumentItem>;
  },
  updateDocumentCategory: (id: number, category: string) =>
    request<UploadedDocumentItem>(`/documents/${id}`, {
      method: 'PATCH',
      body: JSON.stringify({ category }),
    }),
  reviewExtractedField: (docId: number, fieldId: number, action: 'confirm' | 'reject', fieldValue?: string, setup = false) =>
    request<UploadedDocumentItem>(`/documents/${docId}/fields/${fieldId}${setup ? '?setup=1' : ''}`, {
      method: 'PATCH',
      body: JSON.stringify({ action, field_value: fieldValue }),
    }),
  downloadDocument: async (id: number, filename: string) => {
    if (clientMode === 'demo') throw new Error('Sample documents are not downloadable.');
    const sessionResult = supabase ? await supabase.auth.getSession() : null;
    if (sessionResult?.error) throw new Error('Could not read the Supabase session.');
    const token = sessionResult?.data.session?.access_token;
    const res = await fetch(`${API_BASE}/documents/${id}/download`, {
      headers: token ? { Authorization: `Bearer ${token}` } : {},
    });
    if (!res.ok) throw new Error('Download failed');
    const blob = await res.blob();
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = filename;
    document.body.appendChild(a);
    a.click();
    a.remove();
    URL.revokeObjectURL(url);
  },
  deleteDocument: (id: number) =>
    request<void>(`/documents/${id}`, {
      method: 'DELETE',
    }),
};
