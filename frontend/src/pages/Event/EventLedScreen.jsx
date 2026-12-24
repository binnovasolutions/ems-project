import React, { useState, useEffect, useRef } from 'react';
import { useParams } from 'react-router-dom';
import { supabase } from '../../services/supabaseClient';
import { isVideoUrl, avatarFallback } from '../../utils/media';

// Hằng số mặc định cho thời gian hiển thị (giây)
const DEFAULT_DISPLAY_DURATION_SECONDS = 10;

export default function EventLedScreen() {
  const { id, gate } = useParams(); 
  
  const DEFAULT_EVENT_TITLE = import.meta.env.VITE_DEFAULT_EVENT_TITLE || 'SỰ KIỆN';
  const DEFAULT_EVENT_BACKGROUND = import.meta.env.VITE_DEFAULT_EVENT_BACKGROUND || '';

  const [eventInfo, setEventInfo] = useState({
    title: DEFAULT_EVENT_TITLE,
    background: DEFAULT_EVENT_BACKGROUND
  });

  const [queue, setQueue] = useState([]);
  const [currentGuest, setCurrentGuest] = useState(null);
  const [hasReceivedPayload, setHasReceivedPayload] = useState(false);
  
  // State quản lý thời gian hiển thị
  const [displayDurationSeconds, setDisplayDurationSeconds] = useState(DEFAULT_DISPLAY_DURATION_SECONDS.toString());

  // Quy đổi số giây sang mili giây
  const parsedSeconds = parseFloat(displayDurationSeconds);
  const displayDurationMs = (!isNaN(parsedSeconds) && parsedSeconds > 0) ? Math.round(parsedSeconds * 1000) : 1000;

  // --- CÁC BIẾN QUẢN LÝ ÂM THANH ---
  const [isAudioUnlocked, setIsAudioUnlocked] = useState(false);
  const currentAudioRef = useRef(null);

  // [LUỒNG 1]: Rút người từ Hàng đợi (CHỈ RÚT KHI ĐÃ BẤM UNLOCK)
  useEffect(() => {
    if (!currentGuest && queue.length > 0 && isAudioUnlocked) {
      const nextGuest = queue[0];
      setCurrentGuest(nextGuest);
      setQueue(prevQueue => prevQueue.slice(1));
    }
  }, [currentGuest, queue, isAudioUnlocked]);

  // [LUỒNG 2]: XỬ LÝ ÂM THANH NỐI TIẾP VÀ TIMER CHỜ ĐỢI TÍCH HỢP
  useEffect(() => {
    let isCancelled = false; // Cờ an toàn dọn dẹp khi chuyển cảnh

    if (currentGuest) {
      let audioDone = false;
      let timerDone = false;

      // Hàm kiểm tra: Chỉ gỡ khách khi cả Nhạc VÀ Timer đều hoàn tất
      const checkAndClear = () => {
        if (audioDone && timerDone && !isCancelled) {
          setCurrentGuest(null);
        }
      };

      // 1. CHẠY NHẠC
      const playAudioSequence = async () => {
        const playNext = (url) => {
          return new Promise((resolve) => {
            if (!url || isCancelled) return resolve();
            
            const audio = new Audio(url);
            currentAudioRef.current = audio;
            audio.onended = resolve;
            audio.onerror = resolve; 
            
            audio.play().catch((err) => {
              console.error("Lỗi phát audio:", err);
              resolve(); 
            });
          });
        };

        // Phát nhạc nền Intro
        await playNext(currentGuest.intro_url);
        
        // Dừng 0.5s lấy hơi
        if (!isCancelled && currentGuest.intro_url && currentGuest.sound_welcome) {
          await new Promise(r => setTimeout(r, 500));
        }

        // Phát giọng đọc AI
        await playNext(currentGuest.sound_welcome);
        
        // Đánh dấu nhạc đã xong và kiểm tra
        if (!isCancelled) {
          audioDone = true;
          checkAndClear();
        }
      };

      playAudioSequence();

      // 2. CHẠY TIMER TỐI THIỂU
      const timer = setTimeout(() => {
        if (!isCancelled) {
          timerDone = true;
          checkAndClear();
        }
      }, displayDurationMs);

      // 3. CLEANUP: Chặn nhạc người cũ nếu có người mới chèn vào
      return () => {
        isCancelled = true;
        clearTimeout(timer);
        if (currentAudioRef.current) {
          currentAudioRef.current.pause();
          currentAudioRef.current.src = ""; 
        }
      };
    }
  }, [currentGuest, displayDurationMs]); 

  // [LUỒNG 3]: Lắng nghe Realtime từ Supabase
  useEffect(() => {
    const channelName = gate ? `binh-led-${id}-${gate}` : `binh-led-${id}`;

    const channel = supabase
      .channel(channelName) 
      .on(
        'postgres_changes', 
        { event: 'UPDATE', schema: 'public', table: 'led_display' },
        (payload) => {
          const newData = payload.new?.Payload; 

          if (newData) {
             const isMatchEvent = newData.event_id === id;
             const isMatchGate = gate ? (newData.gate === gate) : true;

             if (isMatchEvent && isMatchGate) {
                setHasReceivedPayload(true);

                if (newData.event_title) {
                  setEventInfo(prev => ({ ...prev, title: newData.event_title }));
                }
                if (newData.event_background) {
                  setEventInfo(prev => ({ ...prev, background: newData.event_background }));
                }

                setQueue(prev => [...prev, newData]);
             }
          }
        }
      )
      .subscribe();

    return () => {
      supabase.removeChannel(channel);
    }
  }, [id, gate]);

  // Hàm xử lý khi thay đổi input thời gian
  const handleDurationChange = (e) => {
    setDisplayDurationSeconds(e.target.value);
  };

  return (
    <div className="fixed inset-0 w-screen h-screen bg-[#0a0a0a] overflow-hidden flex flex-col items-center justify-center font-sans select-none">
      
      {isVideoUrl(eventInfo.background) ? (
        /* NỀN VIDEO: tự phát, tắt tiếng (bắt buộc để autoplay), lặp vô hạn.
           key theo URL để remount khi realtime đổi nền giữa chừng. */
        <video
          key={eventInfo.background}
          src={eventInfo.background}
          autoPlay
          muted
          loop
          playsInline
          preload="auto"
          className="absolute inset-0 w-full h-full object-cover blur-[7px] scale-110 transition-all duration-1000 z-0"
          onError={(e) => { e.currentTarget.style.display = 'none'; }}
        />
      ) : (
        <>
          {/* 1. LỚP LÓT MỜ (BLUR BACKGROUND): Phóng to lấp đầy màn hình và làm mờ */}
          <div
            className="absolute inset-0 bg-cover bg-center bg-no-repeat blur-[30px] opacity-80 scale-110 transition-all duration-1000"
            style={{ backgroundImage: `url('${eventInfo.background}')` }}
          ></div>

          {/* 2. LỚP ẢNH GỐC (CONTAIN BACKGROUND): Hiển thị trọn vẹn 100% ảnh */}
          <div
            className="absolute inset-0 bg-contain bg-center bg-no-repeat blur-[7px] transition-all duration-1000 z-0"
            style={{ backgroundImage: `url('${eventInfo.background}')` }}
          ></div>
        </>
      )}

      {/* 3. LỚP MẶT NẠ ĐEN & GRADIENT: Làm dịu nền để nổi bật chữ và Avatar lên */}
      <div className="absolute inset-0 bg-black/40 backdrop-blur-[2px] z-0"></div>
      <div className="absolute inset-0 bg-[radial-gradient(circle_at_center,_var(--tw-gradient-stops))] from-[#1e3a8a]/30 via-transparent to-[#000000]/90 z-0"></div>

      {/* Icon nhỏ góc màn hình, chỉ bật khi khách có dự Gala: xanh = đã thu/miễn phí, đỏ = chưa thu.
          Không dự Gala thì không hiện gì — để lễ tân đứng ngoài liếc nhanh mà không cần nhìn kỹ danh sách. */}
      {currentGuest?.attend_gala && (
        <div className="fixed top-3 right-3 md:top-4 md:right-4 z-20 pointer-events-none flex items-center justify-center w-8 h-8 md:w-10 md:h-10 rounded-full bg-white shadow-[0_2px_8px_rgba(0,0,0,0.4)]">
          <i className={`ph-fill ph-martini text-base md:text-xl ${
            currentGuest.paid_at || Number(currentGuest.gala_fee) === 0 ? 'text-emerald-600' : 'text-red-600'
          }`}></i>
        </div>
      )}

      {currentGuest ? (
        // HIỂN THỊ THÔNG TIN KHÁCH
        <div
          key={currentGuest.name || Date.now()} 
          className="relative z-10 flex flex-col items-center justify-center h-full w-full max-w-[95vw] md:max-w-7xl p-4 md:p-8 animate-blur-in"
        >
          {/* Tiêu đề sự kiện */}
          <div className="w-full text-center mb-6 md:mb-10 lg:mb-12 flex-shrink-0">
            <h3 className="text-[#e2e8f0] font-bold tracking-[0.15em] md:tracking-[0.25em] uppercase text-xl md:text-3xl lg:text-[4vh] drop-shadow-[0_2px_10px_rgba(0,0,0,0.8)] break-words [text-wrap:balance] leading-snug">
              {eventInfo.title}
            </h3>
            <div className="w-32 md:w-48 lg:w-64 h-1 bg-gradient-to-r from-transparent via-yellow-500 to-transparent mx-auto mt-4 opacity-80"></div>
          </div>

          {/* Avatar đại biểu */}
          <div className="mb-6 md:mb-8 lg:mb-10 relative flex-shrink-0 p-[3px] rounded-full bg-gradient-to-br from-yellow-300 via-yellow-500 to-amber-600 shadow-[0_0_30px_5px_rgba(234,179,8,0.4)]">
            <div className="absolute inset-[-6px] border-[2px] border-yellow-500/30 rounded-full animate-pulse"></div>
            {/* Thứ tự ảnh: ảnh người đến -> logo BTC (Event_logo) -> chữ cái đầu. Logo dùng object-contain + đệm để không bị cắt. */}
            <img
              key={`${currentGuest.name}|${currentGuest.avatar}`}
              src={currentGuest.avatar || currentGuest.event_logo || avatarFallback(currentGuest.name, '990000')}
              alt="avatar"
              className={`w-48 h-48 md:w-64 md:h-64 lg:w-[30vh] lg:h-[30vh] rounded-full border-[3px] md:border-[4px] border-white/90 relative z-10 bg-white ${
                !currentGuest.avatar && currentGuest.event_logo ? 'object-contain p-4 md:p-6' : 'object-cover'
              }`}
              onError={(e) => {
                const img = e.target;
                const failed = img.getAttribute('src') || '';
                const logo = currentGuest.event_logo;
                if (failed.startsWith('https://ui-avatars.com')) return; // chữ cái cũng lỗi: hết phương án
                if (logo && failed !== logo) {
                  // ảnh người đến lỗi -> thử logo BTC
                  img.classList.replace('object-cover', 'object-contain');
                  img.classList.add('p-4', 'md:p-6');
                  img.src = logo;
                  return;
                }
                // logo lỗi (hoặc không có logo) -> chữ cái đầu
                img.classList.remove('object-contain', 'p-4', 'md:p-6');
                img.classList.add('object-cover');
                img.src = avatarFallback(currentGuest.name, '990000');
              }}
            />
          </div>

          {/* Khối thông tin chữ */}
          <div className="text-center w-full flex flex-col items-center">
            {currentGuest.attend_gala && Number(currentGuest.gala_fee) === 0 && (
              <div className="flex items-center gap-2 mb-3 md:mb-4 px-5 py-1.5 md:px-6 md:py-2 rounded-full bg-gradient-to-r from-yellow-400 via-amber-300 to-yellow-400 shadow-[0_0_25px_rgba(234,179,8,0.6)]">
                <i className="ph-fill ph-star text-black text-base md:text-lg"></i>
                <span className="text-black font-black text-base md:text-xl tracking-[0.25em]">VIP</span>
                <i className="ph-fill ph-star text-black text-base md:text-lg"></i>
              </div>
            )}

            <h1 className="text-5xl md:text-7xl lg:text-[8vh] font-black tracking-tight mb-3 md:mb-4 drop-shadow-[0_4px_20px_rgba(0,0,0,0.8)] leading-tight [text-wrap:balance] text-transparent bg-clip-text bg-gradient-to-b from-white via-yellow-200 to-yellow-400">
              {currentGuest.name || "Khách mời"}
            </h1>

            {currentGuest.role && (
              <h2 className="text-3xl md:text-5xl lg:text-[5vh] font-extrabold text-white mb-2 md:mb-4 drop-shadow-xl uppercase tracking-wide opacity-95">
                {currentGuest.role}
              </h2>
            )}

            {(currentGuest.position || currentGuest.company) && (
              <div className="flex items-center justify-center w-full my-4 md:my-6 opacity-80">
                <div className="h-[2px] bg-gradient-to-r from-transparent to-yellow-600 w-24 md:w-32 lg:w-48"></div>
                <div className="w-2 h-2 bg-yellow-500 rounded-full mx-3 shadow-[0_0_10px_#eab308]"></div>
                <div className="h-[2px] bg-gradient-to-l from-transparent to-yellow-600 w-24 md:w-32 lg:w-48"></div>
              </div>
            )}
            
            {currentGuest.position && (
              <h3 className="text-2xl md:text-4xl lg:text-[4vh] font-medium text-gray-200 mb-2 drop-shadow-xl [text-wrap:balance]">
                {currentGuest.position}
              </h3>
            )}

            {currentGuest.company && (
              <h4 className="text-xl md:text-3xl lg:text-[3.5vh] font-bold text-yellow-500 drop-shadow-xl mt-1 uppercase tracking-wider [text-wrap:balance]">
                {currentGuest.company}
              </h4>
            )}
          </div>
        </div>
      ) : (
        // MÀN HÌNH CHỜ MẶC ĐỊNH
        <div className="relative z-10 flex flex-col items-center justify-center h-full w-full p-4 animate-blur-in text-center opacity-95">
          {!hasReceivedPayload ? (
            <div className="flex flex-col items-center justify-center gap-6 md:gap-10">
              <h2 className="text-4xl md:text-6xl lg:text-[7vh] font-black text-[#e2e8f0] tracking-[0.1em] uppercase drop-shadow-2xl text-center [text-wrap:balance] leading-tight">
                {eventInfo.title}
              </h2>
              <div className="w-16 h-1 bg-yellow-500 opacity-50 rounded-full"></div>
              <h3 className="text-3xl md:text-5xl lg:text-[5vh] font-bold text-yellow-400 tracking-wide drop-shadow-xl text-center">
                Chào mừng Quý đại biểu
              </h3>
            </div>
          ) : (
            <h2 className="text-5xl md:text-7xl lg:text-[8vh] font-black text-[#e2e8f0] tracking-[0.1em] uppercase drop-shadow-[0_5px_25px_rgba(0,0,0,0.9)] px-4 text-center leading-tight [text-wrap:balance]">
              {eventInfo.title}
            </h2>
          )}
          
          {/* NÚT UNLOCK CHUYỂN ĐỔI */}
          {!isAudioUnlocked ? (
            <button
              type="button"
              onClick={() => setIsAudioUnlocked(true)}
              className="mt-10 md:mt-16 bg-gradient-to-r from-yellow-600/90 to-amber-600/90 hover:from-yellow-500 hover:to-amber-500 border border-yellow-500/50 rounded-full px-8 py-3 md:px-10 md:py-4 backdrop-blur-md shadow-[0_0_20px_rgba(234,179,8,0.4)] hover:shadow-[0_0_30px_rgba(234,179,8,0.6)] transition-all cursor-pointer flex items-center gap-3 group hover:scale-105 active:scale-95"
            >
              <i className="ph ph-play-circle text-white text-2xl md:text-3xl group-hover:animate-pulse"></i>
              <span className="text-white font-bold tracking-[0.15em] md:tracking-[0.2em] uppercase text-sm md:text-base drop-shadow-md">
                Bắt đầu check-in
              </span>
            </button>
          ) : (
            <div className="mt-10 md:mt-16 bg-[#0a0a0a]/60 border border-white/10 rounded-full px-6 py-2.5 md:px-10 md:py-3 backdrop-blur-md shadow-[0_4px_30px_rgba(0,0,0,0.5)] animate-fade-in">
              <p className="text-[#e2e8f0] tracking-[0.25em] font-mono text-xs md:text-base lg:text-lg drop-shadow-md">
                Vui lòng quét mã QR để check-in
              </p>
            </div>
          )}
        </div>
      )}

      {/* FOOTER */}
      <div className="absolute bottom-1.5 md:bottom-2 left-1.5 md:left-2 right-1.5 md:right-2 flex justify-between items-end z-20 pointer-events-none">
        
        <div className="flex flex-row items-center gap-2 bg-black/20 p-1 md:p-1.5 rounded backdrop-blur-sm border border-white/5 pointer-events-auto">
          <div className="flex items-center gap-1.5 md:gap-2 text-white/40 font-mono text-[8px] md:text-[9px] tracking-wider">
            <p>E:<span className="text-white/70 ml-0.5">{id}</span></p>
            <p>G:<span className={`ml-0.5 font-bold ${gate ? 'text-yellow-500/80' : 'text-blue-400'}`}>{gate ? gate : 'ALL'}</span></p>
          </div>
          
          <div className="flex items-center gap-0.5 text-white/40 font-mono text-[8px] md:text-[9px]">
            <input 
              id="durationInput"
              type="number" 
              min="0.1"
              step="0.1"
              value={displayDurationSeconds}
              onChange={handleDurationChange}
              className="w-6 md:w-8 h-3.5 bg-white/5 border border-white/10 rounded-sm px-0.5 py-0 text-yellow-500/70 focus:outline-none focus:border-yellow-500/50 text-center text-[8px] md:text-[9px]"
            />
            <span>s</span>
          </div>
        </div>
        
        <div className="flex flex-col items-end gap-2">
          <div className="flex items-center gap-1 bg-black/30 px-1.5 py-0.5 rounded border border-white/10 backdrop-blur-md pointer-events-auto">
            <div className={`w-1 h-1 rounded-full ${queue.length > 0 ? 'bg-yellow-400' : 'bg-green-500'} animate-pulse`}></div>
            <span className="text-white/60 text-[8px] md:text-[9px] font-mono tracking-wider">
              Q:<span className="text-white font-bold ml-0.5 mr-1.5">{queue.length}</span>
            </span>
            <button 
              type="button"
              onClick={() => setQueue([])} 
              title="Xóa hàng đợi"
              className="flex items-center justify-center text-white/40 hover:text-red-400 transition-colors"
            >
              <i className="ph ph-trash text-[10px]"></i>
            </button>
          </div>
        </div>
      </div>

      <style>{`
        @keyframes blurFadeIn {
          0% { 
            opacity: 0; 
            filter: blur(20px);
          }
          100% { 
            opacity: 1; 
            filter: blur(0px);
          }
        }
        .animate-blur-in {
          animation: blurFadeIn 0.8s cubic-bezier(0.25, 1, 0.5, 1) forwards;
        }
        input[type=number]::-webkit-inner-spin-button, 
        input[type=number]::-webkit-outer-spin-button { 
          -webkit-appearance: none; 
          margin: 0; 
        }
        input[type=number] {
          -moz-appearance: textfield;
        }
      `}</style>
    </div>
  );
}