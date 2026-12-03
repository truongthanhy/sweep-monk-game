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

app.use(express.static(path.join(__dirname, 'public')));

const SUPABASE_URL = (process.env.SUPABASE_URL || 'https://htniczhlsglanjntuyhc.supabase.co').trim();
const SUPABASE_KEY = (process.env.SUPABASE_SERVICE_ROLE_KEY || process.env.SUPABASE_ANON_KEY || 'sb_publishable_d9sydH2zFgaHcc0n_Ig8Ew_nWCMYtLA').trim();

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

const FORTUNE_TREE = {
  x: 930,
  y: 390,
  radius: 75
};

const gameState = {
  players: {}
};

// ==================== HÀM HỖ TRỢ SUPABASE & CẤP BẬC ====================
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
    .ilike('username', rawUsername)
    .limit(1);

  if (error) {
    throw new Error(`Lỗi truy vấn user: ${error.message}`);
  }
  return (data && data[0]) || null;
}

async function findSoleAbbotUsername() {
  const { data, error } = await supabase
    .from('users')
    .select('username, merit, id')
    .order('merit', { ascending: false })
    .order('id', { ascending: true })
    .limit(1);

  if (error) {
    console.error('Lỗi tìm Trụ Trì:', error.message);
    return null;
  }

  const topUser = data && data[0];
  if (topUser && Number(topUser.merit) >= 500) {
    return String(topUser.username).toLowerCase();
  }
  return null;
}

function getRankInfo(userRow, abbotUsername) {
  const isAbbot = Boolean(abbotUsername && String(userRow.username).toLowerCase() === abbotUsername);
  if (isAbbot) {
    return {
      isAbbot: true,
      rankKey: 'abbot',
      title: '👑 Sư Trụ Trì',
      outfit: 'abbot',
      pointsPerSweep: 25
    };
  }
  if (Number(userRow.merit) >= 200) {
    return {
      isAbbot: false,
      rankKey: 'senior',
      title: '🧘‍♂️ Sư Thầy',
      outfit: 'saffron',
      pointsPerSweep: 15
    };
  }
  return {
    isAbbot: false,
    rankKey: 'novice',
    title: '👶 Chú Tiểu',
    outfit: 'brown',
    pointsPerSweep: 10
  };
}

async function getLeaderboard(abbotUsername) {
  const { data, error } = await supabase
    .from('users')
    .select('username, nickname, merit, sweeps, id')
    .order('merit', { ascending: false })
    .order('sweeps', { ascending: false })
    .order('id', { ascending: true })
    .limit(15);

  if (error) {
    console.error('Lỗi tải bảng xếp hạng:', error.message);
    return [];
  }

  return (data || []).map((r, idx) => {
    const rank = getRankInfo(r, abbotUsername);
    return {
      position: idx + 1,
      username: r.username,
      nickname: r.nickname || '',
      displayName: r.nickname ? `${r.nickname} (${r.username})` : r.username,
      merit: Number(r.merit) || 0,
      sweeps: Number(r.sweeps) || 0,
      title: rank.title,
      isAbbot: rank.isAbbot
    };
  });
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

function createRandomLeaf() {
  return {
    id: Math.random().toString(36).slice(2, 11),
    x: 180 + Math.random() * 680,
    y: 350 + Math.random() * 280,
    rotation: Math.random() * Math.PI * 2,
    scale: 0.8 + Math.random() * 0.4
  };
}

async function refreshAllRanksAndBroadcast() {
  const abbotUsername = await findSoleAbbotUsername();
  const leaderboard = await getLeaderboard(abbotUsername);

  for (const sid of Object.keys(gameState.players)) {
    const p = gameState.players[sid];
    const dbUser = await getUserByUsername(p.username);
    if (dbUser) {
      const rank = getRankInfo(dbUser, abbotUsername);
      p.merit = Number(dbUser.merit) || 0;
      p.sweeps = Number(dbUser.sweeps) || 0;
      p.nickname = dbUser.nickname || '';
      p.displayName = p.nickname ? `${p.nickname} (${p.username})` : p.username;
      p.title = rank.title;
      p.outfit = rank.outfit;
      p.isAbbot = rank.isAbbot;
    }
  }

  io.emit('worldSync', {
    abbotUsername,
    leaderboard,
    players: gameState.players
  });
}

// ==================== XỬ LÝ SOCKET.IO ====================
io.on('connection', (socket) => {
  socket.on('loginUser', async (data) => {
    try {
      const rawUsername = (data && data.username ? data.username : '').trim();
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

      const abbotUsername = await findSoleAbbotUsername();
      const rank = getRankInfo(dbUser, abbotUsername);

      const initialLeaves = [];
      for (let i = 0; i < 18; i++) initialLeaves.push(createRandomLeaf());

      gameState.players[socket.id] = {
        id: socket.id,
        username: dbUser.username,
        nickname: dbUser.nickname || '',
        displayName: dbUser.nickname ? `${dbUser.nickname} (${dbUser.username})` : dbUser.username,
        title: rank.title,
        outfit: rank.outfit,
        isAbbot: rank.isAbbot,
        merit: Number(dbUser.merit) || 0,
        sweeps: Number(dbUser.sweeps) || 0,
        x: 320 + Math.random() * 450,
        y: 430 + Math.random() * 170,
        facing: 'right',
        leaves: initialLeaves
      };

      const [leaderboard, currentTrack, chatMessages] = await Promise.all([
        getLeaderboard(abbotUsername),
        getCurrentTrack(),
        getRecentChatMessages()
      ]);

      socket.emit('loginSuccess', {
        playerId: socket.id,
        players: gameState.players,
        leaderboard,
        abbotUsername,
        currentTrack,
        availableTracks: listAvailableTracks(),
        chatMessages,
        fortuneTree: FORTUNE_TREE
      });

      socket.broadcast.emit('playerJoined', gameState.players[socket.id]);
      io.emit('leaderboardUpdate', leaderboard);
    } catch (err) {
      console.error('Lỗi loginUser:', err);
      socket.emit('loginError', 'Không kết nối được tới Supabase. Kiểm tra SUPABASE_URL và SUPABASE_SERVICE_ROLE_KEY.');
    }
  });

  socket.on('playerMove', (pos) => {
    const p = gameState.players[socket.id];
    if (!p) return;
    p.facing = pos.x < p.x ? 'left' : (pos.x > p.x ? 'right' : p.facing);
    p.x = Math.max(150, Math.min(1050, pos.x));
    p.y = Math.max(340, Math.min(640, pos.y));
    socket.broadcast.emit('playerMoved', {
      id: socket.id,
      x: p.x,
      y: p.y,
      facing: p.facing
    });
  });

  socket.on('sweepLeaf', async (leafId) => {
    try {
      const p = gameState.players[socket.id];
      if (!p) return;

      const leafIndex = p.leaves.findIndex((l) => l.id === leafId);
      if (leafIndex === -1) return;

      p.leaves.splice(leafIndex, 1);
      p.leaves.push(createRandomLeaf());

      const dbUser = await getUserByUsername(p.username);
      if (!dbUser) return;

      const abbotBefore = await findSoleAbbotUsername();
      const rankBefore = getRankInfo(dbUser, abbotBefore);

      const newMerit = (Number(dbUser.merit) || 0) + rankBefore.pointsPerSweep;
      const newSweeps = (Number(dbUser.sweeps) || 0) + 1;

      const { error: updateErr } = await supabase
        .from('users')
        .update({ merit: newMerit, sweeps: newSweeps })
        .eq('id', dbUser.id);

      if (updateErr) {
        console.error('Lỗi cập nhật điểm quét lá:', updateErr.message);
        return;
      }

      const abbotAfter = await findSoleAbbotUsername();
      const rankAfter = getRankInfo({ ...dbUser, merit: newMerit }, abbotAfter);

      p.merit = newMerit;
      p.sweeps = newSweeps;
      p.title = rankAfter.title;
      p.outfit = rankAfter.outfit;
      p.isAbbot = rankAfter.isAbbot;

      socket.emit('myLeavesUpdate', p.leaves);

      if (abbotBefore !== abbotAfter && abbotAfter) {
        io.emit('systemNotice', `🔔 Ngôi Sư Trụ Trì duy nhất đã thuộc về "${abbotAfter}" với ${newMerit} công đức!`);
      }

      await refreshAllRanksAndBroadcast();
    } catch (err) {
      console.error('Lỗi sweepLeaf:', err);
    }
  });

  socket.on('drawNewYearFortune', async () => {
    try {
      const p = gameState.players[socket.id];
      if (!p) return;

      const dist = Math.hypot(p.x - FORTUNE_TREE.x, p.y - FORTUNE_TREE.y);
      if (dist > FORTUNE_TREE.radius + 45) {
        socket.emit('fortuneError', 'Hãy di chuyển lại gần Cây Hái Quẻ Năm Mới để gieo quẻ!');
        return;
      }

      const dbUser = await getUserByUsername(p.username);
      if (!dbUser) return;

      const currentYear = new Date().getFullYear();
      if (Number(dbUser.last_fortune_year) === currentYear) {
        socket.emit('fortuneError', `Năm ${currentYear} bạn đã gieo quẻ rồi.`);
        return;
      }

      const picked = NEW_YEAR_FORTUNES[Math.floor(Math.random() * NEW_YEAR_FORTUNES.length)];
      const updatedMerit = (Number(dbUser.merit) || 0) + picked.bonusMerit;

      const { error: fortuneErr } = await supabase
        .from('users')
        .update({ merit: updatedMerit, last_fortune_year: currentYear })
        .eq('id', dbUser.id);

      if (fortuneErr) {
        socket.emit('fortuneError', 'Không thể lưu quẻ lên Supabase.');
        return;
      }

      socket.emit('fortuneResult', {
        year: currentYear,
        fortune: picked,
        newMerit: updatedMerit
      });

      io.emit('systemNotice', `🎋 ${p.displayName} vừa hái được "${picked.title}" (+${picked.bonusMerit} công đức)!`);
      await refreshAllRanksAndBroadcast();
    } catch (err) {
      console.error('Lỗi drawNewYearFortune:', err);
    }
  });

  socket.on('abbotChangeTrack', async (trackValue) => {
    try {
      const p = gameState.players[socket.id];
      const abbotUsername = await findSoleAbbotUsername();
      if (!p || !abbotUsername || String(p.username).toLowerCase() !== abbotUsername) {
        socket.emit('abbotError', 'Chỉ Sư Trụ Trì duy nhất mới có quyền chọn bài nhạc.');
        return;
      }

      const cleanTrack = (trackValue || '').trim();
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

  socket.on('abbotSetNickname', async (payload) => {
    try {
      const p = gameState.players[socket.id];
      const abbotUsername = await findSoleAbbotUsername();
      if (!p || !abbotUsername || String(p.username).toLowerCase() !== abbotUsername) {
        socket.emit('abbotError', 'Chỉ Sư Trụ Trì duy nhất mới có quyền đặt biệt danh.');
        return;
      }

      const targetUsername = (payload && payload.targetUsername ? payload.targetUsername : '').trim();
      const newNickname = (payload && payload.nickname ? payload.nickname : '').trim().slice(0, 30);

      if (!targetUsername) {
        socket.emit('abbotError', 'Vui lòng chọn người chơi cần đặt biệt danh.');
        return;
      }

      const targetDb = await getUserByUsername(targetUsername);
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

      io.emit('systemNotice', `🏷️ Sư Trụ Trì đã đặt biệt danh "${newNickname || '(Xóa biệt danh)'}" cho ${targetDb.username}.`);
      await refreshAllRanksAndBroadcast();
    } catch (err) {
      console.error('Lỗi abbotSetNickname:', err);
    }
  });

  socket.on('sendChatMessage', async (rawMsg) => {
    try {
      const p = gameState.players[socket.id];
      if (!p) return;
      const text = (rawMsg || '').trim().slice(0, 150);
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
    if (gameState.players[socket.id]) {
      delete gameState.players[socket.id];
      io.emit('playerLeft', socket.id);
      try {
        io.emit('leaderboardUpdate', await getLeaderboard(await findSoleAbbotUsername()));
      } catch (err) {}
    }
  });
});

const PORT = process.env.PORT || 10000;
server.listen(PORT, () => {
  console.log(`🛕 Thiền Viện Tự Tâm (Supabase SDK) chạy tại cổng ${PORT} — ${SUPABASE_URL}`);
});