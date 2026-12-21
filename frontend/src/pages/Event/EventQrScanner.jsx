// src/pages/Event/EventQrScanner.jsx
import React, { useState, useEffect, useRef } from 'react';
import { useParams, Link } from 'react-router-dom';
import { Html5Qrcode } from 'html5-qrcode';
import { apiService } from '../../services/api.service';
import { ENDPOINTS } from '../../constants/api';
import { avatarFallback } from '../../utils/media';

const fmtMoney = (n) => `${(n || 0).toLocaleString('vi-VN')}đ`;

const AVAILABLE_GATES = [
  { id: 'gate1', label: 'Cổng 1' },
  { id: 'gate2', label: 'Cổng 2' },
  { id: 'gate3', label: 'Cổng 3' },
  { id: 'gate4', label: 'Cổng 4' },
  { id: 'gate5', label: 'Cổng 5' },
];

export default function EventQrScanner() {
  const { id } = useParams();
  const eventId = id || '';

  // --- STATE CONFIG ---
  const [selectedGate, setSelectedGate] = useState('');
  const [isSetupDone, setIsSetupDone] = useState(false);
  const [isAutoMode, setIsAutoMode] = useState(false); // Trạng thái Tự động / Thủ công

  // --- STATE LOGIC QUÉT ---
  const [scanStatus, setScanStatus] = useState('idle'); 
  const [scannedCode, setScannedCode] = useState(''); 
  const [guestInfo, setGuestInfo] = useState(null); 
  const [statusMessage, setStatusMessage] = useState('');
  
  const [toast, setToast] = useState({ msg: '', type: 'default' });

  // --- COOLDOWN CACHE ---
  const qrScannerRef = useRef(null);
  const lastScanned = useRef({ code: '', time: 0 }); // Lưu mã và thời điểm kết thúc luồng cuối
  const lastToastTime = useRef(0); // Bộ đệm để chống spam thông báo lỗi liên tục do FPS camera

  const showToast = (msg, type = 'default') => {
    setToast({ msg, type });
    setTimeout(() => setToast({ msg: '', type: 'default' }), 5000);
  };

  // Khởi tạo Camera
  useEffect(() => {
    if (!isSetupDone) return;

    const html5Qrcode = new Html5Qrcode("qr-reader-viewport");
    qrScannerRef.current = html5Qrcode;

    const config = { 
      fps: 10, 
      aspectRatio: 1.0, 
      qrbox: (width, height) => {
        const minEdge = Math.min(width, height);
        const qrboxSize = Math.floor(minEdge * 0.7); 
        return { width: qrboxSize, height: qrboxSize };
      }
    };

    html5Qrcode.start(
      { facingMode: "environment" },
      config,
      (decodedText) => {
        // STATE LOCK: Chỉ nhận mã mới nếu đang rảnh
        if (scanStatus === 'idle') {
          const text = decodedText.trim();
          const now = Date.now();

          // COOLDOWN CACHE: Tính 10s (10000ms) từ lúc KẾT THÚC chu trình trước
          if (lastScanned.current.code === text && (now - lastScanned.current.time < 10000)) {
            // Chỉ hiện thông báo mỗi 5s một lần để không bị giật lag khung hình do camera quét liên tục
            if (now - lastToastTime.current > 5000) {
              showToast("Mã vé này vừa được check-in trước đó, vui lòng thử lại sau vài giây.", "error");
              lastToastTime.current = now;
            }
            return; // Ngó lơ hoàn toàn
          }

          // Bắt đầu một luồng mới với mã hợp lệ
          lastScanned.current.code = text; 
          // (Không cập nhật time ở đây, time sẽ được cập nhật ở hàm resetScanner lúc kết thúc)

          setScannedCode(text);
          setScanStatus('scanned'); 
        }
      },
      () => { }
    ).catch(err => {
      showToast("Không thể truy cập Camera. Vui lòng cấp quyền!", "error");
      setIsSetupDone(false);
    });

    return () => {
      if (html5Qrcode.isScanning) {
        html5Qrcode.stop().catch(e => console.error(e));
      }
    };
  }, [isSetupDone, scanStatus]);

  // --- LUỒNG TỰ ĐỘNG (AUTO MODE LOGIC) ---
  // 1. Tự động gọi Check-in ngay khi vừa quét được mã
  useEffect(() => {
    if (isAutoMode && scanStatus === 'scanned') {
      handleConfirmCheckIn();
    }
  }, [scanStatus, isAutoMode]);

  // 2. Tự động gọi Lên LED sau khi check-in thành công (đợi 2.5s để xem thông tin)
  useEffect(() => {
    if (isAutoMode && scanStatus === 'checked-in' && guestInfo) {
      const timer = setTimeout(() => {
        handleWelcomeLed();
      }, 2500);
      return () => clearTimeout(timer);
    }
  }, [scanStatus, isAutoMode, guestInfo]);

  // 3. Tự động reset lại nếu lỗi (đợi 2.5s để xem lỗi)
  useEffect(() => {
    if (isAutoMode && scanStatus === 'error') {
      const timer = setTimeout(() => {
        resetScanner();
      }, 2500);
      return () => clearTimeout(timer);
    }
  }, [scanStatus, isAutoMode]);


  // HÀNH ĐỘNG 1: XÁC NHẬN CHECK-IN
  const handleConfirmCheckIn = async () => {
    setScanStatus('processing');
    setStatusMessage('Đang xác thực vé...');

    try {
      const codeToSubmit = isAutoMode ? lastScanned.current.code : scannedCode;

      const response = await apiService.post(ENDPOINTS.UPDATE_TICKET, {
        Ticket_id: codeToSubmit,
        Status_ticket: 'checked-in'
      });

      const resData = Array.isArray(response) ? response[0] : response;

      if (resData?.status === 'success' || resData?.success) {
        const guestData = (resData.data && Array.isArray(resData.data)) ? resData.data[0] : resData.data;
        
        showToast("Check-in thành công!", "success");
        setGuestInfo(guestData || {});
        setScanStatus('checked-in'); 
      } else {
        triggerError(resData?.message || resData?.error || 'Mã vé không hợp lệ!');
      }
    } catch (err) {
      triggerError('Không kết nối được máy chủ!');
    }
  };

  // HÀNH ĐỘNG 2: GỬI LÊN MÀN HÌNH CHÀO MỪNG
  const handleWelcomeLed = async () => {
    setScanStatus('processing');
    setStatusMessage('Đang đẩy dữ liệu chào mừng...');
    try {
      const payload = {
        ...guestInfo,
        event_id: eventId
      };
      
      if (selectedGate) {
        payload.gate = selectedGate;
      }

      await apiService.post(ENDPOINTS.UPDATE_LED_SCREEN, payload);
      showToast("Đã gửi thông báo chào mừng thành công.", "success");
    } catch (e) {
      console.error(e);
      showToast("Lỗi đồng bộ màn hình LED", "error");
    } finally {
      resetScanner();
    }
  };

  const resetScanner = () => {
    // Bắt đầu tính giờ 10s cooldown kể từ khoảnh khắc máy quét sẵn sàng trở lại (idle)
    lastScanned.current.time = Date.now();

    setScanStatus('idle');
    setScannedCode('');
    setGuestInfo(null);
    setStatusMessage('');
  };

  const triggerError = (msg) => {
    setScanStatus('error');
    setStatusMessage(msg);
    if (!isAutoMode) {
      setTimeout(() => {
        resetScanner();
      }, 2500); 
    }
  };

  // ========================================================
  // GIAO DIỆN 1: MÀN HÌNH SETUP
  // ========================================================
  if (!isSetupDone) {
    return (
      <div className="min-h-dvh flex items-center justify-center p-4 animate-fade-in font-sans bg-gray-50">
        <div className="bg-white rounded-2xl shadow-xl border border-gray-100 p-6 md:p-8 max-w-md w-full">
          <div className="w-16 h-16 bg-blue-50 text-[#1e3a8a] rounded-full flex items-center justify-center mx-auto mb-4">
            <i className="ph ph-qr-code text-4xl"></i>
          </div>
          
          <h2 className="text-xl font-bold text-center text-gray-900 mb-1">Cấu hình Trạm Quét QR</h2>
          <p className="text-xs text-gray-400 text-center mb-6">Thiết lập vị trí và cơ chế vận hành trạm đón tiếp đại biểu</p>

          <div className="space-y-5">
            <div>
              <label className="block text-xs font-bold text-gray-500 uppercase tracking-wider mb-2">Vị trí Cổng Check-In:</label>
              <select 
                value={selectedGate}
                onChange={(e) => setSelectedGate(e.target.value)}
                className="w-full px-4 py-3 bg-gray-50 border border-gray-300 rounded-xl text-sm font-semibold focus:outline-none focus:border-[#1e3a8a] text-gray-800"
              >
                <option value="">Mặc định (tất cả)</option>
                {AVAILABLE_GATES.map(g => (
                  <option key={g.id} value={g.id}>{g.label}</option>
                ))}
              </select>
            </div>

            <div>
              <label className="block text-xs font-bold text-gray-500 uppercase tracking-wider mb-2">Cơ chế xác thực:</label>
              <div className="flex gap-2 bg-gray-100 p-1 rounded-xl border border-gray-200">
                <button
                  type="button"
                  onClick={() => setIsAutoMode(false)}
                  className={`flex-1 py-2.5 text-sm font-bold rounded-lg transition-all flex items-center justify-center gap-2 ${!isAutoMode ? 'bg-white text-[#1e3a8a] shadow-sm' : 'text-gray-500 hover:text-gray-700'}`}
                >
                  <i className="ph ph-hand-pointing text-lg"></i> Thủ công
                </button>
                <button
                  type="button"
                  onClick={() => setIsAutoMode(true)}
                  className={`flex-1 py-2.5 text-sm font-bold rounded-lg transition-all flex items-center justify-center gap-2 ${isAutoMode ? 'bg-white text-green-600 shadow-sm' : 'text-gray-500 hover:text-gray-700'}`}
                >
                  <i className="ph ph-lightning text-lg"></i> Tự động
                </button>
              </div>
            </div>

            <div className="pt-2 flex flex-col gap-3">
              <button
                type="button"
                onClick={() => setIsSetupDone(true)}
                className="w-full bg-[#1e3a8a] hover:bg-[#172554] text-white font-bold py-3.5 rounded-xl transition-all shadow-md active:scale-95 flex items-center justify-center gap-2 text-sm"
              >
                <i className="ph ph-camera-rotate text-xl"></i> Kích hoạt Camera Quét
              </button>

              <Link 
                to={`/event/registrations/${eventId}`} 
                className="w-full bg-gray-900 hover:bg-black text-white font-bold py-3.5 rounded-xl transition-all shadow-md active:scale-95 flex items-center justify-center gap-2 text-sm"
              >
                <i className="ph ph-arrow-left text-xl"></i> Trở lại trang danh sách
              </Link>
            </div>
          </div>
        </div>
      </div>
    );
  }

  // ========================================================
  // GIAO DIỆN 2: MÀN HÌNH QUÉT CAMERA
  // ========================================================
  const backgroundFlashClass = scanStatus === 'error' ? 'bg-red-900' : 'bg-gray-900';

  return (
    <div className={`fixed inset-0 z-50 flex flex-col items-center justify-between gap-3 p-4 overflow-y-auto transition-colors duration-300 font-sans ${backgroundFlashClass}`}>
      
      {/* THÔNG BÁO TOAST */}
      {toast.msg && (
        <div className="fixed bottom-8 left-1/2 bg-white/10 backdrop-blur-xl text-white px-6 py-4 rounded-xl shadow-2xl text-sm font-bold z-[100] flex items-center gap-3 border border-white/20 w-max max-w-[90vw] animate-toast-slide-up">
          <i className={`ph ${toast.type === 'success' ? 'ph-check-circle text-green-400' : toast.type === 'error' ? 'ph-x-circle text-red-400' : 'ph-info text-yellow-400'} text-2xl`}></i>
          <span>{toast.msg}</span>
        </div>
      )}

      {/* ZONE 1: TOP BAR */}
      <div className="w-full max-w-sm h-[50px] flex justify-between items-center bg-black/40 backdrop-blur-md border border-white/10 px-4 rounded-xl text-white text-xs font-semibold shrink-0">
        <div className="flex items-center gap-3">
          <span className="flex items-center gap-1">
            <i className="ph ph-door-open text-base text-yellow-400"></i> 
            {selectedGate ? AVAILABLE_GATES.find(g=>g.id===selectedGate)?.label : 'Mặc định'}
          </span>
          <span className="text-white/20">|</span>
          <span className={`flex items-center gap-1 ${isAutoMode ? 'text-green-400' : 'text-blue-400'}`}>
            <i className={isAutoMode ? 'ph ph-lightning' : 'ph ph-hand-pointing'}></i> 
            {isAutoMode ? 'Tự động' : 'Thủ công'}
          </span>
        </div>
        <button 
          type="button" 
          onClick={() => setIsSetupDone(false)} 
          className="bg-white/10 hover:bg-red-600 px-3 py-1.5 rounded-lg text-[11px] transition-colors active:scale-95 border border-white/5"
        >
          <i className="ph ph-gear"></i> Thiết lập
        </button>
      </div>

      {/* ZONE 2: MESSAGE BOX */}
      <div className="w-full max-w-sm h-[260px] flex flex-col justify-end pb-4 shrink-0 relative">
        
        {scanStatus === 'idle' && (
          <div className="text-center text-white/60 animate-fade-in absolute w-full bottom-4">
            <i className="ph ph-qr-code text-4xl mb-2"></i>
            <p className="font-bold text-sm">Đang chờ quét mã...</p>
            <p className="text-[10px] mt-1 opacity-70">Đưa mã QR vào giữa khung hình bên dưới</p>
          </div>
        )}

        {scanStatus === 'processing' && (
          <div className="text-center text-white animate-fade-in absolute w-full bottom-4 flex flex-col items-center">
            <i className="ph ph-circle-notch animate-spin text-4xl mb-3 text-[#ff4444]"></i>
            <p className="font-bold text-sm bg-black/50 px-4 py-1.5 rounded-full backdrop-blur-sm">{statusMessage}</p>
          </div>
        )}

        {scanStatus === 'scanned' && (
          <div className="bg-white/10 backdrop-blur-sm border border-white/20 rounded-xl p-4 text-center shadow-lg animate-slide-up absolute w-full bottom-4">
            <p className="text-[10px] font-bold text-gray-300 uppercase tracking-wider mb-1">Mã vé vừa quét</p>
            <h3 className="text-xl font-black text-white font-mono tracking-widest break-all">
              {isAutoMode ? lastScanned.current.code : scannedCode}
            </h3>
          </div>
        )}

        {scanStatus === 'checked-in' && guestInfo && (
          <div className="bg-white rounded-xl p-4 shadow-2xl border border-gray-100 animate-slide-up absolute w-full bottom-4 overflow-hidden">
            <div className="absolute top-0 left-0 w-1 h-full bg-green-500"></div>
            
            <div className="flex justify-between items-center pb-2 border-b border-gray-100 mb-3">
              <h3 className="font-bold text-gray-800 text-sm flex items-center gap-1.5">
                <i className="ph ph-check-circle text-lg text-green-600"></i> Xác thực thành công
              </h3>
              <span className="bg-gray-100 text-gray-600 px-2 py-0.5 rounded text-[11px] font-mono font-bold">
                {guestInfo.Ticket_id || (isAutoMode ? lastScanned.current.code : scannedCode)}
              </span>
            </div>

            <div className="flex items-center gap-3">
              <img
                src={guestInfo.Avatar_url || avatarFallback(guestInfo.Fullname, 'ff0000')}
                alt="avatar"
                className="w-16 h-16 rounded-full object-cover border border-gray-200 flex-shrink-0"
                onError={(e) => { e.target.src = avatarFallback(guestInfo.Fullname, 'ff0000'); }}
              />
              <div className="min-w-0 flex-1">
                <p className="text-base font-black text-gray-900 truncate">
                  {guestInfo.Fullname || 'Người tham dự'}
                </p>
                <p className="text-xs font-semibold text-gray-500 line-clamp-2 mt-0.5">
                  {guestInfo.Role || 'Khách mời'}
                </p>
                <p className="text-xs text-gray-600 truncate mt-0.5">
                  {guestInfo.Position || 'Chưa cập nhật chức vụ'}
                </p>
                <p className="text-xs font-bold text-[#1e3a8a] truncate mt-0.5">
                  {guestInfo.Company || 'Chưa cập nhật đơn vị'}
                </p>
                <div className="mt-1.5 pt-1.5 border-t border-gray-200 space-y-0.5">
                  <p className="text-xs m-0">
                    <span className="text-gray-400">Gala: </span>
                    <span className="font-bold text-gray-700">
                      {guestInfo.Attend_gala ? 'Tham dự' : 'Không tham dự'}
                    </span>
                  </p>
                  <p className="text-xs font-bold m-0">
                    {!guestInfo.Attend_gala ? (
                      <span className="text-gray-400">---</span>
                    ) : !guestInfo.Gala_fee ? (
                      <span className="text-blue-600">Miễn phí</span>
                    ) : guestInfo.Paid_at ? (
                      <span className="text-green-600">Đã thanh toán: {fmtMoney(guestInfo.Gala_fee)}</span>
                    ) : (
                      <span className="text-red-600">Chưa thanh toán: {fmtMoney(guestInfo.Gala_fee)}</span>
                    )}
                  </p>
                </div>
              </div>
            </div>
          </div>
        )}

        {scanStatus === 'error' && (
          <div className="bg-red-600/90 backdrop-blur-md border border-red-400 rounded-xl p-4 text-center shadow-2xl text-white animate-scale-up absolute w-full bottom-4 flex flex-col justify-center items-center">
            <div className="w-8 h-8 bg-white/20 rounded-full flex items-center justify-center mb-2">
              <i className="ph text-xl ph-x-bold"></i>
            </div>
            <h2 className="text-sm font-black mb-1">THẤT BẠI!</h2>
            <p className="text-[11px] font-semibold opacity-90">{statusMessage}</p>
          </div>
        )}
      </div>

      {/* ZONE 3: CAMERA BOX */}
      <div className={`w-full max-w-sm aspect-square relative rounded-2xl overflow-hidden border-2 shadow-2xl bg-black shrink-0 transition-opacity duration-300 ${scanStatus === 'idle' ? 'border-white/30 opacity-100' : 'border-white/10 opacity-60 grayscale'}`}>
        {scanStatus === 'idle' && (
          <div className="absolute inset-x-0 h-0.5 bg-red-500 shadow-[0_0_12px_2px_#ef4444] z-20 animate-scan-laser top-0"></div>
        )}
        <div id="qr-reader-viewport" className="w-full h-full object-cover"></div>
        
        {scanStatus !== 'idle' && (
          <div className="absolute inset-0 bg-black/40 z-30"></div>
        )}
      </div>

      {/* ZONE 4: ACTION BUTTONS */}
      <div className="w-full max-w-sm h-[130px] flex flex-col justify-center shrink-0 relative mt-4">
        
        {scanStatus === 'idle' && (
          <div className="absolute w-full h-full"></div>
        )}

        {/* NẾU LÀ CHẾ ĐỘ THỦ CÔNG */}
        {!isAutoMode && scanStatus === 'scanned' && (
          <div className="flex gap-3 animate-fade-in absolute w-full top-0">
            <button
              type="button"
              onClick={resetScanner}
              className="flex-1 py-4 px-3 bg-white/10 hover:bg-white/20 text-white font-bold rounded-xl text-xs transition-all border border-white/20 active:scale-95 text-center"
            >
              Hủy / Quét lại
            </button>
            <button
              type="button"
              onClick={handleConfirmCheckIn}
              className="flex-[2] py-4 px-2 bg-green-600 hover:bg-green-700 text-white font-black rounded-xl text-[13px] transition-all shadow-[0_0_20px_rgba(22,163,74,0.4)] active:scale-95 uppercase flex justify-center items-center gap-1.5"
            >
              <i className="ph ph-check-circle text-lg"></i> Xác nhận Check-in
            </button>
          </div>
        )}

        {!isAutoMode && scanStatus === 'checked-in' && (
          <div className="flex gap-3 animate-slide-up absolute w-full top-0">
            <button
              type="button"
              onClick={resetScanner}
              className="flex-1 py-4 px-3 bg-white/10 hover:bg-white/20 text-white font-bold rounded-xl text-xs transition-all active:scale-95 border border-white/20 text-center"
            >
              Bỏ qua
            </button>
            <button
              type="button"
              onClick={handleWelcomeLed}
              className="flex-[2] py-4 px-4 bg-[#1e3a8a] hover:bg-[#172554] text-white font-bold rounded-xl text-sm transition-all shadow-[0_0_20px_rgba(153,0,0,0.4)] active:scale-95 flex items-center justify-center gap-2"
            >
              <i className="ph ph-hand-waving text-lg"></i> Chào mừng
            </button>
          </div>
        )}

        {!isAutoMode && scanStatus === 'error' && (
          <div className="absolute w-full top-0">
            <button
              type="button"
              onClick={resetScanner}
              className="w-full py-4 bg-white/20 hover:bg-white/30 text-white font-bold rounded-xl text-sm transition-all border border-white/30 active:scale-95 animate-fade-in"
            >
              Tiếp tục quét ngay
            </button>
          </div>
        )}

        {/* NẾU LÀ CHẾ ĐỘ TỰ ĐỘNG */}
        {isAutoMode && scanStatus === 'checked-in' && (
          <div className="absolute w-full top-0 flex flex-col items-center justify-center animate-fade-in bg-white/10 backdrop-blur-md rounded-xl p-4 border border-white/20">
            <div className="text-white text-xs font-bold mb-3 flex items-center gap-2">
              <i className="ph ph-paper-plane-tilt animate-bounce"></i> Tự động hiển thị màn hình chào mừng...
            </div>
            <div className="w-full h-1.5 bg-white/20 rounded-full overflow-hidden">
              <div className="h-full bg-green-500 animate-progress-bar"></div>
            </div>
          </div>
        )}

        {isAutoMode && scanStatus === 'error' && (
          <div className="absolute w-full top-0 flex flex-col items-center justify-center animate-fade-in bg-red-900/50 backdrop-blur-md rounded-xl p-4 border border-red-500/30">
            <div className="text-white text-xs font-bold mb-3 flex items-center gap-2">
              <i className="ph ph-arrow-counter-clockwise animate-spin-slow"></i> Tự động quét lại...
            </div>
            <div className="w-full h-1.5 bg-white/20 rounded-full overflow-hidden">
              <div className="h-full bg-red-400 animate-progress-bar"></div>
            </div>
          </div>
        )}

      </div>

      <style>{`
        @keyframes scanLaser {
          0% { top: 0%; }
          50% { top: 100%; }
          100% { top: 0%; }
        }
        .animate-scan-laser {
          animation: scanLaser 2.5s linear infinite;
        }
        @keyframes scaleUp {
          0% { transform: scale(0.9); opacity: 0; }
          100% { transform: scale(1); opacity: 1; }
        }
        .animate-scale-up {
          animation: scaleUp 0.3s cubic-bezier(0.34, 1.56, 0.64, 1) forwards;
        }
        @keyframes fade-in {
          from { opacity: 0; }
          to { opacity: 1; }
        }
        .animate-fade-in {
          animation: fade-in 0.3s ease-out forwards;
        }
        @keyframes slide-up {
          from { transform: translateY(10px); opacity: 0; }
          to { transform: translateY(0); opacity: 1; }
        }
        .animate-slide-up {
          animation: slide-up 0.3s ease-out forwards;
        }
        @keyframes toast-slide-up {
          from { transform: translate(-50%, 30px); opacity: 0; }
          to { transform: translate(-50%, 0); opacity: 1; }
        }
        .animate-toast-slide-up {
          animation: toast-slide-up 0.4s cubic-bezier(0.16, 1, 0.3, 1) forwards;
        }
        @keyframes progress-bar {
          0% { width: 0%; }
          100% { width: 100%; }
        }
        .animate-progress-bar {
          animation: progress-bar 2.5s linear forwards;
        }
        .animate-spin-slow {
          animation: spin 3s linear infinite;
        }
      `}</style>
    </div>
  );
}