import React from 'react';
import { useNavigate, Link } from 'react-router-dom';

export default function Forbidden403() {
  const navigate = useNavigate();

  const handleLogout = () => {
    ['binh_token', 'binh_fullname', 'binh_role', 'binh_perms'].forEach(k => localStorage.removeItem(k));
    window.location.href = '/login';
  };

  return (
    <div className="flex flex-col items-center justify-center min-h-screen bg-gray-50 px-4 font-sans animate-fade-in">
      <div className="text-center max-w-md">
        
        {/* Khối Icon cảnh báo */}
        <div className="relative inline-flex items-center justify-center w-24 h-24 bg-red-50 rounded-full mb-6 border-4 border-red-100 shadow-sm">
          <i className="ph ph-shield-warning text-5xl text-[#1e3a8a]"></i>
          <div className="absolute top-0 right-0 w-6 h-6 bg-yellow-400 rounded-full border-2 border-white flex items-center justify-center shadow-sm">
            <i className="ph ph-lock-key text-xs text-white font-bold"></i>
          </div>
        </div>

        {/* Khối nội dung */}
        <h1 className="text-3xl font-black text-gray-900 mb-2 tracking-tight">Từ chối truy cập!</h1>
        <p className="text-gray-500 mb-8 leading-relaxed text-sm">
          Rất tiếc, tài khoản của bạn hiện tại không được cấp quyền để truy cập vào phân hệ này. Vui lòng liên hệ Quản trị viên nếu bạn cho rằng đây là sự nhầm lẫn.
        </p>

        {/* Khối nút bấm */}
        <div className="flex flex-col sm:flex-row items-center justify-center gap-3">
          <button 
            onClick={() => navigate(-1)} 
            className="w-full sm:w-auto px-6 py-2.5 bg-white text-gray-700 font-bold border border-gray-300 rounded-lg hover:bg-gray-50 hover:text-gray-900 transition-colors shadow-sm flex items-center justify-center gap-2 active:scale-95"
          >
            <i className="ph ph-arrow-u-up-left text-lg"></i> Quay lại trang trước
          </button>
          
          <Link 
            to="/" 
            className="w-full sm:w-auto px-6 py-2.5 bg-[#1e3a8a] text-white font-bold rounded-lg hover:bg-[#172554] transition-colors shadow-md flex items-center justify-center gap-2 active:scale-95 border border-[#1e3a8a]"
          >
            <i className="ph ph-house text-lg"></i> Về trang chủ
          </Link>

          <button
            onClick={handleLogout}
            className="w-full sm:w-auto px-6 py-2.5 bg-white text-red-600 font-bold border border-red-200 rounded-lg hover:bg-red-50 transition-colors shadow-sm flex items-center justify-center gap-2 active:scale-95"
          >
            <i className="ph ph-sign-out text-lg"></i> Đăng xuất
          </button>
        </div>

      </div>
      
      {/* Footer mờ dưới cùng */}
      <div className="absolute bottom-6 text-xs text-gray-400 font-mono">
        Error Code: 403 Forbidden
      </div>
    </div>
  );
}