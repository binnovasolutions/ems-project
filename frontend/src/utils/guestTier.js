// src/utils/guestTier.js
// Hạng khách theo VÉ (cột Guest_tier của event_ticket). DB và backend không khóa cứng danh sách,
// nên danh sách hạng đang dùng do FE quy định ở đây: muốn thêm hạng mới chỉ cần thêm một dòng vào TIERS.
export const DEFAULT_TIER = 'standard';

export const TIERS = [
  { value: 'standard', label: 'Thường', badge: 'bg-gray-100 text-gray-600' },
  { value: 'vip', label: 'VIP', badge: 'bg-amber-100 text-amber-800' }
];

const find = (v) => TIERS.find(t => t.value === v);

// Hạng lạ (vd do n8n ghi) vẫn hiện nguyên chữ thay vì lỗi
export const tierLabel = (v) => find(v || DEFAULT_TIER)?.label || String(v);
export const tierBadgeClass = (v) => find(v || DEFAULT_TIER)?.badge || 'bg-purple-100 text-purple-800';
// Chỉ đánh dấu nổi bật các hạng khác "thường"
export const isSpecialTier = (v) => !!v && v !== DEFAULT_TIER;
