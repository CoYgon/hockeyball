const WebSocket = require('ws');
const http = require('http');

const PORT = process.env.PORT || 8080;

// Oda yapısı: { roomCode: { host: ws, guest: ws } }
const rooms = new Map();

function generateId() {
  return Math.random().toString(36).substring(2, 10);
}

function broadcastToRoom(roomCode, message, excludeWs = null) {
  const room = rooms.get(roomCode);
  if (!room) return;
  const data = JSON.stringify(message);
  if (room.host && room.host !== excludeWs && room.host.readyState === WebSocket.OPEN) {
    room.host.send(data);
  }
  if (room.guest && room.guest !== excludeWs && room.guest.readyState === WebSocket.OPEN) {
    room.guest.send(data);
  }
}

const server = http.createServer((req, res) => {
  res.writeHead(200, { 
    'Content-Type': 'text/plain', 
    'Access-Control-Allow-Origin': '*',
    'Access-Control-Allow-Methods': 'GET, POST, OPTIONS',
    'Access-Control-Allow-Headers': 'Content-Type'
  });
  res.end('Buz Hokeyi Pro - WebSocket Sunucusu Aktif\n');
});

const wss = new WebSocket.Server({ server });

wss.on('connection', (ws) => {
  ws.id = generateId();
  ws.currentRoom = null;
  ws.isHost = false;

  console.log(`[+] Yeni bağlantı: ${ws.id}`);

  ws.on('message', (raw) => {
    let msg;
    try {
      msg = JSON.parse(raw);
    } catch (e) {
      return;
    }

    const { type, room } = msg;

    if (type === 'create') {
      if (!room || room.length !== 6) {
        ws.send(JSON.stringify({ type: 'error', message: 'Geçersiz oda kodu' }));
        return;
      }
      if (rooms.has(room)) {
        ws.send(JSON.stringify({ type: 'error', message: 'Bu oda zaten var' }));
        return;
      }
      rooms.set(room, { host: ws, guest: null });
      ws.currentRoom = room;
      ws.isHost = true;
      console.log(`[ROOM ${room}] Oda oluşturuldu (host: ${ws.id})`);
      ws.send(JSON.stringify({ type: 'created', room }));
    }

    else if (type === 'join') {
      if (!room || room.length !== 6) {
        ws.send(JSON.stringify({ type: 'error', message: 'Geçersiz oda kodu' }));
        return;
      }
      const roomData = rooms.get(room);
      if (!roomData) {
        ws.send(JSON.stringify({ type: 'error', message: 'Oda bulunamadı' }));
        return;
      }
      if (roomData.guest) {
        ws.send(JSON.stringify({ type: 'error', message: 'Oda dolu' }));
        return;
      }
      roomData.guest = ws;
      ws.currentRoom = room;
      ws.isHost = false;
      console.log(`[ROOM ${room}] Misafir katıldı (${ws.id})`);

      // Her iki tarafa da oyunun başladığını bildir
      roomData.host.send(JSON.stringify({ type: 'joined', room, role: 'host' }));
      ws.send(JSON.stringify({ type: 'start', room, role: 'guest' }));
    }

    else if (type === 'state' || type === 'input' || type === 'goal' || type === 'reset') {
      const roomData = rooms.get(room);
      if (!roomData) return;
      const target = ws.isHost ? roomData.guest : roomData.host;
      if (target && target.readyState === WebSocket.OPEN) {
        target.send(JSON.stringify(msg));
      }
    }
  });

  ws.on('close', () => {
    console.log(`[-] Bağlantı kapandı: ${ws.id}`);
    if (ws.currentRoom) {
      const roomData = rooms.get(ws.currentRoom);
      if (roomData) {
        const other = ws.isHost ? roomData.guest : roomData.host;
        if (other && other.readyState === WebSocket.OPEN) {
          other.send(JSON.stringify({ type: 'error', message: 'Rakip ayrıldı' }));
        }
        rooms.delete(ws.currentRoom);
        console.log(`[ROOM ${ws.currentRoom}] Oda kapatıldı`);
      }
    }
  });

  ws.on('error', (err) => {
    console.log(`[!] Hata (${ws.id}):`, err.message);
  });
});

server.listen(PORT, () => {
  console.log(`========================================`);
  console.log(`  Buz Hokeyi Pro Sunucusu`);
  console.log(`  Port: ${PORT}`);
  console.log(`  ws://localhost:${PORT}`);
  console.log(`========================================`);
});
