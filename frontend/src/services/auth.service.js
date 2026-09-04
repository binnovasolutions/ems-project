import { ENDPOINTS } from '../constants/api';

export const authService = {
  async login(username, password) {
    try {
      const response = await fetch(ENDPOINTS.LOGIN, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
        },
        body: JSON.stringify({ username, password }),
      });

      const data = await response.json();
      return data;
      
    } catch (error) {
      console.error("Lỗi kết nối API:", error);
      return { 
        status: "failed", 
        message: "Không thể kết nối đến máy chủ" 
      };
    }
  }
};