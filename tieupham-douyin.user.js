// ==UserScript==
// @name         Tiểu Phàm Download — Douyin Browser Engine (100% Client)
// @namespace    https://tieupham.vn/
// @version      2.0.0
// @description  Kết nối trực tiếp trình duyệt người dùng với Douyin & CDN ByteDance (0% qua server, quét hết toàn bộ video kênh không kẹt 20 video).
// @author       Ngô Đại Hiếu — Tiểu Phàm VietSub PRO
// @match        https://tieupham-download.tieupham-download-web.workers.dev/*
// @match        https://hngo60378-cell.github.io/auto-video-editor-pro/*
// @match        http://localhost:*/*
// @match        http://127.0.0.1:*/*
// @grant        GM_xmlhttpRequest
// @grant        GM_download
// @connect      demo.douyin.wtf
// @connect      douyin.com
// @connect      iesdouyin.com
// @connect      zjcdn.com
// @connect      douyinvod.com
// @connect      *
// @run-at       document-start
// ==/UserScript==

(function () {
  "use strict";
  if (window.__TP_USERSCRIPT_BOUND__) return;
  window.__TP_USERSCRIPT_BOUND__ = true;

  let _dtkCookieReady = false;

  function sleep(ms) {
    return new Promise(function (resolve) { setTimeout(resolve, ms); });
  }

  function gmRequest(method, url, body, headers) {
    return new Promise(function (resolve, reject) {
      GM_xmlhttpRequest({
        method: method,
        url: url,
        data: body ? JSON.stringify(body) : undefined,
        headers: Object.assign({ "User-Agent": navigator.userAgent }, headers || {}),
        withCredentials: true,
        onload: function (res) {
          resolve({ status: res.status, text: res.responseText, headers: res.responseHeaders || "" });
        },
        onerror: function (err) {
          reject(new Error("Lỗi kết nối mạng trình duyệt: " + (err.error || "Unknown")));
        }
      });
    });
  }

  async function ensureSession(force) {
    if (_dtkCookieReady && !force) return;
    const demo = await gmRequest("GET", "https://demo.douyin.wtf/api/v1/auth/demo");
    const dj = JSON.parse(demo.text || "{}");
    const pw = dj && dj.data && dj.data.password;
    if (!pw) throw new Error("Không khởi tạo được phiên trình duyệt.");
    await gmRequest("POST", "https://demo.douyin.wtf/api/v1/auth/login", { username: "demo", password: pw }, {
      "Content-Type": "application/json"
    });
    _dtkCookieReady = true;
  }

  async function dtkFetch(method, url, body) {
    await ensureSession(false);
    let res = await gmRequest(method, url, body, body ? { "Content-Type": "application/json" } : {});
    if (res.status === 401) {
      await ensureSession(true);
      res = await gmRequest(method, url, body, body ? { "Content-Type": "application/json" } : {});
    }
    return { status: res.status, data: JSON.parse(res.text || "{}") };
  }

  function buildFormatsFromPost(d) {
    const rawStreams = (d && d.media && d.media.streams) || [];
    const cleanStreams = rawStreams.filter(function (s) {
      return s && s.url && (s.format === "mp4" || !s.format) && !s.watermark;
    });
    const pool = cleanStreams.length > 0 ? cleanStreams : rawStreams.filter(function (s) {
      return s && s.url && (s.format === "mp4" || !s.format);
    });
    pool.sort(function (a, b) {
      return ((b.width || 0) * (b.height || 0)) - ((a.width || 0) * (a.height || 0)) || ((b.size_bytes || 0) - (a.size_bytes || 0));
    });
    const formats = [];
    const seen = new Set();
    for (let i = 0; i < pool.length; i++) {
      const s = pool[i];
      const w = s.width || 0;
      const h = s.height || 0;
      const key = w + "x" + h;
      if (seen.has(key) && w > 0 && h > 0) continue;
      seen.add(key);
      const szMb = s.size_bytes ? (s.size_bytes / (1024 * 1024)).toFixed(1) : null;
      const szStr = szMb ? " • " + szMb + " MB" : "";
      let tag = "720p";
      let label = h + "p (" + w + "x" + h + ")" + szStr;
      if (w >= 3840 || h >= 2160) { tag = "4k"; label = "4K UltraHD (" + w + "x" + h + ")" + szStr; }
      else if (w >= 2560 || h >= 1440) { tag = "2k"; label = "2K QuadHD (" + w + "x" + h + ")" + szStr; }
      else if (w >= 1920 || h >= 1080 || (w === 1080 && h >= 1920)) { tag = "1080p"; label = "1080p Full HD (" + w + "x" + h + ")" + szStr; }
      else if (w >= 1280 || h >= 720 || (w === 720 && h >= 1280)) { tag = "720p"; label = "720p HD (" + w + "x" + h + ")" + szStr; }
      else if (w > 0 && h > 0) { tag = "480p"; label = "480p SD (" + w + "x" + h + ")" + szStr; }
      formats.push({ label: label, quality_tag: tag, url: s.url, urls: s.urls || [s.url], width: w, height: h, size_bytes: s.size_bytes || 0, active: formats.length === 0 });
    }
    if (d && d.music && d.music.url) {
      formats.push({ label: "Âm thanh gốc (MP3)", quality_tag: "audio", url: d.music.url, urls: [d.music.url], width: 0, height: 0, active: false });
    }
    return formats;
  }

  function normalizePostItem(p) {
    const covers = (p && p.media && p.media.covers) || [];
    const thumb = covers.length > 0 ? covers[0].url : (p.cover || p.thumbnail || "");
    const authorObj = (p && p.author) || {};
    const avatarUrl = (authorObj.avatar && authorObj.avatar.url) || authorObj.avatar_url || "";
    const formats = buildFormatsFromPost(p);
    const top = formats.length > 0 ? formats[0] : null;
    return {
      content_id: p.content_id || p.aweme_id || p.id || "",
      title: (p.title || p.desc || p.description || "Video Douyin").trim(),
      original_title: (p.title || p.desc || p.description || "Video Douyin").trim(),
      thumbnail: thumb,
      author_name: authorObj.nickname || authorObj.unique_id || "Tác giả Douyin",
      author_avatar: avatarUrl,
      duration: Math.round((p.duration_ms || 0) / 1000),
      download_url: top ? top.url : ((p.media && p.media.video && p.media.video.url) || ""),
      max_quality: top ? top.label : "1080p Full HD",
      formats: formats
    };
  }

  async function pollTask(taskId) {
    const deadline = Date.now() + 55000;
    while (Date.now() < deadline) {
      await sleep(1600);
      const t = await dtkFetch("GET", "https://demo.douyin.wtf/api/v1/tasks/" + encodeURIComponent(taskId));
      const state = t.data && t.data.data && t.data.data.state;
      if (state === "done") return t.data.data.result || {};
      if (state === "failed" || state === "error") throw new Error("Tác vụ Douyin thất bại.");
    }
    throw new Error("Quá thời gian chờ Douyin.");
  }

  async function runSingle(payload) {
    const raw = (payload.url || "").trim();
    const idMatch = raw.match(/modal_id=(\d+)/) || raw.match(/video\/(\d+)/) || raw.match(/(\d{18,20})/);
    const urlMatch = raw.match(/https?:\/\/[^\s]+/i);
    const targetUrl = idMatch ? ("https://www.douyin.com/video/" + idMatch[1]) : (urlMatch ? urlMatch[0] : raw);
    const r = await dtkFetch("POST", "https://demo.douyin.wtf/api/v1/parse?wait=28", { url: targetUrl });
    let d = null;
    if (r.status === 200 && r.data && r.data.success) d = r.data.data;
    else if (r.status === 202 && r.data && r.data.data && r.data.data.task_id) d = await pollTask(r.data.data.task_id);
    else return { success: false, error: (r.data && r.data.error && r.data.error.message) || "Không thể giải mã video." };
    const norm = normalizePostItem(d);
    return Object.assign({ success: true, type: "single", platform: "douyin", aweme_id: norm.content_id || (idMatch ? idMatch[1] : "douyin") }, norm);
  }

  async function runProfile(payload) {
    const raw = (payload.url || "").trim();
    const cursor = payload.cursor ? String(payload.cursor) : "";
    const count = Math.min(Math.max(parseInt(payload.count || 30, 10) || 30, 10), 40);
    let secUid = (payload.sec_user_id || "").trim();
    let mixId = (payload.mix_id || "").trim();

    if (!secUid && !mixId) {
      const mm = raw.match(/\/collection\/(\d+)/) || raw.match(/mix_id=(\d+)/);
      if (mm) mixId = mm[1];
    }
    if (!secUid && !mixId) {
      const pm = raw.match(/\/user\/([A-Za-z0-9_\-=+]{10,})/);
      if (pm) secUid = pm[1];
      else {
        const um = raw.match(/https?:\/\/[^\s]+/i);
        const pRes = await dtkFetch("GET", "https://demo.douyin.wtf/api/v1/tools/parse-url?url=" + encodeURIComponent(um ? um[0].split("?")[0] : raw));
        const pd = (pRes.data && pRes.data.data) || {};
        if (pd.mix_id || pd.resource_kind === "mix") mixId = pd.mix_id || pd.resource_id || "";
        else secUid = pd.sec_user_id || pd.resource_id || "";
      }
    }
    if (!secUid && !mixId) return { success: false, error: "Không nhận diện được Profile/Mix Douyin." };

    const u = mixId ? new URL("https://demo.douyin.wtf/api/v1/douyin/mix/posts") : new URL("https://demo.douyin.wtf/api/v1/douyin/user/posts");
    if (mixId) u.searchParams.set("mix_id", mixId);
    else u.searchParams.set("sec_user_id", secUid);
    u.searchParams.set("count", String(count));
    u.searchParams.set("wait", "28");
    if (cursor && cursor !== "0") u.searchParams.set("cursor", cursor);

    const r = await dtkFetch("GET", u.toString());
    let container = null;
    if (r.status === 200 && r.data && r.data.success) container = r.data.data;
    else if (r.status === 202 && r.data && r.data.data && r.data.data.task_id) container = await pollTask(r.data.data.task_id);
    else return { success: false, error: (r.data && r.data.error && r.data.error.message) || "Không tải được danh sách kênh." };

    const items = (container && (container.items || container.posts || container.videos)) || [];
    const nextCursor = container && (container.cursor || container.max_cursor || container.next_cursor);
    const hasMore = Boolean(container && container.has_more && nextCursor && String(nextCursor) !== String(cursor));
    return {
      success: true,
      type: mixId ? "mix" : "profile",
      sec_user_id: secUid,
      mix_id: mixId,
      videos: items.map(normalizePostItem).filter(function (v) { return Boolean(v.content_id); }),
      has_more: hasMore,
      next_cursor: nextCursor ? String(nextCursor) : ""
    };
  }

  function announceReady() {
    window.postMessage({ source: "tieupham-extension", type: "TP_BRIDGE_READY", version: "2.0.0", mode: "userscript" }, "*");
  }

  window.addEventListener("message", async function (event) {
    if (event.source !== window || !event.data || event.data.source !== "tieupham-web") return;
    const msg = event.data;
    if (msg.type === "TP_PING") { announceReady(); return; }
    try {
      let resp;
      if (msg.type === "TP_EXTRACT_SINGLE") resp = await runSingle(msg.payload || {});
      else if (msg.type === "TP_EXTRACT_PROFILE") resp = await runProfile(msg.payload || {});
      else if (msg.type === "TP_NATIVE_DOWNLOAD") {
        await new Promise(function (resolve, reject) {
          GM_download({ url: msg.payload.url, name: msg.payload.filename, saveAs: false, onload: resolve, onerror: reject });
        });
        resp = { success: true };
      } else {
        resp = { success: false, error: "Unsupported action" };
      }
      window.postMessage({ source: "tieupham-extension", type: "TP_RESPONSE", requestId: msg.requestId, ok: !!(resp && resp.success), data: resp }, "*");
    } catch (e) {
      window.postMessage({ source: "tieupham-extension", type: "TP_RESPONSE", requestId: msg.requestId, ok: false, data: { success: false, error: e.message } }, "*");
    }
  });

  if (document.readyState === "loading") document.addEventListener("DOMContentLoaded", announceReady);
  else announceReady();
})();
