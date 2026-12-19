/**
 * TIỂU PHÀM DOWNLOAD — 100% FRONTEND BROWSER ENGINE V7
 * Zero-Server Architecture • Direct CDN Download • Unlimited Profile Pagination
 */

let currentVideoData = null;
let selectedStreamUrl = "";
let selectedStreamUrls = [];
let selectedStreamQuality = "";
let selectedQualityTag = "1080p";

let batchVideosList = [];
let seenVideoIds = new Set();
let isBatchDownloading = false;
let cancelBatchFlag = false;

let profileSourceUrl = "";
let profileSecUserId = "";
let profileMixId = "";
let profileNextCursor = "";
let profileHasMore = false;
let profileIsLazy = false;
let isProfileLoading = false;
let autoLoadAllActive = false;
let stopAutoLoadFlag = false;

let bridgeReady = false;
let bridgeMode = "";
let bridgeVersion = "";
const _pendingRequests = new Map();
let _reqSeq = 1;

let selectedDirHandle = null;
const _titleTransCache = new Map();

document.addEventListener("DOMContentLoaded", () => {
  initBridgeListener();
  initDomEvents();
  initScrollReveal();
  pingBrowserBridge();
  setTimeout(pingBrowserBridge, 350);
  setTimeout(pingBrowserBridge, 1200);
  window.addEventListener("focus", pingBrowserBridge);
});

/* ==========================================================================
   1. BROWSER ENGINE BRIDGE (CHROME EXTENSION / USERSCRIPT — 0 SERVER)
   ========================================================================== */
function initBridgeListener() {
  window.addEventListener("message", (event) => {
    if (event.source !== window || !event.data || event.data.source !== "tieupham-extension") {
      return;
    }
    const msg = event.data;
    if (msg.type === "TP_BRIDGE_READY") {
      bridgeReady = true;
      bridgeMode = msg.mode || "extension";
      bridgeVersion = msg.version || "2.0.0";
      updateBridgeStatusUI();
      return;
    }
    if (msg.type === "TP_RESPONSE" && msg.requestId) {
      const pending = _pendingRequests.get(msg.requestId);
      if (!pending) return;
      _pendingRequests.delete(msg.requestId);
      clearTimeout(pending.timer);
      pending.resolve(msg.data || { success: false, error: "Không có phản hồi từ trình duyệt" });
    }
  });
}

function pingBrowserBridge() {
  window.postMessage({ source: "tieupham-web", type: "TP_PING" }, "*");
}

function bridgeCall(type, payload, timeoutMs = 65000) {
  return new Promise((resolve, reject) => {
    if (!bridgeReady) {
      pingBrowserBridge();
      setTimeout(() => {
        if (!bridgeReady) {
          reject(new Error("BRIDGE_NOT_READY"));
        } else {
          dispatchBridgeMessage(type, payload, timeoutMs, resolve, reject);
        }
      }, 250);
      return;
    }
    dispatchBridgeMessage(type, payload, timeoutMs, resolve, reject);
  });
}

function dispatchBridgeMessage(type, payload, timeoutMs, resolve, reject) {
  const requestId = "tp_req_" + (_reqSeq++);
  const timer = setTimeout(() => {
    _pendingRequests.delete(requestId);
    reject(new Error("Quá thời gian chờ trình duyệt phản hồi (" + Math.round(timeoutMs / 1000) + "s)."));
  }, timeoutMs);

  _pendingRequests.set(requestId, { resolve, reject, timer });
  window.postMessage({
    source: "tieupham-web",
    type: type,
    requestId: requestId,
    payload: payload || {}
  }, "*");
}

function updateBridgeStatusUI() {
  const dot = document.getElementById("bridgeStatusDot");
  const text = document.getElementById("bridgeStatusText");
  const setupBanner = document.getElementById("clientBridgeSetup");

  if (bridgeReady) {
    if (dot) dot.className = "status-pulse-dot is-online";
    if (text) {
      const modeLabel = bridgeMode === "userscript" ? "USERSCRIPT" : "CHROME ENGINE";
      text.textContent = modeLabel + " 100% CLIENT";
    }
    if (setupBanner) setupBanner.classList.add("is-connected");
  } else {
    if (dot) dot.className = "status-pulse-dot is-warn";
    if (text) text.textContent = "CHƯA BẬT TIỆN ÍCH TRÌNH DUYỆT";
    if (setupBanner) setupBanner.classList.remove("is-connected");
  }
}

function showBridgeRequiredGuide() {
  const setupBanner = document.getElementById("clientBridgeSetup");
  if (setupBanner) {
    setupBanner.style.display = "block";
    setupBanner.scrollIntoView({ behavior: "smooth", block: "center" });
  }
  showError(
    "Cần Bật Tiện Ích Trình Duyệt (100% Client — 0 Qua Server)",
    "Để trình duyệt của bạn tự bóc tách và tải thẳng Douyin không qua server trung gian (tránh giới hạn IP/CORS), hãy cài gói Tiểu Phàm Browser Engine hoặc Userscript ở khung hướng dẫn phía trên rồi bấm thử lại (không mất 15 giây)."
  );
}

/* ==========================================================================
   2. DOM EVENTS & USER INTERACTIONS
   ========================================================================== */
function initDomEvents() {
  const inputUrl = document.getElementById("inputUrl");
  const btnPaste = document.getElementById("btnPaste");
  const btnClear = document.getElementById("btnClear");
  const btnExtract = document.getElementById("btnExtract");
  const btnSingleDownload = document.getElementById("btnSingleDownload");
  const btnCopyDirectLink = document.getElementById("btnCopyDirectLink");
  const btnPickFolder = document.getElementById("btnPickFolder");
  const btnToggleSetup = document.getElementById("btnToggleSetup");

  if (btnToggleSetup) {
    btnToggleSetup.addEventListener("click", () => {
      const box = document.getElementById("clientBridgeSetup");
      if (!box) return;
      box.style.display = box.style.display === "none" ? "block" : "none";
    });
  }

  inputUrl.addEventListener("input", () => {
    inputUrl.style.height = "auto";
    inputUrl.style.height = Math.min(inputUrl.scrollHeight, 120) + "px";
    btnClear.style.display = inputUrl.value.trim() ? "inline-flex" : "none";
  });

  btnPaste.addEventListener("click", async () => {
    try {
      const text = await navigator.clipboard.readText();
      if (text) {
        inputUrl.value = text;
        inputUrl.dispatchEvent(new Event("input"));
        triggerExtraction();
      }
    } catch {
      inputUrl.focus();
    }
  });

  btnClear.addEventListener("click", () => {
    inputUrl.value = "";
    inputUrl.style.height = "auto";
    btnClear.style.display = "none";
    inputUrl.focus();
    resetSearch();
  });

  inputUrl.addEventListener("keydown", (e) => {
    if (e.key === "Enter" && !e.shiftKey) {
      e.preventDefault();
      triggerExtraction();
    }
  });

  btnExtract.addEventListener("click", triggerExtraction);

  btnSingleDownload.addEventListener("click", async () => {
    if (!currentVideoData || !selectedStreamUrl) return;
    const title = currentVideoData.title || currentVideoData.original_title || "Video_Douyin";
    const filename = getSanitizedFilename(title, selectedQualityTag);
    const urls = selectedStreamUrls.length ? selectedStreamUrls : [selectedStreamUrl];

    btnSingleDownload.disabled = true;
    const labelEl = document.getElementById("btnSingleDownloadText");
    const origText = labelEl.textContent;
    labelEl.textContent = "ĐANG TẢI TRỰC TIẾP 0%...";

    try {
      await downloadMediaInBrowser(urls, filename, (pct, loadedMb, totalMb) => {
        const sizeStr = totalMb > 0 ? ` (${loadedMb.toFixed(1)}/${totalMb.toFixed(1)} MB)` : "";
        labelEl.textContent = `ĐANG TẢI ${pct}%${sizeStr}`;
      });
      labelEl.textContent = "ĐÃ LƯU XONG!";
      setTimeout(() => { labelEl.textContent = origText; }, 2200);
    } catch (err) {
      alert("Lỗi tải video từ CDN trình duyệt: " + err.message);
      labelEl.textContent = origText;
    } finally {
      btnSingleDownload.disabled = false;
    }
  });

  btnCopyDirectLink.addEventListener("click", async () => {
    if (!selectedStreamUrl) return;
    try {
      await navigator.clipboard.writeText(selectedStreamUrl);
      const span = btnCopyDirectLink.querySelector("span");
      const oldText = span.textContent;
      span.textContent = "Đã Copy Link CDN!";
      setTimeout(() => { span.textContent = oldText; }, 2000);
    } catch {
      prompt("Copy link CDN trực tiếp:", selectedStreamUrl);
    }
  });

  if (btnPickFolder) {
    if (!window.showDirectoryPicker) {
      btnPickFolder.title = "Trình duyệt này chưa hỗ trợ lưu thẳng thư mục, sẽ dùng tải Blob tự động.";
    }
    btnPickFolder.addEventListener("click", async () => {
      if (!window.showDirectoryPicker) {
        alert("Trình duyệt chưa hỗ trợ File System Access API. Hãy dùng Chrome / Edge bản mới hoặc tiếp tục tải bằng cơ chế Blob mặc định.");
        return;
      }
      try {
        selectedDirHandle = await window.showDirectoryPicker({ mode: "readwrite" });
        const span = btnPickFolder.querySelector("span");
        if (span) span.textContent = "Thư mục: " + selectedDirHandle.name;
        btnPickFolder.classList.add("is-folder-active");
      } catch (e) {
        if (e && e.name !== "AbortError") {
          alert("Không thể chọn thư mục: " + e.message);
        }
      }
    });
  }

  updateBridgeStatusUI();
}

function pasteSampleUrl(sampleUrl) {
  const inputUrl = document.getElementById("inputUrl");
  inputUrl.value = sampleUrl;
  inputUrl.dispatchEvent(new Event("input"));
  triggerExtraction();
}

/* ==========================================================================
   3. 100% FRONTEND EXTRACTION & UNLIMITED PROFILE PAGINATION
   ========================================================================== */
function isProfileOrCollectionInput(rawInput) {
  return (
    rawInput.includes("/user/") ||
    rawInput.includes("douyin.com/user") ||
    rawInput.includes("/collection/") ||
    rawInput.includes("mix_id=")
  );
}

async function triggerExtraction() {
  const rawInput = document.getElementById("inputUrl").value.trim();
  if (!rawInput) {
    showError("Vui lòng nhập link", "Hãy dán một hoặc nhiều link video Douyin hoặc link Profile/Kênh Douyin để bắt đầu.");
    return;
  }

  if (!bridgeReady) {
    pingBrowserBridge();
    await new Promise(r => setTimeout(r, 250));
    if (!bridgeReady) {
      showBridgeRequiredGuide();
      return;
    }
  }

  stopAutoLoadFlag = true;
  autoLoadAllActive = false;
  showLoading(true);

  if (isProfileOrCollectionInput(rawInput)) {
    batchVideosList = [];
    seenVideoIds.clear();
    profileSourceUrl = rawInput;
    profileSecUserId = "";
    profileMixId = "";
    profileNextCursor = "";
    profileHasMore = false;
    await extractProfilePage(rawInput, "");
    return;
  }

  const urlMatches = rawInput.match(/https?:\/\/[^\s]+/gi);
  if (urlMatches && urlMatches.length > 1) {
    await extractMultipleUrls(urlMatches);
    return;
  }

  await extractSingleUrl(rawInput);
}

async function extractProfilePage(profileUrl, cursor = "") {
  if (isProfileLoading) return false;
  isProfileLoading = true;
  updatePaginationControls();

  try {
    if (!cursor) {
      showLoading(true, "Trình duyệt đang quét danh sách video từ Kênh/Profile Douyin (tới 30 video/lượt)...");
    }

    const data = await bridgeCall("TP_EXTRACT_PROFILE", {
      url: profileUrl,
      sec_user_id: profileSecUserId,
      mix_id: profileMixId,
      cursor: cursor,
      loaded_count: batchVideosList.length,
      count: 30
    }, 90000);

    if (!cursor) showLoading(false);

    if (!data || !data.success) {
      if (!cursor) {
        showError("Không thể bóc tách Profile Douyin", data?.error || "Không lấy được danh sách video từ kênh này.");
      } else {
        updatePaginationBanner("Tạm dừng tải thêm: " + (data?.error || "Không nhận được trang tiếp theo."));
      }
      return false;
    }

    profileSecUserId = data.sec_user_id || profileSecUserId;
    profileMixId = data.mix_id || profileMixId;
    profileHasMore = Boolean(data.has_more && data.next_cursor);
    profileNextCursor = data.next_cursor || "";
    profileIsLazy = true;

    const incomingRaw = data.videos || [];
    const freshVideos = [];
    for (const v of incomingRaw) {
      if (!v.content_id || seenVideoIds.has(v.content_id)) continue;
      seenVideoIds.add(v.content_id);
      freshVideos.push(v);
    }

    // Translate titles directly on browser concurrently
    const translatedItems = await mapWithConcurrency(freshVideos, 5, async (v) => {
      const transTitle = await translateTitleVi(v.title);
      return {
        id: v.content_id,
        title: transTitle,
        original_title: v.original_title || v.title,
        thumbnail: v.thumbnail,
        author: v.author_name || "Douyin Creator",
        duration: v.duration || 0,
        quality: v.max_quality || "1080p",
        download_url: v.download_url || "",
        formats: Array.isArray(v.formats) ? v.formats : [],
        selected: true,
        dlStatus: ""
      };
    });

    if (!cursor) {
      renderBatchSection(translatedItems, true, profileUrl);
    } else {
      const startIndex = batchVideosList.length;
      batchVideosList = batchVideosList.concat(translatedItems);
      appendBatchCards(translatedItems, startIndex);
      updateBatchCounters();
    }

    return true;
  } catch (err) {
    if (!cursor) showLoading(false);
    if (err.message === "BRIDGE_NOT_READY") {
      showBridgeRequiredGuide();
    } else if (!cursor) {
      showError("Lỗi trình duyệt khi quét kênh", err.message);
    } else {
      updatePaginationBanner("Lỗi khi tải thêm: " + err.message);
    }
    return false;
  } finally {
    isProfileLoading = false;
    updatePaginationControls();
  }
}

async function loadMoreProfileVideos() {
  if (!profileHasMore || !profileNextCursor || isProfileLoading) return;
  await extractProfilePage(profileSourceUrl, profileNextCursor);
}

async function autoLoadAllProfileVideos() {
  if (!profileHasMore || !profileNextCursor || autoLoadAllActive) return;
  autoLoadAllActive = true;
  stopAutoLoadFlag = false;
  updatePaginationControls();

  let pageCount = 1;
  while (profileHasMore && profileNextCursor && !stopAutoLoadFlag) {
    pageCount += 1;
    updatePaginationBanner(`Đang tự động quét trang ${pageCount}... (đã tải ${batchVideosList.length} video)`);
    const ok = await extractProfilePage(profileSourceUrl, profileNextCursor);
    if (!ok || stopAutoLoadFlag) break;
    await new Promise(r => setTimeout(r, 650));
  }

  autoLoadAllActive = false;
  updatePaginationControls();
}

function stopAutoLoadProfile() {
  stopAutoLoadFlag = true;
  autoLoadAllActive = false;
  updatePaginationControls();
}

async function extractSingleUrl(url) {
  try {
    const data = await bridgeCall("TP_EXTRACT_SINGLE", { url }, 65000);
    showLoading(false);

    if (!data || !data.success) {
      showError(
        "Không thể bóc tách video",
        data?.error || "Video Douyin này có thể đã bị ẩn hoặc link đã hết hạn. Hãy copy link đầy đủ chứa modal_id=... hoặc /video/..."
      );
      return;
    }

    if (!data.title || data.title === data.original_title) {
      data.title = await translateTitleVi(data.original_title || data.title);
    }

    renderSingleVideoCard(data);
  } catch (err) {
    showLoading(false);
    if (err.message === "BRIDGE_NOT_READY") showBridgeRequiredGuide();
    else showError("Lỗi kết nối trình duyệt", err.message);
  }
}

async function extractMultipleUrls(urls) {
  batchVideosList = [];
  seenVideoIds.clear();
  profileIsLazy = false;
  profileHasMore = false;
  profileNextCursor = "";

  let doneCount = 0;
  const parsed = await mapWithConcurrency(urls, 3, async (u, i) => {
    try {
      const data = await bridgeCall("TP_EXTRACT_SINGLE", { url: u }, 65000);
      doneCount += 1;
      showLoading(true, `Trình duyệt đang bóc tách ${doneCount}/${urls.length} link video...`);
      if (data && data.success && data.download_url) {
        const transTitle = await translateTitleVi(data.title || data.original_title);
        const vid = data.aweme_id || `dy_${i}`;
        if (seenVideoIds.has(vid)) return null;
        seenVideoIds.add(vid);
        return {
          id: vid,
          title: transTitle,
          original_title: data.original_title || data.title,
          thumbnail: data.thumbnail,
          author: data.author_name || "Douyin Creator",
          download_url: data.download_url,
          duration: data.duration || 0,
          quality: data.max_quality || "1080p",
          formats: data.formats || [],
          selected: true,
          dlStatus: ""
        };
      }
    } catch (e) {
      console.warn("Lỗi bóc tách URL:", u, e);
    }
    return null;
  });

  const results = parsed.filter(Boolean);
  showLoading(false);

  if (results.length === 0) {
    showError("Không tìm thấy video hợp lệ", "Không bóc tách được video Douyin nào từ các liên kết đã dán.");
    return;
  }

  renderBatchSection(results, false, "");
}

/* ==========================================================================
   4. RENDER VIEWS, CARDS & PAGINATION BAR
   ========================================================================== */
function renderSingleVideoCard(data) {
  currentVideoData = data;

  const formats = data.formats && data.formats.length > 0 ? data.formats : [
    { label: data.max_quality || "1080p Full HD", url: data.download_url, urls: [data.download_url], quality_tag: "1080p", active: true }
  ];

  const defaultFmt = formats.find(f => f.quality_tag === "1080p" || f.height === 1080 || f.width === 1080) || formats[0];
  selectedStreamUrl = defaultFmt.url;
  selectedStreamUrls = defaultFmt.urls || [defaultFmt.url];
  selectedStreamQuality = defaultFmt.label;
  selectedQualityTag = defaultFmt.quality_tag || "1080p";

  const resultSection = document.getElementById("resultSection");
  const singleVideoCard = document.getElementById("singleVideoCard");
  const batchVideoSection = document.getElementById("batchVideoSection");
  const errorBox = document.getElementById("errorBox");

  errorBox.style.display = "none";
  batchVideoSection.style.display = "none";
  resultSection.style.display = "block";
  singleVideoCard.style.display = "block";

  document.getElementById("singleThumb").src = data.thumbnail || "https://p3-pc.douyinpic.com/img/tos-cn-i-0813/c3b0185981604a11b6a22f3066601b0f~c5_300x400.jpeg";
  document.getElementById("singleDuration").textContent = formatDuration(data.duration);
  document.getElementById("singleAuthorAvatar").src = data.author_avatar || "https://p3-pc.douyinpic.com/aweme/100x100/aweme-avatar/tos-cn-i-0813_default.jpeg";
  document.getElementById("singleAuthorName").textContent = data.author_name || "Tác giả Douyin";

  const singleTitle = document.getElementById("singleTitle");
  const singleOriginalTitle = document.getElementById("singleOriginalTitle");
  singleTitle.textContent = data.title || "Video Douyin không logo";
  if (data.original_title && data.original_title !== data.title) {
    singleOriginalTitle.textContent = `Gốc (Tiếng Trung): ${data.original_title}`;
    singleOriginalTitle.style.display = "block";
  } else {
    singleOriginalTitle.style.display = "none";
  }

  document.getElementById("singleMaxResBadge").textContent = data.max_quality || "1080P FULL HD";

  const singleFilenamePreview = document.getElementById("singleFilenamePreview");
  const btnSingleDownloadText = document.getElementById("btnSingleDownloadText");
  singleFilenamePreview.textContent = getSanitizedFilename(data.title, selectedQualityTag);
  btnSingleDownloadText.textContent = `TẢI VIDEO XUỐNG (${selectedQualityTag.toUpperCase()})`;

  const qualityChipsRow = document.getElementById("qualityChipsRow");
  qualityChipsRow.innerHTML = "";

  formats.forEach((fmt) => {
    const isDefault = (fmt.url === defaultFmt.url);
    const chip = document.createElement("button");
    chip.type = "button";
    chip.className = `quality-tab-chip ${isDefault ? "chip-active" : ""}`;

    let badgeText = "HD";
    if (fmt.quality_tag === "4k") badgeText = "4K";
    else if (fmt.quality_tag === "2k") badgeText = "2K";
    else if (fmt.quality_tag === "1080p") badgeText = "1080P";
    else if (fmt.quality_tag === "720p") badgeText = "720P";
    else if (fmt.quality_tag === "480p") badgeText = "480P";
    else if (fmt.quality_tag === "audio") badgeText = "MP3";

    chip.innerHTML = `<span class="chip-badge">${badgeText}</span><span class="chip-label">${escapeHtml(fmt.label)}</span>`;

    chip.addEventListener("click", () => {
      document.querySelectorAll(".quality-tab-chip").forEach(c => c.classList.remove("chip-active"));
      chip.classList.add("chip-active");
      selectedStreamUrl = fmt.url;
      selectedStreamUrls = fmt.urls || [fmt.url];
      selectedStreamQuality = fmt.label;
      selectedQualityTag = fmt.quality_tag || "1080p";
      singleFilenamePreview.textContent = getSanitizedFilename(data.title, selectedQualityTag);
      btnSingleDownloadText.textContent = `TẢI ${selectedQualityTag === "audio" ? "MP3" : "VIDEO"} XUỐNG (${selectedQualityTag.toUpperCase()})`;
    });
    qualityChipsRow.appendChild(chip);
  });

  singleVideoCard.scrollIntoView({ behavior: "smooth", block: "nearest" });
}

function renderBatchSection(videos, isLazy, profileUrl) {
  batchVideosList = videos;
  profileIsLazy = Boolean(isLazy);

  const resultSection = document.getElementById("resultSection");
  const singleVideoCard = document.getElementById("singleVideoCard");
  const batchVideoSection = document.getElementById("batchVideoSection");
  const errorBox = document.getElementById("errorBox");

  errorBox.style.display = "none";
  singleVideoCard.style.display = "none";
  resultSection.style.display = "block";
  batchVideoSection.style.display = "block";

  const label = document.querySelector(".batch-title-label");
  if (label) {
    label.textContent = isLazy ? "DANH SÁCH VIDEO TỪ PROFILE / KÊNH DOUYIN" : "DANH SÁCH VIDEO ĐÃ BÓC TÁCH";
  }

  document.getElementById("videoGrid").innerHTML = "";
  appendBatchCards(batchVideosList, 0);
  updateBatchCounters();
  updatePaginationControls();
  batchVideoSection.scrollIntoView({ behavior: "smooth", block: "nearest" });
}

function appendBatchCards(items, startIndex) {
  const videoGrid = document.getElementById("videoGrid");

  items.forEach((v, offset) => {
    const idx = startIndex + offset;
    const card = document.createElement("div");
    card.className = "batch-item-card";
    card.setAttribute("data-card-index", String(idx));

    const badgeQuality = v.formats && v.formats.length > 0
      ? (v.formats[0].quality_tag || "HD").toUpperCase()
      : "DOUYIN";

    card.innerHTML = `
      <div class="batch-card-thumb-wrap">
        <img src="${escapeHtml(v.thumbnail || '')}" alt="Thumbnail" loading="lazy">
        <input type="checkbox" class="batch-card-checkbox" ${v.selected ? "checked" : ""} data-index="${idx}">
        <span class="batch-card-quality">${escapeHtml(badgeQuality)}</span>
        <span class="batch-card-duration">${formatDuration(v.duration)}</span>
      </div>
      <div class="batch-card-info">
        <div class="batch-card-title" title="${escapeHtml(v.title)}">${escapeHtml(v.title)}</div>
        <div class="batch-card-author">
          <svg width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" style="vertical-align: -1px; margin-right: 4px;"><path d="M20 21v-2a4 4 0 0 0-4-4H8a4 4 0 0 0-4 4v2"></path><circle cx="12" cy="7" r="4"></circle></svg>
          <span>${escapeHtml(v.author || "Tác giả")}</span>
        </div>
        <button type="button" class="btn-card-single-dl" data-dl-index="${idx}">
          <svg width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.5" style="vertical-align: -2px; margin-right: 4px;"><path d="M21 15v4a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2v-4"></path><polyline points="7 10 12 15 17 10"></polyline><line x1="12" y1="15" x2="12" y2="3"></line></svg>
          <span>Tải Video Này</span>
        </button>
      </div>
    `;

    const chk = card.querySelector(".batch-card-checkbox");
    chk.addEventListener("change", (e) => {
      batchVideosList[idx].selected = e.target.checked;
      updateBatchCounters();
    });

    const dlBtn = card.querySelector(".btn-card-single-dl");
    dlBtn.addEventListener("click", () => {
      downloadSingleBatchItem(idx, dlBtn);
    });

    videoGrid.appendChild(card);
  });
}

function updatePaginationBanner(msg) {
  const statusEl = document.getElementById("profilePaginationStatus");
  if (statusEl && msg) statusEl.textContent = msg;
}

function updatePaginationControls() {
  const bar = document.getElementById("profilePaginationBar");
  const statusEl = document.getElementById("profilePaginationStatus");
  const btnMore = document.getElementById("btnLoadMoreProfile");
  const btnAuto = document.getElementById("btnAutoLoadAllProfile");
  const btnStop = document.getElementById("btnStopLoadAll");
  if (!bar) return;

  if (!profileIsLazy) {
    bar.style.display = "none";
    return;
  }

  bar.style.display = "flex";
  if (statusEl) {
    if (isProfileLoading) {
      statusEl.textContent = `Đang tải thêm video từ trình duyệt... (Hiện có ${batchVideosList.length} video)`;
    } else if (profileHasMore) {
      statusEl.textContent = `Đã tải ${batchVideosList.length} video — Vẫn còn thêm video cũ hơn trên kênh`;
    } else {
      statusEl.textContent = `Đã quét toàn bộ ${batchVideosList.length} video công khai của kênh!`;
    }
  }

  if (btnMore) {
    btnMore.style.display = profileHasMore ? "inline-flex" : "none";
    btnMore.disabled = isProfileLoading || autoLoadAllActive;
    btnMore.textContent = isProfileLoading ? "Đang tải thêm..." : "Tải Thêm (+30 Video)";
  }
  if (btnAuto) {
    btnAuto.style.display = (profileHasMore && !autoLoadAllActive) ? "inline-flex" : "none";
    btnAuto.disabled = isProfileLoading;
  }
  if (btnStop) {
    btnStop.style.display = autoLoadAllActive ? "inline-flex" : "none";
  }
}

function updateBatchCounters() {
  const total = batchVideosList.length;
  const selected = batchVideosList.filter(v => v.selected).length;
  document.getElementById("selectedCountText").textContent = selected;
  document.getElementById("totalCountText").textContent = total;
  document.getElementById("btnBatchText").textContent = `TẢI CÁC VIDEO ĐÃ CHỌN (${selected})`;
}

function selectAllVideos(check) {
  batchVideosList.forEach(v => { v.selected = check; });
  document.querySelectorAll(".batch-card-checkbox").forEach(c => { c.checked = check; });
  updateBatchCounters();
}

/* ==========================================================================
   5. DIRECT BROWSER CDN DOWNLOADER (0% SERVER PROXY)
   ========================================================================== */
function pickTargetStream(formats, preferred) {
  if (!formats || formats.length === 0) return null;
  if (preferred === "max") return formats[0];

  if (preferred === "1080p") {
    const match = formats.find(f => f.quality_tag === "1080p" || f.height === 1080 || f.width === 1080);
    if (match) return match;
  } else if (preferred === "4k") {
    const match = formats.find(f => f.quality_tag === "4k" || f.height >= 2160 || f.width >= 3840);
    if (match) return match;
  } else if (preferred === "720p") {
    const match = formats.find(f => f.quality_tag === "720p" || f.height === 720 || f.width === 720);
    if (match) return match;
  } else if (preferred === "audio") {
    const match = formats.find(f => f.quality_tag === "audio" || (f.label && f.label.includes("MP3")));
    if (match) return match;
  }

  return formats[0];
}

async function resolveItemStreamsIfNeeded(item) {
  if (item.formats && item.formats.length > 0) {
    return item.formats;
  }
  if (item.download_url) {
    return [{ label: item.quality || "1080p", url: item.download_url, urls: [item.download_url], quality_tag: "1080p" }];
  }
  const data = await bridgeCall("TP_EXTRACT_SINGLE", { url: `https://www.douyin.com/video/${item.id}` }, 65000);
  if (!data || !data.success) {
    throw new Error(data?.error || "Không lấy được link CDN của video");
  }
  item.formats = data.formats || [];
  item.download_url = data.download_url || "";
  if (!item.title || item.title === "Video Douyin") {
    item.title = await translateTitleVi(data.title || data.original_title);
  }
  return item.formats.length > 0
    ? item.formats
    : [{ label: "HD", url: item.download_url, urls: [item.download_url], quality_tag: "1080p" }];
}

async function downloadSingleBatchItem(idx, btnEl) {
  const item = batchVideosList[idx];
  if (!item) return;

  const btn = btnEl || document.querySelector(`[data-dl-index="${idx}"]`);
  const span = btn ? btn.querySelector("span") : null;
  if (btn) btn.disabled = true;
  if (span) span.textContent = "Đang chuẩn bị link...";

  try {
    const formats = await resolveItemStreamsIfNeeded(item);
    const prefQuality = document.getElementById("batchQualitySelect")?.value || "1080p";
    const chosenFormat = pickTargetStream(formats, prefQuality);
    const urls = (chosenFormat && (chosenFormat.urls || [chosenFormat.url])) || [item.download_url];
    const qTag = (chosenFormat && chosenFormat.quality_tag) || "1080p";
    const filename = getSanitizedFilename(item.title, qTag);

    await downloadMediaInBrowser(urls, filename, (pct) => {
      if (span) span.textContent = `Đang tải ${pct}%...`;
    });

    if (span) span.textContent = `Đã Lưu (${qTag.toUpperCase()})`;
  } catch (err) {
    if (span) span.textContent = "Thử Lại";
    alert("Lỗi tải video: " + err.message);
  } finally {
    if (btn) btn.disabled = false;
  }
}

async function startBatchDownload() {
  const selectedIndices = [];
  batchVideosList.forEach((v, idx) => {
    if (v.selected) selectedIndices.push(idx);
  });

  if (selectedIndices.length === 0) {
    alert("Vui lòng tích chọn ít nhất 1 video để tải.");
    return;
  }

  isBatchDownloading = true;
  cancelBatchFlag = false;

  const banner = document.getElementById("batchProgressBanner");
  const fill = document.getElementById("progressBarFill");
  const status = document.getElementById("progressCurrentStatus");

  banner.style.display = "block";
  banner.scrollIntoView({ behavior: "smooth", block: "nearest" });

  const total = selectedIndices.length;
  const prefQuality = document.getElementById("batchQualitySelect")?.value || "1080p";
  let okCount = 0;

  for (let i = 0; i < total; i++) {
    if (cancelBatchFlag) {
      status.textContent = `Đã dừng tiến trình tải (${okCount}/${total} hoàn tất).`;
      break;
    }

    const idx = selectedIndices[i];
    const item = batchVideosList[idx];
    const cardBtn = document.querySelector(`[data-dl-index="${idx}"]`);
    const cardSpan = cardBtn ? cardBtn.querySelector("span") : null;
    if (cardBtn) cardBtn.disabled = true;

    const basePct = (i / total) * 100;
    fill.style.width = `${Math.round(basePct)}%`;
    status.textContent = `Đang bóc tách [${i + 1}/${total}]: ${item.title}`;

    try {
      const formats = await resolveItemStreamsIfNeeded(item);
      const chosenFormat = pickTargetStream(formats, prefQuality);
      const urls = (chosenFormat && (chosenFormat.urls || [chosenFormat.url])) || [item.download_url];
      const qTag = (chosenFormat && chosenFormat.quality_tag) || "1080p";
      const filename = getSanitizedFilename(item.title, qTag);

      await downloadMediaInBrowser(urls, filename, (filePct, loadedMb, totalMb) => {
        const overallPct = Math.min(99, Math.round(((i + filePct / 100) / total) * 100));
        fill.style.width = `${overallPct}%`;
        const sizeNote = totalMb > 0 ? ` (${loadedMb.toFixed(1)}/${totalMb.toFixed(1)} MB)` : "";
        status.textContent = `Đang tải [${i + 1}/${total}] ${filePct}%${sizeNote}: ${filename}`;
        if (cardSpan) cardSpan.textContent = `Đang tải ${filePct}%`;
      });

      okCount += 1;
      fill.style.width = `${Math.round(((i + 1) / total) * 100)}%`;
      if (cardSpan) cardSpan.textContent = `Đã Lưu (${qTag.toUpperCase()})`;
    } catch (e) {
      if (cardSpan) cardSpan.textContent = "Lỗi tải";
      status.textContent = `Bỏ qua [${i + 1}/${total}] (${e.message}): ${item.title}`;
      await new Promise(r => setTimeout(r, 400));
    } finally {
      if (cardBtn) cardBtn.disabled = false;
    }
  }

  if (!cancelBatchFlag) {
    fill.style.width = "100%";
    status.textContent = `Hoàn tất tải trực tiếp ${okCount}/${total} video về máy (0% qua server)!`;
    setTimeout(() => { banner.style.display = "none"; }, 5000);
  }

  isBatchDownloading = false;
}

function cancelBatchDownload() {
  cancelBatchFlag = true;
  document.getElementById("progressCurrentStatus").textContent = "Đang dừng sau file hiện tại...";
}

async function downloadMediaInBrowser(candidateUrls, filename, onProgress) {
  const urls = Array.isArray(candidateUrls) ? candidateUrls.filter(Boolean) : [candidateUrls];
  let lastError = null;

  for (const mediaUrl of urls) {
    try {
      const res = await fetch(mediaUrl, { referrerPolicy: "no-referrer" });
      if (!res.ok) throw new Error("CDN HTTP " + res.status);

      const totalBytes = parseInt(res.headers.get("content-length") || "0", 10);
      const mimeType = filename.endsWith(".mp3") ? "audio/mpeg" : "video/mp4";

      // Path A: Stream directly to picked local directory (zero Chrome Save-As popups!)
      if (selectedDirHandle && res.body) {
        const fileHandle = await selectedDirHandle.getFileHandle(filename, { create: true });
        const writable = await fileHandle.createWritable();
        const reader = res.body.getReader();
        let received = 0;
        while (true) {
          const { done, value } = await reader.read();
          if (done) break;
          await writable.write(value);
          received += value.byteLength;
          if (onProgress) {
            const pct = totalBytes > 0 ? Math.min(99, Math.round((received / totalBytes) * 100)) : 50;
            onProgress(pct, received / (1024 * 1024), totalBytes / (1024 * 1024));
          }
        }
        await writable.close();
        if (onProgress) onProgress(100, received / (1024 * 1024), totalBytes / (1024 * 1024));
        return;
      }

      // Path B: Direct browser ReadableStream -> Blob -> <a download>
      if (res.body && typeof res.body.getReader === "function") {
        const reader = res.body.getReader();
        const chunks = [];
        let received = 0;
        while (true) {
          const { done, value } = await reader.read();
          if (done) break;
          chunks.push(value);
          received += value.byteLength;
          if (onProgress) {
            const pct = totalBytes > 0 ? Math.min(99, Math.round((received / totalBytes) * 100)) : 50;
            onProgress(pct, received / (1024 * 1024), totalBytes / (1024 * 1024));
          }
        }
        const blob = new Blob(chunks, { type: mimeType });
        triggerBlobSave(blob, filename);
        if (onProgress) onProgress(100, received / (1024 * 1024), totalBytes / (1024 * 1024));
        return;
      }

      const blob = await res.blob();
      triggerBlobSave(blob, filename);
      if (onProgress) onProgress(100, 0, 0);
      return;
    } catch (e) {
      lastError = e;
    }
  }

  // Path C: Fallback to Chrome Extension / Userscript native downloader (still 100% browser!)
  if (bridgeReady && urls.length > 0) {
    const nativeRes = await bridgeCall("TP_NATIVE_DOWNLOAD", { url: urls[0], filename: filename }, 30000);
    if (nativeRes && nativeRes.success) {
      if (onProgress) onProgress(100, 0, 0);
      return;
    }
  }

  throw lastError || new Error("Không thể tải luồng media từ CDN trên trình duyệt.");
}

function triggerBlobSave(blob, filename) {
  const blobUrl = URL.createObjectURL(blob);
  const a = document.createElement("a");
  a.href = blobUrl;
  a.download = filename;
  a.style.display = "none";
  document.body.appendChild(a);
  a.click();
  document.body.removeChild(a);
  setTimeout(() => URL.revokeObjectURL(blobUrl), 10000);
}

/* ==========================================================================
   6. UTILITIES, CONCURRENCY & BROWSER TRANSLATION
   ========================================================================== */
async function mapWithConcurrency(items, concurrency, fn) {
  const results = new Array(items.length);
  let cursor = 0;
  async function worker() {
    while (cursor < items.length) {
      const i = cursor++;
      results[i] = await fn(items[i], i);
    }
  }
  const workers = [];
  const n = Math.min(concurrency, Math.max(1, items.length));
  for (let k = 0; k < n; k++) workers.push(worker());
  await Promise.all(workers);
  return results;
}

function getSanitizedFilename(rawTitle, qualityTag) {
  let title = (rawTitle || "Video_Douyin").trim();
  title = title.replace(/#\S+/g, "").trim();
  title = title.replace(/[\\/*?:"<>|]/g, "_").trim();
  if (!title) title = "Video_Douyin";
  if (title.length > 90) title = title.substring(0, 90).trim();
  const ext = qualityTag === "audio" ? ".mp3" : ".mp4";
  return `[TieuPhamDownload]${title}${ext}`;
}

async function translateTitleVi(title) {
  const clean = (title || "").trim();
  if (!clean) return clean;
  if (_titleTransCache.has(clean)) return _titleTransCache.get(clean);

  try {
    const encoded = encodeURIComponent(clean);
    const res = await fetch(
      `https://translate.googleapis.com/translate_a/single?client=gtx&sl=auto&tl=vi&dt=t&q=${encoded}`
    );
    if (!res.ok) return clean;
    const json = await res.json();
    const translated = json?.[0]?.map(seg => seg?.[0]).filter(Boolean).join("");
    const finalStr = translated && translated.trim() ? translated.trim() : clean;
    _titleTransCache.set(clean, finalStr);
    return finalStr;
  } catch {
    return clean;
  }
}

function formatDuration(sec) {
  if (!sec || isNaN(sec)) return "00:00";
  const m = Math.floor(sec / 60);
  const s = Math.floor(sec % 60);
  return `${m.toString().padStart(2, "0")}:${s.toString().padStart(2, "0")}`;
}

function escapeHtml(str) {
  if (!str) return "";
  return String(str)
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;");
}

function showLoading(show, msg) {
  const resultSection = document.getElementById("resultSection");
  const loadingBox = document.getElementById("loadingBox");
  const spinner = document.querySelector(".spinner-inline");
  const btnText = document.querySelector(".btn-text-status");
  const stateDetails = loadingBox?.querySelector(".state-details");

  if (show) {
    resultSection.style.display = "block";
    loadingBox.style.display = "block";
    document.getElementById("singleVideoCard").style.display = "none";
    document.getElementById("batchVideoSection").style.display = "none";
    document.getElementById("errorBox").style.display = "none";
    if (spinner) spinner.style.display = "inline-block";
    if (btnText) btnText.textContent = "ĐANG BÓC TÁCH...";
    if (msg && stateDetails) stateDetails.textContent = msg;
  } else {
    loadingBox.style.display = "none";
    if (spinner) spinner.style.display = "none";
    if (btnText) btnText.textContent = "BÓC TÁCH VIDEO";
    if (stateDetails) stateDetails.textContent = "Trình duyệt đang kết nối trực tiếp để lấy luồng HD/4K và dịch tiêu đề";
  }
}

function showError(title, desc) {
  showLoading(false);
  const resultSection = document.getElementById("resultSection");
  const errorBox = document.getElementById("errorBox");
  document.getElementById("singleVideoCard").style.display = "none";
  document.getElementById("batchVideoSection").style.display = "none";
  resultSection.style.display = "block";
  errorBox.style.display = "block";
  document.getElementById("errorTitle").textContent = title;
  document.getElementById("errorDesc").textContent = desc;
  errorBox.scrollIntoView({ behavior: "smooth", block: "nearest" });
}

function resetSearch() {
  document.getElementById("resultSection").style.display = "none";
  document.getElementById("loadingBox").style.display = "none";
  document.getElementById("errorBox").style.display = "none";
  document.getElementById("singleVideoCard").style.display = "none";
  document.getElementById("batchVideoSection").style.display = "none";
  currentVideoData = null;
  batchVideosList = [];
  seenVideoIds.clear();
  profileIsLazy = false;
  profileSourceUrl = "";
  profileSecUserId = "";
  profileMixId = "";
  profileNextCursor = "";
  profileHasMore = false;
  stopAutoLoadFlag = true;
  autoLoadAllActive = false;
}

function initScrollReveal() {
  const targets = document.querySelectorAll(".spec-card, [data-reveal]");
  if ("IntersectionObserver" in window) {
    const observer = new IntersectionObserver((entries) => {
      entries.forEach(entry => {
        if (entry.isIntersecting) {
          entry.target.classList.add("is-revealed");
          observer.unobserve(entry.target);
        }
      });
    }, { threshold: 0.02, rootMargin: "0px 0px 80px 0px" });
    targets.forEach(t => observer.observe(t));
  } else {
    targets.forEach(t => t.classList.add("is-revealed"));
  }

  requestAnimationFrame(() => {
    targets.forEach(t => {
      if (t.getBoundingClientRect().top < window.innerHeight + 100) {
        t.classList.add("is-revealed");
      }
    });
  });
}
