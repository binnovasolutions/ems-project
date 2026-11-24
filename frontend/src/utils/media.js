// src/utils/media.js
// Nhận diện loại tệp media dựa trên phần mở rộng của URL (bỏ qua query string).
// Dùng chung cho: thư viện media, preview trong trang sự kiện và màn hình LED.

const stripQuery = (url = '') => String(url).split(/[?#]/)[0];

export const isVideoUrl = (url) => {
  if (!url) return false;
  return /\.(mp4|webm|mov|m4v|ogv)$/i.test(stripQuery(url));
};

export const isAudioUrl = (url) => {
  if (!url) return false;
  return /\.(mp3|wav|mpeg|m4a|aac|ogg)$/i.test(stripQuery(url));
};

// Avatar dự phòng khi participant chưa có Avatar_url: lấy đúng 1 chữ cái đầu của TỪ CUỐI
// trong tên (kiểu Việt Nam, VD "Nguyễn Văn An" -> "A"), rồi mới gửi qua ui-avatars.com.
// Tự tách trước thay vì để ui-avatars.com tự ghép 2 chữ cái đầu+cuối (sẽ ra kiểu "QD" sai ý).
export const avatarFallback = (name, bg = '990000') => {
  const words = (name || '').trim().split(/\s+/).filter(Boolean);
  const initial = words.length > 0 ? words[words.length - 1][0].toUpperCase() : '?';
  return `https://ui-avatars.com/api/?name=${encodeURIComponent(initial)}&background=${bg}&color=ffffff&size=256`;
};
