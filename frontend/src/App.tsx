import React from 'react';
import { BrowserRouter, Navigate, Route, Routes } from 'react-router-dom';
import { AppProvider, useApp } from '@/context/AppContext';
import AppShell from '@/components/layout/AppShell';
import LandingPage from '@/pages/LandingPage';
import { AuthCallbackPage, ForgotPasswordPage, LoginPage, OnboardingPage, ResetPasswordPage, SignupPage } from '@/pages/AuthPages';
import DashboardPage from '@/pages/DashboardPage';
import AcademicsPage from '@/pages/AcademicsPage';
import SkillsPage from '@/pages/SkillsPage';
import ProjectsPage from '@/pages/ProjectsPage';
import DocumentsPage from '@/pages/DocumentsPage';
import InterviewCoachPage from '@/pages/InterviewCoachPage';
import InsightsPage from '@/pages/InsightsPage';
import RoadmapPage from '@/pages/RoadmapPage';
import SettingsPage from '@/pages/SettingsPage';
import { CommunityPage, CommunityProfilePage } from '@/pages/CommunityPage';

function ProtectedRoute({ children }: { children: React.ReactNode }) {
  const { user, loadingUser } = useApp();
  if (loadingUser) {
    return (
      <div className="min-h-screen flex items-center justify-center bg-[#F8FAFC] text-sm text-slate-500">
        Verifying session...
      </div>
    );
  }
  if (!user) {
    return <Navigate to="/login" replace />;
  }
  return <>{children}</>;
}

export function App() {
  return (
    <AppProvider>
      <BrowserRouter>
        <Routes>
          <Route path="/" element={<LandingPage />} />
          <Route path="/login" element={<LoginPage />} />
          <Route path="/signup" element={<SignupPage />} />
          <Route path="/forgot-password" element={<ForgotPasswordPage />} />
          <Route path="/reset-password" element={<ResetPasswordPage />} />
          <Route path="/auth/callback" element={<AuthCallbackPage />} />
          <Route
            path="/onboarding"
            element={
              <ProtectedRoute>
                <OnboardingPage />
              </ProtectedRoute>
            }
          />

          <Route
            path="/app"
            element={
              <ProtectedRoute>
                <AppShell />
              </ProtectedRoute>
            }
          >
            <Route index element={<DashboardPage />} />
            <Route path="academics" element={<AcademicsPage />} />
            <Route path="skills" element={<SkillsPage />} />
            <Route path="projects" element={<ProjectsPage />} />
            <Route path="documents" element={<DocumentsPage />} />
            <Route path="interview" element={<InterviewCoachPage />} />
            <Route path="roadmap" element={<RoadmapPage />} />
            <Route path="insights" element={<InsightsPage />} />
            <Route path="community" element={<CommunityPage />} />
            <Route path="community/profile/:profileId" element={<CommunityProfilePage />} />
            <Route path="settings" element={<SettingsPage />} />
          </Route>

          <Route path="*" element={<Navigate to="/" replace />} />
        </Routes>
      </BrowserRouter>
    </AppProvider>
  );
}

export default App;
