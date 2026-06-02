const express = require('express');
const http = require('http');
const { Server } = require('socket.io');
const cors = require('cors');

const app = express();
app.use(cors());

const server = http.createServer(app);

// Initialize Socket.io and allow your React app to connect to it
const io = new Server(server, {
  cors: {
    origin: '*', // In production, change this to your React app's URL
    methods: ['GET', 'POST']
  }
});

// Server Memory: Keep track of all players currently connected
const players = {};

io.on('connection', (socket) => {
  console.log(`[+] Player connected: ${socket.id}`);

  // 1. Read the invite variables sent from React
  const roomId = socket.handshake.query.room;
  const character = socket.handshake.query.character;

  if (!roomId || !character) {
    console.log('[-] Connection rejected: Missing room or character data');
    socket.disconnect();
    return;
  }

  // 2. Put the player into their specific game room
  socket.join(roomId);

  // 3. Save their initial state in the server's memory
  players[socket.id] = {
    roomId: roomId,
    character: character,
    position: { x: 0, y: 0, z: 0 },
    rotation: 0
  };

  // 4. Tell the NEW player about anyone already in the room
  const playersInRoom = {};
  for (const [id, player] of Object.entries(players)) {
    if (player.roomId === roomId && id !== socket.id) {
      playersInRoom[id] = player;
    }
  }
  socket.emit('currentPlayers', playersInRoom);

  // 5. Tell the OTHER player in the room that someone just joined
  socket.to(roomId).emit('playerJoined', {
    id: socket.id,
    character: character,
    position: players[socket.id].position
  });

  // 6. Listen for Movement from this player
  socket.on('move', (movementData) => {
    // Update server memory
    players[socket.id].position = movementData.position;
    players[socket.id].rotation = movementData.rotation;

    // Broadcast the movement to everyone ELSE in the room
    // Using volatile means if a packet drops, it won't crash the server trying to resend it
    socket.volatile.to(roomId).emit('playerMoved', {
      id: socket.id,
      position: movementData.position,
      rotation: movementData.rotation
    });
  });

  // 7. Handle Disconnects (Player closes the tab)
  socket.on('disconnect', () => {
    console.log(`[-] Player disconnected: ${socket.id}`);
    
    // Tell the room this player left so their model disappears
    socket.to(roomId).emit('playerLeft', socket.id);
    
    // Delete from memory
    delete players[socket.id];
  });
});
const PORT = process.env.PORT || 4000;
server.listen(PORT, () => {
  console.log(`🚀 Multiplayer Server running on http://localhost:${PORT}`);
});
