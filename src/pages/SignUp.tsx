import { useEffect, useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { Mail, Lock, User, ArrowRight, KeyRound } from 'lucide-react';
import { useAuth } from '../contexts/AuthContext';

const RESEND_SECONDS = 60;

export function SignUp() {
  const navigate = useNavigate();
  const { sendSignupCode, register } = useAuth();
  const [step, setStep] = useState<'details' | 'code'>('details');
  const [formData, setFormData] = useState({
    name: '',
    email: '',
    password: '',
    confirmPassword: '',
  });
  const [otp, setOtp] = useState('');
  const [emailError, setEmailError] = useState('');
  const [codeError, setCodeError] = useState('');
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [resendIn, setResendIn] = useState(0);

  useEffect(() => {
    if (resendIn <= 0) return;
    const timer = setTimeout(() => setResendIn(resendIn - 1), 1000);
    return () => clearTimeout(timer);
  }, [resendIn]);

  // Password must contain upper, lower, number, special char, min 8, no spaces
  const isValidPassword = (pwd: string) => {
    const regex = /^(?=.*[a-z])(?=.*[A-Z])(?=.*\d)(?=.*[@$!%*?&])[A-Za-z\d@$!%*?&]{8,}$/;
    return regex.test(pwd) && !/\s/.test(pwd);
  };

  const isFormValid =
    formData.name.trim() !== '' &&
    formData.email.trim() !== '' &&
    formData.password !== '' &&
    formData.password === formData.confirmPassword &&
    isValidPassword(formData.password);

  const isCodeValid = /^\d{6}$/.test(otp);

  const handleChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    setFormData({
      ...formData,
      [e.target.name]: e.target.value,
    });
  };

  const requestCode = async () => {
    await sendSignupCode(formData.name, formData.email);
    setResendIn(RESEND_SECONDS);
  };

  // Step 1: the server checks the admin allowlist and emails a one-time code
  const handleDetailsSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setEmailError('');
    setIsSubmitting(true);
    try {
      await requestCode();
      setOtp('');
      setCodeError('');
      setStep('code');
    } catch (err) {
      setEmailError(err instanceof Error ? err.message : 'Could not send the verification code.');
    } finally {
      setIsSubmitting(false);
    }
  };

  // Step 2: the server verifies the code, the allowlist and the password policy
  const handleCodeSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setCodeError('');
    setIsSubmitting(true);
    try {
      await register(formData.name, formData.email, formData.password, otp);
      navigate('/signin');
    } catch (err) {
      setCodeError(err instanceof Error ? err.message : 'Registration failed.');
    } finally {
      setIsSubmitting(false);
    }
  };

  const handleResend = async () => {
    setCodeError('');
    try {
      await requestCode();
    } catch (err) {
      setCodeError(err instanceof Error ? err.message : 'Could not resend the code.');
    }
  };

  const buttonClass = (enabled: boolean) =>
    `w-full py-2.5 rounded-md transition-colors font-medium mt-6 flex items-center justify-center space-x-2 ${
      enabled
        ? 'bg-primary text-primary-foreground hover:bg-primary/90'
        : 'bg-muted text-muted-foreground cursor-not-allowed'
    }`;

  return (
    <div className="min-h-screen flex items-center justify-center bg-muted/20 p-4">
      <div className="w-full max-w-md bg-card border border-border rounded-xl shadow-lg p-8 relative overflow-hidden">
        <div className="text-center mb-8">
          <div className="mx-auto w-16 h-16 flex items-center justify-center mb-4">
            <img src="/BMM_LOGO.jpg" alt="BMM Logo" className="w-full h-full object-contain rounded-full border border-border" />
          </div>
          <h2 className="text-2xl font-bold tracking-tight text-foreground">
            {step === 'details' ? 'Create Admin Account' : 'Verify Your Email'}
          </h2>
          <p className="text-muted-foreground text-sm mt-2">
            {step === 'details' ? (
              'Enter your details to get started'
            ) : (
              <>If <strong>{formData.email}</strong> is authorized, we sent it a 6-digit code. It expires in 10 minutes.</>
            )}
          </p>
        </div>

        {step === 'details' ? (
          <form onSubmit={handleDetailsSubmit} className="space-y-4">
            <div className="space-y-2">
              <label className="text-sm font-medium text-foreground">Full Name</label>
              <div className="relative">
                <User className="absolute left-3 top-2.5 h-4 w-4 text-muted-foreground" />
                <input
                  type="text"
                  name="name"
                  value={formData.name}
                  onChange={handleChange}
                  required
                  className="w-full pl-10 pr-4 py-2 bg-background border border-input rounded-md text-sm focus:outline-none focus:ring-2 focus:ring-primary focus:border-transparent"
                  placeholder="John Doe"
                />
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
                  className={`w-full pl-10 pr-4 py-2 bg-background border rounded-md text-sm focus:outline-none focus:ring-2 focus:ring-primary ${emailError ? 'border-red-500 focus:border-red-500 focus:ring-red-500' : 'border-input focus:border-transparent'}`}
                  placeholder="admin@bmm.org"
                />
              </div>
              {emailError && <p className="text-xs text-red-500 mt-1 font-medium">{emailError}</p>}
            </div>

            <div className="space-y-2">
              <label className="text-sm font-medium text-foreground">Password</label>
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
              {formData.password && !isValidPassword(formData.password) && (
                <p className="text-xs text-red-500 mt-1">
                  Must contain upper/lowercase, number, special character, and no spaces.
                </p>
              )}
            </div>

            <div className="space-y-2">
              <label className="text-sm font-medium text-foreground">Confirm Password</label>
              <div className="relative">
                <Lock className="absolute left-3 top-2.5 h-4 w-4 text-muted-foreground" />
                <input
                  type="password"
                  name="confirmPassword"
                  value={formData.confirmPassword}
                  onChange={handleChange}
                  required
                  className="w-full pl-10 pr-4 py-2 bg-background border border-input rounded-md text-sm focus:outline-none focus:ring-2 focus:ring-primary focus:border-transparent"
                  placeholder="••••••••"
                />
              </div>
              {formData.confirmPassword && formData.password !== formData.confirmPassword && (
                <p className="text-xs text-red-500 mt-1">Passwords do not match.</p>
              )}
            </div>

            <button type="submit" disabled={!isFormValid || isSubmitting} className={buttonClass(isFormValid && !isSubmitting)}>
              <span>{isSubmitting ? 'Sending code...' : 'Send Verification Code'}</span>
              <ArrowRight className="w-4 h-4" />
            </button>
          </form>
        ) : (
          <form onSubmit={handleCodeSubmit} className="space-y-4">
            <div className="space-y-2">
              <label htmlFor="otp" className="text-sm font-medium text-foreground">Verification code</label>
              <div className="relative">
                <KeyRound className="absolute left-3 top-2.5 h-4 w-4 text-muted-foreground" />
                <input
                  id="otp"
                  type="text"
                  inputMode="numeric"
                  autoComplete="one-time-code"
                  maxLength={6}
                  value={otp}
                  onChange={(e) => setOtp(e.target.value.replace(/\D/g, ''))}
                  required
                  autoFocus
                  className={`w-full pl-10 pr-4 py-2 bg-background border rounded-md text-sm tracking-[0.4em] focus:outline-none focus:ring-2 focus:ring-primary ${codeError ? 'border-red-500 focus:border-red-500 focus:ring-red-500' : 'border-input focus:border-transparent'}`}
                  placeholder="123456"
                />
              </div>
              {codeError && <p className="text-xs text-red-500 mt-1 font-medium">{codeError}</p>}
            </div>

            <button type="submit" disabled={!isCodeValid || isSubmitting} className={buttonClass(isCodeValid && !isSubmitting)}>
              <span>{isSubmitting ? 'Creating...' : 'Create Account'}</span>
              <ArrowRight className="w-4 h-4" />
            </button>

            <div className="flex items-center justify-between text-sm pt-2">
              <button
                type="button"
                onClick={() => setStep('details')}
                className="text-muted-foreground hover:text-foreground hover:underline"
              >
                Change details
              </button>
              <button
                type="button"
                onClick={handleResend}
                disabled={resendIn > 0}
                className={resendIn > 0 ? 'text-muted-foreground cursor-not-allowed' : 'text-blue-600 hover:underline font-medium'}
              >
                {resendIn > 0 ? `Resend code in ${resendIn}s` : 'Resend code'}
              </button>
            </div>
          </form>
        )}

        <div className="mt-6 text-center text-sm">
          <span className="text-muted-foreground">Already have an account? </span>
          <Link to="/signin" className="text-blue-600 hover:underline font-medium">
            Sign in
          </Link>
        </div>
      </div>
    </div>
  );
}
