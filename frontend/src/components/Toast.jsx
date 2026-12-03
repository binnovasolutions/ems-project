// Thông báo dùng chung cho mọi trang quản trị (thay cho mỗi trang một kiểu toast riêng).
//
// Cách dùng trong trang:
//   const { showToast, track, clearLoading, toastNode } = useToast();
//   ...
//   return (<>{toastNode} ...nội dung trang... </>);
//
//   showToast('Đã lưu thông tin: Nguyễn Văn A', 'success');
//   showToast('Máy chủ báo lỗi ...', 'error');                 // lỗi giữ lâu hơn (5 giây)
//   showToast('Đã xác nhận thanh toán', 'success', onUndo);    // có nút Hoàn tác (9 giây)
//   showToast('Đang xử lý 3/10…', 'loading');                  // không tự tắt, đến khi có thông báo khác / clearLoading()
//   await track('Đang lưu…', () => apiService.post(...));       // thao tác quá 0,3 giây mới hiện "Đang lưu…", xong tự gỡ
//
// Quy ước câu chữ: "Đã <việc đã làm>: <tên người>" cho thành công; lỗi nói rõ việc nào thất bại + lý do từ máy chủ.
import React, { useCallback, useEffect, useRef, useState } from 'react';

const STYLE = {
  success: { bg: 'bg-green-600', icon: 'ph-check-circle' },
  error: { bg: 'bg-red-600', icon: 'ph-warning-circle' },
  loading: { bg: 'bg-gray-800', icon: 'ph-spinner animate-spin' },
  default: { bg: 'bg-gray-800', icon: 'ph-info' }
};

export const LOADING_DELAY_MS = 300; // thao tác nhanh hơn mức này thì không nháy chữ "Đang lưu…"

export function ToastView({ toast, onUndo }) {
  if (!toast) return null;
  const st = STYLE[toast.type] || STYLE.default;
  return (
    <div className="fixed inset-x-0 bottom-20 sm:bottom-6 z-[100] flex justify-center px-3 pointer-events-none" role="status" aria-live="polite">
      <div className={`pointer-events-auto max-w-[min(92vw,34rem)] text-white px-4 py-3 rounded-xl shadow-2xl text-[15px] font-semibold flex items-center gap-3 animate-fade-in ${st.bg}`}>
        <i className={`ph ${st.icon} text-xl shrink-0`}></i>
        <span className="min-w-0 break-words">{toast.msg}</span>
        {toast.undo && (
          <button type="button" onClick={onUndo} className="underline font-bold shrink-0">Hoàn tác</button>
        )}
      </div>
    </div>
  );
}

export function useToast() {
  const [toast, setToast] = useState(null); // { msg, type, undo }
  const timer = useRef(null);

  useEffect(() => () => clearTimeout(timer.current), []);

  const showToast = useCallback((msg, type = 'default', undo = null, ms) => {
    clearTimeout(timer.current);
    setToast({ msg, type, undo });
    if (type === 'loading') return; // không tự tắt
    timer.current = setTimeout(() => setToast(null), ms ?? (undo ? 9000 : type === 'error' ? 5000 : 3000));
  }, []);

  // Gỡ thông báo "đang xử lý" (nếu thông báo hiện tại đúng là loại đó); không đụng tới thông báo thành công / lỗi
  const clearLoading = useCallback(() => {
    setToast(cur => (cur && cur.type === 'loading' ? null : cur));
  }, []);

  // Bọc một thao tác bất đồng bộ: quá LOADING_DELAY_MS mới hiện "đang xử lý", xong tự gỡ rồi trả kết quả của thao tác
  const track = useCallback(async (label, fn) => {
    const t = setTimeout(() => showToast(label, 'loading'), LOADING_DELAY_MS);
    try {
      return await fn();
    } finally {
      clearTimeout(t);
      clearLoading();
    }
  }, [showToast, clearLoading]);

  const onUndo = () => {
    const fn = toast?.undo;
    clearTimeout(timer.current);
    setToast(null);
    if (fn) fn();
  };

  return { showToast, track, clearLoading, toastNode: <ToastView toast={toast} onUndo={onUndo} /> };
}
