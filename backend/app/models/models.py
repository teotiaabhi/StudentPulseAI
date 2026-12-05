from datetime import datetime
from sqlalchemy import Boolean, CheckConstraint, Column, DateTime, Float, ForeignKey, Index, Integer, JSON, String, Text, text
from sqlalchemy.orm import relationship

from app.core.database import Base


class User(Base):
    __tablename__ = "users"

    id = Column(Integer, primary_key=True, index=True)
    email = Column(String(255), unique=True, index=True, nullable=False)
    hashed_password = Column(String(255), nullable=False)
    supabase_auth_id = Column(String(36), unique=True, index=True, nullable=True)
    avatar_url = Column(String(1000), default="")
    data_mode = Column(String(10), default="demo", server_default="demo", nullable=False)
    full_name = Column(String(255), nullable=False)
    is_active = Column(Boolean, default=True, nullable=False)
    role = Column(String(40), default="student", nullable=False)

    # Profile & Academic Identity
    headline = Column(String(255), default="")
    bio = Column(Text, default="")
    college = Column(String(255), default="")
    degree = Column(String(120), default="B.Tech Computer Science")
    specialization = Column(String(120), default="")
    semester = Column(Integer, default=6)
    graduation_year = Column(Integer, nullable=True)
    location = Column(String(120), default="")
    linkedin_url = Column(String(500), default="")
    github_url = Column(String(500), default="")
    portfolio_url = Column(String(500), default="")

    # Career preferences
    target_role = Column(String(120), default="Software Engineer")
    career_goals = Column(Text, default="")
    technical_interests = Column(JSON, default=list)
    onboarding_completed = Column(Boolean, default=False)
    notification_prefs = Column(
        JSON,
        default=lambda: {
            "weekly_digest": True,
            "skill_gap_alerts": True,
            "interview_reminders": True,
            "assessment_updates": True,
        },
    )
    privacy_prefs = Column(
        JSON,
        default=lambda: {
            "profile_visible_to_recruiters": False,
            "share_anonymized_benchmarks": True,
            "allow_ai_evidence_analysis": False,
            "community_leaderboard": False,
            "community_discoverable": False,
            "community_public_profile": False,
            "community_share_career_goal": False,
            "community_share_skills": False,
            "community_share_projects": False,
            "community_share_education": False,
            "community_share_milestones": False,
        },
    )
    created_at = Column(DateTime, default=datetime.utcnow)
    updated_at = Column(DateTime, default=datetime.utcnow, onupdate=datetime.utcnow)

    refresh_tokens = relationship("RefreshToken", back_populates="user", cascade="all, delete-orphan")
    password_reset_tokens = relationship("PasswordResetToken", back_populates="user", cascade="all, delete-orphan")
    assessments = relationship("Assessment", back_populates="user", cascade="all, delete-orphan")
    skills = relationship("Skill", back_populates="user", cascade="all, delete-orphan")
    projects = relationship("Project", back_populates="user", cascade="all, delete-orphan")
    interviews = relationship("InterviewSession", back_populates="user", cascade="all, delete-orphan")
    action_items = relationship("ActionItem", back_populates="user", cascade="all, delete-orphan")
    goals = relationship("StudentGoal", back_populates="user", cascade="all, delete-orphan")
    milestones = relationship("StudentMilestone", back_populates="user", cascade="all, delete-orphan")
    notifications = relationship("Notification", back_populates="user", cascade="all, delete-orphan")
    activities = relationship("ActivityLog", back_populates="user", cascade="all, delete-orphan")
    documents = relationship("UploadedDocument", back_populates="user", cascade="all, delete-orphan")


class RefreshToken(Base):
    __tablename__ = "refresh_tokens"

    id = Column(Integer, primary_key=True, index=True)
    user_id = Column(Integer, ForeignKey("users.id", ondelete="CASCADE"), nullable=False, index=True)
    token_hash = Column(String(128), unique=True, nullable=False, index=True)
    revoked = Column(Boolean, default=False, nullable=False)
    expires_at = Column(DateTime, nullable=False)
    created_at = Column(DateTime, default=datetime.utcnow)

    user = relationship("User", back_populates="refresh_tokens")


class PasswordResetToken(Base):
    __tablename__ = "password_reset_tokens"

    id = Column(Integer, primary_key=True, index=True)
    user_id = Column(Integer, ForeignKey("users.id", ondelete="CASCADE"), nullable=False, index=True)
    token_hash = Column(String(128), unique=True, nullable=False, index=True)
    used = Column(Boolean, default=False, nullable=False)
    expires_at = Column(DateTime, nullable=False)
    created_at = Column(DateTime, default=datetime.utcnow)

    user = relationship("User", back_populates="password_reset_tokens")


class Assessment(Base):
    __tablename__ = "assessments"
    __table_args__ = (Index("ix_assessments_user_date", "user_id", "date_taken"),)

    id = Column(Integer, primary_key=True, index=True)
    user_id = Column(Integer, ForeignKey("users.id", ondelete="CASCADE"), nullable=False, index=True)
    title = Column(String(255), nullable=False)
    subject = Column(String(120), nullable=False)
    assessment_type = Column(String(60), default="Exam")  # Exam | Quiz | Lab | Assignment
    grading_type = Column(String(30), default="percentage")  # percentage | sgpa | cgpa
    score = Column(Float, nullable=False)
    max_score = Column(Float, default=100.0)
    weightage = Column(Float, nullable=True)  # Optional weightage % for weighted avg calculation
    date_taken = Column(String(30), nullable=False)
    semester = Column(Integer, default=6)
    topics_strong = Column(JSON, default=list)
    topics_weak = Column(JSON, default=list)
    linked_skills = Column(JSON, default=list)
    notes = Column(Text, default="")
    created_at = Column(DateTime, default=datetime.utcnow)
    updated_at = Column(DateTime, default=datetime.utcnow, onupdate=datetime.utcnow)

    user = relationship("User", back_populates="assessments")


class Skill(Base):
    __tablename__ = "skills"

    id = Column(Integer, primary_key=True, index=True)
    user_id = Column(Integer, ForeignKey("users.id", ondelete="CASCADE"), nullable=False, index=True)
    name = Column(String(100), nullable=False)
    category = Column(String(80), nullable=False)
    self_reported_level = Column(Float, default=50.0)
    created_at = Column(DateTime, default=datetime.utcnow)
    updated_at = Column(DateTime, default=datetime.utcnow, onupdate=datetime.utcnow)

    user = relationship("User", back_populates="skills")
    evidences = relationship("SkillEvidence", back_populates="skill", cascade="all, delete-orphan")


class SkillEvidence(Base):
    __tablename__ = "skill_evidence"

    id = Column(Integer, primary_key=True, index=True)
    skill_id = Column(Integer, ForeignKey("skills.id", ondelete="CASCADE"), nullable=False, index=True)
    source_type = Column(String(50), nullable=False)  # assessment | project | interview | certification | activity
    source_id = Column(Integer, nullable=True)
    title = Column(String(255), nullable=False)
    score_contribution = Column(Float, nullable=False)
    verified = Column(Boolean, default=False, server_default=text("false"))
    verification_provenance = Column(
        String(40),
        default="legacy_review",
        server_default="legacy_review",
        nullable=False,
    )
    review_required = Column(Boolean, default=True, server_default=text("true"), nullable=False)
    recorded_at = Column(String(30), nullable=False)
    created_at = Column(DateTime, default=datetime.utcnow)

    skill = relationship("Skill", back_populates="evidences")


class Project(Base):
    __tablename__ = "projects"

    id = Column(Integer, primary_key=True, index=True)
    user_id = Column(Integer, ForeignKey("users.id", ondelete="CASCADE"), nullable=False, index=True)
    name = Column(String(255), nullable=False)
    description = Column(Text, nullable=False)
    technologies = Column(JSON, default=list)
    github_url = Column(String(500), default="")
    live_url = Column(String(500), default="")
    status = Column(String(50), default="Completed")
    skills_demonstrated = Column(JSON, default=list)
    evidence_summary = Column(Text, default="")
    evidence_attachments = Column(JSON, default=list)
    outcomes = Column(Text, default="")
    evaluation_score = Column(Float, nullable=True)
    evaluation_notes = Column(JSON, default=dict)
    created_at = Column(DateTime, default=datetime.utcnow)
    updated_at = Column(DateTime, default=datetime.utcnow, onupdate=datetime.utcnow)

    user = relationship("User", back_populates="projects")


class InterviewSession(Base):
    __tablename__ = "interview_sessions"

    id = Column(Integer, primary_key=True, index=True)
    user_id = Column(Integer, ForeignKey("users.id", ondelete="CASCADE"), nullable=False, index=True)
    target_role = Column(String(120), nullable=False)
    difficulty = Column(String(40), nullable=False)
    category = Column(String(60), nullable=False)
    question = Column(Text, nullable=False)
    answer = Column(Text, nullable=False)
    relevance_score = Column(Float, nullable=False)
    technical_accuracy_score = Column(Float, nullable=False)
    clarity_score = Column(Float, nullable=False)
    structure_score = Column(Float, nullable=False)
    overall_score = Column(Float, nullable=False)
    areas_to_improve = Column(JSON, default=list)
    suggested_approach = Column(Text, default="")
    evaluation_mode = Column(String(50), default="deterministic-rubric")
    ai_provider = Column(String(40), default="none")
    ai_model = Column(String(80), default="")
    feedback_payload = Column(JSON, default=dict)
    created_at = Column(DateTime, default=datetime.utcnow)

    user = relationship("User", back_populates="interviews")


class ActionItem(Base):
    __tablename__ = "action_items"

    id = Column(Integer, primary_key=True, index=True)
    user_id = Column(Integer, ForeignKey("users.id", ondelete="CASCADE"), nullable=False, index=True)
    title = Column(String(255), nullable=False)
    category = Column(String(80), default="Skill Gap")
    priority = Column(String(30), default="High")
    estimated_time = Column(String(60), default="2 hours")
    why_it_matters = Column(Text, default="")
    expected_benefit = Column(Text, default="")
    source_evidence = Column(String(255), default="")
    completed = Column(Boolean, default=False)
    due_label = Column(String(60), default="This week")
    created_at = Column(DateTime, default=datetime.utcnow)
    updated_at = Column(DateTime, default=datetime.utcnow, onupdate=datetime.utcnow)

    user = relationship("User", back_populates="action_items")


class StudentGoal(Base):
    __tablename__ = "student_goals"

    id = Column(Integer, primary_key=True, index=True)
    user_id = Column(Integer, ForeignKey("users.id", ondelete="CASCADE"), nullable=False, index=True)
    title = Column(String(255), nullable=False)
    metric_type = Column(String(60), default="custom")  # readiness | interviews | verified_skills | projects | custom
    current_value = Column(Float, default=0.0)
    target_value = Column(Float, default=100.0)
    unit = Column(String(20), default="")
    due_date = Column(String(30), default="")
    completed = Column(Boolean, default=False)
    created_at = Column(DateTime, default=datetime.utcnow)
    updated_at = Column(DateTime, default=datetime.utcnow, onupdate=datetime.utcnow)

    user = relationship("User", back_populates="goals")


class StudentMilestone(Base):
    __tablename__ = "student_milestones"

    id = Column(Integer, primary_key=True, index=True)
    user_id = Column(Integer, ForeignKey("users.id", ondelete="CASCADE"), nullable=False, index=True)
    target_role = Column(String(120), nullable=False)
    phase = Column(String(80), default="Custom")
    title = Column(String(255), nullable=False)
    description = Column(Text, default="")
    required_skills = Column(JSON, default=list)
    recommended_project = Column(String(255), default="")
    certification = Column(String(255), default="")
    completed = Column(Boolean, default=False)
    created_at = Column(DateTime, default=datetime.utcnow)
    updated_at = Column(DateTime, default=datetime.utcnow, onupdate=datetime.utcnow)

    user = relationship("User", back_populates="milestones")


class Notification(Base):
    __tablename__ = "notifications"

    id = Column(Integer, primary_key=True, index=True)
    user_id = Column(Integer, ForeignKey("users.id", ondelete="CASCADE"), nullable=False, index=True)
    category = Column(String(60), default="system")  # skill_gap | action | interview | assessment | system
    title = Column(String(255), nullable=False)
    message = Column(Text, nullable=False)
    link_path = Column(String(255), default="/app")
    is_read = Column(Boolean, default=False, nullable=False)
    created_at = Column(DateTime, default=datetime.utcnow)

    user = relationship("User", back_populates="notifications")


class ActivityLog(Base):
    __tablename__ = "activity_logs"

    id = Column(Integer, primary_key=True, index=True)
    user_id = Column(Integer, ForeignKey("users.id", ondelete="CASCADE"), nullable=False, index=True)
    event_type = Column(String(60), nullable=False)
    title = Column(String(255), nullable=False)
    detail = Column(String(255), default="")
    timestamp_label = Column(String(60), default="Just now")
    created_at = Column(DateTime, default=datetime.utcnow)

    user = relationship("User", back_populates="activities")


class UploadedDocument(Base):
    __tablename__ = "uploaded_documents"
    __table_args__ = (Index("ix_uploaded_documents_user_hash", "user_id", "sha256_hash"),)

    id = Column(Integer, primary_key=True, index=True)
    user_id = Column(Integer, ForeignKey("users.id", ondelete="CASCADE"), nullable=False, index=True)
    original_filename = Column(String(255), nullable=False)
    stored_filename = Column(String(255), unique=True, nullable=False)
    category = Column(String(60), default="Resume")  # Resume | Transcript | Certificate | Project Report | Other
    mime_type = Column(String(120), nullable=False)
    extension = Column(String(20), nullable=False)
    file_size = Column(Integer, nullable=False)
    sha256_hash = Column(String(64), nullable=False)
    processing_status = Column(String(40), default="Uploaded")  # Uploaded | Processing | Completed | Failed | Needs OCR | Needs Review
    page_count = Column(Integer, default=1)
    extracted_text = Column(Text, default="")
    error_reason = Column(Text, default="")
    created_at = Column(DateTime, default=datetime.utcnow)
    updated_at = Column(DateTime, default=datetime.utcnow, onupdate=datetime.utcnow)

    user = relationship("User", back_populates="documents")
    extracted_fields = relationship("ExtractedProfileField", back_populates="document", cascade="all, delete-orphan")


class ExtractedProfileField(Base):
    __tablename__ = "extracted_profile_fields"

    id = Column(Integer, primary_key=True, index=True)
    document_id = Column(Integer, ForeignKey("uploaded_documents.id", ondelete="CASCADE"), nullable=False, index=True)
    user_id = Column(Integer, ForeignKey("users.id", ondelete="CASCADE"), nullable=False, index=True)
    field_type = Column(String(50), nullable=False)  # skill | github_url | linkedin_url | keyword
    field_value = Column(String(255), nullable=False)
    confidence_note = Column(String(120), default="Pattern match")
    review_status = Column(String(30), default="pending")  # pending | confirmed | rejected
    created_at = Column(DateTime, default=datetime.utcnow)

    document = relationship("UploadedDocument", back_populates="extracted_fields")


class CommunityConnectionRequest(Base):
    __tablename__ = "community_connection_requests"
    __table_args__ = (
        CheckConstraint("pair_low_user_id < pair_high_user_id", name="ck_community_request_pair_order"),
        CheckConstraint("sender_user_id != recipient_user_id", name="ck_community_request_not_self"),
        Index(
            "uq_community_pending_request_pair",
            "pair_low_user_id",
            "pair_high_user_id",
            unique=True,
            postgresql_where=text("status = 'pending'"),
            sqlite_where=text("status = 'pending'"),
        ),
        Index("ix_community_requests_sender_status", "sender_user_id", "status"),
        Index("ix_community_requests_recipient_status", "recipient_user_id", "status"),
    )

    id = Column(Integer, primary_key=True, index=True)
    pair_low_user_id = Column(Integer, ForeignKey("users.id", ondelete="CASCADE"), nullable=False)
    pair_high_user_id = Column(Integer, ForeignKey("users.id", ondelete="CASCADE"), nullable=False)
    sender_user_id = Column(Integer, ForeignKey("users.id", ondelete="CASCADE"), nullable=False)
    recipient_user_id = Column(Integer, ForeignKey("users.id", ondelete="CASCADE"), nullable=False)
    status = Column(String(20), nullable=False, default="pending")
    created_at = Column(DateTime, nullable=False, default=datetime.utcnow)
    updated_at = Column(DateTime, nullable=False, default=datetime.utcnow, onupdate=datetime.utcnow)


class CommunityConnection(Base):
    __tablename__ = "community_connections"
    __table_args__ = (
        CheckConstraint("user_low_id < user_high_id", name="ck_community_connection_pair_order"),
        Index("ix_community_connections_high_user", "user_high_id"),
    )

    user_low_id = Column(Integer, ForeignKey("users.id", ondelete="CASCADE"), primary_key=True)
    user_high_id = Column(Integer, ForeignKey("users.id", ondelete="CASCADE"), primary_key=True)
    created_at = Column(DateTime, nullable=False, default=datetime.utcnow)


class CommunityBlock(Base):
    __tablename__ = "community_blocks"

    blocker_user_id = Column(Integer, ForeignKey("users.id", ondelete="CASCADE"), primary_key=True)
    blocked_user_id = Column(Integer, ForeignKey("users.id", ondelete="CASCADE"), primary_key=True)
    created_at = Column(DateTime, nullable=False, default=datetime.utcnow)


class CommunityReport(Base):
    __tablename__ = "community_reports"
    __table_args__ = (
        CheckConstraint("reporter_user_id != reported_user_id", name="ck_community_report_not_self"),
        Index("ix_community_reports_reporter_created", "reporter_user_id", "created_at"),
    )

    id = Column(Integer, primary_key=True, index=True)
    reporter_user_id = Column(Integer, ForeignKey("users.id", ondelete="CASCADE"), nullable=False)
    reported_user_id = Column(Integer, ForeignKey("users.id", ondelete="CASCADE"), nullable=False)
    category = Column(String(40), nullable=False)
    description = Column(String(1000), nullable=False, default="")
    status = Column(String(20), nullable=False, default="open")
    created_at = Column(DateTime, nullable=False, default=datetime.utcnow)
