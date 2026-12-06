// src/components/TierStar.jsx
// Ngôi sao vàng nhỏ ở góc trên trái ảnh đại diện cho khách hạng đặc biệt (VIP...). Đặt bên trong khung có "relative".
import { isSpecialTier, tierLabel } from '../utils/guestTier';

export default function TierStar({ tier }) {
  if (!isSpecialTier(tier)) return null;
  return (
    <span title={`Hạng ${tierLabel(tier)}`} className="absolute -top-1 -left-1 z-[1] w-[17px] h-[17px] rounded-full bg-white shadow ring-1 ring-amber-200 flex items-center justify-center">
      <i className="ph-fill ph-star text-amber-400 text-[12px] leading-none"></i>
    </span>
  );
}
