// Công cụ xử lý ảnh trước khi tải lên Thư viện Media: đọc ảnh, cắt, thu nhỏ, nén.
//
// Quy tắc nén (xem smartCompress):
//   - GIF, SVG: giữ nguyên file gốc (nén bằng canvas sẽ mất chuyển động / mất vector).
//   - Ảnh có phần trong suốt (logo PNG): xuất PNG để không bị nền đen.
//   - Còn lại: xuất JPEG chất lượng 0.82, cạnh dài tối đa `maxSide`.
//   - Nếu kết quả lại nặng hơn file gốc mà không cắt, không phải thu nhỏ → giữ file gốc.

export const KEEP_AS_IS = /^image\/(gif|svg\+xml)$/;

export const isEditableImage = (file) => !!file && /^image\//.test(file.type || '') && !KEEP_AS_IS.test(file.type);

// Cạnh dài tối đa theo thư mục: ảnh nền sự kiện / màn LED cần nét (1920), ảnh chân dung chỉ cần vừa đủ
// để vẽ lên thiệp mời (600, cùng cỡ với ảnh người đăng ký tự gửi ở trang landing: 500–900), còn lại 1280.
export const maxSideForFolder = (folder) => (folder === 'event' ? 1920 : folder === 'avatar' ? 600 : 1280);

export const loadImage = (src) => new Promise((resolve, reject) => {
  const img = new Image();
  img.onload = () => resolve(img);
  img.onerror = () => reject(new Error('Không đọc được ảnh này.'));
  img.src = src;
});

// Có điểm ảnh trong suốt không? Kiểm tra trên bản thu nhỏ 64px cho nhanh.
const hasTransparency = (img) => {
  try {
    const s = Math.min(1, 64 / Math.max(img.naturalWidth, img.naturalHeight));
    const w = Math.max(1, Math.round(img.naturalWidth * s));
    const h = Math.max(1, Math.round(img.naturalHeight * s));
    const c = document.createElement('canvas');
    c.width = w; c.height = h;
    const ctx = c.getContext('2d');
    ctx.drawImage(img, 0, 0, w, h);
    const d = ctx.getImageData(0, 0, w, h).data;
    for (let i = 3; i < d.length; i += 4) if (d[i] < 250) return true;
    return false;
  } catch {
    return false;
  }
};

const toBlob = (canvas, mime, quality) => new Promise((resolve) => canvas.toBlob(resolve, mime, quality));

const withExt = (name, mime) => {
  const ext = mime === 'image/png' ? 'png' : 'jpg';
  const base = String(name || 'image').replace(/\.[^./\\]+$/, '');
  return `${base}.${ext}`;
};

// crop: { x, y, w, h } tính bằng điểm ảnh của ảnh gốc (hoặc null = giữ cả ảnh).
// Trả về File đã nén (hoặc chính file gốc nếu nén không có lợi), kèm kích thước cuối cùng.
export async function smartCompress(file, { crop = null, maxSide = 1280, quality = 0.82 } = {}) {
  if (!isEditableImage(file)) return { file, width: 0, height: 0, kept: true };

  const url = URL.createObjectURL(file);
  try {
    const img = await loadImage(url);
    const sx = crop ? Math.max(0, Math.round(crop.x)) : 0;
    const sy = crop ? Math.max(0, Math.round(crop.y)) : 0;
    const sw = crop ? Math.min(img.naturalWidth - sx, Math.max(1, Math.round(crop.w))) : img.naturalWidth;
    const sh = crop ? Math.min(img.naturalHeight - sy, Math.max(1, Math.round(crop.h))) : img.naturalHeight;

    const scale = Math.min(1, maxSide / Math.max(sw, sh));
    const width = Math.max(1, Math.round(sw * scale));
    const height = Math.max(1, Math.round(sh * scale));

    const alpha = hasTransparency(img);
    const mime = alpha ? 'image/png' : 'image/jpeg';

    const canvas = document.createElement('canvas');
    canvas.width = width;
    canvas.height = height;
    const ctx = canvas.getContext('2d');
    if (!ctx) return { file, width: sw, height: sh, kept: true };
    if (!alpha) { ctx.fillStyle = '#fff'; ctx.fillRect(0, 0, width, height); }
    ctx.imageSmoothingQuality = 'high';
    ctx.drawImage(img, sx, sy, sw, sh, 0, 0, width, height);

    const blob = await toBlob(canvas, mime, quality);
    if (!blob) return { file, width: sw, height: sh, kept: true };

    const untouched = !crop && scale === 1;
    if (untouched && blob.size >= file.size) return { file, width: sw, height: sh, kept: true };

    const out = new File([blob], withExt(file.name, mime), { type: mime });
    return { file: out, width, height, kept: false };
  } finally {
    URL.revokeObjectURL(url);
  }
}
