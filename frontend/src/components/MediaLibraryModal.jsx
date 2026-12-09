// src/components/MediaLibraryModal.jsx
import React, { useState, useEffect, useRef } from 'react';
import { apiService } from '../services/api.service';
import { ENDPOINTS } from '../constants/api';
import { isVideoUrl } from '../utils/media';
import { smartCompress, isEditableImage, maxSideForFolder } from '../utils/imageTools';
import ImageCropper from './ImageCropper';

const fmtSize = (n) => (n >= 1048576 ? `${(n / 1048576).toFixed(1)} MB` : `${Math.max(1, Math.round(n / 1024))} KB`);

// Dòng báo kết quả nén ở màn hình xem trước
const describeResult = (original, res) => {
  if (res.kept) return `Giữ nguyên file gốc (${fmtSize(original.size)})`;
  return `Đã nén ${res.width} × ${res.height} px · ${fmtSize(res.file.size)} (gốc ${fmtSize(original.size)})`;
};

// Danh sách thư mục mặc định cố định hệ thống
// 'event' đứng đầu vì mọi thứ mở Media Library từ trang Sự kiện (banner/background) mặc định vào đây.
// 'avatar': ảnh khách tham dự (upload sau, khi có luồng thêm đăng ký).
// 'logo', 'audio', 'other': dự phòng xử lý sau.
const DEFAULT_FOLDERS = [
  'event',
  'avatar',
  'logo',
  'audio',
  'other'
];

// Helper kiểm tra file có phải audio dựa trên extension
const isAudioFile = (urlOrType) => {
  if (!urlOrType) return false;
  return /\.(mp3|wav|mpeg|m4a)$/i.test(urlOrType) || urlOrType.startsWith('audio/');
};

const checkImageValid = (url) => {
  return new Promise((resolve) => {
    const img = new Image();
    img.onload = () => resolve(true);
    img.onerror = () => resolve(false);
    img.src = url;
  });
};

const generateDateSuffix = () => {
  const d = new Date();
  const pad = (n) => n.toString().padStart(2, '0');
  return `${pad(d.getDate())}${pad(d.getMonth()+1)}${d.getFullYear()}_${pad(d.getHours())}${pad(d.getMinutes())}${pad(d.getSeconds())}`;
};

const MediaSkeleton = () => (
  // Responsive grid: 2 cột trên mobile, 3 cột tablet, 4 cột desktop
  <div className="grid grid-cols-2 md:grid-cols-3 lg:grid-cols-4 gap-3 md:gap-4 animate-fade-in">
    {[1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12].map(i => (
      <div key={i} className="group relative border border-gray-100 rounded-lg overflow-hidden bg-white shadow-sm">
        <div className="aspect-video w-full bg-gray-200 animate-pulse"></div>
        <div className="p-2 border-t">
          <div className="h-3 w-3/4 bg-gray-200 rounded animate-pulse mb-1.5"></div>
          <div className="h-2 w-1/2 bg-gray-100 rounded animate-pulse"></div>
        </div>
      </div>
    ))}
  </div>
);

export default function MediaLibraryModal({ isOpen, onClose, onSelectImage, options }) {
  const opts = options || {};
  const [selectedFolder, setSelectedFolder] = useState(null);
  const [mediaList, setMediaList] = useState([]);
  const [mediaCache, setMediaCache] = useState({}); 
  // Dung lượng từng tệp (byte), đọc từ máy chủ lưu trữ bằng yêu cầu HEAD; -1 = không đọc được (không hiện)
  const [fileSizes, setFileSizes] = useState({});
  const sizeAsked = useRef(new Set());
  const [searchTerm, setSearchTerm] = useState('');
  
  const [loadingMedia, setLoadingMedia] = useState(false);
  const [deletingId, setDeletingId] = useState(null);

  const fileInputRef = useRef(null);
  const [previewFile, setPreviewFile] = useState(null);
  const [previewUrl, setPreviewUrl] = useState('');
  const [previewType, setPreviewType] = useState(null); 
  const [isProcessing, setIsProcessing] = useState(false);
  const [customFileName, setCustomFileName] = useState('');

  // Ảnh gốc (chưa nén) để cắt lại từ gốc, không nén hai lần; previewInfo = dòng báo kết quả nén
  const [originalFile, setOriginalFile] = useState(null);
  const [originalUrl, setOriginalUrl] = useState('');
  const [showCrop, setShowCrop] = useState(false);
  const [previewInfo, setPreviewInfo] = useState('');

  const [externalLink, setExternalLink] = useState('');
  const [isCheckingLink, setIsCheckingLink] = useState(false);

  const [modalToast, setModalToast] = useState({ show: false, msg: '', type: 'success' });
  const showModalToast = (msg, type = 'success') => {
    setModalToast({ show: true, msg, type });
    setTimeout(() => setModalToast({ show: false, msg: '', type: 'success' }), 3000);
  };

  useEffect(() => {
    return () => { 
      if (previewUrl && previewUrl.startsWith('blob:')) {
        URL.revokeObjectURL(previewUrl);
      }
    };
  }, [previewUrl]);

  useEffect(() => {
    return () => { if (originalUrl) URL.revokeObjectURL(originalUrl); };
  }, [originalUrl]);

  // Đọc dung lượng các tệp đang hiển thị (5 yêu cầu song song, mỗi tệp chỉ hỏi một lần)
  useEffect(() => {
    const queue = mediaList.map(i => i.File_url).filter(u => u && !sizeAsked.current.has(u));
    if (!queue.length) return undefined;
    let alive = true;
    const worker = async () => {
      while (alive && queue.length) {
        const u = queue.shift();
        sizeAsked.current.add(u);
        let bytes = -1;
        try {
          const r = await fetch(u, { method: 'HEAD' });
          const len = Number(r.headers.get('content-length'));
          if (r.ok && len > 0) bytes = len;
        } catch {
          // bị chặn CORS hoặc lỗi mạng: bỏ qua, không hiện dung lượng
        }
        setFileSizes(prev => ({ ...prev, [u]: bytes }));
      }
    };
    for (let k = 0; k < 5; k++) worker();
    return () => { alive = false; };
  }, [mediaList]);

  useEffect(() => {
    if (isOpen) {
      const initialFolder = DEFAULT_FOLDERS.includes(opts.folder) ? opts.folder : DEFAULT_FOLDERS[0];
      setSelectedFolder(initialFolder);
      setMediaList([]);
      setSearchTerm('');
      cancelPreview();
      fetchMediaData(initialFolder, false);
    }
  }, [isOpen]);

  const handleSelectFolder = (folderName) => {
    setSelectedFolder(folderName);
    setSearchTerm(''); 
    cancelPreview();
    fetchMediaData(folderName, false); 
  };

  const fetchMediaData = async (folderName, forceRefresh = false) => {
    if (!forceRefresh && mediaCache[folderName]) {
      setMediaList(mediaCache[folderName]);
      return;
    }
    
    setLoadingMedia(true);
    if (forceRefresh) setMediaList([]); 
    
    try {
      const res = await apiService.get(`${ENDPOINTS.GET_MEDIA}?folder=${folderName}`);
      
      const isSuccess = res?.status === 'success' || res?.success || res?.data?.status === 'success';
      let mediaArray = [];
      
      if (Array.isArray(res?.data)) mediaArray = res.data;
      else if (Array.isArray(res?.data?.data)) mediaArray = res.data.data;

      if (isSuccess && mediaArray.length > 0) {
        setMediaList(mediaArray);
        setMediaCache(prev => ({ ...prev, [folderName]: mediaArray }));
      } else {
        setMediaList([]);
        setMediaCache(prev => ({ ...prev, [folderName]: [] }));
      }
    } catch (error) {
      console.error("Lỗi Tải Media:", error);
      setMediaList([]);
      setMediaCache(prev => ({ ...prev, [folderName]: [] }));
    } finally {
      setLoadingMedia(false);
    }
  };

  const handleFileSelect = async (e) => {
    const file = e.target.files[0];
    if (!file || !selectedFolder) return;
    
    const isImage = file.type.startsWith('image/');
    const isAudio = file.type.startsWith('audio/');

    // Validate Định dạng
    if (!isImage && !isAudio) {
      showModalToast("Hệ thống chỉ chấp nhận ảnh (JPG, PNG) hoặc âm thanh (MP3, WAV)!", "error");
      e.target.value = ''; 
      return; 
    }

    // Validate Dung lượng cho Audio (2MB = 2 * 1024 * 1024 bytes)
    if (isAudio && file.size > 2 * 1024 * 1024) {
      showModalToast("Dung lượng file âm thanh không được vượt quá 2MB!", "error");
      e.target.value = ''; 
      return; 
    }

    setIsProcessing(true);

    try {
      if (previewUrl && previewUrl.startsWith('blob:')) {
        URL.revokeObjectURL(previewUrl);
      }
      if (isImage) {
        // Luồng xử lý Ảnh: nén tự động (GIF/SVG giữ nguyên, PNG trong suốt giữ PNG); giữ ảnh gốc để còn cắt lại
        const res = await smartCompress(file, { maxSide: maxSideForFolder(selectedFolder) });
        setOriginalFile(isEditableImage(file) ? file : null);
        setOriginalUrl(isEditableImage(file) ? URL.createObjectURL(file) : '');
        setPreviewFile(res.file);
        setPreviewUrl(URL.createObjectURL(res.file));
        setPreviewInfo(describeResult(file, res));
        // Chọn ảnh cho một ô cụ thể (vd. ảnh chân dung): vào thẳng khung cắt, khỏi bấm "Điều chỉnh"
        if (opts.autoCrop && isEditableImage(file)) setShowCrop(true);
      } else {
        // Luồng xử lý Audio: Giữ nguyên file gốc
        setOriginalFile(null);
        setOriginalUrl('');
        setPreviewInfo('');
        setPreviewFile(file);
        setPreviewUrl(URL.createObjectURL(file));
      }

      setPreviewType('file');
      setCustomFileName(file.name); 
    } catch (error) {
      showModalToast("Lỗi xử lý file định dạng lạ!", "error");
    } finally {
      setIsProcessing(false);
      e.target.value = ''; 
    }
  };

  const handleCheckLink = async () => {
    if (!externalLink.trim() || !selectedFolder) return;
    
    setIsCheckingLink(true);

    // Bỏ qua check Canvas nén nếu link đuôi là âm thanh hoặc video
    const skipImageCheck = isAudioFile(externalLink) || isVideoUrl(externalLink);

    if (!skipImageCheck) {
      const isValid = await checkImageValid(externalLink);
      if (!isValid) {
        setIsCheckingLink(false);
        showModalToast("Link ảnh không hợp lệ hoặc bị chặn CORS!", "error");
        return;
      }
    }
    
    setIsCheckingLink(false);

    if (previewUrl && previewUrl.startsWith('blob:')) {
      URL.revokeObjectURL(previewUrl);
    }

    setPreviewUrl(externalLink.trim());
    setPreviewType('link');
    setCustomFileName(`${selectedFolder}_${generateDateSuffix()}`);
  };

  const cancelPreview = () => {
    if (previewUrl && previewUrl.startsWith('blob:')) {
      URL.revokeObjectURL(previewUrl);
    }
    setPreviewFile(null);
    setPreviewUrl('');
    setPreviewType(null);
    setExternalLink('');
    setCustomFileName('');
    setOriginalFile(null);
    setOriginalUrl('');
    setShowCrop(false);
    setPreviewInfo('');
  };

  // Áp dụng vùng cắt: cắt từ ảnh GỐC rồi nén lại, thay cho bản xem trước hiện tại
  const applyCrop = async (crop) => {
    if (!originalFile) return;
    setShowCrop(false);
    setIsProcessing(true);
    try {
      const res = await smartCompress(originalFile, { crop, maxSide: maxSideForFolder(selectedFolder) });
      if (previewUrl && previewUrl.startsWith('blob:')) URL.revokeObjectURL(previewUrl);
      setPreviewFile(res.file);
      setPreviewUrl(URL.createObjectURL(res.file));
      setPreviewInfo(`Đã cắt · ${res.width} × ${res.height} px · ${fmtSize(res.file.size)} (gốc ${fmtSize(originalFile.size)})`);
    } catch {
      showModalToast('Không cắt được ảnh này!', 'error');
    } finally {
      setIsProcessing(false);
    }
  };

  const confirmUpload = async () => {
    if (!previewUrl || !selectedFolder) return;
    
    const finalName = customFileName.trim();
    if (!finalName) {
      showModalToast("Vui lòng nhập tên ghi nhớ cho file!", "error");
      return;
    }

    setIsProcessing(true);
    let savedUrl = '';

    try {
      if (previewType === 'file') {
        const fileType = previewFile.type || "image/jpeg";
        const resUrl = await apiService.post(ENDPOINTS.UPLOAD_IMAGE, {
          fileName: previewFile.name || `uploaded_media_${Date.now()}`,
          contentType: fileType,
          folder: selectedFolder
        });
        
        let payloadUrl = null;
        if (resUrl?.data?.uploadUrl) payloadUrl = resUrl.data;
        else if (resUrl?.data?.data?.uploadUrl) payloadUrl = resUrl.data.data;
        else if (resUrl?.uploadUrl) payloadUrl = resUrl;

        if (!payloadUrl || !payloadUrl.uploadUrl) {
          throw new Error("Lỗi: Không đọc được link Upload từ máy chủ.");
        }

        const resUp = await fetch(payloadUrl.uploadUrl, { 
          method: "PUT", 
          headers: { "Content-Type": fileType }, 
          body: previewFile 
        });

        if (!resUp.ok) {
          throw new Error("Cloudflare R2 từ chối nhận file. Hãy cấu hình CORS trên R2!");
        }

        const resDb = await apiService.post(ENDPOINTS.ACTION_MEDIA, {
          action: 'create',
          file_name: finalName,
          file_key: payloadUrl.fileKey || payloadUrl.fileName, 
          file_url: payloadUrl.fileUrl,
          folder: selectedFolder
        });

        const isDbSuccess = resDb?.status === 'success' || resDb?.success || resDb?.data?.status === 'success';
        if (!isDbSuccess) throw new Error("File đã lên R2 nhưng lỗi lưu vào Database.");
        savedUrl = payloadUrl.fileUrl;

      } else if (previewType === 'link') {
        const resDb = await apiService.post(ENDPOINTS.ACTION_MEDIA, {
          action: 'create',
          file_name: finalName,
          file_key: `key_none`, 
          file_url: previewUrl,
          folder: selectedFolder
        });

        const isDbSuccess = resDb?.status === 'success' || resDb?.success || resDb?.data?.status === 'success';
        if (!isDbSuccess) throw new Error("Lỗi lưu dữ liệu vào Database.");
        savedUrl = previewUrl;
      }

      // Mở thư viện để chọn ảnh cho một ô nào đó: tải lên xong thì chọn luôn ảnh vừa tải, khỏi bấm chọn lần nữa
      if (opts.autoSelectUploaded && savedUrl) {
        // Bỏ danh sách nhớ tạm của thư mục, lần mở sau tải lại thì mới thấy ảnh vừa thêm
        setMediaCache(prev => ({ ...prev, [selectedFolder]: undefined }));
        cancelPreview();
        onSelectImage(savedUrl);
        return;
      }

      showModalToast("Lưu tệp hoàn tất!", "success");
      cancelPreview();
      fetchMediaData(selectedFolder, true);

    } catch (err) {
      showModalToast(err.message || "Đã xảy ra lỗi khi lưu tệp!", "error");
    } finally {
      setIsProcessing(false);
    }
  };

  const handleDeleteMedia = async (item, e) => {
    e.stopPropagation(); 
    if (!window.confirm(`Xóa vĩnh viễn tệp "${item.File_name}"?`)) return;

    setDeletingId(item.id);
    try {
      const res = await apiService.post(ENDPOINTS.ACTION_MEDIA, {
        action: 'delete',
        id: item.id,
        file_key: item.File_key
      });
      
      const isSuccess = res?.status === 'success' || res?.success || res?.data?.status === 'success';
      
      if (isSuccess) {
        showModalToast("Đã xóa tệp thành công!", "success");
        fetchMediaData(selectedFolder, true);
      } else {
        throw new Error("Lỗi xóa từ máy chủ.");
      }
    } catch (err) {
      showModalToast(err.message || "Không thể xóa tệp lúc này!", "error");
    } finally {
      setDeletingId(null);
    }
  };

  const handleCopyLink = (url, e) => {
    e.stopPropagation();
    navigator.clipboard.writeText(url).then(() => {
      showModalToast('Đã sao chép liên kết!', 'success');
    });
  };

  const displayedMedia = mediaList.filter(item => 
    item.File_name?.toLowerCase().includes(searchTerm.toLowerCase())
  );

  if (!isOpen) return null;

  return (
    <div className="fixed inset-0 z-[90] flex items-center justify-center bg-black/60 p-2 sm:p-4 animate-fade-in">
      <div className="bg-white rounded-xl shadow-2xl w-full max-w-6xl h-[95vh] sm:h-[85vh] flex flex-col overflow-hidden relative">

        {showCrop && originalUrl && (
          <ImageCropper
            src={originalUrl}
            defaultRatio={selectedFolder === 'avatar' ? '1:1' : 'orig'}
            maxSide={maxSideForFolder(selectedFolder)}
            onCancel={() => setShowCrop(false)}
            onApply={applyCrop}
          />
        )}

        {modalToast.show && (
          <div className={`fixed bottom-10 right-1/2 translate-x-1/2 sm:translate-x-0 sm:right-10 text-white px-5 py-3 rounded-xl shadow-2xl z-[60] transition-all font-bold flex items-center gap-2.5 w-max max-w-[90vw] ${
            modalToast.type === 'error' ? 'bg-red-600' : 'bg-green-600'
          }`}>
            <i className={`ph ${modalToast.type === 'error' ? 'ph-warning-circle-bold' : 'ph-check-circle-bold'} text-xl`}></i> 
            <span className="truncate">{modalToast.msg}</span>
          </div>
        )}

        {(isProcessing || deletingId) && (
          <div className="absolute inset-0 z-50 bg-white/50 backdrop-blur-[2px] flex flex-col items-center justify-center">
            <div className="bg-white px-6 py-4 rounded-xl shadow-xl flex items-center gap-3 font-bold text-gray-800 border border-gray-100">
              <i className="ph ph-spinner animate-spin text-3xl text-[#1e3a8a]"></i>
              <span className="text-[15px]">{deletingId ? 'Đang xóa tệp...' : 'Đang xử lý...'}</span>
            </div>
          </div>
        )}

        {/* Header Modal */}
        <div className="px-4 sm:px-6 py-3 sm:py-4 border-b flex justify-between items-center bg-gray-50">
          <div className="flex items-center gap-3">
            <h2 className="text-lg sm:text-xl font-bold text-[#1e3a8a] flex items-center gap-2">
              <i className="ph ph-image-square text-xl sm:text-2xl"></i> Thư viện Media
            </h2>
          </div>
          <button onClick={onClose} className="text-gray-400 hover:text-red-600 transition text-2xl leading-none">&times;</button>
        </div>

        {/* Chuyển sang flex-col trên mobile, flex-row trên md */}
        <div className="flex flex-col md:flex-row flex-1 overflow-hidden">
          
          {/* Sidebar Thư Mục */}
          <div className="w-full md:w-64 border-b md:border-r md:border-b-0 bg-gray-50 flex flex-col p-2 md:p-4 shrink-0 z-10 md:overflow-y-auto">
            <h3 className="hidden md:flex text-sm font-bold text-gray-500 uppercase tracking-wider mb-4 items-center gap-2">
              <i className="ph ph-folders"></i> Thư mục
            </h3>
            
            <ul className="flex flex-row md:flex-col gap-2 overflow-x-auto md:overflow-y-visible pb-1 md:pb-0 scroll-smooth">
              {DEFAULT_FOLDERS.map(folder => (
                <li key={folder}>
                  <button 
                    type="button"
                    onClick={() => handleSelectFolder(folder)}
                    className={`whitespace-nowrap md:w-full text-left px-3 md:px-3 py-2 md:py-2.5 rounded-lg text-sm font-medium transition-colors flex items-center justify-between min-w-max md:min-w-0 ${
                      selectedFolder === folder 
                        ? 'bg-[#1e3a8a] text-white shadow-md' 
                        : 'text-gray-600 hover:bg-gray-200'
                    }`}
                  >
                    <div className="flex items-center overflow-hidden">
                      <i className={`ph ${selectedFolder === folder ? 'ph-folder-open text-white' : 'ph-folder text-gray-400'} mr-2 text-lg shrink-0`}></i>
                      <span className="truncate">{folder}</span>
                    </div>
                    
                    {selectedFolder === folder && (
                      <div 
                        onClick={(e) => {
                          e.stopPropagation();
                          fetchMediaData(folder, true);
                        }}
                        title="Tải lại thư mục này"
                        className="hidden md:flex items-center justify-center w-7 h-7 rounded-full hover:bg-white/20 transition"
                      >
                        <i className={`ph ph-arrows-clockwise text-white text-lg ${loadingMedia ? 'animate-spin' : ''}`}></i>
                      </div>
                    )}
                  </button>
                </li>
              ))}
            </ul>
          </div>

          {/* Nội dung chính */}
          <div className="flex-1 flex flex-col bg-white overflow-hidden">
            
            {/* Thanh công cụ */}
            <div className="p-3 md:p-4 border-b bg-white flex flex-col w-full z-10">
              {selectedFolder && !previewUrl && (
                <div className="flex flex-col md:flex-row flex-wrap items-center gap-2 md:gap-3 w-full">
                  
                  {/* Ô Tìm Kiếm */}
                  <div className="relative w-full md:flex-1 md:min-w-[200px]">
                    <i className="ph ph-magnifying-glass absolute left-3 top-1/2 -translate-y-1/2 text-gray-400"></i>
                    <input 
                      type="text" 
                      placeholder="Tìm tệp theo tên..."
                      value={searchTerm}
                      onChange={(e) => setSearchTerm(e.target.value)}
                      className="w-full pl-9 pr-3 py-2 border border-gray-200 rounded-lg text-sm outline-none focus:border-[#1e3a8a] bg-gray-50 focus:bg-white transition-colors"
                    />
                  </div>

                  <span className="text-gray-300 font-bold hidden md:block">|</span>

                  {/* Cụm dán link */}
                  <div className="flex w-full md:w-auto items-center gap-2 bg-gray-50 border border-gray-200 rounded-lg p-1">
                    <input 
                      type="text" 
                      value={externalLink}
                      onChange={(e) => setExternalLink(e.target.value)}
                      placeholder="Dán Link..."
                      className="px-2 py-1 md:px-3 md:py-1.5 w-full md:w-64 text-sm outline-none bg-transparent"
                    />
                    <button 
                      type="button"
                      onClick={handleCheckLink}
                      disabled={isCheckingLink || !externalLink.trim()}
                      className={`shrink-0 px-3 py-1.5 rounded text-sm font-bold shadow-sm transition whitespace-nowrap ${
                        isCheckingLink || !externalLink.trim() ? 'bg-gray-200 text-gray-400 cursor-not-allowed' : 'bg-gray-800 hover:bg-black text-white'
                      }`}
                    >
                      {isCheckingLink ? <i className="ph ph-spinner animate-spin"></i> : 'Nhập link'}
                    </button>
                  </div>

                  <span className="text-gray-300 font-bold hidden md:block">|</span>

                  {/* Nút upload file ĐÃ SỬA ACCEPT */}
                  <input type="file" accept={opts.imageOnly ? 'image/*' : 'image/*, audio/mpeg, audio/wav, audio/mp3'} className="hidden" ref={fileInputRef} onChange={handleFileSelect} />
                  <button 
                    type="button"
                    onClick={() => fileInputRef.current.click()}
                    className="w-full md:w-auto justify-center px-4 py-2 rounded-lg text-sm font-bold shadow-md bg-[#1e3a8a] hover:bg-[#172554] text-white transition flex items-center gap-2 whitespace-nowrap"
                  >
                    <i className="ph ph-upload-simple text-lg"></i> Tải tệp lên
                  </button>
                </div>
              )}
            </div>

            {/* Vùng Content (Grid hoặc Form Lưu) */}
            <div className="p-3 md:p-4 flex-1 overflow-y-auto bg-gray-50/50 relative">
              {previewUrl ? (
                <div className="flex flex-col items-center justify-start w-full max-w-lg mx-auto mt-5 animate-fade-in px-2 md:px-0">
                  <div className="bg-white p-4 md:p-5 rounded-xl shadow-sm w-full flex flex-col items-center border border-gray-100">
                    <h3 className="font-bold text-gray-800 mb-3 text-sm text-center w-full">Lưu tệp vào thư mục "{selectedFolder}"</h3>
                    
                    {/* UI HIỂN THỊ PHỤ THUỘC VÀO ĐỊNH DẠNG */}
                    {isAudioFile(previewFile?.type) || isAudioFile(previewUrl) ? (
                      <div className="w-full h-24 bg-gray-100 rounded-lg overflow-hidden border border-gray-200 mb-4 flex flex-col items-center justify-center p-4">
                        <i className="ph ph-music-notes text-2xl text-gray-400 mb-2"></i>
                        <audio controls src={previewUrl} className="w-full h-8">Trình duyệt không hỗ trợ audio.</audio>
                      </div>
                    ) : isVideoUrl(previewUrl) ? (
                      <div className="w-full aspect-video bg-black rounded-lg overflow-hidden border border-gray-200 mb-4 flex items-center justify-center">
                        <video controls src={previewUrl} className="w-full h-full object-contain">Trình duyệt không hỗ trợ video.</video>
                      </div>
                    ) : (
                      <div className="w-full aspect-video bg-gray-100 rounded-lg overflow-hidden border border-gray-200 mb-4 flex items-center justify-center relative">
                        <div className="absolute inset-0 bg-cover bg-center blur-xl opacity-50 scale-125" style={{ backgroundImage: `url(${previewUrl})` }}></div>
                        <img src={previewUrl} alt="Preview" className="w-full h-full object-contain relative z-10" />
                      </div>
                    )}

                    {(previewInfo || originalFile) && (
                      <div className="w-full -mt-1 mb-4 flex items-center justify-between gap-2">
                        <span className="text-[12px] font-semibold text-gray-500 min-w-0">{previewInfo}</span>
                        {originalFile && (
                          <button
                            type="button"
                            onClick={() => setShowCrop(true)}
                            className="shrink-0 px-3 py-1.5 rounded-lg text-[13px] font-bold border border-[#1e3a8a] text-[#1e3a8a] hover:bg-blue-50 transition flex items-center gap-1.5"
                          >
                            <i className="ph ph-crop text-base"></i> Điều chỉnh
                          </button>
                        )}
                      </div>
                    )}

                    <div className="mb-5 w-full">
                      <label className="block text-[11px] font-bold text-gray-500 uppercase tracking-wider mb-1 flex items-center gap-1">
                        <i className="ph ph-text-aa text-xs"></i> Tên file ghi nhớ hệ thống:
                      </label>
                      <input 
                        type="text"
                        value={customFileName}
                        onChange={(e) => setCustomFileName(e.target.value)}
                        placeholder="Nhập tên file dễ nhớ..."
                        className="w-full px-3 py-2 border border-gray-200 rounded-lg text-sm font-mono outline-none focus:border-[#1e3a8a] transition-colors"
                      />
                    </div>
                    
                    <div className="flex gap-3 justify-center w-full">
                      <button 
                        type="button"
                        onClick={cancelPreview} 
                        className="flex-1 md:flex-none md:px-6 py-2.5 md:py-2 rounded-lg font-bold text-sm text-gray-600 bg-gray-100 hover:bg-gray-200 border border-gray-300 transition text-center"
                      >
                        Hủy bỏ
                      </button>
                      <button 
                        type="button"
                        onClick={confirmUpload} 
                        className="flex-1 md:flex-none md:px-8 py-2.5 md:py-2 rounded-lg font-bold text-sm shadow-md transition flex items-center justify-center gap-2 bg-[#1e3a8a] hover:bg-[#172554] text-white"
                      >
                        <i className="ph ph-floppy-disk text-lg"></i>
                        Xác nhận
                      </button>
                    </div>
                  </div>
                </div>
              ) : loadingMedia ? (
                <MediaSkeleton />
              ) : displayedMedia.length === 0 ? (
                <div className="flex flex-col justify-center items-center h-full text-gray-400 gap-2 mt-10 md:mt-0">
                  <i className="ph ph-empty text-4xl"></i>
                  <p className="italic text-sm text-center">{searchTerm ? 'Không tìm thấy tệp phù hợp.' : 'Thư mục chưa có tệp nào.'}</p>
                </div>
              ) : (
                // Responsive grid: 2 cột trên mobile, 3 cột tablet, 4 cột desktop
                <div className="grid grid-cols-2 md:grid-cols-3 lg:grid-cols-4 gap-3 md:gap-4 animate-fade-in pb-10">
                  {displayedMedia.map(item => (
                    <div 
                      key={item.id} 
                      className="group relative border border-gray-200 rounded-lg overflow-hidden bg-white transition cursor-pointer hover:border-[#1e3a8a] hover:shadow-md"
                      onClick={() => {
                        if (opts.imageOnly && (isAudioFile(item.File_url) || isVideoUrl(item.File_url))) {
                          showModalToast('Ô này chỉ nhận ảnh, hãy chọn một tệp ảnh.', 'error');
                          return;
                        }
                        onSelectImage(item.File_url);
                      }}
                    >
                      {/* KHỐI HIỂN THỊ HÌNH ẢNH HOẶC ICON AUDIO */}
                      <div className="aspect-video w-full bg-gray-100 flex items-center justify-center overflow-hidden relative">
                        {isAudioFile(item.File_url) ? (
                          <div className="w-full h-full flex flex-col items-center justify-center text-gray-400 bg-gray-50 group-hover:bg-gray-200 transition-colors">
                            <i className="ph ph-music-notes text-4xl mb-1 text-gray-400 group-hover:text-[#1e3a8a] transition-colors"></i>
                            <span className="text-[10px] uppercase font-bold tracking-wider">Audio File</span>
                          </div>
                        ) : isVideoUrl(item.File_url) ? (
                          <div className="w-full h-full flex items-center justify-center bg-black relative">
                            <video src={item.File_url} muted playsInline preload="metadata" className="w-full h-full object-contain" />
                            <span className="absolute bottom-1 right-1 bg-black/70 text-white text-[9px] uppercase font-bold tracking-wider px-1.5 py-0.5 rounded flex items-center gap-1">
                              <i className="ph ph-video-camera"></i> Video
                            </span>
                          </div>
                        ) : (
                          <>
                            <div className="absolute inset-0 bg-cover bg-center blur-xl opacity-40 scale-125" style={{ backgroundImage: `url(${item.File_url})` }}></div>
                            <img src={item.File_url} alt={item.File_name} className="w-full h-full object-contain relative z-10 md:group-hover:scale-105 transition-transform duration-300" loading="lazy" />
                          </>
                        )}
                      </div>

                      <button 
                        type="button"
                        onClick={(e) => handleCopyLink(item.File_url, e)}
                        title="Sao chép liên kết"
                        className="absolute top-1 right-9 md:top-2 md:right-10 z-30 w-7 h-7 bg-white/90 text-blue-600 hover:bg-blue-600 hover:text-white rounded flex items-center justify-center shadow-md md:opacity-0 group-hover:opacity-100 transition-all duration-200"
                      >
                        <i className="ph ph-copy font-bold"></i>
                      </button>

                      <button 
                        type="button"
                        onClick={(e) => handleDeleteMedia(item, e)}
                        title="Xóa tệp này"
                        className="absolute top-1 right-1 md:top-2 md:right-2 z-30 w-7 h-7 bg-white/90 hover:bg-red-600 text-red-600 hover:text-white rounded flex items-center justify-center shadow-md md:opacity-0 group-hover:opacity-100 transition-all duration-200"
                      >
                        <i className="ph ph-trash font-bold"></i>
                      </button>

                      <div className="p-2 border-t relative z-20 bg-white">
                        <p className="text-xs font-semibold text-gray-700 truncate" title={item.File_name}>{item.File_name}</p>
                        <p className="text-[10px] text-gray-400 mt-0.5">
                          {fileSizes[item.File_url] > 0 && (
                            <span className="font-semibold text-gray-500">{fmtSize(fileSizes[item.File_url])} · </span>
                          )}
                          {new Date(item.Created_at).toLocaleDateString('vi-VN')}
                        </p>
                      </div>

                      <div className="absolute inset-0 bg-[#1e3a8a]/10 opacity-0 group-hover:opacity-100 transition-opacity flex justify-center items-center z-20 pointer-events-none hidden md:flex">
                        <span className="bg-[#1e3a8a] text-white text-xs font-bold px-4 py-2 rounded-full shadow-lg transform scale-95 group-hover:scale-100 transition-all">Chọn tệp này</span>
                      </div>
                    </div>
                  ))}
                </div>
              )}
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}