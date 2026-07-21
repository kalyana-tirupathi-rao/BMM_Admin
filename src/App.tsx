import { BrowserRouter, Routes, Route } from 'react-router-dom';
import { Layout } from './components/layout/Layout';
import { DashboardHome } from './pages/DashboardHome';
import { EmployeeManagement } from './pages/EmployeeManagement';
import { EmployeeProfile } from './pages/EmployeeProfile';
import { AttendanceTracking } from './pages/AttendanceTracking';
import { LeaveManagement } from './pages/LeaveManagement';
import { Notifications } from './pages/Notifications';
import { PendingApprovals } from './pages/PendingApprovals';
import { SignIn } from './pages/SignIn';
import { SignUp } from './pages/SignUp';
import { EmployeeSignUp } from './pages/EmployeeSignUp';
import { EmployeePortal } from './pages/EmployeePortal';
import { VerifyEmail } from './pages/VerifyEmail';
import { AuthProvider } from './contexts/AuthContext';
import { ProtectedRoute } from './components/layout/ProtectedRoute';

function App() {
  return (
    <AuthProvider>
      <BrowserRouter>
        <Routes>
          {/* Public Auth Routes */}
          <Route path="/signin" element={<SignIn />} />
          <Route path="/signup" element={<SignUp />} />
          <Route path="/employee-signup" element={<EmployeeSignUp />} />
          <Route path="/verify-email" element={<VerifyEmail />} />

          {/* Employee Portal (role: employee) */}
          <Route element={<ProtectedRoute requiredRole="employee" />}>
            <Route path="/portal" element={<EmployeePortal />} />
          </Route>

          {/* Protected Admin Routes (role: admin) */}
          <Route path="/" element={<ProtectedRoute requiredRole="admin" />}>
            <Route element={<Layout />}>
              <Route index element={<DashboardHome />} />
              <Route path="employees" element={<EmployeeManagement />} />
              <Route path="employees/:id" element={<EmployeeProfile />} />
              <Route path="attendance" element={<AttendanceTracking />} />
              <Route path="leave-management" element={<LeaveManagement />} />
              <Route path="notifications" element={<Notifications />} />
              <Route path="approvals" element={<PendingApprovals />} />
            </Route>
          </Route>
        </Routes>
      </BrowserRouter>
    </AuthProvider>
  );
}

export default App;
