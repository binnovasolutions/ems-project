// src/pages/Admin/MediaLibrary.jsx
import React, { useState } from 'react';
import { useMediaLibrary } from '../../contexts/MediaContext';

export default function MediaLibrary() {
  const [displayImageUrl, setDisplayImageUrl] = useState('');
  const [toastMsg, setToastMsg] = useState({ show: false, msg: '', type: '' });
  
  const { openMedia } = useMediaLibrary();

  const showToast = (msg, type = 'success') => {
    setToastMsg({ show: true, msg, type });
    setTimeout(() => setToastMsg({ show: false, msg: '', type: '' }), 3000);
  };

  const handleOpenLibrary = () => {
    openMedia((url) => {
      setDisplayImageUrl(url);
      showToast('Đã lấy liên kết ảnh thành công!', 'success');
    });
  };

  // Hàm xử lý copy link độc lập cho trang hiện tại
  const handleCopyLink = () => {
    if (displayImageUrl) {
      navigator.clipboard.writeText(displayImageUrl).then(() => {
        showToast('Đã sao chép liên kết!', 'success');
      });
    }
  };

  return (
    <div className="bg-white p-6 rounded-xl shadow-sm border border-gray-100 min-h-[500px] relative font-sans">
      
      {toastMsg.show && (
        <div className={`fixed bottom-6 right-6 text-white px-5 py-3 rounded-xl shadow-2xl z-[100] transition-all font-bold flex items-center gap-2.5 animate-fade-in ${
          toastMsg.type === 'error' ? 'bg-red-600' : 'bg-green-600'
        }`}>
          <i className={`ph ${toastMsg.type === 'error' ? 'ph-warning-circle-bold' : 'ph-check-circle-bold'} text-xl`}></i> 
          {toastMsg.msg}
        </div>
      )}

      <div className="flex items-center justify-between mb-6">
        <h2 className="text-xl font-bold text-[#1e3a8a] flex items-center gap-2">
          <i className="ph ph-image-square text-2xl"></i> Trình quản lý Media
        </h2>
      </div>
      
      <div className="max-w-2xl mx-auto flex flex-col gap-6">
        {/* Đã thu nhỏ khung ảnh bằng max-w-md và tỷ lệ aspect-video */}
        <div className="max-w-md mx-auto w-full aspect-video bg-gray-50 border-2 border-dashed border-gray-300 rounded-xl flex items-center justify-center overflow-hidden relative group transition-all shadow-sm">
          {displayImageUrl ? (
            <>
              <div className="absolute inset-0 bg-cover bg-center blur-xl opacity-40 scale-125" style={{ backgroundImage: `url(${displayImageUrl})` }}></div>
              <img src={displayImageUrl} alt="Preview Selected" className="w-full h-full object-contain relative z-10" />
              
              {/* Vùng chứa các nút thao tác (Hiện ra khi hover) */}
              <div className="absolute top-3 right-3 flex items-center gap-2 z-20 opacity-0 group-hover:opacity-100 transition-opacity duration-200">
                <button 
                  type="button"
                  onClick={handleCopyLink}
                  title="Sao chép link ảnh"
                  className="bg-white/90 text-gray-800 rounded-lg px-3 py-1.5 flex items-center gap-1 shadow-lg hover:bg-gray-200 text-sm font-bold transition"
                >
                  <i className="ph ph-copy"></i> Copy Link
                </button>
                <button 
                  type="button"
                  onClick={() => setDisplayImageUrl('')}
                  title="Gỡ ảnh này"
                  className="bg-red-600 text-white rounded-lg px-3 py-1.5 flex items-center gap-1 shadow-lg hover:bg-red-700 text-sm font-bold transition"
                >
                  <i className="ph ph-trash"></i> Gỡ ảnh
                </button>
              </div>
            </>
          ) : (
            <div className="text-gray-400 flex flex-col items-center gap-2">
              <i className="ph ph-image text-5xl opacity-50"></i>
              <span className="font-medium text-sm">Chưa chọn ảnh hiển thị</span>
            </div>
          )}
        </div>

        <div className="flex justify-center p-4 bg-gray-50 rounded-lg border border-gray-200">
          <button 
            type="button"
            onClick={handleOpenLibrary}
            className="w-full sm:w-auto px-4 sm:px-8 py-3 bg-[#1e3a8a] hover:bg-[#172554] text-white rounded-xl text-sm font-bold shadow-md transition flex items-center justify-center gap-2"
          >
            <i className="ph ph-folders text-xl"></i> Mở Thư Viện Media Hệ Thống
          </button>
        </div>
      </div>
    </div>
  );
}