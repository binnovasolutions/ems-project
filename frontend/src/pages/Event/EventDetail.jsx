// src/pages/Event/EventDetail.jsx
import React, { useState, useMemo } from 'react';
import { useParams, Link } from 'react-router-dom';
import { apiService } from '../../services/api.service';
import { ENDPOINTS } from '../../constants/api';
import { useMediaLibrary } from '../../contexts/MediaContext';
import { useEventDetail } from '../../hooks/useEventDetail';
import { isVideoUrl } from '../../utils/media';
import { can } from '../../utils/permissions';

// Helper: Format ngày giờ để hiển thị Text (hh:mm dd/mm/yyyy)
const formatFullDateTime = (isoString) => {
  if (!isoString) return '-';
  const d = new Date(isoString);
  if (isNaN(d.getTime())) return '-';
  const hh = String(d.getHours()).padStart(2, '0');
  const mm = String(d.getMinutes()).padStart(2, '0');
  const dd = String(d.getDate()).padStart(2, '0');
  const mon = String(d.getMonth() + 1).padStart(2, '0');
  const yyyy = d.getFullYear();
  return `${hh}:${mm} ${dd}/${mon}/${yyyy}`;
};

// Helper: Format ngày giờ dùng cho thẻ <input type="datetime-local"> (yyyy-MM-ddThh:mm)
const formatForInput = (isoString) => {
  if (!isoString) return '';
  
  // Nếu chuỗi đã ở dạng local định dạng sẵn (khi đang gõ), trả về luôn để tránh tạo đối tượng Date mới gây lỗi vị trí con trỏ
  if (typeof isoString === 'string' && isoString.includes('T') && !isoString.endsWith('Z') && !isoString.includes('+')) {
    return isoString;
  }
  
  const d = new Date(isoString);
  if (isNaN(d.getTime())) return '';
  const yyyy = d.getFullYear();
  const mon = String(d.getMonth() + 1).padStart(2, '0');
  const dd = String(d.getDate()).padStart(2, '0');
  const hh = String(d.getHours()).padStart(2, '0');
  const mm = String(d.getMinutes()).padStart(2, '0');
  return `${yyyy}-${mon}-${dd}T${hh}:${mm}`;
};

export default function EventDetail() {
  const { id } = useParams();
  const { openMedia } = useMediaLibrary();

  const {
    event, setEvent,
    originalEvent, setOriginalEvent,
    loading, error,
    refresh, clearCache
  } = useEventDetail(id);

  const [isEditMode, setIsEditMode] = useState(false);
  const [isSaving, setIsSaving] = useState(false);
  const [toast, setToast] = useState({ msg: '', type: 'default' });

  const showToast = (msg, type = 'default') => {
    setToast({ msg, type });
    setTimeout(() => setToast({ msg: '', type: 'default' }), 3000);
  };

  const copyToClipboard = (text, successMsg) => {
    navigator.clipboard.writeText(text).then(() => {
      showToast(successMsg, 'success');
    });
  };

  const isDirty = useMemo(() => {
    if (!event || !originalEvent) return false;
    return JSON.stringify(event) !== JSON.stringify(originalEvent);
  }, [event, originalEvent]);

  const handleUpdate = async () => {
    if (!isDirty || isSaving) return;

    if (!event.Title?.trim() || !event.Description?.trim() || !event.Content?.trim() || !event.Img_url) {
      showToast("Vui lòng điền đủ: Tiêu đề, Mô tả ngắn, Nội dung chi tiết và Ảnh banner!", "error");
      return;
    }
    if (!event.Start_time || !event.End_time) {
      showToast("Vui lòng chọn thời gian Bắt đầu và Kết thúc!", "error");
      return;
    }

    setIsSaving(true);
    try {
      const payload = JSON.parse(JSON.stringify(event));

      delete payload.Created_at;
      delete payload.Last_update;

      // Chuẩn hóa định dạng thời gian về ISOString (UTC) trước khi gửi qua API
      const timeFields = ['Start_time', 'End_time', 'Deadline_time'];
      timeFields.forEach(field => {
        if (payload[field] && !payload[field].endsWith('Z')) {
          payload[field] = new Date(payload[field]).toISOString();
        }
      });

      const res = await apiService.post(ENDPOINTS.UPDATE_EVENT, payload);
      if (res?.success || res?.status === 'success') {
        setIsEditMode(false);
        showToast("Cập nhật thành công!", "success");
        clearCache();
        await refresh();
      } else {
        showToast(res?.error || "Cập nhật thất bại", "error");
      }
    } catch (e) {
      showToast("Lỗi kết nối máy chủ", "error");
    } finally {
      setIsSaving(false);
    }
  };

  const handleSelectMedia = () => {
    openMedia((url) => {
      setEvent({ ...event, Img_url: url });
      showToast("Đã thay đổi ảnh banner sự kiện", "success");
    });
  };

  const handleSelectBackground = () => {
    openMedia((url) => {
      setEvent({ ...event, Event_background: url });
      showToast("Đã thay đổi ảnh/video nền sự kiện", "success");
    });
  };

  const handleSelectLogo = () => {
    openMedia((url) => {
      setEvent({ ...event, Event_logo: url });
      showToast("Đã thay đổi logo BTC", "success");
    });
  };

  // Hàm chọn nhạc hiệu
  const handleSelectIntroAudio = () => {
    openMedia((url) => {
      setEvent({ ...event, Event_intro_audio: url });
      showToast("Đã thay đổi nhạc hiệu sự kiện", "success");
    });
  };

  const inputClass = `w-full px-4 py-2.5 border border-gray-300 rounded-lg text-sm focus:outline-none transition-colors ${
    !isEditMode ? 'bg-gray-100 text-gray-600 cursor-not-allowed border-gray-200' : 'bg-white text-gray-900 focus:border-[#1e3a8a] focus:ring-1 focus:ring-blue-100'
  }`;
  const lockedInputClass = "w-full px-4 py-2.5 border border-gray-200 rounded-lg text-sm bg-gray-100 text-gray-500 font-medium cursor-not-allowed focus:outline-none";
  const labelClass = "block text-sm font-semibold text-gray-700 mb-1";

  // --- SKELETON LOADING ---
  if (loading && !event) {
    return (
      <div className="font-sans max-w-[1200px] mx-auto flex flex-col gap-6 animate-pulse pb-10">
        <div className="bg-white p-6 rounded-xl shadow-sm border border-gray-100 relative overflow-hidden">
          {/* Header Skeleton */}
          <div className="pb-4 border-b border-gray-200 flex flex-col md:flex-row items-start md:items-center justify-between gap-4">
            <div className="h-7 bg-gray-200 rounded w-48"></div>
            <div className="flex gap-2 w-full md:w-auto shrink-0">
              <div className="h-10 w-44 bg-gray-100 rounded-lg"></div>
              <div className="h-10 w-40 bg-gray-100 rounded-lg"></div>
              <div className="h-10 w-28 bg-gray-100 rounded-lg"></div>
            </div>
          </div>

          {/* Lưới chi tỉ lệ 6x4 */}
          <div className="grid grid-cols-1 lg:grid-cols-10 gap-8 mt-6">
            {/* CỘT TRÁI (6/10) */}
            <div className="col-span-1 lg:col-span-6 flex flex-col gap-5">
              
              {/* Lưới chia làm 2 khối ảnh nằm ngang hàng (Skeleton) */}
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                {/* Banner Skeleton */}
                <div className="flex flex-col gap-2.5 bg-gray-50 p-4 border border-gray-200 rounded-lg">
                  <div className="h-4 bg-gray-200 rounded w-32 mb-1.5"></div>
                  <div className="aspect-video bg-gray-200 rounded-lg border border-gray-300 w-full"></div>
                  <div className="h-9 mt-2 bg-gray-200 rounded-md w-full"></div>
                </div>
                {/* Background Skeleton */}
                <div className="flex flex-col gap-2.5 bg-gray-50 p-4 border border-gray-200 rounded-lg">
                  <div className="h-4 bg-gray-200 rounded w-40 mb-1.5"></div>
                  <div className="aspect-video bg-gray-200 rounded-lg border border-gray-300 w-full"></div>
                  <div className="h-9 mt-2 bg-gray-200 rounded-md w-full"></div>
                </div>
              </div>

              {/* ID Grid */}
              <div className="grid grid-cols-2 gap-4">
                <div><div className="h-4 bg-gray-200 rounded w-24 mb-1.5"></div><div className="h-11 bg-gray-100 rounded-lg"></div></div>
                <div><div className="h-4 bg-gray-200 rounded w-24 mb-1.5"></div><div className="h-11 bg-gray-100 rounded-lg"></div></div>
              </div>

              {/* Title */}
              <div>
                <div className="h-4 bg-gray-200 rounded w-32 mb-1.5"></div>
                <div className="h-11 bg-gray-100 rounded-lg"></div>
              </div>
              
              {/* Description */}
              <div>
                <div className="flex justify-between mb-1.5"><div className="h-4 bg-gray-200 rounded w-24"></div></div>
                <div className="h-24 bg-gray-100 rounded-lg"></div>
              </div>
              
              {/* Content */}
              <div>
                <div className="h-4 bg-gray-200 rounded w-36 mb-1.5"></div>
                <div className="h-36 bg-gray-100 rounded-lg"></div>
              </div>
            </div>

            {/* CỘT PHẢI (4/10) */}
            <div className="col-span-1 lg:col-span-4 flex flex-col gap-5">
              {/* Khối Cấu hình */}
              <div className="bg-white p-5 rounded-xl border border-gray-100 shadow-sm flex flex-col gap-5">
                <div className="grid grid-cols-2 gap-4">
                  <div><div className="h-4 bg-gray-200 rounded w-32 mb-1.5"></div><div className="h-11 bg-gray-100 rounded-lg"></div></div>
                  <div><div className="h-4 bg-gray-200 rounded w-32 mb-1.5"></div><div className="h-11 bg-gray-100 rounded-lg"></div></div>
                </div>
                <div className="grid grid-cols-2 gap-4">
                  <div><div className="h-4 bg-gray-200 rounded w-24 mb-1.5"></div><div className="h-11 bg-gray-100 rounded-lg"></div></div>
                  <div><div className="h-4 bg-gray-200 rounded w-24 mb-1.5"></div><div className="h-11 bg-gray-100 rounded-lg"></div></div>
                </div>
                <div className="grid grid-cols-2 gap-4">
                  <div><div className="h-4 bg-gray-200 rounded w-28 mb-1.5"></div><div className="h-11 bg-gray-100 rounded-lg"></div></div>
                  <div><div className="h-4 bg-gray-200 rounded w-32 mb-1.5"></div><div className="h-11 bg-gray-100 rounded-lg"></div></div>
                </div>
                <div>
                  <div className="h-4 bg-gray-200 rounded w-36 mb-1.5"></div>
                  <div className="h-11 bg-gray-100 rounded-lg"></div>
                </div>
              </div>

              {/* Tài liệu đính kèm */}
              <div className="bg-gray-50 p-4 border border-gray-200 rounded-lg flex flex-col gap-3">
                <div className="h-4 bg-gray-200 rounded w-40 mb-1"></div>
                <div className="flex flex-col sm:flex-row gap-3">
                  <div className="w-full sm:w-[140px] h-11 bg-gray-200 rounded-lg shrink-0"></div>
                  <div className="flex-1 h-11 bg-gray-200 rounded-lg w-full"></div>
                </div>
              </div>

              {/* Link Form */}
              <div>
                <div className="h-4 bg-gray-200 rounded w-36 mb-1.5"></div>
                <div className="h-11 bg-gray-100 border border-gray-200 rounded-lg"></div>
              </div>

              {/* Nhạc hiệu sự kiện */}
              <div className="bg-gray-50 p-4 border border-gray-200 rounded-lg flex flex-col gap-3">
                <div className="h-4 bg-gray-200 rounded w-40 mb-1"></div>
                <div className="h-11 bg-gray-200 rounded-lg w-full"></div>
              </div>

              {/* Metadata */}
              <div className="bg-gray-50 p-4 border border-gray-200 rounded-lg flex flex-col gap-3">
                <div className="grid grid-cols-2 gap-4">
                  <div><div className="h-3 bg-gray-200 rounded w-24 mb-1"></div><div className="h-4 bg-gray-200 rounded w-28"></div></div>
                  <div><div className="h-3 bg-gray-200 rounded w-28 mb-1"></div><div className="h-4 bg-gray-200 rounded w-28"></div></div>
                </div>
                <div className="border-t border-gray-200 pt-3 mt-1">
                  <div className="h-10 bg-gray-200 rounded-lg w-full"></div>
                </div>
              </div>
            </div>
          </div>
        </div>
      </div>
    );
  }
  
  if (error) return <div className="p-10 font-bold text-red-600 flex items-center gap-2 max-w-[1200px] mx-auto"><i className="ph ph-warning-circle text-xl"></i> Lỗi: {error}</div>;
  if (!event) return <div className="p-10 text-gray-500 max-w-[1200px] mx-auto">Đang chờ dữ liệu...</div>;

  return (
    <div className="font-sans max-w-[1200px] mx-auto flex flex-col gap-6 animate-fade-in pb-10">
      {/* TOAST */}
      {toast.msg && (
        <div className={`fixed bottom-8 left-1/2 transform -translate-x-1/2 text-white px-6 py-3.5 rounded-xl shadow-2xl text-base font-bold z-[100] animate-fade-in flex items-center gap-2.5 min-w-[280px] justify-center transition-colors ${toast.type === 'success' ? 'bg-green-600' : toast.type === 'error' ? 'bg-red-600' : 'bg-gray-800'}`}>
          <i className={`ph ${toast.type === 'success' ? 'ph-check-circle' : toast.type === 'error' ? 'ph-warning' : 'ph-info'}`}></i>
          <span>{toast.msg}</span>
        </div>
      )}

      {/* TOÀN BỘ NỘI DUNG TRONG KHUNG TRẮNG */}
      <div className="bg-white p-6 rounded-xl shadow-sm border border-gray-100 relative overflow-hidden">
        <div className="pb-4 border-b border-gray-200 flex flex-col md:flex-row items-start md:items-center justify-between gap-4">
          <h2 className="text-xl font-bold text-[#1e3a8a] flex items-center gap-2">
            <i className="ph ph-calendar-check"></i> Chi tiết sự kiện
          </h2>

          <div className="flex gap-2 w-full md:w-auto">
            {isEditMode ? (
              <>
                <button type="button" onClick={() => { setEvent(JSON.parse(JSON.stringify(originalEvent))); setIsEditMode(false); }} className="px-4 py-2 rounded-lg font-semibold text-sm transition flex items-center justify-center gap-2 shadow-sm border bg-white border-gray-300 text-gray-700 hover:bg-gray-50 hover:border-gray-400 active:scale-95 flex-1 md:flex-none">
                  <i className="ph ph-x"></i> Hủy
                </button>
                <button type="button" onClick={handleUpdate} disabled={!isDirty || isSaving} className={`px-6 py-2 rounded-lg font-bold text-sm transition flex items-center justify-center gap-2 shadow-sm flex-1 md:flex-none border ${isDirty ? 'bg-[#1e3a8a] text-white border-[#1e3a8a] hover:bg-[#172554] active:scale-95' : 'bg-gray-100 text-gray-400 border-gray-200 cursor-not-allowed'}`}>
                  {isSaving ? <i className="ph ph-spinner animate-spin"></i> : <i className="ph ph-floppy-disk"></i>}
                  {isSaving ? 'Đang lưu...' : 'Lưu cập nhật'}
                </button>
              </>
            ) : (
              <>
                <Link to={`/event/registrations/${event.Event_id}`} className="px-4 py-2 rounded-lg font-bold text-sm transition flex items-center justify-center gap-2 shadow-sm border bg-white border-gray-300 text-gray-700 hover:bg-gray-50 hover:border-[#1e3a8a] hover:text-[#1e3a8a] active:scale-95 flex-1 md:flex-none">
                  <i className="ph ph-users-three"></i> Quản lý check-in
                </Link>
                {can('ticket.edit', 'ticket.pay') && (
                  <Link to={`/event/guests/${event.Event_id}`} className="px-4 py-2 rounded-lg font-bold text-sm transition flex items-center justify-center gap-2 shadow-sm border bg-white border-gray-300 text-gray-700 hover:bg-gray-50 hover:border-green-700 hover:text-green-700 active:scale-95 flex-1 md:flex-none">
                    <i className="ph ph-address-book"></i> Danh sách tham gia
                  </Link>
                )}
                <button type="button" onClick={() => setIsEditMode(true)} className="px-4 py-2 rounded-lg font-bold text-sm transition flex items-center justify-center gap-2 shadow-sm border bg-[#1e3a8a] text-white border-[#1e3a8a] hover:bg-[#172554] active:scale-95 flex-1 md:flex-none">
                  <i className="ph ph-pencil-simple"></i> Chỉnh sửa sự kiện
                </button>
                <Link to="/event" className="bg-gray-100 hover:bg-gray-200 border border-gray-200 transition px-4 py-2 rounded-lg font-semibold text-sm text-gray-700 flex items-center justify-center gap-2 shadow-sm active:scale-95 flex-1 md:flex-none">
                  <i className="ph ph-arrow-left"></i> Quay lại
                </Link>
              </>
            )}
          </div>
        </div>

        {/* LƯỚI CHI TỈ LỆ 6x4 */}
        <div className="grid grid-cols-1 lg:grid-cols-10 gap-8 mt-6">
          
          {/* CỘT TRÁI: CHI TIẾT CHÍNH (6/10) */}
          <div className="col-span-1 lg:col-span-6 flex flex-col gap-5">
            
            {/* Lưới chia làm 3 khối ảnh nằm ngang hàng (banner, nền, logo BTC) */}
            <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
              
              {/* Khối quản lý Banner */}
              <div className="flex flex-col gap-2.5 bg-gray-50 p-4 border border-gray-200 rounded-lg justify-between">
                <div>
                  <label className="block text-sm font-semibold text-gray-700 mb-1.5">
                    Ảnh Banner sự kiện {isEditMode && <span className="text-red-500">*</span>}<span className="block text-xs text-gray-400 font-normal">(Tỉ lệ 16:9)</span>
                  </label>
                  <div className="relative group aspect-video rounded-lg overflow-hidden border border-gray-300 shadow-sm bg-white w-full">
                    {event.Img_url ? (
                      <img src={event.Img_url} alt="banner" className="w-full h-full object-cover" />
                    ) : (
                      <div className="w-full h-full bg-white flex items-center justify-center text-gray-400 border border-gray-200 shadow-inner">
                        <i className="ph ph-image text-3xl opacity-40"></i>
                      </div>
                    )}
                    {event.Img_url && (
                      <button type="button" onClick={() => copyToClipboard(event.Img_url, 'Đã sao chép link ảnh banner!')} className="absolute top-1 right-1 bg-white/90 border border-gray-200 text-gray-700 rounded shadow-sm w-6 h-6 flex items-center justify-center transition-all opacity-0 group-hover:opacity-100 hover:bg-white hover:text-[#1e3a8a] z-10" title="Sao chép link ảnh">
                        <i className="ph ph-copy text-sm"></i>
                      </button>
                    )}
                  </div>
                </div>
                
                {isEditMode ? (
                  <button type="button" onClick={handleSelectMedia} className="w-full mt-2 bg-white border border-gray-300 px-3 py-2 rounded-md text-xs text-gray-700 hover:bg-gray-100 active:scale-95 transition-all shadow-sm font-semibold flex items-center justify-center gap-1.5">
                    <i className="ph ph-camera"></i> Chọn từ thư viện
                  </button>
                ) : (
                  <span className="text-sm text-gray-400 italic block mt-1 text-center">Đang ở chế độ xem</span>
                )}
              </div>

              {/* Khối quản lý Background */}
              <div className="flex flex-col gap-2.5 bg-gray-50 p-4 border border-gray-200 rounded-lg justify-between">
                <div>
                  <label className="block text-sm font-semibold text-gray-700 mb-1.5">
                    Ảnh / Video nền sự kiện <span className="block text-xs text-gray-400 font-normal">(Tùy chọn)</span>
                  </label>
                  <div className="relative group aspect-video rounded-lg overflow-hidden border border-gray-300 shadow-sm bg-white w-full">
                    {event.Event_background ? (
                      isVideoUrl(event.Event_background) ? (
                        <video src={event.Event_background} muted loop autoPlay playsInline className="w-full h-full object-cover" />
                      ) : (
                        <img src={event.Event_background} alt="background" className="w-full h-full object-cover" />
                      )
                    ) : (
                      <div className="w-full h-full bg-white flex items-center justify-center text-gray-400 border border-gray-200 shadow-inner">
                        <i className="ph ph-image text-3xl opacity-40"></i>
                      </div>
                    )}
                    {event.Event_background && (
                      <button type="button" onClick={() => copyToClipboard(event.Event_background, 'Đã sao chép link ảnh background!')} className="absolute top-1 right-1 bg-white/90 border border-gray-200 text-gray-700 rounded shadow-sm w-6 h-6 flex items-center justify-center transition-all opacity-0 group-hover:opacity-100 hover:bg-white hover:text-[#1e3a8a] z-10" title="Sao chép link ảnh">
                        <i className="ph ph-copy text-sm"></i>
                      </button>
                    )}
                  </div>
                </div>
                
                {isEditMode ? (
                  <button type="button" onClick={handleSelectBackground} className="w-full mt-2 bg-white border border-gray-300 px-3 py-2 rounded-md text-xs text-gray-700 hover:bg-gray-100 active:scale-95 transition-all shadow-sm font-semibold flex items-center justify-center gap-1.5">
                    <i className="ph ph-camera"></i> Chọn từ thư viện
                  </button>
                ) : (
                  <span className="text-sm text-gray-400 italic block mt-1 text-center">Đang ở chế độ xem</span>
                )}
              </div>

              {/* Khối quản lý Logo BTC */}
              <div className="flex flex-col gap-2.5 bg-gray-50 p-4 border border-gray-200 rounded-lg justify-between">
                <div>
                  <label className="block text-sm font-semibold text-gray-700 mb-1.5">
                    Logo BTC <span className="block text-xs text-gray-400 font-normal">(Ảnh thay thế avatar khách)</span>
                  </label>
                  <div className="relative group aspect-video rounded-lg overflow-hidden border border-gray-300 shadow-sm bg-white w-full">
                    {event.Event_logo ? (
                      <img src={event.Event_logo} alt="logo BTC" className="w-full h-full object-contain p-2" />
                    ) : (
                      <div className="w-full h-full bg-white flex items-center justify-center text-gray-400 border border-gray-200 shadow-inner">
                        <i className="ph ph-image text-3xl opacity-40"></i>
                      </div>
                    )}
                    {event.Event_logo && (
                      <>
                        <button type="button" onClick={() => copyToClipboard(event.Event_logo, 'Đã sao chép link logo BTC!')} className="absolute top-1 right-1 bg-white/90 border border-gray-200 text-gray-700 rounded shadow-sm w-6 h-6 flex items-center justify-center transition-all opacity-0 group-hover:opacity-100 hover:bg-white hover:text-[#1e3a8a] z-10" title="Sao chép link ảnh">
                          <i className="ph ph-copy text-sm"></i>
                        </button>
                        {isEditMode && (
                          <button type="button" onClick={() => setEvent({ ...event, Event_logo: '' })} className="absolute top-1 left-1 bg-white/90 border border-gray-200 text-gray-500 rounded shadow-sm w-6 h-6 flex items-center justify-center hover:bg-white hover:text-red-600 z-10" title="Bỏ logo">
                            <i className="ph ph-x text-sm"></i>
                          </button>
                        )}
                      </>
                    )}
                  </div>
                </div>

                {isEditMode ? (
                  <button type="button" onClick={handleSelectLogo} className="w-full mt-2 bg-white border border-gray-300 px-3 py-2 rounded-md text-xs text-gray-700 hover:bg-gray-100 active:scale-95 transition-all shadow-sm font-semibold flex items-center justify-center gap-1.5">
                    <i className="ph ph-camera"></i> Chọn từ thư viện
                  </button>
                ) : (
                  <span className="text-sm text-gray-400 italic block mt-1 text-center">Đang ở chế độ xem</span>
                )}
              </div>

            </div>

            <div className="grid grid-cols-2 gap-4">
              <div><label className="block text-sm font-semibold text-gray-700 mb-1">Mã sự kiện</label><input type="text" readOnly value={event.Event_id || ''} className={`${lockedInputClass} text-[#1e3a8a]`} /></div>
              <div><label className="block text-sm font-semibold text-gray-700 mb-1">System ID</label><input type="text" readOnly value={event.id || ''} className={lockedInputClass} /></div>
            </div>

            <div>
              <label className={labelClass}>Tên sự kiện <span className="text-red-500">*</span></label>
              <input type="text" readOnly={!isEditMode} value={event.Title || ''} onChange={e => setEvent({...event, Title: e.target.value})} className={inputClass} placeholder="Nhập tên sự kiện..." />
            </div>

            <div>
              <div className="flex justify-between mb-1"><label className="block text-sm font-semibold text-gray-700">Mô tả ngắn <span className="text-red-500">*</span></label><span className="text-xs text-gray-400">{(event.Description || '').length}/500</span></div>
              <textarea readOnly={!isEditMode} rows="3" maxLength={500} value={event.Description || ''} onChange={e => setEvent({...event, Description: e.target.value})} className={`${inputClass} resize-y min-h-[80px] leading-relaxed`} placeholder="Tóm tắt ngắn gọn nội dung..." />
            </div>

            <div>
              <label className={labelClass}>Nội dung chi tiết <span className="text-red-500">*</span></label>
              <textarea readOnly={!isEditMode} rows="6" value={event.Content || ''} onChange={e => setEvent({...event, Content: e.target.value})} className={`${inputClass} resize-y min-h-[150px] leading-relaxed`} placeholder="Trình bày chi tiết các yêu cầu kỹ thuật, timeline, chương trình..." />
            </div>

          </div>

          {/* CỘT PHẢI: CẤU HÌNH & METADATA (4/10) */}
          <div className="col-span-1 lg:col-span-4 flex flex-col gap-5">
            
            <div className="bg-white p-5 rounded-xl border border-gray-100 shadow-sm flex flex-col gap-5">
              <div className="grid grid-cols-2 gap-4">
                <div>
                  <label className={labelClass}>Thời gian Bắt đầu <span className="text-red-500">*</span></label>
                  <input 
                    type="datetime-local" 
                    readOnly={!isEditMode} 
                    value={formatForInput(event.Start_time)} 
                    onChange={e => setEvent({...event, Start_time: e.target.value})} 
                    className={inputClass + " text-[13px]"} 
                  />
                </div>
                <div>
                  <label className={labelClass}>Thời gian Kết thúc <span className="text-red-500">*</span></label>
                  <input 
                    type="datetime-local" 
                    readOnly={!isEditMode} 
                    value={formatForInput(event.End_time)} 
                    onChange={e => setEvent({...event, End_time: e.target.value})} 
                    className={inputClass + " text-[13px]"} 
                  />
                </div>
              </div>

              <div className="grid grid-cols-2 gap-4">
                <div>
                  <label className={labelClass}>Hạn đăng ký</label>
                  <input 
                    type="datetime-local" 
                    readOnly={!isEditMode} 
                    value={formatForInput(event.Deadline_time)} 
                    onChange={e => setEvent({...event, Deadline_time: e.target.value})} 
                    className={inputClass + " text-[13px]"} 
                  />
                </div>
                <div>
                  <label className={labelClass}>Độ ưu tiên</label>
                  <input 
                    type="number" 
                    readOnly={!isEditMode} 
                    value={event.Priority || 1} 
                    onChange={e => setEvent({...event, Priority: parseInt(e.target.value) || 1})} 
                    className={inputClass} 
                  />
                </div>
              </div>

              <div className="grid grid-cols-2 gap-4">
                <div>
                  <label className={labelClass}>Tiến độ thực tế</label>
                  {isEditMode ? (
                    <select className={inputClass} value={event.Status_event || 'open'} onChange={e => setEvent({...event, Status_event: e.target.value})}>
                      <option value="open">Đang mở</option>
                      <option value="check-in">Mở check-in</option>
                      <option value="lock">Khóa đăng ký</option>
                      <option value="close">Đã kết thúc</option>
                    </select>
                  ) : (
                    <input type="text" readOnly value={event.Status_event === 'open' ? 'Đang mở' : event.Status_event === 'check-in' ? 'Mở check-in' : event.Status_event === 'lock' ? 'Khóa đăng ký' : event.Status_event === 'close' ? 'Đã kết thúc' : event.Status_event || ''} className={inputClass} />
                  )}
                </div>
                <div>
                  <label className={labelClass}>Trạng thái hiển thị</label>
                  {isEditMode ? (
                    <select className={inputClass} value={event.Event_active || 'active'} onChange={e => setEvent({...event, Event_active: e.target.value})}>
                      <option value="active">Công khai</option>
                      <option value="inactive">Ẩn trong mini app</option>
                    </select>
                  ) : (
                    <input type="text" readOnly value={event.Event_active === 'active' ? 'Công khai' : 'Ẩn trong mini app'} className={inputClass} />
                  )}
                </div>
              </div>

              <div>
                <label className={labelClass}>Đối tượng tham gia</label>
                <input type="text" readOnly={!isEditMode} value={event.Target_audience || ''} onChange={e => setEvent({...event, Target_audience: e.target.value})} className={inputClass} placeholder="VD: Hội viên, Khách mời..." />
              </div>
            </div>

            {/* KHỐI TÀI LIỆU ĐÍNH KÈM NỘI BỘ */}
            <div className="bg-gray-50 p-4 border border-gray-200 rounded-lg flex flex-col gap-3">
              <label className="block text-sm font-semibold text-gray-700">Tài liệu đính kèm nội bộ</label>
              <div className="flex flex-col sm:flex-row items-center gap-3 w-full">
                {isEditMode ? (
                  <select value={event.Enable_doc ? 'true' : 'false'} onChange={e => setEvent({...event, Enable_doc: e.target.value === 'true'})} className={`w-full sm:w-[140px] ${inputClass}`}>
                    <option value="false">Tắt tài liệu</option>
                    <option value="true">Bật tài liệu</option>
                  </select>
                ) : (
                  <input type="text" readOnly value={event.Enable_doc ? 'Bật tài liệu' : 'Tắt tài liệu'} className="w-full sm:w-[140px] px-4 py-2.5 border border-gray-200 rounded-lg text-sm bg-gray-100 text-gray-600 focus:outline-none" />
                )}
                <input 
                  type="text" 
                  readOnly={!isEditMode} 
                  value={event.Doc_private || ''} 
                  onChange={e => setEvent({...event, Doc_private: e.target.value})} 
                  className={inputClass} 
                  placeholder="Nhập link tài liệu (Google Drive, PDF...)" 
                />
              </div>
            </div>

            {/* LINK FORM ĐÁNH GIÁ */}
            <div>
              <label className={labelClass}>Link Form đánh giá</label>
              <input type="text" readOnly={!isEditMode} value={event.Event_feedback || ''} onChange={e => setEvent({...event, Event_feedback: e.target.value})} className={inputClass} placeholder="Nhập link Google Form..." />
            </div>

            {/* NHẠC HIỆU SỰ KIỆN (INTRO AUDIO) */}
            <div className="bg-gray-50 p-4 border border-gray-200 rounded-lg flex flex-col gap-3">
              <label className={labelClass}>Nhạc hiệu sự kiện (Intro Audio)</label>
              <div className="flex flex-col gap-3">
                <div className="flex flex-col sm:flex-row items-center gap-3 w-full">
                  <input 
                    type="text" 
                    readOnly 
                    value={event.Event_intro_audio || ''} 
                    className={inputClass + " font-mono text-[11px]"} 
                    placeholder="Chưa có nhạc hiệu..." 
                  />
                  {isEditMode && (
                    <button 
                      type="button" 
                      onClick={handleSelectIntroAudio}
                      className="w-full sm:w-auto shrink-0 bg-white border border-gray-300 px-4 py-2.5 rounded-lg text-sm font-semibold text-gray-700 hover:bg-gray-50 active:scale-95 transition-all shadow-sm flex items-center justify-center gap-2"
                    >
                      <i className="ph ph-music-notes"></i> Chọn nhạc
                    </button>
                  )}
                </div>

                {/* KHUNG PREVIEW NGHE THỬ AUDIO */}
                {event.Event_intro_audio && (
                  <div className="bg-white border border-gray-200 rounded-lg p-2 shadow-inner flex flex-col gap-2">
                    <div className="flex justify-between items-center px-1">
                      <span className="text-[10px] font-bold text-gray-400 uppercase tracking-tighter">Preview Audio</span>
                      <button type="button" onClick={() => copyToClipboard(event.Event_intro_audio, "Đã sao chép link nhạc!")} className="text-gray-400 hover:text-[#1e3a8a]" title="Sao chép link nhạc">
                        <i className="ph ph-copy"></i>
                      </button>
                    </div>
                    <audio 
                      controls 
                      src={event.Event_intro_audio} 
                      className="w-full h-8"
                    >
                      Trình duyệt không hỗ trợ nghe nhạc.
                    </audio>
                  </div>
                )}
              </div>
            </div>

            {/* KHỐI METADATA SYSTEM */}
            <div className="bg-gray-50 p-4 border border-gray-200 rounded-lg flex flex-col gap-3">
              <div className="grid grid-cols-2 gap-4">
                <div>
                  <span className="block text-xs text-gray-400 font-semibold uppercase tracking-wider">Ngày tạo sự kiện:</span>
                  <span className="text-sm font-medium text-gray-800 block mt-1">{formatFullDateTime(event.Created_at)}</span>
                </div>
                <div>
                  <span className="block text-xs text-gray-400 font-semibold uppercase tracking-wider">Cập nhật lần cuối:</span>
                  <span className="text-sm font-medium text-gray-800 block mt-1">{formatFullDateTime(event.Last_update)}</span>
                </div>
              </div>
              <div className="border-t border-gray-200 pt-3 mt-1">
                <button type="button" onClick={() => copyToClipboard(`/events/${event.Event_id}`, "Đã sao chép liên kết nội bộ!")} className="w-full text-xs font-bold text-white bg-[#1e3a8a] px-4 py-2.5 rounded-lg flex items-center justify-center gap-2 hover:bg-[#172554] transition-colors active:scale-95 shadow-md">
                  <i className="ph ph-link text-base"></i> Sao chép liên kết nội bộ
                </button>
              </div>
            </div>

          </div>

        </div>
      </div>
    </div>
  );
}