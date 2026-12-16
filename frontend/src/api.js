const RAW_API_BASE = (import.meta.env.VITE_API_BASE || "").trim();
const API_BASE = (/^https?:\/\/[a-zA-Z0-9.-]+(:\d+)?$/.test(RAW_API_BASE)
  ? RAW_API_BASE
  : "https://smartfare-vn3w.onrender.com"
).replace(/\/$/, "");
const REQUEST_TIMEOUT_MS = 30000;

async function fetchWithTimeout(url, options, timeoutMs = REQUEST_TIMEOUT_MS) {
  const controller = new AbortController();
  const timeoutId = window.setTimeout(() => controller.abort(), timeoutMs);
  try {
    return await fetch(url, { ...options, signal: controller.signal });
  } catch (error) {
    if (controller.signal.aborted) {
      throw new Error("The server is taking longer than expected. Please try again.");
    }
    throw error;
  } finally {
    window.clearTimeout(timeoutId);
  }
}

export async function apiRequest(path, options) {
  const method = (options && options.method) || "GET";
  const body = options && options.body ? options.body : null;
  const token = options && options.token ? options.token : null;
  const timeoutMs = Number.isFinite(options && options.timeoutMs)
    ? options.timeoutMs
    : REQUEST_TIMEOUT_MS;
  const headers = { "Content-Type": "application/json" };
  if (token) {
    headers["Authorization"] = "Bearer " + token;
  }
  const res = await fetchWithTimeout(API_BASE + path, {
    method: method,
    headers: headers,
    body: body ? JSON.stringify(body) : null,
  }, timeoutMs);
  const data = await res.json().catch(function () { return {}; });
  if (!res.ok) {
    const error = new Error(data.detail || ("Request failed (" + res.status + ")"));
    error.status = res.status;
    throw error;
  }
  return data;
}

export async function downloadBookingPdf(pnr, token) {
  const res = await fetchWithTimeout(API_BASE + "/api/bookings/" + encodeURIComponent(pnr) + "/pdf", {
    headers: { Authorization: "Bearer " + token },
  });
  if (!res.ok) {
    const err = await res.json().catch(function () { return {}; });
    throw new Error(err.detail || "PDF download failed");
  }
  const blob = await res.blob();
  const url = window.URL.createObjectURL(blob);
  const a = document.createElement("a");
  a.href = url;
  a.download = "SmartFare_" + pnr + ".pdf";
  document.body.appendChild(a);
  a.click();
  a.remove();
  window.URL.revokeObjectURL(url);
}
