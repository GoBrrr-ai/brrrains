// src/llm-stream.js — the streamed chat completion: SSE delta assembly with
// reasoning tokens (reasoning_content | reasoning), tool-call accretion by
// index, and a non-streaming json fallback for servers without SSE. Pure:
// fetch is injectable; the settings service is passed in by every caller.
// The chat console (plugins/chat.js) paints deltas as they land.

/** Tolerant JSON parse of an accumulated tool-call argument string.
 * Returns {} on empty; the object when it parses; retries a torn tail by
 * closing it. Never throws. */
export function parseArgs(s) {
  if (!s || typeof s !== 'string') return {};
  try { const v = JSON.parse(s); return v && typeof v === 'object' ? v : {}; } catch { /* torn tail */ }
  const pad = s.trimEnd().replace(/,+$/, '');
  for (const tail of ['}', ']']) {
    try { const v = JSON.parse(pad + tail); return v && typeof v === 'object' ? v : {}; } catch { /* next closer */ }
  }
  return {};
}

/** Incremental SSE body parser. feed(chunk); onData(obj) per data json line,
 * onDone() at the sentinel. Buffers partial lines across chunk boundaries
 * (the tcp cut is never where you want it); flushTail drains a final line
 * that lacks its newline. */
export function sseParser(onData, onDone = () => {}) {
  let buf = '';
  const feed = (chunk) => {
    buf += chunk;
    for (;;) {
      const nl = buf.search(/\r?\n/);
      if (nl < 0) break;
      const raw = buf.slice(nl).match(/^\r?\n/)[0];
      const line = buf.slice(0, nl).replace(/\r$/, '');
      buf = buf.slice(nl + raw.length);
      if (!line.startsWith('data:')) continue; // events/comments ignored
      const payload = line.slice(5).trim();
      if (payload === '[DONE]') { onDone(); continue; }
      if (!payload) continue;
      try { onData(JSON.parse(payload)); } catch { /* a torn line waits for no one */ }
    }
  };
  feed.flushTail = () => {
    const t = buf;
    buf = '';
    if (t.trim()) feed(t + '\n');
  };
  return feed;
}

/** One streamed chat-completions round. Callbacks fire as deltas land:
 * onDelta(text) the content; onReason(text) the reasoning (the
 * reasoning_content key, glm-style, else plain reasoning); onTool the
 * tool-call deltas. Resolves with content, reasoning, toolCalls, finish.
 * Non-event-stream replies fall back to one-shot json so SSE-less servers
 * still work (the content arrives whole, once). */
export async function streamChat({
  S, messages, tools, temperature = 0.4, maxTokens = 0, signal, fetchImpl,
  onDelta = () => {}, onReason = () => {}, onTool = () => {},
}) {
  const base = String(S.get('llm.baseUrl') ?? '').trim().replace(/\/+$/, '');
  if (!base) throw new Error('no endpoint — menu, settings, ai');
  const headers = { 'Content-Type': 'application/json' };
  const key = String(S.get('llm.apiKey') ?? '').trim();
  if (key) headers.Authorization = 'Bearer ' + key;
  const body = {
    model: String(S.get('llm.model') ?? 'llm'),
    messages,
    temperature,
    stream: true,
  };
  if (maxTokens) body.max_tokens = maxTokens;
  if (tools && tools.length) body.tools = tools; // CR N1: the dup assignment
  const doFetch = fetchImpl ?? globalThis.fetch;
  const resp = await doFetch(base + '/chat/completions', {
    method: 'POST', headers, body: JSON.stringify(body), signal,
  });
  if (!resp.ok) {
    let word = 'HTTP ' + resp.status;
    try { const j = await resp.json(); word = j.error?.message ?? JSON.stringify(j).slice(0, 140); } catch { /* status only */ }
    throw new Error('llm ' + String(word).slice(0, 160));
  }

  const out = { content: '', reasoning: '', toolCalls: [], finish: null };
  const slotFor = (i) => {
    let slot = out.toolCalls.find((t) => t.index === i);
    if (!slot) { slot = { index: i, id: '', name: '', arguments: '' }; out.toolCalls.push(slot); }
    return slot;
  };
  const ctype = String(resp.headers?.get?.('content-type') ?? '');
  if (!ctype.includes('event-stream')) {
    // the fallback: a plain json completion, painted once
    const j = await resp.json();
    const msg = j.choices?.[0]?.message ?? {};
    out.finish = j.choices?.[0]?.finish_reason ?? 'stop';
    const r0 = msg.reasoning_content ?? msg.reasoning;
    if (typeof r0 === 'string' && r0) { out.reasoning = r0; onReason(r0); }
    if (msg.content) { out.content = String(msg.content); onDelta(out.content); }
    const arr = msg.tool_calls ?? [];
    for (let k = 0; k < arr.length; k++) {
      const tc = arr[k];
      const idx = tc.index ?? k;
      const slot = slotFor(idx);
      if (tc.id) slot.id = tc.id;
      if (tc.function?.name && !slot.name) slot.name = tc.function.name;
      const frag = tc.function?.arguments ?? '';
      if (frag) slot.arguments += frag;
      onTool({ index: idx, id: slot.id, name: slot.name, argument: frag });
    }
    for (const tc of out.toolCalls) if (!tc.id) tc.id = 'call_' + tc.index; // the json path normalizes too (CR I3)
    for (const tc of out.toolCalls) delete tc.index;
    return out;
  }

  // the stream: byte-accurate decode; the parser owns the framing
  const reader = resp.body.getReader();
  const dec = new TextDecoder();
  const feed = sseParser((obj) => {
    const ch = obj.choices?.[0];
    if (!ch) return;
    if (ch.finish_reason) out.finish = ch.finish_reason;
    const d = ch.delta ?? {};
    const r = d.reasoning_content ?? d.reasoning;
    if (typeof r === 'string' && r) { out.reasoning += r; onReason(r); }
    if (typeof d.content === 'string' && d.content) { out.content += d.content; onDelta(d.content); }
    for (const tc of d.tool_calls ?? []) {
      const i = tc.index ?? 0;
      const slot = slotFor(i);
      if (tc.id) slot.id = tc.id;
      const nm = tc.function?.name;
      if (nm && !slot.name) slot.name = nm; // re-sent names: first wins
      const frag = tc.function?.arguments ?? '';
      if (frag) slot.arguments += frag;
      if (tc.id || nm || frag) onTool({ index: i, id: slot.id, name: slot.name, argument: frag });
    }
  });
  for (;;) {
    const rd = await reader.read();
    if (rd.done) break;
    feed(dec.decode(rd.value, { stream: true }));
  }
  feed(dec.decode());
  feed.flushTail();
  for (const tc of out.toolCalls) if (!tc.id) tc.id = 'call_' + tc.index; // index-only servers
  for (const tc of out.toolCalls) delete tc.index;
  return out;
}