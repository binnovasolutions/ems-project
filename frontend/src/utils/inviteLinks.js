// Link thiệp mời do n8n (hoặc người sửa DB) ghi vào cột event_ticket.Invite_links.
// Định dạng: mảng JSON, mỗi phần tử { "type": "image" | "video" | "qr" | "gif" | ..., "name": "Thiệp ảnh", "url": "https://..." }.
// Nhãn hiển thị lấy từ "name" (do DB ghi); thiếu "name" thì suy ra từ "type"; loại lạ thì hiện nguyên chữ "type".
// Chấp nhận cả chuỗi URL trơn. Chỉ nhận http(s).

const TYPE_LABEL = {
  image: 'Thiệp ảnh', img: 'Thiệp ảnh', photo: 'Thiệp ảnh',
  video: 'Thiệp video', vid: 'Thiệp video',
  qr: 'Mã QR', qrcode: 'Mã QR', qr_code: 'Mã QR',
  gif: 'Thiệp GIF'
};

export const parseInviteLinks = (raw) => {
  let arr = raw;
  if (typeof raw === 'string') { // phòng khi cột bị ghi dạng chuỗi JSON
    try { arr = JSON.parse(raw); } catch { arr = []; }
  }
  return (Array.isArray(arr) ? arr : [])
    .map((l, i) => {
      const url = typeof l === 'string' ? l : l?.url;
      if (typeof url !== 'string' || !/^https?:\/\//i.test(url.trim())) return null;
      const type = typeof l === 'string' ? '' : String(l?.type || '').trim();
      const name = typeof l === 'string' ? '' : String(l?.name || '').trim();
      // Ưu tiên "name" do DB ghi sẵn; không có thì suy ra từ "type" (dòng cũ), cuối cùng mới là "Liên kết N"
      const label = name || TYPE_LABEL[type.toLowerCase()] || (type || `Liên kết ${i + 1}`);
      return { url: url.trim(), label };
    })
    .filter(Boolean);
};

// Chép vào clipboard, có phương án dự phòng cho trình duyệt/điện thoại chặn navigator.clipboard (http, webview)
export const copyText = async (text) => {
  try {
    await navigator.clipboard.writeText(text);
    return true;
  } catch {
    try {
      const ta = document.createElement('textarea');
      ta.value = text;
      ta.style.position = 'fixed';
      ta.style.opacity = '0';
      document.body.appendChild(ta);
      ta.select();
      const ok = document.execCommand('copy');
      document.body.removeChild(ta);
      return ok;
    } catch {
      return false;
    }
  }
};
