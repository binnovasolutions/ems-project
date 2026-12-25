import React, { useState, useEffect, useRef, useLayoutEffect } from 'react';
import { useParams } from 'react-router-dom';
import { supabase } from '../../services/supabaseClient';
import { isVideoUrl, avatarFallback } from '../../utils/media';

// Hằng số mặc định cho thời gian hiển thị (giây)
const DEFAULT_DISPLAY_DURATION_SECONDS = 10;

// Bảng màu bộ nhận diện JCI IC2027 (xem skill jci-ic-2027-design-style)
const IC_NAVY = '#102A64';
const IC_ORANGE = '#F06A0A';
const IC_ORANGE_2 = '#EC580A';
const IC_GOLD_0 = '#FFD678';
const IC_GOLD_1 = '#CD8C28';
const BARLOW = "'Barlow Semi Condensed', sans-serif";

// Tiêu đề sự kiện luôn ở 1 dòng: tự co cỡ chữ cho vừa độ rộng khung chứa,
// vì nội dung title lấy từ dữ liệu sự kiện nên độ dài không cố định trước.
function FitOneLineTitle({ text, maxPx, minPx = 18, className, style }) {
  const ref = useRef(null);

  useLayoutEffect(() => {
    const el = ref.current;
    if (!el || !el.parentElement) return;

    const fit = () => {
      const available = el.parentElement.clientWidth;
      let size = maxPx;
      el.style.fontSize = size + 'px';
      while (size > minPx && el.scrollWidth > available) {
        size -= 1;
        el.style.fontSize = size + 'px';
      }
    };

    fit();
    window.addEventListener('resize', fit);
    return () => window.removeEventListener('resize', fit);
  }, [text, maxPx, minPx]);

  return (
    <h3
      ref={ref}
      className={className}
      style={{ whiteSpace: 'nowrap', display: 'inline-block', ...style }}
    >
      {text}
    </h3>
  );
}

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

  // Video nền: tự xử lý lặp lại bằng tay (thay vì thuộc tính loop) để làm dịu
  // chỗ giật khi video quay vòng — tăng blur lên rồi tua về đầu rồi dịu blur lại,
  // thay vì nhảy khung hình đột ngột (không làm tối/nháy đen màn hình).
  const bgVideoRef = useRef(null);
  const [bgVideoBlur, setBgVideoBlur] = useState(7);
  const handleBgVideoLoopEnd = () => {
    const v = bgVideoRef.current;
    setBgVideoBlur(40);
    setTimeout(() => {
      if (v) {
        v.currentTime = 0;
        v.play().catch(() => {});
      }
      setTimeout(() => setBgVideoBlur(7), 120);
    }, 380);
  };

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
          ref={bgVideoRef}
          src={eventInfo.background}
          autoPlay
          muted
          playsInline
          preload="auto"
          onEnded={handleBgVideoLoopEnd}
          className="absolute inset-0 w-full h-full object-cover scale-110 z-0"
          style={{ filter: `blur(${bgVideoBlur}px)`, transition: 'filter 420ms ease-in-out' }}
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
      <div className="absolute inset-0 bg-black/22 backdrop-blur-[2px] z-0"></div>
      <div className="absolute inset-0 bg-[radial-gradient(circle_at_center,_var(--tw-gradient-stops))] from-[#1e3a8a]/15 via-transparent to-[#000000]/60 z-0"></div>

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
          {/* Tiêu đề sự kiện: luôn 1 dòng, chữ navy + quầng sáng kem (đúng bộ nhận diện IC2027) */}
          {/* px cố định (không theo vw) để chừa chỗ cho badge Gala/thanh toán góc trên-phải, không bị đè chữ */}
          <div className="w-full text-center mb-3 md:mb-4 lg:mb-5 flex-shrink-0 overflow-visible px-16 md:px-20 pt-1">
            <FitOneLineTitle
              text={eventInfo.title}
              maxPx={Math.round((typeof window !== 'undefined' ? window.innerHeight : 1080) * 0.075)}
              minPx={16}
              className="uppercase tracking-[0.06em] md:tracking-[0.1em]"
              style={{
                fontFamily: BARLOW,
                fontWeight: 800,
                fontStyle: 'italic',
                color: IC_NAVY,
                textShadow: '0 0 14px rgba(255,250,240,0.95), 0 0 30px rgba(255,250,240,0.7)'
              }}
            />
            <div className="w-32 md:w-48 lg:w-64 h-1 mx-auto mt-3 md:mt-4 opacity-90 rounded-full" style={{ backgroundColor: IC_ORANGE }}></div>
          </div>

          {/* Avatar đại biểu: to hơn, viền vàng gradient đúng bộ nhận diện */}
          <div
            className="mb-3 md:mb-5 lg:mb-6 relative flex-shrink-0 p-[3px] rounded-full shadow-[0_0_30px_5px_rgba(205,140,40,0.4)]"
            style={{ background: `linear-gradient(135deg, ${IC_GOLD_0}, ${IC_GOLD_1})` }}
          >
            <div className="absolute inset-[-6px] rounded-full animate-pulse" style={{ border: `2px solid ${IC_GOLD_1}4d` }}></div>
            {/* Thứ tự ảnh: ảnh người đến -> logo BTC (Event_logo) -> chữ cái đầu. Logo dùng object-contain + đệm để không bị cắt. */}
            <img
              key={`${currentGuest.name}|${currentGuest.avatar}`}
              src={currentGuest.avatar || currentGuest.event_logo || avatarFallback(currentGuest.name, '990000')}
              alt="avatar"
              className={`w-64 h-64 md:w-72 md:h-72 lg:w-[37vh] lg:h-[37vh] rounded-full border-[3px] md:border-[4px] border-white/90 relative z-10 bg-white ${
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
            {/* Tên khách: dải cam căn giữa y như cũ. Nhãn VIP (nếu có) chỉ gắn thêm bên phải
                bằng absolute, không tham gia căn giữa — tên không bị lệch tâm vì có thêm VIP. */}
            <div className="relative inline-block max-w-[92vw] mb-2 md:mb-3">
              <div
                className="px-6 md:px-10 lg:px-12 py-1 md:py-1.5 lg:py-2"
                style={{
                  background: 'linear-gradient(90deg, rgba(255,150,20,0) 0%, #FF9614 12%, #F56905 50%, #FF9614 88%, rgba(255,150,20,0) 100%)'
                }}
              >
                <h1
                  className="text-4xl md:text-6xl lg:text-[7vh] leading-tight whitespace-nowrap text-white"
                  style={{ fontFamily: BARLOW, fontWeight: 700 }}
                >
                  {currentGuest.name || "Khách mời"}
                </h1>
              </div>

              {currentGuest.attend_gala && Number(currentGuest.gala_fee) === 0 && (
                <div
                  className="absolute left-full top-0 h-full ml-3 md:ml-4 flex items-center gap-1.5 md:gap-2 px-4 md:px-6 rounded-full shadow-[0_0_25px_rgba(234,179,8,0.6)] whitespace-nowrap"
                  style={{ background: '#FFE600' }}
                >
                  <i className="ph-fill ph-star text-lg md:text-2xl lg:text-[2.6vh]" style={{ color: IC_NAVY }}></i>
                  <span className="font-black text-lg md:text-2xl lg:text-[2.8vh] tracking-[0.2em]" style={{ color: IC_NAVY }}>VIP</span>
                  <i className="ph-fill ph-star text-lg md:text-2xl lg:text-[2.6vh]" style={{ color: IC_NAVY }}></i>
                </div>
              )}
            </div>

            {/* Chức danh + vị trí + công ty: không đóng khung — chỉ có 1 lớp sương kem mờ dần, không viền cứng (soft_haze, không phải kính/panel) */}
            {(currentGuest.role || currentGuest.position || currentGuest.company) && (
              <div className="relative mt-1 px-6 py-2 md:px-10 md:py-3 max-w-[92vw]">
                <div
                  className="absolute -inset-x-[8%] -inset-y-[25%] -z-10 pointer-events-none"
                  style={{
                    background: 'radial-gradient(ellipse at center, rgba(255,250,240,0.55) 0%, rgba(255,250,240,0.26) 45%, rgba(255,250,240,0) 72%)',
                    filter: 'blur(26px)'
                  }}
                ></div>
                {currentGuest.role && (
                  <h2
                    className="text-3xl md:text-4xl lg:text-[4.3vh] uppercase tracking-wide [text-wrap:balance]"
                    style={{
                      fontFamily: BARLOW, fontWeight: 700, fontStyle: 'italic', color: IC_NAVY,
                      textShadow: '0 0 10px rgba(255,255,255,0.95), 0 0 22px rgba(255,255,255,0.7)'
                    }}
                  >
                    {currentGuest.role}
                  </h2>
                )}

                {(currentGuest.position || currentGuest.company) && (
                  <div className="flex items-center justify-center w-full my-2 md:my-3 opacity-90">
                    <div className="h-[2px] w-24 md:w-32 lg:w-48" style={{ backgroundColor: IC_ORANGE, opacity: 0.6 }}></div>
                    <div className="w-2 h-2 rounded-full mx-3" style={{ backgroundColor: IC_ORANGE }}></div>
                    <div className="h-[2px] w-24 md:w-32 lg:w-48" style={{ backgroundColor: IC_ORANGE, opacity: 0.6 }}></div>
                  </div>
                )}

                {currentGuest.position && (
                  <h3
                    className="text-2xl md:text-4xl lg:text-[4.2vh] mb-1 [text-wrap:balance]"
                    style={{ fontFamily: BARLOW, fontWeight: 600, color: IC_NAVY, opacity: 0.85 }}
                  >
                    {currentGuest.position}
                  </h3>
                )}

                {currentGuest.company && (
                  <h4
                    className="text-xl md:text-3xl lg:text-[3.8vh] uppercase tracking-wider [text-wrap:balance]"
                    style={{ fontFamily: BARLOW, fontWeight: 700, color: IC_ORANGE_2 }}
                  >
                    {currentGuest.company}
                  </h4>
                )}
              </div>
            )}
          </div>
        </div>
      ) : (
        // MÀN HÌNH CHỜ MẶC ĐỊNH
        <div className="relative z-10 flex flex-col items-center justify-center h-full w-full p-4 animate-blur-in text-center opacity-95">
          {!hasReceivedPayload ? (
            <div className="flex flex-col items-center justify-center gap-6 md:gap-10">
              <h2
                className="text-4xl md:text-6xl lg:text-[7vh] uppercase text-center [text-wrap:balance] leading-tight"
                style={{
                  fontFamily: BARLOW, fontWeight: 800, fontStyle: 'italic', color: IC_NAVY,
                  textShadow: '0 0 14px rgba(255,250,240,0.95), 0 0 30px rgba(255,250,240,0.7)'
                }}
              >
                {eventInfo.title}
              </h2>
              <div className="w-16 h-1 opacity-80 rounded-full" style={{ backgroundColor: IC_ORANGE }}></div>
              <h3 className="text-3xl md:text-5xl lg:text-[5vh] font-bold text-yellow-400 tracking-wide drop-shadow-xl text-center">
                Chào mừng Quý đại biểu
              </h3>
            </div>
          ) : (
            <h2
              className="text-5xl md:text-7xl lg:text-[8vh] uppercase px-4 text-center leading-tight [text-wrap:balance]"
              style={{
                fontFamily: BARLOW, fontWeight: 800, fontStyle: 'italic', color: IC_NAVY,
                textShadow: '0 0 14px rgba(255,250,240,0.95), 0 0 30px rgba(255,250,240,0.7)'
              }}
            >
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