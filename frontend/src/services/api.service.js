// src/services/api.service.js

// Thời gian chờ tối đa cho một yêu cầu (mili giây)
const REQUEST_TIMEOUT_MS = 20000;

export const apiService = {
  // Hàm lõi (_request) xử lý chung
  async _request(method, url, payload = null) {
    const token = localStorage.getItem('binh_token');
    const role = localStorage.getItem('binh_role') || 'staff';

    // 1. Lọc vòng ngoài: Không có thẻ thì sút luôn
    if (!token) {
      window.location.href = '/login';
      return null; 
    }

    // ĐỒNG BỘ BACKEND: Luôn đẩy Role lên URL Query cho tất cả các Method
    const finalUrl = url.includes('?') 
      ? `${url}&role=${role}` 
      : `${url}?role=${role}`;

    // 2. Chuẩn bị cấu hình Request
    const options = {
      method: method,
      headers: {
        'Content-Type': 'application/json',
        'Authorization': `Bearer ${token}`
      }
    };

    // 3. Xử lý Body: Gửi payload nguyên bản (không kẹp role vào body nữa)
    if (payload && ['POST', 'PUT', 'PATCH'].includes(method)) {
      options.body = JSON.stringify(payload);
    }

    // Hết thời gian chờ thì hủy yêu cầu: nếu không, mạng treo sẽ làm trang kẹt ở trạng thái "đang lưu" mãi
    const controller = new AbortController();
    options.signal = controller.signal;
    const timeoutId = setTimeout(() => controller.abort(), REQUEST_TIMEOUT_MS);

    try {
      // Gọi API lên n8n với URL đã có gắn Role
      const response = await fetch(finalUrl, options);
      const result = await response.json();
      
      // ==========================================
      // CẬP NHẬT: Xử lý an toàn cho trường hợp mảng rỗng
      // ==========================================
      const resData = Array.isArray(result) 
        ? (result.length > 0 ? result[0] : { status: 'success', data: [] }) 
        : result;

      // 4. XỬ LÝ LỖI AUTH TẬP TRUNG
      if (resData.status === 'failed' && resData.error_code === 'TOKEN_FAILED') {
        console.warn("Token không hợp lệ hoặc đã hết hạn!");
        localStorage.removeItem('binh_token');
        localStorage.removeItem('binh_fullname');
        localStorage.removeItem('binh_role');
        localStorage.removeItem('binh_perms');
        
        // Phát tín hiệu cho App.jsx mở Popup thay vì đá văng ngay lập tức
        window.dispatchEvent(new Event('session_expired'));
        
        return { success: false, error: 'TOKEN_FAILED' }; 
      }

      // 5. Xử lý lỗi logic thường
      if (resData.status === 'failed') {
        return { success: false, error: resData.message || 'Lấy dữ liệu thất bại từ máy chủ.', code: resData.error_code || null, details: resData.details || null };
      }

      // 6. Trả dữ liệu sạch sẽ về
      return { success: true, data: resData.data };

    } catch (err) {
      console.error(`Lỗi API Service (${method}):`, err);
      if (err?.name === 'AbortError') {
        return { success: false, error: 'Máy chủ phản hồi quá chậm. Hãy kiểm tra lại trạng thái rồi thử lại.', code: 'TIMEOUT' };
      }
      return { success: false, error: 'Không kết nối được máy chủ. Vui lòng thử lại.' };
    } finally {
      clearTimeout(timeoutId);
    }
  },

  // ==========================================
  // CÁC HÀM GỌI RA NGOÀI (Code siêu gọn)
  // ==========================================

  get(url) {
    return this._request('GET', url);
  },

  post(url, payload = {}) {
    return this._request('POST', url, payload);
  },

  put(url, payload = {}) {
    return this._request('PUT', url, payload);
  },

  delete(url, payload = null) {
    return this._request('DELETE', url, payload);
  }
};