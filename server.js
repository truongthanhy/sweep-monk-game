require('dotenv').config();
const express = require('express');
const http = require('http');
const { Server } = require('socket.io');
const path = require('path');
const fs = require('fs');
const { createClient } = require('@supabase/supabase-js');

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

// Danh sách quẻ gieo năm mới ngẫu nhiên
const NEW_YEAR_FORTUNES = [
  {
    title: 'Quẻ Đại Cát — Xuân An Lạc',
    poem: 'Gió xuân thoảng nhẹ hiên chùa,\nLòng thanh tịnh hưởng bốn mùa bình an.',
    blessing: 'Năm mới thân tâm tự tại, vạn sự hanh thông, công đức viên mãn.',
    bonusMerit: 50
  },
  {
    title: 'Quẻ Thượng Cát — Minh Tâm Kiến Tánh',
    poem: 'Một cành bồ đề xanh ngát,\nÁnh sáng trí tuệ soi tỏ mười phương.',
    blessing: 'Sáng suốt trong mọi quyết định, gặp dữ hóa lành, quý nhân phù trợ.',
    bonusMerit: 40
  },
  {
    title: 'Quẻ Cát Lành — Phước Huệ Song Tu',
    poem: 'Tiếng chuông ngân vang sương sớm,\nHạt giống từ bi nảy mầm sum suê.',
    blessing: 'Gia đạo hòa thuận, phúc lộc dồi dào, làm việc gì cũng thuận lợi.',
    bonusMerit: 35
  },
  {
    title: 'Quẻ Thanh Nhàn — Vạn Sự Tùy Duyên',
    poem: 'Lá rụng sân thiền không vướng,\nNước chảy khe đá vẫn trong.',
    blessing: 'Giữ tâm bất biến giữa dòng đời vạn biến, năm mới an vui tự tại.',
    bonusMerit: 30
  },
  {
    title: 'Quẻ Vượng Khí — Khai Xuân Như Ý',
    poem: 'Nắng ấm trải vàng bậc cửa,\nTin vui gõ nhịp đầu năm.',
    blessing: 'Khởi đầu suôn sẻ, tài lộc tấn tới, sức khỏe dồi dào.',
    bonusMerit: 45
  }
];

// ==================== BẢN ĐỒ & CÔNG TRÌNH ====================
const WORLD = { minX: 150, maxX: 1050, minY: 340, maxY: 640 };

const FORTUNE_TREE = { x: 930, y: 390, radius: 75 };
// Tượng Phật trên bậc thềm chính điện
const BUDDHA_STATUE = { x: 775, y: 372, radius: 70 };
// Nhà vệ sinh góc trái dưới sân chùa
const TOILET = { x: 222, y: 585, radius: 70 };

const SWEEP_REACH = 90;          // dung sai khoảng cách khi quét (bù độ trễ mạng)
const SWEEP_MIN_INTERVAL = 60;   // ms giữa 2 lần quét của 1 người (chống spam)
const TOILET_DURATION = 5000;    // ms ở trong nhà vệ sinh
const PRAY_DURATION = 4000;      // ms hiệu ứng khấn
const PRAY_COOLDOWN = 60000;     // ms giữa 2 lần khấn được cộng công đức
const PRAY_MERIT = 5;

const MOVE_TICK_MS = 50;         // gửi vị trí theo lô 20 lần/giây
const WORLD_SYNC_THROTTLE_MS = 300;
const DB_FLUSH_MS = 2000;

const gameState = {
  players: {}
};

const toiletState = { occupantId: null, until: 0, timer: null };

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
function getRankInfo(userRow, abbotUsername) {
  const isAbbot = Boolean(abbotUsername && String(userRow.username).toLowerCase() === abbotUsername);
  if (isAbbot) {
    return { isAbbot: true, rankKey: 'abbot', title: '👑 Sư Trụ Trì', outfit: 'abbot', pointsPerSweep: 25 };
  }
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
    if (Math.hypot(x - TOILET.x, y - TOILET.y) > 60 && Math.hypot(x - BUDDHA_STATUE.x, y - BUDDHA_STATUE.y) > 50) break;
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
  return {
    occupantId: toiletState.occupantId,
    remainingMs: toiletState.occupantId ? Math.max(0, toiletState.until - Date.now()) : 0
  };
}

function isNear(p, spot, extra = 0) {
  return Math.hypot(p.x - spot.x, p.y - spot.y) <= spot.radius + extra;
}

function releaseToilet(notify = true) {
  const sid = toiletState.occupantId;
  if (toiletState.timer) clearTimeout(toiletState.timer);
  toiletState.occupantId = null;
  toiletState.until = 0;
  toiletState.timer = null;
  const p = sid && gameState.players[sid];
  if (p) {
    p.inToilet = false;
    if (notify) io.to(sid).emit('toiletDone', '🚽 Đã đi vệ sinh xong — thân nhẹ, tâm an. Nhớ rửa tay sạch sẽ nhé! 🙏');
  }
  io.emit('toiletState', toiletPayload());
  scheduleWorldSync();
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
      if (!rawUsername) {
        socket.emit('loginError', 'Vui lòng nhập tên tài khoản (username) đã tạo trên Supabase.');
        return;
      }

      const dbUser = await getUserByUsername(rawUsername);
      if (!dbUser) {
        socket.emit('loginError', `Tài khoản "${rawUsername}" chưa tồn tại trên Supabase. Hãy tạo trước trên bảng users.`);
        return;
      }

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
        lastFortuneYear: dbUser.last_fortune_year != null ? Number(dbUser.last_fortune_year) : null,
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
        toiletState: toiletPayload()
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
    if (!p || p.inToilet || !pos) return;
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

    p.merit += p.pointsPerSweep || 10;
    p.sweeps += 1;
    dirtyPlayers.add(socket.id);

    socket.emit('sweepResult', { removedId: leafId, newLeaf, merit: p.merit, sweeps: p.sweeps });
    scheduleWorldSync();
  });

  socket.on('drawNewYearFortune', async () => {
    try {
      const p = gameState.players[socket.id];
      if (!p) return;

      if (!isNear(p, FORTUNE_TREE, 45)) {
        socket.emit('fortuneError', 'Hãy di chuyển lại gần Cây Hái Quẻ Năm Mới để gieo quẻ!');
        return;
      }

      const currentYear = new Date().getFullYear();
      if (p.lastFortuneYear === currentYear) {
        socket.emit('fortuneError', `Năm ${currentYear} bạn đã gieo quẻ rồi.`);
        return;
      }
      p.lastFortuneYear = currentYear; // khóa ngay để tránh bấm 2 lần

      const picked = NEW_YEAR_FORTUNES[Math.floor(Math.random() * NEW_YEAR_FORTUNES.length)];

      const { error: fortuneErr } = await supabase
        .from('users')
        .update({ last_fortune_year: currentYear })
        .eq('id', p.dbId);

      if (fortuneErr) {
        p.lastFortuneYear = null;
        socket.emit('fortuneError', 'Không thể lưu quẻ lên Supabase.');
        return;
      }

      // Công đức cộng trong bộ nhớ, được ghi DB ở lần flush kế tiếp
      p.merit += picked.bonusMerit;
      dirtyPlayers.add(socket.id);

      socket.emit('fortuneResult', {
        year: currentYear,
        fortune: picked,
        newMerit: p.merit
      });

      io.emit('systemNotice', `🎋 ${p.displayName} vừa hái được "${picked.title}" (+${picked.bonusMerit} công đức)!`);
      scheduleWorldSync();
    } catch (err) {
      console.error('Lỗi drawNewYearFortune:', err);
    }
  });

  // 🚽 Đi vệ sinh
  socket.on('useToilet', () => {
    const p = gameState.players[socket.id];
    if (!p) return;
    if (p.inToilet) return;
    if (!isNear(p, TOILET, 20)) {
      socket.emit('actionError', 'Hãy đi lại gần Nhà Vệ Sinh (góc trái dưới sân chùa) để sử dụng!');
      return;
    }
    if (toiletState.occupantId && gameState.players[toiletState.occupantId]) {
      const secs = Math.max(1, Math.ceil((toiletState.until - Date.now()) / 1000));
      socket.emit('actionError', `🚻 Nhà vệ sinh đang có người, vui lòng chờ khoảng ${secs} giây.`);
      return;
    }

    p.inToilet = true;
    toiletState.occupantId = socket.id;
    toiletState.until = Date.now() + TOILET_DURATION;
    toiletState.timer = setTimeout(() => releaseToilet(true), TOILET_DURATION);

    io.emit('toiletState', toiletPayload());
    scheduleWorldSync();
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

    if (toiletState.occupantId === socket.id) releaseToilet(false);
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
});
