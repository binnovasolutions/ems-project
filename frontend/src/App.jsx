// src/App.jsx
import React, { useState, useEffect } from 'react';
import { BrowserRouter } from 'react-router-dom';
import AppRouter from './routes/AppRouter';
import { MediaProvider } from './contexts/MediaContext'; // Nhập Provider mới tạo

function App() {
  const [showSessionModal, setShowSessionModal] = useState(false);

  useEffect(() => {
    // Kích hoạt hiển thị Modal khi nhận được cờ từ api.service
    const handleSessionExpired = () => {
      setShowSessionModal(true);
    };

    // Lắng nghe sự kiện toàn cục
    window.addEventListener('session_expired', handleSessionExpired);

    // Dọn dẹp sự kiện khi unmount
    return () => {
      window.removeEventListener('session_expired', handleSessionExpired);
    };
  }, []);

  const handleForceLogout = () => {
    setShowSessionModal(false);
    // Hard reset trang web về màn hình login để dọn dẹp triệt để bộ nhớ
    window.location.href = '/login';
  };

  return (
    <BrowserRouter>
      {/* Bao bọc toàn cục tính năng gọi ảnh tiện ích bằng Context */}
      <MediaProvider>
        <AppRouter />
      </MediaProvider>

      {/* POPUP: PHIÊN ĐĂNG NHẬP HẾT HẠN */}
      {showSessionModal && (
        <div 
          className="fixed inset-0 z-[9999] flex items-center justify-center bg-black/60 backdrop-blur-sm px-4 animate-fade-in"
          onClick={handleForceLogout} // Bấm ra ngoài nền cũng logout
        >
          <div 
            className="bg-white rounded-xl shadow-2xl p-6 max-w-sm w-full text-center relative animate-slide-up"
            onClick={(e) => e.stopPropagation()} // Chặn click xuyên thủng nền
          >
            <div className="w-16 h-16 bg-red-50 text-[#990000] rounded-full flex items-center justify-center mx-auto mb-4">
              <i className="ph ph-warning-circle text-4xl"></i>
            </div>
            
            <h3 className="text-xl font-bold text-gray-900 mb-2">
              Phiên đã hết hạn
            </h3>
            
            <p className="text-sm text-gray-500 mb-6">
              Vui lòng đăng nhập lại để tiếp tục sử dụng hệ thống.
            </p>
            
            <button 
              type="button"
              onClick={handleForceLogout}
              className="w-full bg-[#990000] hover:bg-[#7a0000] text-white font-bold py-2.5 rounded-lg transition active:scale-95 shadow-sm"
            >
              Đăng nhập lại
            </button>
          </div>
        </div>
      )}
    </BrowserRouter>
  );
}

export default App;