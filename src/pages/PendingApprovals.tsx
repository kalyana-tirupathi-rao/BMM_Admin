import { useState, useEffect } from 'react';
import { Check, X, UserPlus, Mail, Phone, Briefcase, MapPin } from 'lucide-react';
import { api } from '../lib/api';

interface PendingUser {
  id: string;
  name: string;
  email: string;
  phone: string;
  role: string;
  department: string;
  location: string;
  createdAt: string;
}

export function PendingApprovals() {
  const [users, setUsers] = useState<PendingUser[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [busyId, setBusyId] = useState<string | null>(null);

  const load = async () => {
    setLoading(true);
    setError(null);
    try {
      setUsers(await api.get<PendingUser[]>('/api/admin/pending-users'));
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to load pending signups.');
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => { load(); }, []);

  const act = async (id: string, action: 'approve' | 'reject') => {
    setBusyId(id);
    try {
      await api.post(`/api/admin/users/${id}/${action}`, {});
      setUsers((prev) => prev.filter((u) => u.id !== id));
    } catch (err) {
      alert(err instanceof Error ? err.message : `Failed to ${action}.`);
    } finally {
      setBusyId(null);
    }
  };

  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-3xl font-bold tracking-tight text-foreground">Pending Approvals</h1>
        <p className="text-muted-foreground mt-1">Review and approve employee signup requests.</p>
      </div>

      <div className="bg-card border border-border rounded-2xl shadow-sm overflow-hidden">
        {loading ? (
          <div className="p-8 text-center text-muted-foreground">Loading pending signups...</div>
        ) : error ? (
          <div className="p-8 text-center text-red-500 font-medium">{error}</div>
        ) : users.length === 0 ? (
          <div className="p-10 text-center text-muted-foreground flex flex-col items-center">
            <UserPlus className="w-12 h-12 text-muted-foreground/30 mb-3" />
            <p>No pending signups. New employee requests will appear here.</p>
          </div>
        ) : (
          <div className="divide-y divide-border">
            {users.map((u) => (
              <div key={u.id} className="p-6 hover:bg-muted/30 transition-colors">
                <div className="flex flex-col md:flex-row md:items-start justify-between gap-4">
                  <div className="space-y-2">
                    <div className="flex items-center space-x-2">
                      <span className="font-semibold text-foreground text-lg">{u.name}</span>
                      <span className="text-xs text-muted-foreground bg-muted px-2 py-0.5 rounded-full">pending</span>
                    </div>
                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-x-8 gap-y-1 text-sm text-muted-foreground">
                      <span className="flex items-center"><Mail className="w-3.5 h-3.5 mr-2" />{u.email}</span>
                      <span className="flex items-center"><Phone className="w-3.5 h-3.5 mr-2" />{u.phone || '—'}</span>
                      <span className="flex items-center"><Briefcase className="w-3.5 h-3.5 mr-2" />{[u.role, u.department].filter(Boolean).join(' · ') || '—'}</span>
                      <span className="flex items-center"><MapPin className="w-3.5 h-3.5 mr-2" />{u.location || '—'}</span>
                    </div>
                  </div>
                  <div className="flex space-x-3 shrink-0">
                    <button onClick={() => act(u.id, 'approve')} disabled={busyId === u.id}
                      className="flex items-center space-x-1 px-4 py-2 bg-emerald-50 text-emerald-600 hover:bg-emerald-100 rounded-lg transition-colors font-medium text-sm disabled:opacity-60">
                      <Check className="w-4 h-4" /><span>Approve</span>
                    </button>
                    <button onClick={() => act(u.id, 'reject')} disabled={busyId === u.id}
                      className="flex items-center space-x-1 px-4 py-2 bg-rose-50 text-rose-600 hover:bg-rose-100 rounded-lg transition-colors font-medium text-sm disabled:opacity-60">
                      <X className="w-4 h-4" /><span>Reject</span>
                    </button>
                  </div>
                </div>
              </div>
            ))}
          </div>
        )}
      </div>
    </div>
  );
}
