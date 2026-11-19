// Conexión con el servidor. Todas las escrituras van en JSON con el encabezado propio (defensa CSRF).
export class ApiError extends Error {
  constructor(status, message, data) {
    super(message);
    this.status = status;
    this.data = data;
  }
}

let onUnauthorized = () => {};
export const setUnauthorized = (fn) => (onUnauthorized = fn);

async function request(method, url, body) {
  const res = await fetch(url, {
    method,
    credentials: 'same-origin',
    headers: method === 'GET' ? {} : { 'Content-Type': 'application/json', 'X-Mandalay': '1' },
    body: method === 'GET' ? undefined : JSON.stringify(body ?? {}),
  });
  const type = res.headers.get('Content-Type') || '';
  if (!type.includes('application/json')) {
    if (!res.ok) throw new ApiError(res.status, `Error ${res.status}`);
    return res;
  }
  const data = await res.json();
  if (!res.ok) {
    if (res.status === 401 && !/^\/api\/(login|setup|me|status|demo-login)\b/.test(url)) onUnauthorized();
    throw new ApiError(res.status, data.error || `Error ${res.status}`, data);
  }
  return data;
}

export const api = {
  get: (url, params) => request('GET', params ? `${url}?${new URLSearchParams(Object.entries(params).filter(([, v]) => v !== undefined && v !== null && v !== ''))}` : url),
  post: (url, body) => request('POST', url, body),
  put: (url, body) => request('PUT', url, body),
  del: (url) => request('DELETE', url),
  action: (name, body) => request('POST', `/api/actions/${name}`, body),
};

// Descarga un archivo binario (Excel, CSV, respaldo).
export async function download(method, url, body, fallbackName = 'archivo') {
  const res = await fetch(url, { method, credentials: 'same-origin', headers: method === 'GET' ? {} : { 'Content-Type': 'application/json', 'X-Mandalay': '1' }, body: method === 'GET' ? undefined : JSON.stringify(body) });
  if (!res.ok) {
    let msg = `Error ${res.status}`;
    try {
      msg = (await res.json()).error || msg;
    } catch {}
    throw new ApiError(res.status, msg);
  }
  const disp = res.headers.get('Content-Disposition') || '';
  const m = disp.match(/filename\*=UTF-8''([^;]+)/) || disp.match(/filename="([^"]+)"/);
  const name = m ? decodeURIComponent(m[1]) : fallbackName;
  const blob = await res.blob();
  const a = document.createElement('a');
  a.href = URL.createObjectURL(blob);
  a.download = name;
  document.body.append(a);
  a.click();
  setTimeout(() => {
    URL.revokeObjectURL(a.href);
    a.remove();
  }, 1000);
}
