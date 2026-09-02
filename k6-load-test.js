import http from "k6/http";
import ws from "k6/ws";
import { check, sleep } from "k6";

export const options = {
  stages: [
    { duration: "30s", target: 100 },   // Ramp up
    { duration: "1m", target: 500 },    // Stress
    { duration: "30s", target: 1000 },  // Peak
    { duration: "1m", target: 0 },      // Ramp down
  ],
  thresholds: {
    http_req_duration: ["p(95)<500"],
    http_req_failed: ["rate<0.01"],
    ws_connecting: ["p(95)<200"],
  },
};

const BASE_URL = __ENV.BASE_URL || "https://flopram.onrender.com";
const WS_URL = __ENV.WS_URL || "wss://flopram.onrender.com";

function getToken() {
  // In real test, you'd login and get a token
  return __ENV.JWT_TOKEN || "";
}

export default function () {
  const token = getToken();
  const headers = { Authorization: `Bearer ${token}`, "Content-Type": "application/json" };

  // Health check
  let res = http.get(`${BASE_URL}/api/health`);
  check(res, { "health check 200": (r) => r.status === 200 });

  // Get chats
  res = http.get(`${BASE_URL}/api/chats`, { headers });
  check(res, { "get chats 200": (r) => r.status === 200 });

  // Search messages
  res = http.get(`${BASE_URL}/api/messages/search?q=test`, { headers });
  check(res, { "search 200": (r) => r.status === 200 });

  // WebSocket connection test
  ws.connect(`${WS_URL}/socket.io/?token=${token}&EIO=4&transport=websocket`, {}, (socket) => {
    socket.on("open", () => {
      check(socket, { "ws connected": () => true });
    });
    
    socket.on("message", (msg) => {
      // Handle incoming messages
    });
    
    socket.setTimeout(() => {
      socket.close();
    }, 5000);
  });

  sleep(1);
}

export function handleSummary(data) {
  return {
    "stdout": textSummary(data, { indent: " ", enableColors: true }),
    "summary.json": JSON.stringify(data),
  };
}