import React from 'react';
import { Routes, Route, Navigate } from 'react-router-dom';
import Login from '../pages/Auth/Login';
import AdminLayout from '../components/AdminLayout';

// Sự kiện
import EventList from '../pages/Event/EventList';
import EventCreate from '../pages/Event/EventCreate';
import EventDetail from '../pages/Event/EventDetail';
import EventRegistrations from '../pages/Event/EventRegistrations';
import EventGuests from '../pages/Event/EventGuests';
import EventLedScreen from '../pages/Event/EventLedScreen';
import EventQrScanner from '../pages/Event/EventQrScanner';
import EventQuickWelcome from '../pages/Event/EventQuickWelcome';

// Quản trị
import MediaLibrary from '../pages/Admin/MediaLibrary';

import { can } from '../utils/permissions';
import Forbidden403 from '../pages/Sub/Forbidden403';

// 1. Bảo vệ vòng ngoài (yêu cầu đã đăng nhập)
const ProtectedRoute = ({ children }) => {
  const token = localStorage.getItem('binh_token');
  if (!token) return <Navigate to="/login" replace />;
  // Phiên đăng nhập cũ (trước khi có phân quyền theo bảng role) chưa lưu danh sách quyền: bắt đăng nhập lại
  if (localStorage.getItem('binh_perms') === null) {
    ['binh_token', 'binh_fullname', 'binh_role'].forEach(k => localStorage.removeItem(k));
    return <Navigate to="/login" replace />;
  }
  return children;
};

const AnonymousRoute = ({ children }) => {
  const token = localStorage.getItem('binh_token');
  if (token) return <Navigate to="/" replace />;
  return children;
};

// 2. Bảo vệ vòng trong theo quyền (tên quyền trong bảng role; có 1 trong các quyền là vào được)
const RequirePerm = ({ perm, children }) => {
  if (!can(...perm)) {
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

      {/* Quét QR check-in — quyền ticket.checkin */}
      <Route path="/event/scanner/:id" element={<ProtectedRoute><RequirePerm perm={['ticket.checkin']}><EventQrScanner /></RequirePerm></ProtectedRoute>} />

      <Route path="/" element={<ProtectedRoute><AdminLayout /></ProtectedRoute>}>
        <Route index element={<Navigate to="/event" replace />} />

        {/* Sự kiện: xem danh sách + check-in cho cả admin/staff, tạo/sửa chỉ admin */}
        <Route path="event" element={<RequirePerm perm={['event.view']}><EventList /></RequirePerm>} />
        <Route path="event/add" element={<RequirePerm perm={['event.edit']}><EventCreate /></RequirePerm>} />
        <Route path="event/:id" element={<RequirePerm perm={['event.edit']}><EventDetail /></RequirePerm>} />
        {/* Chào mừng nhanh (khách VIP không đăng ký) — quyền led.use */}
        <Route path="event/quick-welcome/:id" element={<RequirePerm perm={['led.use']}><EventQuickWelcome /></RequirePerm>} />
        <Route path="event/registrations/:id" element={<RequirePerm perm={['ticket.view']}><EventRegistrations /></RequirePerm>} />
        {/* Danh sách tham gia (trước ngày lễ): xem, sửa trên dòng, thu tiền Gala — cần quyền sửa thông tin hoặc thu tiền */}
        <Route path="event/guests/:id" element={<RequirePerm perm={['ticket.edit', 'ticket.pay']}><EventGuests /></RequirePerm>} />

        {/* Quản trị: chỉ admin */}
        <Route path="admin/media" element={<RequirePerm perm={['media.manage']}><MediaLibrary /></RequirePerm>} />
      </Route>

      <Route path="*" element={<Navigate to="/" replace />} />
    </Routes>
  );
};

export default AppRouter;
