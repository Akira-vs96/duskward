import http from 'http';
import next from 'next';
import { Server as SocketIOServer } from 'socket.io';
import { attachGameSocketHandlers } from './src/game/engine';

const dev = process.env.NODE_ENV !== 'production';
const port = Number(process.env.PORT || 3000);
const hostname = '0.0.0.0';

const app = next({ dev, hostname, port });
const handle = app.getRequestHandler();

app.prepare().then(() => {
  const server = http.createServer((req, res) => {
    const urlPath = (req.url || '/').split('?')[0];

    // Free Tier friendly health check: NEVER touches Prisma / Neon
    if (urlPath === '/health') {
      res.writeHead(200, { 'Content-Type': 'application/json; charset=utf-8' });
      res.end(
        JSON.stringify({
          status: 'ok',
          uptime: Math.floor(process.uptime()),
          ts: Date.now(),
        })
      );
      return;
    }

    handle(req, res);
  });

  const io = new SocketIOServer(server, {
    cors: {
      origin: '*',
      methods: ['GET', 'POST'],
    },
    transports: ['websocket', 'polling'],
    pingInterval: 20000,
    pingTimeout: 25000,
  });

  attachGameSocketHandlers(io);

  server.listen(port, hostname, () => {
    console.log(`> Duskward server ready on http://${hostname}:${port} (dev=${dev})`);
  });
});
