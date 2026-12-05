from typing import Any, Dict, List, Literal, Optional
from pydantic import BaseModel, ConfigDict, Field, field_validator


def _validate_optional_http_url(v: Optional[str]) -> Optional[str]:
    if v is None:
        return None
    cleaned = v.strip()
    if cleaned and not (cleaned.startswith("http://") or cleaned.startswith("https://")):
        raise ValueError("URL must start with http:// or https://")
    return cleaned


class AuthRegisterRequest(BaseModel):
    email: str = Field(min_length=4, max_length=255)
    password: str = Field(min_length=8, max_length=128)
    full_name: str = Field(min_length=2, max_length=255)


class AuthLoginRequest(BaseModel):
    email: str
    password: str


class RefreshTokenRequest(BaseModel):
    refresh_token: str


class ChangePasswordRequest(BaseModel):
    current_password: str
    new_password: str = Field(min_length=8, max_length=128)


class ForgotPasswordRequest(BaseModel):
    email: str


class ResetPasswordRequest(BaseModel):
    token: str
    new_password: str = Field(min_length=8, max_length=128)


class UserProfileUpdate(BaseModel):
    full_name: Optional[str] = None
    headline: Optional[str] = None
    bio: Optional[str] = None
    college: Optional[str] = None
    degree: Optional[str] = None
    specialization: Optional[str] = None
    semester: Optional[int] = Field(default=None, ge=1, le=12)
    graduation_year: Optional[int] = Field(default=None, ge=2020, le=2035)
    location: Optional[str] = None
    linkedin_url: Optional[str] = None
    github_url: Optional[str] = None
    portfolio_url: Optional[str] = None
    target_role: Optional[str] = None
    career_goals: Optional[str] = None
    technical_interests: Optional[List[str]] = None
    notification_prefs: Optional[Dict[str, bool]] = None
    privacy_prefs: Optional[Dict[str, bool]] = None

    @field_validator("linkedin_url", "github_url", "portfolio_url")
    @classmethod
    def check_urls(cls, v: Optional[str]) -> Optional[str]:
        return _validate_optional_http_url(v)


class CommunitySettingsUpdate(BaseModel):
    appear_on_leaderboard: Optional[bool] = None
    allow_discovery: Optional[bool] = None
    show_public_profile: Optional[bool] = None
    share_career_goal: Optional[bool] = None
    share_skills_interests: Optional[bool] = None
    share_project_summaries: Optional[bool] = None
    share_education: Optional[bool] = None
    share_learning_milestones: Optional[bool] = None


class DataModeUpdate(BaseModel):
    mode: Literal["demo", "real"]


class CommunityRequestCreate(BaseModel):
    recipient_user_id: int = Field(gt=0)


class CommunityRequestUpdate(BaseModel):
    status: Literal["accepted", "declined"]


class CommunityReportCreate(BaseModel):
    reported_user_id: int = Field(gt=0)
    category: Literal["spam", "harassment", "impersonation", "other"] = "other"
    description: str = Field(default="", max_length=1000)


class OnboardingRequest(BaseModel):
    college: str = Field(min_length=1, max_length=255)
    degree: str = Field(min_length=1, max_length=255)
    semester: int = Field(ge=1, le=12)
    technical_interests: List[str] = []
    current_skills: List[Dict[str, Any]] = []
    target_role: str = Field(min_length=1, max_length=255)
    career_goals: str = Field(default="", max_length=2000)


class AssessmentCreate(BaseModel):
    title: str = Field(min_length=1, max_length=255)
    subject: str = Field(min_length=1, max_length=120)
    assessment_type: str = "Exam"
    grading_type: str = "percentage"  # percentage | sgpa | cgpa
    score: float = Field(ge=0)
    max_score: float = Field(gt=0, default=100.0)
    weightage: Optional[float] = Field(default=None, ge=0, le=100)
    date_taken: str
    semester: int = Field(default=6, ge=1, le=12)
    topics_strong: List[str] = []
    topics_weak: List[str] = []
    linked_skills: List[str] = []
    notes: str = ""


class AssessmentUpdate(BaseModel):
    title: Optional[str] = None
    subject: Optional[str] = None
    assessment_type: Optional[str] = None
    grading_type: Optional[str] = None
    score: Optional[float] = Field(default=None, ge=0)
    max_score: Optional[float] = Field(default=None, gt=0)
    weightage: Optional[float] = Field(default=None, ge=0, le=100)
    date_taken: Optional[str] = None
    semester: Optional[int] = Field(default=None, ge=1, le=12)
    topics_strong: Optional[List[str]] = None
    topics_weak: Optional[List[str]] = None
    linked_skills: Optional[List[str]] = None
    notes: Optional[str] = None


class SkillCreate(BaseModel):
    name: str = Field(min_length=1, max_length=100)
    category: str = Field(min_length=1, max_length=80)
    self_reported_level: float = Field(ge=0, le=100, default=50.0)


class SkillUpdate(BaseModel):
    name: Optional[str] = None
    category: Optional[str] = None
    self_reported_level: Optional[float] = Field(default=None, ge=0, le=100)


class SkillEvidenceCreate(BaseModel):
    model_config = ConfigDict(extra="forbid")

    source_type: str
    title: str = Field(min_length=1, max_length=255)
    score_contribution: float = Field(ge=0, le=100)
    recorded_at: str


class SkillEvidenceUpdate(BaseModel):
    model_config = ConfigDict(extra="forbid")

    source_type: Optional[str] = None
    title: Optional[str] = None
    score_contribution: Optional[float] = Field(default=None, ge=0, le=100)
    recorded_at: Optional[str] = None


class ProjectCreate(BaseModel):
    name: str = Field(min_length=1, max_length=255)
    description: str = Field(min_length=1)
    technologies: List[str] = []
    github_url: str = ""
    live_url: str = ""
    status: str = "Completed"
    skills_demonstrated: List[str] = []
    evidence_summary: str = ""
    evidence_attachments: List[Dict[str, str]] = []
    outcomes: str = ""

    @field_validator("github_url", "live_url")
    @classmethod
    def check_urls(cls, v: str) -> str:
        return _validate_optional_http_url(v) or ""


class ProjectUpdate(BaseModel):
    name: Optional[str] = None
    description: Optional[str] = None
    technologies: Optional[List[str]] = None
    github_url: Optional[str] = None
    live_url: Optional[str] = None
    status: Optional[str] = None
    skills_demonstrated: Optional[List[str]] = None
    evidence_summary: Optional[str] = None
    evidence_attachments: Optional[List[Dict[str, str]]] = None
    outcomes: Optional[str] = None

    @field_validator("github_url", "live_url")
    @classmethod
    def check_urls(cls, v: Optional[str]) -> Optional[str]:
        return _validate_optional_http_url(v)


class InterviewQuestionRequest(BaseModel):
    target_role: str
    difficulty: str = "Intermediate"
    category: str = "Technical"


class InterviewSubmitRequest(BaseModel):
    target_role: str
    difficulty: str = "Intermediate"
    category: str = "Technical"
    question: str = Field(min_length=5)
    answer: str = Field(min_length=5)


class ActionItemCreate(BaseModel):
    title: str = Field(min_length=1, max_length=255)
    category: str = "Skill Gap"
    priority: str = "Medium"
    estimated_time: str = "2 hours"
    why_it_matters: str = ""
    expected_benefit: str = ""
    source_evidence: str = "Manual student goal"
    due_label: str = "This week"


class ActionItemUpdate(BaseModel):
    title: Optional[str] = None
    category: Optional[str] = None
    priority: Optional[str] = None
    estimated_time: Optional[str] = None
    why_it_matters: Optional[str] = None
    expected_benefit: Optional[str] = None
    completed: Optional[bool] = None
    due_label: Optional[str] = None


class ActionItemToggle(BaseModel):
    completed: bool


class GoalCreate(BaseModel):
    title: str = Field(min_length=1, max_length=255)
    metric_type: str = "custom"
    current_value: float = Field(ge=0, default=0.0)
    target_value: float = Field(gt=0, default=100.0)
    unit: str = ""
    due_date: str = ""


class GoalUpdate(BaseModel):
    title: Optional[str] = None
    current_value: Optional[float] = Field(default=None, ge=0)
    target_value: Optional[float] = Field(default=None, gt=0)
    unit: Optional[str] = None
    due_date: Optional[str] = None
    completed: Optional[bool] = None


class MilestoneCreate(BaseModel):
    target_role: str
    phase: str = "Custom"
    title: str = Field(min_length=1, max_length=255)
    description: str = ""
    required_skills: List[str] = []
    recommended_project: str = ""
    certification: str = ""


class MilestoneUpdate(BaseModel):
    phase: Optional[str] = None
    title: Optional[str] = None
    description: Optional[str] = None
    required_skills: Optional[List[str]] = None
    recommended_project: Optional[str] = None
    certification: Optional[str] = None
    completed: Optional[bool] = None


class DocumentCategoryUpdate(BaseModel):
    category: str = Field(min_length=2, max_length=60)


class ExtractedFieldReviewRequest(BaseModel):
    action: str  # confirm | reject
    field_value: Optional[str] = Field(default=None, max_length=255)
