import { createContext, useContext, useState, useEffect } from 'react';
import type { ReactNode } from 'react';
import { api, setToken, clearToken, getToken } from '../lib/api';

export type Role = 'admin' | 'employee';

interface AuthUser {
  email: string;
  name: string;
  role: Role;
  employeeId?: string | null;
}

interface LoginResponse {
  access_token: string;
  token_type: string;
  user: AuthUser;
}

export interface EmployeeSignupDetails {
  name: string;
  email: string;
  password: string;
  phone?: string;
  role?: string;
  department?: string;
  location?: string;
  gender?: string;
  dateOfBirth?: string;
}

interface AuthContextType {
  isAuthenticated: boolean;
  isLoading: boolean;
  user: AuthUser | null;
  login: (email: string, password: string) => Promise<AuthUser>;
  sendSignupCode: (name: string, email: string) => Promise<void>;
  register: (name: string, email: string, password: string, otp: string) => Promise<void>;
  registerEmployee: (details: EmployeeSignupDetails) => Promise<void>;
  logout: () => void;
}

const AuthContext = createContext<AuthContextType | undefined>(undefined);
const USER_KEY = 'bmm_user';

export function AuthProvider({ children }: { children: ReactNode }) {
  const [user, setUser] = useState<AuthUser | null>(null);
  const [isLoading, setIsLoading] = useState(true);

  useEffect(() => {
    const token = getToken();
    const storedUser = localStorage.getItem(USER_KEY);
    if (token && storedUser) {
      try {
        setUser(JSON.parse(storedUser));
      } catch {
        clearToken();
        localStorage.removeItem(USER_KEY);
      }
    }
    setIsLoading(false);
  }, []);

  const login = async (email: string, password: string) => {
    const res = await api.post<LoginResponse>('/api/auth/login', { email, password });
    setToken(res.access_token);
    localStorage.setItem(USER_KEY, JSON.stringify(res.user));
    setUser(res.user);
    return res.user;
  };

  const sendSignupCode = async (name: string, email: string) => {
    await api.post('/api/auth/send-otp', { name, email });
  };

  const register = async (name: string, email: string, password: string, otp: string) => {
    await api.post('/api/auth/register', { name, email, password, otp });
  };

  const registerEmployee = async (details: EmployeeSignupDetails) => {
    await api.post('/api/auth/register-employee', details);
  };

  const logout = () => {
    clearToken();
    localStorage.removeItem(USER_KEY);
    setUser(null);
  };

  return (
    <AuthContext.Provider
      value={{ isAuthenticated: !!user, isLoading, user, login, sendSignupCode, register, registerEmployee, logout }}
    >
      {children}
    </AuthContext.Provider>
  );
}

export function useAuth() {
  const context = useContext(AuthContext);
  if (context === undefined) {
    throw new Error('useAuth must be used within an AuthProvider');
  }
  return context;
}
