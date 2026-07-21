import { useState, useEffect } from 'react';
import { User, Calendar, ImagePlus, CalendarRange, LogOut, Briefcase, Mail, Phone, MapPin, Send, Clock } from 'lucide-react';
import { useAuth } from '../contexts/AuthContext';
import { api } from '../lib/api';

type Profile = {
  id: string; name: string; position: string; email: string;
  mobileNumber: string; address: string; village?: string; mandal?: string;
};
type Attendance = { date: string; status: string; checkIn: string; checkOut: string; hrs: string };
type Leave = { id: string; type: string; startDate: string; endDate: string; reason: string; status: string };
type Update = { id: string; date: string; description: string; imageUrl: string };

type Tab = 'profile' | 'attendance' | 'updates' | 'leave';

export function EmployeePortal() {
  const { user, logout } = useAuth();
  const [tab, setTab] = useState<Tab>('profile');
  const [profile, setProfile] = useState<Profile | null>(null);
  const [attendance, setAttendance] = useState<Attendance[]>([]);
  const [leaves, setLeaves] = useState<Leave[]>([]);
  const [updates, setUpdates] = useState<Update[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const [updateText, setUpdateText] = useState('');
  const [updateImg, setUpdateImg] = useState('');
  const [leaveForm, setLeaveForm] = useState({ type: 'Casual Leave', startDate: '', endDate: '', reason: '' });
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    (async () => {
      try {
        const [p, a, l, u] = await Promise.all([
          api.get<Profile>('/api/me/profile'),
          api.get<Attendance[]>('/api/me/attendance').catch(() => []),
          api.get<Leave[]>('/api/me/leaves').catch(() => []),
          api.get<Update[]>('/api/me/updates').catch(() => []),
        ]);
        setProfile(p); setAttendance(a); setLeaves(l); setUpdates(u);
      } catch (err) {
        setError(err instanceof Error ? err.message : 'Failed to load your data.');
      } finally {
        setLoading(false);
      }
    })();
  }, []);

  const submitUpdate = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!updateText.trim()) return;
    setBusy(true);
    try {
      const created = await api.post<Update>('/api/me/updates', { description: updateText, imageUrl: updateImg });
      setUpdates([created, ...updates]);
      setUpdateText(''); setUpdateImg('');
    } catch (err) {
      alert(err instanceof Error ? err.message : 'Failed to submit update.');
    } finally { setBusy(false); }
  };

  const submitLeave = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!leaveForm.startDate || !leaveForm.endDate) return;
    setBusy(true);
    try {
      const created = await api.post<Leave>('/api/me/leaves', leaveForm);
      setLeaves([created, ...leaves]);
      setLeaveForm({ type: 'Casual Leave', startDate: '', endDate: '', reason: '' });
      setTab('leave');
    } catch (err) {
      alert(err instanceof Error ? err.message : 'Failed to submit leave.');
    } finally { setBusy(false); }
  };

  const tabs: { key: Tab; label: string; icon: typeof User }[] = [
    { key: 'profile', label: 'My Profile', icon: User },
    { key: 'attendance', label: 'My Attendance', icon: Calendar },
    { key: 'updates', label: 'Daily Updates', icon: ImagePlus },
    { key: 'leave', label: 'Leave', icon: CalendarRange },
  ];

  return (
    <div className="min-h-screen bg-muted/20">
      {/* Top bar */}
      <header className="bg-card border-b border-border">
        <div className="max-w-5xl mx-auto px-6 py-4 flex items-center justify-between">
          <div className="flex items-center space-x-3">
            <img src="/BMM_LOGO.jpg" alt="BMM" className="w-9 h-9 rounded-full border border-border object-contain" />
            <div>
              <div className="font-bold text-foreground leading-tight">Employee Portal</div>
              <div className="text-xs text-muted-foreground">{user?.name} · {user?.employeeId}</div>
            </div>
          </div>
          <button onClick={logout} className="flex items-center space-x-2 text-sm text-muted-foreground hover:text-rose-600 transition-colors">
            <LogOut className="w-4 h-4" /><span>Sign Out</span>
          </button>
        </div>
      </header>

      <main className="max-w-5xl mx-auto p-6">
        {loading ? (
          <div className="flex items-center justify-center h-64 text-muted-foreground">
            <div className="animate-spin rounded-full h-6 w-6 border-b-2 border-primary mr-3" /> Loading your portal...
          </div>
        ) : error ? (
          <div className="bg-red-50 text-red-600 p-4 rounded-lg border border-red-100">{error}</div>
        ) : (
          <div className="space-y-6">
            {/* Tabs */}
            <div className="flex flex-wrap gap-2">
              {tabs.map(t => (
                <button key={t.key} onClick={() => setTab(t.key)}
                  className={`flex items-center space-x-2 px-4 py-2 rounded-lg text-sm font-medium transition-colors ${
                    tab === t.key ? 'bg-primary text-primary-foreground' : 'bg-card border border-border text-foreground hover:bg-muted'
                  }`}>
                  <t.icon className="w-4 h-4" /><span>{t.label}</span>
                </button>
              ))}
            </div>

            {tab === 'profile' && profile && (
              <div className="bg-card border border-border rounded-2xl p-6 shadow-sm space-y-6">
                <div className="flex items-center space-x-4 pb-4 border-b border-border">
                  <div className="w-16 h-16 rounded-full bg-primary/10 flex items-center justify-center text-2xl font-bold text-primary">
                    {profile.name.charAt(0)}
                  </div>
                  <div>
                    <h2 className="text-xl font-bold text-foreground">{profile.name}</h2>
                    <p className="text-muted-foreground text-sm">{profile.position}</p>
                    <span className="inline-block mt-1 text-xs bg-primary/10 text-primary px-2 py-0.5 rounded-md">{profile.id}</span>
                  </div>
                </div>
                <div className="grid grid-cols-1 md:grid-cols-2 gap-4 text-sm">
                  <Info icon={Briefcase} label="Position" value={profile.position} />
                  <Info icon={Mail} label="Email" value={profile.email} />
                  <Info icon={Phone} label="Phone" value={profile.mobileNumber} />
                  <Info icon={MapPin} label="Address" value={profile.address} />
                </div>
              </div>
            )}

            {tab === 'attendance' && (
              <div className="bg-card border border-border rounded-2xl shadow-sm overflow-hidden">
                <table className="w-full text-sm text-left">
                  <thead className="text-xs text-muted-foreground uppercase bg-muted/50">
                    <tr><th className="px-6 py-3">Date</th><th className="px-6 py-3">Check In</th><th className="px-6 py-3">Check Out</th><th className="px-6 py-3">Hours</th><th className="px-6 py-3">Status</th></tr>
                  </thead>
                  <tbody>
                    {attendance.length === 0 ? (
                      <tr><td colSpan={5} className="px-6 py-8 text-center text-muted-foreground">No attendance records yet.</td></tr>
                    ) : attendance.map((a, i) => (
                      <tr key={i} className="border-b border-border">
                        <td className="px-6 py-3">{a.date}</td>
                        <td className="px-6 py-3 text-emerald-600">{a.checkIn}</td>
                        <td className="px-6 py-3 text-rose-600">{a.checkOut}</td>
                        <td className="px-6 py-3">{a.hrs}</td>
                        <td className="px-6 py-3"><span className="px-2 py-1 rounded-full text-xs font-medium bg-emerald-100 text-emerald-700">{a.status}</span></td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}

            {tab === 'updates' && (
              <div className="space-y-4">
                <form onSubmit={submitUpdate} className="bg-card border border-border rounded-2xl p-6 shadow-sm space-y-3">
                  <h3 className="font-semibold text-foreground">Submit a Daily Update</h3>
                  <textarea value={updateText} onChange={(e) => setUpdateText(e.target.value)} rows={3} required
                    placeholder="What did you work on today?"
                    className="w-full px-3 py-2 bg-background border border-input rounded-md text-sm focus:outline-none focus:ring-2 focus:ring-primary resize-none" />
                  <input value={updateImg} onChange={(e) => setUpdateImg(e.target.value)} placeholder="Optional image URL"
                    className="w-full px-3 py-2 bg-background border border-input rounded-md text-sm focus:outline-none focus:ring-2 focus:ring-primary" />
                  <button type="submit" disabled={busy} className="flex items-center space-x-2 bg-primary text-primary-foreground px-4 py-2 rounded-md hover:bg-primary/90 text-sm font-medium disabled:opacity-60">
                    <Send className="w-4 h-4" /><span>{busy ? 'Submitting...' : 'Submit'}</span>
                  </button>
                </form>
                <div className="bg-card border border-border rounded-2xl shadow-sm divide-y divide-border">
                  {updates.length === 0 ? (
                    <div className="p-6 text-center text-muted-foreground text-sm">No updates submitted yet.</div>
                  ) : updates.map(u => (
                    <div key={u.id} className="p-4">
                      <div className="flex items-center text-xs text-muted-foreground mb-1"><Clock className="w-3 h-3 mr-1" />{u.date}</div>
                      <p className="text-sm text-foreground">{u.description}</p>
                    </div>
                  ))}
                </div>
              </div>
            )}

            {tab === 'leave' && (
              <div className="space-y-4">
                <form onSubmit={submitLeave} className="bg-card border border-border rounded-2xl p-6 shadow-sm space-y-3">
                  <h3 className="font-semibold text-foreground">Apply for Leave</h3>
                  <div className="grid grid-cols-1 md:grid-cols-3 gap-3">
                    <select value={leaveForm.type} onChange={(e) => setLeaveForm({ ...leaveForm, type: e.target.value })}
                      className="px-3 py-2 bg-background border border-input rounded-md text-sm focus:outline-none focus:ring-2 focus:ring-primary">
                      <option>Casual Leave</option><option>Sick Leave</option>
                    </select>
                    <input type="date" value={leaveForm.startDate} onChange={(e) => setLeaveForm({ ...leaveForm, startDate: e.target.value })} required
                      className="px-3 py-2 bg-background border border-input rounded-md text-sm focus:outline-none focus:ring-2 focus:ring-primary" />
                    <input type="date" value={leaveForm.endDate} onChange={(e) => setLeaveForm({ ...leaveForm, endDate: e.target.value })} required
                      className="px-3 py-2 bg-background border border-input rounded-md text-sm focus:outline-none focus:ring-2 focus:ring-primary" />
                  </div>
                  <textarea value={leaveForm.reason} onChange={(e) => setLeaveForm({ ...leaveForm, reason: e.target.value })} rows={2}
                    placeholder="Reason" className="w-full px-3 py-2 bg-background border border-input rounded-md text-sm focus:outline-none focus:ring-2 focus:ring-primary resize-none" />
                  <button type="submit" disabled={busy} className="flex items-center space-x-2 bg-primary text-primary-foreground px-4 py-2 rounded-md hover:bg-primary/90 text-sm font-medium disabled:opacity-60">
                    <Send className="w-4 h-4" /><span>{busy ? 'Submitting...' : 'Apply'}</span>
                  </button>
                </form>
                <div className="bg-card border border-border rounded-2xl shadow-sm divide-y divide-border">
                  {leaves.length === 0 ? (
                    <div className="p-6 text-center text-muted-foreground text-sm">No leave requests yet.</div>
                  ) : leaves.map(l => (
                    <div key={l.id} className="p-4 flex items-center justify-between text-sm">
                      <div>
                        <span className="font-medium text-foreground">{l.type}</span>
                        <span className="text-muted-foreground"> · {l.startDate} to {l.endDate}</span>
                        {l.reason && <div className="text-xs text-muted-foreground mt-0.5">{l.reason}</div>}
                      </div>
                      <span className={`px-2 py-1 rounded-full text-xs font-medium ${
                        l.status === 'Approved' ? 'bg-emerald-100 text-emerald-700' :
                        l.status === 'Rejected' ? 'bg-rose-100 text-rose-700' : 'bg-amber-100 text-amber-700'
                      }`}>{l.status}</span>
                    </div>
                  ))}
                </div>
              </div>
            )}
          </div>
        )}
      </main>
    </div>
  );
}

function Info({ icon: Icon, label, value }: { icon: typeof User; label: string; value: string }) {
  return (
    <div>
      <div className="text-xs text-muted-foreground mb-1">{label}</div>
      <div className="flex items-center font-medium text-foreground"><Icon className="w-4 h-4 mr-2 text-muted-foreground" />{value}</div>
    </div>
  );
}
