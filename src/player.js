// src/player.js — адаптер плеера Rutube (embed + postMessage API).
// Один iframe на всю ленту; события плеера → колбэки приложения.
// Стоп клипа делается по времени плеера (player:currentTime), НЕ через stopTime в URL.

import { buildEmbedUrl } from './core.js';

const RUTUBE_RE = /^https:\/\/(www\.)?rutube\.ru$/;

export function createRutubeAdapter(iframe, { win = window } = {}) {
  const handlers = new Map(); // тип события → Set(fn)
  const pending = [];         // команды, отправленные до player:ready
  let ready = false;
  let destroyed = false;
  let adPlaying = false;

  function emit(type, payload) {
    const set = handlers.get(type);
    if (!set) return;
    for (const fn of [...set]) {
      try { fn(payload); } catch (e) { console.error('[player] handler error', e); }
    }
  }

  function onMessage(ev) {
    if (destroyed || ev.source !== iframe.contentWindow) return;
    if (!RUTUBE_RE.test(ev.origin)) return;
    let msg = ev.data;
    if (typeof msg === 'string') {
      try { msg = JSON.parse(msg); } catch { return; }
    }
    if (!msg || typeof msg !== 'object' || typeof msg.type !== 'string') return;
    const data = msg.data || {};
    switch (msg.type) {
      case 'player:ready':
        ready = true;
        while (pending.length) {
          const [type, payload] = pending.shift();
          rawSend(type, payload);
        }
        emit('ready', data);
        break;
      case 'player:changeState': {
        const s = String(data.state || '');
        if (s === 'playing') emit('state', 'playing');
        else if (s === 'paused' || s === 'pause') emit('state', 'paused');
        else if (s === 'buffering') emit('state', 'buffering');
        else if (s === 'seeking') emit('state', 'seeking');
        else if (s === 'completed' || s === 'stopped') emit('ended', data);
        break;
      }
      case 'player:currentTime': {
        const t = Number(data.time ?? data.currentTime);
        if (Number.isFinite(t)) emit('time', t);
        break;
      }
      case 'player:playComplete':
        emit('ended', data);
        break;
      case 'player:rollState': // реклама: state = 'play' | 'complete'
        adPlaying = data.state === 'play';
        emit('ad', adPlaying);
        break;
      case 'player:adStart':
        adPlaying = true;
        emit('ad', true);
        break;
      case 'player:adEnd':
        adPlaying = false;
        emit('ad', false);
        break;
      case 'player:error':
        emit('error', data);
        break;
      default:
        break;
    }
  }

  function rawSend(type, payload = {}) {
    if (destroyed || !iframe.contentWindow) return;
    // Документация Rutube: postMessage(JSON.stringify({type, data}), '*')
    iframe.contentWindow.postMessage(JSON.stringify({ type, data: payload }), '*');
  }

  function send(type, payload = {}) {
    if (destroyed) return;
    if (!ready) { pending.push([type, payload]); return; }
    rawSend(type, payload);
  }

  win.addEventListener('message', onMessage);

  const api = {
    on(type, fn) {
      if (!handlers.has(type)) handlers.set(type, new Set());
      handlers.get(type).add(fn);
      return () => handlers.get(type)?.delete(fn);
    },
    /** Загрузить ролик с нужной секунды. Резолвится по player:ready, реджектится по таймауту/ошибке. */
    load(video, { startSec = 0, timeoutMs = 15000 } = {}) {
      ready = false;
      adPlaying = false;
      pending.length = 0;
      iframe.src = buildEmbedUrl(video, { startSec });
      return new Promise((resolve, reject) => {
        let settled = false;
        const finish = (fn, arg) => {
          if (settled) return;
          settled = true;
          win.clearTimeout(timer);
          offReady();
          offError();
          fn(arg);
        };
        const timer = win.setTimeout(() => finish(reject, new Error('player:ready timeout')), timeoutMs);
        const offReady = api.on('ready', () => finish(resolve));
        const offError = api.on('error', (d) => finish(reject, new Error('player:error ' + JSON.stringify(d))));
      });
    },
    play() { send('player:play'); },
    pause() { send('player:pause'); },
    seekTo(sec) { send('player:setCurrentTime', { time: Math.max(0, Math.round(Number(sec) || 0)) }); },
    unmute() { send('player:unMute'); },
    mute() { send('player:mute'); },
    isAd() { return adPlaying; },
    isReady() { return ready; },
    /** Сброс: остановить звук и выгрузить текущий ролик. */
    clear() {
      ready = false;
      adPlaying = false;
      pending.length = 0;
      try { iframe.src = 'about:blank'; } catch { /* noop */ }
    },
    destroy() {
      destroyed = true;
      win.removeEventListener('message', onMessage);
      this.clear();
      handlers.clear();
    },
  };

  return api;
}
