from typing import Dict, List, TypedDict


class RoleSkillTarget(TypedDict):
    skill: str
    category: str
    target_level: float
    weight: float


class RoleMilestone(TypedDict):
    phase: str
    title: str
    description: str
    required_skills: List[str]
    recommended_project: str
    certification: str


class RoleBenchmark(TypedDict):
    role: str
    summary: str
    avg_entry_readiness: float
    skills: List[RoleSkillTarget]
    milestones: List[RoleMilestone]


ROLE_BENCHMARKS: Dict[str, RoleBenchmark] = {
    "Software Engineer": {
        "role": "Software Engineer",
        "summary": "Build scalable backend and full-stack systems with strong algorithmic foundations, clean architecture, and testing discipline.",
        "avg_entry_readiness": 78.0,
        "skills": [
            {"skill": "Python", "category": "Programming", "target_level": 80.0, "weight": 0.22},
            {"skill": "Java", "category": "Programming", "target_level": 75.0, "weight": 0.16},
            {"skill": "Data Structures", "category": "Problem Solving", "target_level": 82.0, "weight": 0.24},
            {"skill": "SQL", "category": "Databases", "target_level": 75.0, "weight": 0.16},
            {"skill": "Cloud Computing", "category": "Cloud Computing", "target_level": 65.0, "weight": 0.10},
            {"skill": "Communication", "category": "Communication", "target_level": 76.0, "weight": 0.12},
        ],
        "milestones": [
            {
                "phase": "Foundation",
                "title": "Core Algorithms & Language Mastery",
                "description": "Achieve 75%+ verified mastery across Data Structures, Python, and object-oriented Java.",
                "required_skills": ["Python", "Java", "Data Structures"],
                "recommended_project": "Distributed Rate Limiter or DSA Visualizer",
                "certification": "Meta / HackerRank Problem Solving (Intermediate)",
            },
            {
                "phase": "Applied Systems",
                "title": "Production API & Database Engineering",
                "description": "Ship a full-stack application backed by relational queries, automated tests, and CI.",
                "required_skills": ["SQL", "Python"],
                "recommended_project": "Multi-tenant SaaS Task & Analytics API",
                "certification": "AWS Certified Cloud Practitioner",
            },
            {
                "phase": "Deployment & Scale",
                "title": "Cloud & Technical Interview Readiness",
                "description": "Deploy containerized workloads and score 78%+ across Technical and Behavioral mock interviews.",
                "required_skills": ["Cloud Computing", "Communication"],
                "recommended_project": "Containerized Microservice with Observability",
                "certification": "Docker Certified Associate / AWS Developer",
            },
        ],
    },
    "SOC Analyst": {
        "role": "SOC Analyst",
        "summary": "Monitor telemetry, triage security alerts, investigate incidents using SIEM tools, and harden network & cloud infrastructure.",
        "avg_entry_readiness": 76.0,
        "skills": [
            {"skill": "Cybersecurity", "category": "Cybersecurity", "target_level": 84.0, "weight": 0.30},
            {"skill": "Python", "category": "Programming", "target_level": 72.0, "weight": 0.18},
            {"skill": "SQL", "category": "Databases", "target_level": 70.0, "weight": 0.14},
            {"skill": "Cloud Computing", "category": "Cloud Computing", "target_level": 72.0, "weight": 0.16},
            {"skill": "Data Structures", "category": "Problem Solving", "target_level": 62.0, "weight": 0.08},
            {"skill": "Communication", "category": "Communication", "target_level": 78.0, "weight": 0.14},
        ],
        "milestones": [
            {
                "phase": "Core Defense",
                "title": "Networking, TCP/IP & Threat Fundamentals",
                "description": "Demonstrate packet inspection, OS hardening, and OWASP Top 10 knowledge.",
                "required_skills": ["Cybersecurity", "Python"],
                "recommended_project": "Automated Network Port & Vulnerability Triage Script",
                "certification": "CompTIA Security+ (SY0-701)",
            },
            {
                "phase": "SIEM & Triage",
                "title": "SIEM Investigation & Log Correlation",
                "description": "Build repeatable detection rules and document real alert-to-containment playbooks.",
                "required_skills": ["Cybersecurity", "SQL"],
                "recommended_project": "Splunk / Elastic SIEM Phishing & Brute-Force Lab",
                "certification": "Blue Team Level 1 (BTL1)",
            },
            {
                "phase": "Incident Response",
                "title": "Cloud Security & Stakeholder Reporting",
                "description": "Write executive incident post-mortems and pass SOC scenario mock interviews.",
                "required_skills": ["Cloud Computing", "Communication"],
                "recommended_project": "IAM Audit & Incident Response Runbook",
                "certification": "ISC2 Certified in Cybersecurity (CC)",
            },
        ],
    },
    "Data Analyst": {
        "role": "Data Analyst",
        "summary": "Transform raw operational datasets into validated insights using SQL, Python, statistical reasoning, and clear executive storytelling.",
        "avg_entry_readiness": 75.0,
        "skills": [
            {"skill": "SQL", "category": "Databases", "target_level": 85.0, "weight": 0.28},
            {"skill": "Python", "category": "Programming", "target_level": 78.0, "weight": 0.24},
            {"skill": "Data Structures", "category": "Problem Solving", "target_level": 68.0, "weight": 0.14},
            {"skill": "Communication", "category": "Communication", "target_level": 82.0, "weight": 0.20},
            {"skill": "Cloud Computing", "category": "Cloud Computing", "target_level": 62.0, "weight": 0.14},
        ],
        "milestones": [
            {
                "phase": "Query Mastery",
                "title": "Advanced SQL & Data Modeling",
                "description": "Master window functions, CTEs, and query optimization on multi-table schemas.",
                "required_skills": ["SQL"],
                "recommended_project": "E-Commerce Cohort Retention SQL Warehouse",
                "certification": "Google Data Analytics Professional Certificate",
            },
            {
                "phase": "Analytical Python",
                "title": "Exploratory Analysis & Experimentation",
                "description": "Clean noisy datasets, test hypotheses, and build reproducible notebooks.",
                "required_skills": ["Python", "Data Structures"],
                "recommended_project": "Customer Churn Root-Cause Diagnostic",
                "certification": "Microsoft Power BI Data Analyst (PL-300)",
            },
            {
                "phase": "Executive Storytelling",
                "title": "Decision Dashboards & Business Framing",
                "description": "Translate metrics into crisp recommendations in behavioral & case interviews.",
                "required_skills": ["Communication", "Cloud Computing"],
                "recommended_project": "Interactive Revenue & Funnel Intelligence Dashboard",
                "certification": "dbt Analytics Engineering Fundamentals",
            },
        ],
    },
    "Cloud Engineer": {
        "role": "Cloud Engineer",
        "summary": "Design resilient cloud infrastructure, automate deployments with IaC, and secure production workloads.",
        "avg_entry_readiness": 77.0,
        "skills": [
            {"skill": "Cloud Computing", "category": "Cloud Computing", "target_level": 85.0, "weight": 0.30},
            {"skill": "Python", "category": "Programming", "target_level": 75.0, "weight": 0.20},
            {"skill": "Cybersecurity", "category": "Cybersecurity", "target_level": 74.0, "weight": 0.18},
            {"skill": "SQL", "category": "Databases", "target_level": 70.0, "weight": 0.14},
            {"skill": "Communication", "category": "Communication", "target_level": 74.0, "weight": 0.18},
        ],
        "milestones": [
            {
                "phase": "Cloud Core",
                "title": "Compute, VPC Networking & IAM",
                "description": "Provision multi-AZ networks with least-privilege IAM policies.",
                "required_skills": ["Cloud Computing", "Cybersecurity"],
                "recommended_project": "Zero-Trust VPC Architecture in Terraform",
                "certification": "AWS Solutions Architect Associate",
            },
            {
                "phase": "Automation",
                "title": "CI/CD Pipelines & Container Orchestration",
                "description": "Automate build, test, and zero-downtime rollouts.",
                "required_skills": ["Python", "SQL"],
                "recommended_project": "GitHub Actions + ECS/Kubernetes Deployment Pipeline",
                "certification": "HashiCorp Terraform Associate",
            },
            {
                "phase": "Reliability",
                "title": "Observability & Incident Drills",
                "description": "Implement alerting SLIs/SLOs and articulate architecture trade-offs.",
                "required_skills": ["Communication", "Cloud Computing"],
                "recommended_project": "Prometheus/Grafana Telemetry Stack",
                "certification": "Certified Kubernetes Administrator (CKA)",
            },
        ],
    },
}


def get_role_benchmark(role: str) -> RoleBenchmark:
    return ROLE_BENCHMARKS.get(role, ROLE_BENCHMARKS["Software Engineer"])
