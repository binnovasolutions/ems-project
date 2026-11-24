// src/pages/Sub/SubSelectMember.jsx
import React, { useState, useCallback, useMemo } from 'react';
import { apiService } from '../../services/api.service';
import { ENDPOINTS } from '../../constants/api';
import { avatarFallback } from '../../utils/media';

const PAGE_LIMIT = 50;

export default function SubSelectMember({ selectedIds = [], onChange, returnType = 'id', excludeIds = [] }) {
  const [authors, setAuthors] = useState([]);
  const [loading, setLoading] = useState(false);
  const [loadingMore, setLoadingMore] = useState(false);
  
  const [hasSearched, setHasSearched] = useState(false);

  // Giữ nguyên member_role: 'all' ngầm để đảm bảo tính an toàn cho payload gửi lên n8n
  const [serverFilters, setServerFilters] = useState({
    status: 'active',
    fee_status: 'all',
    gender: 'all',
    member_role: 'all' 
  });

  const [searchTerm, setSearchTerm] = useState('');
  const [expandedIds, setExpandedIds] = useState(new Set());

  const [page, setPage] = useState(1);
  const [hasMore, setHasMore] = useState(false);

  const handleFilterChange = (e) => {
    const { name, value } = e.target;
    setServerFilters(prev => ({ ...prev, [name]: value }));
  };

  const loadAuthors = useCallback(async (pageNum = 1, isLoadMore = false) => {
    if (isLoadMore) setLoadingMore(true);
    else {
      setLoading(true);
      setHasSearched(true);
      setExpandedIds(new Set()); 
    }

    try {
      const queryParams = new URLSearchParams({
        page: pageNum,
        limit: PAGE_LIMIT,
        status: serverFilters.status,
        fee_status: serverFilters.fee_status,
        gender: serverFilters.gender,
        member_role: serverFilters.member_role 
      }).toString();

      const endpoint = ENDPOINTS.GET_MEMBER_DROPDOWN;
      const url = `${endpoint}?${queryParams}`;
      
      const res = await apiService.get(url);
      
      const rawData = Array.isArray(res) ? res[0]?.data : res?.data;
      const fetchedList = Array.isArray(rawData) ? rawData : [];

      let extractedList = [];
      const deepScan = (node) => {
        if (!node || typeof node !== 'object') return;
        if ('Member_fullname' in node && ('Mem_id' in node || 'Member_id' in node)) extractedList.push(node);
        else Object.values(node).forEach(child => deepScan(child));
      };
      deepScan(fetchedList);

      if (isLoadMore) {
        setAuthors(prev => [...prev, ...extractedList]);
      } else {
        setAuthors(extractedList);
      }
      
      setPage(pageNum);
      setHasMore(extractedList.length === PAGE_LIMIT); 
    } catch (error) {
      console.error("Lỗi tải danh sách hội viên:", error);
    } finally {
      if (isLoadMore) setLoadingMore(false);
      else setLoading(false);
    }
  }, [serverFilters]);

  // HÀM CHỌN CHÉO (HỖ TRỢ TRẢ VỀ OBJECT CHO DRAFT UI)
  const handleToggleSelect = (id) => {
    if (!id) return;
    const isCurrentlySelected = selectedIds.includes(id);
    
    let newSelectedIds;
    if (isCurrentlySelected) {
      newSelectedIds = selectedIds.filter(selectedId => selectedId !== id);
    } else {
      newSelectedIds = [...selectedIds, id];
    }
    
    if (onChange) {
      // Tìm toàn bộ Object của những người đang được chọn để truyền ra ngoài (ZBS sẽ bỏ qua, nhưng Groups sẽ dùng)
      const selectedObjects = authors.filter(a => {
        const currentId = returnType === 'uuid' ? a.id : (a.Member_id || a.Mem_id);
        return newSelectedIds.includes(currentId);
      });
      onChange(newSelectedIds, selectedObjects);
    }
  };

  const toggleExpand = (e, id) => {
    e.stopPropagation(); 
    setExpandedIds(prev => {
      const next = new Set(prev);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });
  };

  // KẾT HỢP TÌM KIẾM CỤC BỘ, LOẠI TRỪ (EXCLUDE) & SẮP XẾP ĐỘNG
  const filteredAuthors = useMemo(() => {
    // Bước 1: Loại bỏ ngay những hội viên đã nằm trong danh sách excludeIds (Cột 2)
    let result = authors.filter(a => {
      const currentId = returnType === 'uuid' ? a.id : (a.Member_id || a.Mem_id);
      return !excludeIds.includes(currentId);
    });
    
    // Bước 2: Thực hiện lọc theo từ khóa tìm kiếm nếu có nhập text
    if (searchTerm.trim()) {
      const lowerSearch = searchTerm.toLowerCase();
      result = result.filter(a => {
        const keywordStr = Array.isArray(a.Member_keyword) 
          ? a.Member_keyword.join(' ').toLowerCase() 
          : (a.Member_keyword || '').toLowerCase();

        return (
          (a.Member_fullname || '').toLowerCase().includes(lowerSearch) ||
          (a.Member_id || a.Mem_id || '').toLowerCase().includes(lowerSearch) ||
          (a.Company_shortname || '').toLowerCase().includes(lowerSearch) ||
          (a.Member_role || '').toLowerCase().includes(lowerSearch) ||
          (a.Member_phone || '').includes(lowerSearch) ||
          (a.Member_email || '').toLowerCase().includes(lowerSearch) ||
          (a.Member_birth || '').includes(lowerSearch) ||
          keywordStr.includes(lowerSearch)
        );
      });
    }

    // Bước 3: Thực hiện Sắp xếp: Member_status: active lên trước -> Sau đó xét tới Member_priority (lớn lên trước)
    return [...result].sort((a, b) => {
      const statusA = a.Member_status === 'active' ? 1 : 0;
      const statusB = b.Member_status === 'active' ? 1 : 0;
      
      // Nếu trạng thái khác nhau, ai active (1) xếp trước inactive (0)
      if (statusA !== statusB) return statusB - statusA;

      // Nếu cùng trạng thái hoạt động, so sánh độ ưu tiên priority (số LỚN xếp trước, rỗng/null xếp sau cùng)
      const prioA = (a.Member_priority === null || a.Member_priority === undefined || a.Member_priority === '') ? -999999 : Number(a.Member_priority);
      const prioB = (b.Member_priority === null || b.Member_priority === undefined || b.Member_priority === '') ? -999999 : Number(b.Member_priority);

      return prioB - prioA;
    });
  }, [authors, searchTerm, excludeIds, returnType]);

  return (
    <div className="flex flex-col gap-3 animate-fade-in flex-1 h-full font-sans">
      
      {/* KHU VỰC 1: BỘ LỌC */}
      <div className="bg-white border border-gray-200 p-4 rounded-xl shadow-sm flex flex-col gap-3">
        <div className="text-xs font-bold text-gray-700 flex items-center gap-1.5 uppercase tracking-wide">
          <i className="ph ph-funnel text-base"></i> Bộ lọc
        </div>
        
        <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
          <div className="flex flex-col gap-1">
            <label className="text-[11px] font-semibold text-gray-600">Trạng thái</label>
            <select name="status" value={serverFilters.status} onChange={handleFilterChange} className="w-full px-2 py-1.5 border border-gray-300 rounded bg-white text-[11px] outline-none focus:border-[#1e3a8a] shadow-sm">
              <option value="all">Tất cả</option>
              <option value="active">Hoạt động</option>
              <option value="inactive">Ngưng HĐ</option>
            </select>
          </div>

          <div className="flex flex-col gap-1">
            <label className="text-[11px] font-semibold text-gray-600">Giới tính</label>
            <select name="gender" value={serverFilters.gender} onChange={handleFilterChange} className="w-full px-2 py-1.5 border border-gray-300 rounded bg-white text-[11px] outline-none focus:border-[#1e3a8a] shadow-sm">
              <option value="all">Tất cả</option>
              <option value="male">Nam</option>
              <option value="female">Nữ</option>
            </select>
          </div>

          <div className="flex flex-col gap-1">
            <label className="text-[11px] font-semibold text-gray-600">Hội phí</label>
            <select name="fee_status" value={serverFilters.fee_status} onChange={handleFilterChange} className="w-full px-2 py-1.5 border border-gray-300 rounded bg-white text-[11px] outline-none focus:border-[#1e3a8a] shadow-sm">
              <option value="all">Tất cả</option>
              <option value="done">Đã đóng</option>
              <option value="donot">Chưa đóng</option>
            </select>
          </div>
        </div>

        <button 
          type="button" 
          onClick={() => loadAuthors(1, false)} 
          disabled={loading} 
          className="w-full bg-[#1e3a8a] hover:bg-[#172554] text-white py-2 mt-1 rounded-md text-xs font-bold transition-all flex items-center justify-center gap-1.5 disabled:opacity-60 shadow-sm active:scale-[0.98]"
        >
          <i className={`ph ph-magnifying-glass text-sm ${loading ? 'animate-spin ph-spinner-gap' : ''}`}></i>
          {loading ? 'ĐANG TẢI DỮ LIỆU...' : 'TẢI DANH SÁCH THEO ĐIỀU KIỆN'}
        </button>
      </div>

      {/* KHU VỰC 2: THỐNG KÊ SỐ LƯỢNG */}
      <div className="flex justify-between items-center mt-1">
        <span className="text-xs font-semibold text-gray-500">
          Đã chọn ({selectedIds.length}) / Đã tải ({authors.length})
        </span>
      </div>

      {/* HIỂN THỊ DANH SÁCH CÁC ID ĐÃ CHỌN TRỰC QUAN */}
      {selectedIds.length > 0 && (
        <div className="flex flex-wrap gap-1.5 p-2.5 bg-blue-50/50 border border-blue-100 rounded-lg max-h-[85px] overflow-y-auto custom-scrollbar">
          {selectedIds.map(id => {
            // Dò tìm tên hội viên từ danh sách đã tải
            const matchedAuthor = authors.find(a => (returnType === 'uuid' ? a.id : (a.Member_id || a.Mem_id)) === id);
            // Nếu tìm thấy thì hiện Tên, không thì tạm hiện ID
            const displayName = matchedAuthor ? matchedAuthor.Member_fullname : id;

            return (
              <span key={id} className="bg-white border border-blue-200 text-[#1e3a8a] pl-2 pr-1 py-1 rounded-md text-[10px] font-bold shadow-sm flex items-center gap-1" title={id}>
                {displayName}
                <button 
                  type="button" 
                  onClick={(e) => { e.stopPropagation(); handleToggleSelect(id); }} 
                  className="hover:bg-blue-100 text-red-400 hover:text-[#1e3a8a] p-0.5 rounded transition-colors flex items-center justify-center"
                >
                  <i className="ph ph-x"></i>
                </button>
              </span>
            );
          })}
        </div>
      )}

      {/* KHU VỰC 3: THANH TÌM KIẾM CỤC BỘ (ẨN KHI CHƯA SEARCH) */}
      {hasSearched && (
        <div className="relative animate-fade-in">
          <i className="ph ph-magnifying-glass absolute left-3 top-2.5 text-gray-400"></i>
          <input 
            type="text" 
            placeholder="Tìm Tên, Mã HV, SĐT, Email, Công ty..." 
            value={searchTerm} 
            onChange={e => setSearchTerm(e.target.value)} 
            className="w-full pl-9 pr-3 py-2 border border-gray-300 rounded-lg text-sm outline-none focus:border-[#1e3a8a] focus:ring-1 focus:ring-blue-100 bg-white transition-all shadow-sm" 
          />
        </div>
      )}

      {/* KHU VỰC 4: DANH SÁCH HỘI VIÊN */}
      <div className="h-[450px] overflow-y-auto border border-gray-200 rounded-lg p-1.5 flex flex-col gap-1.5 bg-gray-50 custom-scrollbar relative">
        {!hasSearched ? (
          <div className="flex flex-col items-center justify-center h-full text-gray-400 gap-3 px-6 text-center">
            <i className="ph ph-funnel-light text-5xl text-gray-300"></i>
            <span className="text-sm font-medium">Vui lòng chọn điều kiện bộ lọc và bấm "Tải danh sách" ở trên để hiển thị dữ liệu.</span>
          </div>
        ) : loading ? (
          <div className="flex flex-col items-center justify-center h-full text-gray-400 gap-2">
            <i className="ph ph-spinner-gap animate-spin text-3xl text-[#1e3a8a]"></i>
            <span className="text-[11px] font-medium uppercase tracking-widest">Đang tải dữ liệu...</span>
          </div>
        ) : filteredAuthors.length === 0 ? (
          <div className="text-center h-full flex items-center justify-center text-gray-400 text-xs italic">
            Không tìm thấy hội viên phù hợp.
          </div>
        ) : (
          filteredAuthors.map(a => {
            const memberId = returnType === 'uuid' ? a.id : (a.Member_id || a.Mem_id);
            const isSelected = selectedIds.includes(memberId);
            const isInactive = a.Member_status === 'inactive';
            const isExpanded = expandedIds.has(memberId);

            // Phân loại màu viền Avatar theo giới tính
            let avatarBorderClass = "border-gray-200";
            if (a.Member_gender === 'male') avatarBorderClass = "border-blue-400 shadow-[0_0_5px_rgba(96,165,250,0.4)]";
            else if (a.Member_gender === 'female') avatarBorderClass = "border-pink-400 shadow-[0_0_5px_rgba(244,114,182,0.4)]";

            return (
              <div 
                key={memberId} 
                className={`flex flex-col border rounded-lg transition-all ${
                  isSelected 
                    ? 'bg-blue-50/50 border-[#1e3a8a] shadow-sm' 
                    : isInactive 
                      ? 'bg-gray-100 border-gray-100 opacity-70 grayscale-[30%]' 
                      : 'bg-white border-gray-100 hover:border-blue-200 shadow-sm'
                }`}
              >
                {/* Phần Header Card */}
                <div 
                  onClick={() => handleToggleSelect(memberId)}
                  className="flex items-center justify-between p-2.5 cursor-pointer active:scale-[0.99] group"
                >
                  <div className="flex items-center gap-3 min-w-0 flex-1">
                    {/* AVATAR */}
                    <div className={`relative shrink-0 ${isInactive ? 'opacity-80' : ''}`}>
                      <img 
                        src={a.Member_avatar_url || avatarFallback(a.Member_fullname, 'ff0000')}
                        className={`w-10 h-10 rounded-full object-cover border-2 bg-white ${avatarBorderClass}`}
                        alt="ava"
                        onError={(e) => { e.target.src = avatarFallback(a.Member_fullname, 'ff0000'); }}
                      />
                      <span className={`absolute bottom-0 right-0 w-2.5 h-2.5 rounded-full border border-white ${!isInactive ? 'bg-green-500' : 'bg-red-500'}`}></span>
                    </div>
                    
                    {/* THÔNG TIN CƠ BẢN */}
                    <div className="flex flex-col min-w-0 gap-0.5 flex-1">
                      <div className="flex items-center gap-2">
                        <span className={`font-bold text-xs truncate ${isSelected ? 'text-[#1e3a8a]' : 'text-gray-900 group-hover:text-[#1e3a8a] transition-colors'}`}>
                          {a.Member_fullname}
                          {a.Member_alt_name && <span className="font-normal text-gray-500"> - {a.Member_alt_name}</span>}
                        </span>
                        {isInactive && (
                          <span className="text-[9px] bg-red-100 text-red-600 px-1 py-0.5 rounded font-bold whitespace-nowrap">
                            Ngưng HĐ
                          </span>
                        )}
                      </div>
                      
                      <div className="text-[10px] text-gray-500 truncate flex items-center">
                        <span className="font-semibold text-gray-600 bg-gray-100 px-1 rounded mr-1.5">{a.Member_id || a.Mem_id}</span>
                        {a.Member_role && <span>{a.Member_role}</span>}
                      </div>

                      {(a.Company_position || a.Company_shortname) && (
                        <div className="text-[10px] text-gray-500 truncate flex items-center mt-0.5">
                          <i className="ph ph-buildings text-[11px] mr-1 text-gray-400 shrink-0"></i>
                          <span className="truncate">
                            {a.Company_position || 'Chưa có chức vụ'}
                            {a.Company_shortname && ` tại ${a.Company_shortname}`}
                          </span>
                        </div>
                      )}
                    </div>
                  </div>

                  <div className="flex items-center shrink-0 pl-2 gap-3">
                    {/* NÚT XEM TRƯỚC HỒ SƠ */}
                    {isSelected && (
                      <button 
                        type="button"
                        onClick={(e) => {
                          e.stopPropagation(); 
                          const targetUUID = a.id || a.Mem_id; 
                          if (targetUUID) window.open(`/member/${targetUUID}`, '_blank');
                        }}
                        className="text-[10px] font-bold text-[#1e3a8a] bg-white px-2 py-1.5 rounded border border-blue-200 hover:bg-blue-50 transition-colors whitespace-nowrap flex items-center gap-1 shadow-sm"
                        title="Mở tab xem chi tiết hội viên"
                      >
                        <i className="ph ph-arrow-square-out text-sm"></i> XEM TRƯỚC
                      </button>
                    )}

                    {/* DẤU TÍCH CHỌN */}
                    <i className={`text-xl transition-all ${isSelected ? 'ph-fill ph-check-circle text-[#1e3a8a]' : 'ph ph-circle text-gray-300 opacity-0 group-hover:opacity-100 group-hover:text-[#1e3a8a]'}`}></i>
                    
                    {/* MŨI TÊN XỔ XUỐNG ACCORDION */}
                    <button 
                      type="button"
                      onClick={(e) => toggleExpand(e, memberId)}
                      className={`w-7 h-7 rounded-full flex items-center justify-center transition-colors border ${isExpanded ? 'bg-blue-100 text-[#1e3a8a] border-blue-200' : 'bg-gray-100 text-gray-500 border-transparent hover:bg-gray-200'}`}
                    >
                      <i className={`ph ph-caret-down text-sm transition-transform duration-200 ${isExpanded ? 'rotate-180' : ''}`}></i>
                    </button>
                  </div>
                </div>

                {/* Phần Mở rộng Chi tiết (Accordion) */}
                {isExpanded && (
                  <div className="px-3 pb-3 pt-1 border-t border-dashed border-gray-200 animate-fade-in bg-white rounded-b-lg cursor-default">
                    <div className="grid grid-cols-2 gap-y-2 gap-x-4 text-[11px] mt-2">
                      <div className="flex flex-col">
                        <span className="text-gray-400 font-medium">Số điện thoại:</span>
                        <span className="text-gray-900 font-mono font-semibold">{a.Member_phone || 'Chưa cập nhật'}</span>
                      </div>
                      <div className="flex flex-col">
                        <span className="text-gray-400 font-medium">Email:</span>
                        <span className="text-gray-900 truncate" title={a.Member_email}>{a.Member_email || 'Chưa cập nhật'}</span>
                      </div>
                      <div className="flex flex-col">
                        <span className="text-gray-400 font-medium">Ngày sinh:</span>
                        <span className="text-gray-900">{a.Member_birth || 'Chưa cập nhật'}</span>
                      </div>
                      <div className="flex flex-col">
                        <span className="text-gray-400 font-medium">Trạng thái đóng phí:</span>
                        {a.Member_fee_status === 'done' 
                          ? <span className="text-green-600 font-bold flex items-center gap-1"><i className="ph ph-check-circle"></i> Đã hoàn tất</span>
                          : <span className="text-orange-500 font-bold flex items-center gap-1"><i className="ph ph-warning-circle"></i> Chưa hoàn tất</span>
                        }
                      </div>
                      <div className="flex flex-col col-span-2">
                        <span className="text-gray-400 font-medium">Từ khóa chuyên môn:</span>
                        <div className="flex flex-wrap gap-1 mt-0.5">
                          {Array.isArray(a.Member_keyword) && a.Member_keyword.length > 0 ? (
                            a.Member_keyword.map((kw, i) => (
                              <span key={i} className="bg-gray-100 text-gray-600 px-1.5 py-0.5 rounded text-[10px] border border-gray-200">{kw}</span>
                            ))
                          ) : <span className="text-gray-500 italic">Không có từ khóa</span>}
                        </div>
                      </div>
                    </div>
                  </div>
                )}

              </div>
            );
          })
        )}

        {hasMore && !loading && hasSearched && (
          <div className="pt-1 pb-2">
            <button 
              type="button" 
              onClick={() => loadAuthors(page + 1, true)} 
              disabled={loadingMore} 
              className="w-full py-2 bg-white border border-gray-200 text-gray-600 hover:bg-blue-50 hover:text-[#1e3a8a] hover:border-blue-200 rounded-md text-xs font-bold transition-all flex items-center justify-center gap-1.5 disabled:opacity-60 shadow-sm"
            >
              {loadingMore ? <><i className="ph ph-spinner animate-spin"></i> Đang tải thêm...</> : <><i className="ph ph-caret-down text-sm"></i> Tải thêm danh sách</>}
            </button>
          </div>
        )}
      </div>

      <style>{`
        .custom-scrollbar::-webkit-scrollbar { width: 5px; }
        .custom-scrollbar::-webkit-scrollbar-track { background: transparent; }
        .custom-scrollbar::-webkit-scrollbar-thumb { background-color: #cbd5e1; border-radius: 10px; }
        .custom-scrollbar:hover::-webkit-scrollbar-thumb { background-color: #94a3b8; }
      `}</style>
    </div>
  );
}