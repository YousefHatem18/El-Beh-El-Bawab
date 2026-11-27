const TOKEN_KEY = "bawab_access_token";

export function getToken() {
  return localStorage.getItem(TOKEN_KEY) || "";
}

export function setToken(token) {
  if (token) {
    localStorage.setItem(TOKEN_KEY, token);
  } else {
    localStorage.removeItem(TOKEN_KEY);
  }
}

export async function apiFetch(path, options = {}) {
  const token = getToken();
  const headers = { ...(options.headers || {}) };
  if (!(options.body instanceof FormData) && !headers["Content-Type"]) {
    headers["Content-Type"] = "application/json";
  }
  if (token) {
    headers["Authorization"] = `Bearer ${token}`;
  }
  const res = await fetch(`/api${path}`, {
    ...options,
    headers,
  });
  let data = null;
  const text = await res.text();
  try {
    data = text ? JSON.parse(text) : null;
  } catch {
    data = { detail: text };
  }
  if (!res.ok) {
    const err = new Error(data?.detail || `HTTP ${res.status}`);
    err.status = res.status;
    err.data = data;
    throw err;
  }
  return data;
}

export async function uploadFile(path, formData) {
  return apiFetch(path, {
    method: "POST",
    body: formData,
  });
}

export function connectRealtime(onMessage) {
  const token = getToken();
  if (!token) return null;
  const proto = window.location.protocol === "https:" ? "wss" : "ws";
  const ws = new WebSocket(`${proto}://${window.location.host}/api/notifications/ws?token=${encodeURIComponent(token)}`);
  let pingTimer = null;
  ws.onopen = () => {
    pingTimer = setInterval(() => {
      if (ws.readyState === WebSocket.OPEN) {
        ws.send("ping");
      }
    }, 25000);
  };
  ws.onmessage = (evt) => {
    try {
      const payload = JSON.parse(evt.data);
      if (payload?.event && payload.event !== "pong") {
        onMessage(payload);
      }
    } catch {
      // ignore malformed frames
    }
  };
  ws.onclose = () => {
    if (pingTimer) clearInterval(pingTimer);
  };
  return ws;
}
