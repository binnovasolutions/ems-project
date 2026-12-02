// src/utils/imageCheck.js
// Kiểm tra một link ảnh có "render được" không: phải https và trình duyệt thật sự tải được thành ảnh.
// (Chỉ kiểm tra ở trình duyệt: máy chủ không thể biết ảnh có hiển thị được hay không.)

// Cạnh ngắn nhất nên có để ảnh làm thiệp không bị vỡ (chỉ cảnh báo, không chặn)
export const MIN_AVATAR_SIDE = 300;

const cache = new Map(); // url -> kết quả, để không tải lại cùng một link nhiều lần

export function checkImageUrl(url, timeoutMs = 10000) {
  const u = String(url || '').trim();
  if (!u) return Promise.resolve({ ok: false, reason: 'Chưa có link ảnh' });
  if (!/^https:\/\//i.test(u)) return Promise.resolve({ ok: false, reason: 'Link ảnh phải bắt đầu bằng https://' });
  if (cache.has(u)) return Promise.resolve(cache.get(u));

  return new Promise((resolve) => {
    const img = new Image();
    let done = false;
    const finish = (r) => {
      if (done) return;
      done = true;
      clearTimeout(timer);
      img.onload = null;
      img.onerror = null;
      if (r.ok) cache.set(u, r); // chỉ nhớ kết quả tốt; lỗi có thể do mạng nên cho thử lại
      resolve(r);
    };
    const timer = setTimeout(() => finish({ ok: false, reason: 'Tải ảnh quá lâu, link có thể không dùng được' }), timeoutMs);
    img.onload = () => finish({ ok: true, w: img.naturalWidth, h: img.naturalHeight });
    img.onerror = () => finish({ ok: false, reason: 'Không tải được ảnh từ link này' });
    img.src = u;
  });
}

// Câu mô tả ngắn cho kết quả kiểm tra
export function describeImageCheck(r) {
  if (!r) return '';
  if (!r.ok) return r.reason;
  const small = Math.min(r.w, r.h) < MIN_AVATAR_SIDE;
  return `Ảnh hiển thị được (${r.w}×${r.h})${small ? ' — hơi nhỏ, thiệp có thể bị mờ' : ''}`;
}
