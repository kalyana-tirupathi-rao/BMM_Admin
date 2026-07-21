import { useState, useEffect } from 'react';
import { useNavigate } from 'react-router-dom';
import { Plus, Search, X } from 'lucide-react';
import { api } from '../lib/api';

type Employee = {
  id: string;
  name: string;
  role: string;
  department: string;
  phone: string;
  location: string;
  photo: string;
};

// Shape returned by the backend /api/employees endpoint
type ApiEmployee = {
  id: string;
  name: string;
  position: string;
  mobileNumber: string;
  address: string;
  profile_picture: string | null;
};

type EmployeeForm = {
  name: string;
  role: string;
  department: string;
  phone: string;
  location: string;
};

const emptyForm: EmployeeForm = { name: '', role: '', department: '', phone: '', location: '' };

function mapEmployee(emp: ApiEmployee): Employee {
  const [role, ...deptParts] = (emp.position || '').split(' ');
  return {
    id: emp.id,
    name: emp.name || 'Unknown',
    role: role || emp.position || 'N/A',
    department: deptParts.join(' ') || 'Operations',
    phone: emp.mobileNumber || 'N/A',
    location: emp.address || 'N/A',
    photo: emp.profile_picture || `https://i.pravatar.cc/150?u=${emp.id}`,
  };
}

export function EmployeeManagement() {
  const navigate = useNavigate();
  const [employees, setEmployees] = useState<Employee[]>([]);
  const [isLoading, setIsLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [search, setSearch] = useState('');

  const [isModalOpen, setIsModalOpen] = useState(false);
  const [editingId, setEditingId] = useState<string | null>(null);
  const [form, setForm] = useState<EmployeeForm>(emptyForm);
  const [isSaving, setIsSaving] = useState(false);

  const loadEmployees = async () => {
    setIsLoading(true);
    setError(null);
    try {
      const data = await api.get<ApiEmployee[]>('/api/employees');
      setEmployees(data.map(mapEmployee));
    } catch (err) {
      console.error(err);
      setError('Failed to load employees from database. Make sure the backend is running.');
    } finally {
      setIsLoading(false);
    }
  };

  useEffect(() => {
    loadEmployees();
  }, []);

  const openAdd = () => {
    setEditingId(null);
    setForm(emptyForm);
    setIsModalOpen(true);
  };

  const openEdit = (emp: Employee) => {
    setEditingId(emp.id);
    setForm({
      name: emp.name,
      role: emp.role,
      department: emp.department,
      phone: emp.phone === 'N/A' ? '' : emp.phone,
      location: emp.location === 'N/A' ? '' : emp.location,
    });
    setIsModalOpen(true);
  };

  const handleDelete = async (id: string) => {
    if (!window.confirm(`Are you sure you want to remove employee ${id}?`)) return;
    try {
      await api.del(`/api/employees/${id}`);
      setEmployees((prev) => prev.filter((e) => e.id !== id));
    } catch (err) {
      console.error(err);
      alert('Failed to delete employee. Please try again.');
    }
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setIsSaving(true);
    try {
      if (editingId) {
        const updated = await api.put<ApiEmployee>(`/api/employees/${editingId}`, form);
        const mapped = mapEmployee(updated);
        setEmployees((prev) => prev.map((emp) => (emp.id === editingId ? mapped : emp)));
      } else {
        const created = await api.post<ApiEmployee>('/api/employees', form);
        setEmployees((prev) => [...prev, mapEmployee(created)]);
      }
      setIsModalOpen(false);
      setForm(emptyForm);
      setEditingId(null);
    } catch (err) {
      console.error(err);
      alert('Failed to save employee. Please try again.');
    } finally {
      setIsSaving(false);
    }
  };

  const filtered = employees.filter((e) => {
    const q = search.toLowerCase();
    return (
      e.name.toLowerCase().includes(q) ||
      e.id.toLowerCase().includes(q) ||
      e.role.toLowerCase().includes(q) ||
      e.department.toLowerCase().includes(q)
    );
  });

  return (
    <div className="space-y-6">
      <div className="flex justify-between items-center">
        <div>
          <h1 className="text-3xl font-bold tracking-tight text-foreground">Employee Management</h1>
          <p className="text-muted-foreground mt-1">Manage your team members and their details.</p>
        </div>
        <button
          onClick={openAdd}
          className="flex items-center space-x-2 bg-primary text-primary-foreground px-4 py-2 rounded-md hover:bg-primary/90 transition-colors"
        >
          <Plus className="w-4 h-4" />
          <span>Add Employee</span>
        </button>
      </div>

      <div className="bg-card rounded-lg border border-border overflow-hidden shadow-sm">
        <div className="p-4 border-b border-border flex items-center justify-between">
          <div className="relative w-72">
            <Search className="absolute left-2.5 top-2.5 h-4 w-4 text-muted-foreground" />
            <input
              type="text"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="Search employees..."
              className="w-full pl-9 pr-4 py-2 bg-background border border-input rounded-md text-sm focus:outline-none focus:ring-2 focus:ring-primary focus:border-transparent"
            />
          </div>
        </div>

        <div className="overflow-x-auto">
          <table className="w-full text-sm text-left">
            <thead className="text-xs text-muted-foreground uppercase bg-muted/50">
              <tr>
                <th className="px-6 py-3">Employee ID</th>
                <th className="px-6 py-3">Profile</th>
                <th className="px-6 py-3">Role &amp; Dept</th>
                <th className="px-6 py-3">Contact</th>
                <th className="px-6 py-3">Location</th>
                <th className="px-6 py-3 text-right">Access Control</th>
              </tr>
            </thead>
            <tbody>
              {isLoading ? (
                <tr>
                  <td colSpan={6} className="px-6 py-8 text-center text-muted-foreground">
                    <div className="flex justify-center items-center space-x-2">
                      <div className="animate-spin rounded-full h-4 w-4 border-b-2 border-primary"></div>
                      <span>Loading employees from MongoDB...</span>
                    </div>
                  </td>
                </tr>
              ) : error ? (
                <tr>
                  <td colSpan={6} className="px-6 py-8 text-center text-red-500 font-medium bg-red-50/50">
                    {error}
                  </td>
                </tr>
              ) : filtered.length === 0 ? (
                <tr>
                  <td colSpan={6} className="px-6 py-8 text-center text-muted-foreground">
                    {employees.length === 0
                      ? 'No employees found. Add an employee to get started.'
                      : 'No employees match your search.'}
                  </td>
                </tr>
              ) : (
                filtered.map((emp) => (
                  <tr key={emp.id} className="border-b border-border hover:bg-muted/30 transition-colors">
                    <td className="px-6 py-4">
                      <button
                        onClick={() => navigate(`/employees/${emp.id}`)}
                        className="inline-flex items-center px-2.5 py-0.5 rounded-md text-sm font-medium bg-primary/10 text-primary hover:bg-primary/20 transition-colors"
                      >
                        {emp.id}
                      </button>
                    </td>
                    <td className="px-6 py-4 flex items-center space-x-3">
                      <img src={emp.photo} alt={emp.name} className="w-10 h-10 rounded-full border border-border object-cover" />
                      <div className="font-medium text-foreground">{emp.name}</div>
                    </td>
                    <td className="px-6 py-4">
                      <div className="font-medium text-foreground">{emp.role}</div>
                      <div className="text-muted-foreground text-xs">{emp.department}</div>
                    </td>
                    <td className="px-6 py-4 text-foreground">{emp.phone}</td>
                    <td className="px-6 py-4 text-foreground">{emp.location}</td>
                    <td className="px-6 py-4 text-right space-x-2">
                      <button
                        onClick={() => openEdit(emp)}
                        className="text-blue-600 hover:bg-blue-50 px-3 py-1.5 rounded-md transition-colors text-sm font-medium border border-transparent hover:border-blue-200"
                        title="Edit"
                      >
                        Edit
                      </button>
                      <button
                        onClick={() => handleDelete(emp.id)}
                        className="text-red-600 hover:bg-red-50 px-3 py-1.5 rounded-md transition-colors text-sm font-medium border border-red-200 bg-red-50/50"
                        title="Remove Access"
                      >
                        Remove Access
                      </button>
                    </td>
                  </tr>
                ))
              )}
            </tbody>
          </table>
        </div>
      </div>

      {/* Add / Edit Employee Modal */}
      {isModalOpen && (
        <div className="fixed inset-0 bg-black/50 z-50 flex items-center justify-center p-4">
          <div className="bg-card w-full max-w-md rounded-xl shadow-lg border border-border overflow-hidden">
            <div className="flex justify-between items-center p-4 border-b border-border">
              <h3 className="font-semibold text-lg">{editingId ? `Edit ${editingId}` : 'Add New Employee'}</h3>
              <button onClick={() => setIsModalOpen(false)} className="text-muted-foreground hover:text-foreground">
                <X className="w-5 h-5" />
              </button>
            </div>
            <form onSubmit={handleSubmit} className="p-4 space-y-4">
              <div className="space-y-1">
                <label className="text-sm font-medium">Full Name</label>
                <input
                  type="text"
                  required
                  value={form.name}
                  onChange={(e) => setForm({ ...form, name: e.target.value })}
                  className="w-full px-3 py-2 bg-background border border-input rounded-md text-sm focus:outline-none focus:ring-2 focus:ring-primary"
                  placeholder="Jane Doe"
                />
              </div>
              <div className="grid grid-cols-2 gap-4">
                <div className="space-y-1">
                  <label className="text-sm font-medium">Role</label>
                  <input
                    type="text"
                    required
                    value={form.role}
                    onChange={(e) => setForm({ ...form, role: e.target.value })}
                    className="w-full px-3 py-2 bg-background border border-input rounded-md text-sm focus:outline-none focus:ring-2 focus:ring-primary"
                    placeholder="Field"
                  />
                </div>
                <div className="space-y-1">
                  <label className="text-sm font-medium">Department</label>
                  <input
                    type="text"
                    required
                    value={form.department}
                    onChange={(e) => setForm({ ...form, department: e.target.value })}
                    className="w-full px-3 py-2 bg-background border border-input rounded-md text-sm focus:outline-none focus:ring-2 focus:ring-primary"
                    placeholder="Coordinator"
                  />
                </div>
              </div>
              <div className="grid grid-cols-2 gap-4">
                <div className="space-y-1">
                  <label className="text-sm font-medium">Phone</label>
                  <input
                    type="text"
                    value={form.phone}
                    onChange={(e) => setForm({ ...form, phone: e.target.value })}
                    className="w-full px-3 py-2 bg-background border border-input rounded-md text-sm focus:outline-none focus:ring-2 focus:ring-primary"
                    placeholder="+91 90000 00000"
                  />
                </div>
                <div className="space-y-1">
                  <label className="text-sm font-medium">Location</label>
                  <input
                    type="text"
                    value={form.location}
                    onChange={(e) => setForm({ ...form, location: e.target.value })}
                    className="w-full px-3 py-2 bg-background border border-input rounded-md text-sm focus:outline-none focus:ring-2 focus:ring-primary"
                    placeholder="HQ"
                  />
                </div>
              </div>
              <div className="pt-4 flex justify-end space-x-2">
                <button
                  type="button"
                  onClick={() => setIsModalOpen(false)}
                  className="px-4 py-2 rounded-md border border-input hover:bg-muted transition-colors text-sm font-medium"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={isSaving}
                  className="px-4 py-2 rounded-md bg-primary text-primary-foreground hover:bg-primary/90 transition-colors text-sm font-medium disabled:opacity-60"
                >
                  {isSaving ? 'Saving...' : 'Save Employee'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
}
