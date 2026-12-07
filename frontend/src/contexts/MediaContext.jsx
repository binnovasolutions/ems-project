// src/contexts/MediaContext.jsx
import React, { createContext, useContext, useState } from 'react';
import MediaLibraryModal from '../components/MediaLibraryModal';

// Khai báo Context
const MediaContext = createContext(null);

// Provider bọc tầng ứng dụng để cung cấp tính năng
export const MediaProvider = ({ children }) => {
  const [isOpen, setIsOpen] = useState(false);
  const [onSelectCallback, setOnSelectCallback] = useState(null);
  const [options, setOptions] = useState({});

  // Hàm tiện ích gọi mở thư viện ảnh từ bất kỳ trang nào.
  // options (tuỳ chọn):
  //   folder: thư mục mở sẵn (mặc định 'event'), ví dụ 'avatar'
  //   imageOnly: true = chỉ cho chọn ảnh (không chọn được audio/video)
  //   autoSelectUploaded: true = tải ảnh lên xong thì chọn luôn ảnh đó và đóng thư viện (khỏi phải bấm chọn lần nữa)
  //   autoCrop: true = chọn ảnh xong mở thẳng khung "Điều chỉnh ảnh" (thư mục avatar thì mặc định cắt vuông)
  const openMedia = (callback, opts = {}) => {
    if (typeof callback === 'function') {
      setOnSelectCallback(() => callback);
      setOptions(opts || {});
      setIsOpen(true);
    } else {
      console.error("useMediaLibrary: openMedia yêu cầu một hàm callback xử lý dữ liệu trả về.");
    }
  };

  // Hàm đóng thư viện ảnh
  const closeMedia = () => {
    setIsOpen(false);
    setOnSelectCallback(null);
  };

  // Kích hoạt chạy hàm xử lý của trang con khi click chọn ảnh thành công
  const handleSelectImage = (url) => {
    if (onSelectCallback) {
      onSelectCallback(url);
    }
    closeMedia();
  };

  return (
    <MediaContext.Provider value={{ openMedia, closeMedia, isOpen }}>
      {children}

      {/* Khai báo Modal nằm tập trung tại tầng Provider */}
      <MediaLibraryModal
        isOpen={isOpen}
        onClose={closeMedia}
        onSelectImage={handleSelectImage}
        options={options}
      />
    </MediaContext.Provider>
  );
};

// Custom Hook tiện ích để các trang con nhúng nhanh
export const useMediaLibrary = () => {
  const context = useContext(MediaContext);
  if (!context) {
    throw new Error('useMediaLibrary phải được đặt trong lớp bọc MediaProvider.');
  }
  return context;
};
