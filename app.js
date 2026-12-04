/* Pi IPTV for Samsung Tizen TV (Chromium 85+ & webapis.avplay) */
(function () {
    "use strict";

    var REMOTE_PLAYLIST_URL = "https://raw.githubusercontent.com/andreytsar/pi-iptv/main/playlist.m3u";
    var LOCAL_PLAYLIST_URL = "playlist.m3u";
    var STORAGE_LAST_ID = "pi_iptv_last_channel_id";
    var STORAGE_CACHE_M3U = "pi_iptv_cached_m3u";

    var CATEGORY_ORDER = [
        ["All", "All"],
        ["News", "News"],
        ["Sports", "Sports"],
        ["Movies", "Movies"],
        ["Docs", "Docs"],
        ["Entertainment", "Ent."],
        ["Music", "Music"],
        ["Kids", "Kids"]
    ];

    var GROUP_COLORS = {
        "Israel - News & General": "#0284c7",
        "Israel - Entertainment & Series": "#7c3aed",
        "Israel - Sports": "#16a34a",
        "Israel - Kids": "#db2777",
        "Israel - Music": "#9333ea",
        "Israel - Kids & Music": "#db2777",
        "English - News & Business": "#2563eb",
        "English - Documentaries & Lifestyle": "#0d9488",
        "English - Movies": "#dc2626",
        "English - Sports": "#ca8a04",
        "English - Music": "#9333ea",
        "English - Kids": "#ea580c"
    };

    var LANGS = ["All", "Israel", "English"];

    var state = {
        channels: [],
        filtered: [],
        activeLang: "All",
        activeCat: "All",
        currentChannel: null,
        sidebarOpen: true,
        focusZone: 2, // 0 = lang pills, 1 = cat pills, 2 = channel list
        langFocusIdx: 0,
        catFocusIdx: 0,
        channelFocusIdx: 0,
        isPlaying: false,
        isPaused: false,
        retryDone: false,
        backConfirmUntil: 0,
        osdTimer: null,
        toastTimer: null
    };

    var dom = {
        avPlayer: document.getElementById("av-player"),
        htmlPlayer: document.getElementById("html-player"),
        backdrop: document.getElementById("video-backdrop"),
        backdropTitle: document.getElementById("backdrop-title"),
        backdropSub: document.getElementById("backdrop-sub"),
        osd: document.getElementById("osd"),
        osdBadge: document.getElementById("osd-badge"),
        osdChannel: document.getElementById("osd-channel"),
        osdGroup: document.getElementById("osd-group"),
        statusPill: document.getElementById("status-pill"),
        sidebar: document.getElementById("sidebar"),
        sourcePill: document.getElementById("source-pill"),
        channelCount: document.getElementById("channel-count"),
        langBar: document.getElementById("lang-bar"),
        catBar: document.getElementById("cat-bar"),
        channelList: document.getElementById("channel-list"),
        toast: document.getElementById("toast")
    };

    function hasAvPlay() {
        return typeof window.webapis !== "undefined" &&
               window.webapis &&
               typeof window.webapis.avplay !== "undefined";
    }

    function classifyGroup(group) {
        var low = (group || "").toLowerCase();
        var lang = low.indexOf("israel") === 0 ? "Israel" : "English";
        var cat = "News";
        if (low.indexOf("news") !== -1 || low.indexOf("general") !== -1 || low.indexOf("business") !== -1) {
            cat = "News";
        } else if (low.indexOf("sport") !== -1) {
            cat = "Sports";
        } else if (low.indexOf("movie") !== -1) {
            cat = "Movies";
        } else if (low.indexOf("doc") !== -1 || low.indexOf("lifestyle") !== -1) {
            cat = "Docs";
        } else if (low.indexOf("entertain") !== -1 || low.indexOf("series") !== -1) {
            cat = "Entertainment";
        } else if (low.indexOf("music") !== -1) {
            cat = "Music";
        } else if (low.indexOf("kid") !== -1) {
            cat = "Kids";
        }
        return { lang: lang, cat: cat };
    }

    function parseM3u(text) {
        var rawLines = (text || "").split(/\r?\n/);
        var lines = [];
        var i;
        for (i = 0; i < rawLines.length; i++) {
            var trimmed = rawLines[i].trim();
            if (trimmed) {
                lines.push(trimmed);
            }
        }

        var channels = [];
        i = 0;
        while (i < lines.length) {
            var line = lines[i];
            if (line.indexOf("#EXTINF:") === 0) {
                var extinf = line;
                var ua = "";
                var j = i + 1;
                while (j < lines.length && lines[j].indexOf("#") === 0) {
                    if (lines[j].indexOf("#EXTVLCOPT:http-user-agent=") === 0) {
                        ua = lines[j].substring("#EXTVLCOPT:http-user-agent=".length).trim();
                    }
                    j++;
                }
                if (j < lines.length) {
                    var url = lines[j];
                    var inQ = false;
                    var commaIdx = -1;
                    for (var c = 0; c < extinf.length; c++) {
                        var ch = extinf.charAt(c);
                        if (ch === '"') {
                            inQ = !inQ;
                        } else if (ch === "," && !inQ) {
                            commaIdx = c;
                        }
                    }
                    var name = commaIdx !== -1 ? extinf.substring(commaIdx + 1).trim() : url;
                    var grpM = extinf.match(/group-title="([^"]*)"/);
                    var logoM = extinf.match(/tvg-logo="([^"]*)"/);
                    var idM = extinf.match(/tvg-id="([^"]*)"/);
                    if (!ua) {
                        var uaM = extinf.match(/http-user-agent="([^"]*)"/);
                        if (uaM) {
                            ua = uaM[1];
                        }
                    }
                    var grp = (grpM && grpM[1]) ? grpM[1] : "General";
                    var cls = classifyGroup(grp);
                    channels.push({
                        index: channels.length + 1,
                        name: name,
                        url: url,
                        group: grp,
                        language: cls.lang,
                        category: cls.cat,
                        logoUrl: logoM ? logoM[1] : "",
                        tvgId: idM ? idM[1] : "",
                        userAgent: ua
                    });
                    i = j + 1;
                    continue;
                }
            }
            i++;
        }
        return channels;
    }

    function monogramText(name) {
        var parts = (name || "").split(/[\s\-()]+/).filter(Boolean);
        if (parts.length >= 2) {
            return (parts[0].charAt(0) + parts[1].charAt(0)).toUpperCase();
        }
        if (parts.length === 1) {
            return parts[0].substring(0, 3).toUpperCase();
        }
        return "TV";
    }

    function populateBadge(el, ch) {
        el.innerHTML = "";
        el.className = "badge";
        el.style.backgroundColor = GROUP_COLORS[ch.group] || "#334155";

        var mono = document.createElement("span");
        mono.className = "badge-monogram";
        mono.textContent = monogramText(ch.name);
        el.appendChild(mono);

        if (ch.logoUrl) {
            var img = document.createElement("img");
            img.className = "badge-img";
            img.alt = "";
            img.onload = function () {
                if (img.naturalWidth > 0) {
                    el.classList.add("has-logo");
                }
            };
            img.onerror = function () {
                if (img.parentNode) {
                    img.parentNode.removeChild(img);
                }
            };
            img.src = ch.logoUrl;
            el.appendChild(img);
        }
    }

    function httpGet(url, timeoutMs, onSuccess, onError) {
        try {
            var xhr = new XMLHttpRequest();
            xhr.open("GET", url, true);
            xhr.timeout = timeoutMs || 8000;
            xhr.onreadystatechange = function () {
                if (xhr.readyState === 4) {
                    if (xhr.status === 200 || (xhr.status === 0 && xhr.responseText)) {
                        onSuccess(xhr.responseText);
                    } else if (onError) {
                        onError(new Error("HTTP " + xhr.status));
                    }
                }
            };
            xhr.onerror = function () {
                if (onError) {
                    onError(new Error("Network error"));
                }
            };
            xhr.ontimeout = function () {
                if (onError) {
                    onError(new Error("Timeout"));
                }
            };
            xhr.send();
        } catch (err) {
            if (onError) {
                onError(err);
            }
        }
    }

    function getCategoryCounts() {
        var counts = {};
        var i;
        for (i = 0; i < CATEGORY_ORDER.length; i++) {
            counts[CATEGORY_ORDER[i][0]] = 0;
        }
        for (i = 0; i < state.channels.length; i++) {
            var ch = state.channels[i];
            if (state.activeLang !== "All" && ch.language !== state.activeLang) {
                continue;
            }
            counts.All++;
            if (typeof counts[ch.category] === "number") {
                counts[ch.category]++;
            }
        }
        return counts;
    }

    function applyFilter(preserveChannelId) {
        var list = [];
        for (var i = 0; i < state.channels.length; i++) {
            var ch = state.channels[i];
            if (state.activeLang !== "All" && ch.language !== state.activeLang) {
                continue;
            }
            if (state.activeCat !== "All" && ch.category !== state.activeCat) {
                continue;
            }
            list.push(ch);
        }
        state.filtered = list;

        var targetIdx = 0;
        if (preserveChannelId) {
            for (var k = 0; k < list.length; k++) {
                if (list[k].index === preserveChannelId) {
                    targetIdx = k;
                    break;
                }
            }
        }
        state.channelFocusIdx = targetIdx;
        renderPills();
        renderChannelList();
        updateFocusVisuals();
    }

    function renderPills() {
        dom.langBar.innerHTML = "";
        for (var i = 0; i < LANGS.length; i++) {
            (function (idx) {
                var lang = LANGS[idx];
                var btn = document.createElement("div");
                btn.className = "pill" + (state.activeLang === lang ? " active" : "");
                btn.textContent = lang;
                btn.setAttribute("data-lang-idx", String(idx));
                btn.onclick = function () {
                    selectLanguage(idx);
                };
                dom.langBar.appendChild(btn);
            })(i);
        }

        var counts = getCategoryCounts();
        dom.catBar.innerHTML = "";
        for (var j = 0; j < CATEGORY_ORDER.length; j++) {
            (function (idx) {
                var key = CATEGORY_ORDER[idx][0];
                var label = CATEGORY_ORDER[idx][1];
                var cnt = counts[key] || 0;
                var btn = document.createElement("div");
                btn.className = "pill" +
                    (state.activeCat === key ? " active" : "") +
                    (key !== "All" && cnt === 0 ? " disabled" : "");
                btn.textContent = label + " (" + cnt + ")";
                btn.setAttribute("data-cat-idx", String(idx));
                btn.onclick = function () {
                    if (key === "All" || cnt > 0) {
                        selectCategory(idx);
                    }
                };
                dom.catBar.appendChild(btn);
            })(j);
        }
    }

    function renderChannelList() {
        dom.channelList.innerHTML = "";
        dom.channelCount.textContent = state.filtered.length + " of " + state.channels.length + " channels";

        var lastGroup = null;
        for (var i = 0; i < state.filtered.length; i++) {
            (function (idx) {
                var ch = state.filtered[idx];
                if (ch.group !== lastGroup) {
                    lastGroup = ch.group;
                    var hdr = document.createElement("div");
                    hdr.className = "group-header";
                    hdr.textContent = ch.group;
                    hdr.style.borderLeftColor = GROUP_COLORS[ch.group] || "#0ea5e9";
                    dom.channelList.appendChild(hdr);
                }

                var row = document.createElement("div");
                row.className = "channel-row";
                if (state.currentChannel && state.currentChannel.index === ch.index) {
                    row.classList.add("playing");
                }
                row.setAttribute("data-ch-idx", String(idx));

                var num = document.createElement("div");
                num.className = "ch-num";
                num.textContent = String(ch.index);
                row.appendChild(num);

                var badge = document.createElement("div");
                populateBadge(badge, ch);
                row.appendChild(badge);

                var nameEl = document.createElement("div");
                nameEl.className = "ch-name";
                nameEl.setAttribute("dir", "auto");
                nameEl.textContent = ch.name;
                row.appendChild(nameEl);

                if (state.currentChannel && state.currentChannel.index === ch.index) {
                    var dot = document.createElement("div");
                    dot.className = "ch-live-dot";
                    dot.textContent = "● LIVE";
                    row.appendChild(dot);
                }

                row.onclick = function () {
                    state.focusZone = 2;
                    state.channelFocusIdx = idx;
                    updateFocusVisuals();
                    playChannel(ch);
                };

                dom.channelList.appendChild(row);
            })(i);
        }
    }

    function updateFocusVisuals() {
        var allFocused = document.querySelectorAll(".focused");
        for (var i = 0; i < allFocused.length; i++) {
            allFocused[i].classList.remove("focused");
        }
        if (!state.sidebarOpen) {
            return;
        }
        if (state.focusZone === 0) {
            var langEl = dom.langBar.querySelector('[data-lang-idx="' + state.langFocusIdx + '"]');
            if (langEl) {
                langEl.classList.add("focused");
            }
        } else if (state.focusZone === 1) {
            var catEl = dom.catBar.querySelector('[data-cat-idx="' + state.catFocusIdx + '"]');
            if (catEl) {
                catEl.classList.add("focused");
            }
        } else if (state.focusZone === 2) {
            var chEl = dom.channelList.querySelector('[data-ch-idx="' + state.channelFocusIdx + '"]');
            if (chEl) {
                chEl.classList.add("focused");
                scrollRowIntoView(chEl);
            }
        }
    }

    function scrollRowIntoView(el) {
        var container = dom.channelList;
        var top = el.offsetTop;
        var bottom = top + el.offsetHeight;
        var viewTop = container.scrollTop;
        var viewBottom = viewTop + container.clientHeight;
        if (top < viewTop + 60) {
            container.scrollTop = Math.max(0, top - 60);
        } else if (bottom > viewBottom - 24) {
            container.scrollTop = bottom - container.clientHeight + 24;
        }
    }

    function selectLanguage(idx) {
        state.langFocusIdx = idx;
        state.activeLang = LANGS[idx];
        var counts = getCategoryCounts();
        if (state.activeCat !== "All" && !counts[state.activeCat]) {
            state.activeCat = "All";
            state.catFocusIdx = 0;
        }
        applyFilter(state.currentChannel ? state.currentChannel.index : 0);
    }

    function selectCategory(idx) {
        state.catFocusIdx = idx;
        state.activeCat = CATEGORY_ORDER[idx][0];
        applyFilter(state.currentChannel ? state.currentChannel.index : 0);
    }

    function setSidebarOpen(open) {
        state.sidebarOpen = !!open;
        if (state.sidebarOpen) {
            dom.sidebar.classList.add("open");
            document.body.classList.add("sidebar-open");
            if (state.currentChannel) {
                for (var i = 0; i < state.filtered.length; i++) {
                    if (state.filtered[i].index === state.currentChannel.index) {
                        state.channelFocusIdx = i;
                        break;
                    }
                }
            }
            state.focusZone = 2;
            updateFocusVisuals();
            showOsd(true);
        } else {
            dom.sidebar.classList.remove("open");
            document.body.classList.remove("sidebar-open");
            updateFocusVisuals();
            showOsd(false);
        }
    }

    function setStatus(label, cssClass) {
        dom.statusPill.textContent = label;
        dom.statusPill.className = "status-pill " + (cssClass || "");
    }

    function showBackdrop(show, title, sub) {
        if (show) {
            dom.backdropTitle.textContent = title || "Pi IPTV";
            dom.backdropSub.textContent = sub || "";
            dom.backdrop.classList.remove("hidden");
        } else {
            dom.backdrop.classList.add("hidden");
        }
    }

    function showOsd(sticky) {
        if (state.osdTimer) {
            clearTimeout(state.osdTimer);
            state.osdTimer = null;
        }
        dom.osd.classList.add("visible");
        if (!sticky) {
            state.osdTimer = setTimeout(function () {
                if (!state.sidebarOpen) {
                    dom.osd.classList.remove("visible");
                }
            }, 4000);
        }
    }

    function showToast(msg) {
        if (state.toastTimer) {
            clearTimeout(state.toastTimer);
        }
        dom.toast.textContent = msg;
        dom.toast.classList.add("visible");
        state.toastTimer = setTimeout(function () {
            dom.toast.classList.remove("visible");
        }, 2500);
    }

    function stopPlayback() {
        state.isPlaying = false;
        state.isPaused = false;
        if (hasAvPlay()) {
            try {
                var st = webapis.avplay.getState();
                if (st && st !== "NONE") {
                    webapis.avplay.stop();
                }
            } catch (e1) {}
            try {
                webapis.avplay.close();
            } catch (e2) {}
        } else {
            try {
                dom.htmlPlayer.pause();
                dom.htmlPlayer.removeAttribute("src");
                dom.htmlPlayer.load();
            } catch (e3) {}
        }
    }

    function playChannel(ch) {
        if (!ch) {
            return;
        }
        state.currentChannel = ch;
        state.retryDone = false;
        state.isPaused = false;
        try {
            localStorage.setItem(STORAGE_LAST_ID, String(ch.index));
        } catch (e) {}

        populateBadge(dom.osdBadge, ch);
        dom.osdChannel.textContent = ch.index + ". " + ch.name;
        dom.osdGroup.textContent = ch.group;
        setStatus("CONNECTING...", "status-loading");
        showBackdrop(true, ch.name, "Connecting to stream...");
        showOsd(state.sidebarOpen);
        renderChannelList();
        updateFocusVisuals();

        startStream(ch);
    }

    function startStream(ch) {
        stopPlayback();

        if (hasAvPlay()) {
            try {
                webapis.avplay.open(ch.url);
                webapis.avplay.setDisplayRect(0, 0, 1920, 1080);
                try {
                    webapis.avplay.setDisplayMethod("PLAYER_DISPLAY_MODE_LETTER_BOX");
                } catch (dmErr) {}

                if (ch.userAgent) {
                    try {
                        webapis.avplay.setStreamingProperty("USER_AGENT", ch.userAgent);
                    } catch (uaErr) {}
                }

                webapis.avplay.setListener({
                    onbufferingstart: function () {
                        setStatus("BUFFERING...", "status-loading");
                        showOsd(state.sidebarOpen);
                    },
                    onbufferingprogress: function (percent) {
                        setStatus("BUFFERING " + percent + "%", "status-loading");
                    },
                    onbufferingcomplete: function () {
                        state.isPlaying = true;
                        showBackdrop(false);
                        setStatus("● LIVE", "status-live");
                        showOsd(state.sidebarOpen);
                    },
                    onerror: function (eventType) {
                        if (!state.retryDone && state.currentChannel && state.currentChannel.index === ch.index) {
                            state.retryDone = true;
                            setStatus("RECONNECTING...", "status-loading");
                            setTimeout(function () {
                                if (state.currentChannel && state.currentChannel.index === ch.index) {
                                    startStream(ch);
                                }
                            }, 1200);
                            return;
                        }
                        state.isPlaying = false;
                        setStatus("OFFLINE", "status-error");
                        showBackdrop(true, ch.name, "Stream unavailable (" + eventType + ")");
                        showOsd(true);
                    },
                    onstreamcompleted: function () {
                        if (state.currentChannel && state.currentChannel.index === ch.index) {
                            startStream(ch);
                        }
                    }
                });

                webapis.avplay.prepareAsync(
                    function () {
                        state.isPlaying = true;
                        showBackdrop(false);
                        setStatus("● LIVE", "status-live");
                        try {
                            webapis.avplay.play();
                        } catch (playErr) {
                            setStatus("ERROR", "status-error");
                            showBackdrop(true, ch.name, playErr.message || "Play failed");
                        }
                        showOsd(state.sidebarOpen);
                    },
                    function (err) {
                        state.isPlaying = false;
                        setStatus("ERROR", "status-error");
                        showBackdrop(true, ch.name, (err && err.message) ? err.message : "Failed to load stream");
                        showOsd(true);
                    }
                );
            } catch (err) {
                setStatus("ERROR", "status-error");
                showBackdrop(true, ch.name, err.message || "AVPlay error");
                showOsd(true);
            }
        } else {
            // Desktop browser fallback for local preview
            dom.htmlPlayer.style.display = "block";
            dom.htmlPlayer.src = ch.url;
            dom.htmlPlayer.onplaying = function () {
                state.isPlaying = true;
                showBackdrop(false);
                setStatus("● LIVE", "status-live");
            };
            dom.htmlPlayer.onerror = function () {
                setStatus("HTML5 N/A", "status-error");
                showBackdrop(true, ch.name, "HLS stream requires Samsung TV AVPlay");
            };
            dom.htmlPlayer.play().catch(function () {});
        }
    }

    function togglePause() {
        if (!state.currentChannel) {
            return;
        }
        if (hasAvPlay()) {
            try {
                var st = webapis.avplay.getState();
                if (st === "PLAYING") {
                    webapis.avplay.pause();
                    state.isPaused = true;
                    setStatus("PAUSED", "status-paused");
                    showOsd(true);
                } else if (st === "PAUSED") {
                    webapis.avplay.play();
                    state.isPaused = false;
                    setStatus("● LIVE", "status-live");
                    showOsd(state.sidebarOpen);
                }
            } catch (e) {}
        } else if (dom.htmlPlayer.paused) {
            dom.htmlPlayer.play().catch(function () {});
            state.isPaused = false;
            setStatus("● LIVE", "status-live");
        } else {
            dom.htmlPlayer.pause();
            state.isPaused = true;
            setStatus("PAUSED", "status-paused");
        }
    }

    function zapChannel(delta) {
        var pool = state.filtered.length ? state.filtered : state.channels;
        if (!pool.length) {
            return;
        }
        var curPos = -1;
        if (state.currentChannel) {
            for (var i = 0; i < pool.length; i++) {
                if (pool[i].index === state.currentChannel.index) {
                    curPos = i;
                    break;
                }
            }
        }
        var nextPos = curPos === -1 ? 0 : (curPos + delta + pool.length) % pool.length;
        state.channelFocusIdx = nextPos;
        playChannel(pool[nextPos]);
    }

    function exitApp() {
        stopPlayback();
        if (typeof window.tizen !== "undefined" && window.tizen.application) {
            try {
                window.tizen.application.getCurrentApplication().exit();
                return;
            } catch (e) {}
        }
        window.close();
    }

    function handleBackKey() {
        if (!state.sidebarOpen) {
            setSidebarOpen(true);
            return;
        }
        var now = Date.now();
        if (now < state.backConfirmUntil) {
            exitApp();
        } else {
            state.backConfirmUntil = now + 2500;
            showToast("Press Back again to exit");
        }
    }

    function onKeyDown(e) {
        var code = e.keyCode;
        var handled = true;

        // Back / Return (10009 on Tizen, 27 Esc, 8 Backspace in browser)
        if (code === 10009 || code === 27) {
            handleBackKey();
        } else if (code === 427) { // ChannelUp
            zapChannel(1);
        } else if (code === 428) { // ChannelDown
            zapChannel(-1);
        } else if (code === 10252 || code === 415 || code === 19 || code === 32) { // Play/Pause/Space
            togglePause();
        } else if (code === 457) { // Info
            showOsd(false);
        } else if (!state.sidebarOpen) {
            if (code === 13 || code === 37 || code === 39) { // Enter, Left, Right
                setSidebarOpen(true);
            } else if (code === 38) { // Up
                zapChannel(1);
            } else if (code === 40) { // Down
                zapChannel(-1);
            } else {
                handled = false;
            }
        } else {
            // Sidebar is open
            if (state.focusZone === 0) {
                if (code === 37) {
                    state.langFocusIdx = (state.langFocusIdx - 1 + LANGS.length) % LANGS.length;
                    updateFocusVisuals();
                } else if (code === 39) {
                    state.langFocusIdx = (state.langFocusIdx + 1) % LANGS.length;
                    updateFocusVisuals();
                } else if (code === 40) {
                    state.focusZone = 1;
                    updateFocusVisuals();
                } else if (code === 13) {
                    selectLanguage(state.langFocusIdx);
                } else {
                    handled = false;
                }
            } else if (state.focusZone === 1) {
                if (code === 37) {
                    state.catFocusIdx = (state.catFocusIdx - 1 + CATEGORY_ORDER.length) % CATEGORY_ORDER.length;
                    updateFocusVisuals();
                } else if (code === 39) {
                    state.catFocusIdx = (state.catFocusIdx + 1) % CATEGORY_ORDER.length;
                    updateFocusVisuals();
                } else if (code === 38) {
                    state.focusZone = 0;
                    updateFocusVisuals();
                } else if (code === 40) {
                    if (state.filtered.length > 0) {
                        state.focusZone = 2;
                        updateFocusVisuals();
                    }
                } else if (code === 13) {
                    selectCategory(state.catFocusIdx);
                } else {
                    handled = false;
                }
            } else {
                // Zone 2: Channel list
                if (code === 38) { // Up
                    if (state.channelFocusIdx > 0) {
                        state.channelFocusIdx--;
                        updateFocusVisuals();
                    } else {
                        state.focusZone = 1;
                        updateFocusVisuals();
                    }
                } else if (code === 40) { // Down
                    if (state.channelFocusIdx < state.filtered.length - 1) {
                        state.channelFocusIdx++;
                        updateFocusVisuals();
                    }
                } else if (code === 37) { // Left -> collapse guide into fullscreen
                    setSidebarOpen(false);
                } else if (code === 13) { // Enter
                    var chosen = state.filtered[state.channelFocusIdx];
                    if (chosen) {
                        if (state.currentChannel && state.currentChannel.index === chosen.index) {
                            setSidebarOpen(false);
                        } else {
                            playChannel(chosen);
                        }
                    }
                } else {
                    handled = false;
                }
            }
        }

        if (handled) {
            e.preventDefault();
        }
    }

    function registerTvKeys() {
        if (typeof window.tizen === "undefined" || !window.tizen.tvinputdevice) {
            return;
        }
        var keys = [
            "MediaPlay",
            "MediaPause",
            "MediaPlayPause",
            "MediaStop",
            "ChannelUp",
            "ChannelDown",
            "Info"
        ];
        for (var i = 0; i < keys.length; i++) {
            try {
                window.tizen.tvinputdevice.registerKey(keys[i]);
            } catch (e) {}
        }
    }

    function loadChannelsFromText(text, sourceLabel, isOnline, autoPlayIfIdle) {
        var parsed = parseM3u(text);
        if (!parsed.length) {
            return;
        }
        state.channels = parsed;
        dom.sourcePill.textContent = sourceLabel;
        if (isOnline) {
            dom.sourcePill.classList.add("online");
        } else {
            dom.sourcePill.classList.remove("online");
        }

        var savedId = 1;
        try {
            var rawId = parseInt(localStorage.getItem(STORAGE_LAST_ID) || "1", 10);
            if (!isNaN(rawId) && rawId > 0) {
                savedId = rawId;
            }
        } catch (e) {}

        var targetId = state.currentChannel ? state.currentChannel.index : savedId;
        applyFilter(targetId);

        if (autoPlayIfIdle && !state.currentChannel && state.filtered.length > 0) {
            var initial = state.filtered[state.channelFocusIdx] || state.filtered[0];
            playChannel(initial);
        }
    }

    function init() {
        registerTvKeys();
        document.addEventListener("keydown", onKeyDown, false);
        document.body.classList.add("sidebar-open");

        document.addEventListener("visibilitychange", function () {
            if (document.hidden) {
                stopPlayback();
            } else if (state.currentChannel) {
                playChannel(state.currentChannel);
            }
        });
        window.addEventListener("unload", stopPlayback);

        // 1. Load cached or bundled playlist immediately for instant boot
        var cached = "";
        try {
            cached = localStorage.getItem(STORAGE_CACHE_M3U) || "";
        } catch (e) {}
        if (cached) {
            loadChannelsFromText(cached, "Cached", false, true);
        }

        httpGet(LOCAL_PLAYLIST_URL, 4000, function (localText) {
            if (!state.channels.length) {
                loadChannelsFromText(localText, "Bundled", false, true);
            }
        });

        // 2. Refresh playlist in background from GitHub
        httpGet(REMOTE_PLAYLIST_URL + "?t=" + Date.now(), 8000, function (remoteText) {
            if (remoteText && remoteText.indexOf("#EXTINF:") !== -1) {
                try {
                    localStorage.setItem(STORAGE_CACHE_M3U, remoteText);
                } catch (e) {}
                loadChannelsFromText(remoteText, "GitHub Live", true, !state.currentChannel);
            }
        });
    }

    window.addEventListener("DOMContentLoaded", init);
})();
