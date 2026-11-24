// src/pages/Event/EventQuickWelcome.jsx
// Chào mừng nhanh: nhập tên + giới tính + chức danh rồi bắn thẳng lên màn hình LED.
// Dành cho khách VIP không đăng ký trước. KHÔNG lưu vào DB: danh sách bên dưới chỉ nằm trong trình duyệt (F5 là mất).
// 2 cách dùng: "Chào mừng ngay" (gửi LED + ghi vào danh sách), hoặc "Ghi vào danh sách" (chưa gửi) rồi bấm "Chào" từng người sau.
import React, { useState, useRef } from 'react';
import { useParams, Link } from 'react-router-dom';
import { apiService } from '../../services/api.service';
import { ENDPOINTS } from '../../constants/api';

const AVAILABLE_GATES = [
  { id: '', label: 'Mặc định' },
  { id: 'gate1', label: 'Cổng 1' },
  { id: 'gate2', label: 'Cổng 2' },
  { id: 'gate3', label: 'Cổng 3' },
  { id: 'gate4', label: 'Cổng 4' },
  { id: 'gate5', label: 'Cổng 5' },
];

const emptyForm = { Fullname: '', Gender: '', Role: '', Position: '', Company: '' };

export default function EventQuickWelcome() {
  const { id: eventId } = useParams();
  const nameRef = useRef(null);

  const [form, setForm] = useState(emptyForm);
  const [gate, setGate] = useState('');
  const [showMore, setShowMore] = useState(false);
  const [sending, setSending] = useState(false);
  const [list, setList] = useState([]); // [{ key, time, Fullname, ..., greeted }] chỉ trong bộ nhớ trình duyệt
  const [sendingKey, setSendingKey] = useState(null); // người đang được gửi lên LED
  const [toast, setToast] = useState({ msg: '', type: 'default' });

  const showToast = (msg, type = 'default') => {
    setToast({ msg, type });
    setTimeout(() => setToast({ msg: '', type: 'default' }), 3000);
  };

  const setField = (field, value) => setForm(prev => ({ ...prev, [field]: value }));

  const sendToLed = async (data) => {
    setSending(true);
    const t0 = Date.now();
    try {
      const payload = {
        event_id: eventId,
        Fullname: data.Fullname.trim(),
        Gender: data.Gender,
        Role: data.Role.trim(),
        Position: data.Position.trim(),
        Company: data.Company.trim(),
      };
      if (gate) payload.gate = gate;

      const res = await apiService.post(ENDPOINTS.UPDATE_LED_SCREEN, payload);
      if (res?.success) {
        const seconds = ((Date.now() - t0) / 1000).toFixed(1);
        showToast(`Đã gửi lên màn hình LED (${seconds}s)`, 'success');
        return true;
      }
      showToast(res?.error || 'Gửi lên màn hình LED thất bại', 'error');
      return false;
    } catch (e) {
      showToast('Lỗi kết nối máy chủ', 'error');
      return false;
    } finally {
      setSending(false);
    }
  };

  // Kiểm tra form, trả về true nếu hợp lệ
  const validate = () => {
    if (!form.Fullname.trim()) {
      showToast('Vui lòng nhập họ tên', 'error');
      nameRef.current?.focus();
      return false;
    }
    if (!form.Gender) {
      showToast('Vui lòng chọn Ông hoặc Bà', 'error');
      return false;
    }
    return true;
  };

  const resetForm = () => {
    setForm(emptyForm);
    nameRef.current?.focus();
  };

  // "Chào mừng ngay": gửi lên LED rồi ghi vào danh sách (đánh dấu đã chào). Gửi lỗi vẫn ghi lại nhưng chưa chào.
  const handleSubmit = async (e) => {
    e.preventDefault();
    if (sending || !validate()) return;

    const entry = { key: Date.now() + Math.random(), time: new Date(), ...form, greeted: false };
    setList(prev => [...prev, entry]);
    resetForm();

    setSendingKey(entry.key);
    const ok = await sendToLed(entry);
    setSendingKey(null);
    if (ok) markGreeted(entry.key);
  };

  // "Ghi vào danh sách": chỉ ghi lại, chưa gửi LED
  const handleAddOnly = () => {
    if (sending || !validate()) return;
    setList(prev => [...prev, { key: Date.now() + Math.random(), time: new Date(), ...form, greeted: false }]);
    showToast('Đã ghi vào danh sách chờ', 'success');
    resetForm();
  };

  const markGreeted = (key) =>
    setList(prev => prev.map(x => x.key === key ? { ...x, greeted: true, greetedAt: new Date() } : x));

  // Bấm "Chào" / "Chào lại" trên một người trong danh sách
  const greet = async (item) => {
    if (sending) return;
    setSendingKey(item.key);
    const ok = await sendToLed(item);
    setSendingKey(null);
    if (ok) markGreeted(item.key);
  };

  const removeItem = (key) => setList(prev => prev.filter(x => x.key !== key));

  // Chưa chào lên trước (theo thứ tự ghi), đã chào xuống dưới
  const pending = list.filter(x => !x.greeted);
  const greeted = list.filter(x => x.greeted);

  const renderItem = (item) => (
    <li key={item.key} className="flex items-center justify-between gap-3 px-3 py-2">
      <div className="min-w-0">
        <div className="text-sm font-semibold text-gray-800 truncate">
          {item.Gender === 'female' ? 'Bà' : 'Ông'} {item.Fullname}
        </div>
        <div className="text-[11px] text-gray-500 truncate">
          {item.greeted ? `Đã chào ${item.greetedAt.toLocaleTimeString('vi-VN')}` : 'Chưa chào'}
          {item.Role ? ` · ${item.Role}` : ''}
        </div>
      </div>
      <div className="shrink-0 flex items-center gap-2">
        <button
          type="button"
          onClick={() => greet(item)}
          disabled={sending}
          className={`px-4 py-1.5 rounded text-xs font-bold transition cursor-pointer disabled:opacity-50 ${
            item.greeted
              ? 'bg-white border border-[#1e3a8a] text-[#1e3a8a] hover:bg-[#1e3a8a] hover:text-white'
              : 'bg-green-600 text-white hover:bg-green-700'
          }`}
        >
          {sendingKey === item.key ? 'Đang gửi...' : item.greeted ? 'Chào lại' : 'Chào'}
        </button>
        <button
          type="button"
          onClick={() => removeItem(item.key)}
          disabled={sending}
          title="Xóa khỏi danh sách"
          className="text-gray-400 hover:text-red-600 disabled:opacity-50 bg-transparent border-0 cursor-pointer text-base"
        >
          <i className="ph ph-x"></i>
        </button>
      </div>
    </li>
  );

  const genderBtn = (value, label) => (
    <button
      type="button"
      onClick={() => setField('Gender', value)}
      className={`flex-1 py-3 rounded-lg border-2 text-base font-bold transition ${
        form.Gender === value
          ? 'bg-[#1e3a8a] border-[#1e3a8a] text-white'
          : 'bg-white border-gray-300 text-gray-700 hover:border-[#1e3a8a]'
      }`}
    >
      {label}
    </button>
  );

  const inputCls = 'w-full border border-gray-300 rounded-lg px-3 py-2.5 text-sm focus:outline-none focus:border-[#1e3a8a] focus:ring-1 focus:ring-[#1e3a8a] disabled:bg-gray-100';

  return (
    <div className="max-w-2xl mx-auto p-4 md:p-6">
      <div className="bg-white rounded-xl shadow-sm border border-gray-200 p-5 md:p-6">

        <div className="flex flex-wrap items-center justify-between gap-3 mb-4">
          <div>
            <h2 className="text-lg font-bold text-[#1e3a8a] flex items-center gap-2 m-0">
              <i className="ph ph-hand-waving"></i> Chào mừng nhanh
            </h2>
            <p className="text-xs text-gray-500 m-0 mt-1">
              Sự kiện <b>{eventId}</b> · Không lưu vào DB, danh sách bên dưới chỉ nằm trong trình duyệt, tải lại trang (F5) là mất.
            </p>
          </div>
          <div className="flex items-center gap-2">
            <select
              value={gate}
              onChange={e => setGate(e.target.value)}
              className="border border-gray-300 rounded-lg px-2 py-1.5 text-xs font-semibold bg-white"
              title="Cổng LED nhận tín hiệu"
            >
              {AVAILABLE_GATES.map(g => <option key={g.id} value={g.id}>{g.label}</option>)}
            </select>
            <Link
              to={gate ? `/event/led-screen/${eventId}/${gate}` : `/event/led-screen/${eventId}`}
              target="_blank"
              className="bg-white text-[#1e3a8a] hover:bg-[#1e3a8a] hover:text-white border border-[#1e3a8a] transition-colors px-3 py-1.5 rounded text-xs font-semibold flex items-center gap-1.5"
            >
              <i className="ph ph-monitor-play text-base"></i> Màn hình LED
            </Link>
          </div>
        </div>

        <form onSubmit={handleSubmit} className="space-y-3">
          <div>
            <label className="block text-xs font-bold text-gray-600 mb-1">Họ tên <span className="text-red-500">*</span></label>
            <input
              ref={nameRef}
              autoFocus
              type="text"
              value={form.Fullname}
              onChange={e => setField('Fullname', e.target.value)}
              disabled={sending}
              placeholder="VD: Nguyễn Văn A"
              className={inputCls + ' text-lg py-3'}
            />
          </div>

          <div>
            <label className="block text-xs font-bold text-gray-600 mb-1">Xưng hô <span className="text-red-500">*</span></label>
            <div className="flex gap-3">
              {genderBtn('male', 'Ông')}
              {genderBtn('female', 'Bà')}
            </div>
          </div>

          <div>
            <label className="block text-xs font-bold text-gray-600 mb-1">Chức danh</label>
            <input
              type="text"
              value={form.Role}
              onChange={e => setField('Role', e.target.value)}
              disabled={sending}
              placeholder="VD: Khách mời đặc biệt"
              className={inputCls}
            />
          </div>

          <button
            type="button"
            onClick={() => setShowMore(v => !v)}
            className="text-xs font-semibold text-[#1e3a8a] flex items-center gap-1 bg-transparent border-0 cursor-pointer p-0"
          >
            <i className={`ph ph-caret-${showMore ? 'down' : 'right'}`}></i> Thêm chức vụ, đơn vị (tùy chọn)
          </button>

          {showMore && (
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <input
                type="text" value={form.Position} disabled={sending}
                onChange={e => setField('Position', e.target.value)}
                placeholder="Chức vụ" className={inputCls}
              />
              <input
                type="text" value={form.Company} disabled={sending}
                onChange={e => setField('Company', e.target.value)}
                placeholder="Đơn vị / Công ty" className={inputCls}
              />
            </div>
          )}

          <div className="flex flex-col sm:flex-row gap-3">
            <button
              type="submit"
              disabled={sending}
              className="flex-1 bg-green-600 hover:bg-green-700 disabled:opacity-60 disabled:cursor-wait text-white font-bold py-3.5 rounded-lg text-base flex items-center justify-center gap-2 shadow-sm active:scale-[0.99] transition cursor-pointer"
            >
              {sending
                ? <><i className="ph ph-spinner animate-spin text-xl"></i> Đang gửi lên màn hình...</>
                : <><i className="ph ph-paper-plane-tilt text-xl"></i> Chào mừng ngay</>}
            </button>
            <button
              type="button"
              onClick={handleAddOnly}
              disabled={sending}
              className="sm:w-52 bg-white border-2 border-[#1e3a8a] text-[#1e3a8a] hover:bg-[#1e3a8a] hover:text-white disabled:opacity-60 font-bold py-3.5 rounded-lg text-base flex items-center justify-center gap-2 transition cursor-pointer"
            >
              <i className="ph ph-list-plus text-xl"></i> Ghi vào danh sách
            </button>
          </div>
        </form>

        {list.length > 0 && (
          <div className="mt-6 space-y-4">
            {pending.length > 0 && (
              <div>
                <h3 className="text-xs font-bold text-gray-500 uppercase tracking-wide mb-2">
                  Chờ chào ({pending.length}) — mất khi tải lại trang
                </h3>
                <ul className="divide-y divide-gray-100 border border-gray-200 rounded-lg m-0 p-0 list-none">
                  {pending.map(renderItem)}
                </ul>
              </div>
            )}
            {greeted.length > 0 && (
              <div>
                <h3 className="text-xs font-bold text-gray-500 uppercase tracking-wide mb-2">
                  Đã chào ({greeted.length})
                </h3>
                <ul className="divide-y divide-gray-100 border border-gray-200 rounded-lg m-0 p-0 list-none bg-gray-50">
                  {greeted.map(renderItem)}
                </ul>
              </div>
            )}
          </div>
        )}

        <div className="mt-5 pt-4 border-t border-gray-100">
          <Link to={`/event/registrations/${eventId}`} className="text-xs font-semibold text-gray-600 hover:text-[#1e3a8a]">
            <i className="ph ph-arrow-left"></i> Về danh sách đăng ký
          </Link>
        </div>
      </div>

      {toast.msg && (
        <div className={`fixed bottom-6 left-1/2 -translate-x-1/2 px-5 py-3 rounded-lg shadow-lg text-sm font-semibold text-white z-50 ${
          toast.type === 'error' ? 'bg-red-600' : toast.type === 'success' ? 'bg-green-600' : 'bg-gray-800'
        }`}>
          {toast.msg}
        </div>
      )}
    </div>
  );
}
