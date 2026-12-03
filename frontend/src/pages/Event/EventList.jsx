// src/pages/Event/EventList.jsx
import React, { useState, useEffect, useMemo, useRef } from 'react';
import { Link } from 'react-router-dom';
import { apiService } from '../../services/api.service';
import { ENDPOINTS } from '../../constants/api';
import { can } from '../../utils/permissions';
import { Bar } from '../../components/Skeleton';

export default function EventList() {
  const [currentPage, setCurrentPage] = useState(1);
  const [pageSize, setPageSize] = useState(5);
  const [inputPage, setInputPage] = useState(1);

  const [eventCache, setEventCache] = useState({});
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');
  
  // Mặc định ban đầu là tab "Công khai" (active)
  const [currentTab, setCurrentTab] = useState('active');
  const [searchTerm, setSearchTerm] = useState('');
  
  const [sortConfig, setSortConfig] = useState({ key: null, direction: null });
  const [showEmptyAlert, setShowEmptyAlert] = useState(false);
  const pendingRequests = useRef(new Set());

  const fetchEventList = async (pageToFetch, forceReload = false, targetTab = currentTab) => {
    const cacheKey = `${targetTab}-${pageToFetch}`;

    if (eventCache[cacheKey] && !forceReload) return;
    if (pendingRequests.current.has(cacheKey) && !forceReload) return;
    pendingRequests.current.add(cacheKey);

    setLoading(true);
    setError('');
    
    try {
      const url = `${ENDPOINTS.GET_EVENT}?page=${pageToFetch}&limit=${pageSize}&status=${targetTab}`;
      const res = await apiService.get(url);

      if (res?.success) {
        const rawData = res.data || [];
        const validData = rawData.filter(item => item && item.id);

        if (validData.length === 0 && pageToFetch > 1) {
          setShowEmptyAlert(true); 
          const cachedPages = Object.keys(eventCache)
            .filter(key => key.startsWith(`${targetTab}-`))
            .map(key => parseInt(key.split('-')[1], 10))
            .filter(num => !isNaN(num));

          const maxCachedPage = cachedPages.length > 0 ? Math.max(...cachedPages) : 1;
          setCurrentPage(maxCachedPage);
          setInputPage(maxCachedPage);
          return; 
        }

        setEventCache(prev => ({
          ...prev,
          [cacheKey]: validData
        }));
      } else if (res?.error && res.error !== 'TOKEN_FAILED') {
        setError(res.error);
      }
    } catch (err) {
      setError('Đã xảy ra lỗi khi kết nối máy chủ.');
    } finally {
      pendingRequests.current.delete(cacheKey);
      setLoading(false);
    }
  };

  useEffect(() => {
    fetchEventList(currentPage, false, currentTab);
    setInputPage(currentPage);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [currentPage, pageSize, currentTab]);

  const handleTabChange = (tabName) => {
    if (currentTab === tabName) return; 
    setCurrentTab(tabName);
    setCurrentPage(1);
    setInputPage(1);
    setSearchTerm('');
    setSortConfig({ key: null, direction: null }); 
  };

  const handleReload = () => {
    setSearchTerm('');
    setSortConfig({ key: null, direction: null });
    setEventCache({}); 
    setCurrentPage(1);
    setInputPage(1);
    fetchEventList(1, true, currentTab); 
  };

  const requestSort = (key) => {
    let direction = 'asc';
    if (sortConfig.key === key && sortConfig.direction === 'asc') {
      direction = 'desc';
    } else if (sortConfig.key === key && sortConfig.direction === 'desc') {
      direction = null; 
      key = null;
    }
    setSortConfig({ key, direction });
  };

  const getSortIcon = (columnKey) => {
    if (sortConfig.key !== columnKey) return <i className="ph ph-arrows-down-up text-gray-300 ml-1"></i>;
    if (sortConfig.direction === 'asc') return <i className="ph ph-sort-ascending text-[#1e3a8a] ml-1 font-bold"></i>;
    if (sortConfig.direction === 'desc') return <i className="ph ph-sort-descending text-[#1e3a8a] ml-1 font-bold"></i>;
    return <i className="ph ph-arrows-down-up text-gray-300 ml-1"></i>;
  };

  // Ánh xạ trạng thái tiến độ (màu đậm hơn)
  const renderStatusEvent = (status) => {
    const s = (status || '').toLowerCase();
    if (s === 'check-in') return <span className="bg-green-100 text-green-800 px-3 py-1 rounded text-[10px] font-bold uppercase tracking-widest border border-green-300 shadow-sm">Mở check-in</span>;
    if (s === 'open') return <span className="bg-yellow-100 text-yellow-800 px-3 py-1 rounded text-[10px] font-bold uppercase tracking-widest border border-yellow-400 shadow-sm">Đang mở</span>;
    if (s === 'lock') return <span className="bg-orange-100 text-orange-800 px-3 py-1 rounded text-[10px] font-bold uppercase tracking-widest border border-orange-300 shadow-sm">Khóa đăng ký</span>;
    if (s === 'close') return <span className="bg-red-100 text-red-800 px-3 py-1 rounded text-[10px] font-bold uppercase tracking-widest border border-red-300 shadow-sm">Đã kết thúc</span>;
    return <span className="bg-gray-100 text-gray-700 px-3 py-1 rounded text-[10px] font-bold uppercase tracking-widest border border-gray-300 shadow-sm">{status || '-'}</span>;
  };

  // Cập nhật định dạng thời gian: hh:mm dd/mm/yyyy
  const formatDateTime = (isoString) => {
    if (!isoString) return '-';
    try {
      const date = new Date(isoString);
      if (isNaN(date.getTime())) return '-';
      const day = String(date.getDate()).padStart(2, '0');
      const month = String(date.getMonth() + 1).padStart(2, '0');
      const year = date.getFullYear();
      const hours = String(date.getHours()).padStart(2, '0');
      const minutes = String(date.getMinutes()).padStart(2, '0');
      return `${hours}:${minutes} ${day}/${month}/${year}`;
    } catch {
      return '-';
    }
  };

  const currentCacheKey = `${currentTab}-${currentPage}`;

  const displayEventList = useMemo(() => {
    if (!searchTerm.trim() && !sortConfig.direction) {
      return eventCache[currentCacheKey] || [];
    }

    let resultData = Object.entries(eventCache)
      .filter(([key]) => key.startsWith(`${currentTab}-`))
      .flatMap(([, val]) => val);

    if (searchTerm.trim()) {
      const lowerSearch = searchTerm.toLowerCase();
      resultData = resultData.filter(item => {
        return (
          (item.Title && item.Title.toLowerCase().includes(lowerSearch)) ||
          (item.Event_id && item.Event_id.toLowerCase().includes(lowerSearch))
        );
      });
    }

    if (sortConfig.key && sortConfig.direction) {
      resultData.sort((a, b) => {
        let aVal = a[sortConfig.key];
        let bVal = b[sortConfig.key];
        aVal = aVal || '';
        bVal = bVal || '';
        if (typeof aVal === 'string' && typeof bVal === 'string') {
          return sortConfig.direction === 'asc' 
            ? aVal.localeCompare(bVal, 'vi') 
            : bVal.localeCompare(aVal, 'vi');
        }
        if (aVal < bVal) return sortConfig.direction === 'asc' ? -1 : 1;
        if (aVal > bVal) return sortConfig.direction === 'asc' ? 1 : -1;
        return 0;
      });
    }

    return resultData;
  }, [eventCache, currentCacheKey, currentTab, searchTerm, sortConfig]);

  const totalLoadedItemsCount = useMemo(() => {
    return Object.entries(eventCache)
      .filter(([key]) => key.startsWith(`${currentTab}-`))
      .reduce((sum, [, val]) => sum + (val?.length || 0), 0);
  }, [eventCache, currentTab]);

  const isNextDisabled = (eventCache[currentCacheKey] && eventCache[currentCacheKey].length < pageSize) || loading;

  const handlePrevPage = () => { if (currentPage > 1) setCurrentPage(prev => prev - 1); };
  const handleNextPage = () => { setCurrentPage(prev => prev + 1); };

  const handlePageInput = (e) => { setInputPage(e.target.value); };
  const handlePageSubmit = (e) => {
    if (e.key === 'Enter' || e.type === 'blur') {
      const newPage = parseInt(inputPage, 10);
      if (!isNaN(newPage) && newPage > 0) setCurrentPage(newPage);
      else setInputPage(currentPage);
    }
  };

  const SkeletonRow = () => (
    <tr className="animate-pulse bg-white border-b border-gray-50 h-[70px]">
      <td className="px-4"><div className="h-4 bg-gray-200 rounded w-16"></div></td>
      <td className="px-4"><div className="h-4 bg-gray-200 rounded w-full"></div></td>
      <td className="px-4"><div className="h-8 bg-gray-200 rounded w-full"></div></td>
      <td className="px-4 text-center"><div className="h-6 bg-gray-200 rounded mx-auto w-8"></div></td>
      <td className="px-4 text-center"><div className="h-6 bg-gray-200 rounded mx-auto w-20"></div></td>
      <td className="px-4 text-center"><div className="h-8 bg-gray-200 rounded w-20 mx-auto"></div></td>
      <td className="px-4 text-center"><div className="h-8 bg-gray-200 rounded w-20 mx-auto"></div></td>
    </tr>
  );

  return (
    <>
      <div className="bg-white p-3 sm:p-6 rounded-xl shadow-sm border border-gray-100 font-sans animate-fade-in relative z-10">
        
        <div className="mb-6 flex flex-col xl:flex-row justify-between items-start xl:items-center gap-4">
          <div className="flex flex-col md:flex-row items-start md:items-center gap-4 w-full xl:w-auto">
            <div className="relative w-full md:w-[350px]">
              <span className="absolute left-3 top-2.5 text-gray-400">
                <i className="ph ph-magnifying-glass text-lg"></i>
              </span>
              <input
                type="text"
                placeholder="Tìm theo tên sự kiện, mã sự kiện..."
                value={searchTerm}
                onChange={(e) => setSearchTerm(e.target.value)}
                className="w-full pl-10 pr-4 py-2 border border-gray-300 rounded-lg focus:ring-2 focus:ring-blue-100 focus:border-[#1e3a8a] outline-none transition bg-gray-50 focus:bg-white text-sm"
              />
              {searchTerm && (
                <button onClick={() => setSearchTerm('')} className="absolute right-3 top-2.5 text-gray-400 hover:text-red-600 transition">
                  <i className="ph ph-x-circle text-lg"></i>
                </button>
              )}
            </div>

            <div className="flex bg-gray-100 p-1 rounded-lg w-full md:w-auto border border-gray-200 flex-wrap">
              {[
                { id: 'all', label: 'Tất cả' },
                { id: 'active', label: 'Công khai' },
                { id: 'inactive', label: 'Đã đóng' }
              ].map(tab => (
                <button
                  key={tab.id}
                  onClick={() => handleTabChange(tab.id)}
                  className={`flex-1 md:flex-none px-2 sm:px-4 py-1.5 text-sm font-semibold rounded-md whitespace-nowrap transition-all duration-200 ${
                    currentTab === tab.id 
                      ? 'bg-white text-[#1e3a8a] shadow-sm border border-gray-200' 
                      : 'text-gray-500 hover:text-gray-800 border border-transparent'
                  }`}
                >
                  {tab.label}
                </button>
              ))}
            </div>
          </div>

          <div className="flex items-center gap-2 w-full xl:w-auto">
            <button 
              onClick={handleReload}
              className="flex-1 xl:flex-none bg-gray-100 hover:bg-gray-200 text-gray-700 px-4 py-2 rounded-lg text-sm font-semibold transition flex items-center justify-center gap-2 border border-gray-200"
            >
              <i className={`ph ph-arrows-clockwise text-lg ${loading ? 'animate-spin' : ''}`}></i> Làm mới
            </button>
            {can('event.edit') && (
              <Link 
                to="/event/add" 
                className="flex-1 xl:flex-none bg-[#1e3a8a] hover:bg-[#172554] text-white px-4 py-2 rounded-lg text-sm font-semibold transition flex items-center justify-center gap-2 shadow-sm whitespace-nowrap"
              >
                <i className="ph ph-plus-circle text-lg"></i> Thêm sự kiện
              </Link>
            )}
          </div>
        </div>
        
        {/* ĐIỆN THOẠI: mỗi sự kiện một thẻ (bảng chỉ hiện từ màn hình vừa trở lên) */}
        <div className="md:hidden space-y-3">
          {loading && !searchTerm && !sortConfig.direction ? (
            Array.from({ length: 3 }).map((_, idx) => (
              <div key={`m-skeleton-${idx}`} className="border border-gray-200 rounded-lg p-3 bg-white h-[190px]" aria-hidden="true">
                <div className="flex items-center justify-between gap-2"><Bar className="h-4 w-20" /><Bar className="h-5 w-16" /></div>
                <Bar className="mt-2.5 h-4 w-full" />
                <Bar className="mt-1.5 h-4 w-2/3" />
                <div className="mt-3 space-y-2"><Bar className="h-3.5 w-40" /><Bar className="h-3.5 w-40" /></div>
                <div className="mt-3 flex gap-2"><Bar className="h-9 flex-1" /><Bar className="h-9 flex-1" /><Bar className="h-9 flex-1" /></div>
              </div>
            ))
          ) : displayEventList.length > 0 ? (
            displayEventList.map((item) => {
              const isInactive = item.Event_active === 'inactive';
              return (
                <div
                  key={`m-${item.id}`}
                  className={`border border-gray-200 rounded-lg p-3 ${isInactive ? 'opacity-60 bg-gray-50' : 'bg-white'}`}
                >
                  <div className="flex items-center justify-between gap-2">
                    <span className="font-bold text-[#1e3a8a] text-[13px] font-mono">{item.Event_id}</span>
                    <div className="shrink-0">{renderStatusEvent(item.Status_event)}</div>
                  </div>
                  <div className="mt-1.5 font-semibold text-[14px] text-gray-800 leading-snug break-words">{item.Title || '-'}</div>
                  <div className="mt-2 grid grid-cols-[auto_1fr] gap-x-2 gap-y-1 text-[12px] text-gray-800">
                    <span className="text-[10px] uppercase text-green-600 font-bold tracking-wider self-center">Từ</span>
                    <span className="font-semibold">{formatDateTime(item.Start_time)}</span>
                    <span className="text-[10px] uppercase text-red-600 font-bold tracking-wider self-center">Đến</span>
                    <span className="font-semibold">{formatDateTime(item.End_time)}</span>
                  </div>
                  {(can('ticket.view') || can('event.edit')) && (
                    <div className="mt-3 flex gap-2">
                      {can('ticket.view') && (
                        <Link
                          to={`/event/registrations/${item.Event_id}`}
                          className="flex-1 inline-flex items-center justify-center gap-1.5 px-3 py-2 border border-[#1e3a8a] bg-[#1e3a8a] text-white rounded-md text-[12px] font-bold whitespace-nowrap"
                        >
                          <i className="ph ph-users-three text-base"></i> Quản lý check-in
                        </Link>
                      )}
                      {can('ticket.edit', 'ticket.pay') && (
                        <Link
                          to={`/event/guests/${item.Event_id}`}
                          className="flex-1 inline-flex items-center justify-center gap-1.5 px-3 py-2 border border-green-700 bg-green-700 text-white rounded-md text-[12px] font-bold whitespace-nowrap"
                        >
                          <i className="ph ph-address-book text-base"></i> Danh sách đăng ký
                        </Link>
                      )}
                      {can('event.edit') && (
                        <Link
                          to={`/event/${item.id}`}
                          className="flex-1 inline-flex items-center justify-center gap-1.5 px-3 py-2 border border-[#1e3a8a] text-[#1e3a8a] bg-white rounded-md text-[12px] font-bold whitespace-nowrap"
                        >
                          <i className="ph ph-gear text-base"></i> Chi tiết
                        </Link>
                      )}
                    </div>
                  )}
                </div>
              );
            })
          ) : (
            <div className="p-8 text-center text-gray-500 border border-gray-200 rounded-lg">
              {error ? (
                <span className="text-red-500"><i className="ph ph-warning-circle text-xl mr-2 align-middle"></i>{error}</span>
              ) : (
                <div className="flex flex-col items-center justify-center">
                  <i className="ph ph-calendar-check text-4xl mb-2 text-gray-300"></i>
                  <p className="m-0">Không tìm thấy sự kiện nào phù hợp.</p>
                </div>
              )}
            </div>
          )}
        </div>

        <div className="hidden md:block overflow-x-auto border border-gray-200 rounded-lg">
          <table className="w-full text-left border-collapse table-fixed min-w-[1100px]">
            <thead>
              <tr className="bg-blue-50/80 text-[#1e3a8a] text-[11px] uppercase tracking-wider border-b border-blue-100 select-none">
                <th className="py-3 px-4 font-bold w-[10%] cursor-pointer hover:bg-blue-100/50 transition-colors" onClick={() => requestSort('Event_id')}>
                  <div className="flex items-center whitespace-nowrap">Mã sự kiện {getSortIcon('Event_id')}</div>
                </th>
                
                <th className="py-3 px-4 font-bold w-[30%] cursor-pointer hover:bg-blue-100/50 transition-colors" onClick={() => requestSort('Title')}>
                  <div className="flex items-center whitespace-nowrap">Tên sự kiện {getSortIcon('Title')}</div>
                </th>
                
                <th className="py-3 px-4 font-bold w-[15%] cursor-pointer hover:bg-blue-100/50 transition-colors" onClick={() => requestSort('Start_time')}>
                  <div className="flex items-center whitespace-nowrap">Thời gian {getSortIcon('Start_time')}</div>
                </th>

                <th className="py-3 px-2 font-bold w-[7%] cursor-pointer hover:bg-blue-100/50 transition-colors" onClick={() => requestSort('Priority')}>
                  <div className="flex items-center justify-center whitespace-nowrap">Ưu tiên {getSortIcon('Priority')}</div>
                </th>

                <th className="py-3 px-2 font-bold w-[13%] cursor-pointer hover:bg-blue-100/50 transition-colors" onClick={() => requestSort('Status_event')}>
                  <div className="flex items-center justify-center whitespace-nowrap">Tiến độ {getSortIcon('Status_event')}</div>
                </th>
                
                <th className="py-3 px-2 font-bold w-[12%]">
                  <div className="flex items-center justify-center whitespace-nowrap">Danh sách</div>
                </th>

                <th className="py-3 px-2 font-bold w-[13%]">
                  <div className="flex items-center justify-center whitespace-nowrap">Thao tác</div>
                </th>
              </tr>
            </thead>
            
            <tbody className="divide-y divide-gray-100 text-sm text-gray-700">
              {loading && !searchTerm && !sortConfig.direction ? (
                Array.from({ length: pageSize }).map((_, idx) => <SkeletonRow key={`skeleton-${idx}`} />)
              ) : displayEventList.length > 0 ? (
                displayEventList.map((item) => {
                  const isInactive = item.Event_active === 'inactive';
                  const rowClass = `transition-colors h-[70px] ${
                    isInactive ? 'opacity-60 bg-gray-50 hover:bg-gray-100' : 'hover:bg-blue-50/30 bg-white'
                  }`;

                  const priorityVal = parseInt(item.Priority) || 0;
                  let priorityColorClass = "bg-gray-50 text-gray-600 border-gray-200"; 
                  if (priorityVal >= 5 && priorityVal <= 9) {
                    priorityColorClass = "bg-blue-50 text-blue-700 border-blue-200"; 
                  } else if (priorityVal >= 10) {
                    priorityColorClass = "bg-red-50 text-red-700 border-red-200"; 
                  }

                  return (
                    <tr key={item.id} className={rowClass}>
                      <td className="py-3 px-4 font-bold text-[#1e3a8a] text-[13px] font-mono">{item.Event_id}</td>
                      
                      <td className="py-3 px-4 whitespace-normal break-words">
                        {/* Giữ nguyên chữ gốc, chỉ bỏ in đậm */}
                        <div 
                          className="font-semibold text-[13px] text-gray-700 line-clamp-2 leading-relaxed tracking-tight" 
                          title={item.Title}
                        >
                          {item.Title || '-'}
                        </div>
                      </td>

                      <td className="py-3 px-4">
                        <div className="flex flex-col gap-1.5 text-[12px]">
                          <div className="flex items-center text-gray-800">
                            <span className="w-9 text-[10px] uppercase text-green-600 font-bold tracking-wider">Từ:</span> 
                            <span className="font-semibold">{formatDateTime(item.Start_time)}</span>
                          </div>
                          <div className="flex items-center text-gray-800">
                            <span className="w-9 text-[10px] uppercase text-red-600 font-bold tracking-wider">Đến:</span> 
                            <span className="font-semibold">{formatDateTime(item.End_time)}</span>
                          </div>
                        </div>
                      </td>

                      <td className="py-3 px-2 text-center">
                        <span className={`inline-flex items-center justify-center border font-bold px-2 py-0.5 rounded text-xs min-w-[24px] ${priorityColorClass}`}>
                          {priorityVal}
                        </span>
                      </td>
                      
                      <td className="py-3 px-2 truncate text-center">{renderStatusEvent(item.Status_event)}</td>

                      <td className="py-3 px-2 text-center">
                        <div className="flex flex-wrap items-center justify-center gap-1.5">
                          {can('ticket.view') && (
                            <Link
                              to={`/event/registrations/${item.Event_id}`}
                              className="inline-flex items-center justify-center gap-1.5 px-3 py-1.5 border border-gray-300 text-gray-700 bg-white hover:bg-[#1e3a8a] hover:text-white hover:border-[#1e3a8a] rounded-md text-[11px] font-bold transition-colors shadow-sm whitespace-nowrap"
                            >
                              <i className="ph ph-users-three text-sm"></i> Quản lý check-in
                            </Link>
                          )}
                          {can('ticket.edit', 'ticket.pay') && (
                            <Link
                              to={`/event/guests/${item.Event_id}`}
                              className="inline-flex items-center justify-center gap-1.5 px-3 py-1.5 border border-green-700 text-green-700 bg-white hover:bg-green-700 hover:text-white rounded-md text-[11px] font-bold transition-colors shadow-sm whitespace-nowrap"
                            >
                              <i className="ph ph-address-book text-sm"></i> Danh sách đăng ký
                            </Link>
                          )}
                        </div>
                      </td>

                      <td className="py-3 px-2 text-center">
                        {can('event.edit') && (
                          <Link 
                            to={`/event/${item.id}`} 
                            className="inline-flex items-center justify-center gap-1.5 px-3 py-1.5 border border-[#1e3a8a] text-[#1e3a8a] bg-white hover:bg-[#1e3a8a] hover:text-white rounded-md text-[11px] font-bold transition-colors shadow-sm whitespace-nowrap"
                          >
                            <i className="ph ph-gear text-sm"></i> Xem chi tiết
                          </Link>
                        )}
                      </td>
                    </tr>
                  );
                })
              ) : (
                <tr>
                  <td colSpan="7" className="p-10 text-center text-gray-500 bg-white">
                    {error ? (
                      <span className="text-red-500"><i className="ph ph-warning-circle text-xl mr-2 mb-1 align-middle"></i>{error}</span>
                    ) : (
                      <div className="flex flex-col items-center justify-center">
                        <i className="ph ph-calendar-check text-4xl mb-2 text-gray-300"></i>
                        <p>Không tìm thấy sự kiện nào phù hợp.</p>
                      </div>
                    )}
                  </td>
                </tr>
              )}
            </tbody>
          </table>
        </div>

        {(searchTerm || sortConfig.direction) && (
          <div className="mt-4 text-sm text-gray-600 bg-blue-50/50 p-3 rounded-md border border-blue-100 flex items-center gap-2 animate-fade-in">
            <i className="ph ph-info text-blue-500 text-lg"></i>
            Đang áp dụng bộ lọc cục bộ trên <b>{totalLoadedItemsCount}</b> dữ liệu sự kiện đã tải. Tìm thấy <b>{displayEventList.length}</b> kết quả.
          </div>
        )}

        {(!searchTerm && !sortConfig.direction) && (
          <div className="mt-4 flex flex-col sm:flex-row items-center justify-between pt-2 px-2 gap-4">
            <p className="text-sm font-medium text-gray-500 m-0">
              Hiển thị <span className="text-gray-900">{pageSize}</span> kết quả/trang
            </p>
            <div className="flex items-center gap-3">
              <button 
                onClick={handlePrevPage}
                disabled={currentPage === 1 || loading}
                className="w-8 h-8 flex items-center justify-center rounded border border-gray-300 text-gray-600 hover:bg-gray-50 hover:text-[#1e3a8a] hover:border-gray-400 disabled:opacity-40 disabled:hover:bg-transparent disabled:hover:border-gray-300 disabled:hover:text-gray-600 transition shadow-sm"
              >
                <i className="ph ph-caret-left font-bold text-base"></i>
              </button>
              
              <div className="flex items-center gap-2 text-sm font-bold text-[#1e3a8a]">
                Trang
                <input 
                  type="number"
                  min="1"
                  value={inputPage}
                  onChange={handlePageInput}
                  onBlur={handlePageSubmit}
                  onKeyDown={handlePageSubmit}
                  className="w-12 text-center border border-gray-300 rounded px-1 py-1 focus:outline-none focus:border-[#1e3a8a] focus:ring-1 focus:ring-blue-100 text-gray-900 [appearance:textfield] [&::-webkit-outer-spin-button]:appearance-none [&::-webkit-inner-spin-button]:appearance-none"
                />
              </div>
              
              <button 
                onClick={handleNextPage}
                disabled={isNextDisabled}
                className="w-8 h-8 flex items-center justify-center rounded border border-gray-300 text-gray-600 hover:bg-gray-50 hover:text-[#1e3a8a] hover:border-gray-400 disabled:opacity-40 disabled:hover:bg-transparent disabled:hover:border-gray-300 disabled:hover:text-gray-600 transition shadow-sm"
              >
                <i className="ph ph-caret-right font-bold text-base"></i>
              </button>
            </div>
          </div>
        )}
      </div>

      {showEmptyAlert && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/40 backdrop-blur-sm animate-fade-in px-4">
          <div className="bg-white rounded-xl shadow-2xl border border-gray-200 p-6 w-full max-w-sm text-center transform transition-all scale-100">
            <div className="w-14 h-14 bg-red-50 rounded-full flex items-center justify-center mx-auto mb-4 border border-red-100">
              <i className="ph ph-warning-circle text-3xl text-red-600"></i>
            </div>
            <h3 className="text-lg font-bold text-gray-900 mb-2">Đã tải hết dữ liệu!</h3>
            <p className="text-sm text-gray-600 mb-6 leading-relaxed">
              Trang yêu cầu không chứa dữ liệu sự kiện nào. Hệ thống đã đưa bạn trở về trang gần nhất lưu trong bộ nhớ đệm.
            </p>
            <button 
              onClick={() => setShowEmptyAlert(false)}
              className="w-full bg-[#1e3a8a] hover:bg-[#172554] text-white font-semibold py-2.5 rounded-lg transition-colors focus:ring-4 focus:ring-blue-100 outline-none"
            >
              Đã hiểu
            </button>
          </div>
        </div>
      )}
    </>
  );
}