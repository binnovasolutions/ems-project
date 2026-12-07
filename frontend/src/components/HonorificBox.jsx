// Ô "Xưng hô" gộp: chọn Anh / Chị, hoặc chọn "Khác" thì CHÍNH ô đó thành ô gõ chữ để tự ghi danh xưng
// (Senator, TS., Ông, Bà... tối đa 20 ký tự) hoặc để trống. Bấm mũi tên ở bên phải để đổi lại Anh / Chị.
//
//   <HonorificBox gender={form.Gender} honorific={form.Honorific} onChange={(patch) => setForm(patch)}
//                 className={inp('Gender')} maleLabel="Anh" femaleLabel="Chị" />
//
// onChange nhận một phần dữ liệu cần ghi đè: { Gender: 'male' | 'female', Honorific: '' } khi chọn Anh/Chị,
// { Gender: '' } khi chuyển sang Khác, { Honorific: 'chữ vừa gõ' } khi đang gõ.
import { useRef } from 'react';

export const HONORIFIC_MAX = 20;

export default function HonorificBox({ gender, honorific, onChange, disabled, className = '', maleLabel = 'Anh', femaleLabel = 'Chị', ariaLabel = 'Xưng hô' }) {
  const focusNext = useRef(false); // vừa chuyển sang Khác bằng tay thì đưa con trỏ vào ô gõ

  const pick = (value) => {
    if (value === '') focusNext.current = true;
    onChange(value ? { Gender: value, Honorific: '' } : { Gender: '' });
  };

  if (gender) {
    return (
      <select value={gender} disabled={disabled} onChange={(e) => pick(e.target.value)} className={className} aria-label={ariaLabel}>
        <option value="">Khác</option>
        <option value="male">{maleLabel}</option>
        <option value="female">{femaleLabel}</option>
      </select>
    );
  }

  return (
    <div className="relative">
      <input
        type="text"
        value={honorific || ''}
        maxLength={HONORIFIC_MAX}
        disabled={disabled}
        ref={(el) => { if (el && focusNext.current) { focusNext.current = false; el.focus(); } }}
        onChange={(e) => onChange({ Honorific: e.target.value })}
        placeholder="Khác: tự ghi"
        title="Danh xưng tự ghi (tối đa 20 ký tự), để trống cũng được"
        aria-label="Danh xưng tự ghi"
        className={`${className} !pr-8`}
      />
      <i className="ph ph-caret-down pointer-events-none absolute right-2.5 top-1/2 -translate-y-1/2 text-sm text-gray-500"></i>
      {/* Danh sách chọn Anh / Chị nằm đè lên mũi tên, trong suốt, bấm vào là mở */}
      <select
        value=""
        disabled={disabled}
        onChange={(e) => pick(e.target.value)}
        className="absolute inset-y-0 right-0 w-9 cursor-pointer opacity-0 disabled:cursor-not-allowed"
        aria-label={`Chọn ${maleLabel} / ${femaleLabel}`}
        title={`Chọn ${maleLabel} / ${femaleLabel}`}
      >
        <option value="">Khác (tự ghi)</option>
        <option value="male">{maleLabel}</option>
        <option value="female">{femaleLabel}</option>
      </select>
    </div>
  );
}
