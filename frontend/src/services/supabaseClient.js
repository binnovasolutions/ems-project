import { createClient } from '@supabase/supabase-js';

// Đọc thông tin kết nối từ file .env (Cú pháp chuẩn của Vite)
const supabaseUrl = import.meta.env.VITE_SUPABASE_URL;
const supabaseAnonKey = import.meta.env.VITE_SUPABASE_ANON_KEY;

// Tạo và export client ra ngoài
export const supabase = createClient(supabaseUrl, supabaseAnonKey);