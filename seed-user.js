const express = require('express');
const http = require('http');
const { Server } = require('socket.io');
const path = require('path');
const fs = require('fs');
const Database = require('better-sqlite3');

const app = express();
const server = http.createServer(app);
const io = new Server(server, { cors: { origin: '*' } });

app.use(express.static(path.join(__dirname, 'public')));

// ==================== KHỞI TẠO SQLITE DATABASE ====================
const DB_PATH = path.join(__dirname, 'thien_vien.db');
const db = new Database(DB_PATH);

db.exec(`
  PRAGMA journal_mode = WAL;

  CREATE TABLE IF NOT EXISTS users (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    username TEXT NOT NULL UNIQUE COLLATE NOCASE,
    nickname TEXT NOT NULL DEFAULT '',
    merit INTEGER NOT NULL DEFAULT 0,
    sweeps INTEGER NOT NULL DEFAULT 0,
    last_fortune_year INTEGER DEFAULT NULL,
    created_at DATETIME DEFAULT CURRENT_TIMESTAMP
  );

  CREATE TABLE IF NOT EXISTS settings (
    key TEXT PRIMARY KEY,
    value TEXT NOT NULL
  );

  CREATE TABLE IF NOT EXISTS chat_messages (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    username TEXT NOT NULL,
    display_name TEXT NOT NULL,
    rank_label TEXT NOT NULL,
    message TEXT NOT NULL,
    created_at INTEGER NOT NULL
  );
`);

// Khởi tạo nhạc mặc định nếu chưa có trong settings
const existingTrack = db.prepare("SELECT value FROM settings WHERE key = 'current_track'").get();
if (!existingTrack) {
  db.prepare("INSERT INTO settings (key, value) VALUES ('current_track', 'zen.mp3')").run();
}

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

// Vị trí Cây Hái Quẻ trên sân (nửa dưới màn hình)
const FORTUNE_TREE = {
  x: 930,
  y: 390,
  radius: 75
};

// ==================== HÀM HỖ TRỢ SQL & CẤP BẬC ====================
function getCurrentTrack() {
  const row = db.prepare("SELECT value FROM settings WHERE key = 'current_track'").get();
  return row ? row.value : 'zen.mp3';
}

function setCurrentTrack(track) {
  db.prepare(`
    INSERT INTO settings (key, value) VALUES ('current_track', ?)
    ON CONFLICT(key) DO UPDATE SET value = excluded.value
  `).run(track);
}

// Tìm user có điểm công đức cao nhất trong toàn database (>= 500 mới đủ tư cách Trụ Trì)
function findSoleAbbotUsername() {
  const topUser = db.prepare('SELECT username, merit FROM users ORDER BY merit DESC, id ASC LIMIT 1').get();
  if (topUser && topUser.merit >= 500) {
    return topUser.username.toLowerCase();
  }
  return null;
}

function getRankInfo(userRow, abbotUsername) {
  const isAbbot = abbotUsername && userRow.username.toLowerCase() === abbotUsername;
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

function getLeaderboard(abbotUsername) {
  const rows = db.prepare('SELECT username, nickname, merit, sweeps FROM users ORDER BY merit DESC, sweeps DESC, id ASC LIMIT 15').all();
  return rows.map((r, idx) => {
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

function getRecentChatMessages() {
  return db.prepare('SELECT username, display_name AS displayName, rank_label AS rankLabel, message, created_at AS time FROM chat_messages ORDER BY id DESC LIMIT 50').all().reverse();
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
  if (!tracks.some(t => t.value === 'zen.mp3')) {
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

// Đồng bộ lại cấp bậc của tất cả người chơi đang online khi điểm thay đổi
function refreshAllRanksAndBroadcast() {
  const abbotUsername = findSoleAbbotUsername();
  const leaderboard = getLeaderboard(abbotUsername);

  for (const sid of Object.keys(gameState.players)) {
    const p = gameState.players[sid];
    const dbUser = db.prepare('SELECT * FROM users WHERE username = ?').get(p.username);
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

const gameState = {
  players: {} // key: socket.id
};

// ==================== XỬ LÝ SOCKET.IO ====================
io.on('connection', (socket) => {
  // Đăng nhập bằng tài khoản đã được tạo sẵn trên Database SQL (không trùng lặp)
  socket.on('loginUser', (data) => {
    const rawUsername = (data && data.username ? data.username : '').trim();

    if (!rawUsername) {
      socket.emit('loginError', 'Vui lòng nhập tên tài khoản (username) đã được tạo trên hệ thống SQL.');
      return;
    }

    // Kiểm tra user có tồn tại trong bảng users của SQL không
    const dbUser = db.prepare('SELECT * FROM users WHERE username = ?').get(rawUsername);
    if (!dbUser) {
      socket.emit('loginError', `Tài khoản "${rawUsername}" chưa có trên cơ sở dữ liệu SQL. Vui lòng tạo tài khoản trên SQL trước khi vào thiền viện.`);
      return;
    }

    // Ngăn 1 tài khoản unique đăng nhập trùng lặp 2 phiên cùng lúc
    const alreadyOnline = Object.values(gameState.players).some(
      (p) => p.username.toLowerCase() === dbUser.username.toLowerCase()
    );
    if (alreadyOnline) {
      socket.emit('loginError', `Tài khoản "${dbUser.username}" đang ở trong thiền viện. Mỗi tài khoản là duy nhất, không thể đăng nhập trùng.`);
      return;
    }

    const abbotUsername = findSoleAbbotUsername();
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

    socket.emit('loginSuccess', {
      playerId: socket.id,
      players: gameState.players,
      leaderboard: getLeaderboard(abbotUsername),
      abbotUsername,
      currentTrack: getCurrentTrack(),
      availableTracks: listAvailableTracks(),
      chatMessages: getRecentChatMessages(),
      fortuneTree: FORTUNE_TREE
    });

    socket.broadcast.emit('playerJoined', gameState.players[socket.id]);
    io.emit('leaderboardUpdate', getLeaderboard(abbotUsername));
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

  socket.on('sweepLeaf', (leafId) => {
    const p = gameState.players[socket.id];
    if (!p) return;

    const leafIndex = p.leaves.findIndex((l) => l.id === leafId);
    if (leafIndex === -1) return;

    p.leaves.splice(leafIndex, 1);
    p.leaves.push(createRandomLeaf());

    const dbUser = db.prepare('SELECT * FROM users WHERE username = ?').get(p.username);
    if (!dbUser) return;

    const abbotBefore = findSoleAbbotUsername();
    const rankBefore = getRankInfo(dbUser, abbotBefore);

    const newMerit = dbUser.merit + rankBefore.pointsPerSweep;
    const newSweeps = dbUser.sweeps + 1;

    db.prepare('UPDATE users SET merit = ?, sweeps = ? WHERE username = ?').run(newMerit, newSweeps, p.username);

    const abbotAfter = findSoleAbbotUsername();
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

    refreshAllRanksAndBroadcast();
  });

  // ==================== HÁI QUẺ NĂM MỚI ====================
  socket.on('drawNewYearFortune', () => {
    const p = gameState.players[socket.id];
    if (!p) return;

    const dist = Math.hypot(p.x - FORTUNE_TREE.x, p.y - FORTUNE_TREE.y);
    if (dist > FORTUNE_TREE.radius + 45) {
      socket.emit('fortuneError', 'Hãy di chuyển lại gần Cây Hái Quẻ Năm Mới để gieo quẻ!');
      return;
    }

    const dbUser = db.prepare('SELECT * FROM users WHERE username = ?').get(p.username);
    if (!dbUser) return;

    const currentYear = new Date().getFullYear();
    if (dbUser.last_fortune_year === currentYear) {
      socket.emit('fortuneError', `Năm ${currentYear} bạn đã gieo quẻ rồi. Xin hẹn năm sau hoặc giữ tâm thanh tịnh tu tập!`);
      return;
    }

    const picked = NEW_YEAR_FORTUNES[Math.floor(Math.random() * NEW_YEAR_FORTUNES.length)];
    const updatedMerit = dbUser.merit + picked.bonusMerit;

    db.prepare('UPDATE users SET merit = ?, last_fortune_year = ? WHERE username = ?')
      .run(updatedMerit, currentYear, p.username);

    socket.emit('fortuneResult', {
      year: currentYear,
      fortune: picked,
      newMerit: updatedMerit
    });

    io.emit('systemNotice', `🎋 ${p.displayName} vừa hái được "${picked.title}" tại Cây Quẻ Năm Mới (+${picked.bonusMerit} công đức)!`);
    refreshAllRanksAndBroadcast();
  });

  // ==================== QUYỀN CỦA SƯ TRỤ TRÌ DUY NHẤT ====================
  socket.on('abbotChangeTrack', (trackValue) => {
    const p = gameState.players[socket.id];
    const abbotUsername = findSoleAbbotUsername();
    if (!p || !abbotUsername || p.username.toLowerCase() !== abbotUsername) {
      socket.emit('abbotError', 'Chỉ Sư Trụ Trì duy nhất mới có quyền chọn bài nhạc cho toàn thiền viện.');
      return;
    }

    const cleanTrack = (trackValue || '').trim();
    if (!cleanTrack) return;

    setCurrentTrack(cleanTrack);
    io.emit('trackChanged', {
      track: cleanTrack,
      changedBy: p.displayName
    });
    io.emit('systemNotice', `🎵 Sư Trụ Trì ${p.displayName} đã đổi nhạc thiền sang: "${cleanTrack}".`);
  });

  socket.on('abbotSetNickname', (payload) => {
    const p = gameState.players[socket.id];
    const abbotUsername = findSoleAbbotUsername();
    if (!p || !abbotUsername || p.username.toLowerCase() !== abbotUsername) {
      socket.emit('abbotError', 'Chỉ Sư Trụ Trì duy nhất mới có quyền đặt biệt danh cho người khác.');
      return;
    }

    const targetUsername = (payload && payload.targetUsername ? payload.targetUsername : '').trim();
    const newNickname = (payload && payload.nickname ? payload.nickname : '').trim().slice(0, 30);

    if (!targetUsername) {
      socket.emit('abbotError', 'Vui lòng chọn người chơi cần đặt biệt danh.');
      return;
    }

    const targetDb = db.prepare('SELECT * FROM users WHERE username = ?').get(targetUsername);
    if (!targetDb) {
      socket.emit('abbotError', `Không tìm thấy người chơi "${targetUsername}" trong SQL.`);
      return;
    }

    db.prepare('UPDATE users SET nickname = ? WHERE username = ?').run(newNickname, targetDb.username);

    io.emit('systemNotice', `🏷️ Sư Trụ Trì đã đặt biệt danh "${newNickname || '(Xóa biệt danh)'}" cho ${targetDb.username}.`);
    refreshAllRanksAndBroadcast();
  });

  // ==================== CHAT LƯU SQL ====================
  socket.on('sendChatMessage', (rawMsg) => {
    const p = gameState.players[socket.id];
    if (!p) return;
    const text = (rawMsg || '').trim().slice(0, 150);
    if (!text) return;

    const now = Date.now();
    db.prepare(`
      INSERT INTO chat_messages (username, display_name, rank_label, message, created_at)
      VALUES (?, ?, ?, ?, ?)
    `).run(p.username, p.displayName, p.title, text, now);

    io.emit('newChatMessage', {
      username: p.username,
      displayName: p.displayName,
      rankLabel: p.title,
      message: text,
      time: now
    });
  });

  socket.on('disconnect', () => {
    if (gameState.players[socket.id]) {
      delete gameState.players[socket.id];
      io.emit('playerLeft', socket.id);
      io.emit('leaderboardUpdate', getLeaderboard(findSoleAbbotUsername()));
    }
  });
});

const PORT = process.env.PORT || 10000;
server.listen(PORT, () => {
  console.log(`🛕 Thiền Viện Tự Tâm (SQLite) chạy tại cổng ${PORT}`);
});