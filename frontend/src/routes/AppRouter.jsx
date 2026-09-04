import React from 'react';
import { Routes, Route, Navigate } from 'react-router-dom';
import Login from '../pages/Auth/Login';
import AdminLayout from '../components/AdminLayout';

// Sự kiện
import EventList from '../pages/Event/EventList';
import EventCreate from '../pages/Event/EventCreate';
import EventDetail from '../pages/Event/EventDetail';
import EventRegistrations from '../pages/Event/EventRegistrations';
import EventLedScreen from '../pages/Event/EventLedScreen';
import EventQrScanner from '../pages/Event/EventQrScanner';

// Quản trị
import MediaLibrary from '../pages/Admin/MediaLibrary';

import Forbidden403 from '../pages/Sub/Forbidden403';

// 1. Bảo vệ vòng ngoài (yêu cầu đã đăng nhập)
const ProtectedRoute = ({ children }) => {
  const token = localStorage.getItem('binh_token');
  if (!token) return <Navigate to="/login" replace />;
  return children;
};

const AnonymousRoute = ({ children }) => {
  const token = localStorage.getItem('binh_token');
  if (token) return <Navigate to="/" replace />;
  return children;
};

// 2. Bảo vệ vòng trong theo role: 'admin' | 'staff'
const RequireRole = ({ allowedRoles, children }) => {
  const role = localStorage.getItem('binh_role')?.toLowerCase() || 'staff';
  if (!allowedRoles.includes(role)) {
    return <Navigate to="/403" replace />;
  }
  return children;
};

const AppRouter = () => {
  return (
    <Routes>
      <Route path="/login" element={<AnonymousRoute><Login /></AnonymousRoute>} />

      <Route path="/403" element={<ProtectedRoute><Forbidden403 /></ProtectedRoute>} />

      {/* Màn hình LED — mở riêng tab, không cần layout admin */}
      <Route path="/event/led-screen/:id/:gate?" element={<ProtectedRoute><EventLedScreen /></ProtectedRoute>} />

      {/* Quét QR check-in — admin + staff */}
      <Route path="/event/scanner/:id" element={<ProtectedRoute><RequireRole allowedRoles={['admin', 'staff']}><EventQrScanner /></RequireRole></ProtectedRoute>} />

      <Route path="/" element={<ProtectedRoute><AdminLayout /></ProtectedRoute>}>
        <Route index element={<Navigate to="/event" replace />} />

        {/* Sự kiện: xem danh sách + check-in cho cả admin/staff, tạo/sửa chỉ admin */}
        <Route path="event" element={<RequireRole allowedRoles={['admin', 'staff']}><EventList /></RequireRole>} />
        <Route path="event/add" element={<RequireRole allowedRoles={['admin']}><EventCreate /></RequireRole>} />
        <Route path="event/:id" element={<RequireRole allowedRoles={['admin']}><EventDetail /></RequireRole>} />
        <Route path="event/registrations/:id" element={<RequireRole allowedRoles={['admin', 'staff']}><EventRegistrations /></RequireRole>} />

        {/* Quản trị: chỉ admin */}
        <Route path="admin/media" element={<RequireRole allowedRoles={['admin']}><MediaLibrary /></RequireRole>} />
      </Route>

      <Route path="*" element={<Navigate to="/" replace />} />
    </Routes>
  );
};

export default AppRouter;
