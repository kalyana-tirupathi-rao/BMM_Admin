import { useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { Mail, Lock, User, Phone, Briefcase, MapPin, ArrowRight, CheckCircle2 } from 'lucide-react';
import { useAuth } from '../contexts/AuthContext';

export function EmployeeSignUp() {
  const navigate = useNavigate();
  const { registerEmployee } = useAuth();
  const [form, setForm] = useState({
    name: '', email: '', password: '', confirmPassword: '',
    phone: '', role: '', department: '', location: '',
  });
  const [error, setError] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const [done, setDone] = useState(false);

  const isValidPassword = (pwd: string) =>
    /^(?=.*[a-z])(?=.*[A-Z])(?=.*\d)(?=.*[@$!%*?&])[A-Za-z\d@$!%*?&]{8,}$/.test(pwd) && !/\s/.test(pwd);

  const valid =
    form.name.trim() && form.email.trim() && form.password &&
    form.password === form.confirmPassword && isValidPassword(form.password);

  const change = (e: React.ChangeEvent<HTMLInputElement>) =>
    setForm({ ...form, [e.target.name]: e.target.value });

  const submit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError('');
    setSubmitting(true);
    try {
      await registerEmployee({
        name: form.name, email: form.email, password: form.password,
        phone: form.phone, role: form.role, department: form.department, location: form.location,
      });
      setDone(true);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Signup failed.');
    } finally {
      setSubmitting(false);
    }
  };

  if (done) {
    return (
      <div className="min-h-screen flex items-center justify-center bg-muted/20 p-4">
        <div className="w-full max-w-md bg-card border border-border rounded-xl shadow-lg p-8 text-center space-y-4">
          <div className="mx-auto w-16 h-16 bg-emerald-100 text-emerald-600 rounded-full flex items-center justify-center">
            <CheckCircle2 className="w-8 h-8" />
          </div>
          <h2 className="text-2xl font-bold text-foreground">Signup Received</h2>
          <p className="text-muted-foreground">
            Your account is <strong>pending admin approval</strong>. You'll be able to sign in once an
            administrator approves your request.
          </p>
          <button
            onClick={() => navigate('/signin')}
            className="w-full bg-primary text-primary-foreground py-2.5 rounded-md hover:bg-primary/90 transition-colors font-medium mt-4"
          >
            Back to Sign In
          </button>
        </div>
      </div>
    );
  }

  const field = (name: keyof typeof form, label: string, placeholder: string, Icon: typeof Mail, type = 'text', required = false) => (
    <div className="space-y-2">
      <label className="text-sm font-medium text-foreground">{label}</label>
      <div className="relative">
        <Icon className="absolute left-3 top-2.5 h-4 w-4 text-muted-foreground" />
        <input
          type={type} name={name} value={form[name]} onChange={change} required={required}
          className="w-full pl-10 pr-4 py-2 bg-background border border-input rounded-md text-sm focus:outline-none focus:ring-2 focus:ring-primary focus:border-transparent"
          placeholder={placeholder}
        />
      </div>
    </div>
  );

  return (
    <div className="min-h-screen flex items-center justify-center bg-muted/20 p-4">
      <div className="w-full max-w-lg bg-card border border-border rounded-xl shadow-lg p-8">
        <div className="text-center mb-6">
          <div className="mx-auto w-16 h-16 flex items-center justify-center mb-4">
            <img src="/BMM_LOGO.jpg" alt="BMM Logo" className="w-full h-full object-contain rounded-full border border-border" />
          </div>
          <h2 className="text-2xl font-bold tracking-tight text-foreground">Employee Sign Up</h2>
          <p className="text-muted-foreground text-sm mt-2">Create your account. An admin will approve it before you can sign in.</p>
        </div>

        {error && (
          <div className="mb-4 p-3 bg-red-50 text-red-600 text-sm rounded-md border border-red-100 text-center">{error}</div>
        )}

        <form onSubmit={submit} className="space-y-4">
          {field('name', 'Full Name', 'Ravi Kumar', User, 'text', true)}
          {field('email', 'Email', 'you@example.com', Mail, 'email', true)}
          <div className="grid grid-cols-2 gap-4">
            {field('phone', 'Phone', '+91 90000 00000', Phone)}
            {field('location', 'Location', 'Village / HQ', MapPin)}
          </div>
          <div className="grid grid-cols-2 gap-4">
            {field('role', 'Role', 'Field', Briefcase)}
            {field('department', 'Department', 'Survey', Briefcase)}
          </div>
          <div className="space-y-2">
            <label className="text-sm font-medium text-foreground">Password</label>
            <div className="relative">
              <Lock className="absolute left-3 top-2.5 h-4 w-4 text-muted-foreground" />
              <input type="password" name="password" value={form.password} onChange={change} required
                className="w-full pl-10 pr-4 py-2 bg-background border border-input rounded-md text-sm focus:outline-none focus:ring-2 focus:ring-primary"
                placeholder="••••••••" />
            </div>
            {form.password && !isValidPassword(form.password) && (
              <p className="text-xs text-red-500">8+ chars with upper, lower, number, special character, no spaces.</p>
            )}
          </div>
          <div className="space-y-2">
            <label className="text-sm font-medium text-foreground">Confirm Password</label>
            <div className="relative">
              <Lock className="absolute left-3 top-2.5 h-4 w-4 text-muted-foreground" />
              <input type="password" name="confirmPassword" value={form.confirmPassword} onChange={change} required
                className="w-full pl-10 pr-4 py-2 bg-background border border-input rounded-md text-sm focus:outline-none focus:ring-2 focus:ring-primary"
                placeholder="••••••••" />
            </div>
            {form.confirmPassword && form.password !== form.confirmPassword && (
              <p className="text-xs text-red-500">Passwords do not match.</p>
            )}
          </div>

          <button type="submit" disabled={!valid || submitting}
            className={`w-full py-2.5 rounded-md transition-colors font-medium mt-2 flex items-center justify-center space-x-2 ${
              valid && !submitting ? 'bg-primary text-primary-foreground hover:bg-primary/90' : 'bg-muted text-muted-foreground cursor-not-allowed'
            }`}>
            <span>{submitting ? 'Submitting...' : 'Create Account'}</span>
            <ArrowRight className="w-4 h-4" />
          </button>
        </form>

        <div className="mt-6 text-center text-sm">
          <span className="text-muted-foreground">Already have an account? </span>
          <Link to="/signin" className="text-blue-600 hover:underline font-medium">Sign in</Link>
        </div>
      </div>
    </div>
  );
}
