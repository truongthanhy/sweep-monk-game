// Công cụ quản trị: đặt lại mật khẩu cho người chơi (khi họ quên mật khẩu)
//   node reset-password.js <username> <mật_khẩu_mới>   → đặt mật khẩu mới
//   node reset-password.js <username>                  → xóa mật khẩu; lần đăng nhập kế tiếp người chơi tự đặt mật khẩu mới
require('dotenv').config();
const { createClient } = require('@supabase/supabase-js');
const { hashPassword } = require('./password');

const SUPABASE_URL = (process.env.SUPABASE_URL || 'https://htniczhlsglanjntuyhc.supabase.co').trim();
const SUPABASE_KEY = (process.env.SUPABASE_SERVICE_ROLE_KEY || process.env.SUPABASE_ANON_KEY || '').trim();

async function main() {
  const [username, newPassword] = process.argv.slice(2);
  if (!username) {
    console.log('Cách dùng: node reset-password.js <username> [mật_khẩu_mới]');
    process.exit(1);
  }
  if (newPassword !== undefined && newPassword.length < 4) {
    console.error('❌ Mật khẩu phải có ít nhất 4 ký tự.');
    process.exit(1);
  }

  const supabase = createClient(SUPABASE_URL, SUPABASE_KEY, { auth: { persistSession: false } });
  const password_hash = newPassword === undefined ? null : await hashPassword(newPassword);

  const { data, error } = await supabase
    .from('users')
    .update({ password_hash })
    .ilike('username', username.replace(/[\\%_]/g, '\\$&'))
    .select('username');

  if (error) {
    console.error('❌ Lỗi:', error.message);
    process.exit(1);
  }
  if (!data || !data.length) {
    console.error(`❌ Không tìm thấy tài khoản "${username}".`);
    process.exit(1);
  }
  console.log(newPassword === undefined
    ? `✅ Đã xóa mật khẩu của "${data[0].username}". Lần đăng nhập tới, mật khẩu họ nhập sẽ thành mật khẩu mới.`
    : `✅ Đã đặt mật khẩu mới cho "${data[0].username}".`);
}

main();
