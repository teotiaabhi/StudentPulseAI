import { useCallback, useEffect, useState } from 'react';
import { Link, NavLink, Outlet, useNavigate } from 'react-router-dom';
import {
  Activity,
  Bell,
  BookOpen,
  CheckCheck,
  Compass,
  FileText,
  FolderGit2,
  LayoutDashboard,
  LogOut,
  Menu,
  MessageSquareCode,
  Plus,
  Search,
  Settings,
  Sparkles,
  Target,
  Trash2,
  User,
  Users,
  X,
} from 'lucide-react';
import { useApp } from '@/context/AppContext';
import { api } from '@/services/api';
import { Badge } from '@/components/ui/Primitives';
import type { NotificationItem } from '@/types';

const NAV_ITEMS = [
  { to: '/app', label: 'Overview', icon: LayoutDashboard, end: true },
  { to: '/app/academics', label: 'Academic Performance', icon: BookOpen },
  { to: '/app/skills', label: 'My Skills', icon: Target },
  { to: '/app/projects', label: 'Projects & Evidence', icon: FolderGit2 },
  { to: '/app/documents', label: 'Documents', icon: FileText },
  { to: '/app/interview', label: 'Interview Coach', icon: MessageSquareCode },
  { to: '/app/roadmap', label: 'Career Roadmap', icon: Compass },
  { to: '/app/insights', label: 'AI Insights', icon: Sparkles },
  { to: '/app/community', label: 'Community', icon: Users },
  { to: '/app/settings', label: 'Settings', icon: Settings },
];

function getGreeting(): string {
  const hr = new Date().getHours();
  if (hr < 12) return 'Good morning';
  if (hr < 17) return 'Good afternoon';
  return 'Good evening';
}

function SidebarContent({
  user,
  onNavigate,
}: {
  user: ReturnType<typeof useApp>['user'];
  onNavigate?: () => void;
}) {
  return (
    <div className="flex h-full flex-col justify-between px-3 py-5">
      <div>
        <Link to="/" className="flex items-center gap-2.5 px-3 mb-7" onClick={onNavigate}>
          <div className="flex h-9 w-9 items-center justify-center rounded-xl bg-gradient-to-br from-[#4338CA] to-[#7C3AED] text-white shadow-xs">
            <Activity className="h-5 w-5" />
          </div>
          <div>
            <span className="font-display text-base font-bold tracking-tight text-slate-900">
              StudentPulse <span className="text-[#4338CA]">AI</span>
            </span>
            <p className="text-[10px] font-medium text-slate-400 leading-none mt-0.5">Career Intelligence</p>
          </div>
        </Link>

        <nav className="space-y-1">
          {NAV_ITEMS.map((item) => (
            <NavLink
              key={item.to}
              to={item.to}
              end={item.end}
              onClick={onNavigate}
              className={({ isActive }) =>
                `flex items-center gap-3 rounded-xl px-3 py-2.5 text-sm font-medium transition-all ${
                  isActive
                    ? 'bg-indigo-50 text-[#4338CA] shadow-2xs'
                    : 'text-slate-600 hover:bg-slate-100/80 hover:text-slate-900'
                }`
              }
            >
              <item.icon className="h-4 w-4 shrink-0" />
              <span className="truncate">{item.label}</span>
            </NavLink>
          ))}
        </nav>
      </div>

      <div className="mt-6 rounded-2xl border border-slate-200 bg-[#0F172A] p-4 text-white">
        <div className="flex items-center justify-between">
          <span className="text-[11px] font-medium text-sky-400">Target Role</span>
          <Badge variant="dark" className="text-[10px] px-2 py-0">Active</Badge>
        </div>
        <p className="mt-1 text-sm font-semibold truncate">{user?.target_role || 'Software Engineer'}</p>
        <p className="mt-0.5 text-[11px] text-slate-400 truncate">
          {user?.degree || 'Degree'} • Sem {user?.semester || 1}
        </p>
        <Link
          to="/app/roadmap"
          onClick={onNavigate}
          className="mt-3 inline-flex w-full items-center justify-center rounded-lg bg-white/10 hover:bg-white/15 py-1.5 text-xs font-medium text-white transition-colors"
        >
          View Career Roadmap
        </Link>
      </div>
    </div>
  );
}

export default function AppShell() {
  const { user, dataMode, setDataMode, logout, toast } = useApp();
  const navigate = useNavigate();
  const [mobileOpen, setMobileOpen] = useState(false);
  const [searchQuery, setSearchQuery] = useState('');
  const [searchResults, setSearchResults] = useState<
    { type: string; id: number; title: string; subtitle: string; path: string }[]
  >([]);
  const [searchOpen, setSearchOpen] = useState(false);
  const [notifOpen, setNotifOpen] = useState(false);
  const [profileOpen, setProfileOpen] = useState(false);

  const [notifications, setNotifications] = useState<NotificationItem[]>([]);
  const [unreadCount, setUnreadCount] = useState(0);

  const firstName = user?.full_name?.split(' ')[0] || 'Student';
  const displayedRole = dataMode === 'demo' ? 'Security Engineer' : user?.target_role || 'Software Engineer';
  const sidebarUser =
    dataMode === 'demo' && user
      ? { ...user, target_role: 'Security Engineer', degree: 'B.Tech Computer Science', semester: 6 }
      : user;

  const loadNotifications = useCallback(async () => {
    try {
      const res = await api.getNotifications();
      setNotifications(res.notifications);
      setUnreadCount(res.unread_count);
    } catch {
      // ignore initial error
    }
  }, []);

  useEffect(() => {
    loadNotifications();
  }, [dataMode, loadNotifications]);

  useEffect(() => {
    const trimmed = searchQuery.trim();
    if (!trimmed) {
      setSearchResults([]);
      return;
    }
    const timer = setTimeout(async () => {
      try {
        const res = await api.search(trimmed);
        setSearchResults(res.results);
      } catch {
        setSearchResults([]);
      }
    }, 180);
    return () => clearTimeout(timer);
  }, [dataMode, searchQuery]);

  const handleDataModeChange = async () => {
    if (dataMode === 'demo' && !user?.onboarding_completed) {
      toast('Complete profile setup from Documents before switching to My Data.', 'info');
      navigate('/app/documents?onboarding=1');
      return;
    }
    try {
      await setDataMode(dataMode === 'demo' ? 'real' : 'demo');
      toast(dataMode === 'demo' ? 'My Data mode enabled.' : 'Demo / Sample Data mode enabled.', 'success');
    } catch (err) {
      toast(err instanceof Error ? err.message : 'Could not change data mode.', 'error');
    }
  };

  const handleMarkRead = async (n: NotificationItem) => {
    try {
      if (!n.is_read) {
        await api.markNotificationRead(n.id);
        await loadNotifications();
      }
      setNotifOpen(false);
      if (n.link_path) navigate(n.link_path);
    } catch {
      toast('Could not update notification', 'error');
    }
  };

  const handleMarkAllRead = async () => {
    try {
      await api.markAllNotificationsRead();
      await loadNotifications();
    } catch {
      toast('Could not mark notifications read', 'error');
    }
  };

  const handleDeleteNotif = async (id: number) => {
    try {
      await api.deleteNotification(id);
      await loadNotifications();
    } catch {
      toast('Could not delete notification', 'error');
    }
  };

  const handleCreateDemoNotification = async () => {
    try {
      await api.createDemoNotification({
        title: 'Demo reminder',
        message: 'This notification exists only for the current browser tab session.',
        category: 'Demo',
        link_path: '/app',
      });
      await loadNotifications();
    } catch (err) {
      toast(err instanceof Error ? err.message : 'Could not add Demo notification', 'error');
    }
  };

  return (
    <div className="min-h-screen bg-[#F8FAFC] flex">
      <aside className="hidden lg:block w-64 shrink-0 border-r border-slate-200/80 bg-white sticky top-0 h-screen">
        <SidebarContent user={sidebarUser} />
      </aside>

      {mobileOpen && (
        <div className="fixed inset-0 z-50 lg:hidden flex">
          <div className="fixed inset-0 bg-slate-900/40 backdrop-blur-[1px]" onClick={() => setMobileOpen(false)} />
          <div className="relative z-10 w-72 bg-white h-full shadow-2xl">
            <button
              onClick={() => setMobileOpen(false)}
              className="absolute right-3 top-4 rounded-lg p-1.5 text-slate-400 hover:bg-slate-100"
              aria-label="Close sidebar"
            >
              <X className="h-5 w-5" />
            </button>
            <SidebarContent user={sidebarUser} onNavigate={() => setMobileOpen(false)} />
          </div>
        </div>
      )}

      <div className="flex-1 flex flex-col min-w-0">
        <header className="sticky top-0 z-30 border-b border-slate-200/80 bg-white/90 backdrop-blur-md">
          <div className="flex h-16 items-center justify-between gap-4 px-4 sm:px-6 lg:px-8">
            <div className="flex items-center gap-3 min-w-0">
              <button
                onClick={() => setMobileOpen(true)}
                className="lg:hidden rounded-xl border border-slate-200 p-2 text-slate-600 hover:bg-slate-50"
                aria-label="Open navigation menu"
              >
                <Menu className="h-5 w-5" />
              </button>
              <div className="min-w-0">
                <p className="text-sm sm:text-base font-semibold text-slate-900 truncate">
                  {getGreeting()}, {firstName}.
                </p>
                <p className="hidden sm:block text-xs text-slate-500 truncate">
                  Evidence-backed tracking for {displayedRole}
                </p>
              </div>
            </div>

            <div className="flex items-center gap-2.5 sm:gap-3">
              <button
                type="button"
                onClick={() => void handleDataModeChange()}
                aria-label={`Switch to ${dataMode === 'demo' ? 'My Data' : 'Demo / Sample Data'} mode`}
                className={`rounded-xl border px-3 py-2 text-[11px] font-semibold transition-colors ${
                  dataMode === 'demo'
                    ? 'border-amber-200 bg-amber-50 text-amber-800 hover:bg-amber-100'
                    : 'border-indigo-200 bg-indigo-50 text-indigo-800 hover:bg-indigo-100'
                }`}
              >
                {dataMode === 'demo' ? 'DEMO / SAMPLE DATA' : 'MY DATA'}
              </button>
              {/* Search Bar */}
              <div className="relative hidden md:block w-64 lg:w-80">
                <Search className="h-4 w-4 text-slate-400 absolute left-3 top-2.5" />
                <input
                  type="text"
                  value={searchQuery}
                  onFocus={() => setSearchOpen(true)}
                  onBlur={() => setTimeout(() => setSearchOpen(false), 180)}
                  onChange={(e) => {
                    setSearchQuery(e.target.value);
                    setSearchOpen(true);
                  }}
                  placeholder="Search skills, assessments, projects..."
                  className="w-full rounded-xl border border-slate-200 bg-slate-50/70 pl-9 pr-3 py-2 text-xs text-slate-800 placeholder:text-slate-400 focus:bg-white focus:border-indigo-500 focus:outline-none"
                />
                {searchOpen && searchQuery.trim() && (
                  <div className="absolute right-0 left-0 mt-1.5 rounded-xl border border-slate-200 bg-white shadow-xl py-1.5 z-50">
                    {searchResults.length === 0 ? (
                      <p className="px-3.5 py-2 text-xs text-slate-500">No matches found for “{searchQuery}”</p>
                    ) : (
                      searchResults.map((r) => (
                        <button
                          key={`${r.type}-${r.id}`}
                          onMouseDown={() => {
                            navigate(r.path);
                            setSearchQuery('');
                            setSearchOpen(false);
                          }}
                          className="flex w-full items-center justify-between px-3.5 py-2 text-left hover:bg-slate-50"
                        >
                          <div>
                            <p className="text-xs font-semibold text-slate-800">{r.title}</p>
                            <p className="text-[11px] text-slate-500">{r.subtitle}</p>
                          </div>
                          <Badge variant="indigo">{r.type}</Badge>
                        </button>
                      ))
                    )}
                  </div>
                )}
              </div>

              {/* Dynamic Database Notifications Popover */}
              <div className="relative">
                <button
                  onClick={() => {
                    const next = !notifOpen;
                    setNotifOpen(next);
                    setProfileOpen(false);
                    if (next) loadNotifications();
                  }}
                  className="relative rounded-xl border border-slate-200 bg-white p-2 text-slate-600 hover:bg-slate-50 cursor-pointer"
                  aria-label="Notifications"
                >
                  <Bell className="h-4 w-4" />
                  {unreadCount > 0 && <span className="absolute right-1.5 top-1.5 h-2 w-2 rounded-full bg-rose-500" />}
                </button>

                {notifOpen && (
                  <div className="absolute right-0 mt-2 w-80 rounded-2xl border border-slate-200 bg-white p-4 shadow-xl z-50">
                    <div className="flex items-center justify-between pb-2.5 border-b border-slate-100">
                      <span className="text-xs font-semibold text-slate-900">Notifications ({unreadCount} unread)</span>
                      <div className="flex items-center gap-2">
                        {dataMode === 'demo' && (
                          <button
                            onClick={() => void handleCreateDemoNotification()}
                            className="inline-flex items-center gap-1 text-[11px] font-medium text-[#4338CA] hover:underline cursor-pointer"
                          >
                            <Plus className="h-3.5 w-3.5" /> Add sample
                          </button>
                        )}
                        {unreadCount > 0 && (
                          <button
                            onClick={handleMarkAllRead}
                            className="inline-flex items-center gap-1 text-[11px] font-medium text-[#4338CA] hover:underline cursor-pointer"
                          >
                            <CheckCheck className="h-3.5 w-3.5" /> Mark all read
                          </button>
                        )}
                      </div>
                    </div>
                    <div className="mt-2.5 space-y-2 max-h-72 overflow-y-auto text-xs">
                      {notifications.length === 0 ? (
                        <p className="py-4 text-center text-slate-500">No notifications right now.</p>
                      ) : (
                        notifications.map((n) => (
                          <div
                            key={n.id}
                            className={`rounded-xl border p-2.5 flex items-start justify-between gap-2 ${
                              n.is_read ? 'bg-slate-50/70 border-slate-100 text-slate-500' : 'bg-indigo-50/60 border-indigo-100 text-slate-800'
                            }`}
                          >
                            <button onClick={() => handleMarkRead(n)} className="text-left flex-1 cursor-pointer">
                              <p className="font-semibold">{n.title}</p>
                              <p className="mt-0.5 text-[11px] opacity-85">{n.message}</p>
                            </button>
                            <button
                              onClick={() => handleDeleteNotif(n.id)}
                              className="text-slate-400 hover:text-rose-600 p-1 cursor-pointer"
                              aria-label="Delete notification"
                            >
                              <Trash2 className="h-3.5 w-3.5" />
                            </button>
                          </div>
                        ))
                      )}
                    </div>
                  </div>
                )}
              </div>

              {/* Profile Menu */}
              <div className="relative">
                <button
                  onClick={() => {
                    setProfileOpen(!profileOpen);
                    setNotifOpen(false);
                  }}
                  className="flex items-center gap-2 rounded-xl border border-slate-200 bg-white px-2.5 py-1.5 hover:bg-slate-50 cursor-pointer"
                >
                  {user?.avatar_url ? (
                    <img src={user.avatar_url} alt="" className="h-7 w-7 rounded-lg object-cover" />
                  ) : (
                    <div className="flex h-7 w-7 items-center justify-center rounded-lg bg-gradient-to-br from-[#4338CA] to-[#7C3AED] text-xs font-bold text-white">
                      {firstName.charAt(0).toUpperCase()}
                    </div>
                  )}
                  <span className="hidden sm:block text-xs font-semibold text-slate-800 max-w-[110px] truncate">
                    {user?.full_name}
                  </span>
                </button>

                {profileOpen && (
                  <div className="absolute right-0 mt-2 w-56 rounded-2xl border border-slate-200 bg-white p-2 shadow-xl z-50 text-xs">
                    <div className="px-3 py-2 border-b border-slate-100">
                      <p className="font-semibold text-slate-900 truncate">{user?.full_name}</p>
                      <p className="text-slate-500 truncate">{user?.email}</p>
                    </div>
                    <button
                      onClick={() => {
                        setProfileOpen(false);
                        navigate('/app/settings');
                      }}
                      className="mt-1 flex w-full items-center gap-2 rounded-lg px-3 py-2 text-slate-700 hover:bg-slate-50"
                    >
                      <User className="h-3.5 w-3.5" /> Profile & Settings
                    </button>
                    <button
                      onClick={() => {
                        setProfileOpen(false);
                        navigate('/onboarding');
                      }}
                      className="flex w-full items-center gap-2 rounded-lg px-3 py-2 text-slate-700 hover:bg-slate-50"
                    >
                      <Compass className="h-3.5 w-3.5" /> Onboarding Setup
                    </button>
                    <button
                      onClick={async () => {
                        setProfileOpen(false);
                        try {
                          await logout();
                          navigate('/');
                        } catch {
                          toast('Could not sign out. Please try again.', 'error');
                        }
                      }}
                      className="flex w-full items-center gap-2 rounded-lg px-3 py-2 text-rose-600 hover:bg-rose-50"
                    >
                      <LogOut className="h-3.5 w-3.5" /> Sign Out
                    </button>
                  </div>
                )}
              </div>
            </div>
          </div>
        </header>

        <main className="flex-1 px-4 py-6 sm:px-6 lg:px-8 max-w-7xl w-full mx-auto">
          {dataMode === 'demo' && (
            <div className="mb-5 rounded-xl border border-amber-200 bg-amber-50 px-4 py-3 text-xs text-amber-900" role="status">
              <strong>DEMO / SAMPLE DATA:</strong> fictional academic, skills, project, and AI examples. No sample content is saved to your account.
            </div>
          )}
          <Outlet />
        </main>
      </div>
    </div>
  );
}
