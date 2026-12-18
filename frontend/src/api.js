const token = document.querySelector('meta[name="dawn-token"]')?.content ?? '';

export class ApiError extends Error {
  constructor(code, message, details = null) {
    super(message);
    this.name = 'ApiError';
    this.code = code;
    this.details = details;
  }
}

async function request(method, path, { body = undefined, headers = {}, raw = false } = {}) {
  const init = {
    method,
    headers: {
      'x-dawn-token': token,
      ...(body !== undefined && !raw ? { 'content-type': 'application/json' } : {}),
      ...headers,
    },
  };
  if (body !== undefined) init.body = raw ? body : JSON.stringify(body);
  const res = await fetch(path, init);
  const text = await res.text();
  let data = null;
  if (text) {
    try {
      data = JSON.parse(text);
    } catch {
      data = text;
    }
  }
  if (!res.ok) {
    throw new ApiError(data?.error?.code ?? 'ERROR', data?.error?.message ?? `Falha HTTP ${res.status}`, data?.error?.details ?? null);
  }
  return data;
}

export const api = {
  get: (path) => request('GET', path),
  post: (path, body) => request('POST', path, { body }),
  patch: (path, body) => request('PATCH', path, { body }),
  put: (path, body) => request('PUT', path, { body }),
  del: (path) => request('DELETE', path),
  /** Uploads raw file bytes with metadata headers. */
  async upload(path, file, headers = {}) {
    const buffer = await file.arrayBuffer();
    return request('POST', path, {
      body: buffer,
      raw: true,
      headers: {
        'content-type': 'application/octet-stream',
        'x-file-name': encodeURIComponent(file.name),
        'x-declared-mime': file.type ?? '',
        ...headers,
      },
    });
  },
  async uploadBuffer(path, buffer, fileName, headers = {}) {
    return request('POST', path, {
      body: buffer,
      raw: true,
      headers: {
        'content-type': 'application/octet-stream',
        'x-file-name': encodeURIComponent(fileName),
        ...headers,
      },
    });
  },
  async download(path, fallbackName = 'download') {
    const res = await fetch(path, { headers: { 'x-dawn-token': token } });
    if (!res.ok) {
      let message = `Falha HTTP ${res.status}`;
      try {
        message = (await res.json())?.error?.message ?? message;
      } catch {
        /* keep default */
      }
      throw new ApiError('ERROR', message);
    }
    const disposition = res.headers.get('content-disposition') ?? '';
    const name = /filename="([^"]+)"/.exec(disposition)?.[1] ?? fallbackName;
    const blob = await res.blob();
    const url = URL.createObjectURL(blob);
    const anchor = document.createElement('a');
    anchor.href = url;
    anchor.download = name;
    document.body.appendChild(anchor);
    anchor.click();
    anchor.remove();
    setTimeout(() => URL.revokeObjectURL(url), 2000);
  },
};
