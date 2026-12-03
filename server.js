require('dotenv').config();
const express = require('express');
const http = require('http');
const { Server } = require('socket.io');
const path = require('path');
const fs = require('fs');
const { Pool } = require('pg');

const app = express();
const server = http.createServer(app);
const io = new Server(server, { cors: { origin: '*' } });

app.use(express.static(path.join(__dirname, 'public')));

if (!process.env.DATABASE_URL) {
  console.error('❌ Thiếu biến môi trường DATABASE_URL trỏ tới Supabase PostgreSQL.');
  process.exit(1);
}

const pool = new Pool({
  connectionString: process.env.DATABASE_URL,
  ssl: { rejectUnauthorized: false }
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
async function initDatabaseSchema() {
  await pool.query(`
    CREATE TABLE IF NOT EXISTS users (
      id BIGSERIAL PRIMARY KEY,
      username TEXT NOT NULL UNIQUE,
      nickname TEXT NOT NULL DEFAULT '',
      merit INTEGER NOT NULL DEFAULT 0,
      sweeps INTEGER NOT NULL DEFAULT 0,
      last_fortune_year INTEGER,
      created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
    );

    CREATE TABLE IF NOT EXISTS settings (
      key TEXT PRIMARY KEY,
      value TEXT NOT NULL
    );

    CREATE TABLE IF NOT EXISTS chat_messages (
      id BIGSERIAL PRIMARY KEY,
      username TEXT NOT NULL,
      display_name TEXT NOT NULL,
      rank_label TEXT NOT NULL,
      message TEXT NOT NULL,
      created_at BIGINT NOT NULL
    );

    INSERT INTO settings (key, value)
    VALUES ('current_track', 'zen.mp3')
    ON CONFLICT (key) DO NOTHING;
  `);
}

async function getCurrentTrack() {
  const res = await pool.query("SELECT value FROM settings WHERE key = 'current_track'");
  return res.rows[0] ? res.rows[0].value : 'zen.mp3';
}

async function setCurrentTrack(track) {
  await pool.query(
    `INSERT INTO settings (key, value) VALUES ('current_track', $1)
     ON CONFLICT (key) DO UPDATE SET value = EXCLUDED.value`,
    [track]
  );
}

async function getUserByUsername(rawUsername) {
  const res = await pool.query(
    'SELECT * FROM users WHERE LOWER(username) = LOWER($1) LIMIT 1',
    [rawUsername]
  );
  return res.rows[0] || null;
}

async function findSoleAbbotUsername() {
  const res = await pool.query(
    'SELECT username, merit FROM users ORDER BY merit DESC, id ASC LIMIT 1'
  );
  const topUser = res.rows[0];
  if (topUser && topUser.merit >= 500) {
    return topUser.username.toLowerCase();
  }
  return null;
}

function getRankInfo(userRow, abbotUsername) {
  const isAbbot = Boolean(abbotUsername && userRow.username.toLowerCase() === abbotUsername);
  if (isAbbot) {
    return {
      isAbbot: true,
      rankKey: 'abbot',
      title: '👑 Sư Trụ Trì',
      outfit: 'abbot',
      pointsPerSweep: 25
    };
  }
  if (userRow.merit >= 200) {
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
  const res = await pool.query(
    'SELECT username, nickname, merit, sweeps FROM users ORDER BY merit DESC, sweeps DESC, id ASC LIMIT 15'
  );
  return res.rows.map((r, idx) => {
    const rank = getRankInfo(r, abbotUsername);
    return {
      position: idx + 1,
      username: r.username,
      nickname: r.nickname,
      displayName: r.nickname ? `${r.nickname} (${r.username})` : r.username,
      merit: r.merit,
      sweeps: r.sweeps,
      title: rank.title,
      isAbbot: rank.isAbbot
    };
  });
}

async function getRecentChatMessages() {
  const res = await pool.query(
    `SELECT username, display_name AS "displayName", rank_label AS "rankLabel", message, created_at AS time
     FROM chat_messages ORDER BY id DESC LIMIT 50`
  );
  return res.rows.reverse();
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
      p.merit = dbUser.merit;
      p.sweeps = dbUser.sweeps;
      p.nickname = dbUser.nickname;
      p.displayName = dbUser.nickname ? `${dbUser.nickname} (${dbUser.username})` : dbUser.username;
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
        socket.emit('loginError', 'Vui lòng nhập tên tài khoản (username) đã tạo trên Supabase SQL.');
        return;
      }

      const dbUser = await getUserByUsername(rawUsername);
      if (!dbUser) {
        socket.emit('loginError', `Tài khoản "${rawUsername}" chưa có trên Supabase. Vui lòng tạo trước trên bảng users.`);
        return;
      }

      const alreadyOnline = Object.values(gameState.players).some(
        (p) => p.username.toLowerCase() === dbUser.username.toLowerCase()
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
        nickname: dbUser.nickname,
        displayName: dbUser.nickname ? `${dbUser.nickname} (${dbUser.username})` : dbUser.username,
        title: rank.title,
        outfit: rank.outfit,
        isAbbot: rank.isAbbot,
        merit: dbUser.merit,
        sweeps: dbUser.sweeps,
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
      socket.emit('loginError', 'Lỗi kết nối cơ sở dữ liệu Supabase.');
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

      const newMerit = dbUser.merit + rankBefore.pointsPerSweep;
      const newSweeps = dbUser.sweeps + 1;

      await pool.query(
        'UPDATE users SET merit = $1, sweeps = $2 WHERE id = $3',
        [newMerit, newSweeps, dbUser.id]
      );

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
      if (dbUser.last_fortune_year === currentYear) {
        socket.emit('fortuneError', `Năm ${currentYear} bạn đã gieo quẻ rồi.`);
        return;
      }

      const picked = NEW_YEAR_FORTUNES[Math.floor(Math.random() * NEW_YEAR_FORTUNES.length)];
      const updatedMerit = dbUser.merit + picked.bonusMerit;

      await pool.query(
        'UPDATE users SET merit = $1, last_fortune_year = $2 WHERE id = $3',
        [updatedMerit, currentYear, dbUser.id]
      );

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
      if (!p || !abbotUsername || p.username.toLowerCase() !== abbotUsername) {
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
    }
  });

  socket.on('abbotSetNickname', async (payload) => {
    try {
      const p = gameState.players[socket.id];
      const abbotUsername = await findSoleAbbotUsername();
      if (!p || !abbotUsername || p.username.toLowerCase() !== abbotUsername) {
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

      await pool.query('UPDATE users SET nickname = $1 WHERE id = $2', [newNickname, targetDb.id]);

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
      await pool.query(
        `INSERT INTO chat_messages (username, display_name, rank_label, message, created_at)
         VALUES ($1, $2, $3, $4, $5)`,
        [p.username, p.displayName, p.title, text, now]
      );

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
initDatabaseSchema()
  .then(() => {
    server.listen(PORT, () => {
      console.log(`🛕 Thiền Viện Tự Tâm (Supabase) chạy tại cổng ${PORT}`);
    });
  })
  .catch((err) => {
    console.error('❌ Khởi tạo bảng Supabase thất bại:', err);
    process.exit(1);
  });