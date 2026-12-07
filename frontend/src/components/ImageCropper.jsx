// Khung cắt ảnh dùng trong Thư viện Media (không cần thư viện ngoài).
//
//   <ImageCropper src={objectUrl} defaultRatio="1:1" maxSide={1280}
//                 onCancel={...} onApply={(crop) => ...} />
//
// crop = { x, y, w, h } tính bằng điểm ảnh của ảnh GỐC. Người dùng kéo khung để dời, kéo góc/cạnh để đổi cỡ
// (thu nhỏ khung = phóng to ảnh). Chọn tỉ lệ sẵn (Gốc, Vuông, Ngang, Dọc) hoặc "Tự do". Chạy cả bằng cảm ứng.
import { useEffect, useRef, useState } from 'react';

const RATIOS = [
  { key: 'orig', label: 'Gốc' },
  { key: '1:1', label: 'Vuông 1:1', r: 1 },
  { key: '16:9', label: 'Ngang 16:9', r: 16 / 9 },
  { key: '4:3', label: 'Ngang 4:3', r: 4 / 3 },
  { key: '3:4', label: 'Dọc 3:4', r: 3 / 4 },
  { key: '9:16', label: 'Dọc 9:16', r: 9 / 16 },
  { key: 'free', label: 'Tự do' }
];

const MIN_PX = 32;          // khung nhỏ nhất (điểm ảnh trên màn hình)
const WARN_SIDE = 400;      // cạnh ngắn của vùng cắt dưới mức này thì cảnh báo ảnh có thể mờ
const clamp = (v, lo, hi) => Math.min(Math.max(v, lo), hi);

const ratioOf = (key, nat) => {
  if (key === 'free') return null;
  if (key === 'orig') return nat.w / nat.h;
  return RATIOS.find(x => x.key === key).r;
};

// Khung lớn nhất đúng tỉ lệ r nằm gọn trong ảnh (toạ độ 0..1), thu còn 90% (trừ "Gốc"), giữ tâm cũ.
const fitBox = (key, nat, prev) => {
  const A = nat.w / nat.h;
  const r = ratioOf(key, nat);
  if (!r) return prev || { x: 0, y: 0, w: 1, h: 1 };
  let w; let h;
  if (r >= A) { w = 1; h = A / r; } else { h = 1; w = r / A; }
  const k = key === 'orig' ? 1 : 0.9;
  w *= k; h *= k;
  const cx = prev ? prev.x + prev.w / 2 : 0.5;
  const cy = prev ? prev.y + prev.h / 2 : 0.5;
  return { x: clamp(cx - w / 2, 0, 1 - w), y: clamp(cy - h / 2, 0, 1 - h), w, h };
};

const HANDLE_POS = {
  nw: { left: '0%', top: '0%', cursor: 'nwse-resize' },
  n: { left: '50%', top: '0%', cursor: 'ns-resize' },
  ne: { left: '100%', top: '0%', cursor: 'nesw-resize' },
  e: { left: '100%', top: '50%', cursor: 'ew-resize' },
  se: { left: '100%', top: '100%', cursor: 'nwse-resize' },
  s: { left: '50%', top: '100%', cursor: 'ns-resize' },
  sw: { left: '0%', top: '100%', cursor: 'nesw-resize' },
  w: { left: '0%', top: '50%', cursor: 'ew-resize' }
};

export default function ImageCropper({ src, defaultRatio = 'orig', maxSide = 1280, onCancel, onApply }) {
  const [nat, setNat] = useState(null);                 // kích thước ảnh gốc { w, h }
  const [ratioKey, setRatioKey] = useState(defaultRatio);
  const [box, setBox] = useState({ x: 0, y: 0, w: 1, h: 1 });
  const stageRef = useRef(null);
  const drag = useRef(null);

  useEffect(() => {
    const onKey = (e) => { if (e.key === 'Escape') onCancel(); };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [onCancel]);

  const onImgLoad = (e) => {
    const n = { w: e.target.naturalWidth, h: e.target.naturalHeight };
    setNat(n);
    setBox(fitBox(defaultRatio, n, null));
  };

  const pickRatio = (key) => {
    setRatioKey(key);
    if (nat) setBox(prev => fitBox(key, nat, prev));
  };

  const fixed = nat ? ratioOf(ratioKey, nat) : null;

  const startDrag = (e, mode) => {
    if (!nat) return;
    e.preventDefault();
    e.stopPropagation();
    e.currentTarget.setPointerCapture?.(e.pointerId);
    drag.current = { mode, px: e.clientX, py: e.clientY, b: { ...box }, rect: stageRef.current.getBoundingClientRect() };
  };

  const onMove = (e) => {
    const d = drag.current;
    if (!d || !nat) return;
    const dw = d.rect.width;
    const dh = d.rect.height;
    const dx = e.clientX - d.px;
    const dy = e.clientY - d.py;
    const bx = d.b.x * dw; const by = d.b.y * dh; const bw = d.b.w * dw; const bh = d.b.h * dh;

    if (d.mode === 'move') {
      setBox({ ...d.b, x: clamp(d.b.x + dx / dw, 0, 1 - d.b.w), y: clamp(d.b.y + dy / dh, 0, 1 - d.b.h) });
      return;
    }

    const hasN = d.mode.includes('n'); const hasS = d.mode.includes('s');
    const hasE = d.mode.includes('e'); const hasW = d.mode.includes('w');
    let nx; let ny; let nw; let nh;

    if (fixed) {
      // Giữ tỉ lệ: kéo góc, điểm góc đối diện đứng yên
      const sxd = hasE ? 1 : -1;
      const syd = hasS ? 1 : -1;
      const s = ((bw + sxd * dx) / bw + (bh + syd * dy) / bh) / 2;
      const left = bx; const top = by; const right = bx + bw; const bottom = by + bh;
      const availX = hasE ? dw - left : right;
      const availY = hasS ? dh - top : bottom;
      const minW = Math.max(MIN_PX, MIN_PX * fixed);
      const maxW = Math.max(minW, Math.min(availX, availY * fixed));
      nw = clamp(bw * s, minW, maxW);
      nh = nw / fixed;
      nx = hasE ? left : right - nw;
      ny = hasS ? top : bottom - nh;
    } else {
      let l = bx; let t = by; let r = bx + bw; let b = by + bh;
      if (hasW) l = clamp(bx + dx, 0, r - MIN_PX);
      if (hasE) r = clamp(bx + bw + dx, l + MIN_PX, dw);
      if (hasN) t = clamp(by + dy, 0, b - MIN_PX);
      if (hasS) b = clamp(by + bh + dy, t + MIN_PX, dh);
      nx = l; ny = t; nw = r - l; nh = b - t;
    }
    setBox({ x: nx / dw, y: ny / dh, w: nw / dw, h: nh / dh });
  };

  const endDrag = () => { drag.current = null; };

  const cropPx = nat ? { x: box.x * nat.w, y: box.y * nat.h, w: box.w * nat.w, h: box.h * nat.h } : null;
  const outScale = cropPx ? Math.min(1, maxSide / Math.max(cropPx.w, cropPx.h)) : 1;
  const small = cropPx && Math.min(cropPx.w, cropPx.h) < WARN_SIDE;
  const handles = fixed ? ['nw', 'ne', 'se', 'sw'] : Object.keys(HANDLE_POS);
  const boxStyle = { left: `${box.x * 100}%`, top: `${box.y * 100}%`, width: `${box.w * 100}%`, height: `${box.h * 100}%` };

  return (
    <div className="fixed inset-0 z-[95] bg-black/75 flex items-center justify-center p-2 sm:p-4" role="dialog" aria-label="Điều chỉnh ảnh">
      <div className="bg-white rounded-xl shadow-2xl w-full max-w-2xl max-h-[97dvh] flex flex-col overflow-hidden">
        <div className="px-4 py-3 border-b flex items-center justify-between gap-3 shrink-0">
          <h3 className="font-bold text-gray-800 flex items-center gap-2 m-0 text-base"><i className="ph ph-crop text-xl text-[#1e3a8a]"></i> Điều chỉnh ảnh</h3>
          <button type="button" onClick={onCancel} className="text-gray-400 hover:text-red-600 text-2xl leading-none" aria-label="Đóng">&times;</button>
        </div>

        <div className="px-4 pt-3 shrink-0">
          <div className="flex flex-wrap gap-1.5">
            {RATIOS.map(x => (
              <button
                key={x.key} type="button" onClick={() => pickRatio(x.key)}
                className={`px-2.5 py-1 rounded-full text-[12.5px] font-bold border transition-colors ${ratioKey === x.key ? 'bg-[#1e3a8a] text-white border-[#1e3a8a]' : 'bg-white text-gray-600 border-gray-300 hover:bg-gray-50'}`}
              >{x.label}</button>
            ))}
          </div>
          <p className="text-[12px] text-gray-500 mt-2 mb-0">Kéo khung để dời, kéo góc để đổi cỡ (khung nhỏ lại = phóng to ảnh).</p>
        </div>

        <div className="flex-1 min-h-0 overflow-auto px-4 py-3 flex items-center justify-center bg-white">
          <div className="p-3.5 bg-gray-100 rounded-lg">
            <div ref={stageRef} className="relative inline-block touch-none select-none leading-none">
              <img src={src} alt="Ảnh cần cắt" draggable={false} onLoad={onImgLoad} className="block max-w-full max-h-[46dvh] sm:max-h-[52dvh]" />
              {nat && (
                <>
                  {/* Lớp làm tối phần nằm ngoài khung, bị cắt đúng theo mép ảnh */}
                  <div className="absolute inset-0 overflow-hidden pointer-events-none">
                    <div className="absolute shadow-[0_0_0_9999px_rgba(0,0,0,0.55)]" style={boxStyle}></div>
                  </div>
                  {/* Khung cắt + tay nắm */}
                  <div className="absolute inset-0 pointer-events-none">
                    <div className="absolute border-2 border-white cursor-move pointer-events-auto touch-none" style={boxStyle}
                      onPointerDown={(e) => startDrag(e, 'move')} onPointerMove={onMove} onPointerUp={endDrag} onPointerCancel={endDrag}>
                      <span className="absolute inset-y-0 left-1/3 w-px bg-white/40 pointer-events-none"></span>
                      <span className="absolute inset-y-0 left-2/3 w-px bg-white/40 pointer-events-none"></span>
                      <span className="absolute inset-x-0 top-1/3 h-px bg-white/40 pointer-events-none"></span>
                      <span className="absolute inset-x-0 top-2/3 h-px bg-white/40 pointer-events-none"></span>
                      {handles.map(h => (
                        <span
                          key={h}
                          className="absolute w-8 h-8 -translate-x-1/2 -translate-y-1/2 flex items-center justify-center touch-none"
                          style={HANDLE_POS[h]}
                          onPointerDown={(e) => startDrag(e, h)} onPointerMove={onMove} onPointerUp={endDrag} onPointerCancel={endDrag}
                        >
                          <span className="block w-3.5 h-3.5 bg-white border-2 border-[#1e3a8a] rounded-sm shadow"></span>
                        </span>
                      ))}
                    </div>
                  </div>
                </>
              )}
            </div>
          </div>
        </div>

        <div className="px-4 pb-3 shrink-0">
          <p className={`text-[12.5px] font-semibold m-0 mb-3 ${small ? 'text-amber-600' : 'text-gray-500'}`}>
            {cropPx
              ? <>Vùng chọn {Math.round(cropPx.w)} × {Math.round(cropPx.h)} px → ảnh lưu {Math.round(cropPx.w * outScale)} × {Math.round(cropPx.h * outScale)} px{small ? ' · vùng hơi nhỏ, ảnh có thể bị mờ' : ''}</>
              : 'Đang tải ảnh…'}
          </p>
          <div className="flex gap-3 justify-end">
            <button type="button" onClick={onCancel} className="px-5 py-2 rounded-lg font-bold text-sm text-gray-600 bg-gray-100 hover:bg-gray-200 border border-gray-300 transition">Hủy</button>
            <button
              type="button" disabled={!cropPx} onClick={() => onApply(cropPx)}
              className="px-6 py-2 rounded-lg font-bold text-sm shadow-md transition flex items-center gap-2 bg-[#1e3a8a] hover:bg-[#172554] text-white disabled:opacity-50"
            ><i className="ph ph-check text-lg"></i> Áp dụng</button>
          </div>
        </div>
      </div>
    </div>
  );
}
