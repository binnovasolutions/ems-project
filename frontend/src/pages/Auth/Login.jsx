import React, { useState } from 'react';
import { authService } from '../../services/auth.service';

const Login = () => {
  const [username, setUsername] = useState('');
  const [password, setPassword] = useState('');
  const [error, setError] = useState('');
  const [loading, setLoading] = useState(false);

  const handleSubmit = async (e) => {
    e.preventDefault();
    setError('');
    setLoading(true);

    try {
      const rawResult = await authService.login(username, password);
      const result = Array.isArray(rawResult) ? rawResult[0] : rawResult;

      if (result && result.status === "success") {
        const tokenToSave = result.data?.token;
        const fullnameToSave = result.data?.fullname;
        const roleToSave = result.data?.role;
        
        if (tokenToSave) {
          localStorage.setItem('binh_token', tokenToSave);
          if (fullnameToSave) localStorage.setItem('binh_fullname', fullnameToSave);
          if (roleToSave) localStorage.setItem('binh_role', roleToSave);
          localStorage.setItem('binh_perms', JSON.stringify(result.data?.permissions || []));

          // Chuyển hướng
          window.location.href = '/'; 
        } else {
          setError('Hệ thống không cấp phát token, vui lòng thử lại.');
        }
      } else {
        setError(result?.message || 'Đăng nhập thất bại do lỗi không xác định.');
      }
    } catch (err) {
      setError('Đã xảy ra lỗi kết nối đến máy chủ.');
    } finally {
      setLoading(false);
    }
  };

  return (
    <div className="min-h-screen flex items-center justify-center bg-gray-50 font-sans">
      <div className="bg-white p-8 rounded-xl shadow-lg w-full max-w-md border-t-4 border-[#1e3a8a] animate-fade-in">
        
        {/* Header */}
        <div className="text-center mb-8">
          {/* Thay thế icon bằng Logo */}
          <div className="w-20 h-20 mx-auto mb-4">
            <img
              src="/favicon.svg"
              alt="Logo"
              className="w-full h-full object-contain"
            />
          </div>
          <h1 className="text-1xl font-bold text-[#1e3a8a] uppercase tracking-wider mb-1">
            EMS
          </h1>
          <p className="text-gray-500 text-sm">Đăng nhập quản trị hệ thống</p>
        </div>

        {/* Form */}
        <form onSubmit={handleSubmit} className="space-y-5">
          
          {/* Tài khoản */}
          <div>
            <label className="block text-sm font-bold text-gray-700 mb-1">Tài khoản</label>
            <div className="relative">
              <span className="absolute left-3 top-2.5 text-gray-400">
                <i className="ph ph-user text-lg"></i>
              </span>
              <input
                type="text"
                className="w-full pl-10 px-4 py-2.5 border border-gray-300 rounded-lg focus:ring-2 focus:ring-blue-100 focus:border-[#1e3a8a] outline-none transition bg-gray-50 focus:bg-white"
                placeholder="Nhập tên đăng nhập"
                value={username}
                onChange={(e) => setUsername(e.target.value)}
                required
              />
            </div>
          </div>

          {/* Mật khẩu */}
          <div>
            <label className="block text-sm font-bold text-gray-700 mb-1">Mật khẩu</label>
            <div className="relative">
              <span className="absolute left-3 top-2.5 text-gray-400">
                <i className="ph ph-lock-key text-lg"></i>
              </span>
              <input
                type="password"
                className="w-full pl-10 px-4 py-2.5 border border-gray-300 rounded-lg focus:ring-2 focus:ring-blue-100 focus:border-[#1e3a8a] outline-none transition bg-gray-50 focus:bg-white"
                placeholder="••••••••"
                value={password}
                onChange={(e) => setPassword(e.target.value)}
                required
              />
            </div>
          </div>

          {/* Báo lỗi */}
          {error && (
            <div className="text-red-600 bg-red-50 p-3 rounded-lg text-sm font-medium text-center flex items-center justify-center gap-2 border border-red-100">
              <i className="ph ph-warning-circle text-lg"></i> {error}
            </div>
          )}

          {/* Nút Submit */}
          <button 
            type="submit" 
            disabled={loading}
            className="w-full bg-[#1e3a8a] hover:bg-[#172554] text-white font-bold py-3 rounded-lg transition duration-200 flex justify-center items-center shadow-md disabled:opacity-70 disabled:cursor-not-allowed mt-2"
          >
            {loading ? (
              <span className="flex items-center gap-2">
                <i className="ph ph-spinner animate-spin text-lg"></i> Đang xác thực...
              </span>
            ) : (
              'Đăng nhập'
            )}
          </button>
        </form>

        {/* Footer */}
        <div className="mt-8 pt-6 border-t border-gray-100 text-center text-xs font-semibold text-gray-400 uppercase tracking-widest">
          &copy; 2026 EMS
        </div>

      </div>
    </div>
  );
};

export default Login;