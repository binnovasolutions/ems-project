// src/pages/Event/EventCreate.jsx
import React, { useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { apiService } from '../../services/api.service';
import { ENDPOINTS } from '../../constants/api';
import { useMediaLibrary } from '../../contexts/MediaContext';
import { isVideoUrl } from '../../utils/media';

// Helper: Format ngày giờ dùng cho thẻ <input type="datetime-local"> (yyyy-MM-ddThh:mm)
// Hàm này giúp dịch ngược giờ UTC về giờ Local (Việt Nam) để không bị nhảy giờ
const formatForInput = (isoString) => {
  if (!isoString) return '';
  
  // Tránh convert lại nếu người dùng đang gõ (đã là chuỗi local)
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

export default function EventCreate() {
  const navigate = useNavigate();
  const { openMedia } = useMediaLibrary();

  // State quản lý dữ liệu form
  const [event, setEvent] = useState({
    Title: '',
    Description: '',
    Content: '',
    Img_url: '',
    Event_background: '',
    Event_logo: '',
    Event_intro_audio: '',
    Target_audience: '',
    Priority: 1,
    Start_time: '',
    End_time: '',
    Deadline_time: '',
    Status_event: 'open',
    Doc_private: '',
    Enable_doc: false,
    Event_feedback: '',
    Event_active: 'active'
  });

  const [isSaving, setIsSaving] = useState(false);
  const [toast, setToast] = useState({ msg: '', type: 'default' });

  const showToast = (msg, type = 'default') => {
    setToast({ msg, type });
    setTimeout(() => setToast({ msg: '', type: 'default' }), 3000);
  };

  const handleCreate = async () => {
    // --- VALIDATION ---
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
      // Clone dữ liệu để xử lý trước khi gửi API
      const payload = { ...event };

      // Convert thời gian về chuẩn ISO (UTC) cho Backend
      const timeFields = ['Start_time', 'End_time', 'Deadline_time'];
      timeFields.forEach(field => {
        if (payload[field] && !payload[field].endsWith('Z')) {
          payload[field] = new Date(payload[field]).toISOString();
        }
      });

      const res = await apiService.post(ENDPOINTS.CREATE_EVENT, payload);
      
      if (res?.success || res?.status === 'success') {
        showToast("Tạo sự kiện thành công!", "success");
        
        // Chờ dữ liệu trả về để lấy ID mới tạo từ backend
        const newId = res?.data?.id || (Array.isArray(res?.data) && res.data[0]?.id);
        
        if (newId) {
          // Chuyển hướng sang trang chi tiết tương ứng sau 1.5s
          setTimeout(() => {
            navigate(`/event/${newId}`);
          }, 1500);
        } else {
          // Trường hợp backend không trả về ID, thông báo và quay về danh sách
          showToast("Tạo thành công! Đang quay về danh sách...", "success");
          setTimeout(() => {
            navigate('/event');
          }, 1500);
        }
      } else {
        showToast(res?.error || "Tạo sự kiện thất bại", "error");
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
      showToast("Đã chọn ảnh banner sự kiện", "success");
    });
  };

  const handleSelectBackground = () => {
    openMedia((url) => {
      setEvent({ ...event, Event_background: url });
      showToast("Đã chọn ảnh background sự kiện", "success");
    });
  };

  const handleSelectLogo = () => {
    openMedia((url) => {
      setEvent({ ...event, Event_logo: url });
      showToast("Đã chọn logo BTC", "success");
    });
  };

  // Hàm chọn nhạc hiệu
  const handleSelectIntroAudio = () => {
    openMedia((url) => {
      setEvent({ ...event, Event_intro_audio: url });
      showToast("Đã chọn nhạc hiệu sự kiện", "success");
    });
  };

  // Các class CSS đồng bộ trang Detail
  const inputClass = `w-full px-4 py-2.5 border border-gray-300 rounded-lg text-sm focus:outline-none transition-colors bg-white text-gray-900 focus:border-[#1e3a8a] focus:ring-1 focus:ring-blue-100`;
  const labelClass = "block text-sm font-semibold text-gray-700 mb-1";

  return (
    <div className="font-sans max-w-[1200px] mx-auto flex flex-col gap-6 animate-fade-in pb-10">
      {/* TOAST */}
      {toast.msg && (
        <div className={`fixed bottom-8 left-1/2 transform -translate-x-1/2 text-white px-6 py-3.5 rounded-xl shadow-2xl text-base font-bold z-[100] animate-fade-in flex items-center gap-2.5 min-w-[280px] justify-center transition-colors ${toast.type === 'success' ? 'bg-green-600' : toast.type === 'error' ? 'bg-red-600' : 'bg-gray-800'}`}>
          <i className={`ph ${toast.type === 'success' ? 'ph-check-circle' : toast.type === 'error' ? 'ph-warning' : 'ph-info'}`}></i>
          <span>{toast.msg}</span>
        </div>
      )}

      {/* KHUNG NỀN TRẮNG NGUYÊN KHỐI BAO QUANH HEADER VÀ FORM */}
      <div className="bg-white p-6 rounded-xl shadow-sm border border-gray-100 relative overflow-hidden">
        
        {/* TOP HEADER */}
        <div className="pb-4 border-b border-gray-200 flex flex-col md:flex-row items-start md:items-center justify-between gap-4">
          <h2 className="text-xl font-bold text-[#1e3a8a] flex items-center gap-2">
            <i className="ph ph-calendar-plus"></i> Thêm mới sự kiện
          </h2>

          <div className="flex gap-2 w-full md:w-auto shrink-0">
            <Link to="/event" className="px-4 py-2 rounded-lg font-semibold text-sm transition flex items-center justify-center gap-2 shadow-sm border bg-white border-gray-300 text-gray-700 hover:bg-gray-50 active:scale-95 flex-1 md:flex-none">
              <i className="ph ph-x"></i> Hủy
            </Link>
            <button 
              type="button" 
              onClick={handleCreate} 
              disabled={isSaving} 
              className="px-6 py-2 rounded-lg font-bold text-sm transition flex items-center justify-center gap-2 shadow-sm border bg-[#1e3a8a] text-white border-[#1e3a8a] hover:bg-[#172554] active:scale-95 flex-1 md:flex-none"
            >
              {isSaving ? <i className="ph ph-spinner animate-spin"></i> : <i className="ph ph-floppy-disk"></i>}
              {isSaving ? 'Đang tạo...' : 'Tạo sự kiện'}
            </button>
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
                    Ảnh Banner sự kiện <span className="text-red-500">*</span><span className="block text-xs text-gray-400 font-normal">(Tỉ lệ 16:9)</span>
                  </label>
                  <div className="relative group aspect-video rounded-lg overflow-hidden border border-gray-300 shadow-sm bg-white w-full">
                    {event.Img_url ? (
                      <img src={event.Img_url} alt="banner" className="w-full h-full object-cover" />
                    ) : (
                      <div className="w-full h-full bg-white flex items-center justify-center text-gray-400 border border-gray-200 shadow-inner">
                        <i className="ph ph-image text-3xl opacity-40"></i>
                      </div>
                    )}
                  </div>
                </div>
                
                <button type="button" onClick={handleSelectMedia} className="w-full mt-2 bg-white border border-gray-300 px-3 py-2 rounded-md text-xs text-gray-700 hover:bg-gray-100 active:scale-95 transition-all shadow-sm font-semibold flex items-center justify-center gap-1.5">
                  <i className="ph ph-camera"></i> Chọn từ thư viện
                </button>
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
                  </div>
                </div>
                
                <button type="button" onClick={handleSelectBackground} className="w-full mt-2 bg-white border border-gray-300 px-3 py-2 rounded-md text-xs text-gray-700 hover:bg-gray-100 active:scale-95 transition-all shadow-sm font-semibold flex items-center justify-center gap-1.5">
                  <i className="ph ph-camera"></i> Chọn từ thư viện
                </button>
              </div>

              {/* Khối quản lý Logo BTC */}
              <div className="flex flex-col gap-2.5 bg-gray-50 p-4 border border-gray-200 rounded-lg justify-between">
                <div>
                  <label className="block text-sm font-semibold text-gray-700 mb-1.5">
                    Logo BTC <span className="block text-xs text-gray-400 font-normal">(Ảnh thay thế avatar khách)</span>
                  </label>
                  <div className="relative group aspect-video rounded-lg overflow-hidden border border-gray-300 shadow-sm bg-white w-full">
                    {event.Event_logo ? (
                      <>
                        <img src={event.Event_logo} alt="logo BTC" className="w-full h-full object-contain p-2" />
                        <button type="button" onClick={() => setEvent({ ...event, Event_logo: '' })} className="absolute top-1 right-1 bg-white/90 border border-gray-200 text-gray-500 rounded shadow-sm w-6 h-6 flex items-center justify-center hover:bg-white hover:text-red-600 z-10" title="Bỏ logo">
                          <i className="ph ph-x text-sm"></i>
                        </button>
                      </>
                    ) : (
                      <div className="w-full h-full bg-white flex items-center justify-center text-gray-400 border border-gray-200 shadow-inner">
                        <i className="ph ph-image text-3xl opacity-40"></i>
                      </div>
                    )}
                  </div>
                </div>

                <button type="button" onClick={handleSelectLogo} className="w-full mt-2 bg-white border border-gray-300 px-3 py-2 rounded-md text-xs text-gray-700 hover:bg-gray-100 active:scale-95 transition-all shadow-sm font-semibold flex items-center justify-center gap-1.5">
                  <i className="ph ph-camera"></i> Chọn từ thư viện
                </button>
              </div>

            </div>

            <div>
              <label className={labelClass}>Tên sự kiện <span className="text-red-500">*</span></label>
              <input 
                type="text" 
                value={event.Title} 
                onChange={e => setEvent({...event, Title: e.target.value})} 
                className={inputClass} 
                placeholder="Nhập tên sự kiện..." 
              />
            </div>

            <div>
              <div className="flex justify-between mb-1">
                <label className={labelClass}>Mô tả ngắn <span className="text-red-500">*</span></label>
                <span className="text-xs text-gray-400">{(event.Description || '').length}/500</span>
              </div>
              <textarea 
                rows="3" 
                maxLength={500} 
                value={event.Description} 
                onChange={e => setEvent({...event, Description: e.target.value})} 
                className={`${inputClass} resize-y min-h-[80px] leading-relaxed`} 
                placeholder="Tóm tắt ngắn gọn nội dung..." 
              />
            </div>

            <div>
              <label className={labelClass}>Nội dung chi tiết <span className="text-red-500">*</span></label>
              <textarea 
                rows="6" 
                value={event.Content} 
                onChange={e => setEvent({...event, Content: e.target.value})} 
                className={`${inputClass} resize-y min-h-[150px] leading-relaxed`} 
                placeholder="Trình bày chi tiết các yêu cầu kỹ thuật, timeline, chương trình..." 
              />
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
                    value={formatForInput(event.Start_time)} 
                    onChange={e => setEvent({...event, Start_time: e.target.value})} 
                    className={inputClass + " text-[13px]"} 
                  />
                </div>
                <div>
                  <label className={labelClass}>Thời gian Kết thúc <span className="text-red-500">*</span></label>
                  <input 
                    type="datetime-local" 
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
                    value={formatForInput(event.Deadline_time)} 
                    onChange={e => setEvent({...event, Deadline_time: e.target.value})} 
                    className={inputClass + " text-[13px]"} 
                  />
                </div>
                <div>
                  <label className={labelClass}>Độ ưu tiên</label>
                  <input 
                    type="number" 
                    value={event.Priority} 
                    onChange={e => setEvent({...event, Priority: parseInt(e.target.value) || 1})} 
                    className={inputClass} 
                  />
                </div>
              </div>

              <div className="grid grid-cols-2 gap-4">
                <div>
                  <label className={labelClass}>Tiến độ thực tế</label>
                  <select 
                    className={inputClass} 
                    value={event.Status_event} 
                    onChange={e => setEvent({...event, Status_event: e.target.value})}
                  >
                    <option value="open">Đang mở</option>
                    <option value="check-in">Mở check-in</option>
                    <option value="lock">Khóa đăng ký</option>
                    <option value="close">Đã kết thúc</option>
                  </select>
                </div>
                <div>
                  <label className={labelClass}>Trạng thái hiển thị</label>
                  <select 
                    className={inputClass} 
                    value={event.Event_active} 
                    onChange={e => setEvent({...event, Event_active: e.target.value})}
                  >
                    <option value="active">Công khai</option>
                    <option value="inactive">Ẩn trong mini app</option>
                  </select>
                </div>
              </div>

              <div>
                <label className={labelClass}>Đối tượng tham gia</label>
                <input 
                  type="text" 
                  value={event.Target_audience} 
                  onChange={e => setEvent({...event, Target_audience: e.target.value})} 
                  className={inputClass} 
                  placeholder="VD: Hội viên, Khách mời..." 
                />
              </div>
            </div>

            {/* KHỐI TÀI LIỆU ĐÍNH KÈM NỘI BỘ */}
            <div className="bg-gray-50 p-4 border border-gray-200 rounded-lg flex flex-col gap-3">
              <label className="block text-sm font-semibold text-gray-700">Tài liệu đính kèm nội bộ</label>
              <div className="flex flex-col sm:flex-row items-center gap-3 w-full">
                <select 
                  value={event.Enable_doc.toString()} 
                  onChange={e => setEvent({...event, Enable_doc: e.target.value === 'true'})} 
                  className={`w-full sm:w-[140px] ${inputClass}`}
                >
                  <option value="false">Tắt tài liệu</option>
                  <option value="true">Bật tài liệu</option>
                </select>
                <input 
                  type="text" 
                  value={event.Doc_private} 
                  onChange={e => setEvent({...event, Doc_private: e.target.value})} 
                  className={inputClass} 
                  placeholder="Nhập link tài liệu (Google Drive, PDF...)" 
                />
              </div>
            </div>

            {/* LINK FORM ĐÁNH GIÁ */}
            <div>
              <label className={labelClass}>Link Form đánh giá</label>
              <input 
                type="text" 
                value={event.Event_feedback} 
                onChange={e => setEvent({...event, Event_feedback: e.target.value})} 
                className={inputClass} 
                placeholder="Nhập link Google Form..." 
              />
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
                    placeholder="Chọn file mp3 từ thư viện..." 
                  />
                  <button 
                    type="button" 
                    onClick={handleSelectIntroAudio}
                    className="w-full sm:w-auto shrink-0 bg-white border border-gray-300 px-4 py-2.5 rounded-lg text-sm font-semibold text-gray-700 hover:bg-gray-50 active:scale-95 transition-all shadow-sm flex items-center justify-center gap-2"
                  >
                    <i className="ph ph-music-notes"></i> Chọn nhạc
                  </button>
                </div>

                {/* KHUNG PREVIEW NGHE THỬ AUDIO */}
                {event.Event_intro_audio && (
                  <div className="bg-white border border-gray-200 rounded-lg p-2 shadow-inner flex flex-col gap-2">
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

          </div>

        </div>
      </div>
    </div>
  );
}