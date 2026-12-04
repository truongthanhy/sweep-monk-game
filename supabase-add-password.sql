-- Chạy 1 lần trong Supabase → SQL Editor để thêm cột lưu mật khẩu (đã băm scrypt, không lưu mật khẩu gốc)
ALTER TABLE users ADD COLUMN IF NOT EXISTS password_hash TEXT DEFAULT NULL;
