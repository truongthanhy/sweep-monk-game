require('dotenv').config();
const express = require('express');
const http = require('http');
const { Server } = require('socket.io');
const path = require('path');
const fs = require('fs');
const { createClient } = require('@supabase/supabase-js');
const { hashPassword, verifyPassword } = require('./password');

const app = express();
const server = http.createServer(app);
const io = new Server(server, { cors: { origin: '*' } });

app.use(express.static(path.join(__dirname, 'public'), { maxAge: '1h' }));

const SUPABASE_URL = (process.env.SUPABASE_URL || 'https://htniczhlsglanjntuyhc.supabase.co').trim();
const SUPABASE_KEY = (process.env.SUPABASE_SERVICE_ROLE_KEY || process.env.SUPABASE_ANON_KEY || '').trim();

if (!SUPABASE_URL || !SUPABASE_KEY) {
  console.error('❌ Thiếu SUPABASE_URL hoặc SUPABASE_SERVICE_ROLE_KEY trong biến môi trường.');
  process.exit(1);
}

const supabase = createClient(SUPABASE_URL, SUPABASE_KEY, {
  auth: { persistSession: false, autoRefreshToken: false }
});

// ==================== 🎋 QUẺ HẰNG NGÀY ====================
// Mỗi người mỗi ngày có 1 quẻ cố định (tính theo username + ngày giờ VN): xem lại bao nhiêu lần cũng ra cùng quẻ,
// chỉ lần xem đầu tiên trong ngày được cộng phước đức. weight = độ dễ ra quẻ.
const DAILY_FORTUNES = [
  {
    level: 'Đại Cát', weight: 8, bonusMerit: 30,
    title: 'Quẻ Đại Cát — Vạn Sự Như Ý',
    poem: 'Mây tan trăng sáng giữa trời,\nThuyền xuôi gió thuận khắp nơi an lành.',
    blessing: 'Hôm nay là ngày rất tốt: việc lớn việc nhỏ đều suôn sẻ, quý nhân phù trợ. Mạnh dạn làm điều mình ấp ủ.'
  },
  {
    level: 'Thượng Cát', weight: 12, bonusMerit: 25,
    title: 'Quẻ Thượng Cát — Minh Tâm Kiến Tánh',
    poem: 'Một cành bồ đề xanh ngát,\nÁnh sáng trí tuệ soi tỏ mười phương.',
    blessing: 'Đầu óc minh mẫn, quyết định sáng suốt. Ngày tốt để học hỏi, bàn bạc và lên kế hoạch.'
  },
  {
    level: 'Thượng Cát', weight: 12, bonusMerit: 25,
    title: 'Quẻ Thượng Cát — Tài Lộc Gõ Cửa',
    poem: 'Nắng ấm trải vàng bậc cửa,\nTin vui gõ nhịp sớm mai.',
    blessing: 'Có tin vui về tiền bạc hoặc công việc. Tuy vậy đừng tham, biết đủ thì phúc mới bền.'
  },
  {
    level: 'Cát', weight: 16, bonusMerit: 20,
    title: 'Quẻ Cát — Phước Huệ Song Tu',
    poem: 'Tiếng chuông ngân vang sương sớm,\nHạt giống từ bi nảy mầm sum suê.',
    blessing: 'Ngày bình an, gia đạo hòa thuận. Giúp người hôm nay, mai sau ắt được người giúp.'
  },
  {
    level: 'Cát', weight: 16, bonusMerit: 20,
    title: 'Quẻ Cát — Hữu Duyên Tương Ngộ',
    poem: 'Bên hiên chùa gặp người quen,\nChén trà nghĩa cũ đượm thêm ân tình.',
    blessing: 'Dễ gặp bạn tốt, được người tin tưởng. Hợp để kết nối, trò chuyện, làm việc nhóm.'
  },
  {
    level: 'Trung Bình', weight: 14, bonusMerit: 15,
    title: 'Quẻ Bình — Vạn Sự Tùy Duyên',
    poem: 'Lá rụng sân thiền không vướng,\nNước chảy khe đá vẫn trong.',
    blessing: 'Ngày bình thường, không có gì lớn. Cứ làm tròn việc của mình, giữ tâm an là được.'
  },
  {
    level: 'Trung Bình', weight: 10, bonusMerit: 15,
    title: 'Quẻ Bình — Chậm Mà Chắc',
    poem: 'Rùa đi chậm vẫn tới đích,\nVội vàng chỉ khiến lỡ đường.',
    blessing: 'Việc gì cũng nên từ từ, kiểm tra kỹ trước khi làm. Đừng nóng vội mà hỏng việc.'
  },
  {
    level: 'Tiểu Hung', weight: 8, bonusMerit: 10,
    title: 'Quẻ Tiểu Hung — Giữ Miệng Giữ Tâm',
    poem: 'Gió lớn chớ giương buồm cao,\nLời nhiều dễ vướng lao xao thị phi.',
    blessing: 'Dễ có hiểu lầm, tranh cãi. Nói ít nghe nhiều, nhường nhịn một chút thì mọi chuyện qua mau.'
  },
  {
    level: 'Tiểu Hung', weight: 4, bonusMerit: 10,
    title: 'Quẻ Tiểu Hung — Tránh Xa Cờ Bạc',
    poem: 'Đỏ đen như nước trôi sông,\nBuông tay giữ của mới mong vững bền.',
    blessing: 'Hôm nay vận may cờ bạc kém — tránh PK cược lớn trong WC! Chăm quét lá sẽ an toàn hơn.'
  }
];
const LUCKY_COLORS = ['Đỏ', 'Vàng', 'Xanh lá', 'Xanh dương', 'Trắng', 'Tím', 'Cam', 'Hồng', 'Nâu', 'Đen', 'Bạc', 'Vàng kim'];
const GOOD_THINGS = ['Quét lá sân chùa', 'Khấn trước Tượng Phật', 'Gặp gỡ bạn bè', 'Bắt đầu việc mới', 'Học điều mới', 'Giúp đỡ người khác',
  'Dọn dẹp nhà cửa', 'Tập thể dục', 'Đọc sách', 'Ăn chay', 'Gọi điện cho gia đình', 'Ký kết, giao dịch', 'Đi chơi xa', 'Ngủ sớm'];
const BAD_THINGS = ['Cãi vã', 'PK cược lớn trong WC', 'Chi tiêu hoang phí', 'Thức khuya', 'Nóng giận', 'Hứa hẹn vội vàng',
  'Nói xấu người khác', 'Đi muộn', 'Ăn quá no', 'All in', 'Cho vay tiền', 'Quyết định vội'];

// Sinh số ngẫu nhiên cố định theo chuỗi (cùng username + ngày → cùng quẻ)
function seededRandom(seedText) {
  let h = 2166136261;
  for (let i = 0; i < seedText.length; i++) {
    h ^= seedText.charCodeAt(i);
    h = Math.imul(h, 16777619);
  }
  let a = h >>> 0;
  return () => {
    a = (a + 0x6D2B79F5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

function pickDistinct(list, count, rand) {
  const pool = [...list];
  const out = [];
  while (out.length < count && pool.length) out.push(pool.splice(Math.floor(rand() * pool.length), 1)[0]);
  return out;
}

function makeDailyFortune(username, dateKey) {
  const rand = seededRandom(`${String(username).toLowerCase()}|${dateKey}`);
  const total = DAILY_FORTUNES.reduce((s, f) => s + f.weight, 0);
  let r = rand() * total;
  let picked = DAILY_FORTUNES[0];
  for (const f of DAILY_FORTUNES) {
    r -= f.weight;
    if (r < 0) { picked = f; break; }
  }
  const good = pickDistinct(GOOD_THINGS, 2, rand);
  const bad = pickDistinct(BAD_THINGS.filter((b) => !good.includes(b)), 2, rand);
  return {
    level: picked.level,
    title: picked.title,
    poem: picked.poem,
    blessing: picked.blessing,
    bonusMerit: picked.bonusMerit,
    luckyColor: LUCKY_COLORS[Math.floor(rand() * LUCKY_COLORS.length)],
    luckyNumber: 1 + Math.floor(rand() * 99),
    good,
    bad
  };
}

// ==================== BẢN ĐỒ & CÔNG TRÌNH ====================
const WORLD = { minX: 150, maxX: 1050, minY: 340, maxY: 640 };

const FORTUNE_TREE = { x: 930, y: 390, radius: 75 };
// Tượng Phật trên bậc thềm chính điện
const BUDDHA_STATUE = { x: 775, y: 372, radius: 70 };
// Nhà vệ sinh góc trái dưới sân chùa
const TOILET = { x: 222, y: 585, radius: 70 };
// 🌼 Cây mai ngày Tết góc phải dưới sân chùa — hái lì xì mỗi ngày
const XMAS_TREE = { x: 990, y: 585, radius: 70 };

// Lì xì cây mai: mỗi người hái 1 lần MỖI NGÀY. weight = tỉ lệ (càng lớn càng dễ trúng)
const XMAS_GIFTS = [
  { label: 'Lì xì 500', add: 500, weight: 34 },
  { label: 'Lì xì 1.000', add: 1000, weight: 28 },
  { label: 'Lì xì 2.000', add: 2000, weight: 18 },
  { label: 'Lì xì 5.000', add: 5000, weight: 12 },
  { label: 'Lì xì 10.000', add: 10000, weight: 6 },
  { label: 'Lộc x2 Phước Đức', mult: 2, weight: 2 }
];
const XMAS_MULT_MIN_BONUS = 100;  // quà nhân (x2/x3/x5) cho tối thiểu +100 để người 0 điểm không bị trắng tay
const WEEKEND_SWEEP_MULT = 3;     // thứ 7 & chủ nhật: x3 điểm quét lá (trừ Sư Trụ Trì)
// 🏮 Cửa hàng skin (mua bằng phước đức, dùng vĩnh viễn)
const SHOP_SKINS = {
  ngoc: { type: 'skin', name: '💚 Ngọc Bích Quang', price: 500000 },
  kim: { type: 'skin', name: '✨ Hoàng Kim Hào Quang', price: 800000 },
  hong: { type: 'skin', name: '🌸 Hồng Liên Tiên Y', price: 1000000 },
  bang: { type: 'skin', name: '❄️ Băng Tuyết Thần Bào', price: 1500000 },
  hoa: { type: 'skin', name: '🔥 Hỏa Long Bào', price: 2000000 },
  loi: { type: 'skin', name: '⚡ Lôi Thần Giáp', price: 2500000 },
  thuy: { type: 'skin', name: '🌊 Thủy Nguyệt Bào', price: 3000000 },
  truc: { type: 'skin', name: '🎋 Trúc Lâm Thiền Y', price: 3500000 },
  tinh: { type: 'skin', name: '🌌 Tinh Tú Dạ Không', price: 5000000 },
  cauvong: { type: 'skin', name: '🌈 Thất Sắc Cầu Vồng', price: 8000000 },
  quy: { type: 'mount', name: '🐢 Kim Quy', price: 4000000 },
  lan: { type: 'mount', name: '🦁 Kỳ Lân', price: 6000000 },
  phung: { type: 'mount', name: '🦚 Phượng Hoàng', price: 8000000 },
  long: { type: 'mount', name: '🐉 Thần Long', price: 10000000 }
};
const BLESS_AMOUNT = 500;          // mỗi lần ban / trừ phước
const BLESS_RANGE = 90;            // khoảng cách tối đa tới người được ban / trừ
const BLESS_COOLDOWN_MS = 10000;   // thời gian hồi giữa 2 lần
const VN_OFFSET_MS = 7 * 3600 * 1000; // giờ Việt Nam (UTC+7), server Render chạy giờ UTC

// 🧧 Sư Trụ Trì cưỡi mây bay ngang, rải lì xì mỗi ngày lúc 12h00 và 18h00 (giờ VN) ± 5 phút (mùa Tết)
// Thử nghiệm: đặt biến môi trường SANTA_TEST=on để Trụ Trì bay qua mỗi 1 phút
const SANTA_TEST = String(process.env.SANTA_TEST || '').toLowerCase() === 'on';
const SANTA_HOURS_VN = [12, 18];    // giờ bay qua mỗi ngày
const SANTA_JITTER_MS = 5 * 60000;  // lệch ngẫu nhiên ± 5 phút
const SANTA_FLY_MS = 9000;          // thời gian bay ngang màn hình
const SANTA_GIFT_TTL = 90000;       // quà nằm trên sân tối đa 90 giây rồi biến mất
const SANTA_GIFT_MIN = 10000;
const SANTA_GIFT_MAX = 50000;
const SANTA_PICK_REACH = 70;        // khoảng cách nhặt quà (có bù trễ mạng)
const SCREEN_W = 1200;              // bề rộng canvas client (để tính lúc Trụ Trì bay qua)

// 🃏 Chiếu bài cạnh hồ sen — 3 Lá / Poker / Xì Dách, không giới hạn số người
const CARD_MAT = { x: 455, y: 500, radius: 75 };
const CARDS_START_DELAY = 3000;     // đủ người tối thiểu → 3 giây sau bắt đầu
const CARDS_BET_MS = 20000;         // thời gian đặt cược
const CARDS_PEEK_MS = 6000;         // (3 lá) xem bài của mình trước khi lật
const CARDS_TURN_MS = 20000;        // (poker / xì dách) thời gian mỗi lượt
const CARDS_RESULT_MS = 8000;       // hiển thị kết quả trước ván mới

const SWEEP_REACH = 90;          // dung sai khoảng cách khi quét (bù độ trễ mạng)
const SWEEP_MIN_INTERVAL = 60;   // ms giữa 2 lần quét của 1 người (chống spam)
const TOILET_CAPACITY = 2;        // tối đa 2 người trong nhà vệ sinh
const TOILET_MAX_STAY = 120000;   // ms — tự mời ra sau 2 phút (trừ khi đang PK)
const PK_RESPOND_MS = 20000;      // ms để đối thủ chấp nhận lời thách đấu
const PK_CHOOSE_MS = 15000;       // ms để chọn kéo/búa/bao
const PK_MIN_WAGER = 1;
const PK_COOLDOWN_MS = 3000;      // chống spam thách đấu
const MIN_PASSWORD_LEN = 4;
const LOGIN_MAX_FAILS = 5;        // sai mật khẩu 5 lần → khóa tạm
const LOGIN_LOCK_MS = 60000;
const PRAY_DURATION = 4000;      // ms hiệu ứng khấn
const PRAY_COOLDOWN = 60000;     // ms giữa 2 lần khấn được cộng công đức
const PRAY_MERIT = 5;

const MOVE_TICK_MS = 50;         // gửi vị trí theo lô 20 lần/giây
const WORLD_SYNC_THROTTLE_MS = 300;
const DB_FLUSH_MS = 2000;

const gameState = {
  players: {}
};

// Nhà vệ sinh: sid → timer tự mời ra
const toiletOccupants = new Map();
// Trận PK kéo búa bao hiện tại (chỉ 1 trận vì WC tối đa 2 người)
let pkMatch = null;
// Đếm số lần sai mật khẩu theo username
const loginFails = new Map();

// Cache top người dùng từ DB (bao gồm cả người offline) — làm mới định kỳ
let dbTopRows = [];
let currentAbbot = null;
const dirtyPlayers = new Set();
const movedPlayers = new Set();

// ==================== HÀM HỖ TRỢ SUPABASE ====================
async function getCurrentTrack() {
  const { data, error } = await supabase
    .from('settings')
    .select('value')
    .eq('key', 'current_track')
    .maybeSingle();

  if (error) {
    console.error('Lỗi đọc current_track:', error.message);
    return 'zen.mp3';
  }
  return data && data.value ? data.value : 'zen.mp3';
}

async function setCurrentTrack(track) {
  const { error } = await supabase
    .from('settings')
    .upsert({ key: 'current_track', value: track }, { onConflict: 'key' });

  if (error) {
    throw new Error(`Không lưu được bài nhạc: ${error.message}`);
  }
}

async function getUserByUsername(rawUsername) {
  const { data, error } = await supabase
    .from('users')
    .select('*')
    .ilike('username', String(rawUsername).replace(/[\\%_]/g, '\\$&')) // khớp chính xác, không phân biệt hoa/thường
    .limit(1);

  if (error) {
    throw new Error(`Lỗi truy vấn user: ${error.message}`);
  }
  return (data && data[0]) || null;
}

async function refreshDbTopRows() {
  const { data, error } = await supabase
    .from('users')
    .select('id, username, nickname, merit, sweeps')
    .order('merit', { ascending: false })
    .order('id', { ascending: true })
    .limit(30);

  if (error) {
    console.error('Lỗi tải bảng xếp hạng:', error.message);
    return;
  }
  dbTopRows = (data || []).map((r) => ({
    id: Number(r.id),
    username: r.username,
    nickname: r.nickname || '',
    merit: Number(r.merit) || 0,
    sweeps: Number(r.sweeps) || 0
  }));
}

async function getRecentChatMessages() {
  const { data, error } = await supabase
    .from('chat_messages')
    .select('username, display_name, rank_label, message, created_at, id')
    .order('id', { ascending: false })
    .limit(50);

  if (error) {
    console.error('Lỗi tải lịch sử chat:', error.message);
    return [];
  }

  return (data || []).reverse().map((row) => ({
    username: row.username,
    displayName: row.display_name,
    rankLabel: row.rank_label,
    message: row.message,
    time: Number(row.created_at)
  }));
}

function listAvailableTracks() {
  const publicDir = path.join(__dirname, 'public');
  const tracks = [];
  if (fs.existsSync(publicDir)) {
    const files = fs.readdirSync(publicDir);
    for (const f of files) {
      if (f.toLowerCase().endsWith('.mp3')) {
        tracks.push({ label: `🎵 ${f} (Trong máy chủ)`, value: f });
      }
    }
  }
  if (!tracks.some((t) => t.value === 'zen.mp3')) {
    tracks.unshift({ label: '🎵 zen.mp3 (Mặc định)', value: 'zen.mp3' });
  }
  return tracks;
}

// ==================== CẤP BẬC (TÍNH TRONG BỘ NHỚ) ====================
// Hạng 2 & 3 bảng xếp hạng (username thường → 2 | 3), cập nhật trong computeStandings
let currentPodium = new Map();

function getRankInfo(userRow, abbotUsername) {
  const uname = String(userRow.username).toLowerCase();
  const isAbbot = Boolean(abbotUsername && uname === abbotUsername);
  if (isAbbot) {
    return { isAbbot: true, rankKey: 'abbot', title: '👑 Sư Trụ Trì', outfit: 'abbot', pointsPerSweep: 25 };
  }
  const place = currentPodium.get(uname);
  if (place === 2) return { isAbbot: false, rankKey: 'rank2', title: '🥈 Thượng Tọa', outfit: 'rank2', pointsPerSweep: 15 };
  if (place === 3) return { isAbbot: false, rankKey: 'rank3', title: '🥉 Đại Đức', outfit: 'rank3', pointsPerSweep: 15 };
  if (Number(userRow.merit) >= 200) {
    return { isAbbot: false, rankKey: 'senior', title: '🧘‍♂️ Sư Thầy', outfit: 'saffron', pointsPerSweep: 15 };
  }
  return { isAbbot: false, rankKey: 'novice', title: '👶 Chú Tiểu', outfit: 'brown', pointsPerSweep: 10 };
}

function makeDisplayName(nickname, username) {
  return nickname ? `${nickname} (${username})` : username;
}

// Gộp cache DB + dữ liệu trực tuyến (luôn mới nhất) để tính bảng xếp hạng & Trụ Trì
function computeStandings() {
  const byName = new Map();
  for (const r of dbTopRows) byName.set(r.username.toLowerCase(), { ...r });
  for (const p of Object.values(gameState.players)) {
    byName.set(p.username.toLowerCase(), {
      id: p.dbId, username: p.username, nickname: p.nickname, merit: p.merit, sweeps: p.sweeps
    });
  }
  const all = [...byName.values()];

  // Trụ Trì: công đức cao nhất (hòa thì id nhỏ hơn), phải ≥ 500
  let top = null;
  for (const r of all) {
    if (!top || r.merit > top.merit || (r.merit === top.merit && r.id < top.id)) top = r;
  }
  const abbotUsername = top && top.merit >= 500 ? top.username.toLowerCase() : null;

  all.sort((a, b) => b.merit - a.merit || b.sweeps - a.sweeps || a.id - b.id);

  // Hạng 2 & 3: 2 người đứng sau Trụ Trì (cần ≥ 200 công đức)
  const rest = abbotUsername ? all.filter((r) => r.username.toLowerCase() !== abbotUsername) : all.slice(1);
  currentPodium = new Map();
  rest.slice(0, 2).forEach((r, i) => { if (r.merit >= 200) currentPodium.set(r.username.toLowerCase(), i + 2); });
  const leaderboard = all.slice(0, 15).map((r, idx) => {
    const rank = getRankInfo(r, abbotUsername);
    return {
      position: idx + 1,
      username: r.username,
      nickname: r.nickname || '',
      displayName: makeDisplayName(r.nickname, r.username),
      merit: r.merit,
      sweeps: r.sweeps,
      title: rank.title,
      isAbbot: rank.isAbbot
    };
  });

  return { abbotUsername, leaderboard };
}

function applyRank(p, abbotUsername) {
  const rank = getRankInfo(p, abbotUsername);
  p.title = rank.title;
  p.outfit = rank.outfit;
  p.isAbbot = rank.isAbbot;
  p.pointsPerSweep = rank.pointsPerSweep;
  p.displayName = makeDisplayName(p.nickname, p.username);
}

// Dữ liệu công khai của người chơi (không gửi mảng lá của người khác)
function publicPlayer(p) {
  return {
    id: p.id,
    username: p.username,
    nickname: p.nickname,
    displayName: p.displayName,
    title: p.title,
    outfit: p.outfit,
    isAbbot: p.isAbbot,
    skin: p.skin || null,
    mount: p.mount || null,
    merit: p.merit,
    sweeps: p.sweeps,
    x: p.x,
    y: p.y,
    facing: p.facing,
    inToilet: Boolean(p.inToilet),
    prayingUntil: p.prayingUntil || 0,
    prayWish: p.prayWish || ''
  };
}

function publicPlayers() {
  const out = {};
  for (const [sid, p] of Object.entries(gameState.players)) out[sid] = publicPlayer(p);
  return out;
}

// ==================== ĐỒNG BỘ THẾ GIỚI (CÓ GIỚI HẠN TẦN SUẤT) ====================
let worldSyncTimer = null;
let lastWorldSyncAt = 0;

function recomputeRanks() {
  const standings = computeStandings();
  for (const p of Object.values(gameState.players)) applyRank(p, standings.abbotUsername);

  if (standings.abbotUsername !== currentAbbot) {
    currentAbbot = standings.abbotUsername;
    if (currentAbbot) {
      const top = standings.leaderboard.find((r) => r.username.toLowerCase() === currentAbbot);
      io.emit('systemNotice', `🔔 Ngôi Sư Trụ Trì duy nhất đã thuộc về "${top ? top.displayName : currentAbbot}" với ${top ? top.merit : ''} công đức!`);
    }
  }
  return standings;
}

function broadcastWorldSyncNow() {
  worldSyncTimer = null;
  lastWorldSyncAt = Date.now();
  const standings = recomputeRanks();
  io.emit('worldSync', {
    abbotUsername: standings.abbotUsername,
    leaderboard: standings.leaderboard,
    players: publicPlayers(),
    toilet: toiletPayload()
  });
}

function scheduleWorldSync() {
  if (worldSyncTimer) return;
  const wait = Math.max(0, WORLD_SYNC_THROTTLE_MS - (Date.now() - lastWorldSyncAt));
  worldSyncTimer = setTimeout(broadcastWorldSyncNow, wait);
}

// ==================== GHI DB THEO LÔ ====================
async function flushPlayer(p) {
  const { error } = await supabase
    .from('users')
    .update({ merit: p.merit, sweeps: p.sweeps })
    .eq('id', p.dbId);
  if (error) {
    console.error(`Lỗi lưu công đức ${p.username}:`, error.message);
    return false;
  }
  return true;
}

let flushing = false;
async function flushDirtyPlayers() {
  if (flushing) return;
  flushing = true;
  try {
    const ids = [...dirtyPlayers];
    dirtyPlayers.clear();
    if (ids.length) {
      await Promise.all(ids.map(async (sid) => {
        const p = gameState.players[sid];
        if (p && !(await flushPlayer(p))) dirtyPlayers.add(sid);
      }));
      await refreshDbTopRows();
    }
  } catch (err) {
    console.error('Lỗi flush DB:', err);
  } finally {
    flushing = false;
  }
}

setInterval(flushDirtyPlayers, DB_FLUSH_MS);

// Gửi vị trí theo lô: [id, x, y, facing(0=trái,1=phải)]
setInterval(() => {
  if (!movedPlayers.size) return;
  const batch = [];
  for (const sid of movedPlayers) {
    const p = gameState.players[sid];
    if (p) batch.push([sid, Math.round(p.x), Math.round(p.y), p.facing === 'left' ? 0 : 1]);
  }
  movedPlayers.clear();
  if (batch.length) io.volatile.emit('playersMoved', batch);
}, MOVE_TICK_MS);

// ==================== TIỆN ÍCH ====================
function createRandomLeaf() {
  let x, y;
  // Tránh rơi lá vào trong nhà vệ sinh / tượng Phật
  for (let i = 0; i < 10; i++) {
    x = 180 + Math.random() * 680;
    y = 350 + Math.random() * 280;
    if (Math.hypot(x - TOILET.x, y - TOILET.y) > 60 &&
        Math.hypot(x - BUDDHA_STATUE.x, y - BUDDHA_STATUE.y) > 50 &&
        Math.hypot(x - CARD_MAT.x, y - CARD_MAT.y) > 110) break; // không rơi lá lên chiếu bài
  }
  return {
    id: Math.random().toString(36).slice(2, 11),
    x,
    y,
    rotation: Math.random() * Math.PI * 2,
    scale: 0.8 + Math.random() * 0.4
  };
}

function toiletPayload() {
  return { occupants: [...toiletOccupants.keys()], capacity: TOILET_CAPACITY };
}

// Thời gian theo giờ Việt Nam: đọc bằng getUTC*()
function vnDate() {
  return new Date(Date.now() + VN_OFFSET_MS);
}

// Ngày hôm nay theo giờ VN, dạng "YYYY-MM-DD"
function vnDateKey() {
  return vnDate().toISOString().slice(0, 10);
}

function isWeekendVN() {
  const day = vnDate().getUTCDay();
  return day === 0 || day === 6;
}

// Mùa Tết: tháng 12, 1, 2 (giờ VN). Có thể ép bật/tắt bằng biến môi trường XMAS_EVENT=on|off
function isXmasSeason() {
  const flag = String(process.env.XMAS_EVENT || '').toLowerCase();
  if (flag === 'on') return true;
  if (flag === 'off') return false;
  return [11, 0, 1].includes(vnDate().getUTCMonth());
}

// Mã ngày VN dạng YYYYMMDD — lưu vào cột last_xmas_gift_year để hái lì xì mỗi ngày 1 lần
function vnDayKey() {
  const d = vnDate();
  return d.getUTCFullYear() * 10000 + (d.getUTCMonth() + 1) * 100 + d.getUTCDate();
}

function sweepMultiplier(p) {
  return !p.isAbbot && isWeekendVN() ? WEEKEND_SWEEP_MULT : 1;
}

function pickXmasGift() {
  const total = XMAS_GIFTS.reduce((s, g) => s + g.weight, 0);
  let r = Math.random() * total;
  for (const g of XMAS_GIFTS) {
    r -= g.weight;
    if (r < 0) return g;
  }
  return XMAS_GIFTS[0];
}

// ==================== 🧧 TRỤ TRÌ RẢI LÌ XÌ ====================
let santaFlight = null;            // { startAt, dir }
const santaGifts = new Map();      // id → { id, x, y, value, dropAt, expireAt, timer }

// Gửi thời gian tương đối (ms) để client không bị lệch đồng hồ
function santaPayload() {
  const now = Date.now();
  const flight = santaFlight && now < santaFlight.startAt + SANTA_FLY_MS
    ? { dir: santaFlight.dir, elapsedMs: now - santaFlight.startAt, durationMs: SANTA_FLY_MS }
    : null;
  const gifts = [...santaGifts.values()].map((g) => ({
    id: g.id, x: g.x, y: g.y, value: g.value,
    dropInMs: Math.max(0, g.dropAt - now),
    expireInMs: Math.max(0, g.expireAt - now)
  }));
  return { flight, gifts };
}

let lastSantaSlot = null; // khung giờ đã bay (vd "2026-12-08T12") — tránh bay 2 lần trong 1 khung

// Tìm khung giờ kế tiếp (12h / 18h giờ VN) chưa bay, cộng lệch ngẫu nhiên ± 5 phút
function scheduleSanta() {
  if (SANTA_TEST) {
    setTimeout(() => runSantaFlyby(null), 60000);
    return;
  }
  const now = Date.now();
  const vn = new Date(now + VN_OFFSET_MS);
  const vnMidnight = Date.UTC(vn.getUTCFullYear(), vn.getUTCMonth(), vn.getUTCDate()) - VN_OFFSET_MS;

  for (let day = 0; day <= 2; day++) {
    for (const hour of SANTA_HOURS_VN) {
      const base = vnMidnight + day * 86400000 + hour * 3600000;
      const slot = `${new Date(base + VN_OFFSET_MS).toISOString().slice(0, 10)}T${hour}`;
      if (slot === lastSantaSlot || base + SANTA_JITTER_MS <= now) continue; // đã bay hoặc đã qua khung
      const target = Math.max(now + 1000, base + (Math.random() * 2 - 1) * SANTA_JITTER_MS);
      console.log(`🧧 Trụ Trì sẽ bay qua lúc ${new Date(target + VN_OFFSET_MS).toISOString().slice(0, 16).replace('T', ' ')} (giờ VN)`);
      setTimeout(() => runSantaFlyby(slot), target - now);
      return;
    }
  }
}

function runSantaFlyby(slot) {
  if (slot) lastSantaSlot = slot;
  scheduleSanta();
  if (!isXmasSeason() || !Object.keys(gameState.players).length) return;

  const now = Date.now();
  const dir = Math.random() < 0.5 ? 1 : -1; // 1: trái → phải, -1: phải → trái
  santaFlight = { startAt: now, dir };

  const count = 2 + Math.floor(Math.random() * 2); // 2 hoặc 3 món
  for (let i = 0; i < count; i++) {
    const x = WORLD.minX + 40 + Math.random() * (WORLD.maxX - WORLD.minX - 80);
    const y = WORLD.minY + 30 + Math.random() * (WORLD.maxY - WORLD.minY - 50);
    // Trụ Trì bay từ -200 → SCREEN_W+200; lì xì rơi đúng lúc bay ngang vị trí x
    const progress = dir === 1 ? (x + 200) / (SCREEN_W + 400) : (SCREEN_W + 200 - x) / (SCREEN_W + 400);
    const dropAt = now + progress * SANTA_FLY_MS;
    const value = Math.round((SANTA_GIFT_MIN + Math.random() * (SANTA_GIFT_MAX - SANTA_GIFT_MIN)) / 1000) * 1000;
    const id = Math.random().toString(36).slice(2, 10);
    const gift = { id, x: Math.round(x), y: Math.round(y), value, dropAt, expireAt: dropAt + SANTA_GIFT_TTL };
    gift.timer = setTimeout(() => {
      if (santaGifts.delete(id)) io.emit('santaGiftGone', id);
    }, gift.expireAt - now);
    santaGifts.set(id, gift);
  }

  io.emit('santaFlyby', santaPayload());
  io.emit('systemNotice', `🧧 Sư Trụ Trì cưỡi mây bay ngang chùa, rải xuống ${count} bao lì xì (10.000–50.000 phước đức)! Nhanh chân nhặt nào! 🌼`);
}

// ==================== 🃏 CHIẾU BÀI: 3 LÁ · XÌ DÁCH · POKER ====================
// Lá bài: { r: 1..13 (A..K), s: 0..3 (♣ < ♠ < ♥ < ♦) }
// Không giới hạn số người ngồi chiếu. Ghế được xếp vòng quanh chiếu theo số người.
//
// 🎴 3 LÁ (tối thiểu 2 người): tổng điểm lấy hàng đơn vị (A=1, 2–9 theo số, 10/J/Q/K = 0).
//   "Ba Tiên" (3 lá J/Q/K) lớn nhất. Bằng điểm → so lá cao nhất: chất ♦ > ♥ > ♠ > ♣, cùng chất A > K > ... > 2.
//   Người đặt đầu tiên chọn mức cược, mọi người theo ngang nhau. Bài cao nhất ăn hết pot.
// ♠️ POKER Texas Hold'em (tối thiểu 2 người): người đầu tiên chọn mức "vào bàn" (ante), mọi người theo ngang.
//   Mỗi người 2 lá tẩy + 5 lá chung. 4 vòng cược (trước flop, flop, turn, river): Bỏ bài / Xem / Theo / Tố / All in.
//   Có chia pot phụ (side pot) khi có người All in. Bộ 5 lá mạnh nhất trong 7 lá thắng.
// 🂡 XÌ DÁCH (chơi được 1 người, đấu với Nhà Cái): mỗi người tự đặt cược riêng.
//   A tính 1, 10 hoặc 11. Xì Bàng (2 lá A) > Xì Dách (A + 10/J/Q/K) > Ngũ Linh (5 lá ≤ 21) > điểm thường.
//   Dưới 16 điểm ("non") bắt buộc rút thêm. Quá 21 là "quắc" (quắc cùng Nhà Cái thì hòa).
//   Thắng thường ăn 1 lần cược; thắng bằng Xì Bàng / Xì Dách / Ngũ Linh ăn 2 lần. Nhà Cái rút tới khi ≥ 17.
const CARD_MODES = {
  '3la': { name: 'Bài 3 Lá', min: 2 },
  poker: { name: 'Poker', min: 2 },
  xidach: { name: 'Xì Dách', min: 1 }
};

const cardTable = {
  mode: '3la',
  seats: [],                       // socket id theo thứ tự ghế (không giới hạn)
  phase: 'waiting',                // waiting | starting | betting | peek (3 lá) | playing (poker/xì dách) | result
  deadline: 0,
  timer: null,
  round: null
};

const RANK_TXT = { 1: 'A', 11: 'J', 12: 'Q', 13: 'K' };

// Nhiều người chơi → gộp nhiều bộ bài cho đủ lá
function shuffledDeck(decks = 1) {
  const deck = [];
  for (let d = 0; d < decks; d++) for (let s = 0; s < 4; s++) for (let r = 1; r <= 13; r++) deck.push({ r, s });
  for (let i = deck.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1));
    [deck[i], deck[j]] = [deck[j], deck[i]];
  }
  return deck;
}

// ---------- Vị trí ghế: vòng trong 8 ghế, mỗi vòng ngoài thêm 4 ghế ----------
function cardSeatPositions(n) {
  const out = [];
  let ring = 0;
  let placed = 0;
  while (placed < n) {
    const cap = 8 + ring * 4;
    const count = Math.min(cap, n - placed);
    const rx = 95 + ring * 48;
    const ry = 50 + ring * 30;
    for (let k = 0; k < count; k++) {
      const a = -Math.PI / 2 + (2 * Math.PI * k) / count + ring * 0.2;
      out.push({
        x: Math.round(Math.max(WORLD.minX + 10, Math.min(WORLD.maxX - 10, CARD_MAT.x + Math.cos(a) * rx))),
        y: Math.round(Math.max(CARD_MAT.y - 46, Math.min(WORLD.maxY - 6, CARD_MAT.y + Math.sin(a) * ry)))
      });
    }
    placed += count;
    ring++;
  }
  return out;
}

function cardsRelayoutSeats() {
  const pos = cardSeatPositions(cardTable.seats.length);
  cardTable.seats.forEach((sid, i) => {
    const p = gameState.players[sid];
    if (!p) return;
    p.seat = i;
    p.x = pos[i].x;
    p.y = pos[i].y;
    p.facing = pos[i].x > CARD_MAT.x ? 'left' : 'right';
    movedPlayers.add(sid);
  });
}

function seatedCount() {
  return cardTable.seats.length;
}

function cardsMinPlayers() {
  return CARD_MODES[cardTable.mode].min;
}

// ---------- 3 LÁ ----------
function cardPoints(hand) {
  return hand.reduce((s, c) => s + (c.r >= 10 ? 0 : c.r), 0) % 10;
}

function cardTopKey(c) {
  return c.s * 20 + (c.r === 1 ? 14 : c.r);
}

function evaluateHand(hand) {
  const baTien = hand.every((c) => c.r >= 11);
  const points = cardPoints(hand);
  return { baTien, points, top: Math.max(...hand.map(cardTopKey)), name: baTien ? '👑 BA TIÊN' : `${points} nút` };
}

function compareHands(a, b) {
  if (a.baTien !== b.baTien) return a.baTien ? 1 : -1;
  if (a.points !== b.points) return a.points - b.points;
  return a.top - b.top;
}

// ---------- POKER: đánh giá bộ 5 lá mạnh nhất trong 7 lá ----------
const POKER_NAMES = ['Mậu Thầu', 'Một Đôi', 'Thú (Hai Đôi)', 'Sám Cô', 'Sảnh', 'Thùng', 'Cù Lũ', 'Tứ Quý', 'Thùng Phá Sảnh'];

function pokerRank5(cards) {
  const vals = cards.map((c) => (c.r === 1 ? 14 : c.r)).sort((a, b) => b - a);
  const flush = cards.every((c) => c.s === cards[0].s);
  const uniq = [...new Set(vals)];
  let straightHigh = 0;
  if (uniq.length === 5) {
    if (vals[0] - vals[4] === 4) straightHigh = vals[0];
    else if (vals[0] === 14 && vals[1] === 5) straightHigh = 5; // A-2-3-4-5
  }
  const counts = {};
  for (const v of vals) counts[v] = (counts[v] || 0) + 1;
  const groups = Object.entries(counts)
    .map(([v, c]) => [c, Number(v)])
    .sort((a, b) => b[0] - a[0] || b[1] - a[1]);
  const byGroup = groups.map((g) => g[1]);

  if (straightHigh && flush) return [8, straightHigh];
  if (groups[0][0] >= 4) return [7, ...byGroup];
  if (groups[0][0] === 3 && groups[1] && groups[1][0] === 2) return [6, ...byGroup];
  if (flush) return [5, ...vals];
  if (straightHigh) return [4, straightHigh];
  if (groups[0][0] === 3) return [3, ...byGroup];
  if (groups[0][0] === 2 && groups[1][0] === 2) return [2, ...byGroup];
  if (groups[0][0] === 2) return [1, ...byGroup];
  return [0, ...vals];
}

function cmpRank(a, b) {
  for (let i = 0; i < Math.max(a.length, b.length); i++) {
    const d = (a[i] || 0) - (b[i] || 0);
    if (d) return d;
  }
  return 0;
}

function pokerBest(cards) {
  let best = null;
  const n = cards.length;
  for (let a = 0; a < n; a++) for (let b = a + 1; b < n; b++) for (let c = b + 1; c < n; c++)
    for (let d = c + 1; d < n; d++) for (let e = d + 1; e < n; e++) {
      const combo = [cards[a], cards[b], cards[c], cards[d], cards[e]];
      const rank = pokerRank5(combo);
      if (!best || cmpRank(rank, best.rank) > 0) best = { rank, cards: combo };
    }
  let name = POKER_NAMES[best.rank[0]];
  if (best.rank[0] === 8 && best.rank[1] === 14) name = '👑 Thùng Phá Sảnh Lớn';
  return { rank: best.rank, best: best.cards, name };
}

// ---------- XÌ DÁCH ----------
function xidachValue(hand) {
  let base = 0;
  let aces = 0;
  for (const c of hand) {
    if (c.r === 1) aces++;
    else base += Math.min(c.r, 10);
  }
  // Mỗi lá A được tính 1, 10 hoặc 11 → chọn tổng tốt nhất ≤ 21
  let best = -1;
  let min = Infinity;
  const walk = (i, sum) => {
    if (i === aces) {
      if (sum <= 21 && sum > best) best = sum;
      if (sum < min) min = sum;
      return;
    }
    for (const v of [1, 10, 11]) walk(i + 1, sum + v);
  };
  walk(0, base);
  return best >= 0 ? best : min;
}

// tier: 5 Xì Bàng · 4 Xì Dách · 3 Ngũ Linh · 2 Đủ tuổi (16–21) · 1 Non (< 16) · 0 Quắc (> 21)
function xidachEval(hand) {
  const points = xidachValue(hand);
  if (hand.length === 2 && hand.every((c) => c.r === 1)) return { tier: 5, points: 21, name: '🔥 Xì Bàng' };
  if (hand.length === 2 && hand.some((c) => c.r === 1) && hand.some((c) => c.r >= 10)) return { tier: 4, points: 21, name: '✨ Xì Dách' };
  if (points > 21) return { tier: 0, points, name: `Quắc (${points})` };
  if (hand.length >= 5) return { tier: 3, points, name: `🌟 Ngũ Linh (${points})` };
  if (points < 16) return { tier: 1, points, name: `Non (${points})` };
  return { tier: 2, points, name: `${points} điểm` };
}

// Kết quả của người chơi so với Nhà Cái: số lần cược được ăn (+) / thua (-1) / hòa (0)
function xidachOutcome(pe, de) {
  if (pe.tier === 0) return de.tier === 0 ? 0 : -1;
  if (pe.tier === 1) return de.tier === 0 ? 0 : -1;
  if (de.tier === 0) return pe.tier >= 3 ? 2 : 1;
  if (pe.tier !== de.tier) return pe.tier > de.tier ? (pe.tier >= 3 ? 2 : 1) : -1;
  if (pe.tier === 2 && pe.points !== de.points) return pe.points > de.points ? 1 : -1;
  return 0;
}

// ---------- Trạng thái gửi cho client ----------
function cardsPayload() {
  const t = cardTable;
  const r = t.round;
  const isResult = t.phase === 'result' && r;
  let hands = null;
  if (isResult) {
    hands = {};
    for (const sid of Object.keys(r.hands)) if (!r.hidden || !r.hidden.has(sid)) hands[sid] = r.hands[sid];
  }
  const base = {
    mode: t.mode,
    modeName: CARD_MODES[t.mode].name,
    minPlayers: cardsMinPlayers(),
    phase: t.phase,
    remainingMs: Math.max(0, t.deadline - Date.now()),
    seats: t.seats.map((sid) => ({ id: sid, name: pkName(sid) })),
    seatPos: cardSeatPositions(t.seats.length),
    stake: r ? r.stake : null,
    stakeAllIn: r ? r.stakeAllIn : false,
    bets: r ? r.bets : {},
    skipped: r ? [...r.skipped] : [],
    pot: r ? Object.values(r.bets).reduce((s, v) => s + v, 0) : 0,
    inHand: r && ['peek', 'playing', 'result'].includes(t.phase) ? Object.keys(r.hands) : [],
    hands,
    evals: isResult ? r.evals : null,
    results: isResult ? r.results : null,
    forfeited: r ? [...r.forfeited] : [],
    turn: r && t.phase === 'playing' ? r.turn : null
  };
  if (r && t.mode === 'poker') {
    base.poker = {
      board: r.board || [],
      street: r.street || null,
      currentBet: r.currentBet || 0,
      minRaise: r.minRaise || 0,
      streetBets: r.streetBet || {},
      folded: r.folded ? [...r.folded] : [],
      allIn: r.allIn ? [...r.allIn] : [],
      winners: isResult ? r.winners || [] : []
    };
  }
  if (r && t.mode === 'xidach') {
    const dealer = r.dealer || [];
    base.xidach = {
      dealer: isResult ? dealer : dealer.slice(0, 1),
      dealerCount: dealer.length,
      dealerEval: isResult && r.dealerEval ? r.dealerEval : null,
      counts: Object.fromEntries(Object.entries(r.hands).map(([sid, h]) => [sid, h.length])),
      stood: r.stood ? [...r.stood] : []
    };
  }
  return base;
}

function cardsBroadcast() {
  io.emit('cardsState', cardsPayload());
}

function cardsSetPhase(phase, ms, next) {
  clearTimeout(cardTable.timer);
  cardTable.phase = phase;
  cardTable.deadline = ms ? Date.now() + ms : 0;
  cardTable.timer = ms ? setTimeout(next, ms) : null;
  cardsBroadcast();
}

function cardsSendHand(sid) {
  const r = cardTable.round;
  if (r && r.hands[sid]) io.to(sid).emit('cardsMyHand', { roundId: r.id, hand: r.hands[sid] });
}

// Cộng phước đức cho người chơi (kể cả khi họ đã thoát: cộng vào phiên mới nếu đang online, không thì ghi DB)
function creditPlayer(sid, ref, amount) {
  if (!amount) return;
  const live = gameState.players[sid];
  if (live) { live.merit += amount; dirtyPlayers.add(sid); return; }
  const online = Object.entries(gameState.players).find(([, op]) => op.dbId === ref.dbId);
  if (online) { online[1].merit += amount; dirtyPlayers.add(online[0]); return; }
  ref.merit += amount;
  flushPlayer(ref).catch((err) => console.error('Lỗi lưu tiền bài:', err));
}

function cardsMaybeStart() {
  if (cardTable.phase !== 'waiting' || seatedCount() < cardsMinPlayers()) return;
  cardsSetPhase('starting', CARDS_START_DELAY, cardsStartBetting);
}

function cardsStartBetting() {
  if (seatedCount() < cardsMinPlayers()) { cardTable.round = null; cardsSetPhase('waiting', 0); return; }
  cardTable.round = {
    id: Math.random().toString(36).slice(2, 10),
    mode: cardTable.mode,
    stake: null, stakeAllIn: false, bets: {}, skipped: new Set(),
    hands: {}, evals: {}, forfeited: new Set(), refs: {}, results: null
  };
  cardsSetPhase('betting', CARDS_BET_MS, cardsDeal);
  const msg = {
    '3la': '🃏 Chiếu bài bên hồ sen bắt đầu ván BÀI 3 LÁ — người đặt đầu tiên chọn mức cược, mọi người theo ngang nhau!',
    poker: '♠️ Chiếu bài bên hồ sen bắt đầu ván POKER — người đầu tiên chọn mức vào bàn, sau đó tố thoải mái!',
    xidach: '🂡 Chiếu bài bên hồ sen bắt đầu ván XÌ DÁCH với Nhà Cái — mỗi người tự đặt cược!'
  }[cardTable.mode];
  io.emit('systemNotice', msg);
}

function cardsRefundAll() {
  const r = cardTable.round;
  if (!r) return;
  for (const [sid, amt] of Object.entries(r.bets)) creditPlayer(sid, r.refs[sid], amt);
  r.bets = {};
}

function cardsDeal() {
  const r = cardTable.round;
  const players = Object.keys(r.bets).filter((sid) => !r.forfeited.has(sid));
  const minBettors = r.mode === 'xidach' ? 1 : 2;
  if (players.length < minBettors) {
    cardsRefundAll();
    if (minBettors > 1 && players.length) io.emit('systemNotice', '🃏 Không đủ 2 người đặt cược — ván bài bị hủy, đã hoàn lại tiền cược.');
    cardTable.round = null;
    cardsAfterRound();
    return;
  }
  // Giữ thứ tự theo ghế
  r.order = cardTable.seats.filter((sid) => r.bets[sid] !== undefined);
  for (const sid of Object.keys(r.bets)) if (!r.order.includes(sid)) r.order.push(sid);
  const need = { '3la': 3 * r.order.length, poker: 2 * r.order.length + 5, xidach: 5 * r.order.length + 5 }[r.mode];
  r.deck = shuffledDeck(Math.max(1, Math.ceil(need / 52)));
  if (r.mode === 'poker') return pokerStart();
  if (r.mode === 'xidach') return xidachStart();

  for (const sid of r.order) {
    r.hands[sid] = [r.deck.pop(), r.deck.pop(), r.deck.pop()];
    r.evals[sid] = evaluateHand(r.hands[sid]);
    cardsSendHand(sid);
  }
  cardsSetPhase('peek', CARDS_PEEK_MS, cardsSettle);
}

function cardsSettle() {
  const r = cardTable.round;
  const sids = Object.keys(r.bets);
  const payout = {};
  for (const sid of sids) payout[sid] = 0;

  const pot = sids.reduce((s, sid) => s + r.bets[sid], 0);
  const contenders = sids.filter((sid) => !r.forfeited.has(sid));
  if (contenders.length) {
    const best = contenders.reduce((a, b) => (compareHands(r.evals[b], r.evals[a]) > 0 ? b : a));
    payout[best] = pot;
  } else {
    for (const sid of sids) payout[sid] = r.bets[sid];
  }
  cardsFinish(payout, (w, sid) => `🃏 Bài 3 Lá: ${w.name} thắng với ${r.evals[sid].name}, ăn ${w.net} phước đức!`);
}

// Trả thưởng + chuyển sang màn kết quả
function cardsFinish(payout, noticeFn) {
  const r = cardTable.round;
  clearTimeout(cardTable.timer);
  r.results = {};
  let bigWinner = null;
  for (const sid of Object.keys(r.bets)) {
    const pay = payout[sid] || 0;
    creditPlayer(sid, r.refs[sid], pay);
    const net = pay - r.bets[sid];
    r.results[sid] = { net, name: r.refs[sid].displayName || r.refs[sid].username };
    if (!bigWinner || net > r.results[bigWinner].net) bigWinner = sid;
  }
  scheduleWorldSync();
  const w = bigWinner && r.results[bigWinner];
  if (w && w.net > 0 && noticeFn) io.emit('systemNotice', noticeFn(w, bigWinner));
  cardsSetPhase('result', CARDS_RESULT_MS, () => {
    cardTable.round = null;
    cardsAfterRound();
  });
}

// Ai trên chiếu cũng đã đặt hoặc bỏ → chia bài ngay, không chờ hết giờ
function cardsCheckAllDecided() {
  const r = cardTable.round;
  if (!r || cardTable.phase !== 'betting') return;
  if (cardTable.seats.length && cardTable.seats.every((sid) => r.bets[sid] !== undefined || r.skipped.has(sid))) cardsDeal();
  else cardsBroadcast();
}

function cardsAfterRound() {
  cardTable.phase = 'waiting';
  if (seatedCount() >= cardsMinPlayers()) cardsStartBetting();
  else cardsSetPhase('waiting', 0);
}

// ---------- POKER ----------
function pokerStart() {
  const r = cardTable.round;
  r.board = [];
  r.folded = new Set();
  r.allIn = new Set();
  for (const sid of r.order) {
    r.hands[sid] = [r.deck.pop(), r.deck.pop()];
    cardsSendHand(sid);
    const p = gameState.players[sid];
    if (!p || p.merit <= 0) r.allIn.add(sid);
  }
  pokerNewStreet('preflop');
}

function pokerActive(sid) {
  const r = cardTable.round;
  return !r.folded.has(sid) && !r.allIn.has(sid);
}

function pokerNewStreet(street) {
  const r = cardTable.round;
  r.street = street;
  r.streetBet = {};
  for (const sid of r.order) r.streetBet[sid] = 0;
  r.currentBet = 0;
  r.minRaise = Math.max(1, r.stake);
  r.acted = new Set();
  if (street === 'flop') r.board.push(r.deck.pop(), r.deck.pop(), r.deck.pop());
  if (street === 'turn' || street === 'river') r.board.push(r.deck.pop());
  pokerAdvance(-1);
}

function pokerNeedsAct(sid) {
  const r = cardTable.round;
  return pokerActive(sid) && (!r.acted.has(sid) || r.streetBet[sid] < r.currentBet);
}

function pokerAdvance(fromIdx) {
  const r = cardTable.round;
  const live = r.order.filter((sid) => !r.folded.has(sid));
  if (live.length <= 1) return pokerShowdown();

  const n = r.order.length;
  for (let k = 1; k <= n; k++) {
    const sid = r.order[(fromIdx + k + n) % n];
    if (pokerNeedsAct(sid)) {
      r.turn = sid;
      cardsSetPhase('playing', CARDS_TURN_MS, () => pokerAutoAct(sid));
      return;
    }
  }
  // Hết vòng cược
  r.turn = null;
  const canBet = live.filter((sid) => !r.allIn.has(sid));
  if (r.street === 'river' || canBet.length <= 1) {
    while (r.board.length < 5) r.board.push(r.deck.pop());
    return pokerShowdown();
  }
  pokerNewStreet({ preflop: 'flop', flop: 'turn', turn: 'river' }[r.street]);
}

function pokerAutoAct(sid) {
  const r = cardTable.round;
  if (!r || r.turn !== sid) return;
  pokerApply(sid, { type: r.streetBet[sid] >= r.currentBet ? 'check' : 'fold' });
}

// Trả về chuỗi lỗi nếu hành động không hợp lệ
function pokerApply(sid, action) {
  const r = cardTable.round;
  const p = gameState.players[sid];
  const type = action && action.type;
  const merit = p ? p.merit : 0;
  const toCall = r.currentBet - r.streetBet[sid];
  let pay = 0;

  if (type === 'fold') {
    r.folded.add(sid);
  } else if (type === 'check') {
    if (toCall > 0) return `Phải theo ${toCall} hoặc bỏ bài.`;
  } else if (type === 'call') {
    if (toCall <= 0) return 'Không có gì để theo — hãy bấm Xem.';
    pay = Math.min(toCall, merit);
  } else if (type === 'raise' || type === 'allin') {
    let target;
    if (type === 'allin') {
      target = r.streetBet[sid] + merit;
      if (merit <= 0) return 'Bạn không còn phước đức.';
    } else {
      target = Math.floor(Number(action.amount));
      if (!Number.isFinite(target)) return 'Số tố không hợp lệ.';
      const minTarget = r.currentBet + r.minRaise;
      if (target < minTarget) return `Phải tố lên ít nhất ${minTarget}.`;
      if (target - r.streetBet[sid] > merit) return `Bạn chỉ có ${merit} phước đức — không đủ tố lên ${target}.`;
    }
    pay = target - r.streetBet[sid];
    if (target > r.currentBet) {
      const raiseBy = target - r.currentBet;
      if (raiseBy >= r.minRaise) r.minRaise = raiseBy;
      r.currentBet = target;
      r.acted = new Set(); // mở lại vòng cược cho người khác
    }
  } else {
    return 'Hành động không hợp lệ.';
  }

  if (pay > 0 && p) {
    p.merit -= pay;
    dirtyPlayers.add(sid);
    r.streetBet[sid] += pay;
    r.bets[sid] += pay;
    if (p.merit <= 0) r.allIn.add(sid);
  }
  r.acted.add(sid);
  if (type === 'allin' || (pay > 0 && r.allIn.has(sid))) {
    io.emit('systemNotice', `♠️🔥 ${pkName(sid)} ALL IN poker (tổng ${r.bets[sid]} phước đức)!`);
  }
  pokerAdvance(r.order.indexOf(sid));
  scheduleWorldSync();
  return null;
}

function pokerShowdown() {
  const r = cardTable.round;
  r.turn = null;
  const live = r.order.filter((sid) => !r.folded.has(sid));
  const payout = {};
  r.winners = [];
  r.hidden = new Set(r.order.filter((sid) => r.folded.has(sid)));

  if (live.length === 1) {
    // Mọi người khác bỏ bài → người còn lại ăn hết, không cần lật bài
    payout[live[0]] = Object.values(r.bets).reduce((s, v) => s + v, 0);
    r.winners = [live[0]];
    r.hidden.add(live[0]);
    r.evals[live[0]] = { name: 'Thắng (mọi người bỏ bài)' };
  } else {
    for (const sid of live) r.evals[sid] = pokerBest([...r.hands[sid], ...r.board]);
    // Chia pot chính + pot phụ theo mức góp của từng người
    const levels = [...new Set(Object.values(r.bets))].filter((v) => v > 0).sort((a, b) => a - b);
    let prev = 0;
    for (const lvl of levels) {
      let amount = 0;
      for (const sid of Object.keys(r.bets)) amount += Math.max(0, Math.min(r.bets[sid], lvl) - prev);
      let eligible = live.filter((sid) => r.bets[sid] >= lvl);
      if (!eligible.length) eligible = live;
      let best = [];
      for (const sid of eligible) {
        if (!best.length) { best = [sid]; continue; }
        const d = cmpRank(r.evals[sid].rank, r.evals[best[0]].rank);
        if (d > 0) best = [sid];
        else if (d === 0) best.push(sid);
      }
      const share = Math.floor(amount / best.length);
      best.forEach((sid, i) => {
        payout[sid] = (payout[sid] || 0) + share + (i === 0 ? amount - share * best.length : 0);
        if (!r.winners.includes(sid)) r.winners.push(sid);
      });
      prev = lvl;
    }
  }
  cardsFinish(payout, (w, sid) => `♠️ Poker: ${w.name} thắng với ${r.evals[sid].name}, ăn ${w.net} phước đức!`);
}

// ---------- XÌ DÁCH ----------
function xidachStart() {
  const r = cardTable.round;
  r.stood = new Set();
  r.dealer = [r.deck.pop(), r.deck.pop()];
  for (const sid of r.order) {
    r.hands[sid] = [r.deck.pop(), r.deck.pop()];
    cardsSendHand(sid);
    if (xidachEval(r.hands[sid]).tier >= 4) r.stood.add(sid); // Xì Bàng / Xì Dách tự dằn
  }
  const de = xidachEval(r.dealer);
  if (de.tier >= 4) {
    io.emit('systemNotice', `🂡 Nhà Cái có ${de.name}! Lật bài ngay.`);
    return xidachSettle();
  }
  xidachNextTurn(-1);
}

function xidachNextTurn(fromIdx) {
  const r = cardTable.round;
  for (let i = fromIdx + 1; i < r.order.length; i++) {
    const sid = r.order[i];
    if (!r.stood.has(sid) && !r.forfeited.has(sid)) {
      r.turn = sid;
      cardsSetPhase('playing', CARDS_TURN_MS, () => xidachAutoAct(sid));
      return;
    }
  }
  r.turn = null;
  xidachDealerPlay();
}

function xidachAutoAct(sid) {
  const r = cardTable.round;
  if (!r || r.turn !== sid) return;
  while (r.hands[sid].length < 5 && xidachValue(r.hands[sid]) < 16) r.hands[sid].push(r.deck.pop());
  cardsSendHand(sid);
  r.stood.add(sid);
  xidachNextTurn(r.order.indexOf(sid));
}

function xidachApply(sid, type) {
  const r = cardTable.round;
  const hand = r.hands[sid];
  if (type === 'hit') {
    hand.push(r.deck.pop());
    cardsSendHand(sid);
    const v = xidachValue(hand);
    if (v > 21 || hand.length >= 5 || v === 21) {
      r.stood.add(sid);
      xidachNextTurn(r.order.indexOf(sid));
      return null;
    }
    cardsSetPhase('playing', CARDS_TURN_MS, () => xidachAutoAct(sid)); // làm mới thời gian
    return null;
  }
  if (type === 'stand') {
    if (xidachValue(hand) < 16) return 'Chưa đủ tuổi (dưới 16 điểm) — phải rút thêm!';
    r.stood.add(sid);
    xidachNextTurn(r.order.indexOf(sid));
    return null;
  }
  return 'Hành động không hợp lệ.';
}

function xidachDealerPlay() {
  const r = cardTable.round;
  while (r.dealer.length < 5 && xidachValue(r.dealer) < 17) r.dealer.push(r.deck.pop());
  xidachSettle();
}

function xidachSettle() {
  const r = cardTable.round;
  r.turn = null;
  r.dealerEval = xidachEval(r.dealer);
  const payout = {};
  for (const sid of r.order) {
    const pe = xidachEval(r.hands[sid]);
    r.evals[sid] = pe;
    if (r.forfeited.has(sid)) { payout[sid] = 0; continue; }
    const out = xidachOutcome(pe, r.dealerEval);
    payout[sid] = out < 0 ? 0 : r.bets[sid] * (1 + out);
  }
  cardsFinish(payout, (w, sid) => `🂡 Xì Dách: ${w.name} thắng Nhà Cái với ${r.evals[sid].name}, ăn ${w.net} phước đức!`);
}

// ---------- Rời chiếu (đứng dậy / thoát game) ----------
// Đang giữa ván (đã chia bài, chưa bỏ bài) thì không được đứng dậy
function cardsInActiveHand(sid) {
  const r = cardTable.round;
  if (!r || r.hands[sid] === undefined || r.forfeited.has(sid)) return false;
  if (cardTable.phase === 'peek') return true;
  if (cardTable.phase !== 'playing') return false;
  if (r.mode === 'poker') return !r.folded.has(sid);
  return true;
}

function cardsLeaveSeat(sid) {
  const idx = cardTable.seats.indexOf(sid);
  if (idx === -1) return false;
  cardTable.seats.splice(idx, 1);
  const p = gameState.players[sid];
  if (p) p.seat = null;
  cardsRelayoutSeats();

  const r = cardTable.round;
  let advanced = false;
  if (r && r.bets[sid] !== undefined) {
    if (cardTable.phase === 'betting') {
      creditPlayer(sid, r.refs[sid], r.bets[sid]); // chưa chia bài → hoàn tiền
      delete r.bets[sid];
      if (!Object.keys(r.bets).length) { r.stake = null; r.stakeAllIn = false; }
    } else if (cardTable.phase === 'peek' || cardTable.phase === 'playing') {
      r.forfeited.add(sid); // đã chia bài mà bỏ chạy → mất cược
      if (cardTable.phase === 'playing') {
        if (r.mode === 'poker') {
          r.folded.add(sid);
          if (r.turn === sid) { pokerAdvance(r.order.indexOf(sid)); advanced = true; }
          else if (r.order.filter((s) => !r.folded.has(s)).length <= 1) { pokerShowdown(); advanced = true; }
        } else if (r.mode === 'xidach') {
          r.stood.add(sid);
          if (r.turn === sid) { xidachNextTurn(r.order.indexOf(sid)); advanced = true; }
        }
      }
    }
  }
  if (!advanced) {
    if (cardTable.phase === 'starting' && seatedCount() < cardsMinPlayers()) {
      cardsSetPhase('waiting', 0);
    } else if (cardTable.phase === 'betting') {
      if (!seatedCount()) { cardsRefundAll(); cardTable.round = null; cardsSetPhase('waiting', 0); }
      else cardsCheckAllDecided();
    } else {
      cardsBroadcast();
    }
  }
  scheduleWorldSync();
  return true;
}

function isNear(p, spot, extra = 0) {
  return Math.hypot(p.x - spot.x, p.y - spot.y) <= spot.radius + extra;
}

function armToiletKick(sid) {
  clearTimeout(toiletOccupants.get(sid));
  toiletOccupants.set(sid, setTimeout(() => {
    if (pkMatch && (pkMatch.a === sid || pkMatch.b === sid)) {
      armToiletKick(sid); // đang PK thì cho ở lại
      return;
    }
    leaveToilet(sid, '⏰ Bạn đã ở trong nhà vệ sinh quá lâu, mời ra ngoài cho người khác dùng nhé!');
  }, TOILET_MAX_STAY));
}

function leaveToilet(sid, message) {
  if (!toiletOccupants.has(sid)) return;
  clearTimeout(toiletOccupants.get(sid));
  toiletOccupants.delete(sid);
  if (pkMatch && (pkMatch.a === sid || pkMatch.b === sid)) pkPlayerLeft(sid);
  const p = gameState.players[sid];
  if (p) {
    p.inToilet = false;
    if (message) io.to(sid).emit('toiletDone', message);
  }
  io.emit('toiletState', toiletPayload());
  scheduleWorldSync();
}

// ==================== PK KÉO BÚA BAO TRONG NHÀ VỆ SINH ====================
const RPS_LABEL = { rock: '✊ Búa', paper: '✋ Bao', scissors: '✌️ Kéo' };
const RPS_BEATS = { rock: 'scissors', paper: 'rock', scissors: 'paper' };

function pkName(sid) {
  const p = gameState.players[sid];
  return p ? p.displayName : 'Người chơi đã thoát';
}

function pkEmitState() {
  const m = pkMatch;
  if (!m) return;
  const base = {
    matchId: m.id,
    state: m.state,
    challengerId: m.a,
    opponentId: m.b,
    challengerName: pkName(m.a),
    opponentName: pkName(m.b),
    wager: m.wager,
    remainingMs: Math.max(0, m.deadline - Date.now())
  };
  io.to(m.a).emit('pkState', { ...base, myChoice: m.choices[m.a] || null, opponentChosen: Boolean(m.choices[m.b]) });
  io.to(m.b).emit('pkState', { ...base, myChoice: m.choices[m.b] || null, opponentChosen: Boolean(m.choices[m.a]) });
}

function pkEnd(result) {
  const m = pkMatch;
  if (!m) return;
  clearTimeout(m.timer);
  pkMatch = null;
  const payload = {
    matchId: m.id,
    challengerId: m.a,
    opponentId: m.b,
    challengerName: pkName(m.a),
    opponentName: pkName(m.b),
    choices: { [m.a]: m.choices[m.a] || null, [m.b]: m.choices[m.b] || null },
    ...result
  };
  io.to(m.a).emit('pkEnded', payload);
  io.to(m.b).emit('pkEnded', payload);
}

// Chuyển phước đức từ người thua sang người thắng (không thể âm)
function pkTransfer(winnerId, loserId, wager) {
  const w = gameState.players[winnerId];
  const l = gameState.players[loserId];
  const amount = Math.max(0, Math.min(wager, l ? l.merit : 0));
  if (l) { l.merit -= amount; dirtyPlayers.add(loserId); }
  if (w) { w.merit += amount; dirtyPlayers.add(winnerId); }
  scheduleWorldSync();
  return amount;
}

function pkFinishWithWinner(winnerId, loserId, reason) {
  const m = pkMatch;
  const amount = pkTransfer(winnerId, loserId, m.wager);
  const winnerName = pkName(winnerId);
  const loserName = pkName(loserId);
  const extra = reason ? ` (${reason})` : '';
  io.emit('systemNotice', `⚔️🚽 PK trong nhà vệ sinh: ${winnerName} thắng ${loserName}${extra}, ăn ${amount} phước đức!`);
  pkEnd({ outcome: 'win', winnerId, loserId, amount, reason: reason || '' });
}

function pkResolve() {
  const m = pkMatch;
  const ca = m.choices[m.a];
  const cb = m.choices[m.b];
  if (ca === cb) {
    io.emit('systemNotice', `⚔️🚽 PK trong nhà vệ sinh: ${pkName(m.a)} và ${pkName(m.b)} cùng ra ${RPS_LABEL[ca]} — HÒA!`);
    pkEnd({ outcome: 'tie', winnerId: null, loserId: null, amount: 0, reason: '' });
    return;
  }
  if (RPS_BEATS[ca] === cb) pkFinishWithWinner(m.a, m.b, '');
  else pkFinishWithWinner(m.b, m.a, '');
}

function pkOnTimeout() {
  const m = pkMatch;
  if (!m) return;
  if (m.state === 'pending') {
    pkEnd({ outcome: 'cancel', amount: 0, reason: `${pkName(m.b)} không trả lời lời thách đấu.` });
    return;
  }
  const aChose = Boolean(m.choices[m.a]);
  const bChose = Boolean(m.choices[m.b]);
  if (aChose && !bChose) pkFinishWithWinner(m.a, m.b, `${pkName(m.b)} hết giờ không ra tay`);
  else if (bChose && !aChose) pkFinishWithWinner(m.b, m.a, `${pkName(m.a)} hết giờ không ra tay`);
  else pkEnd({ outcome: 'cancel', amount: 0, reason: 'Cả hai đều không ra tay, trận đấu bị hủy.' });
}

// Một người rời WC / thoát game giữa trận
function pkPlayerLeft(sid) {
  const m = pkMatch;
  if (!m) return;
  const other = m.a === sid ? m.b : m.a;
  if (m.state === 'choosing') {
    pkFinishWithWinner(other, sid, `${pkName(sid)} bỏ chạy giữa trận`);
  } else {
    pkEnd({ outcome: 'cancel', amount: 0, reason: `${pkName(sid)} đã rời nhà vệ sinh.` });
  }
}

function isAbbotSocket(p) {
  return Boolean(p && currentAbbot && String(p.username).toLowerCase() === currentAbbot);
}

// ==================== XỬ LÝ SOCKET.IO ====================
io.on('connection', (socket) => {
  let lastSweepAt = 0;

  socket.on('loginUser', async (data) => {
    try {
      if (gameState.players[socket.id]) return;
      const rawUsername = (data && data.username ? String(data.username) : '').trim();
      const password = data && typeof data.password === 'string' ? data.password : '';
      if (!rawUsername) {
        socket.emit('loginError', 'Vui lòng nhập tên tài khoản (username) đã tạo trên Supabase.');
        return;
      }
      if (!password) {
        socket.emit('loginError', 'Vui lòng nhập mật khẩu.');
        return;
      }

      const failKey = rawUsername.toLowerCase();
      const fail = loginFails.get(failKey);
      if (fail && fail.lockUntil > Date.now()) {
        const secs = Math.ceil((fail.lockUntil - Date.now()) / 1000);
        socket.emit('loginError', `Sai mật khẩu quá nhiều lần. Vui lòng thử lại sau ${secs} giây.`);
        return;
      }

      const dbUser = await getUserByUsername(rawUsername);
      if (!dbUser) {
        socket.emit('loginError', `Tài khoản "${rawUsername}" chưa tồn tại trên Supabase. Hãy tạo trước trên bảng users.`);
        return;
      }

      if (!Object.prototype.hasOwnProperty.call(dbUser, 'password_hash')) {
        socket.emit('loginError', 'Cơ sở dữ liệu chưa có cột password_hash. Quản trị viên cần chạy file supabase-add-password.sql trong Supabase SQL Editor.');
        return;
      }

      let passwordJustCreated = false;
      if (!dbUser.password_hash) {
        // Tài khoản cũ chưa có mật khẩu → mật khẩu nhập lần đầu sẽ trở thành mật khẩu của tài khoản
        if (password.length < MIN_PASSWORD_LEN) {
          socket.emit('loginError', `Tài khoản chưa có mật khẩu. Hãy nhập mật khẩu mới (ít nhất ${MIN_PASSWORD_LEN} ký tự) để tạo.`);
          return;
        }
        const newHash = await hashPassword(password);
        const { error: pwErr } = await supabase
          .from('users')
          .update({ password_hash: newHash })
          .eq('id', dbUser.id)
          .is('password_hash', null);
        if (pwErr) {
          socket.emit('loginError', `Không lưu được mật khẩu: ${pwErr.message}`);
          return;
        }
        passwordJustCreated = true;
      } else if (!(await verifyPassword(password, dbUser.password_hash))) {
        const f = loginFails.get(failKey) || { count: 0, lockUntil: 0 };
        f.count += 1;
        if (f.count >= LOGIN_MAX_FAILS) {
          f.count = 0;
          f.lockUntil = Date.now() + LOGIN_LOCK_MS;
        }
        loginFails.set(failKey, f);
        socket.emit('loginError', 'Sai mật khẩu.');
        return;
      }
      loginFails.delete(failKey);
      if (gameState.players[socket.id]) return;

      const alreadyOnline = Object.values(gameState.players).some(
        (p) => String(p.username).toLowerCase() === String(dbUser.username).toLowerCase()
      );
      if (alreadyOnline) {
        socket.emit('loginError', `Tài khoản "${dbUser.username}" đang trực tuyến. Mỗi tài khoản là duy nhất, không thể vào trùng.`);
        return;
      }

      const initialLeaves = [];
      for (let i = 0; i < 18; i++) initialLeaves.push(createRandomLeaf());

      const p = {
        id: socket.id,
        dbId: Number(dbUser.id),
        username: dbUser.username,
        nickname: dbUser.nickname || '',
        merit: Number(dbUser.merit) || 0,
        sweeps: Number(dbUser.sweeps) || 0,
        lastFortuneDate: dbUser.last_fortune_date ? String(dbUser.last_fortune_date).slice(0, 10) : null,
        fortuneBusy: false,
        lastXmasGiftYear: dbUser.last_xmas_gift_year != null ? Number(dbUser.last_xmas_gift_year) : null,
        xmasOpening: false,
        ownedSkins: String(dbUser.owned_skins || '').split(',').filter((k) => SHOP_SKINS[k]),
        skin: SHOP_SKINS[dbUser.skin] ? dbUser.skin : null,
        mount: SHOP_SKINS[dbUser.mount] ? dbUser.mount : null,
        x: 320 + Math.random() * 450,
        y: 430 + Math.random() * 170,
        facing: 'right',
        leaves: initialLeaves,
        inToilet: false,
        prayingUntil: 0,
        prayWish: '',
        lastPrayRewardAt: 0
      };
      gameState.players[socket.id] = p;

      const standings = recomputeRanks();

      const [currentTrack, chatMessages] = await Promise.all([
        getCurrentTrack(),
        getRecentChatMessages()
      ]);

      if (!gameState.players[socket.id]) return; // đã thoát trong lúc chờ

      socket.emit('loginSuccess', {
        playerId: socket.id,
        players: publicPlayers(),
        myLeaves: p.leaves,
        leaderboard: standings.leaderboard,
        abbotUsername: standings.abbotUsername,
        currentTrack,
        availableTracks: listAvailableTracks(),
        chatMessages,
        fortuneTree: FORTUNE_TREE,
        buddhaStatue: BUDDHA_STATUE,
        toilet: TOILET,
        toiletState: toiletPayload(),
        xmasTree: XMAS_TREE,
        shopSkins: SHOP_SKINS,
        ownedSkins: p.ownedSkins,
        xmasActive: isXmasSeason(),
        xmasOpened: p.lastXmasGiftYear === vnDayKey(),
        sweepMult: sweepMultiplier(p),
        santa: santaPayload(),
        cardMat: CARD_MAT,
        cardsState: cardsPayload(),
        passwordJustCreated
      });

      socket.broadcast.emit('playerJoined', publicPlayer(p));
      scheduleWorldSync();
    } catch (err) {
      console.error('Lỗi loginUser:', err);
      socket.emit('loginError', 'Không kết nối được tới Supabase. Kiểm tra SUPABASE_URL và SUPABASE_SERVICE_ROLE_KEY.');
    }
  });

  socket.on('playerMove', (pos) => {
    const p = gameState.players[socket.id];
    if (!p || p.inToilet || p.seat != null || !pos) return;
    const nx = Number(pos.x);
    const ny = Number(pos.y);
    if (!Number.isFinite(nx) || !Number.isFinite(ny)) return;
    p.facing = pos.facing === 'left' ? 'left' : (pos.facing === 'right' ? 'right' : p.facing);
    p.x = Math.max(WORLD.minX, Math.min(WORLD.maxX, nx));
    p.y = Math.max(WORLD.minY, Math.min(WORLD.maxY, ny));
    movedPlayers.add(socket.id);
  });

  // Quét lá: xử lý hoàn toàn trong bộ nhớ, ghi DB theo lô mỗi 2 giây
  socket.on('sweepLeaf', (leafId) => {
    const p = gameState.players[socket.id];
    if (!p || p.inToilet) return;

    const leafIndex = p.leaves.findIndex((l) => l.id === leafId);
    if (leafIndex === -1) return;

    const now = Date.now();
    const leaf = p.leaves[leafIndex];
    if (now - lastSweepAt < SWEEP_MIN_INTERVAL || Math.hypot(p.x - leaf.x, p.y - leaf.y) > SWEEP_REACH) {
      // Từ chối → trả lại danh sách lá để client khôi phục
      socket.emit('myLeavesUpdate', p.leaves);
      return;
    }
    lastSweepAt = now;

    const newLeaf = createRandomLeaf();
    p.leaves.splice(leafIndex, 1);
    p.leaves.push(newLeaf);

    const mult = sweepMultiplier(p); // cuối tuần x3 (trừ Sư Trụ Trì)
    const gained = (p.pointsPerSweep || 10) * mult;
    p.merit += gained;
    p.sweeps += 1;
    dirtyPlayers.add(socket.id);

    socket.emit('sweepResult', { removedId: leafId, newLeaf, merit: p.merit, sweeps: p.sweeps, gained, mult });
    scheduleWorldSync();
  });

  // 🎋 Xem quẻ hôm nay — mỗi ngày 1 quẻ cố định, lần xem đầu tiên trong ngày được cộng phước đức
  socket.on('drawDailyFortune', async () => {
    const p = gameState.players[socket.id];
    if (!p || p.fortuneBusy) return;
    try {
      if (!isNear(p, FORTUNE_TREE, 45)) {
        socket.emit('fortuneError', 'Hãy đi lại gần Cây Hái Quẻ để xem quẻ hôm nay!');
        return;
      }

      const dateKey = vnDateKey();
      const fortune = makeDailyFortune(p.username, dateKey);

      // Đã xem hôm nay → xem lại quẻ cũ, không cộng thêm
      if (p.lastFortuneDate === dateKey) {
        socket.emit('fortuneResult', { date: dateKey, fortune, bonus: 0, newMerit: p.merit, repeat: true });
        return;
      }

      p.fortuneBusy = true;
      const { error: fortuneErr } = await supabase
        .from('users')
        .update({ last_fortune_date: dateKey })
        .eq('id', p.dbId);
      p.fortuneBusy = false;

      if (fortuneErr) {
        console.error('Lỗi lưu quẻ hôm nay:', fortuneErr.message);
        socket.emit('fortuneError', 'Không lưu được quẻ (đã chạy file supabase-add-daily-fortune.sql chưa?).');
        return;
      }
      p.lastFortuneDate = dateKey;

      // Công đức cộng trong bộ nhớ, được ghi DB ở lần flush kế tiếp
      p.merit += fortune.bonusMerit;
      if (gameState.players[socket.id] !== p) {
        await flushPlayer(p); // vừa thoát trong lúc chờ DB → lưu luôn
        return;
      }
      dirtyPlayers.add(socket.id);

      socket.emit('fortuneResult', { date: dateKey, fortune, bonus: fortune.bonusMerit, newMerit: p.merit, repeat: false });
      io.emit('systemNotice', `🎋 Quẻ hôm nay của ${p.displayName}: "${fortune.title}" (+${fortune.bonusMerit} công đức)!`);
      scheduleWorldSync();
    } catch (err) {
      p.fortuneBusy = false;
      console.error('Lỗi drawDailyFortune:', err);
    }
  });

  // 🌼 Hái lì xì cây mai — mỗi người 1 lần mỗi ngày (lưu DB)
  socket.on('openXmasGift', async () => {
    const p = gameState.players[socket.id];
    if (!p || p.inToilet || p.xmasOpening) return;
    try {
      if (!isXmasSeason()) {
        socket.emit('actionError', '🌼 Cây mai chỉ có lì xì trong mùa Tết.');
        return;
      }
      if (!isNear(p, XMAS_TREE, 45)) {
        socket.emit('actionError', '🌼 Hãy đi lại gần Cây Mai để hái lì xì!');
        return;
      }
      const year = vnDayKey();
      if (p.lastXmasGiftYear === year) {
        socket.emit('actionError', '🧧 Hôm nay bạn đã hái lì xì rồi. Mai quay lại nhé!');
        return;
      }

      // Khóa trong DB trước rồi mới phát quà → không thể bốc 2 lần dù thoát ra vào lại
      p.xmasOpening = true;
      const { error } = await supabase
        .from('users')
        .update({ last_xmas_gift_year: year })
        .eq('id', p.dbId);
      p.xmasOpening = false;
      if (error) {
        console.error('Lỗi lưu lì xì:', error.message);
        socket.emit('actionError', 'Không lưu được lì xì (đã chạy file supabase-add-xmas.sql chưa?).');
        return;
      }
      p.lastXmasGiftYear = year;

      const gift = pickXmasGift();
      const bonus = gift.mult
        ? Math.max(p.merit * (gift.mult - 1), XMAS_MULT_MIN_BONUS)
        : gift.add;
      p.merit += bonus;

      if (gameState.players[socket.id] === p) {
        dirtyPlayers.add(socket.id);
      } else {
        await flushPlayer(p); // người chơi vừa thoát trong lúc chờ DB → lưu luôn
        return;
      }

      socket.emit('xmasGiftResult', { label: gift.label, bonus, newMerit: p.merit, year });
      io.emit('systemNotice', `🌼 ${p.displayName} vừa hái được "${gift.label}" trên cây mai (+${bonus} phước đức)! 🧧`);
      scheduleWorldSync();
    } catch (err) {
      p.xmasOpening = false;
      console.error('Lỗi openXmasGift:', err);
    }
  });

  // 🧧 Nhặt lì xì Trụ Trì rải xuống — ai đến trước được trước
  socket.on('pickSantaGift', (giftId) => {
    const p = gameState.players[socket.id];
    if (!p || p.inToilet) return;
    const g = santaGifts.get(String(giftId));
    if (!g) {
      socket.emit('santaGiftGone', String(giftId));
      return;
    }
    if (Date.now() < g.dropAt - 300 || Math.hypot(p.x - g.x, p.y - g.y) > SANTA_PICK_REACH) {
      socket.emit('santaPickFailed', g.id);
      return;
    }
    santaGifts.delete(g.id);
    clearTimeout(g.timer);
    p.merit += g.value;
    dirtyPlayers.add(socket.id);

    io.emit('santaGiftTaken', { id: g.id, by: socket.id, value: g.value });
    socket.emit('santaGiftResult', { value: g.value, newMerit: p.merit });
    io.emit('systemNotice', `🧧 ${p.displayName} đã nhặt được lì xì của Sư Trụ Trì: +${g.value} phước đức!`);
    scheduleWorldSync();
  });

  // 🃏 Ngồi vào / đứng dậy khỏi chiếu bài (bấm C để bật/tắt) — không giới hạn số người
  socket.on('cardsSit', () => {
    const p = gameState.players[socket.id];
    if (!p || p.inToilet) return;
    if (cardTable.seats.includes(socket.id)) {
      if (cardsInActiveHand(socket.id)) {
        socket.emit('actionError', '🃏 Bạn đang trong ván — phải chờ xong ván (hoặc bỏ bài) mới được đứng dậy (thoát giữa ván sẽ mất cược).');
        return;
      }
      cardsLeaveSeat(socket.id);
      socket.emit('actionError', '🃏 Bạn đã đứng dậy khỏi chiếu bài.');
      return;
    }
    if (!isNear(p, CARD_MAT, 40)) {
      socket.emit('actionError', '🃏 Hãy đi lại gần chiếu bài trước tượng Phật để ngồi chơi!');
      return;
    }
    cardTable.seats.push(socket.id);
    cardsRelayoutSeats();
    cardsBroadcast();
    cardsMaybeStart();
    scheduleWorldSync();
  });

  // Đổi trò chơi trên chiếu: '3la' | 'poker' | 'xidach' (chỉ khi chưa ai đặt cược)
  socket.on('cardsMode', (mode) => {
    if (!CARD_MODES[mode] || !cardTable.seats.includes(socket.id)) return;
    if (mode === cardTable.mode) return;
    const r = cardTable.round;
    const ph = cardTable.phase;
    const canChange = ph === 'waiting' || ph === 'starting' || (ph === 'betting' && r && !Object.keys(r.bets).length);
    if (!canChange) {
      socket.emit('actionError', '🃏 Đã có người đặt cược / đang chơi — chờ hết ván mới đổi trò được.');
      return;
    }
    cardTable.mode = mode;
    io.emit('systemNotice', `🃏 ${pkName(socket.id)} đổi chiếu bài sang ${CARD_MODES[mode].name}.`);
    if (ph === 'betting') {
      cardTable.round = null;
      cardsStartBetting();
    } else if (ph === 'starting' && seatedCount() < cardsMinPlayers()) {
      cardsSetPhase('waiting', 0);
    } else if (ph === 'waiting') {
      cardsBroadcast();
      cardsMaybeStart();
    } else {
      cardsBroadcast();
    }
  });

  // Đặt cược:
  //   - 3 Lá / Poker: người đầu tiên chọn mức (hoặc ALL IN), những người sau "Theo" đúng mức đó
  //   - Xì Dách: mỗi người tự đặt mức riêng (hoặc ALL IN)
  socket.on('cardsBet', (payload) => {
    const p = gameState.players[socket.id];
    const r = cardTable.round;
    if (!p || !r || cardTable.phase !== 'betting' || !cardTable.seats.includes(socket.id)) return;
    if (r.bets[socket.id] !== undefined || r.skipped.has(socket.id)) {
      socket.emit('actionError', '🃏 Bạn đã chọn cho ván này rồi.');
      return;
    }

    const allIn = Boolean(payload && payload.allIn);
    let amount;
    let settingStake = false;
    if (r.mode === 'xidach' || r.stake == null) {
      amount = allIn ? p.merit : Math.floor(Number(payload && payload.amount));
      if (!Number.isFinite(amount) || amount < 1) {
        socket.emit('actionError', allIn ? 'Bạn không còn phước đức để All in.' : 'Mức cược tối thiểu là 1 phước đức.');
        return;
      }
      if (amount > p.merit) {
        socket.emit('actionError', `Bạn chỉ có ${p.merit} phước đức, không đủ để cược ${amount}.`);
        return;
      }
      if (r.mode !== 'xidach') {
        r.stake = amount;
        r.stakeAllIn = allIn;
        settingStake = true;
      }
    } else {
      // Bấm "Chọn mức cược" cùng lúc với người khác → không tự động theo mức của họ
      if (payload && (payload.allIn || payload.amount !== undefined)) {
        socket.emit('actionError', `🃏 Đã có người chọn mức cược ${r.stake}${r.stakeAllIn ? ' (ALL IN)' : ''} — hãy bấm "Theo" nếu muốn chơi.`);
        cardsBroadcast();
        return;
      }
      amount = r.stake;
      if (p.merit < amount) {
        socket.emit('actionError', `Mức cược ván này là ${amount} — bạn chỉ có ${p.merit} phước đức, không đủ để theo.`);
        return;
      }
    }

    p.merit -= amount; // giữ tiền cược
    dirtyPlayers.add(socket.id);
    r.bets[socket.id] = amount;
    r.refs[socket.id] = p;
    if (settingStake) {
      const what = r.mode === 'poker' ? 'mức vào bàn Poker' : 'mức cược Bài 3 Lá';
      io.emit('systemNotice', r.stakeAllIn
        ? `🃏🔥 ${p.displayName} ALL IN ${amount} phước đức! Ai dám theo?`
        : `🃏 ${p.displayName} chọn ${what} ${amount} phước đức — mời theo!`);
    } else if (r.mode === 'xidach' && allIn) {
      io.emit('systemNotice', `🂡🔥 ${p.displayName} ALL IN ${amount} phước đức với Nhà Cái!`);
    }
    cardsCheckAllDecided();
    scheduleWorldSync();
  });

  // Bỏ ván này (không theo cược)
  socket.on('cardsSkip', () => {
    const r = cardTable.round;
    if (!r || cardTable.phase !== 'betting' || !cardTable.seats.includes(socket.id)) return;
    if (r.bets[socket.id] !== undefined) return;
    r.skipped.add(socket.id);
    cardsCheckAllDecided();
  });

  // Hành động trong ván Poker / Xì Dách (đến lượt mình)
  //   Poker: { type: 'fold' | 'check' | 'call' | 'raise' (amount = tố lên tổng) | 'allin' }
  //   Xì Dách: { type: 'hit' | 'stand' }
  socket.on('cardsAction', (action) => {
    const r = cardTable.round;
    if (!r || cardTable.phase !== 'playing' || r.turn !== socket.id) return;
    const err = r.mode === 'poker'
      ? pokerApply(socket.id, action || {})
      : (r.mode === 'xidach' ? xidachApply(socket.id, action && action.type) : null);
    if (err) socket.emit('actionError', `🃏 ${err}`);
  });

  // 🚽 Vào / ra nhà vệ sinh (bấm F để bật/tắt)
  socket.on('useToilet', () => {
    const p = gameState.players[socket.id];
    if (!p) return;
    if (p.inToilet) {
      leaveToilet(socket.id, '🚽 Đã đi vệ sinh xong — thân nhẹ, tâm an. Nhớ rửa tay sạch sẽ nhé! 🙏');
      return;
    }
    if (!isNear(p, TOILET, 20)) {
      socket.emit('actionError', 'Hãy đi lại gần Nhà Vệ Sinh (góc trái dưới sân chùa) để sử dụng!');
      return;
    }
    if (toiletOccupants.size >= TOILET_CAPACITY) {
      socket.emit('actionError', `🚻 Nhà vệ sinh đã đủ ${TOILET_CAPACITY} người, vui lòng chờ.`);
      return;
    }

    p.inToilet = true;
    armToiletKick(socket.id);
    io.emit('toiletState', toiletPayload());
    scheduleWorldSync();
  });

  // ⚔️ Thách đấu PK kéo búa bao (chỉ khi 2 người cùng trong WC)
  let lastPkChallengeAt = 0;
  socket.on('pkChallenge', (payload) => {
    const p = gameState.players[socket.id];
    if (!p || !p.inToilet) return;
    if (pkMatch) {
      socket.emit('actionError', 'Đang có một trận PK diễn ra rồi.');
      return;
    }
    const opponentId = [...toiletOccupants.keys()].find((id) => id !== socket.id);
    const opp = opponentId && gameState.players[opponentId];
    if (!opp) {
      socket.emit('actionError', 'Chưa có ai khác trong nhà vệ sinh để PK.');
      return;
    }
    const now = Date.now();
    if (now - lastPkChallengeAt < PK_COOLDOWN_MS) return;

    // All in: cược toàn bộ — tối đa bằng số phước đức của người ít hơn trong 2 người
    const allIn = Boolean(payload && payload.allIn);
    const wager = allIn
      ? Math.min(p.merit, opp.merit)
      : Math.floor(Number(payload && payload.wager));
    if (!Number.isFinite(wager) || wager < PK_MIN_WAGER) {
      socket.emit('actionError', allIn
        ? 'Cả hai cần có ít nhất 1 phước đức để All in.'
        : `Mức cược tối thiểu là ${PK_MIN_WAGER} phước đức.`);
      return;
    }
    if (p.merit < wager) {
      socket.emit('actionError', `Bạn chỉ có ${p.merit} phước đức, không đủ để cược ${wager}.`);
      return;
    }
    if (opp.merit < wager) {
      socket.emit('actionError', `${opp.displayName} chỉ có ${opp.merit} phước đức, không đủ để nhận cược ${wager}.`);
      return;
    }

    lastPkChallengeAt = now;
    pkMatch = {
      id: Math.random().toString(36).slice(2, 10),
      a: socket.id,
      b: opponentId,
      wager,
      state: 'pending',
      choices: {},
      deadline: now + PK_RESPOND_MS,
      timer: setTimeout(pkOnTimeout, PK_RESPOND_MS)
    };
    pkEmitState();
  });

  socket.on('pkRespond', (payload) => {
    const m = pkMatch;
    if (!m || m.state !== 'pending' || m.b !== socket.id) return;
    if (payload && payload.matchId !== m.id) return;
    if (!(payload && payload.accept)) {
      pkEnd({ outcome: 'cancel', amount: 0, reason: `${pkName(m.b)} đã từ chối lời thách đấu.` });
      return;
    }
    const a = gameState.players[m.a];
    const b = gameState.players[m.b];
    if (!a || !b || a.merit < m.wager || b.merit < m.wager) {
      pkEnd({ outcome: 'cancel', amount: 0, reason: 'Một bên không còn đủ phước đức để cược.' });
      return;
    }
    clearTimeout(m.timer);
    m.state = 'choosing';
    m.deadline = Date.now() + PK_CHOOSE_MS;
    m.timer = setTimeout(pkOnTimeout, PK_CHOOSE_MS);
    pkEmitState();
  });

  socket.on('pkCancel', () => {
    const m = pkMatch;
    if (!m || m.state !== 'pending' || m.a !== socket.id) return;
    pkEnd({ outcome: 'cancel', amount: 0, reason: `${pkName(m.a)} đã rút lại lời thách đấu.` });
  });

  socket.on('pkChoose', (payload) => {
    const m = pkMatch;
    if (!m || m.state !== 'choosing') return;
    if (socket.id !== m.a && socket.id !== m.b) return;
    if (payload && payload.matchId !== m.id) return;
    const choice = payload && payload.choice;
    if (!RPS_BEATS[choice] || m.choices[socket.id]) return;
    m.choices[socket.id] = choice;
    if (m.choices[m.a] && m.choices[m.b]) pkResolve();
    else pkEmitState();
  });

  // 🔑 Đổi mật khẩu
  socket.on('changePassword', async (payload) => {
    try {
      const p = gameState.players[socket.id];
      if (!p) return;
      const oldPassword = payload && typeof payload.oldPassword === 'string' ? payload.oldPassword : '';
      const newPassword = payload && typeof payload.newPassword === 'string' ? payload.newPassword : '';

      if (newPassword.length < MIN_PASSWORD_LEN || newPassword.length > 100) {
        socket.emit('passwordResult', { ok: false, message: `Mật khẩu mới phải từ ${MIN_PASSWORD_LEN} đến 100 ký tự.` });
        return;
      }

      const failKey = p.username.toLowerCase();
      const fail = loginFails.get(failKey);
      if (fail && fail.lockUntil > Date.now()) {
        socket.emit('passwordResult', { ok: false, message: 'Nhập sai quá nhiều lần, vui lòng thử lại sau.' });
        return;
      }

      const { data, error } = await supabase.from('users').select('password_hash').eq('id', p.dbId).maybeSingle();
      if (error || !data) {
        socket.emit('passwordResult', { ok: false, message: 'Không đọc được tài khoản trên Supabase.' });
        return;
      }
      if (data.password_hash && !(await verifyPassword(oldPassword, data.password_hash))) {
        const f = loginFails.get(failKey) || { count: 0, lockUntil: 0 };
        f.count += 1;
        if (f.count >= LOGIN_MAX_FAILS) { f.count = 0; f.lockUntil = Date.now() + LOGIN_LOCK_MS; }
        loginFails.set(failKey, f);
        socket.emit('passwordResult', { ok: false, message: 'Mật khẩu hiện tại không đúng.' });
        return;
      }

      const newHash = await hashPassword(newPassword);
      const { error: upErr } = await supabase.from('users').update({ password_hash: newHash }).eq('id', p.dbId);
      if (upErr) {
        socket.emit('passwordResult', { ok: false, message: `Không lưu được mật khẩu: ${upErr.message}` });
        return;
      }
      loginFails.delete(failKey);
      socket.emit('passwordResult', { ok: true, message: '🔑 Đã đổi mật khẩu thành công!' });
    } catch (err) {
      console.error('Lỗi changePassword:', err);
      socket.emit('passwordResult', { ok: false, message: 'Lỗi máy chủ khi đổi mật khẩu.' });
    }
  });

  // 🙏 Khấn trước tượng Phật
  socket.on('prayAtBuddha', (payload) => {
    const p = gameState.players[socket.id];
    if (!p || p.inToilet) return;
    if (!isNear(p, BUDDHA_STATUE, 25)) {
      socket.emit('actionError', 'Hãy đi lại gần Tượng Phật trước chính điện để khấn!');
      return;
    }
    const now = Date.now();
    if (p.prayingUntil > now) return;

    const wish = (payload && payload.wish ? String(payload.wish) : '').trim().slice(0, 80);
    const rewarded = now - p.lastPrayRewardAt >= PRAY_COOLDOWN;

    p.prayingUntil = now + PRAY_DURATION;
    p.prayWish = wish;
    if (rewarded) {
      p.lastPrayRewardAt = now;
      p.merit += PRAY_MERIT;
      dirtyPlayers.add(socket.id);
    }

    io.emit('playerPraying', { id: socket.id, remainingMs: PRAY_DURATION, wish });
    socket.emit('prayResult', rewarded
      ? `🙏 Nam Mô A Di Đà Phật. Lời khấn đã được ghi nhận (+${PRAY_MERIT} công đức).`
      : `🙏 Nam Mô A Di Đà Phật. (Công đức khấn chỉ được cộng mỗi ${PRAY_COOLDOWN / 1000} giây một lần.)`);
    if (wish) io.emit('systemNotice', `🙏 ${p.displayName} thành tâm khấn trước Tượng Phật: “${wish}”`);
    scheduleWorldSync();
  });

  socket.on('abbotChangeTrack', async (trackValue) => {
    try {
      const p = gameState.players[socket.id];
      if (!isAbbotSocket(p)) {
        socket.emit('abbotError', 'Chỉ Sư Trụ Trì duy nhất mới có quyền chọn bài nhạc.');
        return;
      }

      const cleanTrack = (trackValue ? String(trackValue) : '').trim();
      if (!cleanTrack) return;

      await setCurrentTrack(cleanTrack);
      io.emit('trackChanged', {
        track: cleanTrack,
        changedBy: p.displayName
      });
      io.emit('systemNotice', `🎵 Sư Trụ Trì ${p.displayName} đã đổi nhạc thiền sang: "${cleanTrack}".`);
    } catch (err) {
      console.error('Lỗi abbotChangeTrack:', err);
      socket.emit('abbotError', err.message || 'Lỗi đổi nhạc.');
    }
  });

  // Trụ Trì đặt biệt danh cho người khác HOẶC cho chính mình
  socket.on('abbotSetNickname', async (payload) => {
    try {
      const p = gameState.players[socket.id];
      if (!isAbbotSocket(p)) {
        socket.emit('abbotError', 'Chỉ Sư Trụ Trì duy nhất mới có quyền đặt biệt danh.');
        return;
      }

      const targetUsername = (payload && payload.targetUsername ? String(payload.targetUsername) : '').trim();
      const newNickname = (payload && payload.nickname ? String(payload.nickname) : '').trim().slice(0, 30);

      if (!targetUsername) {
        socket.emit('abbotError', 'Vui lòng chọn người chơi cần đặt biệt danh.');
        return;
      }

      const isSelf = targetUsername.toLowerCase() === p.username.toLowerCase();
      const targetDb = isSelf ? { id: p.dbId, username: p.username } : await getUserByUsername(targetUsername);
      if (!targetDb) {
        socket.emit('abbotError', `Không tìm thấy người chơi "${targetUsername}" trên Supabase.`);
        return;
      }

      const { error: nickErr } = await supabase
        .from('users')
        .update({ nickname: newNickname })
        .eq('id', targetDb.id);

      if (nickErr) {
        socket.emit('abbotError', 'Không cập nhật được biệt danh trên Supabase.');
        return;
      }

      // Cập nhật bộ nhớ (người online + cache bảng xếp hạng)
      const key = String(targetDb.username).toLowerCase();
      for (const op of Object.values(gameState.players)) {
        if (op.username.toLowerCase() === key) op.nickname = newNickname;
      }
      for (const r of dbTopRows) {
        if (r.username.toLowerCase() === key) r.nickname = newNickname;
      }

      if (isSelf) {
        io.emit('systemNotice', `👑 Sư Trụ Trì ${p.username} đã tự đổi pháp danh thành "${newNickname || '(Không biệt danh)'}".`);
      } else {
        io.emit('systemNotice', `🏷️ Sư Trụ Trì đã đặt biệt danh "${newNickname || '(Xóa biệt danh)'}" cho ${targetDb.username}.`);
      }
      scheduleWorldSync();
    } catch (err) {
      console.error('Lỗi abbotSetNickname:', err);
    }
  });

  // 🏮 Cửa hàng: mua & mặc skin
  async function saveSkins(p) {
    const { error } = await supabase.from('users')
      .update({ owned_skins: p.ownedSkins.join(','), skin: p.skin, mount: p.mount }).eq('id', p.dbId);
    if (error) console.error('Lỗi lưu skin:', error.message);
    return !error;
  }
  function sendShopState(p) {
    socket.emit('shopState', { owned: p.ownedSkins, skin: p.skin, mount: p.mount, merit: p.merit });
    scheduleWorldSync();
  }
  socket.on('shopBuy', async (id) => {
    const p = gameState.players[socket.id];
    const item = SHOP_SKINS[id];
    if (!p || !item || p.shopBusy) return;
    if (p.ownedSkins.includes(id)) return socket.emit('actionError', 'Bạn đã có skin này rồi.');
    if (p.merit < item.price) return socket.emit('actionError', `Không đủ phước đức (cần ${item.price.toLocaleString('vi-VN')}).`);
    p.shopBusy = true;
    p.merit -= item.price;
    p.ownedSkins.push(id);
    const slot = item.type === 'mount' ? 'mount' : 'skin';
    const prevSkin = p[slot];
    p[slot] = id;
    const ok = await saveSkins(p);
    p.shopBusy = false;
    if (!ok) { // hoàn lại
      p.merit += item.price; p.ownedSkins = p.ownedSkins.filter((k) => k !== id); p[slot] = prevSkin;
      return socket.emit('actionError', 'Không lưu được (đã chạy file supabase-add-shop.sql chưa?).');
    }
    dirtyPlayers.add(socket.id);
    io.emit('systemNotice', `🏮 ${p.displayName} vừa sắm skin ${item.name}!`);
    sendShopState(p);
  });
  socket.on('shopEquip', async (data) => {
    const p = gameState.players[socket.id];
    const id = data && data.id;
    const slot = data && data.type === 'mount' ? 'mount' : 'skin';
    if (!p || p.shopBusy || (id && (!p.ownedSkins.includes(id) || SHOP_SKINS[id].type !== slot))) return;
    p[slot] = id || null;
    await saveSkins(p);
    sendShopState(p);
  });

  // 🪷 Ban phước / ⚡ Trừ phước — hạng 1: cả hai (thiền trượng), hạng 2: trừ, hạng 3: ban (pháp bảo)
  socket.on('blessAction', (data) => {
    const p = gameState.players[socket.id];
    const kind = data && data.kind === 'curse' ? 'curse' : 'bless';
    if (!p || p.inToilet) return;
    const allowed = { abbot: ['bless', 'curse'], rank2: ['curse'], rank3: ['bless'] }[p.outfit] || [];
    if (!allowed.includes(kind)) {
      socket.emit('actionError', kind === 'bless' ? '🪷 Chỉ Sư Trụ Trì và Đại Đức (hạng 3) mới được ban phước.' : '⚡ Chỉ Sư Trụ Trì và Thượng Tọa (hạng 2) mới được trừ phước.');
      return;
    }
    const now = Date.now();
    if (p.blessReadyAt > now) {
      socket.emit('actionError', `⏳ Pháp lực đang hồi, chờ ${Math.ceil((p.blessReadyAt - now) / 1000)} giây.`);
      return;
    }
    const tid = String((data && data.target) || '');
    const t = gameState.players[tid];
    if (!t || tid === socket.id || t.inToilet || Math.hypot(p.x - t.x, p.y - t.y) > BLESS_RANGE) {
      socket.emit('actionError', '🙏 Hãy đứng gần người cần ban / trừ phước.');
      return;
    }
    const amount = kind === 'bless' ? BLESS_AMOUNT : Math.min(BLESS_AMOUNT, Math.max(0, t.merit));
    t.merit += kind === 'bless' ? amount : -amount;
    dirtyPlayers.add(tid);
    p.blessReadyAt = now + BLESS_COOLDOWN_MS;
    io.emit('blessFx', { from: socket.id, to: tid, kind, amount, outfit: p.outfit });
    io.emit('systemNotice', kind === 'bless'
      ? `🪷 ${p.displayName} ban phước cho ${t.displayName}: +${amount} phước đức!`
      : `⚡ ${p.displayName} trừ phước ${t.displayName}: -${amount} phước đức!`);
    scheduleWorldSync();
  });

  socket.on('sendChatMessage', async (rawMsg) => {
    try {
      const p = gameState.players[socket.id];
      if (!p) return;
      const text = (rawMsg ? String(rawMsg) : '').trim().slice(0, 150);
      if (!text) return;

      const now = Date.now();
      const { error: chatErr } = await supabase
        .from('chat_messages')
        .insert({
          username: p.username,
          display_name: p.displayName,
          rank_label: p.title,
          message: text,
          created_at: now
        });

      if (chatErr) {
        console.error('Lỗi lưu chat:', chatErr.message);
        return;
      }

      io.emit('newChatMessage', {
        sid: socket.id,
        username: p.username,
        displayName: p.displayName,
        rankLabel: p.title,
        message: text,
        time: now
      });
    } catch (err) {
      console.error('Lỗi sendChatMessage:', err);
    }
  });

  socket.on('disconnect', async () => {
    const p = gameState.players[socket.id];
    if (!p) return;

    leaveToilet(socket.id, null); // xử thua nếu bỏ chạy giữa trận PK
    cardsLeaveSeat(socket.id);    // rời chiếu bài (hoàn cược nếu chưa chia bài)
    dirtyPlayers.delete(socket.id);
    movedPlayers.delete(socket.id);

    // Cập nhật cache trước khi xóa để bảng xếp hạng không bị "mất" người vừa thoát
    const key = p.username.toLowerCase();
    const cached = dbTopRows.find((r) => r.username.toLowerCase() === key);
    if (cached) {
      cached.merit = p.merit;
      cached.sweeps = p.sweeps;
      cached.nickname = p.nickname;
    } else {
      dbTopRows.push({ id: p.dbId, username: p.username, nickname: p.nickname, merit: p.merit, sweeps: p.sweeps });
    }

    delete gameState.players[socket.id];
    io.emit('playerLeft', socket.id);
    scheduleWorldSync();

    try {
      await flushPlayer(p);
    } catch (err) {
      console.error('Lỗi lưu khi thoát:', err);
    }
  });
});

// Lưu dữ liệu trước khi tắt server
async function shutdown() {
  // Ván bài đang dở → hoàn tiền cược trước khi lưu
  if (cardTable.round && (cardTable.phase === 'betting' || cardTable.phase === 'peek')) cardsRefundAll();
  for (const sid of Object.keys(gameState.players)) dirtyPlayers.add(sid);
  await flushDirtyPlayers();
  process.exit(0);
}
process.on('SIGINT', shutdown);
process.on('SIGTERM', shutdown);

const PORT = process.env.PORT || 10000;
refreshDbTopRows().finally(() => {
  currentAbbot = computeStandings().abbotUsername;
  server.listen(PORT, () => {
    console.log(`🛕 Thiền Viện Tự Tâm (Supabase SDK) chạy tại cổng ${PORT} — ${SUPABASE_URL}`);
  });
  scheduleSanta();
});
