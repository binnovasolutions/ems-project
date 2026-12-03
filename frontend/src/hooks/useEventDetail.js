// src/hooks/useEventDetail.js
import { useState, useEffect, useCallback } from 'react';
import { apiService } from '../services/api.service';
import { ENDPOINTS } from '../constants/api';

const GLOBAL_EVENT_CACHE = {};

export function useEventDetail(id) {
  const [event, setEvent] = useState(null);
  const [originalEvent, setOriginalEvent] = useState(null);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');

  const fetchEventData = useCallback(async (forceRefresh = false) => {
    if (!id) return;

    if (GLOBAL_EVENT_CACHE[id] && !forceRefresh) {
      if (GLOBAL_EVENT_CACHE[id] !== 'PENDING') {
        const cachedData = JSON.parse(JSON.stringify(GLOBAL_EVENT_CACHE[id]));
        setEvent(cachedData);
        setOriginalEvent(cachedData);
      }
      return;
    }

    GLOBAL_EVENT_CACHE[id] = 'PENDING';
    
    if (!forceRefresh) setLoading(true);
    setError('');

    try {
      const res = await apiService.get(`${ENDPOINTS.GET_EVENT_DETAIL}?id=${id}`);
      if (res?.success || res?.status === 'success') {
        const rawData = Array.isArray(res.data) ? res.data[0] : res.data;
        if (rawData && rawData.id) {
          const clonedData = JSON.parse(JSON.stringify(rawData));
          
          GLOBAL_EVENT_CACHE[id] = clonedData;
          setEvent(clonedData);
          setOriginalEvent(clonedData);
        } else {
          setError('Không tìm thấy dữ liệu sự kiện.');
          delete GLOBAL_EVENT_CACHE[id];
        }
      } else {
        setError(res?.error || 'Lỗi lấy dữ liệu');
        delete GLOBAL_EVENT_CACHE[id];
      }
    } catch (err) {
      setError('Không kết nối được máy chủ. Vui lòng thử lại.');
      delete GLOBAL_EVENT_CACHE[id];
    } finally {
      setLoading(false);
    }
  }, [id]);

  useEffect(() => {
    fetchEventData();
  }, [fetchEventData]);

  const clearCache = useCallback(() => {
    if (id) delete GLOBAL_EVENT_CACHE[id];
  }, [id]);

  return {
    event, setEvent,
    originalEvent, setOriginalEvent,
    loading, error,
    refresh: () => fetchEventData(true),
    clearCache
  };
}