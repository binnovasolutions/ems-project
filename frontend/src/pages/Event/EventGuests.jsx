// src/pages/Event/EventGuests.jsx
// Màn hình "Danh sách đăng ký" (trước ngày lễ): xem danh sách, sửa thông tin ngay trên dòng, kiểm soát thanh toán Gala,
// đưa thiệp mời vào hàng chờ gửi. Tách khỏi màn hình "Quản lý check-in" (EventRegistrations).
// Quyền: ticket.edit (sửa thông tin), ticket.pay (Gala, thu tiền), ticket.invite (thiệp mời).
import { useState, useEffect, useMemo, useRef } from 'react';
import { useParams, Link } from 'react-router-dom';
import { TIERS, DEFAULT_TIER, tierLabel, tierBadgeClass, isSpecialTier } from '../../utils/guestTier';
import { apiService } from '../../services/api.service';
import { ENDPOINTS } from '../../constants/api';
import { avatarFallback } from '../../utils/media';
import { can } from '../../utils/permissions';
import { GALA_FEE_DEFAULT, fmtFeeInput, parseFeeInput } from '../../utils/guestFee';
import { checkImageUrl, describeImageCheck, MIN_AVATAR_SIDE } from '../../utils/imageCheck';
import GuestAddModal from './GuestAddModal';
import { Bar, SkVal } from '../../components/Skeleton';
import { useToast, LOADING_DELAY_MS } from '../../components/Toast';
import TierStar from '../../components/TierStar';
import InviteLinkList from '../../components/InviteLinkList';
import { useMediaLibrary } from '../../contexts/MediaContext';
import HonorificBox from '../../components/HonorificBox';
import { parseInviteLinks } from '../../utils/inviteLinks';

const TYPE_LABEL = { member: 'Hội viên', guest: 'Khách' };
const GENDER_TITLE = { male: 'Nam', female: 'Nữ' };
const HONORIFIC_MAX = 20; // danh xưng tự ghi (xưng hô "Khác"): tối đa 20 ký tự, khớp giới hạn ở máy chủ và DB
const GENDER_DOT = { male: 'bg-blue-500', female: 'bg-pink-500' }; // khác / chưa rõ: xám
// Đổi thành true khi luồng n8n gửi thiệp đã chạy: lúc đó thông báo không còn nhắc "chưa gửi đi".
const INVITE_SENDER_READY = false;

const PERSON_KEYS = ['Fullname', 'Alt_name', 'Gender', 'Honorific', 'Phone', 'Email', 'Role', 'Position', 'Company', 'Note', 'Avatar_url'];
const TICKET_KEYS = ['Attendee_type', 'Guest_tier', 'Attend_gala', 'Gala_fee'];
const INLINE_KEYS = ['Fullname', 'Gender', 'Phone', 'Email', 'Role', 'Position', 'Company', 'Attendee_type', 'Guest_tier', 'Attend_gala', 'Gala_fee'];
const ALL_KEYS = [...PERSON_KEYS, ...TICKET_KEYS];

// Trạng thái thiệp: todo=Chưa gửi, queued=Chờ gửi, doing=Đang gửi, done=Đã gửi, error=Gửi lỗi, pending=Tạm giữ
const INVITE_LABEL = { todo: 'Chưa gửi', queued: 'Chờ gửi', doing: 'Đang gửi', done: 'Đã gửi', error: 'Gửi lỗi', pending: 'Tạm giữ' };
const INVITE_STYLE = {
  todo: 'bg-gray-100 text-gray-600',
  queued: 'bg-amber-100 text-amber-700',
  doing: 'bg-blue-100 text-blue-700',
  done: 'bg-green-100 text-green-700',
  error: 'bg-red-100 text-red-700',
  pending: 'bg-slate-200 text-slate-600'
};

// Luật xếp hàng thiệp: PHẢI khớp backend/src/modules/cms/event/invite.rules.js (server mới là nơi quyết định thật).
const INVITE_FROM = { queue: ['todo', 'error'], resend: ['done'], unqueue: ['queued'] };
const INVITE_WHY = {
  todo: 'chưa nằm trong hàng chờ', queued: 'đã trong hàng chờ', doing: 'đang gửi',
  done: 'đã gửi (dùng Gửi lại)', error: 'gửi lỗi trước đó', pending: 'đang tạm giữ'
};
const inviteVerdict = (action, r) => {
  const status = r.Invite_status || 'todo';
  if (!INVITE_FROM[action].includes(status)) return { ok: false, reason: INVITE_WHY[status] || 'không hợp lệ' };
  if (action !== 'unqueue' && !text(r.Email)) return { ok: false, reason: 'thiếu email' };
  return { ok: true };
};

function text(v) { return (v == null ? '' : String(v)).trim(); }
// Bỏ dấu tiếng Việt và chữ hoa để tìm kiếm gõ không dấu vẫn ra ("phuong trinh" tìm được "Phương Trinh")
const fold = (v) => String(v ?? '').normalize('NFD').replace(/[̀-ͯ]/g, '').replace(/đ/g, 'd').replace(/Đ/g, 'D').toLowerCase();
const norm = (k, v) => {
  if (k === 'Attend_gala') return !!v;
  if (k === 'Gala_fee') return Number(v) || 0;
  if (k === 'Attendee_type' || k === 'Gender') return v || '';
  if (k === 'Guest_tier') return v || DEFAULT_TIER;
  return text(v);
};
const toPayload = (k, v) => {
  if (k === 'Attend_gala') return !!v;
  if (k === 'Gala_fee') return Number(v) || 0;
  if (k === 'Attendee_type' || k === 'Gender') return v || null;
  if (k === 'Guest_tier') return v || DEFAULT_TIER;
  return text(v);
};
const draftFrom = (item) => Object.fromEntries(ALL_KEYS.map(k => [k, k === 'Attend_gala' ? !!item[k] : k === 'Guest_tier' ? (item[k] || DEFAULT_TIER) : (item[k] ?? '')]));

const fmtMoney = (n) => `${(n || 0).toLocaleString('vi-VN')}đ`;
const fmtTime = (iso) => {
  if (!iso) return '-';
  const d = new Date(iso);
  if (isNaN(d.getTime())) return '-';
  const p = (n) => String(n).padStart(2, '0');
  return `${p(d.getHours())}:${p(d.getMinutes())} ${p(d.getDate())}/${p(d.getMonth() + 1)}/${d.getFullYear()}`;
};
// Bản ngắn (không có năm) cho chỗ hẹp, vd dòng phụ trong cột Thiệp mời
const fmtTimeShort = (iso) => {
  const full = fmtTime(iso);
  return full === '-' ? full : full.slice(0, -5);
};

// none = không dự Gala; free = dự Gala, số tiền 0 (vd nhà tài trợ); paid / unpaid = có thu tiền
const payState = (r) => {
  if (!r.Attend_gala) return 'none';
  if (!r.Gala_fee) return 'free';
  return r.Paid_at ? 'paid' : 'unpaid';
};
// Thứ tự khi bấm tiêu đề cột Thiệp mời: đã gửi (mới nhất trước) → đang gửi → chờ gửi → lỗi → tạm giữ → chưa gửi
const INVITE_RANK = { done: 0, doing: 1, queued: 2, error: 3, pending: 4, todo: 5 };
const byInvite = (a, b) => (INVITE_RANK[a.Invite_status || 'todo'] ?? 6) - (INVITE_RANK[b.Invite_status || 'todo'] ?? 6)
  || (a.Invite_status === 'done' ? new Date(b.Invite_sent_at || 0) - new Date(a.Invite_sent_at || 0) : 0);
// Thứ tự khi bấm tiêu đề cột Thanh toán (null = giữ nguyên thứ tự máy chủ trả về: đăng ký mới nhất trước)
const PAY_RANK = {
  unpaid: { unpaid: 0, paid: 1, free: 2, none: 3 },
  paid: { paid: 0, unpaid: 1, free: 2, none: 3 }
};

const validate = (draft, keys) => {
  if (keys.includes('Fullname') && text(draft.Fullname).length < 2) return 'Họ tên phải từ 2 ký tự trở lên';
  if (keys.includes('Email') && text(draft.Email) && !/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(text(draft.Email))) return 'Email chưa hợp lệ';
  if (keys.includes('Avatar_url') && !/^https:\/\//.test(text(draft.Avatar_url))) return 'Link ảnh phải bắt đầu bằng https://';
  if (keys.includes('Honorific') && text(draft.Honorific).length > HONORIFIC_MAX) return `Danh xưng tự ghi tối đa ${HONORIFIC_MAX} ký tự`;
  if (keys.includes('Gala_fee')) {
    const fee = Number(draft.Gala_fee);
    if (!Number.isInteger(fee) || fee < 0 || fee > 99999999) return 'Số tiền Gala phải là số nguyên từ 0 trở lên (0 = không thu)';
  }
  return null;
};

// Cỡ chung cho nút / nhãn trạng thái ở các cột Thanh toán và Thiệp mời (cùng rộng, cùng cao)
const PILL = 'inline-flex items-center justify-center h-7 w-[6.5rem] rounded text-[12.5px] font-bold whitespace-nowrap';
// Dòng phụ (giờ, Bỏ chờ, Gửi lại) treo ngay dưới nhãn chính và KHÔNG tính vào chiều cao ô, nên đổi trạng thái
// (Thanh toán, Gửi thiệp...) không làm hàng đổi chiều cao; nhãn chính luôn nằm đúng giữa hàng.
const Extra = ({ children }) => (
  <div className="absolute left-0 right-0 top-full mt-0.5 flex items-center justify-center gap-2 text-[12px] leading-4 text-gray-400 whitespace-nowrap">{children}</div>
);
// Chiều cao cố định của mỗi hàng ở bảng (đủ chỗ cho nhãn chính và dòng phụ bên dưới)
const ROW_H = 'h-[84px]';

// ---------- khung chờ: cùng bảng, cùng cột, cùng chiều cao dòng (ROW_H) và cùng màu xen kẽ với dòng thật ----------
const zebraOf = (idx) => (idx % 2 === 0 ? 'bg-white' : 'bg-slate-200/70');
const SkeletonRow = ({ idx }) => (
  <tr className={`border-b border-gray-200 align-middle ${ROW_H} ${zebraOf(idx)}`} aria-hidden="true">
    <td className="py-2.5 px-2"><Bar className="mx-auto w-4 h-4" /></td>
    <td className="py-2.5 px-2">
      <div className="flex items-center gap-2.5">
        <Bar className="w-10 h-10 !rounded-full shrink-0" />
        <div className="min-w-0 flex-1 space-y-1.5"><Bar className="h-3.5 w-3/4" /><Bar className="h-3 w-1/2" /><Bar className="h-2.5 w-2/5" /></div>
      </div>
    </td>
    <td className="py-2.5 px-2"><div className="space-y-1.5"><Bar className="h-3.5 w-3/4" /><Bar className="h-3 w-full" /></div></td>
    <td className="py-2.5 px-2"><div className="space-y-1.5"><Bar className="h-3.5 w-2/3" /><Bar className="h-3 w-3/4" /><Bar className="h-3 w-1/2" /></div></td>
    <td className="py-2.5 px-2"><div className="flex items-center gap-2"><Bar className="h-7 w-16" /><Bar className="h-3.5 w-12" /></div></td>
    <td className="py-2.5 px-2"><Bar className="h-7 w-[6.5rem] mx-auto" /></td>
    <td className="py-2.5 px-2"><Bar className="h-7 w-[6.5rem] mx-auto" /></td>
    <td className="py-2.5 px-2"><div className="flex items-center justify-center gap-1"><Bar className="w-8 h-8" /><Bar className="w-8 h-8" /></div></td>
  </tr>
);
// Thẻ trên điện thoại: cao 249px = chiều cao thẻ thật thường gặp (đo ở màn 390px)
const SkeletonCard = ({ idx }) => (
  <div className={`border border-gray-200 rounded-lg p-3 h-[249px] ${zebraOf(idx)}`} aria-hidden="true">
    <div className="flex items-start gap-2">
      <Bar className="mt-1 w-4 h-4 shrink-0" />
      <Bar className="w-11 h-11 !rounded-full shrink-0" />
      <div className="min-w-0 flex-1 space-y-2"><Bar className="h-4 w-3/4" /><Bar className="h-3.5 w-1/2" /><Bar className="h-3 w-2/5" /><Bar className="h-3.5 w-full" /><Bar className="h-3.5 w-4/5" /></div>
    </div>
    <div className="mt-3 flex items-start justify-between gap-2">
      <div className="space-y-3"><Bar className="h-6 w-16" /><Bar className="h-7 w-[6.5rem]" /><Bar className="h-7 w-[6.5rem]" /></div>
      <Bar className="h-9 w-16" />
    </div>
  </div>
);

// Ô đang sửa trên dòng mà khác giá trị gốc: nền vàng, viền vàng (giống cửa sổ chi tiết) để biết ô nào đã đổi
const CHANGED_CLS = '!bg-amber-50 !border-amber-400';
const inputCls = 'w-full border border-gray-300 rounded px-2 py-1.5 text-sm outline-none focus:border-[#1e3a8a] focus:ring-1 focus:ring-blue-100 bg-white disabled:bg-gray-100 disabled:text-gray-400 disabled:cursor-not-allowed';
const selectCls = 'border border-gray-300 rounded px-2 h-8 text-[13px] bg-white';

export default function EventGuests() {
  const { id: eventId } = useParams();
  const canEditInfo = can('ticket.edit');
  const canPay = can('ticket.pay');
  const canInvite = can('ticket.invite');
  const canDelete = can('ticket.delete');

  const [eventTitle, setEventTitle] = useState('');
  const [registrations, setRegistrations] = useState([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [searchTerm, setSearchTerm] = useState('');
  const [typeFilter, setTypeFilter] = useState('all');
  const [tierFilter, setTierFilter] = useState('all');
  const [galaFilter, setGalaFilter] = useState('all');
  const [inviteFilter, setInviteFilter] = useState('all');
  const [paySort, setPaySort] = useState(null); // null | 'unpaid' | 'paid'
  const [inviteSort, setInviteSort] = useState(false); // true: thiệp gửi gần nhất lên trước

  const [editingId, setEditingId] = useState(null);
  // Chỉ dùng trên điện thoại (dưới md): số liệu + nút + bộ lọc mặc định thu gọn cho đỡ tốn chỗ, bấm "Bộ lọc" để mở
  const [panelOpen, setPanelOpen] = useState(false);
  const [draft, setDraft] = useState(null);
  const [modal, setModal] = useState(null); // { item, form, orig }
  const [avatarUnlocked, setAvatarUnlocked] = useState(false);
  const [saving, setSaving] = useState(false);
  const [selected, setSelected] = useState(() => new Set());
  const canAdd = can('ticket.add');
  const [addOpen, setAddOpen] = useState(false);
  const [avatarCheck, setAvatarCheck] = useState(null); // kết quả kiểm tra link ảnh đang sửa trong cửa sổ chi tiết
  const [bulk, setBulk] = useState(null); // 'pay' | 'unpay' | 'invite' | 'unqueue'
  const [actOpen, setActOpen] = useState(false); // menu "Hành động" cho các dòng đã chọn
  const actRef = useRef(null);
  useEffect(() => {
    if (!actOpen) return undefined;
    const onDown = (e) => { if (actRef.current && !actRef.current.contains(e.target)) setActOpen(false); };
    const onKey = (e) => { if (e.key === 'Escape') setActOpen(false); };
    document.addEventListener('mousedown', onDown);
    document.addEventListener('keydown', onKey);
    return () => { document.removeEventListener('mousedown', onDown); document.removeEventListener('keydown', onKey); };
  }, [actOpen]);
  const [viewImage, setViewImage] = useState(null); // { url, name }
  const [confirmBox, setConfirmBox] = useState(null); // { title, message, confirmLabel, tone, onConfirm }
  const { openMedia, isOpen: mediaOpen } = useMediaLibrary(); // chọn / tải ảnh chân dung từ Thư viện Media (lead, admin)
  const { showToast, track, clearLoading, toastNode } = useToast();

  // Khóa thao tác ghi: mọi lệnh ghi (lưu, thu tiền, thiệp, xóa) đi qua beginSave / endSave.
  // - savingRef khóa NGAY LẬP TỨC (state `saving` chỉ cập nhật sau lần vẽ lại nên hai cú bấm quá nhanh có thể lọt cả hai);
  // - `saving` khóa các nút trên màn hình;
  // - quá 0,3 giây mới hiện thông báo "Đang lưu…" (progress = true: thao tác tự báo tiến độ riêng, không hiện thông báo chung).
  const savingRef = useRef(false);
  const loadTimer = useRef(null);
  const beginSave = (label = 'Đang lưu…', progress = false) => {
    if (savingRef.current) return false;
    savingRef.current = true;
    setSaving(true);
    if (!progress) loadTimer.current = setTimeout(() => showToast(label, 'loading'), LOADING_DELAY_MS);
    return true;
  };
  const endSave = () => {
    clearTimeout(loadTimer.current);
    clearLoading();
    savingRef.current = false;
    setSaving(false);
  };
  useEffect(() => () => clearTimeout(loadTimer.current), []);
  // Báo lỗi thao tác: "<việc không làm được>: <lý do máy chủ trả về>"
  const fail = (what, res) => showToast(`${what}: ${res?.error || 'lỗi không rõ'}`, 'error');

  // Link thiệp mời: bấm nhãn "Đã gửi" ở cột Thiệp mời để mở khung nhỏ liệt kê link (mở tab mới / chép link)
  const [linkPop, setLinkPop] = useState(null); // { ticketId, x, top, bottom }
  const openLinkPop = (e, item) => {
    const r = e.currentTarget.getBoundingClientRect();
    setLinkPop(p => (p && p.ticketId === item.Ticket_id ? null : { ticketId: item.Ticket_id, x: r.left + r.width / 2, top: r.top, bottom: r.bottom }));
  };
  useEffect(() => {
    if (!linkPop) return undefined;
    const close = () => setLinkPop(null);
    const onDown = (e) => { if (!e.target.closest?.('[data-link-pop]')) close(); };
    const onKey = (e) => { if (e.key === 'Escape') close(); };
    document.addEventListener('mousedown', onDown);
    document.addEventListener('keydown', onKey);
    window.addEventListener('resize', close);
    window.addEventListener('scroll', close, true);
    return () => {
      document.removeEventListener('mousedown', onDown);
      document.removeEventListener('keydown', onKey);
      window.removeEventListener('resize', close);
      window.removeEventListener('scroll', close, true);
    };
  }, [linkPop]);
  const onLinkCopied = (l, ok) => {
    if (ok) { showToast(`Đã chép ${l.label}`, 'success'); setLinkPop(null); }
    else showToast('Không chép được tự động. Hãy mở link rồi sao chép thủ công.', 'error');
  };

  // Link ảnh đang sửa trong cửa sổ chi tiết: kiểm tra ảnh có tải/hiển thị được không (chờ 500ms sau lần gõ cuối)
  const modalLink = modal ? String(modal.form.Avatar_url || '').trim() : '';
  const modalOrigLink = modal ? String(modal.orig.Avatar_url || '').trim() : '';
  const modalOpen = !!modal;
  useEffect(() => {
    if (!modalOpen || !modalLink || modalLink === modalOrigLink) {
      // eslint-disable-next-line react-hooks/set-state-in-effect
      setAvatarCheck(null);
      return undefined;
    }
    let alive = true;
    setAvatarCheck({ url: modalLink, status: 'checking' });
    const t = setTimeout(async () => {
      const r = await checkImageUrl(modalLink);
      if (alive) setAvatarCheck({ url: modalLink, status: r.ok ? 'ok' : 'bad', ...r });
    }, 500);
    return () => { alive = false; clearTimeout(t); };
  }, [modalOpen, modalLink, modalOrigLink]);

  // Esc đóng ảnh phóng to
  useEffect(() => {
    if (!viewImage) return undefined;
    const onKey = (e) => { if (e.key === 'Escape') setViewImage(null); };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [viewImage]);

  const fetchList = async (silent = false) => {
    if (!eventId) return;
    if (!silent) { setLoading(true); setError(''); }
    try {
      const res = await apiService.get(`${ENDPOINTS.GET_TICKET}?Event_id=${eventId}`);
      if (res?.success) setRegistrations((res.data || []).filter(r => r && r.Ticket_id));
      else if (!silent) setError(res?.error || 'Không thể tải danh sách.');
    } catch {
      if (!silent) setError('Không kết nối được máy chủ. Vui lòng thử lại.');
    } finally {
      if (!silent) setLoading(false);
    }
  };

  // Nút "Tải lại": icon xoay ít nhất 0,7 giây để người dùng thấy là đã bấm (tải nhanh quá thì icon chưa kịp xoay)
  const [spinning, setSpinning] = useState(false);
  const reloadClick = async () => {
    setSpinning(true);
    await Promise.all([fetchList(false), new Promise(r => setTimeout(r, 700))]);
    setSpinning(false);
  };

  // Tải danh sách khi mở trang (cùng kiểu với các trang khác của app)
  // eslint-disable-next-line react-hooks/set-state-in-effect, react-hooks/exhaustive-deps
  useEffect(() => { fetchList(false); }, [eventId]);

  // Tên sự kiện hiện ở đầu trang (không lấy được thì hiện mã sự kiện)
  useEffect(() => {
    let alive = true;
    (async () => {
      try {
        const res = await apiService.get(`${ENDPOINTS.GET_EVENT}?page=1&limit=100&status=all`);
        const ev = res?.success && Array.isArray(res.data) ? res.data.find(e => e.Event_id === eventId) : null;
        if (alive && ev?.Title) setEventTitle(ev.Title);
      } catch { /* giữ mã sự kiện */ }
    })();
    return () => { alive = false; };
  }, [eventId]);

  // Tự tải lại nền mỗi 30 giây để thấy thay đổi của người khác; tạm dừng khi đang sửa/lưu để không giật màn hình
  const busy = !!editingId || !!modal || saving || !!bulk || !!confirmBox;
  useEffect(() => {
    if (!eventId || busy) return undefined;
    const t = setInterval(() => fetchList(true), 30000);
    return () => clearInterval(t);
  }, [eventId, busy]); // eslint-disable-line react-hooks/exhaustive-deps

  const applyUpdate = (ticketId, data) =>
    setRegistrations(prev => prev.map(r => (r.Ticket_id === ticketId ? { ...r, ...data } : r)));

  // ---------- thống kê ----------
  const stats = useMemo(() => {
    const gala = registrations.filter(r => r.Attend_gala);
    const payable = gala.filter(r => r.Gala_fee > 0);
    const paid = payable.filter(r => r.Paid_at);
    const expected = payable.reduce((s, r) => s + r.Gala_fee, 0);
    const collected = paid.reduce((s, r) => s + r.Gala_fee, 0);
    return {
      total: registrations.length,
      gala: gala.length,
      free: gala.length - payable.length,
      paidCount: paid.length,
      payableCount: payable.length,
      collected,
      remaining: expected - collected
    };
  }, [registrations]);

  // ---------- lọc, sắp xếp ----------
  const filtered = useMemo(() => {
    const q = fold(searchTerm.trim());
    return registrations.filter(r => {
      if (typeFilter !== 'all' && r.Attendee_type !== typeFilter) return false;
      if (tierFilter !== 'all' && (r.Guest_tier || DEFAULT_TIER) !== tierFilter) return false;
      const s = payState(r);
      if (galaFilter === 'gala' && !r.Attend_gala) return false;
      if (galaFilter === 'nogala' && r.Attend_gala) return false;
      if (galaFilter === 'unpaid' && s !== 'unpaid') return false;
      if (galaFilter === 'paid' && s !== 'paid') return false;
      if (galaFilter === 'free' && s !== 'free') return false;
      if (inviteFilter !== 'all' && (r.Invite_status || 'todo') !== inviteFilter) return false;
      if (!q) return true;
      const digits = q.replace(/\D/g, '');
      return [r.Fullname, r.Alt_name, r.Ticket_id, r.Email, r.Company, r.Role, r.Position]
        .some(v => v && fold(v).includes(q))
        || (digits.length >= 3 && r.Phone && r.Phone.includes(digits));
    });
  }, [registrations, searchTerm, typeFilter, tierFilter, galaFilter, inviteFilter]);

  // Array.sort ổn định: cùng nhóm thì giữ nguyên thứ tự gốc
  const sorted = useMemo(() => {
    if (inviteSort) return [...filtered].sort(byInvite);
    if (!paySort) return filtered;
    const rank = PAY_RANK[paySort];
    return [...filtered].sort((a, b) => rank[payState(a)] - rank[payState(b)]);
  }, [filtered, paySort, inviteSort]);

  // Mỗi lúc chỉ xếp theo một cột
  const cyclePaySort = () => { setInviteSort(false); setPaySort(s => (s === null ? 'unpaid' : s === 'unpaid' ? 'paid' : null)); };
  const toggleInviteSort = () => { setPaySort(null); setInviteSort(v => !v); };
  const paySortHint = paySort === null
    ? 'Bấm để xếp: chưa thanh toán lên trước'
    : paySort === 'unpaid' ? 'Đang xếp: chưa thanh toán trước. Bấm để xếp đã thanh toán trước' : 'Đang xếp: đã thanh toán trước. Bấm để về thứ tự gốc';

  // ---------- lưu thay đổi (dùng chung cho sửa trên dòng và cửa sổ chi tiết) ----------
  // Chỉ gửi trường đã đổi so với bản mới nhất của dòng, để không đè lên thay đổi người khác vừa lưu.
  const saveChanges = async (item, form, keys) => {
    const changed = keys.filter(k => norm(k, form[k]) !== norm(k, item[k]));
    if (changed.length === 0) return true;
    const err = validate(form, changed);
    if (err) { showToast(err, 'error'); return false; }

    if (!beginSave('Đang lưu thông tin…')) return false;
    try {
      const personKeys = changed.filter(k => PERSON_KEYS.includes(k));
      const ticketKeys = changed.filter(k => TICKET_KEYS.includes(k));

      if (personKeys.length > 0) {
        const body = { Ticket_id: item.Ticket_id };
        personKeys.forEach(k => { body[k] = toPayload(k, form[k]); });
        let res = await apiService.post(ENDPOINTS.UPDATE_PARTICIPANT, body);
        if (!res?.success && res?.code === 'PHONE_DUPLICATE') {
          if (!window.confirm(`${res.error}\n\nVẫn lưu số điện thoại này?`)) return false;
          res = await apiService.post(ENDPOINTS.UPDATE_PARTICIPANT, { ...body, Confirm_duplicate: true });
        }
        if (!res?.success) { fail('Không lưu được thông tin người đăng ký', res); return false; }
        applyUpdate(item.Ticket_id, res.data);
      }

      if (ticketKeys.length > 0) {
        const body = { Ticket_id: item.Ticket_id };
        ticketKeys.forEach(k => { body[k] = toPayload(k, form[k]); });
        const res = await apiService.post(ENDPOINTS.UPDATE_TICKET_INFO, body);
        if (!res?.success) { fail('Không lưu được thông tin vé', res); return false; }
        applyUpdate(item.Ticket_id, res.data);
      }
      return true;
    } catch {
      showToast('Không kết nối được máy chủ. Vui lòng thử lại.', 'error');
      return false;
    } finally {
      endSave();
    }
  };

  // ---------- sửa trên dòng ----------
  const changedKeysOf = (item, form, keys) => keys.filter(k => norm(k, form[k]) !== norm(k, item[k]));

  const startEdit = (item) => {
    setEditingId(item.Ticket_id);
    setDraft(draftFrom(item));
  };
  const cancelEdit = () => { setEditingId(null); setDraft(null); };
  const saveEdit = async (item) => {
    if (await saveChanges(item, draft, INLINE_KEYS)) { cancelEdit(); showToast(`Đã lưu thông tin: ${draft.Fullname || item.Fullname}`, 'success'); }
  };

  // đổi tư cách / tick Dự Gala thì gợi ý số tiền mặc định (vẫn sửa được)
  const patchDraft = (setter, patch) => setter(prev => {
    const next = { ...prev, ...patch };
    if (next.Gender) next.Honorific = ''; // đã chọn Anh/Chị thì bỏ danh xưng tự ghi
    const feeIsDefaultOrZero = (t) => !Number(prev.Gala_fee) || Number(prev.Gala_fee) === GALA_FEE_DEFAULT[t];
    if (next.Attend_gala && GALA_FEE_DEFAULT[next.Attendee_type] !== undefined) {
      const turnedOn = !prev.Attend_gala && next.Attend_gala;
      const typeChanged = prev.Attendee_type !== next.Attendee_type;
      if ((turnedOn && !Number(prev.Gala_fee)) || (typeChanged && feeIsDefaultOrZero(prev.Attendee_type))) {
        next.Gala_fee = GALA_FEE_DEFAULT[next.Attendee_type];
      }
    }
    return next;
  });

  // ---------- thu tiền ----------
  const setPaid = async (item, paid, withUndo = false) => {
    if (!beginSave('Đang cập nhật thanh toán…')) return false;
    try {
      const res = await apiService.post(ENDPOINTS.UPDATE_TICKET_INFO, { Ticket_id: item.Ticket_id, Paid: paid });
      if (!res?.success) { fail('Không cập nhật được thanh toán', res); return false; }
      applyUpdate(item.Ticket_id, res.data);
      if (paid && withUndo) {
        showToast(`Đã xác nhận thanh toán: ${item.Fullname}`, 'success', async () => { if (await setPaid(item, false)) showToast(`Đã hoàn tác thanh toán: ${item.Fullname}`, 'default'); });
      } else {
        showToast(paid ? `Đã xác nhận thanh toán: ${item.Fullname}` : `Đã chuyển về chưa thanh toán: ${item.Fullname}`, 'success');
      }
      return true;
    } catch {
      showToast('Không kết nối được máy chủ. Vui lòng thử lại.', 'error');
      return false;
    } finally {
      endSave();
    }
  };
  const askUnpay = (item) => setConfirmBox({
    title: 'Xác nhận chưa thanh toán',
    message: `Chuyển ${item.Fullname} về "chưa thanh toán"? Khoản đã thu ghi nhận trước đó sẽ bị bỏ.`,
    confirmLabel: 'Xác nhận chưa thanh toán',
    tone: 'danger',
    onConfirm: () => setPaid(item, false)
  });

  // ---------- xóa đăng ký (chỉ tài khoản có quyền ticket.delete) ----------
  const runDelete = async (items) => {
    const ids = items.map(i => i.Ticket_id);
    if (!beginSave('Đang xóa…')) return;
    try {
      const res = await apiService.post(ENDPOINTS.DELETE_TICKETS, { Event_id: eventId, Ticket_ids: ids });
      if (!res?.success) { fail('Không xóa được', res); return; }
      const gone = new Set(res.data?.deleted || []);
      setRegistrations(prev => prev.filter(r => !gone.has(r.Ticket_id)));
      setSelected(prev => { const next = new Set(prev); gone.forEach(t => next.delete(t)); return next; });
      showToast(`Đã xóa ${gone.size} đăng ký`, 'success');
    } catch {
      showToast('Không kết nối được máy chủ. Vui lòng thử lại.', 'error');
    } finally {
      endSave();
    }
  };
  const askDelete = (items) => {
    const paid = items.filter(i => i.Paid_at && i.Gala_fee > 0).length;
    const who = items.length === 1 ? items[0].Fullname : `${items.length} đăng ký đã chọn`;
    setConfirmBox({
      title: 'Xóa đăng ký',
      message: `Xóa ${who} khỏi danh sách? Việc này không hoàn tác được${paid > 0 ? `, và ${paid} người trong số này đã được ghi nhận thu tiền Gala (số liệu thu sẽ mất theo)` : ''}.`,
      confirmLabel: 'Xóa vĩnh viễn',
      tone: 'danger',
      onConfirm: () => runDelete(items)
    });
  };

  // ---------- thiệp mời: xếp hàng / bỏ chờ / gửi lại ----------
  // Chưa gửi thiệp đi: chỉ đổi trạng thái; luồng n8n sau này lấy các vé "Chờ gửi" từng người một.
  const runInvite = async (action, ids) => {
    if (!beginSave('Đang cập nhật thiệp mời…')) return null;
    try {
      const res = await apiService.post(ENDPOINTS.INVITE_QUEUE, { Ticket_ids: ids, action });
      if (!res?.success) { fail('Không cập nhật được thiệp mời', res); return null; }
      const { changed = [], skipped = [] } = res.data || {};
      changed.forEach(c => applyUpdate(c.Ticket_id, { Invite_status: c.Invite_status }));
      return { changed, skipped };
    } catch {
      showToast('Không kết nối được máy chủ. Vui lòng thử lại.', 'error');
      return null;
    } finally {
      endSave();
    }
  };

  const summarizeSkipped = (skipped) => {
    const by = {};
    skipped.forEach(s => { by[s.reason] = (by[s.reason] || 0) + 1; });
    return Object.entries(by).map(([k, v]) => `${v} ${k}`).join(', ');
  };

  const queueOne = async (item) => {
    const r = await runInvite('queue', [item.Ticket_id]);
    if (!r) return;
    if (r.changed.length === 0) { showToast(`Không xếp được: ${summarizeSkipped(r.skipped) || 'không rõ lý do'}`, 'error', null, 5000); return; }
    showToast(`Đã đưa vào hàng chờ gửi: ${item.Fullname}${INVITE_SENDER_READY ? '' : ' (luồng gửi tự động chưa bật nên thiệp chưa đi)'}`, 'success', null, 5000);
  };
  const unqueueOne = async (item) => {
    const r = await runInvite('unqueue', [item.Ticket_id]);
    if (r) showToast(r.changed.length ? `Đã bỏ khỏi hàng chờ gửi: ${item.Fullname}` : `Không bỏ được khỏi hàng chờ: ${summarizeSkipped(r.skipped)}`, r.changed.length ? 'success' : 'error');
  };
  const resendOne = async (item) => {
    const when = item.Invite_sent_at ? fmtTime(item.Invite_sent_at) : 'trước đó';
    if (!window.confirm(`Thiệp của ${item.Fullname} đã gửi lúc ${when} tới ${item.Email || '(không rõ email)'}.\n\nĐưa vào hàng chờ để gửi lại?`)) return;
    const r = await runInvite('resend', [item.Ticket_id]);
    if (r) showToast(r.changed.length ? `Đã đưa vào hàng chờ gửi lại: ${item.Fullname}` : `Không gửi lại được: ${summarizeSkipped(r.skipped)}`, r.changed.length ? 'success' : 'error', null, 5000);
  };

  // ---------- chọn nhiều ----------
  const toggleSelect = (tid) => setSelected(prev => {
    const next = new Set(prev);
    if (next.has(tid)) next.delete(tid); else next.add(tid);
    return next;
  });
  const allFilteredSelected = sorted.length > 0 && sorted.every(r => selected.has(r.Ticket_id));
  const toggleSelectAll = () => setSelected(prev => {
    const next = new Set(prev);
    if (allFilteredSelected) sorted.forEach(r => next.delete(r.Ticket_id));
    else sorted.forEach(r => next.add(r.Ticket_id));
    return next;
  });

  const bulkItems = registrations.filter(r => selected.has(r.Ticket_id));
  const payEligible = bulkItems.filter(r => payState(r) === 'unpaid');
  const payTotal = payEligible.reduce((s, r) => s + r.Gala_fee, 0);
  const unpayEligible = bulkItems.filter(r => payState(r) === 'paid');
  const unpayTotal = unpayEligible.reduce((s, r) => s + r.Gala_fee, 0);
  const inviteAction = bulk === 'unqueue' ? 'unqueue' : 'queue';
  const inviteChecks = bulkItems.map(r => ({ r, v: inviteVerdict(inviteAction, r) }));
  const inviteEligible = inviteChecks.filter(x => x.v.ok).map(x => x.r);
  const inviteSkipped = inviteChecks.filter(x => !x.v.ok).map(x => ({ Ticket_id: x.r.Ticket_id, reason: x.v.reason }));

  // Xử lý hàng loạt từng người một, báo tiến độ "3/10". Mạng treo (TIMEOUT) thì dừng, phần còn lại tính là chưa làm.
  const runBulkPay = async (list, paid) => {
    if (!beginSave('', true)) return;
    const total = list.length;
    let ok = 0;
    let failed = 0;
    for (let i = 0; i < total; i += 1) {
      const item = list[i];
      showToast(`${paid ? 'Đang xác nhận thanh toán' : 'Đang hủy thanh toán'} ${i + 1}/${total}…`, 'loading');
      try {
        const res = await apiService.post(ENDPOINTS.UPDATE_TICKET_INFO, { Ticket_id: item.Ticket_id, Paid: paid });
        if (res?.success) { applyUpdate(item.Ticket_id, res.data); ok += 1; } else failed += 1;
        if (res?.code === 'TIMEOUT') { failed += total - i - 1; break; }
      } catch { failed += 1; }
    }
    endSave();
    setBulk(null);
    setSelected(new Set());
    const what = paid ? 'xác nhận thanh toán' : 'chuyển về chưa thanh toán';
    showToast(failed ? `Đã ${what} ${ok}/${total} người, ${failed} người chưa làm được. Hãy kiểm tra lại danh sách.` : `Đã ${what} ${ok} người`, failed ? 'error' : 'success', null, 6000);
  };
  const runBulkPaid = () => runBulkPay(payEligible, true);
  const runBulkUnpaid = () => runBulkPay(unpayEligible, false);

  const runBulkInvite = async () => {
    const r = await runInvite(inviteAction, inviteEligible.map(x => x.Ticket_id));
    setBulk(null);
    if (!r) return;
    setSelected(new Set());
    const verb = inviteAction === 'queue' ? 'đưa vào hàng chờ gửi' : 'bỏ khỏi hàng chờ';
    const extra = inviteAction === 'queue' && !INVITE_SENDER_READY ? ' (luồng gửi tự động chưa bật nên thiệp chưa đi)' : '';
    const skip = r.skipped.length ? `; bỏ qua ${r.skipped.length}: ${summarizeSkipped(r.skipped)}` : '';
    showToast(`Đã ${verb} ${r.changed.length} thiệp${skip}${extra}`, r.changed.length ? 'success' : 'error', null, 7000);
  };

  // ---------- hiển thị từng phần ----------
  // Thanh toán: một nút duy nhất. Chưa thanh toán = nút đỏ "Thanh toán"; đã thanh toán = nút xanh "Đã thanh toán"
  // (bấm lại sẽ hỏi xác nhận chưa thanh toán). inline = giờ thanh toán nằm cùng hàng với nút (cửa sổ chi tiết, để không nhảy).
  // Mọi nút và nhãn trạng thái ở cột Thanh toán / Thiệp mời dùng chung một cỡ (PILL) và căn giữa cho cân.
  const PayCell = ({ item, inline = false }) => {
    const s = payState(item);
    if (s === 'none') return <span className={`${PILL} !font-normal text-gray-400`}>Không dự Gala</span>;
    if (s === 'free') return <span className={`${PILL} bg-purple-100 text-purple-700`}>Không thu</span>;
    if (s === 'paid') {
      return (
        <div className={inline ? 'flex flex-row items-center gap-3' : 'relative flex justify-center'}>
          {canPay ? (
            <button type="button" onClick={() => askUnpay(item)} disabled={saving} title="Bấm để chuyển về chưa thanh toán" className={`${PILL} bg-green-600 text-white hover:bg-green-700 active:scale-95 disabled:opacity-40`}>Đã thanh toán</button>
          ) : (
            <span className={`${PILL} bg-green-100 text-green-700`}>Đã thanh toán</span>
          )}
          {inline
            ? <span className="text-[12px] leading-4 text-gray-400 whitespace-nowrap">{fmtTime(item.Paid_at)}</span>
            : <Extra>{fmtTime(item.Paid_at)}</Extra>}
        </div>
      );
    }
    return canPay ? (
      <button type="button" onClick={() => setPaid(item, true, true)} disabled={saving} className={`${PILL} bg-red-600 text-white hover:bg-red-700 active:scale-95 disabled:opacity-40`}>Thanh toán</button>
    ) : (
      <span className={`${PILL} bg-red-100 text-red-700`}>Chưa thanh toán</span>
    );
  };

  // Thiệp mời: chưa gửi thì chỉ hiện nút "Gửi thiệp" (không hiện nhãn); bấm thì thành "Chờ gửi" (vàng);
  // khi luồng gửi chạy xong thì thành "Đã gửi" (xanh lá).
  const InviteCell = ({ item }) => {
    const st = item.Invite_status || 'todo';
    const noEmail = !text(item.Email);
    const showBadge = !(st === 'todo' && canInvite);
    const link = 'underline hover:text-[#1e3a8a] disabled:opacity-40 disabled:no-underline';
    const hasLinks = parseInviteLinks(item.Invite_links).length > 0;
    return (
      <div className="relative flex justify-center">
        {showBadge && (hasLinks
          ? (
            <button type="button" onClick={(e) => openLinkPop(e, item)} data-link-pop title="Bấm để xem link thiệp" className={`${PILL} gap-1 ${INVITE_STYLE[st] || INVITE_STYLE.todo} hover:brightness-95 active:scale-95`}>
              {INVITE_LABEL[st] || st} <i className="ph ph-link-simple"></i>
            </button>
          )
          : <span className={`${PILL} ${INVITE_STYLE[st] || INVITE_STYLE.todo}`}>{INVITE_LABEL[st] || st}</span>)}
        {canInvite && st === 'todo' && (
          noEmail
            ? <span className={`${PILL} !font-normal text-red-500`}>Thiếu email</span>
            : (
              <button type="button" onClick={() => queueOne(item)} disabled={saving} className={`${PILL} bg-[#1e3a8a] text-white hover:bg-[#172554] active:scale-95 disabled:opacity-40`}>Gửi thiệp</button>
            )
        )}
        {canInvite && st === 'error' && (
          <Extra><button type="button" onClick={() => queueOne(item)} disabled={saving || noEmail} title={noEmail ? 'Thiếu email' : undefined} className={link}>{noEmail ? 'Thiếu email' : 'Gửi lại'}</button></Extra>
        )}
        {canInvite && st === 'queued' && (
          <Extra><button type="button" onClick={() => unqueueOne(item)} disabled={saving} className="underline hover:text-red-600 disabled:opacity-40">Bỏ chờ</button></Extra>
        )}
        {st === 'done' && (item.Invite_sent_at || canInvite) && (
          <Extra>
            {item.Invite_sent_at && <span>{fmtTimeShort(item.Invite_sent_at)}</span>}
            {canInvite && <button type="button" onClick={() => resendOne(item)} disabled={saving} className={link}>Gửi lại</button>}
          </Extra>
        )}
      </div>
    );
  };

  // Ảnh đại diện: bấm để xem lớn; chấm màu ở góc theo giới tính (nam xanh dương, nữ hồng, khác xám)
  const Avatar = ({ item, size }) => {
    const has = !!item.Avatar_url;
    return (
      <span className={`relative inline-block shrink-0 ${size}`} title={item.Honorific || GENDER_TITLE[item.Gender] || 'Khác'}>
        <img
          src={item.Avatar_url || avatarFallback(item.Fullname, 'ff0000')}
          alt=""
          title={has ? 'Bấm để xem ảnh lớn' : undefined}
          onClick={has ? () => setViewImage({ url: item.Avatar_url, name: item.Fullname }) : undefined}
          className={`w-full h-full rounded-full object-cover border border-gray-200 ${has ? 'cursor-zoom-in hover:ring-2 hover:ring-[#1e3a8a]/40' : ''}`}
          onError={(e) => { e.target.onerror = null; e.target.src = avatarFallback(item.Fullname, 'ff0000'); }}
        />
        <span className={`absolute bottom-0 right-0 w-3 h-3 rounded-full ring-2 ring-white ${GENDER_DOT[item.Gender] || 'bg-gray-400'}`}></span>
        <TierStar tier={item.Guest_tier} />
      </span>
    );
  };

  const line = (v, cls = '') => (v ? <div className={`truncate ${cls}`} title={v}>{v}</div> : null);

  // Ô số tiền Gala: mờ khi chưa tick Dự Gala, nhập được cả 0, tự thêm dấu ngăn cách hàng nghìn
  const feeInput = (value, disabled, onChange, extra = '', changed = false) => (
    <input
      className={`${inputCls} font-mono ${changed ? CHANGED_CLS : ''} ${extra}`}
      inputMode="numeric"
      value={fmtFeeInput(value)}
      disabled={disabled}
      onChange={e => onChange(parseFeeInput(e.target.value))}
      placeholder="Số tiền (0 = không thu)"
      aria-label="Số tiền Gala"
    />
  );

  const renderRow = (item, idx) => {
    const editing = editingId === item.Ticket_id;
    const dimmed = !!editingId && !editing;
    const checked = selected.has(item.Ticket_id);
    const dirty = editing && changedKeysOf(item, draft, INLINE_KEYS).length > 0;
    const set = (patch) => patchDraft(setDraft, patch);
    const ch = (k) => editing && norm(k, draft[k]) !== norm(k, item[k]);
    const ic = (k, extra = '') => `${inputCls} ${ch(k) ? CHANGED_CLS : ''} ${extra}`;
    const noInfo = !canEditInfo;
    const noTicket = !canPay;
    const zebra = idx % 2 === 0 ? 'bg-white' : 'bg-slate-200/70';

    return (
      <tr
        key={item.Ticket_id}
        className={`border-b border-gray-200 align-middle transition-opacity ${ROW_H} ${editing ? 'bg-blue-100/70 shadow-[inset_3px_0_0_#1e3a8a]' : `${zebra} hover:bg-sky-100`} ${dimmed ? 'opacity-35 pointer-events-none select-none' : ''}`}
      >
        <td className="py-2.5 px-2 text-center">
          <input type="checkbox" className="block mx-auto w-4 h-4" checked={checked} onChange={() => toggleSelect(item.Ticket_id)} aria-label={`Chọn ${item.Fullname}`} />
        </td>

        <td className="py-2.5 px-2">
          <div className="flex items-center gap-2.5">
            <Avatar item={item} size="w-10 h-10" />
            <div className="min-w-0 flex-1">
              {editing ? (
                <div className="flex gap-1">
                  <select className={ic('Gender', '!w-[4.5rem] shrink-0')} value={draft.Gender || ''} disabled={noInfo} onChange={e => set({ Gender: e.target.value })} aria-label="Xưng hô">
                    <option value="">Khác</option>
                    <option value="male">Anh</option>
                    <option value="female">Chị</option>
                  </select>
                  <input className={ic('Fullname')} value={draft.Fullname} disabled={noInfo} onChange={e => set({ Fullname: e.target.value })} aria-label="Họ tên" />
                </div>
              ) : (
                <div className="font-bold text-sm text-gray-800 leading-snug break-words">{item.Fullname || '-'}</div>
              )}
              <div className="mt-0.5 font-mono text-[12.5px] text-[#1e3a8a] break-all">{item.Ticket_id}</div>
              <div className="text-[12px] text-gray-400">Đăng ký {fmtTime(item.Registered_at)}</div>
            </div>
          </div>
        </td>

        <td className="py-2.5 px-2 text-sm text-gray-700">
          {editing ? (
            <div className="flex flex-col gap-1">
              <input className={ic('Phone')} value={draft.Phone} disabled={noInfo} onChange={e => set({ Phone: e.target.value })} placeholder="SĐT" aria-label="Số điện thoại" />
              <input className={ic('Email')} value={draft.Email} disabled={noInfo} onChange={e => set({ Email: e.target.value })} placeholder="Email" aria-label="Email" />
            </div>
          ) : (
            <>
              {item.Phone ? <a href={`tel:${item.Phone}`} className="font-mono text-[#1e3a8a] font-semibold">{item.Phone}</a> : <span className="text-gray-300">-</span>}
              {line(item.Email, 'text-[13px] text-gray-500')}
            </>
          )}
        </td>

        <td className="py-2.5 px-2 text-sm text-gray-700">
          {editing ? (
            <div className="flex flex-col gap-1">
              <input className={ic('Role')} value={draft.Role} disabled={noInfo} onChange={e => set({ Role: e.target.value })} placeholder="Chức danh hiệp hội" aria-label="Chức danh hiệp hội" />
              <input className={ic('Position')} value={draft.Position} disabled={noInfo} onChange={e => set({ Position: e.target.value })} placeholder="Chức vụ" aria-label="Chức vụ" />
              <input className={ic('Company')} value={draft.Company} disabled={noInfo} onChange={e => set({ Company: e.target.value })} placeholder="Công ty / đơn vị" aria-label="Công ty hoặc đơn vị" />
            </div>
          ) : (
            <>
              {line(item.Role, 'font-semibold text-gray-800')}
              {line(item.Position)}
              {line(item.Company, 'text-gray-500')}
              {!item.Role && !item.Position && !item.Company && <span className="text-gray-300">-</span>}
            </>
          )}
        </td>

        <td className="py-2.5 px-2 text-sm text-gray-700">
          {editing ? (
            <div className="flex flex-col gap-1">
              <select className={ic('Attendee_type')} value={draft.Attendee_type || ''} disabled={noTicket} onChange={e => set({ Attendee_type: e.target.value })} aria-label="Tư cách">
                <option value="">Chưa rõ</option>
                <option value="member">Hội viên</option>
                <option value="guest">Khách</option>
              </select>
              <select className={ic('Guest_tier')} value={draft.Guest_tier || DEFAULT_TIER} disabled={noTicket} onChange={e => set({ Guest_tier: e.target.value })} aria-label="Hạng khách">
                {TIERS.map(t => <option key={t.value} value={t.value}>{t.label}</option>)}
                {!TIERS.some(t => t.value === draft.Guest_tier) && draft.Guest_tier && <option value={draft.Guest_tier}>{tierLabel(draft.Guest_tier)}</option>}
              </select>
              <div className="flex items-center gap-1.5">
                <label className={`flex items-center gap-1 text-[13px] font-semibold shrink-0 rounded px-1 ${ch('Attend_gala') ? 'bg-amber-100 ring-1 ring-amber-400' : ''}`}>
                  <input type="checkbox" className="w-4 h-4" checked={!!draft.Attend_gala} disabled={noTicket} onChange={e => set({ Attend_gala: e.target.checked })} /> Gala
                </label>
                {feeInput(draft.Gala_fee, noTicket || !draft.Attend_gala, v => set({ Gala_fee: v }), 'min-w-0', ch('Gala_fee'))}
              </div>
            </div>
          ) : (
            <div className="flex flex-wrap items-center gap-x-2 gap-y-0.5 min-h-[2rem]">
              {item.Attendee_type
                ? <span className={`inline-flex items-center h-7 px-3 rounded text-[12.5px] font-bold ${item.Attendee_type === 'member' ? 'bg-blue-50 text-[#1e3a8a]' : 'bg-gray-200 text-gray-600'}`}>{TYPE_LABEL[item.Attendee_type]}</span>
                : <span className="inline-flex items-center h-7 text-gray-300">-</span>}
              {isSpecialTier(item.Guest_tier) && <span className={`inline-flex items-center h-7 px-3 rounded text-[12.5px] font-bold ${tierBadgeClass(item.Guest_tier)}`}>{tierLabel(item.Guest_tier)}</span>}
              {item.Attend_gala && <span className="font-mono text-[13px] text-gray-600 whitespace-nowrap">{fmtMoney(item.Gala_fee)}</span>}
            </div>
          )}
        </td>

        <td className="py-2.5 px-2 text-center"><PayCell item={item} /></td>
        <td className="py-2.5 px-2 text-center"><InviteCell item={item} /></td>

        <td className="py-2.5 px-2">
          {editing ? (
            <div className="flex flex-col gap-1">
              <button type="button" onClick={() => saveEdit(item)} disabled={saving || !dirty} className="px-2 py-1.5 rounded bg-[#1e3a8a] text-white text-[13px] font-bold hover:bg-[#172554] disabled:opacity-40">Lưu</button>
              <button type="button" onClick={cancelEdit} disabled={saving} className="px-2 py-1.5 rounded border border-gray-300 text-gray-600 text-[13px] font-bold hover:bg-gray-100 bg-white">Hủy</button>
            </div>
          ) : (
            <div className="flex items-center justify-center gap-1">
              {(canEditInfo || canPay) && (
                <button type="button" onClick={() => startEdit(item)} title="Sửa ngay trên dòng" aria-label={`Sửa ${item.Fullname}`} className="w-8 h-8 flex items-center justify-center rounded border border-gray-300 bg-white text-gray-600 hover:border-[#1e3a8a] hover:text-[#1e3a8a]">
                  <i className="ph ph-pencil-simple text-base"></i>
                </button>
              )}
              <button type="button" onClick={() => openModal(item)} title="Chi tiết" aria-label={`Chi tiết ${item.Fullname}`} className="w-8 h-8 flex items-center justify-center rounded border border-gray-300 bg-white text-gray-600 hover:border-[#1e3a8a] hover:text-[#1e3a8a]">
                <i className="ph ph-arrows-out-simple text-base"></i>
              </button>
              {canDelete && (
                <button type="button" onClick={() => askDelete([item])} title="Xóa đăng ký" aria-label={`Xóa ${item.Fullname}`} className="w-8 h-8 flex items-center justify-center rounded border border-gray-300 bg-white text-gray-500 hover:border-red-500 hover:text-red-600">
                  <i className="ph ph-trash text-base"></i>
                </button>
              )}
            </div>
          )}
        </td>
      </tr>
    );
  };

  const renderCard = (item, idx) => {
    const subtitle = [item.Role, item.Position, item.Company].filter(Boolean).join(' · ');
    return (
      <div key={item.Ticket_id} className={`border border-gray-200 rounded-lg p-3 ${idx % 2 === 0 ? 'bg-white' : 'bg-slate-200/70'}`}>
        <div className="flex items-start gap-2">
          <input type="checkbox" className="mt-1 w-4 h-4" checked={selected.has(item.Ticket_id)} onChange={() => toggleSelect(item.Ticket_id)} aria-label={`Chọn ${item.Fullname}`} />
          <Avatar item={item} size="w-11 h-11" />
          <div className="min-w-0 flex-1">
            <div className="font-bold text-[15px] text-gray-800 break-words leading-snug">{item.Fullname}</div>
            <div className="font-mono text-[12.5px] text-[#1e3a8a] break-all">{item.Ticket_id}</div>
            <div className="text-[12px] text-gray-400">Đăng ký {fmtTime(item.Registered_at)}</div>
            {subtitle && <div className="mt-1 text-[14px] text-gray-600 break-words">{subtitle}</div>}
            <div className="mt-1 text-[14px] text-gray-500 break-words">{[item.Phone, item.Email].filter(Boolean).join(' · ')}</div>
          </div>
        </div>
        <div className="mt-2 flex items-start justify-between gap-2">
          <div className="flex items-start gap-3 flex-wrap">
            {item.Attendee_type && <span className="text-[13px] font-bold px-2 py-0.5 rounded bg-gray-200 text-gray-600">{TYPE_LABEL[item.Attendee_type]}</span>}
            {isSpecialTier(item.Guest_tier) && <span className={`text-[13px] font-bold px-2 py-0.5 rounded ${tierBadgeClass(item.Guest_tier)}`}>{tierLabel(item.Guest_tier)}</span>}
            <div className="pb-5"><PayCell item={item} /></div>
            <div className="pb-5"><InviteCell item={item} /></div>
          </div>
          <button type="button" onClick={() => openModal(item)} className="shrink-0 flex items-center gap-1 px-3 py-2 rounded-md border border-[#1e3a8a] text-[#1e3a8a] text-[14px] font-bold bg-white">
            <i className="ph ph-pencil-simple text-base"></i> Sửa
          </button>
        </div>
      </div>
    );
  };

  // ---------- cửa sổ chi tiết (cùng kiểu với cửa sổ sửa ở trang Quản lý check-in) ----------
  const openModal = (item) => {
    setAvatarUnlocked(false);
    setModal({ item, form: draftFrom(item), orig: draftFrom(item) });
  };
  const closeModal = () => { if (!saving) { setModal(null); setAvatarUnlocked(false); } };
  // Đóng cửa sổ chi tiết (bấm nền, nút Đóng, phím Esc): có thay đổi chưa lưu thì hỏi lại để khỏi mất chữ vừa gõ
  const modalDirty = modal
    ? ALL_KEYS.some(k => (PERSON_KEYS.includes(k) ? canEditInfo : canPay) && norm(k, modal.form[k]) !== norm(k, modal.orig[k]))
    : false;
  const requestCloseModal = () => {
    if (saving) return;
    if (!modalDirty) { closeModal(); return; }
    setConfirmBox({
      title: 'Bỏ thay đổi?',
      message: 'Có thay đổi chưa lưu. Đóng cửa sổ và bỏ các thay đổi này?',
      confirmLabel: 'Bỏ thay đổi',
      tone: 'danger',
      onConfirm: closeModal
    });
  };
  useEffect(() => {
    if (!modalOpen) return undefined;
    const onKey = (e) => { if (e.key === 'Escape' && !confirmBox && !viewImage && !mediaOpen) requestCloseModal(); };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  });

  const renderModal = () => {
    if (!modal) return null;
    const { item, form, orig } = modal;
    const live = registrations.find(r => r.Ticket_id === item.Ticket_id) || item;
    const setForm = (patch) => patchDraft((fn) => setModal(m => ({ ...m, form: fn(m.form) })), patch);
    const isChanged = (k) => norm(k, form[k]) !== norm(k, orig[k]);
    const allowed = ALL_KEYS.filter(k => (PERSON_KEYS.includes(k) ? canEditInfo : canPay));
    const changedKeys = allowed.filter(isChanged);
    const isDirty = changedKeys.length > 0;
    const restore = (keys) => setModal(m => ({ ...m, form: { ...m.form, ...Object.fromEntries(keys.map(k => [k, m.orig[k]])) } }));
    const dis = !canEditInfo;
    const disT = !canPay;

    const inp = (k) => `w-full border rounded-lg px-3 py-1.5 text-sm transition-colors focus:outline-none focus:ring-1 focus:ring-blue-300 disabled:bg-gray-100 disabled:text-gray-400 disabled:cursor-not-allowed ${isChanged(k) ? 'bg-amber-50 border-amber-400' : 'bg-white border-gray-300'}`;
    // hint: thông báo ngắn nằm cạnh nhãn (cùng hàng) để hiện/ẩn không làm cửa sổ nhảy
    const lbl = (label, k, hint, restoreKeys) => (
      <div className="flex items-center justify-between gap-2 mb-1.5 h-4">
        <span className={`shrink-0 text-[11px] font-bold uppercase tracking-wide ${isChanged(k) ? 'text-amber-700' : 'text-gray-500'}`}>{label}</span>
        {hint ? <span title={hint.text} className={`flex-1 min-w-0 truncate text-[11px] font-semibold ${hint.cls}`}>{hint.text}</span> : <span className="flex-1" />}
        {isChanged(k) && (
          <button type="button" onClick={() => restore(restoreKeys || [k])} className="shrink-0 text-[11px] font-bold text-amber-700 hover:underline flex items-center gap-0.5" title="Trả về giá trị ban đầu">
            <i className="ph ph-arrow-counter-clockwise"></i> Khôi phục
          </button>
        )}
      </div>
    );
    const plainLbl = (label) => <span className="block text-[11px] font-bold uppercase tracking-wide text-gray-500 mb-1.5 h-4">{label}</span>;
    const ro = 'w-full border border-gray-200 bg-gray-100 text-gray-500 rounded-lg px-3 py-1.5 text-sm';
    // Mỗi cụm một khung, nền xanh nhạt để phân biệt; không đặt tiêu đề cho từng khung
    const card = 'bg-blue-50/80 border border-blue-200 rounded-xl p-4 space-y-4';

    const onSave = async () => {
      // Đổi link ảnh thì phải tải thật được thành ảnh mới cho lưu
      if (changedKeys.includes('Avatar_url')) {
        const r = await track('Đang kiểm tra ảnh…', () => checkImageUrl(form.Avatar_url));
        if (!r.ok) { showToast(`Link ảnh không dùng được: ${r.reason}`, 'error', null, 5000); return; }
      }
      if (await saveChanges(live, form, allowed)) { closeModalForce(); showToast(`Đã lưu thông tin: ${form.Fullname || live.Fullname}`, 'success'); }
    };
    const closeModalForce = () => { setModal(null); setAvatarUnlocked(false); };
    const askUnlockAvatar = () => setConfirmBox({
      title: 'Thay ảnh chân dung?',
      message: 'Ảnh do người đăng ký tự gửi. Bạn xác nhận muốn thay ảnh và đã lấy link ảnh mới?',
      confirmLabel: 'Đã có link, mở khóa',
      tone: 'primary',
      onConfirm: () => setAvatarUnlocked(true)
    });
    // Mở Thư viện Media (thư mục avatar) để chọn ảnh có sẵn hoặc tải ảnh mới; chọn xong link tự điền vào ô và mở khóa
    const pickAvatar = () => {
      const open = () => openMedia(
        (url) => { setForm({ Avatar_url: url }); setAvatarUnlocked(true); },
        { folder: 'avatar', imageOnly: true, autoSelectUploaded: true, autoCrop: true }
      );
      // Chưa có ảnh (hoặc đã mở khóa) thì mở thẳng thư viện, không hỏi lại
      if (avatarUnlocked || !String(form.Avatar_url || '').trim()) { open(); return; }
      setConfirmBox({
        title: 'Thay ảnh chân dung?',
        message: 'Ảnh do người đăng ký tự gửi. Bạn xác nhận muốn thay bằng ảnh chọn hoặc tải lên từ Thư viện Media?',
        confirmLabel: 'Chọn ảnh khác',
        tone: 'primary',
        onConfirm: open
      });
    };
    const previewSrc = form.Avatar_url || avatarFallback(form.Fullname, 'ff0000');

    return (
      <div className="fixed inset-0 z-[70] bg-black/50 flex items-center justify-center p-2 sm:p-4" onClick={requestCloseModal}>
        <div className="bg-white rounded-2xl shadow-2xl w-full max-w-4xl max-h-[96dvh] flex flex-col overflow-hidden" onClick={e => e.stopPropagation()}>
          <div className="px-4 sm:px-5 py-2.5 border-b border-gray-100 shrink-0 flex items-center justify-between gap-3">
            <div className="min-w-0">
              <h3 className="text-base font-extrabold text-gray-800 m-0 flex items-center gap-2 font-mono truncate"><i className="ph ph-ticket text-blue-600"></i> {item.Ticket_id}</h3>
            </div>
            {isDirty
              ? <span className="shrink-0 text-[11.5px] font-bold px-2.5 py-1 rounded-full bg-amber-100 text-amber-700">Đã sửa {changedKeys.length} mục</span>
              : <span className="shrink-0 text-[11.5px] font-semibold px-2.5 py-1 rounded-full bg-gray-100 text-gray-400">Chưa có thay đổi</span>}
          </div>

          <div className="px-4 sm:px-5 py-3 space-y-3 overflow-y-auto bg-white">
            <div className={card}>
              <div className="flex flex-col sm:flex-row gap-4">
                <div className="sm:w-28 shrink-0">
                  {plainLbl('Ảnh')}
                  <img
                    src={previewSrc}
                    alt="Ảnh chân dung"
                    onClick={form.Avatar_url ? () => setViewImage({ url: form.Avatar_url, name: item.Fullname }) : undefined}
                    className={`w-24 h-24 sm:w-28 sm:h-28 rounded-xl object-cover border-2 bg-gray-100 ${isChanged('Avatar_url') ? 'border-amber-400' : 'border-gray-200'} ${form.Avatar_url ? 'cursor-zoom-in' : ''}`}
                    onError={(e) => { e.target.onerror = null; e.target.src = avatarFallback(form.Fullname, 'ff0000'); }}
                  />
                </div>
                <div className="flex-1 min-w-0 space-y-4">
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-x-3 gap-y-4">
                    <div>{lbl('Họ tên', 'Fullname')}<input type="text" value={form.Fullname} disabled={dis} onChange={e => setForm({ Fullname: e.target.value })} className={inp('Fullname')} /></div>
                    <div>{lbl('Tên gọi khác', 'Alt_name')}<input type="text" value={form.Alt_name} disabled={dis} onChange={e => setForm({ Alt_name: e.target.value })} className={inp('Alt_name')} /></div>
                  </div>
                  {/* Xưng hô, số điện thoại, email nằm chung một hàng */}
                  <div className="grid grid-cols-2 sm:grid-cols-[12rem_minmax(0,1fr)_minmax(0,1.5fr)] gap-x-3 gap-y-4">
                    <div className="col-span-2 sm:col-span-1">{lbl('Xưng hô', isChanged('Gender') ? 'Gender' : 'Honorific', null, ['Gender', 'Honorific'])}
                      {/* Chọn "Khác" thì chính ô này thành ô gõ để tự ghi danh xưng (Senator, TS...), tối đa 20 ký tự */}
                      <HonorificBox
                        gender={form.Gender || ''} honorific={form.Honorific || ''} disabled={dis}
                        onChange={setForm} className={inp(isChanged('Honorific') ? 'Honorific' : 'Gender')}
                      />
                    </div>
                    <div className="col-span-2 sm:col-span-1">{lbl('Số điện thoại', 'Phone')}<input type="text" value={form.Phone} disabled={dis} onChange={e => setForm({ Phone: e.target.value })} className={inp('Phone')} /></div>
                    <div className="col-span-2 sm:col-span-1">{lbl('Email', 'Email')}<input type="text" value={form.Email} disabled={dis} onChange={e => setForm({ Email: e.target.value })} className={inp('Email')} /></div>
                  </div>
                </div>
              </div>
              {/* Chức danh hiệp hội | chức vụ + công ty: một hàng, vạch đứng ngăn hai cụm */}
              <div className="grid grid-cols-2 sm:grid-cols-[minmax(0,1fr)_1px_minmax(0,1fr)_minmax(0,1fr)] gap-x-3 gap-y-4">
                <div className="col-span-2 sm:col-span-1">{lbl('Chức danh hiệp hội', 'Role')}<input type="text" value={form.Role} disabled={dis} onChange={e => setForm({ Role: e.target.value })} className={inp('Role')} /></div>
                <div className="hidden sm:block bg-blue-300 rounded-full" aria-hidden="true"></div>
                <div>{lbl('Chức vụ', 'Position')}<input type="text" value={form.Position} disabled={dis} onChange={e => setForm({ Position: e.target.value })} className={inp('Position')} /></div>
                <div>{lbl('Công ty / đơn vị', 'Company')}<input type="text" value={form.Company} disabled={dis} onChange={e => setForm({ Company: e.target.value })} className={inp('Company')} /></div>
              </div>
              {/* Ghi chú và link ảnh chân dung: một hàng */}
              <div className="grid grid-cols-1 sm:grid-cols-[minmax(0,1fr)_minmax(0,1.7fr)] gap-x-3 gap-y-4">
                <div>{lbl('Ghi chú', 'Note')}<input type="text" value={form.Note} disabled={dis} onChange={e => setForm({ Note: e.target.value })} className={inp('Note')} /></div>
                <div>
                  {lbl('Link ảnh chân dung', 'Avatar_url', avatarCheck && {
                    text: avatarCheck.status === 'checking' ? 'Đang kiểm tra ảnh…' : describeImageCheck(avatarCheck),
                    cls: avatarCheck.status === 'bad' ? 'text-red-600' : avatarCheck.status === 'ok' ? (Math.min(avatarCheck.w, avatarCheck.h) < MIN_AVATAR_SIDE ? 'text-amber-600' : 'text-green-600') : 'text-gray-400'
                  })}
                  <div className="flex gap-2">
                    <input
                      type="text" value={form.Avatar_url} disabled={dis || !avatarUnlocked}
                      onChange={e => setForm({ Avatar_url: e.target.value })}
                      placeholder={avatarUnlocked ? 'Dán link ảnh (https://...)' : 'Đang khóa — bấm ổ khóa bên phải để sửa'}
                      className={`${inp('Avatar_url')} ${avatarCheck?.status === 'bad' ? '!border-red-400 !bg-red-50' : ''}`}
                    />
                    <button
                      type="button"
                      disabled={dis}
                      onClick={() => (avatarUnlocked ? setAvatarUnlocked(false) : askUnlockAvatar())}
                      className={`shrink-0 w-[38px] rounded-lg border flex items-center justify-center transition-colors disabled:opacity-40 ${avatarUnlocked ? 'bg-amber-50 border-amber-400 text-amber-600 hover:bg-amber-100' : 'bg-white border-gray-300 text-gray-600 hover:bg-gray-50'}`}
                      title={avatarUnlocked ? 'Khóa lại ảnh' : 'Mở khóa để sửa ảnh'}
                      aria-label={avatarUnlocked ? 'Khóa lại ảnh' : 'Mở khóa để sửa ảnh'}
                    >
                      <i className={`ph text-base ${avatarUnlocked ? 'ph-lock-simple-open' : 'ph-lock-simple'}`}></i>
                    </button>
                    {can('media.manage') && (
                      <button
                        type="button"
                        disabled={dis}
                        onClick={pickAvatar}
                        className="shrink-0 w-[38px] rounded-lg border bg-[#1e3a8a] border-[#1e3a8a] text-white hover:bg-[#172554] flex items-center justify-center transition-colors disabled:opacity-40"
                        title="Tải ảnh lên / chọn ảnh từ Thư viện Media"
                        aria-label="Chọn ảnh từ Thư viện Media hoặc tải ảnh lên"
                      >
                        <i className="ph ph-upload-simple text-lg"></i>
                      </button>
                    )}
                  </div>
                </div>
              </div>
            </div>

            {/* Hai cụm cạnh nhau: bên trái tư cách / Gala / thanh toán, bên phải đăng ký lúc / thiệp mời */}
            <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
              <div className={card}>
                <div className="grid grid-cols-2 gap-x-3 gap-y-4">
                  <div>
                    {lbl('Tư cách', 'Attendee_type')}
                    <select value={form.Attendee_type || ''} disabled={disT} onChange={e => setForm({ Attendee_type: e.target.value })} className={inp('Attendee_type')}>
                      <option value="">Chưa rõ</option>
                      <option value="member">Hội viên</option>
                      <option value="guest">Khách</option>
                    </select>
                  </div>
                  <div>
                    {lbl('Hạng khách', 'Guest_tier')}
                    <select value={form.Guest_tier || DEFAULT_TIER} disabled={disT} onChange={e => setForm({ Guest_tier: e.target.value })} className={inp('Guest_tier')}>
                      {TIERS.map(t => <option key={t.value} value={t.value}>{t.label}</option>)}
                      {!TIERS.some(t => t.value === form.Guest_tier) && form.Guest_tier && <option value={form.Guest_tier}>{tierLabel(form.Guest_tier)}</option>}
                    </select>
                  </div>
                  <div>
                    {lbl('Dự Gala', 'Attend_gala')}
                    <label className={`flex items-center gap-2 h-[34px] px-3 rounded-lg border text-sm font-semibold text-gray-700 cursor-pointer ${isChanged('Attend_gala') ? 'bg-amber-50 border-amber-400' : 'bg-white border-gray-300'} ${disT ? 'opacity-60 cursor-not-allowed' : ''}`}>
                      <input type="checkbox" className="w-4 h-4" checked={!!form.Attend_gala} disabled={disT} onChange={e => setForm({ Attend_gala: e.target.checked })} /> Có dự
                    </label>
                  </div>
                  <div className="col-span-2">
                    {lbl('Số tiền Gala', 'Gala_fee')}
                    <input
                      className={`${inp('Gala_fee')} font-mono`}
                      inputMode="numeric"
                      value={fmtFeeInput(form.Gala_fee)}
                      disabled={disT || !form.Attend_gala}
                      onChange={e => setForm({ Gala_fee: parseFeeInput(e.target.value) })}
                      placeholder="Số tiền (0 = không thu)"
                      aria-label="Số tiền Gala"
                    />
                  </div>
                </div>
                {/* Chiều cao cố định, giờ thanh toán cùng hàng với nút: đổi trạng thái thanh toán không làm cửa sổ nhảy */}
                <div className="flex items-center justify-between gap-3 min-h-[2.25rem]">
                  <span className="text-[11.5px] font-bold uppercase tracking-wide text-gray-500">Thanh toán</span>
                  <PayCell item={live} inline />
                </div>
              </div>

              <div className={card}>
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-x-3 gap-y-4">
                  <div>{plainLbl('Đăng ký lúc')}<div className={ro}>{fmtTime(live.Registered_at)}</div></div>
                  <div>{plainLbl('Thiệp mời')}<div className={ro}>{INVITE_LABEL[live.Invite_status || 'todo']}{live.Invite_sent_at ? ` · ${fmtTime(live.Invite_sent_at)}` : ''}</div></div>
                </div>
                <div>
                  {plainLbl('Link thiệp mời')}
                  {parseInviteLinks(live.Invite_links).length > 0
                    ? <InviteLinkList links={parseInviteLinks(live.Invite_links)} onCopy={onLinkCopied} />
                    : <div className={`${ro} text-gray-400`}>Chưa có link</div>}
                </div>
              </div>
            </div>
          </div>

          <div className="px-4 sm:px-5 py-2.5 border-t border-gray-100 bg-white flex flex-wrap items-center justify-between gap-2 shrink-0">
            <button type="button" onClick={() => restore(allowed)} disabled={!isDirty || saving} className="px-3 py-1.5 rounded-lg text-sm font-semibold text-amber-700 hover:bg-amber-50 disabled:text-gray-300 disabled:hover:bg-transparent disabled:cursor-not-allowed flex items-center gap-1.5">
              <i className="ph ph-arrow-counter-clockwise"></i> Khôi phục tất cả
            </button>
            <div className="flex items-center gap-2">
              <button type="button" onClick={requestCloseModal} disabled={saving} className="px-4 py-1.5 rounded-lg text-sm font-semibold text-gray-600 hover:bg-gray-100">Đóng</button>
              <button type="button" onClick={onSave} disabled={!isDirty || saving} className="px-5 py-1.5 rounded-lg text-sm font-bold bg-[#1e3a8a] text-white hover:bg-[#172554] disabled:bg-gray-200 disabled:text-gray-400 disabled:cursor-not-allowed transition-colors">
                {saving ? 'Đang lưu…' : isDirty ? `Lưu thay đổi (${changedKeys.length})` : 'Lưu'}
              </button>
            </div>
          </div>
        </div>
      </div>
    );
  };

  const renderConfirmBox = () => {
    if (!confirmBox) return null;
    const danger = confirmBox.tone === 'danger';
    const close = () => setConfirmBox(null);
    return (
      <div className="fixed inset-0 z-[95] bg-black/60 flex items-center justify-center p-4" onClick={close}>
        <div className="bg-white rounded-xl shadow-2xl w-full max-w-sm p-5" onClick={e => e.stopPropagation()}>
          <div className="flex items-start gap-3">
            <div className={`shrink-0 w-10 h-10 rounded-full flex items-center justify-center ${danger ? 'bg-red-100 text-red-600' : 'bg-amber-100 text-amber-600'}`}>
              <i className={`ph text-xl ${danger ? 'ph-warning' : 'ph-lock-simple-open'}`}></i>
            </div>
            <div>
              <h4 className="text-base font-bold text-gray-800 m-0">{confirmBox.title}</h4>
              <p className="text-sm text-gray-600 m-0 mt-1 leading-relaxed">{confirmBox.message}</p>
            </div>
          </div>
          <div className="flex justify-end gap-2 mt-5">
            <button type="button" onClick={close} className="px-4 py-2 rounded-lg text-sm font-semibold text-gray-600 hover:bg-gray-100">Không</button>
            <button
              type="button"
              onClick={() => { const fn = confirmBox.onConfirm; setConfirmBox(null); fn(); }}
              className={`px-4 py-2 rounded-lg text-sm font-bold text-white ${danger ? 'bg-red-600 hover:bg-red-700' : 'bg-[#1e3a8a] hover:bg-[#172554]'}`}
            >
              {confirmBox.confirmLabel}
            </button>
          </div>
        </div>
      </div>
    );
  };

  const renderBulkDialog = () => {
    if (!bulk) return null;
    const isPay = bulk === 'pay';
    const isUnpay = bulk === 'unpay';
    const eligibleCount = isPay ? payEligible.length : isUnpay ? unpayEligible.length : inviteEligible.length;
    const skippedText = isPay
      ? (bulkItems.length - payEligible.length > 0 ? `Bỏ qua ${bulkItems.length - payEligible.length} người (đã thanh toán, không thu hoặc không dự Gala).` : '')
      : isUnpay
      ? (bulkItems.length - unpayEligible.length > 0 ? `Bỏ qua ${bulkItems.length - unpayEligible.length} người (chưa thanh toán hoặc không thu).` : '')
      : (inviteSkipped.length > 0 ? `Bỏ qua ${inviteSkipped.length} người: ${summarizeSkipped(inviteSkipped)}.` : '');
    const title = isPay ? 'Xác nhận thanh toán Gala' : isUnpay ? 'Hủy thanh toán Gala' : bulk === 'invite' ? 'Gửi thiệp mời' : 'Bỏ khỏi hàng chờ gửi';
    return (
      <div className="fixed inset-0 z-[70] bg-black/50 flex items-center justify-center p-4" onClick={() => !saving && setBulk(null)}>
        <div className="bg-white rounded-xl shadow-2xl w-full max-w-md p-5" onClick={e => e.stopPropagation()}>
          <h3 className="font-bold text-[17px] text-gray-800 mb-2">{title}</h3>
          {eligibleCount > 0 ? (
            isPay
              ? <p className="text-[15px] text-gray-600">Xác nhận <b>{eligibleCount}</b> người đã thanh toán, tổng <b>{fmtMoney(payTotal)}</b>.</p>
              : isUnpay
                ? <p className="text-[15px] text-gray-600">Chuyển <b>{eligibleCount}</b> người về "chưa thanh toán". Khoản đã thu ghi nhận trước đó (<b>{fmtMoney(unpayTotal)}</b>) sẽ bị bỏ.</p>
                : bulk === 'invite'
                ? (
                  <p className="text-[15px] text-gray-600">
                    Đưa <b>{eligibleCount}</b> thiệp vào hàng chờ gửi.
                    {!INVITE_SENDER_READY && <span className="block text-[13px] text-amber-600 mt-1">Luồng gửi tự động chưa bật: thiệp chỉ được xếp hàng, chưa gửi đi.</span>}
                  </p>
                )
                : <p className="text-[15px] text-gray-600">Bỏ <b>{eligibleCount}</b> thiệp khỏi hàng chờ (về "Chưa gửi").</p>
          ) : (
            <p className="text-[15px] text-gray-600">Không có ai trong số đã chọn phù hợp.</p>
          )}
          {skippedText && <p className="text-[13px] text-gray-400 mt-2">{skippedText}</p>}
          <div className="mt-4 flex justify-end gap-2">
            <button type="button" onClick={() => setBulk(null)} disabled={saving} className="px-4 py-2 rounded border border-gray-300 text-gray-600 text-[15px] font-bold hover:bg-gray-100">Hủy</button>
            <button type="button" onClick={isPay ? runBulkPaid : isUnpay ? runBulkUnpaid : runBulkInvite} disabled={saving || eligibleCount === 0} className={`px-4 py-2 rounded text-white text-[15px] font-bold disabled:opacity-40 ${isPay ? 'bg-green-600 hover:bg-green-700' : isUnpay ? 'bg-red-600 hover:bg-red-700' : 'bg-[#1e3a8a] hover:bg-[#172554]'}`}>
              {saving ? 'Đang xử lý…' : 'Xác nhận'}
            </button>
          </div>
        </div>
      </div>
    );
  };

  // Khung nhỏ liệt kê link thiệp của một vé (mở từ nhãn ở cột Thiệp mời). Đặt cố định theo vị trí nút bấm,
  // kẹp trong màn hình; không đủ chỗ phía dưới thì hiện phía trên.
  const renderLinkPop = () => {
    if (!linkPop) return null;
    const item = registrations.find(r => r.Ticket_id === linkPop.ticketId);
    const links = item ? parseInviteLinks(item.Invite_links) : [];
    if (links.length === 0) return null;
    const W = Math.min(300, window.innerWidth - 16);
    const left = Math.max(8, Math.min(linkPop.x - W / 2, window.innerWidth - W - 8));
    const below = window.innerHeight - linkPop.bottom > 120;
    const pos = below ? { top: linkPop.bottom + 6 } : { bottom: window.innerHeight - linkPop.top + 6 };
    return (
      <div data-link-pop className="fixed z-[80] bg-white border border-gray-200 rounded-xl shadow-xl p-3" style={{ left, width: W, ...pos }}>
        <div className="text-[12px] font-bold text-gray-500 mb-2 truncate">Link thiệp của {item.Fullname}</div>
        <InviteLinkList links={links} onCopy={onLinkCopied} />
      </div>
    );
  };

  // Tải TOÀN BỘ danh sách đăng ký (không theo bộ lọc / ô tìm đang dùng) ra CSV, mở thẳng được bằng Excel
  const exportCsv = () => {
    const esc = (v) => `"${String(v ?? '').replace(/"/g, '""')}"`;
    const when = (iso) => (iso ? fmtTime(iso) : '');
    const header = ['Mã vé', 'Họ tên', 'Xưng hô', 'SĐT', 'Email', 'Tư cách', 'Chức danh hiệp hội', 'Chức vụ', 'Đơn vị',
      'Dự Gala', 'Số tiền Gala', 'Thanh toán', 'Giờ thanh toán', 'Thiệp mời', 'Link thiệp mời', 'Check-in', 'Giờ check-in', 'Giờ đăng ký', 'Ghi chú'];
    const PAY = { none: 'Không dự Gala', free: 'Không thu', paid: 'Đã thanh toán', unpaid: 'Chưa thanh toán' };
    const rows = registrations.map(r => [
      r.Ticket_id, r.Fullname, GENDER_TITLE[r.Gender] ? (r.Gender === 'male' ? 'Anh' : 'Chị') : (r.Honorific || ''),
      r.Phone ? `="${r.Phone}"` : '', // giữ số 0 đầu khi mở bằng Excel
      r.Email, TYPE_LABEL[r.Attendee_type] || '', r.Role, r.Position, r.Company,
      r.Attend_gala ? 'Có' : 'Không', r.Attend_gala ? (r.Gala_fee || 0) : '',
      PAY[payState(r)], when(r.Paid_at), INVITE_LABEL[r.Invite_status || 'todo'] || '',
      parseInviteLinks(r.Invite_links).map(l => `${l.label}: ${l.url}`).join(' | '),
      r.Status_ticket === 'checked-in' ? 'Đã check-in' : 'Chưa', when(r.Checked_in_at), when(r.Registered_at), r.Note
    ]);
    const csv = '﻿' + [header, ...rows].map(row => row.map(esc).join(',')).join('\r\n');
    const url = URL.createObjectURL(new Blob([csv], { type: 'text/csv;charset=utf-8' }));
    const a = document.createElement('a');
    a.href = url;
    a.download = `danh-sach-dang-ky-${eventId}.csv`;
    document.body.appendChild(a);
    a.click();
    document.body.removeChild(a);
    URL.revokeObjectURL(url);
  };

  const statCards = [
    { label: 'Đăng ký', value: stats.total, color: 'text-gray-800', ph: '00', w: 'w-[6rem]' },
    { label: 'Dự Gala', value: <>{stats.gala}{stats.free > 0 && <span className="ml-1 text-[11px] font-normal text-gray-400">({stats.free} không thu)</span>}</>, color: 'text-[#1e3a8a]', ph: <>00<span className="ml-1 text-[11px]">(0 không thu)</span></>, w: 'w-[10rem]' },
    { label: 'Đã thu', value: `${stats.paidCount}/${stats.payableCount}`, color: 'text-green-600', ph: '0/0', w: 'w-[6.5rem]' },
    { label: 'Tiền đã thu', value: fmtMoney(stats.collected), color: 'text-green-600', ph: '000.000đ', w: 'w-[9rem]' },
    { label: 'Còn phải thu', value: fmtMoney(stats.remaining), color: 'text-amber-600', ph: '000.000đ', w: 'w-[9rem]' }
  ];
  const nSel = selected.size;
  const barBtn = 'px-3 h-8 rounded text-[13px] font-bold disabled:opacity-40 disabled:cursor-not-allowed';

  return (
    <div className="flex flex-col gap-3 h-full min-h-0 bg-white rounded-xl border border-gray-100 shadow-sm p-3 sm:p-4 font-sans text-[15px]">
      {/* Hàng 1: tên sự kiện (dài thì cắt ...), số liệu, nút. Tên trang đã nằm trên thanh xanh phía trên */}
      <div className="shrink-0 flex flex-wrap 2xl:flex-nowrap items-center gap-x-4 gap-y-2">
        <div className="flex items-center gap-2 min-w-0 max-w-full w-full md:w-auto md:order-1 md:flex-1 2xl:flex-1">
          <div className="min-w-0 flex-1 text-base font-bold text-gray-700 whitespace-nowrap overflow-hidden text-ellipsis" title={eventTitle || eventId}>
            {eventTitle || eventId}
          </div>
          <button
            type="button"
            onClick={() => setPanelOpen(o => !o)}
            aria-expanded={panelOpen}
            className="md:hidden relative shrink-0 h-8 px-2.5 rounded border border-gray-300 bg-white text-gray-700 text-[13px] font-semibold flex items-center gap-1.5 active:bg-gray-100"
          >
            <i className="ph ph-sliders-horizontal text-base"></i>
            {panelOpen ? 'Thu gọn' : 'Bộ lọc'}
            <i className={`ph ph-caret-down text-xs transition-transform ${panelOpen ? 'rotate-180' : ''}`}></i>
            {!panelOpen && (searchTerm || typeFilter !== 'all' || tierFilter !== 'all' || galaFilter !== 'all' || inviteFilter !== 'all') && (
              <span className="absolute -top-1 -right-1 w-2.5 h-2.5 rounded-full bg-amber-500 ring-2 ring-white" aria-label="Đang lọc"></span>
            )}
          </button>
        </div>
        {/* Điện thoại, đang thu gọn: một dòng tóm tắt số liệu thay cho các thẻ */}
        {!panelOpen && (
          <div className="md:hidden w-full text-[12.5px] font-semibold text-gray-500 font-mono">
            {loading
              ? <SkVal>{'00 đăng ký · đã thu 0/0 · còn thu 000.000đ'}</SkVal>
              : `${stats.total} đăng ký · đã thu ${stats.paidCount}/${stats.payableCount} · còn thu ${fmtMoney(stats.remaining)}`}
          </div>
        )}
        <div className={`${panelOpen ? 'flex' : 'hidden'} md:flex flex-wrap items-stretch gap-2 md:order-3 2xl:order-2 md:w-full 2xl:w-auto 2xl:shrink-0 max-w-full`}>
          {statCards.map(c => (
            <div key={c.label} className={`bg-gray-50 border border-gray-200 py-1 px-4 rounded-lg shrink-0 overflow-hidden ${c.w}`}>
              <span className="block text-[10px] font-bold text-gray-400 uppercase tracking-wide leading-tight">{c.label}</span>
              <span className={`text-[15px] font-black font-mono leading-tight whitespace-nowrap ${c.color}`}>{loading ? <SkVal>{c.ph}</SkVal> : c.value}</span>
            </div>
          ))}
        </div>
        <div className={`${panelOpen ? 'flex' : 'hidden'} md:flex md:order-2 2xl:order-3 md:ml-auto 2xl:ml-0 items-center gap-2 shrink-0`}>
          <button type="button" onClick={reloadClick} disabled={loading || spinning || saving} className="px-3 h-9 rounded border border-gray-300 text-gray-700 text-[14px] font-semibold hover:border-[#1e3a8a] hover:text-[#1e3a8a] flex items-center justify-center gap-1.5 disabled:opacity-60 whitespace-nowrap w-[7.75rem] shrink-0">
            <i className={`ph ph-arrows-clockwise text-base ${loading || spinning ? 'animate-spin' : ''}`}></i> {loading || spinning ? 'Đang tải…' : 'Tải lại'}
          </button>
          {can('ticket.view') && (
            <Link to={`/event/registrations/${eventId}`} className="px-3 h-9 rounded border border-gray-300 text-gray-700 text-[14px] font-semibold hover:border-[#1e3a8a] hover:text-[#1e3a8a] flex items-center gap-1.5 whitespace-nowrap">
              <i className="ph ph-qr-code text-base"></i> Quản lý check-in
            </Link>
          )}
        </div>
      </div>

      {/* Hàng 2: tìm kiếm, bộ lọc; thao tác trên các dòng đã chọn chỉ hiện khi có chọn */}
      <div className="shrink-0 flex flex-wrap items-center gap-2">
        {canAdd && (
          <button type="button" onClick={() => setAddOpen(true)} className="h-8 px-3 rounded bg-green-600 text-white text-[13px] font-bold hover:bg-green-700 flex items-center gap-1.5 whitespace-nowrap">
            <i className="ph ph-user-plus text-base"></i> Thêm khách
          </button>
        )}
        {/* Điện thoại: ô tìm + bộ lọc ẩn khi thu gọn (md trở lên luôn hiện, "contents" = không thêm khung mới) */}
        <div className={`${panelOpen ? 'contents' : 'hidden'} md:contents`}>
        <span className="hidden md:block self-stretch w-px bg-gray-200 mx-0.5"></span>
        <div className="relative w-full md:w-[270px]">
          <i className="ph ph-magnifying-glass absolute left-2.5 top-1/2 -translate-y-1/2 text-gray-400"></i>
          <input
            type="text"
            value={searchTerm}
            onChange={e => setSearchTerm(e.target.value)}
            placeholder="Tìm tên, mã vé, SĐT, email, đơn vị..."
            className="w-full pl-8 pr-2 h-8 border border-gray-300 rounded text-[13px] outline-none focus:border-[#1e3a8a] bg-gray-50 focus:bg-white"
          />
        </div>
        <select value={typeFilter} onChange={e => setTypeFilter(e.target.value)} className={selectCls} aria-label="Lọc theo tư cách">
          <option value="all">Tư cách</option>
          <option value="member">Hội viên</option>
          <option value="guest">Khách</option>
        </select>
        <select value={tierFilter} onChange={e => setTierFilter(e.target.value)} className={selectCls} aria-label="Lọc theo hạng khách">
          <option value="all">Hạng khách</option>
          {TIERS.map(t => <option key={t.value} value={t.value}>{t.label}</option>)}
        </select>
        <select value={galaFilter} onChange={e => setGalaFilter(e.target.value)} className={selectCls} aria-label="Lọc theo Gala">
          <option value="all">Trạng thái Gala</option>
          <option value="gala">Dự Gala</option>
          <option value="unpaid">Chưa thanh toán</option>
          <option value="paid">Đã thanh toán</option>
          <option value="free">Không thu</option>
          <option value="nogala">Không dự Gala</option>
        </select>
        <select value={inviteFilter} onChange={e => setInviteFilter(e.target.value)} className={selectCls} aria-label="Lọc theo thiệp mời">
          <option value="all">Trạng thái thiệp</option>
          {Object.entries(INVITE_LABEL).map(([k, v]) => <option key={k} value={k}>{v}</option>)}
        </select>
        </div>

        {(canPay || canInvite || canDelete) && (
          <div className="flex flex-wrap items-center gap-2 pl-2 ml-1 border-l border-gray-200">
            <div className="relative" ref={actRef}>
              <button
                type="button"
                disabled={nSel === 0 || saving}
                onClick={() => setActOpen(o => !o)}
                title={nSel === 0 ? 'Tick chọn khách ở cột đầu để dùng' : undefined}
                aria-haspopup="menu"
                aria-expanded={actOpen}
                className={`${barBtn} border border-gray-300 bg-white text-gray-700 hover:bg-gray-100 flex items-center gap-1.5`}
              >
                Hành động{nSel > 0 ? ` (${nSel})` : ''} <i className="ph ph-caret-down text-xs"></i>
              </button>
              {actOpen && (
                <div role="menu" className="absolute left-0 top-full mt-1 z-30 w-56 bg-white border border-gray-200 rounded-lg shadow-lg py-1">
                  {canPay && <button type="button" role="menuitem" onClick={() => { setActOpen(false); setBulk('pay'); }} className="w-full text-left px-3 py-2 text-[13px] font-semibold text-gray-700 hover:bg-gray-100">Xác nhận thanh toán</button>}
                  {canPay && <button type="button" role="menuitem" onClick={() => { setActOpen(false); setBulk('unpay'); }} className="w-full text-left px-3 py-2 text-[13px] font-semibold text-gray-700 hover:bg-gray-100">Hủy thanh toán</button>}
                  {canPay && canInvite && <div className="my-1 border-t border-gray-100"></div>}
                  {canInvite && <button type="button" role="menuitem" onClick={() => { setActOpen(false); setBulk('invite'); }} className="w-full text-left px-3 py-2 text-[13px] font-semibold text-gray-700 hover:bg-gray-100">Gửi thiệp</button>}
                  {canInvite && <button type="button" role="menuitem" onClick={() => { setActOpen(false); setBulk('unqueue'); }} className="w-full text-left px-3 py-2 text-[13px] font-semibold text-gray-700 hover:bg-gray-100">Bỏ chờ gửi</button>}
                  {canDelete && (canPay || canInvite) && <div className="my-1 border-t border-gray-100"></div>}
                  {canDelete && <button type="button" role="menuitem" onClick={() => { setActOpen(false); askDelete(registrations.filter(r => selected.has(r.Ticket_id))); }} className="w-full text-left px-3 py-2 text-[13px] font-semibold text-red-600 hover:bg-red-50">Xóa</button>}
                </div>
              )}
            </div>
            {nSel > 0 && (
              <>
                <span className="text-[13px] font-bold text-[#1e3a8a]">Đã chọn {nSel}</span>
                <button type="button" onClick={() => setSelected(new Set())} title="Bỏ chọn tất cả" aria-label="Bỏ chọn tất cả" className="w-8 h-8 flex items-center justify-center rounded border border-gray-300 text-gray-500 bg-white hover:bg-gray-100"><i className="ph ph-x text-base"></i></button>
              </>
            )}
          </div>
        )}

        <span className="text-[13px] text-gray-400 md:ml-auto min-w-[6.5rem] text-right">Hiển thị {sorted.length}/{registrations.length}</span>
        <button
          type="button"
          onClick={exportCsv}
          disabled={loading || registrations.length === 0}
          title="Tải toàn bộ danh sách đăng ký (mở được bằng Excel)"
          className={`${barBtn} border border-gray-300 bg-white text-gray-700 hover:bg-[#1e3a8a] hover:text-white hover:border-[#1e3a8a] flex items-center gap-1.5 whitespace-nowrap`}
        >
          <i className="ph ph-download-simple text-base"></i> Tải xuống
        </button>
      </div>

      {error && <div className="shrink-0 bg-red-50 border border-red-100 text-red-600 text-sm rounded px-3 py-2">{error}</div>}

      <div className="flex-1 min-h-0 overflow-auto [scrollbar-gutter:stable]">
        <div className="min-[1400px]:hidden flex flex-col gap-2">
          {loading ? Array.from({ length: 5 }).map((_, i) => <SkeletonCard key={i} idx={i} />)
            : sorted.length > 0 ? sorted.map(renderCard)
              : <div className="text-center text-base text-gray-400 py-8">Không có khách phù hợp.</div>}
        </div>

        <table className="hidden min-[1400px]:table w-full table-fixed border-collapse text-left">
          <colgroup>
            <col style={{ width: '40px' }} />
            <col style={{ width: '21%' }} />
            <col style={{ width: '15%' }} />
            <col style={{ width: '21%' }} />
            <col style={{ width: '12%' }} />
            <col style={{ width: '124px' }} />
            <col style={{ width: '124px' }} />
            <col style={{ width: '80px' }} />
          </colgroup>
          <thead className="sticky top-0 z-10">
            <tr className="bg-blue-50 text-[#1e3a8a] text-[11px] uppercase tracking-wider border-b border-blue-100 select-none">
              <th className="py-2.5 px-2 text-center"><input type="checkbox" className="w-4 h-4" checked={allFilteredSelected} onChange={toggleSelectAll} aria-label="Chọn tất cả đang hiển thị" /></th>
              <th className="py-2.5 px-2 font-bold">Họ tên</th>
              <th className="py-2.5 px-2 font-bold">Liên hệ</th>
              <th className="py-2.5 px-2 font-bold">Chức danh / đơn vị</th>
              <th className="py-2.5 px-2 font-bold">Tư cách / Gala</th>
              <th className="py-2.5 px-2 font-bold text-center">
                <button type="button" onClick={cyclePaySort} title={paySortHint} className={`uppercase tracking-wider font-bold flex items-center justify-center gap-1 mx-auto -my-1 px-2 py-1 rounded-md whitespace-nowrap cursor-pointer transition duration-150 hover:bg-blue-200/70 hover:text-[#172554] hover:shadow-sm active:scale-95 [&>i]:transition-transform hover:[&>i]:scale-125 hover:[&>i]:opacity-100 ${paySort ? 'bg-blue-100 text-[#172554]' : ''}`}>
                  Thanh toán
                  <i className={`ph text-sm ${paySort === 'unpaid' ? 'ph-sort-descending' : paySort === 'paid' ? 'ph-sort-ascending' : 'ph-arrows-down-up opacity-60'}`}></i>
                </button>
              </th>
              <th className="py-2.5 px-2 font-bold text-center">
                <button type="button" onClick={toggleInviteSort} aria-pressed={inviteSort} title={inviteSort ? 'Đang xếp: thiệp gửi gần nhất trước. Bấm để về thứ tự gốc' : 'Bấm để xếp: thiệp gửi gần nhất lên trước'} className={`uppercase tracking-wider font-bold flex items-center justify-center gap-1 mx-auto -my-1 px-2 py-1 rounded-md whitespace-nowrap cursor-pointer transition duration-150 hover:bg-blue-200/70 hover:text-[#172554] hover:shadow-sm active:scale-95 [&>i]:transition-transform hover:[&>i]:scale-125 hover:[&>i]:opacity-100 ${inviteSort ? 'bg-blue-100 text-[#172554]' : ''}`}>
                  Thiệp mời
                  <i className={`ph text-sm ${inviteSort ? 'ph-sort-descending' : 'ph-arrows-down-up opacity-60'}`}></i>
                </button>
              </th>
              <th className="py-2.5 px-2" />
            </tr>
          </thead>
          <tbody>
            {loading ? (
              Array.from({ length: 8 }).map((_, i) => <SkeletonRow key={i} idx={i} />)
            ) : sorted.length > 0 ? sorted.map(renderRow) : (
              <tr><td colSpan={8} className="text-center text-base text-gray-400 py-8">Không có khách phù hợp.</td></tr>
            )}
          </tbody>
        </table>
      </div>

      {renderModal()}
      {addOpen && (
        <GuestAddModal
          eventId={eventId}
          onClose={() => setAddOpen(false)}
          onAdded={(added) => {
            setRegistrations(prev => [...added, ...prev.filter(r => !added.some(a => a.Ticket_id === r.Ticket_id))]);
            setAddOpen(false);
            showToast(`Đã thêm ${added.length} khách`, 'success');
          }}
        />
      )}
      {renderBulkDialog()}
      {renderConfirmBox()}

      {viewImage && (
        <div className="fixed inset-0 z-[90] bg-black/80 flex flex-col items-center justify-center p-4 cursor-zoom-out" onClick={() => setViewImage(null)}>
          <img src={viewImage.url} alt={viewImage.name} className="max-h-[85vh] max-w-[92vw] object-contain rounded-lg shadow-2xl bg-white" onClick={e => e.stopPropagation()} />
          <div className="mt-3 text-white text-base font-semibold">{viewImage.name}</div>
          <button type="button" onClick={() => setViewImage(null)} aria-label="Đóng ảnh" className="absolute top-4 right-4 text-white/80 hover:text-white"><i className="ph ph-x text-3xl"></i></button>
        </div>
      )}

      {renderLinkPop()}
      {toastNode}
    </div>
  );
}
