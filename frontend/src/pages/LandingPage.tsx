import { useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { motion } from 'framer-motion';
import {
  Activity,
  ArrowRight,
  Award,
  BookOpen,
  BrainCircuit,
  CheckCircle2,
  ChevronRight,
  Compass,
  FolderGit2,
  Layers,
  MessageSquareCode,
  ShieldCheck,
  Sparkles,
  Target,
  TrendingUp,
} from 'lucide-react';
import { Badge, Button, Card, ProgressBar, ReadinessGauge } from '@/components/ui/Primitives';

const INTERACTIVE_PREVIEW_ROLES = {
  'Software Engineer': {
    score: 74,
    coverage: '100% evidence coverage',
    skills: [
      { name: 'Python', val: 84, verified: true },
      { name: 'Data Structures', val: 76, verified: true },
      { name: 'SQL', val: 81, verified: true },
      { name: 'Cloud Computing', val: 0, verified: false },
    ],
    insight: 'Python & SQL evidence are above entry-level target. Add a Cloud deployment artifact and 3 DP exercises to reach 80/100.',
  },
  'SOC Analyst': {
    score: 69,
    coverage: '100% evidence coverage',
    skills: [
      { name: 'Cybersecurity', val: 74, verified: true },
      { name: 'Python', val: 84, verified: true },
      { name: 'SQL', val: 81, verified: true },
      { name: 'SIEM Triage Lab', val: 42, verified: true },
    ],
    insight: 'Foundational security theory is strong (79% test). Add a documented SIEM log correlation project to substantiate triage readiness.',
  },
  'Data Analyst': {
    score: 77,
    coverage: '100% evidence coverage',
    skills: [
      { name: 'SQL', val: 81, verified: true },
      { name: 'Python', val: 84, verified: true },
      { name: 'Communication', val: 67, verified: true },
      { name: 'Case Framing', val: 70, verified: true },
    ],
    insight: 'SQL window functions and Python pipelines are well evidenced. Practice 2 executive storytelling case prompts to raise communication to 78%+.',
  },
} as const;

type PreviewRole = keyof typeof INTERACTIVE_PREVIEW_ROLES;

export default function LandingPage() {
  const navigate = useNavigate();
  const [previewRole, setPreviewRole] = useState<PreviewRole>('Software Engineer');

  const activePreview = INTERACTIVE_PREVIEW_ROLES[previewRole];

  const handleExploreDashboard = () => navigate('/login');

  return (
    <div className="min-h-screen bg-[#F8FAFC] text-slate-900">
      {/* 1. Navigation Bar */}
      <header className="sticky top-0 z-40 border-b border-slate-200/80 bg-white/90 backdrop-blur-md">
        <div className="mx-auto flex h-16 max-w-7xl items-center justify-between px-4 sm:px-6 lg:px-8">
          <Link to="/" className="flex items-center gap-2.5">
            <div className="flex h-9 w-9 items-center justify-center rounded-xl bg-gradient-to-br from-[#4338CA] to-[#7C3AED] text-white shadow-xs">
              <Activity className="h-5 w-5" />
            </div>
            <span className="font-display text-lg font-bold tracking-tight text-slate-900">
              StudentPulse <span className="text-[#4338CA]">AI</span>
            </span>
          </Link>

          <nav className="hidden md:flex items-center gap-7 text-sm font-medium text-slate-600">
            <a href="#product" className="hover:text-slate-900 transition-colors">Product</a>
            <a href="#features" className="hover:text-slate-900 transition-colors">Features</a>
            <a href="#how-it-works" className="hover:text-slate-900 transition-colors">How It Works</a>
            <a href="#about" className="hover:text-slate-900 transition-colors">About</a>
          </nav>

          <div className="flex items-center gap-3">
            <Link to="/login" className="text-sm font-medium text-slate-700 hover:text-slate-900 px-3 py-2">
              Sign In
            </Link>
            <Button size="md" onClick={() => navigate('/signup')}>
              Get Started
              <ArrowRight className="h-4 w-4" />
            </Button>
          </div>
        </div>
      </header>

      {/* 2. Hero Section */}
      <section className="relative overflow-hidden border-b border-slate-200/70 bg-white pt-14 pb-20 lg:pt-20 lg:pb-28">
        <div className="mx-auto max-w-7xl px-4 sm:px-6 lg:px-8">
          <div className="grid grid-cols-1 items-center gap-12 lg:grid-cols-12">
            <motion.div
              initial={{ opacity: 0, y: 14 }}
              animate={{ opacity: 1, y: 0 }}
              transition={{ duration: 0.45 }}
              className="lg:col-span-6"
            >
              <Badge variant="indigo" className="mb-5">
                <Sparkles className="h-3.5 w-3.5" />
                Evidence-Grounded Career Intelligence
              </Badge>
              <h1 className="font-display text-4xl font-extrabold tracking-tight text-slate-900 sm:text-5xl lg:text-[54px] lg:leading-[1.08]">
                Understand Your Skills.{' '}
                <span className="bg-gradient-to-r from-[#4338CA] via-[#7C3AED] to-[#38BDF8] bg-clip-text text-transparent">
                  Build Your Future.
                </span>
              </h1>
              <p className="mt-5 max-w-xl text-base leading-relaxed text-slate-600 sm:text-lg">
                Your academic performance, technical skills, projects, and career readiness — intelligently connected in one platform.
              </p>

              <div className="mt-8 flex flex-wrap items-center gap-3.5">
                <Button size="lg" onClick={handleExploreDashboard}>
                  Continue with Google
                  <ArrowRight className="h-4 w-4" />
                </Button>
                <a
                  href="#how-it-works"
                  className="inline-flex h-11 items-center gap-2 rounded-xl border border-slate-200 bg-white px-5 text-sm font-medium text-slate-700 hover:bg-slate-50 transition-colors"
                >
                  See How It Works
                </a>
              </div>

              <div className="mt-9 grid grid-cols-3 gap-4 border-t border-slate-100 pt-6 max-w-lg">
                <div>
                  <p className="text-xs font-medium text-slate-500">Scoring Model</p>
                  <p className="mt-1 text-sm font-semibold text-slate-900">100% Explainable</p>
                </div>
                <div>
                  <p className="text-xs font-medium text-slate-500">Skill Integrity</p>
                  <p className="mt-1 text-sm font-semibold text-slate-900">Evidence-Backed</p>
                </div>
                <div>
                  <p className="text-xs font-medium text-slate-500">Career Paths</p>
                  <p className="mt-1 text-sm font-semibold text-slate-900">Role-Benchmarked</p>
                </div>
              </div>
            </motion.div>

            {/* Sophisticated Dark Dashboard Preview on Hero Right */}
            <motion.div
              initial={{ opacity: 0, y: 18 }}
              animate={{ opacity: 1, y: 0 }}
              transition={{ duration: 0.55, delay: 0.1 }}
              className="lg:col-span-6"
            >
              <div className="rounded-2xl border border-slate-800 bg-[#0F172A] p-5 sm:p-6 shadow-2xl shadow-indigo-950/20 text-slate-100">
                <div className="flex items-center justify-between border-b border-slate-800 pb-4">
                  <div>
                    <p className="text-xs font-medium text-sky-400">StudentPulse Intelligence Preview</p>
                    <h3 className="text-sm font-semibold text-white mt-0.5">Abhishek Sharma • B.Tech CSE (Sem 6)</h3>
                  </div>
                  <span className="rounded-full bg-emerald-500/15 px-2.5 py-1 text-[11px] font-medium text-emerald-300 border border-emerald-500/30">
                    Illustrative Demo
                  </span>
                </div>

                <div className="mt-5 grid grid-cols-1 sm:grid-cols-12 gap-5 items-center">
                  <div className="sm:col-span-5 flex flex-col items-center justify-center rounded-xl bg-slate-900/90 border border-slate-800 p-4">
                    <ReadinessGauge score={74} size={140} label="Illustrative" dark />
                    <p className="mt-2 text-[11px] text-slate-400 text-center">Target: Software Engineer (78)</p>
                  </div>

                  <div className="sm:col-span-7 space-y-3">
                    <div className="grid grid-cols-2 gap-2.5">
                      <div className="rounded-xl bg-slate-800/70 p-3 border border-slate-700/60">
                        <p className="text-[11px] text-slate-400">Academics</p>
                        <p className="text-lg font-bold tabular-nums text-white mt-0.5">79.8%</p>
                      </div>
                      <div className="rounded-xl bg-slate-800/70 p-3 border border-slate-700/60">
                        <p className="text-[11px] text-slate-400">Projects</p>
                        <p className="text-lg font-bold tabular-nums text-emerald-400 mt-0.5">77.0%</p>
                      </div>
                    </div>

                    <div className="rounded-xl bg-slate-800/60 p-3.5 border border-slate-700/60 space-y-2.5">
                      <div className="flex items-center justify-between text-xs">
                        <span className="text-slate-300">Python (Verified)</span>
                        <span className="font-semibold tabular-nums text-sky-300">84%</span>
                      </div>
                      <div className="h-1.5 rounded-full bg-slate-700 overflow-hidden">
                        <div className="h-full w-[84%] rounded-full bg-gradient-to-r from-[#4338CA] to-[#38BDF8]" />
                      </div>
                      <div className="flex items-center justify-between text-xs pt-1">
                        <span className="text-slate-300">Cloud Computing (Unverified)</span>
                        <span className="font-semibold text-amber-300">0% evidence</span>
                      </div>
                      <div className="h-1.5 rounded-full bg-slate-700 overflow-hidden">
                        <div className="h-full w-[12%] rounded-full bg-amber-400/70" />
                      </div>
                    </div>
                  </div>
                </div>

                <div className="mt-4 rounded-xl border border-indigo-500/30 bg-indigo-950/50 p-3.5 flex items-start gap-3">
                  <BrainCircuit className="h-4 w-4 text-sky-400 shrink-0 mt-0.5" />
                  <p className="text-xs leading-relaxed text-slate-300">
                    <span className="font-semibold text-white">Next Priority:</span> Complete 3 Dynamic Programming exercises and attach one Cloud deployment artifact to convert self-reported skills into verified evidence.
                  </p>
                </div>
              </div>
            </motion.div>
          </div>
        </div>
      </section>

      {/* 3. Problem Section */}
      <section id="product" className="py-18 lg:py-22 bg-[#F8FAFC]">
        <div className="mx-auto max-w-7xl px-4 sm:px-6 lg:px-8">
          <div className="max-w-2xl">
            <Badge variant="rose">The Student Visibility Gap</Badge>
            <h2 className="mt-3 font-display text-3xl font-bold tracking-tight text-slate-900">
              Grades, resumes, and prep live in disconnected silos.
            </h2>
            <p className="mt-3 text-slate-600">
              Students work hard across coursework, side projects, and coding practice — yet still graduate uncertain about which skills are genuinely verified for their target role.
            </p>
          </div>

          <div className="mt-10 grid grid-cols-1 gap-5 md:grid-cols-3">
            {[
              {
                title: 'Static GPAs Hide Skill Gaps',
                desc: 'A single semester grade rarely reveals whether you have mastered Dynamic Programming, SQL indexing, or incident triage.',
              },
              {
                title: 'Unverified Resume Claims',
                desc: 'Listing "Cloud Computing" or "Python" without linked assessments or shipped projects fails technical screening.',
              },
              {
                title: 'Generic Interview Prep',
                desc: 'Practicing random questions without connecting them to your actual weak areas wastes valuable preparation hours.',
              },
            ].map((item) => (
              <Card key={item.title} className="p-6">
                <div className="h-2 w-10 rounded-full bg-rose-500/80 mb-4" />
                <h3 className="font-display text-lg font-semibold text-slate-900">{item.title}</h3>
                <p className="mt-2 text-sm leading-relaxed text-slate-600">{item.desc}</p>
              </Card>
            ))}
          </div>
        </div>
      </section>

      {/* 4. Solution Section */}
      <section className="py-18 bg-white border-y border-slate-200/70">
        <div className="mx-auto max-w-7xl px-4 sm:px-6 lg:px-8">
          <div className="grid grid-cols-1 lg:grid-cols-12 gap-10 items-center">
            <div className="lg:col-span-5">
              <Badge variant="indigo">Unified Intelligence Architecture</Badge>
              <h2 className="mt-3 font-display text-3xl font-bold tracking-tight text-slate-900">
                One verifiable graph connecting learning to career readiness.
              </h2>
              <p className="mt-3 text-slate-600 leading-relaxed">
                StudentPulse AI pairs deterministic Python scoring with structured AI diagnostics. Every readiness score and recommendation traces directly back to concrete evidence — never opaque guesswork.
              </p>
              <ul className="mt-6 space-y-3 text-sm text-slate-700">
                {[
                  'Missing dimensions never silently count as zero',
                  'Self-reported skills remain separated from verified proof',
                  'Every insight links to its exact assessment, project, or mock session',
                ].map((pt) => (
                  <li key={pt} className="flex items-center gap-2.5">
                    <CheckCircle2 className="h-4 w-4 text-emerald-500 shrink-0" />
                    <span>{pt}</span>
                  </li>
                ))}
              </ul>
            </div>

            <div className="lg:col-span-7 grid grid-cols-1 sm:grid-cols-2 gap-4">
              {[
                { icon: BookOpen, label: 'Academic Evidence', val: 'Exam, Quiz & Lab Telemetry', color: 'text-indigo-600 bg-indigo-50' },
                { icon: ShieldCheck, label: 'Skill Verification', val: 'Evidence-Bounded Levels', color: 'text-emerald-600 bg-emerald-50' },
                { icon: FolderGit2, label: 'Project Portfolio', val: 'GitHub, Outcomes & Rubrics', color: 'text-violet-600 bg-violet-50' },
                { icon: MessageSquareCode, label: 'Interview Coach', val: 'Structured Answer Feedback', color: 'text-sky-600 bg-sky-50' },
              ].map((block) => (
                <Card key={block.label} className="p-5 flex items-start gap-4">
                  <div className={`flex h-11 w-11 shrink-0 items-center justify-center rounded-xl ${block.color}`}>
                    <block.icon className="h-5 w-5" />
                  </div>
                  <div>
                    <h4 className="font-semibold text-slate-900 text-sm">{block.label}</h4>
                    <p className="text-xs text-slate-500 mt-1">{block.val}</p>
                  </div>
                </Card>
              ))}
            </div>
          </div>
        </div>
      </section>

      {/* 5. Feature Showcase */}
      <section id="features" className="py-18 lg:py-22 bg-[#F8FAFC]">
        <div className="mx-auto max-w-7xl px-4 sm:px-6 lg:px-8">
          <div className="text-center max-w-2xl mx-auto">
            <Badge variant="violet">Platform Modules</Badge>
            <h2 className="mt-3 font-display text-3xl font-bold tracking-tight text-slate-900">
              Six tightly integrated intelligence modules
            </h2>
            <p className="mt-2 text-slate-600">
              Built for serious student growth, transparent benchmarking, and continuous career readiness.
            </p>
          </div>

          <div className="mt-12 grid grid-cols-1 gap-5 sm:grid-cols-2 lg:grid-cols-3">
            {[
              {
                icon: TrendingUp,
                title: 'Academic Intelligence',
                desc: 'Track exams, labs, and quizzes with subject breakdowns, topic-level strengths, and momentum diagnostics.',
              },
              {
                icon: Layers,
                title: 'Skill Gap Analysis',
                desc: 'Compare evidence-verified skills against target job benchmarks using interactive radar and category charts.',
              },
              {
                icon: FolderGit2,
                title: 'Project Evidence Tracking',
                desc: 'Link repositories, outcomes, and supporting artifacts directly to technical skills with structured evaluations.',
              },
              {
                icon: MessageSquareCode,
                title: 'AI Interview Coach',
                desc: 'Practice role-specific technical, behavioral, and problem-solving prompts with transparent rubric scoring.',
              },
              {
                icon: BrainCircuit,
                title: 'Personalized Action Plans',
                desc: 'Receive prioritized, time-estimated weekly actions grounded in your actual gaps and recent assessments.',
              },
              {
                icon: Target,
                title: 'Career Readiness Score',
                desc: 'Transparent weighted index across academics, verified skills, projects, and mock interviews.',
              },
            ].map((feat) => (
              <Card key={feat.title} className="p-6 hover:border-indigo-200 transition-colors">
                <div className="flex h-10 w-10 items-center justify-center rounded-xl bg-indigo-50 text-[#4338CA]">
                  <feat.icon className="h-5 w-5" />
                </div>
                <h3 className="mt-4 font-display text-lg font-semibold text-slate-900">{feat.title}</h3>
                <p className="mt-2 text-sm leading-relaxed text-slate-600">{feat.desc}</p>
              </Card>
            ))}
          </div>
        </div>
      </section>

      {/* 6. How It Works */}
      <section id="how-it-works" className="py-18 bg-white border-y border-slate-200/70">
        <div className="mx-auto max-w-7xl px-4 sm:px-6 lg:px-8">
          <div className="max-w-xl">
            <Badge variant="sky">Four-Step Workflow</Badge>
            <h2 className="mt-3 font-display text-3xl font-bold tracking-tight text-slate-900">
              From scattered coursework to career clarity
            </h2>
          </div>

          <div className="mt-10 grid grid-cols-1 gap-5 sm:grid-cols-2 lg:grid-cols-4">
            {[
              { step: '01', title: 'Add Evidence', desc: 'Log assessments, shipped projects, GitHub links, and mock interview responses.' },
              { step: '02', title: 'Analyze Skills', desc: 'Python scoring verifies proficiency based on real artifacts rather than guesswork.' },
              { step: '03', title: 'Get AI Insights', desc: 'Surface exact skill gaps relative to Software Engineer, SOC Analyst, or Data Analyst targets.' },
              { step: '04', title: 'Improve Readiness', desc: 'Execute prioritized weekly actions and watch your Career Readiness index climb.' },
            ].map((s, idx) => (
              <div key={s.step} className="relative rounded-2xl border border-slate-200 bg-[#F8FAFC] p-6">
                <span className="font-display text-xs font-bold tracking-wider text-[#4338CA]">STEP {s.step}</span>
                <h3 className="mt-2 font-display text-lg font-semibold text-slate-900">{s.title}</h3>
                <p className="mt-2 text-sm text-slate-600 leading-relaxed">{s.desc}</p>
                {idx < 3 && (
                  <ChevronRight className="hidden lg:block absolute -right-3.5 top-1/2 -translate-y-1/2 h-6 w-6 text-slate-300 bg-white rounded-full border border-slate-200 p-0.5" />
                )}
              </div>
            ))}
          </div>
        </div>
      </section>

      {/* 7. Interactive Dashboard Preview */}
      <section className="py-18 lg:py-22 bg-[#F8FAFC]">
        <div className="mx-auto max-w-7xl px-4 sm:px-6 lg:px-8">
          <div className="flex flex-col md:flex-row md:items-end justify-between gap-4">
            <div>
              <Badge variant="indigo">Interactive Preview</Badge>
              <h2 className="mt-3 font-display text-3xl font-bold tracking-tight text-slate-900">
                Watch readiness adapt to your target career role
              </h2>
            </div>
            <div className="flex flex-wrap gap-2">
              {(Object.keys(INTERACTIVE_PREVIEW_ROLES) as PreviewRole[]).map((role) => (
                <button
                  key={role}
                  onClick={() => setPreviewRole(role)}
                  className={`rounded-xl px-4 py-2 text-xs font-semibold transition-all cursor-pointer ${
                    previewRole === role
                      ? 'bg-[#4338CA] text-white shadow-xs'
                      : 'bg-white border border-slate-200 text-slate-600 hover:bg-slate-50'
                  }`}
                >
                  {role}
                </button>
              ))}
            </div>
          </div>

          <Card className="mt-8 p-6 sm:p-8">
            <div className="grid grid-cols-1 lg:grid-cols-12 gap-8 items-center">
              <div className="lg:col-span-4 flex flex-col items-center border-b lg:border-b-0 lg:border-r border-slate-100 pb-6 lg:pb-0 lg:pr-6">
                <ReadinessGauge score={activePreview.score} size={172} label="Illustrative Score" />
                <p className="mt-3 text-sm font-semibold text-slate-900">{previewRole}</p>
                <p className="text-xs text-slate-500 mt-0.5">{activePreview.coverage}</p>
              </div>
              <div className="lg:col-span-8 space-y-4">
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                  {activePreview.skills.map((sk) => (
                    <div key={sk.name} className="rounded-xl border border-slate-100 bg-slate-50/70 p-3.5">
                      <div className="flex items-center justify-between text-xs mb-2">
                        <span className="font-semibold text-slate-800">{sk.name}</span>
                        <Badge variant={sk.verified ? 'emerald' : 'amber'}>
                          {sk.verified ? 'Verified' : 'Self-Reported'}
                        </Badge>
                      </div>
                      <ProgressBar
                        value={sk.val}
                        color={sk.verified ? 'indigo' : 'amber'}
                        showValue
                      />
                    </div>
                  ))}
                </div>
                <div className="rounded-xl border border-indigo-100 bg-indigo-50/60 p-4 flex items-start gap-3">
                  <Compass className="h-5 w-5 text-[#4338CA] shrink-0 mt-0.5" />
                  <p className="text-sm text-slate-700">
                    <span className="font-semibold text-slate-900">Role Diagnostic:</span> {activePreview.insight}
                  </p>
                </div>
              </div>
            </div>
          </Card>
        </div>
      </section>

      {/* 8. Sample Student Success Stories */}
      <section id="about" className="py-18 bg-white border-t border-slate-200/70">
        <div className="mx-auto max-w-7xl px-4 sm:px-6 lg:px-8">
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
            <div>
              <Badge variant="neutral">Sample Student Profiles (Illustrative)</Badge>
              <h2 className="mt-3 font-display text-3xl font-bold tracking-tight text-slate-900">
                Designed around real university student journeys
              </h2>
            </div>
            <p className="text-xs text-slate-500 max-w-xs">
              Note: Profiles below are illustrative examples showing how students use evidence tracking.
            </p>
          </div>

          <div className="mt-10 grid grid-cols-1 gap-5 md:grid-cols-3">
            {[
              {
                name: 'Sample Profile: Final-Year CSE',
                role: 'Target: Software Engineer',
                quote: 'Seeing Dynamic Programming flagged directly from my midterm alongside my project evidence gave me a focused 3-week study sprint.',
                metric: '+14 pts Readiness Lift (Illustrative)',
              },
              {
                name: 'Sample Profile: Cybersecurity Track',
                role: 'Target: SOC Analyst',
                quote: 'Separating self-reported skills from verified SIEM labs showed me exactly why recruiters asked for hands-on log triage proof.',
                metric: '3 Verified Evidence Artifacts',
              },
              {
                name: 'Sample Profile: Data & Analytics',
                role: 'Target: Data Analyst',
                quote: 'The structured interview coach highlighted missing STAR outcomes in my answers without inventing gimmicky metrics.',
                metric: '78% Rubric Clarity Benchmark',
              },
            ].map((story) => (
              <Card key={story.name} className="p-6 flex flex-col justify-between bg-[#F8FAFC]/60">
                <div>
                  <div className="flex items-center justify-between">
                    <Badge variant="indigo">{story.role}</Badge>
                    <Award className="h-4 w-4 text-indigo-500" />
                  </div>
                  <p className="mt-4 text-sm leading-relaxed text-slate-700">“{story.quote}”</p>
                </div>
                <div className="mt-6 border-t border-slate-200/70 pt-3 flex items-center justify-between">
                  <span className="text-xs font-semibold text-slate-900">{story.name}</span>
                  <span className="text-xs font-medium text-emerald-600">{story.metric}</span>
                </div>
              </Card>
            ))}
          </div>
        </div>
      </section>

      {/* 9. Final CTA */}
      <section className="py-16 bg-[#0F172A] text-white">
        <div className="mx-auto max-w-5xl px-4 text-center sm:px-6 lg:px-8">
          <h2 className="font-display text-3xl font-bold tracking-tight sm:text-4xl">
            Turn your coursework and projects into undeniable career proof.
          </h2>
          <p className="mx-auto mt-4 max-w-2xl text-sm sm:text-base text-slate-300">
            Sign in with Google to explore the sample workspace or securely connect your own student data.
          </p>
          <div className="mt-8 flex flex-wrap items-center justify-center gap-4">
            <Button size="lg" onClick={handleExploreDashboard}>
              Continue with Google
              <ArrowRight className="h-4 w-4" />
            </Button>
            <Button
              size="lg"
              variant="outline"
              className="border-slate-700 bg-slate-800/70 text-white hover:bg-slate-800 hover:text-white"
              onClick={() => navigate('/signup')}
            >
              Create Free Student Account
            </Button>
          </div>
        </div>
      </section>

      {/* 10. Footer */}
      <footer className="border-t border-slate-200 bg-white py-10">
        <div className="mx-auto max-w-7xl px-4 sm:px-6 lg:px-8 flex flex-col sm:flex-row items-center justify-between gap-4 text-xs text-slate-500">
          <div className="flex items-center gap-2 font-semibold text-slate-800">
            <Activity className="h-4 w-4 text-[#4338CA]" />
            StudentPulse AI
          </div>
          <div className="flex items-center gap-6">
            <a href="#product" className="hover:text-slate-800">Product</a>
            <a href="#features" className="hover:text-slate-800">Features</a>
            <a href="#how-it-works" className="hover:text-slate-800">How It Works</a>
            <Link to="/login" className="hover:text-slate-800">Sign In</Link>
          </div>
          <p>© {new Date().getFullYear()} StudentPulse AI. Evidence-first Career Readiness Platform.</p>
        </div>
      </footer>
    </div>
  );
}
