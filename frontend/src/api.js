const API_BASE = (import.meta.env.VITE_API_BASE || "http://127.0.0.1:8000").replace(/\/$/, "");

export async function apiRequest(path, options) {
  const method = (options && options.method) || "GET";
  const body = options && options.body ? options.body : null;
  const token = options && options.token ? options.token : null;
  const headers = { "Content-Type": "application/json" };
  if (token) {
    headers["Authorization"] = "Bearer " + token;
  }
  const res = await fetch(API_BASE + path, {
    method: method,
    headers: headers,
    body: body ? JSON.stringify(body) : null,
  });
  const data = await res.json().catch(function () { return {}; });
  if (!res.ok) {
    throw new Error(data.detail || ("Request failed (" + res.status + ")"));
  }
  return data;
}

export async function downloadBookingPdf(pnr, token) {
  const res = await fetch(API_BASE + "/api/bookings/" + encodeURIComponent(pnr) + "/pdf", {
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
