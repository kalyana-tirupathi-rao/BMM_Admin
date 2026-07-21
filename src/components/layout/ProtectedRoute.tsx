import { Navigate, Outlet } from 'react-router-dom';
import { useAuth } from '../../contexts/AuthContext';
import type { Role } from '../../contexts/AuthContext';

export function ProtectedRoute({ requiredRole }: { requiredRole?: Role }) {
  const { isAuthenticated, isLoading, user } = useAuth();

  if (isLoading) {
    return (
      <div className="min-h-screen flex items-center justify-center bg-muted/20">
        <div className="animate-spin rounded-full h-8 w-8 border-b-2 border-primary" />
      </div>
    );
  }

  if (!isAuthenticated || !user) {
    return <Navigate to="/signin" replace />;
  }

  // Missing role (older sessions) is treated as admin, matching the backend default.
  const role: Role = user.role ?? 'admin';

  // Wrong role → send to that role's home
  if (requiredRole && role !== requiredRole) {
    return <Navigate to={role === 'employee' ? '/portal' : '/'} replace />;
  }

  return <Outlet />;
}
