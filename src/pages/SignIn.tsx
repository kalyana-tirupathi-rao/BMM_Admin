import { useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { Mail, Lock, Shield, UserRound } from 'lucide-react';
import { useAuth } from '../contexts/AuthContext';
import type { Role } from '../contexts/AuthContext';

export function SignIn() {
  const navigate = useNavigate();
  const { login, logout } = useAuth();

  const [loginAs, setLoginAs] = useState<Role>('admin');
  const [formData, setFormData] = useState({
    email: '',
    password: '',
  });
  const [error, setError] = useState('');
  const [isSubmitting, setIsSubmitting] = useState(false);

  const handleChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    setFormData({
      ...formData,
      [e.target.name]: e.target.value,
    });
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError('');
    setIsSubmitting(true);
    try {
      const u = await login(formData.email, formData.password);
      // Enforce the selected login type matches the account's actual role
      if (u.role !== loginAs) {
        logout();
        setError(
          `This is ${u.role === 'admin' ? 'an admin' : 'an employee'} account. ` +
          `Please select "${u.role === 'admin' ? 'Admin' : 'Employee'}" to sign in.`
        );
        return;
      }
      navigate(u.role === 'employee' ? '/portal' : '/');
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Invalid email or password.');
    } finally {
      setIsSubmitting(false);
    }
  };

  return (
    <div className="min-h-screen flex items-center justify-center bg-muted/20 p-4">
      <div className="w-full max-w-md bg-card border border-border rounded-xl shadow-lg p-8">
        <div className="text-center mb-8">
          <div className="mx-auto w-16 h-16 flex items-center justify-center mb-4">
            <img src="/BMM_LOGO.jpg" alt="BMM Logo" className="w-full h-full object-contain rounded-full border border-border" />
          </div>
          <h2 className="text-2xl font-bold tracking-tight text-foreground">Welcome Back</h2>
          <p className="text-muted-foreground text-sm mt-2">
            Sign in to your {loginAs === 'admin' ? 'Admin Dashboard' : 'Employee Portal'}
          </p>
        </div>

        {error && (
          <div className="mb-4 p-3 bg-red-50 text-red-600 text-sm rounded-md border border-red-100 text-center">
            {error}
          </div>
        )}

        <form onSubmit={handleSubmit} className="space-y-4">
          <div className="space-y-2">
            <label className="text-sm font-medium text-foreground">Login as</label>
            <div className="grid grid-cols-2 gap-2">
              <button
                type="button"
                onClick={() => setLoginAs('admin')}
                className={`flex items-center justify-center space-x-2 py-2 rounded-md border text-sm font-medium transition-colors ${
                  loginAs === 'admin'
                    ? 'bg-primary text-primary-foreground border-primary'
                    : 'bg-background text-foreground border-input hover:bg-muted'
                }`}
              >
                <Shield className="w-4 h-4" />
                <span>Admin</span>
              </button>
              <button
                type="button"
                onClick={() => setLoginAs('employee')}
                className={`flex items-center justify-center space-x-2 py-2 rounded-md border text-sm font-medium transition-colors ${
                  loginAs === 'employee'
                    ? 'bg-primary text-primary-foreground border-primary'
                    : 'bg-background text-foreground border-input hover:bg-muted'
                }`}
              >
                <UserRound className="w-4 h-4" />
                <span>Employee</span>
              </button>
            </div>
          </div>

          <div className="space-y-2">
            <label className="text-sm font-medium text-foreground">Email</label>
            <div className="relative">
              <Mail className="absolute left-3 top-2.5 h-4 w-4 text-muted-foreground" />
              <input
                type="email"
                name="email"
                value={formData.email}
                onChange={handleChange}
                required
                className="w-full pl-10 pr-4 py-2 bg-background border border-input rounded-md text-sm focus:outline-none focus:ring-2 focus:ring-primary focus:border-transparent"
                placeholder="admin@bmm.org"
              />
            </div>
          </div>

          <div className="space-y-2">
            <div className="flex justify-between items-center">
              <label className="text-sm font-medium text-foreground">Password</label>
              <a href="#" className="text-xs text-blue-600 hover:underline">Forgot password?</a>
            </div>
            <div className="relative">
              <Lock className="absolute left-3 top-2.5 h-4 w-4 text-muted-foreground" />
              <input
                type="password"
                name="password"
                value={formData.password}
                onChange={handleChange}
                required
                className="w-full pl-10 pr-4 py-2 bg-background border border-input rounded-md text-sm focus:outline-none focus:ring-2 focus:ring-primary focus:border-transparent"
                placeholder="••••••••"
              />
            </div>
          </div>

          <button
            type="submit"
            disabled={!formData.email || !formData.password || isSubmitting}
            className={`w-full py-2.5 rounded-md transition-colors font-medium mt-6 ${
              formData.email && formData.password && !isSubmitting
                ? 'bg-primary text-primary-foreground hover:bg-primary/90'
                : 'bg-muted text-muted-foreground cursor-not-allowed'
            }`}
          >
            {isSubmitting ? 'Signing in...' : 'Sign In'}
          </button>
        </form>

        <div className="mt-6 text-center text-sm space-y-1">
          <div>
            <span className="text-muted-foreground">Admin account? </span>
            <Link to="/signup" className="text-blue-600 hover:underline font-medium">
              Create admin account
            </Link>
          </div>
          <div>
            <span className="text-muted-foreground">Are you an employee? </span>
            <Link to="/employee-signup" className="text-blue-600 hover:underline font-medium">
              Employee sign up
            </Link>
          </div>
        </div>
      </div>
    </div>
  );
}
