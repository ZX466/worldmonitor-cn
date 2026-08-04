import { strict as assert } from 'node:assert';
import test from 'node:test';
import handler from './hls-proxy.js';

function makeRequest(query = '') {
  return new Request(`https://worldmonitor.app/api/hls-proxy${query}`);
}

function mockFetchOnce(impl) {
  const original = globalThis.fetch;
  globalThis.fetch = impl;
  return () => {
    globalThis.fetch = original;
  };
}

test('rejects missing or invalid url parameter', async () => {
  const missing = await handler(makeRequest());
  assert.equal(missing.status, 400);

  const invalid = await handler(makeRequest('?url=not-a-url'));
  assert.equal(invalid.status, 400);
});

test('rejects host not in whitelist', async () => {
  const restore = mockFetchOnce(async () => {
    throw new Error('should not be called');
  });
  try {
    const res = await handler(
      makeRequest('?url=' + encodeURIComponent('https://169.254.169.254/latest/meta-data/')),
    );
    assert.equal(res.status, 403);
    const body = await res.json();
    assert.match(body.error, /Host not allowed/);
  } finally {
    restore();
  }
});

test('rewrites m3u8 playlist lines through the proxy', async () => {
  const restore = mockFetchOnce(async () => {
    return new Response(
      [
        '#EXTM3U',
        '#EXT-X-STREAM-INF:PROGRAM-ID=1,BANDWIDTH=2000000',
        'https://112.27.235.94:8000/hls/1/index.m3u8',
        '#EXT-X-STREAM-INF:PROGRAM-ID=1,BANDWIDTH=1000000',
        'sub/playlist.m3u8',
      ].join('\n'),
      {
        status: 200,
        headers: { 'content-type': 'application/vnd.apple.mpegurl' },
      },
    );
  });
  try {
    const res = await handler(
      makeRequest('?url=' + encodeURIComponent('https://112.27.235.94:8000/hls/1/index.m3u8')),
    );
    assert.equal(res.status, 200);
    const text = await res.text();
    assert.match(text, /\/api\/hls-proxy\?url=/);
    assert.match(text, /sub%2Fplaylist\.m3u8/);
  } finally {
    restore();
  }
});

test('passes through non-playlist segments', async () => {
  const restore = mockFetchOnce(async () => {
    return new Response(Buffer.from([0x00, 0x01, 0xfe]), {
      status: 200,
      headers: { 'content-type': 'video/mp2t' },
    });
  });
  try {
    const res = await handler(
      makeRequest('?url=' + encodeURIComponent('https://112.27.235.94:8000/hls/1/seg0.ts')),
    );
    assert.equal(res.status, 200);
    assert.equal(res.headers.get('content-type'), 'video/mp2t');
    const buf = Buffer.from(await res.arrayBuffer());
    assert.deepEqual([...buf], [0x00, 0x01, 0xfe]);
  } finally {
    restore();
  }
});

test('rejects redirect to a disallowed host', async () => {
  let calls = 0;
  const restore = mockFetchOnce(async () => {
    calls += 1;
    return new Response(null, {
      status: 302,
      headers: { location: 'http://169.254.169.254/latest/meta-data/' },
    });
  });
  try {
    const res = await handler(
      makeRequest('?url=' + encodeURIComponent('https://112.27.235.94:8000/hls/1/index.m3u8')),
    );
    assert.equal(res.status, 502);
    const body = await res.json();
    assert.equal(body.error, 'Failed to fetch stream');
    assert.equal(calls, 1);
  } finally {
    restore();
  }
});

test('returns 504 on upstream timeout', async () => {
  const restore = mockFetchOnce(async () => {
    const controller = new AbortController();
    const err = new Error('aborted');
    err.name = 'AbortError';
    controller.abort(err);
    throw err;
  });
  try {
    const res = await handler(
      makeRequest('?url=' + encodeURIComponent('https://ls.qingting.fm/live/276.m3u8')),
    );
    assert.equal(res.status, 504);
    const body = await res.json();
    assert.equal(body.error, 'Stream timeout');
  } finally {
    restore();
  }
});