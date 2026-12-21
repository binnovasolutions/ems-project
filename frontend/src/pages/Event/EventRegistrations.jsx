// src/pages/Event/EventRegistrations.jsx
import React, { useState, useEffect, useMemo, useRef } from 'react';
import { useParams, Link, useNavigate } from 'react-router-dom';
import { apiService } from '../../services/api.service';
import { ENDPOINTS } from '../../constants/api';
import { avatarFallback } from '../../utils/media';
import { can } from '../../utils/permissions';
import { Bar, SkVal } from '../../components/Skeleton';
import GuestAddModal from './GuestAddModal';
import { TIERS, DEFAULT_TIER, tierLabel, tierBadgeClass, isSpecialTier } from '../../utils/guestTier';
import { useToast, LOADING_DELAY_MS } from '../../components/Toast';
import TierStar from '../../components/TierStar';
import InviteLinkList from '../../components/InviteLinkList';
import { useMediaLibrary } from '../../contexts/MediaContext';
import HonorificBox from '../../components/HonorificBox';
import { parseInviteLinks } from '../../utils/inviteLinks';

const AVAILABLE_GATES = [
  { id: 'gate1', label: 'Cổng 1' },
  { id: 'gate2', label: 'Cổng 2' },
  { id: 'gate3', label: 'Cổng 3' },
  { id: 'gate4', label: 'Cổng 4' },
  { id: 'gate5', label: 'Cổng 5' },
];

const TYPE_LABEL = { member: 'Hội viên', guest: 'Khách' };
// Trạng thái thiệp mời: chỉ todo / pending sửa được, còn lại do luồng gửi mail ghi (chỉ xem)
const INVITE_LABEL = { todo: 'Chưa gửi', queued: 'Chờ gửi', doing: 'Đang gửi', done: 'Đã gửi', error: 'Gửi lỗi', pending: 'Tạm giữ' };
const fmtMoney = (n) => `${(n || 0).toLocaleString('vi-VN')}đ`;

export default function EventRegistrations() {
  const { id } = useParams();
  const navigate = useNavigate();

  const [eventId, setEventId] = useState(id || '');
  const [searchEventIdInput, setSearchEventIdInput] = useState(id || '');
  const [isEventIdLocked, setIsEventIdLocked] = useState(true);

  // --- STATE QUẢN LÝ CỔNG ---
  const [selectedGate, setSelectedGate] = useState('');
  const [isGateLocked, setIsGateLocked] = useState(true);

  const [registrations, setRegistrations] = useState([]);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');
  
  const [searchTerm, setSearchTerm] = useState('');
  const [currentTab, setCurrentTab] = useState('all');
  
  // STATE QUẢN LÝ POPUP XÁC NHẬN VÀ CHÀO MỪNG
  const [confirmModal, setConfirmModal] = useState({
    isOpen: false,
    ticketId: null,
    currentStatus: null,
    nextStatus: null,
    stage: 'confirm', // 'confirm' | 'welcome'
    guestInfo: null
  });
  const [isConfirmLoading, setIsConfirmLoading] = useState(false);

  // STATE QUẢN LÝ MỞ RỘNG THÔNG TIN GUEST
  const [expandedRows, setExpandedRows] = useState({});

  // STATE ĐẾM NGƯỢC LÀM MỚI NGẦM
  const [countdown, setCountdown] = useState(30);

  const { showToast, clearLoading, toastNode } = useToast();
  // Khóa ngay lập tức chống bấm đúp (state chỉ cập nhật sau lần vẽ lại); quá 0,3 giây mới hiện "Đang lưu…"
  const busyRef = useRef(false);
  const busyTimer = useRef(null);
  const lockBusy = (label) => {
    if (busyRef.current) return false;
    busyRef.current = true;
    busyTimer.current = setTimeout(() => showToast(label, 'loading'), LOADING_DELAY_MS);
    return true;
  };
  const unlockBusy = () => {
    clearTimeout(busyTimer.current);
    clearLoading();
    busyRef.current = false;
  };
  useEffect(() => () => clearTimeout(busyTimer.current), []);

  // BỘ LỌC GALA / LOẠI VÉ + MODAL SỬA VÉ (thanh toán Gala)
  const [galaFilter, setGalaFilter] = useState('all');   // all | gala | unpaid | paid | nogala
  const [typeFilter, setTypeFilter] = useState('all');   // all | member | guest
  const [tierFilter, setTierFilter] = useState('all');   // all | standard | vip ...
  const [ticketModal, setTicketModal] = useState({ open: false, item: null, form: null });
  const [isTicketSaving, setIsTicketSaving] = useState(false);
  const [avatarUnlocked, setAvatarUnlocked] = useState(false);   // ảnh chân dung mặc định khóa
  const [avatarConfirmOpen, setAvatarConfirmOpen] = useState(false);
  const [avatarPickMode, setAvatarPickMode] = useState(false); // hộp xác nhận đang hỏi để mở Thư viện Media (true) hay chỉ mở khóa ô link (false)
  const { openMedia } = useMediaLibrary(); // chọn / tải ảnh chân dung từ Thư viện Media (lead, admin)

  const [isAddModalOpen, setIsAddModalOpen] = useState(false);
  // Chỉ dùng trên điện thoại (dưới md): công cụ + số liệu + bộ lọc mặc định thu gọn, bấm "Công cụ" để mở
  const [panelOpen, setPanelOpen] = useState(false);

  // Cập nhật hàm fetch để hỗ trợ tải ngầm (isSilent)
  const fetchRegistrations = async (targetEventId, isSilent = false) => {
    if (!targetEventId) return;
    
    if (!isSilent) {
      setLoading(true);
      setError('');
      setRegistrations([]); 
      setExpandedRows({}); 
    }
    
    try {
      const res = await apiService.get(`${ENDPOINTS.GET_TICKET}?Event_id=${targetEventId}`);
      if (res?.success) {
        const validRegistrations = (res.data || []).filter(item => item && item.Ticket_id);
        setRegistrations(validRegistrations);
      } else {
        if (!isSilent) setError(res?.error || 'Không thể tải danh sách đăng ký.');
      }
    } catch (err) {
      if (!isSilent) setError('Không kết nối được máy chủ. Vui lòng thử lại.');
    } finally {
      if (!isSilent) setLoading(false);
    }
  };

  useEffect(() => {
    if (id) {
      setEventId(id);
      setSearchEventIdInput(id);
      setIsEventIdLocked(true); 
      fetchRegistrations(id);
      setCountdown(30);
    }
  }, [id]);

  // LUỒNG CHẠY NGẦM: Đếm ngược và tự động tải dữ liệu
  useEffect(() => {
    // Tạm dừng nếu không có eventId hoặc đang mở Pop-up thao tác
    if (!eventId || confirmModal.isOpen) return;

    const timer = setInterval(() => {
      setCountdown(prev => {
        if (prev <= 1) {
          fetchRegistrations(eventId, true); // Tải ngầm, không hiện Loading
          return 30; // Reset lại 30s
        }
        return prev - 1;
      });
    }, 1000);

    return () => clearInterval(timer);
  }, [eventId, confirmModal.isOpen]);

  const handleEventIdAction = () => {
    if (isEventIdLocked) {
      setIsEventIdLocked(false);
    } else {
      const newEventId = searchEventIdInput.trim();
      if (!newEventId) {
        showToast("Vui lòng nhập Mã sự kiện hợp lệ!", "error");
        return;
      }
      navigate(`/event/registrations/${newEventId}`);
    }
  };

  const handleToggleClick = (ticketId, currentStatus) => {
    if (currentStatus === 'lock') return;
    const nextStatus = currentStatus === 'checked-in' ? 'registered' : 'checked-in';
    const guestName = registrations.find(r => r.Ticket_id === ticketId)?.Fullname || '';

    setConfirmModal({
      isOpen: true,
      ticketId,
      currentStatus,
      nextStatus,
      stage: 'confirm',
      guestInfo: null,
      guestName
    });
  };

  const executeToggleAPI = async () => {
    const { ticketId, nextStatus } = confirmModal;
    const currentTimeISO = nextStatus === 'checked-in' ? new Date().toISOString() : null;
    const who = registrations.find(r => r.Ticket_id === ticketId)?.Fullname || ticketId;

    if (!lockBusy('Đang cập nhật check-in…')) return;
    setIsConfirmLoading(true);

    try {
      const res = await apiService.post(ENDPOINTS.UPDATE_TICKET, {
        Ticket_id: ticketId,
        Status_ticket: nextStatus
      });

      const resData = Array.isArray(res) ? res[0] : res;

      if (resData?.success || resData?.status === 'success') {
        setRegistrations(prev =>
          prev.map(item =>
            item.Ticket_id === ticketId 
              ? { ...item, Status_ticket: nextStatus, Checked_in_at: currentTimeISO } 
              : item
          )
        );
        showToast(
          nextStatus === 'checked-in' ? `Đã check-in: ${who}` : `Đã hủy check-in: ${who}`,
          "success"
        );

        if (nextStatus === 'checked-in') {
          const guestData = (resData.data && Array.isArray(resData.data)) ? resData.data[0] : resData.data;
          setConfirmModal(prev => ({
            ...prev,
            stage: 'welcome',
            guestInfo: guestData || {}
          }));
        } else {
          setConfirmModal({ isOpen: false, ticketId: null, currentStatus: null, nextStatus: null, stage: 'confirm', guestInfo: null });
        }
      } else {
        showToast(`Không cập nhật được check-in: ${resData?.error || resData?.message || 'lỗi không rõ'}`, "error");
        setConfirmModal({ isOpen: false, ticketId: null, currentStatus: null, nextStatus: null, stage: 'confirm', guestInfo: null });
      }
    } catch (err) {
      showToast("Không kết nối được máy chủ. Vui lòng thử lại.", "error");
      setConfirmModal({ isOpen: false, ticketId: null, currentStatus: null, nextStatus: null, stage: 'confirm', guestInfo: null });
    } finally {
      unlockBusy();
      setIsConfirmLoading(false);
    }
  };

  const handleWelcomeLedFromModal = async (guestData) => {
    if (!lockBusy('Đang gửi lên màn hình LED…')) return;
    setIsConfirmLoading(true);
    try {
      const payload = {
        ...guestData,
        event_id: eventId
      };
      
      if (selectedGate) {
        payload.gate = selectedGate;
      }

      const ledRes = await apiService.post(ENDPOINTS.UPDATE_LED_SCREEN, payload);
      if (ledRes && ledRes.success === false) showToast(`Không gửi được lên màn hình LED: ${ledRes.error || 'lỗi không rõ'}`, "error");
      else showToast(`Đã gửi lời chào lên màn hình LED: ${guestData?.Fullname || guestData?.fullname || 'khách'}`, "success");
    } catch (e) {
      console.error(e);
      showToast("Không gửi được lên màn hình LED. Vui lòng thử lại.", "error");
    } finally {
      unlockBusy();
      setIsConfirmLoading(false);
      setConfirmModal({ isOpen: false, ticketId: null, currentStatus: null, nextStatus: null, stage: 'confirm', guestInfo: null });
    }
  };

  const openAddModal = () => setIsAddModalOpen(true);

  const toggleRowExpansion = (id) => {
    setExpandedRows(prev => ({
      ...prev,
      [id]: !prev[id]
    }));
  };

  const stats = useMemo(() => {
    const total = registrations.length;
    const checkedIn = registrations.filter(r => r.Status_ticket === 'checked-in').length;
    const registered = registrations.filter(r => r.Status_ticket === 'registered').length;
    const galaTickets = registrations.filter(r => r.Attend_gala);
    // Dự Gala mà số tiền 0 là "không thu" (vd nhà tài trợ): không tính vào số phải thu / chưa thu
    const payableTickets = galaTickets.filter(r => r.Gala_fee > 0);
    const paidTickets = payableTickets.filter(r => r.Paid_at);
    const galaCount = galaTickets.length;
    const payableCount = payableTickets.length;
    const paidCount = paidTickets.length;
    const expected = payableTickets.reduce((sum, r) => sum + (r.Gala_fee || 0), 0);
    const collected = paidTickets.reduce((sum, r) => sum + (r.Gala_fee || 0), 0);
    return { total, checkedIn, registered, galaCount, payableCount, paidCount, expected, collected };
  }, [registrations]);

  const filteredData = useMemo(() => {
    let result = [...registrations];

    if (currentTab !== 'all') {
      result = result.filter(item => item.Status_ticket === currentTab);
    }

    if (typeFilter !== 'all') {
      result = result.filter(item => item.Attendee_type === typeFilter);
    }
    if (tierFilter !== 'all') {
      result = result.filter(item => (item.Guest_tier || DEFAULT_TIER) === tierFilter);
    }

    if (galaFilter === 'gala') result = result.filter(item => item.Attend_gala);
    else if (galaFilter === 'unpaid') result = result.filter(item => item.Attend_gala && item.Gala_fee > 0 && !item.Paid_at);
    else if (galaFilter === 'paid') result = result.filter(item => item.Attend_gala && item.Gala_fee > 0 && item.Paid_at);
    else if (galaFilter === 'free') result = result.filter(item => item.Attend_gala && !(item.Gala_fee > 0));
    else if (galaFilter === 'nogala') result = result.filter(item => !item.Attend_gala);

    if (searchTerm.trim()) {
      const lowerSearch = searchTerm.toLowerCase();
      result = result.filter(item => {
        const matchKeyword = Array.isArray(item.Keyword) &&
          item.Keyword.some(kw => kw.toLowerCase().includes(lowerSearch));

        return (
          (item.Fullname && item.Fullname.toLowerCase().includes(lowerSearch)) ||
          (item.Ticket_id && item.Ticket_id.toLowerCase().includes(lowerSearch)) ||
          (item.Company && item.Company.toLowerCase().includes(lowerSearch)) ||
          (item.Role && item.Role.toLowerCase().includes(lowerSearch)) ||
          matchKeyword
        );
      });
    }

    return result;
  }, [registrations, currentTab, searchTerm, galaFilter, typeFilter, tierFilter]);

  // --- THANH TOÁN GALA / SỬA VÉ ---
  const applyTicketUpdate = (ticketId, data) =>
    setRegistrations(prev => prev.map(r => r.Ticket_id === ticketId ? { ...r, ...data } : r));

  const PERSON_FIELDS = ['Fullname', 'Alt_name', 'Gender', 'Honorific', 'Phone', 'Email', 'Role', 'Position', 'Company', 'Note', 'Avatar_url'];
  const TICKET_FIELDS = ['Attendee_type', 'Guest_tier', 'Attend_gala', 'Gala_fee', 'Paid'];

  const onLinkCopied = (l, ok) => (ok
    ? showToast(`Đã chép ${l.label}`, 'success')
    : showToast('Không chép được tự động. Hãy mở link rồi sao chép thủ công.', 'error'));

  const openTicketModal = (item) => {
    const form = {
      // Người tham dự
      Fullname: item.Fullname || '',
      Alt_name: item.Alt_name || '',
      Gender: item.Gender || '',
      Honorific: item.Honorific || '',
      Phone: item.Phone || '',
      Email: item.Email || '',
      Role: item.Role || '',
      Position: item.Position || '',
      Company: item.Company || '',
      Note: item.Note || '',
      Avatar_url: item.Avatar_url || '',
      // Thiệp mời
      Invite_status: item.Invite_status || 'todo',
      // Vé / Gala
      Attendee_type: item.Attendee_type || '',
      Guest_tier: item.Guest_tier || DEFAULT_TIER,
      Attend_gala: !!item.Attend_gala,
      Gala_fee: item.Gala_fee || 0,
      Paid: !!item.Paid_at
    };
    // orig = bản gốc lúc mở, dùng để so sánh / khôi phục
    setAvatarUnlocked(false);
    setAvatarConfirmOpen(false);
    setTicketModal({ open: true, item, form, orig: { ...form } });
  };

  const normVal = (k, v) => (k === 'Gala_fee' ? Number(v) || 0 : typeof v === 'string' ? v.trim() : v);
  const isChanged = (k) =>
    !!ticketModal.form && normVal(k, ticketModal.form[k]) !== normVal(k, ticketModal.orig[k]);
  const changedKeys = ticketModal.form
    ? [
        ...(can('ticket.edit') ? [...PERSON_FIELDS, 'Invite_status'] : []),
        // số tiền / thanh toán chỉ tính khi đang tham gia Gala (không thì ô đó bị ẩn)
        ...(can('ticket.pay') ? TICKET_FIELDS.filter(k => ticketModal.form.Attend_gala || (k !== 'Gala_fee' && k !== 'Paid')) : [])
      ].filter(isChanged)
    : [];
  const isDirty = changedKeys.length > 0;

  const closeTicketModal = () => {
    if (isTicketSaving) return;
    if (isDirty && !window.confirm('Có thay đổi chưa lưu. Đóng và bỏ các thay đổi này?')) return;
    setTicketModal({ open: false, item: null, form: null, orig: null });
  };

  const restoreAll = () => setTicketModal(prev => ({ ...prev, form: { ...prev.orig } }));
  const restoreFields = (keys) =>
    setTicketModal(prev => ({ ...prev, form: { ...prev.form, ...Object.fromEntries(keys.map(k => [k, prev.orig[k]])) } }));

  const setTicketForm = (patch) =>
    setTicketModal(prev => ({ ...prev, form: { ...prev.form, ...patch } }));

  // Mở Thư viện Media (thư mục avatar); chọn xong link tự điền vào ô và mở khóa
  const openAvatarLibrary = () => openMedia(
    (url) => { setTicketForm({ Avatar_url: url }); setAvatarUnlocked(true); },
    { folder: 'avatar', imageOnly: true, autoSelectUploaded: true, autoCrop: true }
  );
  const pickAvatar = () => {
    // Chưa có ảnh (hoặc đã mở khóa) thì mở thẳng thư viện, không hỏi lại
    if (avatarUnlocked || !String(ticketModal.form?.Avatar_url || '').trim()) { openAvatarLibrary(); return; }
    setAvatarPickMode(true);
    setAvatarConfirmOpen(true);
  };

  // Số tiền do người sửa tự nhập, không tự gợi ý (mỗi vé có thể khác giá)
  const onTicketTypeChange = (type) => setTicketForm({ Attendee_type: type });
  const onTicketGalaToggle = (checked) => setTicketForm({ Attend_gala: checked });

  // Chỉ gửi những gì đã đổi: người tham dự (ticket.edit) rồi vé/Gala (ticket.pay)
  const saveTicketModal = async () => {
    const { item, form } = ticketModal;
    if (!isDirty) return;

    const personChanged = can('ticket.edit') ? PERSON_FIELDS.filter(isChanged) : [];
    const ticketChanged = can('ticket.pay') ? TICKET_FIELDS.filter(isChanged) : [];

    if (personChanged.includes('Fullname') && form.Fullname.trim().length < 2) {
      showToast('Họ tên phải từ 2 ký tự trở lên', 'error');
      return;
    }
    if (personChanged.includes('Avatar_url') && !/^https:\/\//.test(form.Avatar_url.trim())) {
      showToast('Link ảnh chân dung phải bắt đầu bằng https://', 'error');
      return;
    }

    if (!lockBusy('Đang lưu thay đổi…')) return;
    setIsTicketSaving(true);
    try {
      if (personChanged.length > 0) {
        const body = { Ticket_id: item.Ticket_id };
        personChanged.forEach(k => { body[k] = k === 'Gender' ? (form.Gender || null) : form[k]; });
        const res = await apiService.post(ENDPOINTS.UPDATE_PARTICIPANT, body);
        if (!res?.success) {
          showToast(`Không lưu được thông tin người tham dự: ${res?.error || 'lỗi không rõ'}`, 'error');
          return;
        }
        applyTicketUpdate(item.Ticket_id, res.data);
        // phần người đã lưu xong: coi giá trị mới là bản gốc để nếu phần vé lỗi thì không lưu lại lần nữa
        setTicketModal(prev => ({ ...prev, orig: { ...prev.orig, ...Object.fromEntries(personChanged.map(k => [k, prev.form[k]])) } }));
      }

      if (ticketChanged.length > 0) {
        // Chỉ gửi trường đã đổi: gửi cả 4 trường sẽ đè lên thay đổi người khác vừa lưu (vd xác nhận thu tiền)
        const ticketBody = { Ticket_id: item.Ticket_id };
        if (ticketChanged.includes('Attendee_type')) ticketBody.Attendee_type = form.Attendee_type || null;
        if (ticketChanged.includes('Guest_tier')) ticketBody.Guest_tier = form.Guest_tier || DEFAULT_TIER;
        if (ticketChanged.includes('Attend_gala')) ticketBody.Attend_gala = form.Attend_gala;
        if (ticketChanged.includes('Gala_fee')) ticketBody.Gala_fee = Number(form.Gala_fee) || 0;
        if (ticketChanged.includes('Paid')) ticketBody.Paid = form.Attend_gala ? form.Paid : false;
        const res = await apiService.post(ENDPOINTS.UPDATE_TICKET_INFO, ticketBody);
        if (!res?.success) {
          showToast(`Không lưu được thông tin vé: ${res?.error || 'lỗi không rõ'}`, 'error');
          return;
        }
        applyTicketUpdate(item.Ticket_id, res.data);
      }

      if (can('ticket.edit') && isChanged('Invite_status')) {
        const res = await apiService.post(ENDPOINTS.UPDATE_INVITE, {
          Ticket_id: item.Ticket_id,
          Invite_status: form.Invite_status
        });
        if (!res?.success) {
          showToast(`Không cập nhật được trạng thái thiệp mời: ${res?.error || 'lỗi không rõ'}`, 'error');
          return;
        }
        applyTicketUpdate(item.Ticket_id, res.data);
      }

      showToast(`Đã lưu thông tin: ${form.Fullname || item.Fullname || item.Ticket_id}`, 'success');
      setTicketModal({ open: false, item: null, form: null, orig: null });
    } catch (e) {
      showToast('Không kết nối được máy chủ. Vui lòng thử lại.', 'error');
    } finally {
      unlockBusy();
      setIsTicketSaving(false);
    }
  };

  // --- XUẤT EXCEL (CSV) đúng theo danh sách đang lọc ---
  const exportCsv = () => {
    const esc = (v) => `"${String(v ?? '').replace(/"/g, '""')}"`;
    const fmt = (iso) => (iso ? formatDateTime(iso) : '');
    const header = ['Mã vé', 'Họ tên', 'SĐT', 'Email', 'Tư cách', 'Vai trò hiệp hội', 'Chức vụ', 'Đơn vị',
      'Dự Gala', 'Số tiền Gala', 'Thu tiền', 'Ngày thu', 'Check-in', 'Giờ check-in', 'Giờ đăng ký'];
    const rows = filteredData.map(r => [
      r.Ticket_id, r.Fullname,
      r.Phone ? `="${r.Phone}"` : '',            // giữ số 0 đầu khi mở bằng Excel
      r.Email, TYPE_LABEL[r.Attendee_type] || '', r.Role, r.Position, r.Company,
      r.Attend_gala ? 'Có' : 'Không', r.Attend_gala ? r.Gala_fee : '',
      r.Attend_gala ? (!(r.Gala_fee > 0) ? 'Không thu' : r.Paid_at ? 'Đã thu' : 'Chưa thu') : '', fmt(r.Paid_at),
      r.Status_ticket === 'checked-in' ? 'Đã check-in' : 'Chưa', fmt(r.Checked_in_at), fmt(r.Registered_at)
    ]);
    const csv = '\uFEFF' + [header, ...rows].map(row => row.map(esc).join(',')).join('\r\n');
    const url = URL.createObjectURL(new Blob([csv], { type: 'text/csv;charset=utf-8' }));
    const a = document.createElement('a');
    a.href = url;
    a.download = `danh-sach-${eventId}.csv`;
    document.body.appendChild(a);
    a.click();
    document.body.removeChild(a);
    URL.revokeObjectURL(url);
  };

  const formatDateTime = (isoString) => {
    if (!isoString) return '-';
    const date = new Date(isoString);
    if (isNaN(date.getTime())) return '-';
    const day = String(date.getDate()).padStart(2, '0');
    const month = String(date.getMonth() + 1).padStart(2, '0');
    const year = date.getFullYear();
    const hours = String(date.getHours()).padStart(2, '0');
    const minutes = String(date.getMinutes()).padStart(2, '0');
    return `${hours}:${minutes} ${day}/${month}/${year}`;
  };

  const SkeletonRow = () => (
    <tr className="animate-pulse bg-white border-b border-gray-50 h-[65px]">
      <td className="py-2 px-4">
        <div className="h-[26px] bg-blue-50 rounded w-[85px]"></div>
      </td>
      <td className="py-2 px-4">
        <div className="flex items-center gap-3">
          <div className="w-8 h-8 bg-gray-200 rounded-full shrink-0"></div>
          <div className="flex flex-col gap-1.5 flex-1">
            <div className="h-3.5 bg-gray-200 rounded w-28"></div>
            <div className="h-2.5 bg-gray-100 rounded w-16"></div>
          </div>
        </div>
      </td>
      <td className="py-2 px-4"><div className="h-3.5 bg-gray-200 rounded w-20"></div></td>
      <td className="py-2 px-4">
        <div className="flex flex-col gap-1.5">
          <div className="h-3.5 bg-gray-200 rounded w-24"></div>
          <div className="h-2.5 bg-gray-100 rounded w-16"></div>
        </div>
      </td>
      <td className="py-2 px-4">
        <div className="flex flex-col gap-1.5">
          <div className="h-3 bg-gray-200 rounded w-28"></div>
          <div className="h-3 bg-gray-100 rounded w-24"></div>
        </div>
      </td>
      <td className="py-2 px-3"><div className="h-3.5 bg-gray-200 rounded w-12"></div></td>
      <td className="py-2 px-3"><div className="h-3.5 bg-gray-200 rounded w-24"></div></td>
      <td className="py-2 px-4 text-center">
        <div className="h-5 bg-gray-200 rounded-full mx-auto w-[36px]"></div>
      </td>
    </tr>
  );

  // ===== ĐIỆN THOẠI: mỗi người tham dự là một thẻ =====
  const renderCheckinToggle = (item) => {
    const checkedIn = item.Status_ticket === 'checked-in';
    if (item.Status_ticket === 'lock') {
      return <div title="Hệ thống đã khóa" className="p-1"><i className="ph ph-lock-simple font-bold text-red-600 text-lg"></i></div>;
    }
    return (
      <button
        type="button"
        onClick={() => handleToggleClick(item.Ticket_id, item.Status_ticket)}
        disabled={!can('ticket.checkin')}
        className={`relative inline-flex h-7 w-12 shrink-0 cursor-pointer disabled:cursor-not-allowed disabled:opacity-40 rounded-full border-2 border-transparent transition-colors duration-200 ease-in-out focus:outline-none ${checkedIn ? 'bg-green-500' : 'bg-gray-300'}`}
        title={checkedIn ? 'Gạt để hủy check-in' : 'Gạt để check-in'}
      >
        <span className={`pointer-events-none inline-block h-6 w-6 transform rounded-full bg-white shadow ring-0 transition duration-200 ease-in-out ${checkedIn ? 'translate-x-5' : 'translate-x-0'}`} />
      </button>
    );
  };

  const renderMobileCard = (item) => {
    const checkedIn = item.Status_ticket === 'checked-in';
    const subtitle = [item.Role, item.Position, item.Company].filter(Boolean).join(' · ');
    return (
      <div key={item.ticket_record_id || item.Ticket_id} className="border border-gray-200 rounded-lg p-3 bg-white">
        <div className="flex items-start gap-3">
          <span className="relative inline-block shrink-0">
            <img
              src={item.Avatar_url || avatarFallback(item.Fullname, 'ff0000')}
              alt="avatar"
              className="w-11 h-11 object-cover rounded-full border border-gray-200 block"
              onError={(e) => { e.target.src = avatarFallback(item.Fullname, 'ff0000'); }}
            />
            <TierStar tier={item.Guest_tier} />
          </span>
          <div className="flex-1 min-w-0">
            <div className="font-bold text-[14px] text-gray-800 break-words leading-snug">{item.Fullname || '-'}</div>
            <span className="mt-0.5 inline-block bg-blue-50 text-[#1e3a8a] border border-blue-100 px-1.5 py-0.5 rounded text-[10.5px] font-mono font-bold tracking-wide break-all">
              {item.Ticket_id || '-'}
            </span>
            {subtitle && <div className="mt-1 text-[12px] text-gray-600 leading-snug break-words">{subtitle}</div>}
          </div>
          <div className="shrink-0 flex flex-col items-center gap-0.5">
            {renderCheckinToggle(item)}
            <span className={`text-[10px] font-bold ${checkedIn ? 'text-green-600' : 'text-gray-400'}`}>{checkedIn ? 'Đã check-in' : 'Chưa check-in'}</span>
          </div>
        </div>

        <div className="mt-2 flex flex-wrap items-center gap-1.5">
          {item.Attendee_type && (
            <span className={`text-[11px] font-bold px-2 py-0.5 rounded whitespace-nowrap ${item.Attendee_type === 'member' ? 'bg-blue-50 text-[#1e3a8a]' : 'bg-gray-100 text-gray-600'}`}>
              {TYPE_LABEL[item.Attendee_type]}
            </span>
          )}
          {isSpecialTier(item.Guest_tier) && (
            <span className={`text-[11px] font-bold px-2 py-0.5 rounded whitespace-nowrap ${tierBadgeClass(item.Guest_tier)}`}>{tierLabel(item.Guest_tier)}</span>
          )}
          {parseInviteLinks(item.Invite_links).length > 0 && (
            <span className="text-[11px] font-bold px-2 py-0.5 rounded bg-green-50 text-green-700 whitespace-nowrap flex items-center gap-1">
              <i className="ph ph-envelope-simple-open"></i> Có thiệp
            </span>
          )}
          {item.Attend_gala ? (
            <>
              <span className={`text-[11px] font-bold px-2 py-0.5 rounded whitespace-nowrap ${!(item.Gala_fee > 0) ? 'bg-purple-100 text-purple-700' : item.Paid_at ? 'bg-green-100 text-green-700' : 'bg-amber-100 text-amber-700'}`}>
                {!(item.Gala_fee > 0) ? 'Không thu' : item.Paid_at ? 'Đã thanh toán' : 'Chưa thanh toán'}
              </span>
              <span className="text-[11px] font-mono text-gray-500">{fmtMoney(item.Gala_fee)}</span>
            </>
          ) : (
            <span className="text-[11px] font-bold px-2 py-0.5 rounded bg-gray-100 text-gray-500 whitespace-nowrap">Không tham gia</span>
          )}
        </div>

        <div className="mt-2 flex items-end justify-between gap-2">
          <div className="min-w-0 text-[11.5px] text-gray-500 leading-relaxed">
            {item.Phone && <div><a href={`tel:${item.Phone}`} className="font-mono text-[#1e3a8a] font-semibold">{item.Phone}</a></div>}
            {item.Email && <div className="truncate">{item.Email}</div>}
            <div>Đăng ký {formatDateTime(item.Registered_at)}{checkedIn ? ` · Check-in ${formatDateTime(item.Checked_in_at)}` : ''}</div>
          </div>
          {can('ticket.pay', 'ticket.edit') && (
            <button
              type="button"
              onClick={() => openTicketModal(item)}
              className="shrink-0 flex items-center gap-1 px-3 py-2 rounded-md border border-[#1e3a8a] text-[#1e3a8a] text-[12px] font-bold bg-white cursor-pointer"
            >
              <i className="ph ph-pencil-simple text-sm"></i> Sửa
            </button>
          )}
        </div>
      </div>
    );
  };

  return (
    <div className="font-sans w-full md:h-full flex flex-col gap-4 animate-fade-in">
      
      {/* KHỐI POP-UP XÁC NHẬN HOẶC CHÀO MỪNG LED */}
      {confirmModal.isOpen && (
        <div className="fixed inset-0 z-[110] flex items-center justify-center bg-black/50 backdrop-blur-sm animate-fade-in px-4">
          <div className="bg-white rounded-xl shadow-2xl border border-gray-200 p-7 w-full max-w-lg transform transition-all scale-100">
            
            {confirmModal.stage === 'confirm' ? (
              <>
                <div className={`flex items-center justify-center w-14 h-14 rounded-full mx-auto mb-4 border ${
                  confirmModal.nextStatus === 'checked-in' ? 'bg-green-50 text-green-600 border-green-100' : 'bg-red-50 text-red-600 border-red-100'
                }`}>
                  <i className={`ph text-3xl ${confirmModal.nextStatus === 'checked-in' ? 'ph-check-circle' : 'ph-warning-circle'}`}></i>
                </div>
                
                <h3 className="text-lg font-bold text-gray-900 text-center mb-2">
                  {confirmModal.nextStatus === 'checked-in' ? 'Xác nhận check-in' : 'Xác nhận hủy check-in'}
                </h3>
                
                <p className="text-sm text-gray-600 text-center mb-6 leading-relaxed">
                  Bạn có chắc chắn muốn {confirmModal.nextStatus === 'checked-in' ? 'cập nhật trạng thái thành' : 'hủy trạng thái'} <span className={`font-bold whitespace-nowrap ${confirmModal.nextStatus === 'checked-in' ? 'text-green-600' : 'text-red-600'}`}>{confirmModal.nextStatus === 'checked-in' ? 'Đã check-in ' : 'Chưa check-in '}</span>
                  cho mã vé <span className="font-mono font-bold text-[#1e3a8a] whitespace-nowrap">{confirmModal.ticketId}</span>
                  {confirmModal.guestName && <> (<span className="font-bold text-gray-800">{confirmModal.guestName}</span>)</>}?
                </p>
                
                <div className="flex items-center gap-3">
                  <button 
                    type="button"
                    disabled={isConfirmLoading}
                    onClick={() => setConfirmModal({ isOpen: false, ticketId: null, currentStatus: null, nextStatus: null, stage: 'confirm', guestInfo: null })}
                    className="flex-1 py-2.5 px-4 bg-gray-100 hover:bg-gray-200 text-gray-700 font-semibold rounded-lg transition-colors disabled:opacity-50"
                  >
                    Đóng
                  </button>
                  <button 
                    type="button"
                    disabled={isConfirmLoading}
                    onClick={executeToggleAPI}
                    className={`flex-1 py-2.5 px-4 font-semibold rounded-lg transition-colors flex items-center justify-center gap-2 disabled:opacity-80 disabled:cursor-not-allowed text-white shadow-sm ${
                      confirmModal.nextStatus === 'checked-in' ? 'bg-green-600 hover:bg-green-700' : 'bg-red-600 hover:bg-red-700'
                    }`}
                  >
                    {isConfirmLoading ? (
                      <><i className="ph ph-spinner animate-spin text-lg"></i> Đang xử lý</>
                    ) : (
                      'Xác nhận'
                    )}
                  </button>
                </div>
              </>
            ) : (
              <>
                <div className="flex items-center justify-center w-14 h-14 rounded-full mx-auto mb-4 border bg-green-50 text-green-600 border-green-100">
                  <i className="ph text-3xl ph-check-circle"></i>
                </div>
                
                <h3 className="text-xl font-bold text-gray-900 text-center mb-1">Xác thực thành công</h3>
                <p className="text-sm text-gray-400 text-center mb-4">
                  Mã số vé: <span className="font-mono font-bold text-[#1e3a8a]">{confirmModal.ticketId}</span>
                </p>

                {confirmModal.guestInfo && (
                  <div className="bg-gray-50 border border-gray-100 rounded-xl p-4 flex items-center gap-4 mb-6 text-left">
                    <img
                      src={confirmModal.guestInfo.Avatar_url || avatarFallback(confirmModal.guestInfo.Fullname, 'ff0000')}
                      alt="avatar"
                      className="w-16 h-16 rounded-full object-cover border border-gray-200 flex-shrink-0"
                      onError={(e) => { e.target.src = avatarFallback(confirmModal.guestInfo.Fullname, 'ff0000'); }}
                    />
                    <div className="min-w-0 flex-1">
                      <p className="text-base font-black text-gray-900 truncate">
                        {confirmModal.guestInfo.Fullname || 'Người tham dự'}
                      </p>
                      <p className="text-sm font-semibold text-gray-500 line-clamp-2 mt-0.5">
                        {confirmModal.guestInfo.Role || 'Khách mời'}
                      </p>
                      <p className="text-sm text-gray-600 truncate mt-0.5">
                        {confirmModal.guestInfo.Position || 'Chưa cập nhật chức vụ'}
                      </p>
                      <p className="text-sm font-bold text-[#1e3a8a] truncate mt-0.5">
                        {confirmModal.guestInfo.Company || 'Chưa cập nhật đơn vị'}
                      </p>
                      <div className="mt-2 pt-2 border-t border-gray-200 space-y-1">
                        <p className="text-sm m-0">
                          <span className="text-gray-400">Gala: </span>
                          <span className="font-bold text-gray-700">
                            {confirmModal.guestInfo.Attend_gala ? 'Tham dự' : 'Không tham dự'}
                          </span>
                        </p>
                        <p className="text-sm font-bold m-0">
                          {!confirmModal.guestInfo.Attend_gala ? (
                            <span className="text-gray-400">---</span>
                          ) : !confirmModal.guestInfo.Gala_fee ? (
                            <span className="text-blue-600">Miễn phí</span>
                          ) : confirmModal.guestInfo.Paid_at ? (
                            <span className="text-green-600">Đã thanh toán: {fmtMoney(confirmModal.guestInfo.Gala_fee)}</span>
                          ) : (
                            <span className="text-red-600">Chưa thanh toán: {fmtMoney(confirmModal.guestInfo.Gala_fee)}</span>
                          )}
                        </p>
                      </div>
                    </div>
                  </div>
                )}
                
                <div className="flex items-center gap-3">
                  <button 
                    type="button"
                    disabled={isConfirmLoading}
                    onClick={() => setConfirmModal({ isOpen: false, ticketId: null, currentStatus: null, nextStatus: null, stage: 'confirm', guestInfo: null })}
                    className="flex-1 py-3 px-4 bg-gray-100 hover:bg-gray-200 text-gray-700 font-semibold rounded-lg transition-colors disabled:opacity-50 text-sm"
                  >
                    Bỏ qua
                  </button>
                  <button
                    type="button"
                    disabled={isConfirmLoading}
                    onClick={() => handleWelcomeLedFromModal(confirmModal.guestInfo)}
                    className="flex-[2] py-3 px-4 bg-[#1e3a8a] hover:bg-[#172554] text-white font-bold rounded-lg transition-colors flex items-center justify-center gap-2 disabled:opacity-80 disabled:cursor-not-allowed text-sm shadow-sm"
                  >
                    {isConfirmLoading ? (
                      <><i className="ph ph-spinner animate-spin text-sm"></i> Đang đẩy LED...</>
                    ) : (
                      <><i className="ph ph-hand-waving text-base"></i> Chào mừng</>
                    )}
                  </button>
                </div>
              </>
            )}

          </div>
        </div>
      )}

      {toastNode}

      {/* MODAL THÊM NGƯỜI THAM DỰ THỦ CÔNG (nhiều dòng 1 lần, tạo vé 'registered' ngay) */}
      {ticketModal.open && ticketModal.form && (() => {
        const f = ticketModal.form;
        const item = ticketModal.item;
        const showPerson = can('ticket.edit');
        const showTicket = can('ticket.pay');
        const galaOn = f.Attend_gala;

        // style ô nhập: ô đã sửa đổi nền vàng
        const inp = (k) =>
          `w-full border rounded-lg px-3 py-2 md:py-1.5 text-sm transition-colors focus:outline-none focus:ring-1 focus:ring-blue-300 disabled:bg-gray-100 disabled:text-gray-400 disabled:cursor-not-allowed ${
            isChanged(k) ? 'bg-amber-50 border-amber-400' : 'bg-white border-gray-300'
          }`;
        const lbl = (text, k, restoreKeys) => (
          <div className="flex items-center justify-between mb-1 h-4">
            <span className={`text-[11px] font-bold uppercase tracking-wide truncate ${isChanged(k) ? 'text-amber-700' : 'text-gray-500'}`}>{text}</span>
            {isChanged(k) && (
              <button
                type="button"
                onClick={() => restoreFields(restoreKeys || [k])}
                className="shrink-0 text-[10px] font-bold text-amber-700 hover:underline flex items-center gap-0.5 cursor-pointer"
                title="Trả về giá trị ban đầu"
              >
                <i className="ph ph-arrow-counter-clockwise"></i> Khôi phục
              </button>
            )}
          </div>
        );
        const card = 'bg-slate-50 border border-blue-100 rounded-xl p-3 space-y-2.5';
        const cardTitle = (icon, text, right) => (
          <div className="flex items-center justify-between">
            <h4 className="text-[11px] font-extrabold text-blue-600 uppercase tracking-wider m-0 flex items-center gap-1.5">
              <i className={`ph ${icon} text-sm`}></i> {text}
            </h4>
            {right}
          </div>
        );
        const readonlyBox = 'w-full border border-gray-200 bg-gray-100 text-gray-500 rounded-lg px-3 py-2 md:py-1.5 text-sm';
        // Ảnh chân dung: mặc định khóa, chỉ sửa link (tải ảnh làm ở Thư viện Media rồi dán link vào đây)
        const avatarSrc = f.Avatar_url || avatarFallback(f.Fullname, 'ff0000');
        const avatarBlock = (
          <div className="sm:shrink-0 sm:w-32">
            {lbl('Ảnh', 'Avatar_url')}
            <div className={`relative w-24 h-24 sm:w-32 sm:h-32 rounded-xl overflow-hidden border-2 bg-gray-100 ${isChanged('Avatar_url') ? 'border-amber-400' : 'border-gray-200'}`}>
              <img
                src={avatarSrc} alt="Ảnh chân dung" className="w-full h-full object-cover"
                onError={(e) => { e.target.src = avatarFallback(f.Fullname, 'ff0000'); }}
              />
            </div>
          </div>
        );
        const invOrig = ticketModal.orig.Invite_status;
        const inviteLinks = parseInviteLinks(item?.Invite_links);
        const invOptions = ['todo', 'pending', ...(['todo', 'pending'].includes(invOrig) ? [] : [invOrig])];
        const sectionRestore = (keys) => keys.some(isChanged) && (
          <button type="button" onClick={() => restoreFields(keys)}
            className="text-[10px] font-bold text-amber-700 hover:underline flex items-center gap-0.5 cursor-pointer">
            <i className="ph ph-arrow-counter-clockwise"></i> Khôi phục phần này
          </button>
        );

        return (
          <>
          <div className="fixed inset-0 bg-black/50 z-50 flex items-center justify-center p-2 sm:p-4" onClick={closeTicketModal}>
            <div className="bg-white rounded-2xl shadow-2xl w-full max-w-5xl max-h-[98vh] flex flex-col overflow-hidden" onClick={e => e.stopPropagation()}>

              {/* Tiêu đề */}
              <div className="px-3 sm:px-6 py-3 bg-white border-b border-gray-100 shrink-0 flex items-center justify-between gap-3">
                <div className="min-w-0">
                  <h3 className="text-lg font-extrabold text-gray-800 m-0 flex items-center gap-2 font-mono truncate">
                    <i className="ph ph-ticket text-blue-600"></i> {item?.Ticket_id}
                  </h3>
                  <p className="text-xs text-gray-500 m-0">Chi tiết vé và người tham dự</p>
                </div>
                {isDirty ? (
                  <span className="shrink-0 text-[11px] font-bold px-2.5 py-1 rounded-full bg-amber-100 text-amber-700">
                    Đã sửa {changedKeys.length} mục
                  </span>
                ) : (
                  <span className="shrink-0 text-[11px] font-semibold px-2.5 py-1 rounded-full bg-gray-100 text-gray-400">
                    Chưa có thay đổi
                  </span>
                )}
              </div>

              {/* Nội dung */}
              <div className="px-3 sm:px-6 py-3 space-y-2.5 overflow-y-auto bg-gradient-to-b from-slate-50 to-blue-50/40">

                {/* Thông tin hệ thống + thiệp mời */}
                <div className={card}>
                  {cardTitle('ph-info', 'Thông tin hệ thống và thiệp mời')}
                  <div className="grid grid-cols-2 md:grid-cols-4 gap-3">
                    <div>
                      <span className="block text-[11px] font-bold uppercase tracking-wide text-gray-500 mb-1 h-4">Đăng ký lúc</span>
                      <div className={readonlyBox}>{formatDateTime(item?.Registered_at)}</div>
                    </div>
                    <div>
                      <span className="block text-[11px] font-bold uppercase tracking-wide text-gray-500 mb-1 h-4">Check-in lúc</span>
                      <div className={readonlyBox}>{item?.Checked_in_at ? formatDateTime(item.Checked_in_at) : 'Chưa check-in'}</div>
                    </div>
                    <div>
                      {lbl('Thiệp mời', 'Invite_status')}
                      {showPerson ? (
                        <select
                          value={f.Invite_status}
                          disabled={invOrig === 'doing'}
                          onChange={e => setTicketForm({ Invite_status: e.target.value })}
                          className={inp('Invite_status')}
                          title={invOrig === 'doing' ? 'Thiệp đang được gửi, chưa thể đổi' : 'Chỉ đặt được Chưa gửi hoặc Tạm giữ; Chờ gửi, Đã gửi, Gửi lỗi do hệ thống ghi'}
                        >
                          {invOptions.map(v => (
                            <option key={v} value={v}>
                              {INVITE_LABEL[v]}{v === invOrig && !['todo', 'pending'].includes(v) ? ' (hiện tại)' : ''}
                            </option>
                          ))}
                        </select>
                      ) : (
                        <div className={readonlyBox}>{INVITE_LABEL[f.Invite_status] || f.Invite_status}</div>
                      )}
                    </div>
                    <div>
                      <span className="block text-[11px] font-bold uppercase tracking-wide text-gray-500 mb-1 h-4">Gửi lần cuối lúc</span>
                      <div className={readonlyBox}>{item?.Invite_sent_at ? formatDateTime(item.Invite_sent_at) : '-'}</div>
                    </div>
                    <div className="col-span-2 md:col-span-4">
                      <span className="block text-[11px] font-bold uppercase tracking-wide text-gray-500 mb-1 h-4">Link thiệp mời</span>
                      {inviteLinks.length > 0 ? (
                        <InviteLinkList links={inviteLinks} onCopy={onLinkCopied} />
                      ) : (
                        <div className={readonlyBox}>Chưa có link</div>
                      )}
                    </div>
                  </div>
                </div>

                {/* Người tham dự */}
                {showPerson && (
                  <div className={card}>
                    {cardTitle('ph-user', 'Người tham dự', sectionRestore(PERSON_FIELDS))}

                    <div className="flex flex-col sm:flex-row gap-3 sm:gap-4">
                    {avatarBlock}
                    <div className="flex-1 min-w-0 grid grid-cols-2 md:grid-cols-4 gap-3 content-start">
                      <div className="col-span-2">
                        {lbl('Họ tên *', 'Fullname')}
                        <input type="text" value={f.Fullname} onChange={e => setTicketForm({ Fullname: e.target.value })} className={inp('Fullname')} />
                      </div>
                      <div className="col-span-2 md:col-span-1">
                        {lbl('Xưng hô', isChanged('Gender') ? 'Gender' : 'Honorific', ['Gender', 'Honorific'])}
                        {/* Chọn "Khác" thì chính ô này thành ô gõ để tự ghi danh xưng (Senator, TS...), tối đa 20 ký tự */}
                        <HonorificBox
                          gender={f.Gender || ''} honorific={f.Honorific || ''}
                          onChange={setTicketForm} className={inp(isChanged('Honorific') ? 'Honorific' : 'Gender')}
                        />
                      </div>
                      <div>
                        {lbl('Tên gọi khác', 'Alt_name')}
                        <input type="text" value={f.Alt_name} onChange={e => setTicketForm({ Alt_name: e.target.value })} className={inp('Alt_name')} />
                      </div>

                      <div className="col-span-2 md:col-span-1">
                        {lbl('Số điện thoại', 'Phone')}
                        <input type="text" inputMode="tel" value={f.Phone} onChange={e => setTicketForm({ Phone: e.target.value })} className={inp('Phone') + ' font-mono'} />
                      </div>
                      <div className="col-span-2 md:col-span-1">
                        {lbl('Email', 'Email')}
                        <input type="email" value={f.Email} onChange={e => setTicketForm({ Email: e.target.value })} className={inp('Email')} />
                      </div>
                      <div className="col-span-2">
                        {lbl('Vai trò tại các hiệp hội', 'Role')}
                        <input type="text" value={f.Role} onChange={e => setTicketForm({ Role: e.target.value })} className={inp('Role')} />
                      </div>

                      <div className="col-span-2">
                        {lbl('Chức vụ', 'Position')}
                        <input type="text" value={f.Position} onChange={e => setTicketForm({ Position: e.target.value })} className={inp('Position')} />
                      </div>
                      <div className="col-span-2">
                        {lbl('Đơn vị / Công ty', 'Company')}
                        <input type="text" value={f.Company} onChange={e => setTicketForm({ Company: e.target.value })} className={inp('Company')} />
                      </div>

                      <div className="col-span-2">
                        {lbl('Ghi chú', 'Note')}
                        <input type="text" value={f.Note} onChange={e => setTicketForm({ Note: e.target.value })} className={inp('Note')} />
                      </div>
                      <div className="col-span-2">
                        {lbl('Link ảnh chân dung', 'Avatar_url')}
                        <div className="flex gap-2">
                          <input
                            type="text" value={f.Avatar_url} disabled={!avatarUnlocked}
                            onChange={e => setTicketForm({ Avatar_url: e.target.value })}
                            placeholder={avatarUnlocked ? 'Dán link ảnh từ Thư viện Media (https://...)' : 'Đang khóa — bấm ổ khóa bên phải để sửa'}
                            className={inp('Avatar_url')}
                          />
                          <button
                            type="button"
                            onClick={() => (avatarUnlocked ? setAvatarUnlocked(false) : (setAvatarPickMode(false), setAvatarConfirmOpen(true)))}
                            className={`shrink-0 w-[38px] rounded-lg border flex items-center justify-center cursor-pointer transition-colors ${
                              avatarUnlocked ? 'bg-amber-50 border-amber-400 text-amber-600 hover:bg-amber-100' : 'bg-white border-gray-300 text-gray-600 hover:bg-gray-50'
                            }`}
                            title={avatarUnlocked ? 'Khóa lại ảnh' : 'Mở khóa để sửa ảnh'}
                          >
                            <i className={`ph text-base ${avatarUnlocked ? 'ph-lock-simple-open' : 'ph-lock-simple'}`}></i>
                          </button>
                          {can('media.manage') && (
                            <button
                              type="button"
                              onClick={pickAvatar}
                              className="shrink-0 w-[38px] rounded-lg border bg-[#1e3a8a] border-[#1e3a8a] text-white hover:bg-[#172554] flex items-center justify-center cursor-pointer transition-colors"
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
                  </div>
                )}

                {/* Vé / Gala */}
                {showTicket && (
                  <div className={card}>
                    {cardTitle('ph-ticket', 'Vé và Gala', sectionRestore(TICKET_FIELDS))}

                    <div className="grid grid-cols-2 md:grid-cols-6 gap-3">
                      <div>
                        {lbl('Tư cách', 'Attendee_type')}
                        <select value={f.Attendee_type} onChange={e => onTicketTypeChange(e.target.value)} className={inp('Attendee_type')}>
                          <option value="">— Chưa xác định —</option>
                          <option value="member">Hội viên</option>
                          <option value="guest">Khách</option>
                        </select>
                      </div>

                      <div>
                        {lbl('Hạng khách', 'Guest_tier')}
                        <select value={f.Guest_tier} onChange={e => setTicketForm({ Guest_tier: e.target.value })} className={inp('Guest_tier')}>
                          {TIERS.map(t => <option key={t.value} value={t.value}>{t.label}</option>)}
                          {!TIERS.some(t => t.value === f.Guest_tier) && <option value={f.Guest_tier}>{tierLabel(f.Guest_tier)}</option>}
                        </select>
                      </div>

                      <div>
                        {lbl('Gala Dinner', 'Attend_gala')}
                        <label className={`flex items-center gap-2 border rounded-lg px-3 py-2 text-sm font-semibold cursor-pointer select-none transition-colors ${
                          isChanged('Attend_gala') ? 'bg-amber-50 border-amber-400 text-amber-800' : 'bg-white border-gray-300 text-gray-700'
                        }`}>
                          <input
                            type="checkbox"
                            checked={galaOn}
                            onChange={e => onTicketGalaToggle(e.target.checked)}
                            className="w-4 h-4"
                          />
                          Tham gia
                        </label>
                      </div>

                      <div>
                        {lbl('Số tiền Gala (đ)', 'Gala_fee')}
                        <input
                          type="number" min="0" step="1000" disabled={!galaOn}
                          value={f.Gala_fee}
                          onChange={e => setTicketForm({ Gala_fee: e.target.value })}
                          className={inp('Gala_fee') + ' font-mono'}
                        />
                      </div>

                      <div>
                        {lbl('Thanh toán', 'Paid')}
                        <select
                          value={f.Paid ? '1' : '0'} disabled={!galaOn}
                          onChange={e => setTicketForm({ Paid: e.target.value === '1' })}
                          className={inp('Paid')}
                        >
                          <option value="0">Chưa thanh toán</option>
                          <option value="1">Thanh toán</option>
                        </select>
                      </div>

                      <div>
                        <span className="block text-[11px] font-bold uppercase tracking-wide text-gray-500 mb-1 h-4">Thanh toán lúc</span>
                        <div className={readonlyBox}>
                          {galaOn && f.Paid
                            ? (item?.Paid_at ? formatDateTime(item.Paid_at) : 'Ghi nhận khi lưu')
                            : '-'}
                        </div>
                      </div>
                    </div>
                  </div>
                )}
              </div>

              {/* Chân: Khôi phục / Đóng / Lưu */}
              <div className="px-3 sm:px-6 py-3 border-t border-gray-100 bg-white flex flex-wrap items-center justify-between gap-2 shrink-0">
                <button
                  type="button" onClick={restoreAll} disabled={!isDirty || isTicketSaving}
                  className="px-3 py-2 rounded-lg text-sm font-semibold text-amber-700 hover:bg-amber-50 disabled:text-gray-300 disabled:hover:bg-transparent disabled:cursor-not-allowed flex items-center gap-1.5 cursor-pointer"
                >
                  <i className="ph ph-arrow-counter-clockwise"></i> Khôi phục tất cả
                </button>
                <div className="flex items-center gap-2">
                  <button
                    type="button" onClick={closeTicketModal} disabled={isTicketSaving}
                    className="px-4 py-2 rounded-lg text-sm font-semibold text-gray-600 hover:bg-gray-100 cursor-pointer"
                  >
                    Đóng
                  </button>
                  <button
                    type="button" onClick={saveTicketModal} disabled={!isDirty || isTicketSaving}
                    className="px-5 py-2 rounded-lg text-sm font-bold bg-[#1e3a8a] text-white hover:bg-[#172554] disabled:bg-gray-200 disabled:text-gray-400 disabled:cursor-not-allowed cursor-pointer transition-colors"
                  >
                    {isTicketSaving ? 'Đang lưu…' : isDirty ? `Lưu thay đổi (${changedKeys.length})` : 'Lưu'}
                  </button>
                </div>
              </div>
            </div>
          </div>

          {avatarConfirmOpen && (
            <div className="fixed inset-0 bg-black/60 z-[60] flex items-center justify-center p-4" onClick={() => setAvatarConfirmOpen(false)}>
              <div className="bg-white rounded-xl shadow-2xl w-full max-w-sm p-5" onClick={e => e.stopPropagation()}>
                <div className="flex items-start gap-3">
                  <div className="shrink-0 w-10 h-10 rounded-full bg-amber-100 text-amber-600 flex items-center justify-center">
                    <i className="ph ph-lock-simple-open text-xl"></i>
                  </div>
                  <div>
                    <h4 className="text-base font-bold text-gray-800 m-0">Chỉnh sửa ảnh chân dung?</h4>
                    <p className="text-sm text-gray-600 m-0 mt-1 leading-relaxed">
                      {avatarPickMode
                        ? 'Ảnh do người đăng ký tự gửi. Bạn xác nhận muốn thay bằng ảnh chọn hoặc tải lên từ Thư viện Media?'
                        : 'Ảnh do người đăng ký tự gửi, bạn có muốn thay đổi link ảnh khác?'}
                    </p>
                  </div>
                </div>
                <div className="flex justify-end gap-2 mt-5">
                  <button type="button" onClick={() => setAvatarConfirmOpen(false)}
                    className="px-4 py-2 rounded-lg text-sm font-semibold text-gray-600 hover:bg-gray-100 cursor-pointer">Hủy</button>
                  <button type="button" onClick={() => { setAvatarConfirmOpen(false); if (avatarPickMode) openAvatarLibrary(); else setAvatarUnlocked(true); }}
                    className="px-4 py-2 rounded-lg text-sm font-bold bg-[#1e3a8a] text-white hover:bg-[#172554] cursor-pointer">{avatarPickMode ? 'Chọn ảnh khác' : 'Mở khóa'}</button>
                </div>
              </div>
            </div>
          )}
          </>
        );
      })()}

      {isAddModalOpen && (
        <GuestAddModal
          eventId={eventId}
          onClose={() => setIsAddModalOpen(false)}
          onAdded={(added) => {
            setRegistrations(prev => [...added, ...prev.filter(r => !added.some(a => a.Ticket_id === r.Ticket_id))]);
            setIsAddModalOpen(false);
            showToast(`Đã thêm ${added.length} khách`, 'success');
          }}
        />
      )}

      <div className="bg-white p-3 sm:p-4 rounded-xl shadow-sm border border-gray-100 relative md:overflow-hidden flex flex-col gap-4 md:flex-1 md:min-h-0">

        <div className="shrink-0 pb-3 border-b border-gray-200 flex flex-col lg:flex-row items-start lg:items-center justify-between gap-3">
          {/* Tiêu đề trang đã có trên thanh trên cùng nên không lặp lại ở đây; chỉ còn nút Công cụ trên điện thoại */}
          <div className="md:hidden flex items-center justify-end gap-2 w-full">
            <button
              type="button"
              onClick={() => setPanelOpen(o => !o)}
              aria-expanded={panelOpen}
              className="md:hidden relative shrink-0 h-8 px-2.5 rounded border border-gray-300 bg-white text-gray-700 text-[13px] font-semibold flex items-center gap-1.5 active:bg-gray-100"
            >
              <i className="ph ph-sliders-horizontal text-base"></i>
              {panelOpen ? 'Thu gọn' : 'Công cụ'}
              <i className={`ph ph-caret-down text-xs transition-transform ${panelOpen ? 'rotate-180' : ''}`}></i>
              {!panelOpen && (typeFilter !== 'all' || tierFilter !== 'all' || galaFilter !== 'all') && (
                <span className="absolute -top-1 -right-1 w-2.5 h-2.5 rounded-full bg-amber-500 ring-2 ring-white" aria-label="Đang lọc"></span>
              )}
            </button>
          </div>

          {/* Điện thoại, đang thu gọn: một dòng tóm tắt thay cho các thẻ số liệu */}
          {!panelOpen && (
            <div className="md:hidden w-full text-[12.5px] font-semibold text-gray-500 font-mono">
              {loading
                ? <SkVal>{'00 vé · đã check-in 0 · chưa 00'}</SkVal>
                : `${stats.total} vé · đã check-in ${stats.checkedIn} · chưa ${stats.registered}`}
            </div>
          )}

          <div className={`${panelOpen ? 'flex' : 'hidden'} md:flex items-center gap-2 w-full lg:w-auto bg-gray-50 p-1 rounded-lg border border-gray-200`}>
            <div className="flex items-center gap-1.5">
              <span className="text-[11px] font-bold text-gray-500 uppercase tracking-wider pl-2">Event ID:</span>
              <input 
                type="text" 
                value={searchEventIdInput}
                disabled={isEventIdLocked}
                onChange={e => setSearchEventIdInput(e.target.value)}
                placeholder="Mã sự kiện..." 
                className={`px-2 py-1 border rounded text-xs font-mono font-bold w-32 focus:outline-none transition-colors ${
                  isEventIdLocked 
                    ? 'bg-gray-200 text-gray-600 border-gray-300 cursor-not-allowed' 
                    : 'bg-white text-gray-900 border-gray-400 focus:border-[#1e3a8a]'
                }`}
              />
            </div>
            <button
              type="button"
              onClick={handleEventIdAction}
              className={`px-3 py-1 text-xs font-bold rounded transition-colors active:scale-95 flex items-center gap-1 ${
                isEventIdLocked 
                  ? 'bg-white border border-gray-300 text-gray-700 hover:bg-[#1e3a8a] hover:text-white hover:border-[#1e3a8a]' 
                  : 'bg-[#1e3a8a] text-white border border-[#1e3a8a] hover:bg-[#172554]'
              }`}
            >
              {isEventIdLocked ? <><i className="ph ph-lock-key-open"></i> Mở khóa</> : <><i className="ph ph-magnifying-glass"></i> Tìm</>}
            </button>
          </div>

          <div className="shrink-0 w-full sm:w-auto grid grid-cols-2 sm:flex sm:flex-wrap items-center gap-2">
            {can('ticket.add') && (
              <button
                type="button"
                onClick={openAddModal}
                className="w-full sm:w-auto bg-green-600 text-white hover:bg-green-700 transition-colors px-3 py-1.5 rounded text-xs font-semibold flex items-center justify-center gap-1.5 shadow-sm active:scale-95 cursor-pointer"
              >
                <i className="ph ph-user-plus text-base"></i> Thêm
              </button>
            )}

            {can('ticket.checkin') && (
              <Link
                  to={`/event/scanner/${eventId}`}
                  className="w-full sm:w-auto bg-gray-800 text-white hover:bg-black transition-colors px-3 py-1.5 rounded text-xs font-semibold flex items-center justify-center gap-1.5 shadow-sm active:scale-95"
                >
                  <i className="ph ph-qr-code text-base"></i> Check-in QR
              </Link>
            )}
            
            {can('led.use') && (
              <Link
                to={`/event/quick-welcome/${eventId}`}
                className={`w-full sm:w-auto bg-amber-500 text-white hover:bg-amber-600 transition-colors px-3 py-1.5 rounded text-xs font-semibold ${panelOpen ? 'flex' : 'hidden'} md:flex items-center justify-center gap-1.5 shadow-sm active:scale-95 whitespace-nowrap`}
                title="Chào mừng nhanh khách không đăng ký (không lưu danh sách)"
              >
                <i className="ph ph-hand-waving text-base"></i> Chào nhanh
              </Link>
            )}

            {can('led.use') && (
              <Link 
                to={selectedGate ? `/event/led-screen/${eventId}/${selectedGate}` : `/event/led-screen/${eventId}`} 
                target="_blank"
                className={`w-full sm:w-auto bg-white text-[#1e3a8a] hover:bg-[#1e3a8a] hover:text-white border border-[#1e3a8a] transition-colors px-3 py-1.5 rounded text-xs font-semibold ${panelOpen ? 'flex' : 'hidden'} md:flex items-center justify-center gap-1.5 shadow-sm active:scale-95`}
                title="Mở màn hình LED ở tab mới"
              >
                <i className="ph ph-monitor-play text-base"></i> Màn hình LED
              </Link>
            )}

            <Link 
              to="/event" 
              className={`col-span-2 sm:col-span-1 w-full sm:w-auto bg-gray-100 hover:bg-[#1e3a8a] hover:text-white hover:border-[#1e3a8a] border border-gray-200 transition-colors px-3 py-1.5 rounded text-xs font-semibold text-gray-700 ${panelOpen ? 'flex' : 'hidden'} md:flex items-center justify-center gap-1.5 shadow-sm active:scale-95`}
            >
              <i className="ph ph-arrow-left"></i> Quay lại danh sách
            </Link>
          </div>
        </div>

        {/* Số liệu gọn một hàng: cụm check-in | cụm thanh toán Gala (hai cơ chế khác nhau nên có vạch ngăn) */}
        <div className={`shrink-0 ${panelOpen ? 'flex' : 'hidden'} md:flex flex-col xl:flex-row xl:items-stretch gap-2 xl:gap-3`}>
          <div className="grid grid-cols-3 gap-2 md:flex md:flex-[3.4] md:gap-2">
            {[
              { label: 'Tổng đăng ký', value: stats.total, color: 'text-gray-800', icon: 'ph-ticket' },
              { label: 'Đã check-in', value: stats.checkedIn, color: 'text-green-600', icon: 'ph-user-check' },
              { label: 'Chưa check-in', value: stats.registered, color: 'text-yellow-600', icon: 'ph-clock' },
            ].map(card => (
              <div key={card.label} className="bg-gray-50 border border-gray-200 py-1.5 px-2 sm:px-3 rounded-lg flex items-center gap-2 md:flex-1 md:min-w-0">
                <i className={`ph ${card.icon} hidden 2xl:block text-lg text-gray-400`}></i>
                <div className="min-w-0">
                  <span className="block text-[9px] sm:text-[10px] font-bold text-gray-400 uppercase tracking-tight sm:tracking-wider leading-tight">{card.label}</span>
                  <span className={`text-base font-black font-mono leading-none ${card.color}`}>{loading ? <SkVal ph="00" /> : card.value}</span>
                </div>
              </div>
            ))}
          </div>

          {can('ticket.pay') && (
            <>
              <div className="hidden xl:block w-px bg-gray-300 self-stretch" aria-hidden="true"></div>
              <div className="grid grid-cols-2 gap-2 md:flex md:flex-[5.4] md:gap-2">
                {[
                  { label: 'Vé dự Gala', value: stats.galaCount, color: 'text-[#1e3a8a]', grow: 'md:flex-1' },
                  { label: 'Đã thu', value: `${stats.paidCount}/${stats.payableCount}`, color: 'text-green-600', grow: 'md:flex-1' },
                  // Số tiền có thể tới hàng trăm triệu nên hai thẻ tiền rộng hơn hai thẻ đếm số
                  { label: 'Tiền đã thu', value: fmtMoney(stats.collected), color: 'text-green-600', grow: 'md:flex-[1.5]' },
                  { label: 'Còn phải thu', value: fmtMoney(stats.expected - stats.collected), color: 'text-amber-600', grow: 'md:flex-[1.5]' },
                ].map(card => (
                  <div key={card.label} className={`bg-gray-50 border border-gray-200 py-1.5 px-3 rounded-lg md:min-w-0 ${card.grow}`}>
                    <span className="block text-[10px] font-bold text-gray-400 uppercase tracking-wider leading-tight">{card.label}</span>
                    <span className={`text-base font-black font-mono leading-none ${card.color}`}>{loading ? <SkVal ph="000.000đ" /> : card.value}</span>
                  </div>
                ))}
              </div>
            </>
          )}
        </div>

        <div className="shrink-0 flex flex-col md:flex-row justify-between items-start md:items-center gap-3">
          <div className="flex flex-col sm:flex-row items-center gap-2 w-full md:w-auto">
            
            <div className="relative w-full sm:w-[280px]">
              <div className="absolute inset-y-0 left-0 pl-2.5 flex items-center pointer-events-none text-gray-400">
                <i className="ph ph-magnifying-glass text-base"></i>
              </div>
              <input
                type="text"
                placeholder="Tìm theo tên, mã vé, chức vụ..."
                value={searchTerm}
                onChange={(e) => setSearchTerm(e.target.value)}
                className="w-full pl-8 pr-7 py-1.5 border border-gray-300 rounded focus:ring-1 focus:ring-blue-100 focus:border-[#1e3a8a] outline-none transition bg-gray-50 focus:bg-white text-xs"
              />
              {searchTerm && (
                <button onClick={() => setSearchTerm('')} className="absolute inset-y-0 right-0 pr-2.5 flex items-center text-gray-400 hover:text-red-600 transition">
                  <i className="ph ph-x-circle text-base"></i>
                </button>
              )}
            </div>

            <button 
              onClick={() => {
                fetchRegistrations(eventId);
                setCountdown(30); // Reset timer khi bấm làm mới thủ công
              }}
              disabled={loading}
              className={`w-full sm:w-auto bg-gray-100 hover:bg-gray-200 text-gray-700 px-3 py-1.5 rounded text-xs font-semibold transition ${panelOpen ? 'flex' : 'hidden'} md:flex items-center justify-center gap-1.5 border border-gray-200 shrink-0`}
            >
              <i className={`ph ph-arrows-clockwise text-base ${loading ? 'animate-spin' : ''}`}></i> Làm mới
            </button>

            <div className={`${panelOpen ? 'flex' : 'hidden'} md:flex items-center gap-1.5 bg-gray-50 p-1 rounded border border-gray-200 w-full sm:w-auto ml-0 sm:ml-2`}>
              <span className="text-[11px] font-bold text-gray-500 uppercase tracking-wider pl-1.5 whitespace-nowrap">Gate:</span>
              <select 
                value={selectedGate}
                disabled={isGateLocked}
                onChange={(e) => setSelectedGate(e.target.value)}
                className={`px-1.5 py-1 border rounded text-xs font-semibold w-24 focus:outline-none transition-colors ${
                  isGateLocked 
                    ? 'bg-gray-200 text-gray-600 border-gray-300 cursor-not-allowed' 
                    : 'bg-white text-gray-900 border-gray-400 focus:border-[#1e3a8a]'
                }`}
              >
                <option value="">Mặc định</option>
                {AVAILABLE_GATES.map(g => (
                  <option key={g.id} value={g.id}>{g.label}</option>
                ))}
              </select>
              <button
                type="button"
                onClick={() => setIsGateLocked(!isGateLocked)}
                className={`px-2 py-1 text-xs font-bold rounded transition-colors active:scale-95 flex items-center gap-1 border ${
                  isGateLocked 
                    ? 'bg-white border-gray-300 text-gray-700 hover:bg-[#1e3a8a] hover:text-white hover:border-[#1e3a8a]' 
                    : 'bg-[#1e3a8a] text-white border-[#1e3a8a] hover:bg-[#172554]'
                }`}
              >
                {isGateLocked ? (
                  <><i className="ph ph-pencil-simple text-sm"></i> Thay đổi</>
                ) : (
                  <><i className="ph ph-check-circle text-sm"></i> Chọn</>
                )}
              </button>
            </div>

          </div>

          <div className="flex flex-wrap items-center gap-2 w-full md:w-auto mt-2 md:mt-0">
          {/* Điện thoại: 2 ô lọc + Xuất Excel ẩn khi thu gọn ("contents" = không thêm khung mới); tab Tất cả / Đã / Chưa luôn hiện */}
          <div className={`${panelOpen ? 'contents' : 'hidden'} md:contents`}>
          <select
            value={typeFilter}
            onChange={(e) => setTypeFilter(e.target.value)}
            className="px-2 py-1.5 border border-gray-300 rounded text-xs font-semibold bg-white focus:outline-none focus:border-[#1e3a8a]"
            title="Lọc theo tư cách"
          >
            <option value="all">Tư cách</option>
            <option value="member">Hội viên</option>
            <option value="guest">Khách</option>
          </select>
          <select
            value={tierFilter}
            onChange={(e) => setTierFilter(e.target.value)}
            className="px-2 py-1.5 border border-gray-300 rounded text-xs font-semibold bg-white focus:outline-none focus:border-[#1e3a8a]"
            title="Lọc theo hạng khách"
          >
            <option value="all">Hạng khách</option>
            {TIERS.map(t => <option key={t.value} value={t.value}>{t.label}</option>)}
          </select>
          <select
            value={galaFilter}
            onChange={(e) => setGalaFilter(e.target.value)}
            className="px-2 py-1.5 border border-gray-300 rounded text-xs font-semibold bg-white focus:outline-none focus:border-[#1e3a8a]"
            title="Lọc theo Gala"
          >
            <option value="all">Tất cả Gala</option>
            <option value="gala">Có dự Gala</option>
            <option value="unpaid">Gala chưa thu tiền</option>
            <option value="paid">Gala đã thu tiền</option>
            <option value="free">Gala không thu</option>
            <option value="nogala">Không dự Gala</option>
          </select>
          <button
            type="button"
            onClick={exportCsv}
            disabled={loading || filteredData.length === 0}
            className="bg-white border border-gray-300 text-gray-700 hover:bg-[#1e3a8a] hover:text-white hover:border-[#1e3a8a] disabled:opacity-50 px-3 py-1.5 rounded text-xs font-semibold flex items-center gap-1.5 transition-colors"
            title="Tải danh sách đang hiển thị (mở được bằng Excel)"
          >
            <i className="ph ph-file-xls text-base"></i> Xuất Excel
          </button>
          </div>
          <div className="flex bg-gray-100 p-1 rounded w-full md:w-auto border border-gray-200">
            {[
              { id: 'all', label: 'Tất cả' },
              { id: 'checked-in', label: 'Đã Check-in' },
              { id: 'registered', label: 'Chưa Check-in' }
            ].map(tab => (
              <button
                key={tab.id}
                onClick={() => setCurrentTab(tab.id)}
                className={`flex-1 md:flex-none px-3 py-1 text-xs font-semibold rounded transition-colors duration-200 ${
                  currentTab === tab.id 
                    ? 'bg-white text-[#1e3a8a] shadow-sm border border-gray-200' 
                    : 'text-gray-500 hover:bg-[#1e3a8a] hover:text-white border border-transparent'
                }`}
              >
                {tab.label}
              </button>
            ))}
          </div>
          </div>
        </div>

        <div className="md:flex-1 md:min-h-0 md:overflow-y-auto [scrollbar-gutter:stable]">
        {loading ? (
          <>
          <div className="md:hidden space-y-2">
            {Array.from({ length: 5 }).map((_, idx) => (
              <div key={`m-sk-${idx}`} className="border border-gray-200 rounded-lg p-3 bg-white h-[165px]" aria-hidden="true">
                <div className="flex gap-3">
                  <Bar className="w-11 h-11 !rounded-full shrink-0" />
                  <div className="flex-1 space-y-2"><Bar className="h-4 w-2/3" /><Bar className="h-3.5 w-1/2" /><Bar className="h-3 w-3/4" /></div>
                </div>
                <div className="mt-3 flex items-center justify-between gap-3"><Bar className="h-9 flex-1" /><Bar className="h-6 w-24" /></div>
              </div>
            ))}
          </div>
          <div className="hidden md:block overflow-x-auto border border-gray-200 rounded-lg">
            <table className="w-full text-left border-collapse table-fixed min-w-[1100px]">
              <thead className="sticky top-0 z-10">
                <tr className="bg-blue-50 text-[#1e3a8a] text-[11px] uppercase tracking-wider border-b border-blue-100 select-none">
                  <th className="py-2.5 px-3 font-bold w-[12%]">Mã số vé</th>
                  <th className="py-2.5 px-3 font-bold w-[17%]">Người tham gia</th>
                  <th className="py-2.5 px-3 font-bold w-[10%]">Vai trò hiệp hội</th>
                  <th className="py-2.5 px-3 font-bold w-[12%]">Chức vụ & Đơn vị</th>
                  <th className="py-2.5 px-3 font-bold w-[16%]">Thời gian</th>
                  <th className="py-2.5 px-3 font-bold w-[8%]">Tư cách</th>
                  <th className="py-2.5 px-3 font-bold w-[15%]">Gala</th>
                  <th className="py-2.5 px-3 font-bold w-[7%] text-center">Check-in</th>
                  <th className="py-2.5 px-2 font-bold w-[3%]"></th>
                </tr>
              </thead>
              <tbody className="divide-y divide-gray-100 text-sm text-gray-700">
                {Array.from({ length: 5 }).map((_, idx) => <SkeletonRow key={`skeleton-${idx}`} />)}
              </tbody>
            </table>
          </div>
          </>
        ) : error ? (
          <div className="p-8 text-center text-red-500 bg-white border border-gray-200 rounded-lg flex items-center justify-center gap-2">
            <i className="ph ph-warning-circle text-xl"></i>
            <span>{error}</span>
          </div>
        ) : registrations.length === 0 ? (
          <div className="p-12 text-center bg-white border border-gray-200 rounded-lg flex flex-col items-center justify-center text-gray-400">
            <i className="ph ph-ticket text-5xl mb-3 text-gray-300"></i>
            <p className="text-sm font-semibold text-gray-500">Sự kiện này hiện chưa có dữ liệu đăng ký vé tham gia.</p>
            <p className="text-xs text-gray-400 mt-1">Hệ thống sẽ tự động cập nhật khi có đăng ký mới.</p>
          </div>
        ) : (
          <>
          <div className="md:hidden space-y-2">
            {filteredData.length > 0 ? filteredData.map(renderMobileCard) : (
              <div className="p-8 text-center text-gray-500 border border-gray-200 rounded-lg">
                <i className="ph ph-magnifying-glass text-3xl mb-2 text-gray-300"></i>
                <p className="m-0">Không tìm thấy kết quả nào phù hợp với bộ lọc.</p>
              </div>
            )}
          </div>
          <div className="hidden md:block overflow-x-auto border border-gray-200 rounded-lg">
            <table className="w-full text-left border-collapse table-fixed min-w-[1100px]">
              <thead className="sticky top-0 z-10">
                <tr className="bg-blue-50 text-[#1e3a8a] text-[11px] uppercase tracking-wider border-b border-blue-100 select-none">
                  <th className="py-2.5 px-3 font-bold w-[12%]">Mã số vé</th>
                  <th className="py-2.5 px-3 font-bold w-[17%]">Người tham gia</th>
                  <th className="py-2.5 px-3 font-bold w-[10%]">Vai trò hiệp hội</th>
                  <th className="py-2.5 px-3 font-bold w-[12%]">Chức vụ & Đơn vị</th>
                  <th className="py-2.5 px-3 font-bold w-[16%]">Thời gian</th>
                  <th className="py-2.5 px-3 font-bold w-[8%]">Tư cách</th>
                  <th className="py-2.5 px-3 font-bold w-[15%]">Gala</th>
                  <th className="py-2.5 px-3 font-bold w-[7%] text-center">Check-in</th>
                  <th className="py-2.5 px-2 font-bold w-[3%]"></th>
                </tr>
              </thead>
              <tbody className="divide-y divide-gray-100 text-sm text-gray-700">
                {filteredData.length > 0 ? (
                  filteredData.map((item) => {
                    const isTicketCheckedIn = item.Status_ticket === 'checked-in';
                    const isTicketLocked = item.Status_ticket === 'lock';
                    const rowKey = item.ticket_record_id || item.Ticket_id;
                    const isExpanded = expandedRows[rowKey];

                    return (
                      <React.Fragment key={rowKey}>
                        <tr className={`transition-colors h-[65px] hover:bg-blue-50/20 bg-white ${isExpanded ? 'border-b-0' : ''}`}>
                          
                          <td className="py-2 px-4">
                            <span className="inline-block bg-blue-50 text-[#1e3a8a] border border-blue-100 px-2.5 py-1.5 rounded text-[11px] font-mono font-bold tracking-wider shadow-sm whitespace-nowrap">
                              {item.Ticket_id || '-'}
                            </span>
                          </td>
                          
                          <td className="py-2 px-4">
                            <div className="flex items-center gap-3">
                              <span className="relative inline-block shrink-0">
                                <img
                                  src={item.Avatar_url || avatarFallback(item.Fullname, 'ff0000')}
                                  alt="avatar"
                                  className="w-8 h-8 object-cover rounded-full border border-gray-200 shadow-sm block"
                                  onError={(e) => { e.target.src = avatarFallback(item.Fullname, 'ff0000'); }}
                                />
                                <TierStar tier={item.Guest_tier} />
                              </span>
                              <div className="flex-1 truncate">
                                <div className="flex items-center gap-2">
                                  <span className="font-bold text-gray-800 text-[13px] tracking-tight truncate">{item.Fullname || '-'}</span>
                                  {parseInviteLinks(item.Invite_links).length > 0 && (
                                    <i className="ph ph-envelope-simple-open text-green-600 text-sm shrink-0" title="Đã có link thiệp mời"></i>
                                  )}

                                  {(item.Phone || item.Email || item.Note) && (
                                    <button
                                      type="button"
                                      onClick={() => toggleRowExpansion(rowKey)}
                                      className={`shrink-0 flex items-center justify-center w-[22px] h-[22px] rounded border transition-colors ${
                                        isExpanded
                                          ? 'border-[#1e3a8a] text-[#1e3a8a] bg-blue-50'
                                          : 'border-transparent text-gray-400 hover:border-[#1e3a8a] hover:text-[#1e3a8a]'
                                      }`}
                                      title="Xem thông tin liên hệ"
                                    >
                                      <i className={`ph text-sm ${isExpanded ? 'ph-caret-up' : 'ph-caret-down'}`}></i>
                                    </button>
                                  )}

                                </div>
                                {item.Alt_name && (
                                  <div className="text-[11px] text-gray-400 italic font-medium mt-0.5">({item.Alt_name})</div>
                                )}
                              </div>
                            </div>
                          </td>

                          <td className="py-2 px-4">
                            <span className="text-[12.5px] font-semibold text-gray-700">
                              {item.Role || '-'}
                            </span>
                          </td>

                          <td className="py-2 px-4">
                            <div className="text-[12.5px] font-semibold text-gray-700 truncate">{item.Position || '-'}</div>
                            <div className="text-[11px] text-gray-400 font-bold truncate mt-0.5">{item.Company || 'Chưa cập nhật'}</div>
                          </td>

                          <td className="py-2 px-4 text-xs font-semibold text-gray-500">
                            <div className="flex flex-col gap-1.5">
                              <div className="flex items-center gap-1.5">
                                <span className="text-[10px] font-bold text-gray-400 uppercase w-14 shrink-0">Đăng ký:</span>
                                <span className="text-gray-700 font-mono whitespace-nowrap">{formatDateTime(item.Registered_at)}</span>
                              </div>
                              <div className="flex items-center gap-1.5">
                                <span className="text-[10px] font-bold text-gray-400 uppercase w-14 shrink-0">Check-in:</span>
                                <span className={`font-mono whitespace-nowrap ${isTicketCheckedIn ? 'text-[#1e3a8a] font-bold' : 'text-gray-400'}`}>
                                  {item.Checked_in_at ? formatDateTime(item.Checked_in_at) : '-'}
                                </span>
                              </div>
                            </div>
                          </td>

                          <td className="py-2 px-3">
                            {item.Attendee_type ? (
                              <span className={`inline-block text-[11px] font-bold px-2 py-0.5 rounded whitespace-nowrap ${
                                item.Attendee_type === 'member' ? 'bg-blue-50 text-[#1e3a8a]' : 'bg-gray-100 text-gray-600'
                              }`}>
                                {TYPE_LABEL[item.Attendee_type]}
                              </span>
                            ) : (
                              <span className="text-gray-300">—</span>
                            )}
                            {isSpecialTier(item.Guest_tier) && (
                              <span className={`inline-block ml-1 text-[11px] font-bold px-2 py-0.5 rounded whitespace-nowrap ${tierBadgeClass(item.Guest_tier)}`}>{tierLabel(item.Guest_tier)}</span>
                            )}
                          </td>

                          <td className="py-2 px-3">
                            {item.Attend_gala ? (
                              <>
                                {!(item.Gala_fee > 0) ? (
                                  <span className="inline-block text-[11px] font-bold px-2 py-0.5 rounded bg-purple-100 text-purple-700 whitespace-nowrap">
                                    Không thu
                                  </span>
                                ) : item.Paid_at ? (
                                  <span
                                    className="inline-block text-[11px] font-bold px-2 py-0.5 rounded bg-green-100 text-green-700 whitespace-nowrap"
                                    title={`Thanh toán lúc ${formatDateTime(item.Paid_at)}`}
                                  >
                                    Đã thanh toán
                                  </span>
                                ) : (
                                  <span className="inline-block text-[11px] font-bold px-2 py-0.5 rounded bg-amber-100 text-amber-700 whitespace-nowrap">
                                    Chưa thanh toán
                                  </span>
                                )}
                                <div className="text-[11px] font-mono text-gray-500 mt-0.5">{fmtMoney(item.Gala_fee)}</div>
                              </>
                            ) : (
                              <span className="inline-block text-[11px] font-bold px-2 py-0.5 rounded bg-gray-100 text-gray-500 whitespace-nowrap">
                                Không tham gia
                              </span>
                            )}
                          </td>

                          <td className="py-2 px-4 text-center">
                            <div className="flex items-center justify-center">
                              {isTicketLocked ? (
                                <div title="Hệ thống đã khóa" className="p-1">
                                  <i className="ph ph-lock-simple font-bold text-red-600 text-lg"></i>
                                </div>
                              ) : (
                                <button
                                  type="button"
                                  onClick={() => handleToggleClick(item.Ticket_id, item.Status_ticket)}
                                  disabled={!can('ticket.checkin')}
                                  className={`relative inline-flex h-5 w-9 shrink-0 cursor-pointer disabled:cursor-not-allowed disabled:opacity-40 rounded-full border-2 border-transparent transition-colors duration-200 ease-in-out focus:outline-none ${
                                    isTicketCheckedIn ? 'bg-green-500' : 'bg-gray-200'
                                  }`}
                                  title={isTicketCheckedIn ? "Gạt để hủy check-in" : "Gạt để check-in"}
                                >
                                  <span
                                    className={`pointer-events-none inline-block h-4 w-4 transform rounded-full bg-white shadow ring-0 transition duration-200 ease-in-out ${
                                      isTicketCheckedIn ? 'translate-x-4' : 'translate-x-0'
                                    }`}
                                  />
                                </button>
                              )}
                            </div>
                          </td>

                          <td className="py-2 px-2 text-center">
                            {can('ticket.pay', 'ticket.edit') && (
                              <button
                                type="button"
                                onClick={() => openTicketModal(item)}
                                className="inline-flex items-center justify-center w-[26px] h-[26px] rounded border border-transparent text-gray-400 hover:border-[#1e3a8a] hover:text-[#1e3a8a] transition-colors cursor-pointer"
                                title="Sửa thông tin người tham dự / vé / thanh toán"
                              >
                                <i className="ph ph-pencil-simple text-sm"></i>
                              </button>
                            )}
                          </td>
                        </tr>

                        {isExpanded && (
                          <tr className="bg-gray-50/50">
                            <td colSpan="9" className="py-3 px-4 pt-0">
                              <div className="flex flex-col gap-2 p-3 bg-white border border-gray-200 rounded-lg shadow-sm text-xs animate-fade-in ml-[16%] lg:ml-[16%]">
                                <div className="flex items-center gap-8">
                                  <div className="flex items-center gap-2">
                                    <i className="ph ph-envelope-simple text-gray-400 text-sm"></i>
                                    <span className="font-semibold text-gray-600">Email:</span>
                                    <span className="text-gray-800 font-medium">{item.Email || '-'}</span>
                                  </div>
                                  <div className="flex items-center gap-2">
                                    <i className="ph ph-phone text-gray-400 text-sm"></i>
                                    <span className="font-semibold text-gray-600">SĐT:</span>
                                    <span className="text-gray-800 font-mono font-medium">{item.Phone || '-'}</span>
                                  </div>
                                </div>
                                <div className="flex items-start gap-2 mt-1 pt-2 border-t border-gray-100">
                                  <i className="ph ph-note text-gray-400 text-sm mt-0.5"></i>
                                  <span className="font-semibold text-gray-600 shrink-0">Ghi chú:</span>
                                  <span className="text-gray-800 italic">{item.Note || '-'}</span>
                                </div>
                              </div>
                            </td>
                          </tr>
                        )}
                      </React.Fragment>
                    );
                  })
                ) : (
                  <tr>
                    <td colSpan="9" className="p-10 text-center text-gray-500 bg-white">
                      <div className="flex flex-col items-center justify-center">
                        <i className="ph ph-magnifying-glass text-3xl mb-2 text-gray-300"></i>
                        <p>Không tìm thấy kết quả nào phù hợp với bộ lọc tìm kiếm cục bộ.</p>
                      </div>
                    </td>
                  </tr>
                )}
              </tbody>
            </table>
          </div>
          </>
        )}
        </div>

        {/* KHU VỰC THÔNG TIN LỌC VÀ ĐẾM NGƯỢC */}
        <div className="shrink-0 flex flex-col md:flex-row justify-between items-end gap-2 mt-1">
          {!loading && registrations.length > 0 && (searchTerm || currentTab !== 'all') ? (
            <div className="text-xs text-gray-600 bg-blue-50/50 py-2 px-3 rounded border border-blue-100 flex items-center gap-1.5 animate-fade-in w-full md:w-auto">
              <i className="ph ph-info text-blue-500 text-base"></i>
              Đang lọc cục bộ: Tìm thấy <b>{filteredData.length}</b> kết quả trên tổng số <b>{registrations.length}</b> lượt đăng ký.
            </div>
          ) : (
            <div></div>
          )}

          {!loading && !error && registrations.length > 0 && (
            <div className="text-[10px] text-gray-400 font-mono flex items-center gap-1 animate-fade-in shrink-0">
              {confirmModal.isOpen ? (
                 <><i className="ph ph-pause-circle text-xs"></i> Tạm dừng làm mới</>
              ) : (
                 <> Làm mới danh sách sau [{countdown}] giây.</>
              )}
            </div>
          )}
        </div>

      </div>
    </div>
  );
}