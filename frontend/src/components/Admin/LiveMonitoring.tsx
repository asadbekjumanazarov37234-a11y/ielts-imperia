import { useEffect, useState } from 'react';
import { AlertTriangle, CheckCircle2, ShieldAlert, UserCheck, WifiOff } from 'lucide-react';
import { adminApi } from '../../services/api';
import { connectSocket } from '../../services/socketClient';
import { LiveSession } from '../../types';
import Loading from '../Common/Loading';

interface Alert {
  id: string;
  type: 'tab_switch' | 'join' | 'submit' | 'disconnect' | 'expelled';
  message: string;
  timestamp: string;
}

export default function LiveMonitoring() {
  const [sessions, setSessions] = useState<LiveSession[]>([]);
  const [alerts, setAlerts] = useState<Alert[]>([]);
  const [loading, setLoading] = useState(true);

  const addAlert = (alert: Omit<Alert, 'id'>) => {
    const id = Math.random().toString(36).slice(2);
    setAlerts(prev => [{ ...alert, id }, ...prev].slice(0, 50));
  };

  useEffect(() => {
    adminApi.getLiveSessions()
      .then(res => setSessions(res.data.data))
      .finally(() => setLoading(false));

    const socket = connectSocket();
    let refreshTimer: ReturnType<typeof setTimeout> | null = null;

    const onJoined = (data: { username: string; testSessionId: string }) => {
      addAlert({ type: 'join', message: `${data.username} testga qo'shildi`, timestamp: new Date().toISOString() });
      if (refreshTimer) clearTimeout(refreshTimer);
      refreshTimer = setTimeout(() => {
        refreshTimer = null;
        adminApi.getLiveSessions().then(res => setSessions(res.data.data)).catch(() => {});
      }, 1000);
    };

    const onViolation = (data: { username: string; violationType: string; strikeCount: number; isFatal?: boolean }) => {
      const typeMap: Record<string, string> = {
        'tab-switch': 'Tab almashdi',
        'focus-loss': 'Fokus yo\'qoldi',
        'fullscreen-exit': 'To\'liq ekrandan chiqdi',
      };
      const label = typeMap[data.violationType] || data.violationType;
      const isExpelled = !!data.isFatal;

      if (isExpelled) {
        console.warn(`CRITICAL: Student ${data.username} was expelled (${data.strikeCount}/3)!`);
      }

      addAlert({
        type: isExpelled ? 'expelled' : 'tab_switch',
        message: isExpelled
          ? `CHETLATILDI: ${data.username} (${label} · ${data.strikeCount}/3)`
          : data.violationType === 'fullscreen-exit'
            ? `OGOHLANTIRISH: ${data.username} (${label})`
            : `OGOHLANTIRISH (${data.strikeCount}/3): ${data.username} (${label})`,
        timestamp: new Date().toISOString(),
      });

      setSessions(prev =>
        prev.map(s => s.student.username === data.username
          ? {
              ...s,
              tabSwitchCount: Math.max(s.tabSwitchCount, data.strikeCount),
              isExpelled: isExpelled || (s as LiveSession & { isExpelled?: boolean }).isExpelled,
            }
          : s
        )
      );
    };

    const onSubmitted = (data: { username: string; totalScore: number }) => {
      addAlert({
        type: 'submit',
        message: `${data.username} testni topshirdi (Natija: ${data.totalScore.toFixed(1)}%)`,
        timestamp: new Date().toISOString(),
      });
      setSessions(prev => prev.filter(s => s.student.username !== data.username));
    };

    const onDisconnected = (data: { username: string }) => {
      addAlert({ type: 'disconnect', message: `${data.username} aloqani uzdi`, timestamp: new Date().toISOString() });
    };

    socket.on('student_joined', onJoined);
    socket.on('student_violation', onViolation);
    socket.on('student_submitted', onSubmitted);
    socket.on('student_disconnected', onDisconnected);

    return () => {
      if (refreshTimer) clearTimeout(refreshTimer);
      socket.off('student_joined', onJoined);
      socket.off('student_violation', onViolation);
      socket.off('student_submitted', onSubmitted);
      socket.off('student_disconnected', onDisconnected);
    };
  }, []);

  if (loading) return <Loading />;

  const alertColors: Record<Alert['type'], string> = {
    expelled: 'bg-red-600 dark:bg-red-600 border-red-700 text-white font-black',
    tab_switch: 'bg-amber-50 dark:bg-amber-950/40 border-amber-300 dark:border-amber-900/50 text-amber-800 dark:text-amber-300',
    join: 'bg-green-50 dark:bg-green-950/40 border-green-200 dark:border-green-900/50 text-green-800 dark:text-green-300',
    submit: 'bg-blue-50 dark:bg-blue-950/40 border-blue-200 dark:border-blue-900/50 text-blue-800 dark:text-blue-300',
    disconnect: 'bg-gray-50 dark:bg-gray-800 border-gray-200 dark:border-gray-700 text-gray-700 dark:text-gray-300',
  };

  const renderAlertIcon = (type: Alert['type']) => {
    switch (type) {
      case 'expelled': return <ShieldAlert className="w-4 h-4 flex-shrink-0" />;
      case 'tab_switch': return <AlertTriangle className="w-4 h-4 flex-shrink-0" />;
      case 'join': return <UserCheck className="w-4 h-4 flex-shrink-0" />;
      case 'submit': return <CheckCircle2 className="w-4 h-4 flex-shrink-0" />;
      case 'disconnect': return <WifiOff className="w-4 h-4 flex-shrink-0" />;
    }
  };

  return (
    <div className="space-y-6">
      <div className="flex items-center gap-3">
        <h1 className="text-2xl font-bold text-gray-900 dark:text-white">Live Monitoring</h1>
        <span className="flex items-center gap-1.5 px-3 py-1 bg-red-100 dark:bg-red-900/40 text-red-700 dark:text-red-300 rounded-full text-sm font-semibold">
          <span className="w-2 h-2 bg-red-500 rounded-full animate-pulse" />
          {sessions.length} Live
        </span>
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
        {/* Live Sessions */}
        <div className="bg-white dark:bg-gray-900 rounded-2xl border border-gray-100 dark:border-gray-800 shadow-sm transition-colors">
          <div className="p-4 border-b border-gray-100 dark:border-gray-800">
            <h2 className="font-bold text-gray-800 dark:text-gray-200">Active Students</h2>
          </div>
          {sessions.length === 0 ? (
            <div className="p-8 text-center text-gray-400 border-none">No students are taking tests right now</div>
          ) : (
            <div className="divide-y divide-gray-50 dark:divide-gray-800">
              {sessions.map(s => (
                <div key={s.id} className="p-4 flex items-center justify-between hover:bg-gray-50 dark:hover:bg-gray-800/50 transition-colors">
                  <div>
                    <p className="font-semibold text-sm text-gray-900 dark:text-white">{s.student.fullName}</p>
                    <p className="text-xs text-gray-500 dark:text-gray-400">@{s.student.username} · {s.testSession.title}</p>
                    <p className="text-xs text-gray-400 dark:text-gray-500 mt-0.5">Section: {s.currentSubject}</p>
                  </div>
                  <div className="text-right">
                    {(s as LiveSession & { isExpelled?: boolean }).isExpelled ? (
                      <span className="inline-flex items-center gap-1 px-2 py-1 bg-red-600 text-white rounded-lg text-[10px] font-black uppercase tracking-tighter animate-pulse shadow-lg shadow-red-500/50">
                        <ShieldAlert className="w-3 h-3" />
                        Chetlatildi
                      </span>
                    ) : s.tabSwitchCount > 0 ? (
                      <span className="inline-flex items-center gap-1 px-2 py-1 bg-amber-100 dark:bg-amber-900/40 text-amber-700 dark:text-amber-300 rounded-lg text-xs font-bold">
                        <AlertTriangle className="w-3.5 h-3.5" />
                        {s.tabSwitchCount}/3 ogohlantirish
                      </span>
                    ) : (
                      <span className="px-2 py-1 bg-green-100 dark:bg-green-900/40 text-green-700 dark:text-green-300 rounded-lg text-xs">Toza</span>
                    )}
                  </div>
                </div>
              ))}
            </div>
          )}
        </div>

        {/* Activity Feed */}
        <div className="bg-white dark:bg-gray-900 rounded-2xl border border-gray-100 dark:border-gray-800 shadow-sm transition-colors">
          <div className="p-4 border-b border-gray-100 dark:border-gray-800">
            <h2 className="font-bold text-gray-800 dark:text-gray-200">Activity Feed</h2>
          </div>
          {alerts.length === 0 ? (
            <div className="p-8 text-center text-gray-400">Waiting for activity...</div>
          ) : (
            <div className="max-h-96 overflow-y-auto divide-y divide-gray-50 dark:divide-gray-800">
              {alerts.map(a => (
                <div key={a.id} className={`p-3 text-sm border-l-4 flex items-start gap-2.5 ${alertColors[a.type]}`}>
                  <span className="mt-0.5">{renderAlertIcon(a.type)}</span>
                  <div>
                    <p>{a.message}</p>
                    <p className="text-xs opacity-60 mt-0.5">{new Date(a.timestamp).toLocaleTimeString()}</p>
                  </div>
                </div>
              ))}
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
