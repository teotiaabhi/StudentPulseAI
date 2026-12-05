export interface ProfileCompleteness {
  percent: number;
  completed_fields: number;
  total_fields: number;
  missing_fields: string[];
}

export interface UserProfile {
  id: number;
  email: string;
  full_name: string;
  avatar_url?: string;
  data_mode: 'demo' | 'real';
  role?: string;
  headline?: string;
  bio?: string;
  college: string;
  degree: string;
  specialization?: string;
  semester: number;
  graduation_year?: number | null;
  location?: string;
  linkedin_url?: string;
  github_url?: string;
  portfolio_url?: string;
  target_role: string;
  career_goals: string;
  technical_interests: string[];
  onboarding_completed: boolean;
  notification_prefs: Record<string, boolean>;
  privacy_prefs: Record<string, boolean>;
  profile_completeness?: ProfileCompleteness;
  is_demo?: boolean;
}

export interface CommunityProfile {
  id: number;
  display_name: string;
  avatar_initials: string;
  is_public_profile?: boolean;
  can_connect?: boolean;
  bio?: string;
  career_goal?: string;
  education?: { college: string; degree: string; specialization: string } | null;
  skills?: { name: string; verified: boolean }[];
  interests?: string[];
  projects?: { name: string; summary: string; technologies: string[]; github_url: string; live_url: string }[];
  milestones?: { title: string; phase: string }[];
  leaderboard?: { rank: number; points: number } | null;
  connected_at?: string;
}

export interface CommunitySettings {
  appear_on_leaderboard: boolean;
  allow_discovery: boolean;
  show_public_profile: boolean;
  share_career_goal: boolean;
  share_skills_interests: boolean;
  share_project_summaries: boolean;
  share_education: boolean;
  share_learning_milestones: boolean;
}

export interface CommunityRequestItem {
  id: number;
  status: 'pending' | 'accepted' | 'declined' | 'cancelled';
  created_at: string;
  profile: CommunityProfile;
  is_incoming: boolean;
}

export interface CommunityBlockedUser {
  id: number;
  display_name: string;
}

export interface ReadinessDimensions {
  academic: {
    score: number | null;
    calculation_method?: string;
    count: number;
    trend_delta: number;
    latest_score: number | null;
    sgpa_latest?: number | null;
    cgpa_latest?: number | null;
  } | null;
  skills: {
    score: number | null;
    verified_skills_count: number;
    total_skills_count: number;
  } | null;
  projects: {
    score: number;
    total_projects: number;
    completed_projects: number;
  } | null;
  interview: {
    score: number;
    sessions_count: number;
    latest_score: number;
  } | null;
}

export interface ReadinessSummary {
  overall_score: number | null;
  calculation_status: 'complete' | 'partial_evidence' | 'insufficient_data' | string;
  explanation: string;
  contributing_dimensions: string[];
  target_role: string;
  target_benchmark: number;
  coverage_percent: number;
  missing_dimensions: string[];
  weights: Record<string, number>;
  score_label: string;
  dimensions: ReadinessDimensions;
}

export interface SkillEvidenceItem {
  id: number;
  source_type: string;
  source_id?: number | null;
  title: string;
  score_contribution: number;
  verified: boolean;
  verification_provenance?: string;
  review_required?: boolean;
  recorded_at: string;
}

export interface SkillMetric {
  id: number;
  name: string;
  category: string;
  self_reported_level: number;
  verified_level: number | null;
  effective_score: number;
  verification_status: string;
  evidence_count: number;
  review_required_count?: number;
  evidences: SkillEvidenceItem[];
}

export interface AssessmentItem {
  id: number;
  title: string;
  subject: string;
  assessment_type: string;
  grading_type: 'percentage' | 'sgpa' | 'cgpa' | string;
  score: number;
  max_score: number;
  weightage?: number | null;
  percentage: number;
  date_taken: string;
  semester: number;
  topics_strong: string[];
  topics_weak: string[];
  linked_skills: string[];
  notes: string;
}

export interface ProjectItem {
  id: number;
  name: string;
  description: string;
  technologies: string[];
  github_url: string;
  live_url: string;
  status: 'Completed' | 'In Progress' | 'Planned' | string;
  skills_demonstrated: string[];
  evidence_summary: string;
  evidence_attachments: { label: string; url: string; type: string }[];
  outcomes: string;
  evaluation_score: number | null;
  evaluation_notes: {
    strengths?: string[];
    gaps?: string[];
    score?: number;
  };
}

export interface InterviewFeedbackPayload {
  overall_evaluation?: string;
  evaluation_dimensions?: {
    technical_correctness: number;
    conceptual_understanding: number;
    clarity_of_explanation: number;
    problem_solving_approach: number;
    communication_quality: number;
  };
  strengths?: string[];
  weaknesses?: string[];
  missing_concepts?: string[];
  improved_sample_answer?: string;
  learning_recommendations?: string[];
  token_usage?: { prompt_tokens?: number | null; completion_tokens?: number | null };
  ai_notice?: string;
}

export interface InterviewSessionItem {
  id: number;
  target_role: string;
  difficulty: string;
  category: string;
  question: string;
  answer: string;
  relevance_score: number;
  technical_accuracy_score: number;
  clarity_score: number;
  structure_score: number;
  overall_score: number;
  areas_to_improve: string[];
  suggested_approach: string;
  evaluation_mode: string;
  ai_provider?: string;
  ai_model?: string;
  feedback_payload?: InterviewFeedbackPayload;
  created_at: string;
}

export interface ActionItem {
  id: number;
  title: string;
  category: string;
  priority: 'High' | 'Medium' | 'Low' | string;
  estimated_time: string;
  why_it_matters: string;
  expected_benefit: string;
  source_evidence: string;
  completed: boolean;
  due_label: string;
}

export interface InsightItem {
  id: string;
  type: string;
  title: string;
  insight: string;
  source_evidence: string;
  supporting_evidence?: string[];
  confidence_level?: 'High' | 'Medium' | 'Low' | string;
  priority: 'High' | 'Medium' | 'Low' | string;
  expected_outcome: string;
  recommended_action: string;
}

export interface GoalItem {
  id: number;
  title: string;
  metric_type: string;
  current: number;
  target: number;
  unit: string;
  due_date: string;
  completed: boolean;
}

export interface NotificationItem {
  id: number;
  category: string;
  title: string;
  message: string;
  link_path: string;
  is_read: boolean;
  created_at: string;
}

export interface ActivityItem {
  id: number;
  event_type: string;
  title: string;
  detail: string;
  timestamp_label: string;
}

export interface AIStatusPayload {
  configured: boolean;
  active_provider: string;
  active_model?: string;
  live_generation_succeeded: boolean;
  operating_mode: string;
  mode_label: string;
  providers: Record<string, { provider: string; configured: boolean; model: string }>;
}

export interface ExtractedFieldItem {
  id: number;
  field_type: string;
  field_value: string;
  confidence_note: string;
  review_status: 'pending' | 'confirmed' | 'rejected' | string;
}

export interface UploadedDocumentItem {
  id: number;
  original_filename: string;
  category: string;
  mime_type: string;
  extension: string;
  file_size: number;
  processing_status: 'Uploaded' | 'Processing' | 'Completed' | 'Failed' | 'Needs OCR' | 'Needs Review' | string;
  page_count: number;
  extracted_text: string;
  error_reason: string;
  created_at: string;
  extracted_fields: ExtractedFieldItem[];
}

export interface DashboardPayload {
  user: UserProfile;
  readiness: ReadinessSummary;
  skills_overview: SkillMetric[];
  academic_trend: { id: number; date: string; label: string; subject: string; score: number }[];
  recommendations: InsightItem[];
  action_plan: ActionItem[];
  recent_activity: ActivityItem[];
  upcoming_goals: GoalItem[];
  unread_notifications_count: number;
  document_stats?: { total: number; completed: number; needs_review: number };
}
