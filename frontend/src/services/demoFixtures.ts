import type { DashboardPayload, UserProfile } from '@/types';

const demoProfile = (signedInUser: UserProfile | null): UserProfile => ({
  id: signedInUser?.id ?? 0,
  email: signedInUser?.email ?? '',
  full_name: signedInUser?.full_name ?? 'Student',
  avatar_url: signedInUser?.avatar_url ?? '',
  data_mode: 'demo',
  role: 'student',
  headline: 'Cybersecurity student',
  bio: '',
  college: 'Northstar Institute of Technology',
  degree: 'B.Tech Computer Science',
  specialization: 'Cybersecurity',
  semester: 6,
  graduation_year: 2027,
  location: '',
  linkedin_url: '',
  github_url: '',
  portfolio_url: '',
  target_role: 'Security Engineer',
  career_goals: 'Build practical security engineering skills.',
  technical_interests: ['Cybersecurity', 'Cloud Security'],
  onboarding_completed: true,
  notification_prefs: {},
  privacy_prefs: {},
  profile_completeness: {
    percent: 84,
    completed_fields: 8,
    total_fields: 10,
    missing_fields: ['Add a project', 'Complete an interview practice'],
  },
  is_demo: true,
});

const aiStatus = {
  configured: false,
  active_provider: 'none',
  active_model: '',
  live_generation_succeeded: false,
  operating_mode: 'demo',
  mode_label: 'Demo / Sample Data',
  providers: {},
};

const demoSkills = [
  {
    id: 1,
    name: 'Python',
    category: 'Programming',
    self_reported_level: 72,
    verified_level: null,
    effective_score: 72,
    verification_status: 'Self-reported',
    evidence_count: 0,
    evidences: [],
  },
  {
    id: 2,
    name: 'Network Security',
    category: 'Cybersecurity',
    self_reported_level: 64,
    verified_level: null,
    effective_score: 64,
    verification_status: 'Self-reported',
    evidence_count: 0,
    evidences: [],
  },
  {
    id: 3,
    name: 'SQL',
    category: 'Databases',
    self_reported_level: 58,
    verified_level: null,
    effective_score: 58,
    verification_status: 'Self-reported',
    evidence_count: 0,
    evidences: [],
  },
];

const demoProjects = [
  {
    id: 1,
    name: 'Secure API Lab',
    description: 'A fictional sample project for demonstrating the portfolio view.',
    technologies: ['Python', 'FastAPI', 'JWT'],
    github_url: '',
    live_url: '',
    status: 'In Progress',
    skills_demonstrated: ['Python', 'API Security'],
    evidence_summary: 'Demo-only project summary; no real project has been evaluated.',
    evidence_attachments: [],
    outcomes: '',
    evaluation_score: null,
    evaluation_notes: {},
  },
];

const demoInsights = [
  {
    id: 'demo-insight-1',
    type: 'skill',
    title: 'Build hands-on security evidence',
    insight: 'The sample profile lists Network Security as a self-reported skill without verified evidence.',
    source_evidence: 'Demo fixture: Network Security is self-reported.',
    supporting_evidence: ['Sample profile skill: Network Security'],
    confidence_level: 'Medium',
    priority: 'High',
    expected_outcome: 'A completed security lab can provide concrete evidence to review.',
    recommended_action: 'Document a small network-security lab and attach its source or report.',
  },
];

const demoDashboard = (signedInUser: UserProfile | null): DashboardPayload => ({
  user: demoProfile(signedInUser),
  readiness: {
    overall_score: 68,
    calculation_status: 'partial_evidence',
    explanation: 'Sample readiness score based only on fictional demo data.',
    contributing_dimensions: ['skills', 'projects'],
    target_role: 'Security Engineer',
    target_benchmark: 75,
    coverage_percent: 67,
    missing_dimensions: ['academic', 'interview'],
    weights: { academic: 0.3, skills: 0.3, projects: 0.2, interview: 0.2 },
    score_label: 'Developing',
    dimensions: {
      academic: { score: 72, count: 3, trend_delta: 4, latest_score: 78 },
      skills: { score: 65, verified_skills_count: 0, total_skills_count: 3 },
      projects: { score: 60, total_projects: 1, completed_projects: 0 },
      interview: { score: 0, sessions_count: 0, latest_score: 0 },
    },
  },
  skills_overview: demoSkills,
  academic_trend: [
    { id: 1, date: '2025-01-15', label: 'Network Security', subject: 'Cybersecurity', score: 72 },
    { id: 2, date: '2025-03-12', label: 'Database Systems', subject: 'Databases', score: 78 },
    { id: 3, date: '2025-05-20', label: 'Computer Networks', subject: 'Networks', score: 81 },
  ],
  recommendations: demoInsights,
  action_plan: [
    {
      id: 1,
      title: 'Complete a network security lab',
      category: 'Project',
      priority: 'High',
      estimated_time: '3-5 hours',
      why_it_matters: 'The fictional profile has no completed security project.',
      expected_benefit: 'Creates a concrete artifact to review.',
      source_evidence: 'Demo fixture: one in-progress project.',
      completed: false,
      due_label: 'This week',
    },
  ],
  recent_activity: [
    { id: 1, event_type: 'assessment', title: 'Database Systems assessment', detail: 'Sample score: 78%', timestamp_label: 'May 20' },
    { id: 2, event_type: 'skill', title: 'Network Security listed', detail: 'Self-reported demo skill', timestamp_label: 'May 18' },
  ],
  upcoming_goals: [
    { id: 1, title: 'Complete security lab', metric_type: 'projects', current: 0, target: 1, unit: 'project', due_date: '2025-08-01', completed: false },
  ],
  unread_notifications_count: 0,
  document_stats: { total: 1, completed: 1, needs_review: 0 },
});

const demoDocument = {
  id: 1,
  original_filename: 'Sample Resume.pdf',
  category: 'Resume',
  mime_type: 'application/pdf',
  extension: '.pdf',
  file_size: 128000,
  processing_status: 'Completed',
  page_count: 1,
  extracted_text: 'Fictional demo document. No real student document is shown.',
  error_reason: '',
  created_at: '2025-05-20',
  extracted_fields: [],
};

function routePath(path: string): string {
  return new URL(path, 'https://studentpulse.invalid').pathname;
}

export function getDemoResponse(path: string, signedInUser: UserProfile | null): unknown {
  const route = routePath(path);
  const profile = demoProfile(signedInUser);

  if (route === '/dashboard' || route === '/dashboard/overview') return demoDashboard(signedInUser);
  if (route === '/academics') {
    return {
      total: 3,
      assessments: [
        { id: 1, title: 'Network Security', subject: 'Cybersecurity', assessment_type: 'Exam', grading_type: 'percentage', score: 72, max_score: 100, percentage: 72, date_taken: '2025-01-15', semester: 6, topics_strong: ['Firewalls'], topics_weak: ['IDS'], linked_skills: [], notes: 'Fictional sample result.' },
        { id: 2, title: 'Database Systems', subject: 'Databases', assessment_type: 'Exam', grading_type: 'percentage', score: 78, max_score: 100, percentage: 78, date_taken: '2025-03-12', semester: 6, topics_strong: ['SQL'], topics_weak: [], linked_skills: [], notes: 'Fictional sample result.' },
      ],
      subject_breakdown: [{ subject: 'Cybersecurity', average: 72, count: 1 }, { subject: 'Databases', average: 78, count: 1 }],
      explanation: { summary: 'Fictional sample academic summary.', strengths: ['Database Systems'], weaknesses: ['Network Security'], source_mode: 'demo' },
    };
  }
  if (route === '/skills') {
    return {
      target_role: 'Security Engineer',
      skills: demoSkills,
      radar_data: demoSkills.map((skill) => ({ skill: skill.name, verified: 0, self_reported: skill.self_reported_level, target: 80 })),
      category_distribution: [{ category: 'Programming', verified_avg: 0, count: 1 }, { category: 'Cybersecurity', verified_avg: 0, count: 1 }],
    };
  }
  if (route === '/projects') return { projects: demoProjects };
  if (route.startsWith('/projects/')) return demoProjects[0];
  if (route === '/interviews') return { sessions: [] };
  if (route === '/ai/status') return aiStatus;
  if (route === '/insights') {
    return {
      target_role: 'Security Engineer',
      readiness_score: 68,
      calculation_status: 'partial_evidence',
      coverage_percent: 67,
      ai_status: aiStatus,
      ai_provider: 'none',
      ai_notice: 'Demo sample content; no live AI generation is represented.',
      insights: demoInsights,
      action_items: demoDashboard(signedInUser).action_plan,
      source_mode: 'demo',
    };
  }
  if (route === '/roadmap') {
    return {
      available_roles: ['Security Engineer'],
      selected_role: 'Security Engineer',
      summary: 'Fictional roadmap preview based on the sample profile.',
      skill_comparison: [{ skill: 'Network Security', category: 'Cybersecurity', current_verified: 0, target: 80, met: false }],
      milestones: [{ step: 1, phase: 'Foundation', title: 'Complete a network security lab', description: 'Build a small, documented lab.', required_skills: ['Networking'], recommended_project: 'Home lab report', certification: '', progress_percent: 0, status: 'In Progress' }],
      custom_milestones: [],
    };
  }
  if (route === '/notifications') return { unread_count: 0, notifications: [] };
  if (route === '/settings') return { user: profile };
  if (route === '/documents') return { documents: [demoDocument] };
  if (route.startsWith('/documents/')) return demoDocument;
  if (route.startsWith('/search')) return { query: '', results: [] };
  if (route === '/community/settings') {
    return { settings: { appear_on_leaderboard: false, allow_discovery: false, show_public_profile: false, share_career_goal: false, share_skills_interests: false, share_project_summaries: false, share_education: false, share_learning_milestones: false } };
  }

  if (route === '/profile') return { user: profile };
  throw new Error('No sample-data response is available for this view.');
}
