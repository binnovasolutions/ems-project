// src/database/supabaseClient.js
const { createClient } = require('@supabase/supabase-js');

// Khởi tạo client kết nối PostgreSQL thông qua Supabase
const supabase = createClient(process.env.SUPABASE_URL, process.env.SUPABASE_KEY);

module.exports = supabase;