/**
 * 日文 N5 單字漫畫館｜主應用程式控制器
 * - 載入 data/jlpt_n5.json（800 筆完整 JLPT N5 字彙＋振假名＋音調核＋繁中例句）
 * - 12 大生活主題總覽牆（支援詞性快捷篩選與每主題已學會進度）
 * - 單卡精讀 / 6 卡列表、一鍵開關振假名（Furigana）與羅馬拼音、鍵盤翻頁與 JSON 備份
 */
(function () {
  const STORAGE_FAVS = "jlptN5Comic_favs_v1";
  const STORAGE_MASTERED = "jlptN5Comic_mastered_v1";
  const STORAGE_PRACTICE = "jlptN5Comic_practice_v1";

  const POS_GROUPS = [
    { id: "ALL", label: "全部" },
    { id: "名詞", label: "名詞" },
    { id: "動詞", label: "動詞" },
    { id: "形容詞", label: "形容詞" },
    { id: "外來語", label: "外來語" },
    { id: "副詞・句構", label: "副詞・句構" },
  ];

  let allWords = [];
  let topics = [];
  let topicMap = new Map();
  let wordById = new Map();

  const state = {
    mode: "topics",
    hubPos: "ALL",
    posGroup: "ALL",
    topic: "ALL",
    search: "",
    showFurigana: true,
    showRomaji: true,
    onlyFav: false,
    onlyPractice: false,
    onlyUnmastered: true,
    layoutMode: "single",
    currentIndex: 0,
    favs: new Set(safeLoadJSON(STORAGE_FAVS, [])),
    mastered: new Set(safeLoadJSON(STORAGE_MASTERED, [])),
    practice: new Set(safeLoadJSON(STORAGE_PRACTICE, [])),
  };

  function safeLoadJSON(key, fallback) {
    try {
      const raw = localStorage.getItem(key);
      return raw ? JSON.parse(raw) : fallback;
    } catch {
      return fallback;
    }
  }

  function safeSaveJSON(key, val) {
    try {
      localStorage.setItem(key, JSON.stringify(val));
    } catch {}
  }

  function escapeHtml(str) {
    return String(str ?? "")
      .replace(/&/g, "&amp;")
      .replace(/</g, "&lt;")
      .replace(/>/g, "&gt;")
      .replace(/"/g, "&quot;")
      .replace(/'/g, "&#39;");
  }

  /**
   * 將 Anki 振假名格式 `妹[いもうと]は <b>高校[こうこう]</b>に` 安全轉為 HTML <ruby> 與高亮
   */
  function renderRubySegment(text) {
    // 移除 Anki 振假名前的分隔空白（僅限日文字元之間）
    const cleaned = String(text || "").replace(/\s+(?=[\u3040-\u30ff\u4e00-\u9fff々ヶ])/g, "");
    let out = "";
    const regex = /([\u4e00-\u9fff々ヶ]+)\[([^\[\]]+)\]/g;
    let last = 0;
    let m;
    while ((m = regex.exec(cleaned)) !== null) {
      if (m.index > last) {
        out += escapeHtml(cleaned.slice(last, m.index));
      }
      out += `<ruby>${escapeHtml(m[1])}<rt>${escapeHtml(m[2])}</rt></ruby>`;
      last = regex.lastIndex;
    }
    if (last < cleaned.length) {
      out += escapeHtml(cleaned.slice(last));
    }
    return out;
  }

  function renderFuriganaHtml(raw) {
    const str = String(raw || "");
    const parts = str.split(/(<b>[\s\S]*?<\/b>)/g);
    return parts
      .map((part) => {
        if (part.startsWith("<b>") && part.endsWith("</b>")) {
          const inner = part.slice(3, -4);
          return `<mark class="jp-highlight">${renderRubySegment(inner)}</mark>`;
        }
        return renderRubySegment(part);
      })
      .join("");
  }

  function showToast(msg) {
    const el = document.getElementById("toast");
    el.textContent = msg;
    el.classList.remove("hidden");
    clearTimeout(window.__toastTimer);
    window.__toastTimer = setTimeout(() => el.classList.add("hidden"), 2300);
  }

  function matchesPos(word, posKey) {
    if (posKey === "ALL") return true;
    return word.posGroup === posKey;
  }

  function getFilteredWords() {
    const q = state.search.trim().toLowerCase();
    return allWords.filter((item) => {
      if (!matchesPos(item, state.posGroup)) return false;
      if (state.topic !== "ALL" && item.topic !== state.topic) return false;
      if (state.onlyFav && !state.favs.has(item.id)) return false;
      if (state.onlyPractice && !state.practice.has(item.id)) return false;
      if (
        state.onlyUnmastered &&
        (state.mastered.has(item.id) || state.practice.has(item.id) || state.favs.has(item.id))
      ) {
        return false;
      }
      if (!q) return true;
      return (
        item.word.toLowerCase().includes(q) ||
        item.kana.toLowerCase().includes(q) ||
        (item.romaji || "").toLowerCase().includes(q) ||
        item.meaning.toLowerCase().includes(q) ||
        (item.etymology || "").toLowerCase().includes(q) ||
        (item.ex1Jp || "").toLowerCase().includes(q) ||
        (item.ex1Zh || "").toLowerCase().includes(q)
      );
    });
  }

  function updateStats() {
    const total = allWords.length;
    const favCount = allWords.filter((w) => state.favs.has(w.id)).length;
    const practiceCount = allWords.filter((w) => state.practice.has(w.id)).length;
    const masteredCount = allWords.filter((w) => state.mastered.has(w.id)).length;
    const pct = total > 0 ? Math.round((masteredCount / total) * 100) : 0;

    document.getElementById("statTotal").textContent = total.toLocaleString();
    document.getElementById("statFav").textContent = favCount.toLocaleString();
    document.getElementById("statPractice").textContent = practiceCount.toLocaleString();
    document.getElementById("statMastered").textContent = masteredCount.toLocaleString();
    document.getElementById("progressBar").style.width = `${pct}%`;
    document.getElementById("progressPct").textContent = `${pct}%`;
  }

  function renderTopicsHub() {
    const grid = document.getElementById("topicsGrid");
    const scoped = allWords.filter((w) => matchesPos(w, state.hubPos));

    grid.innerHTML = topics
      .map((t) => {
        const list = scoped.filter((w) => w.topic === t.id);
        const mastered = list.filter((w) => state.mastered.has(w.id)).length;
        const pct = list.length ? Math.round((mastered / list.length) * 100) : 0;
        return `
          <article class="topic-card">
            <div>
              <div class="topic-card-top">
                <div class="topic-title-wrap">
                  <span class="topic-icon" aria-hidden="true">${escapeHtml(t.icon)}</span>
                  <h3 class="topic-name">${escapeHtml(t.name)}</h3>
                </div>
                <span class="topic-count-badge">${list.length} 字</span>
              </div>
              <p class="topic-desc" style="margin-top:8px">${escapeHtml(t.desc)}</p>
            </div>
            <div>
              <div class="topic-progress-row">
                <span>已學會 ${mastered}/${list.length}</span>
                <div class="topic-bar"><div class="topic-bar-fill" style="width:${pct}%"></div></div>
                <span>${pct}%</span>
              </div>
              <div class="topic-actions" style="margin-top:10px">
                <button type="button" class="comic-btn btn-primary" data-open-topic="${escapeHtml(t.id)}" ${list.length === 0 ? "disabled" : ""}>📖 開始背誦</button>
                <button type="button" class="comic-btn btn-mint" data-quiz-topic="${escapeHtml(t.id)}" ${list.length < 4 ? "disabled" : ""}>🎯 測驗主題</button>
              </div>
            </div>
          </article>
        `;
      })
      .join("");
  }

  function renderStudyFilters() {
    const posTabs = document.getElementById("posTabs");
    posTabs.innerHTML = POS_GROUPS.map((p) => {
      const count = allWords.filter((w) => matchesPos(w, p.id)).length;
      const active = state.posGroup === p.id ? "active" : "";
      return `<button type="button" class="tier-chip ${active}" data-study-pos="${escapeHtml(p.id)}">${escapeHtml(p.label)} (${count})</button>`;
    }).join("");

    const topicSel = document.getElementById("topicSelect");
    const posScoped = allWords.filter((w) => matchesPos(w, state.posGroup));
    topicSel.innerHTML =
      `<option value="ALL">全部主題 (${posScoped.length})</option>` +
      topics
        .map((t) => {
          const c = posScoped.filter((w) => w.topic === t.id).length;
          return `<option value="${escapeHtml(t.id)}">${escapeHtml(t.icon)} ${escapeHtml(t.name)} (${c})</option>`;
        })
        .join("");
    topicSel.value = state.topic;

    syncToggleButtonsUI();
  }

  function syncToggleButtonsUI() {
    document.getElementById("btnToggleFurigana").classList.toggle("active-sakura", state.showFurigana);
    document.getElementById("btnToggleRomaji").classList.toggle("active", state.showRomaji);
    document.getElementById("btnFilterUnmastered").classList.toggle("active", state.onlyUnmastered);
    document.getElementById("btnFilterPractice").classList.toggle("active-coral", state.onlyPractice);
    document.getElementById("btnFilterFav").classList.toggle("active", state.onlyFav);
    document.body.classList.toggle("hide-furigana", !state.showFurigana);
  }

  function renderCards() {
    const list = getFilteredWords();
    const grid = document.getElementById("cardsGrid");
    const empty = document.getElementById("emptyState");
    const pagerBar = document.getElementById("pagerBar");
    const summary = document.getElementById("resultSummary");
    const jumpInput = document.getElementById("jumpInput");
    const btnPrev = document.getElementById("btnPrev");
    const btnNext = document.getElementById("btnNext");

    if (list.length === 0) {
      grid.innerHTML = "";
      empty.classList.remove("hidden");
      pagerBar.classList.add("hidden");
      return;
    }

    empty.classList.add("hidden");
    pagerBar.classList.remove("hidden");

    const perPage = state.layoutMode === "single" ? 1 : 6;
    const totalPages = Math.max(1, Math.ceil(list.length / perPage));
    if (state.currentIndex < 0) state.currentIndex = 0;
    if (state.currentIndex >= totalPages) state.currentIndex = totalPages - 1;

    const startIdx = state.currentIndex * perPage;
    const visibleList = list.slice(startIdx, startIdx + perPage);

    if (state.layoutMode === "single") {
      grid.className = "cards-single";
      summary.textContent = `第 ${(state.currentIndex + 1).toLocaleString()} / ${list.length.toLocaleString()} 字`;
      btnPrev.textContent = "← 上一個";
      btnNext.textContent = "下一個 →";
    } else {
      grid.className = "cards-grid";
      summary.textContent = `第 ${state.currentIndex + 1} / ${totalPages.toLocaleString()} 頁（共 ${list.length.toLocaleString()} 字）`;
      btnPrev.textContent = "← 上一頁";
      btnNext.textContent = "下一頁 →";
    }

    jumpInput.max = String(totalPages);
    jumpInput.value = String(state.currentIndex + 1);

    grid.innerHTML = visibleList
      .map((item) => {
        const isFav = state.favs.has(item.id);
        const isPractice = state.practice.has(item.id);
        const isMastered = state.mastered.has(item.id);
        const tMeta = topicMap.get(item.topic) || { icon: "🌸", name: "N5" };
        const hasExtraBox = Boolean(item.etymology || item.relWord || item.note);

        let extraBoxHtml = "";
        if (item.etymology) {
          extraBoxHtml = `<div class="meaning-box meaning-secondary"><span class="meaning-tag tag-etym">外來語語源</span>${escapeHtml(item.etymology)}</div>`;
        } else if (item.relWord) {
          const tagLabel = item.relTag === "対" ? "反義詞 対" : "關聯詞 関";
          extraBoxHtml = `<div class="meaning-box meaning-secondary jp-font"><span class="meaning-tag tag-secondary">${tagLabel}</span>${renderFuriganaHtml(item.relFuri || item.relWord)}（${escapeHtml(item.relZh)}）</div>`;
        } else if (item.note) {
          extraBoxHtml = `<div class="meaning-box meaning-secondary jp-font"><span class="meaning-tag tag-secondary">用法補充</span>${escapeHtml(item.note)}</div>`;
        }

        return `
          <article class="word-card">
            <div class="card-head">
              <div class="card-meta-row">
                <div class="badge-group">
                  <span class="badge-pill badge-n5">JLPT N5</span>
                  <span class="badge-pill badge-topic">${escapeHtml(tMeta.icon)} ${escapeHtml(tMeta.name)}</span>
                  <span class="badge-pill badge-pos">${escapeHtml(item.pos)}</span>
                  ${item.accent ? `<span class="badge-pill badge-accent" title="東京標準音調核">音調 ${escapeHtml(item.accent)}</span>` : ""}
                </div>
                <div class="card-mark-btns">
                  <button type="button" class="mark-btn mark-btn-icon ${isFav ? "is-fav" : ""}" data-action="fav" data-id="${escapeHtml(item.id)}" title="收藏單字">${isFav ? "★" : "☆"}</button>
                  <button type="button" class="mark-btn ${isPractice ? "is-practice" : ""}" data-action="practice" data-id="${escapeHtml(item.id)}">${isPractice ? "📌 需練習" : "📌 練習"}</button>
                  <button type="button" class="mark-btn ${isMastered ? "is-mastered" : ""}" data-action="master" data-id="${escapeHtml(item.id)}">${isMastered ? "✓ 已學會" : "學會"}</button>
                </div>
              </div>

              <div class="word-title-row">
                <div class="word-left">
                  <div class="word-main-line">
                    <h2 class="word-text jp-font">${escapeHtml(item.word)}</h2>
                    ${
                      state.showFurigana && item.hasKanji && item.kana !== item.word
                        ? `<span class="kana-reading jp-font">${escapeHtml(item.kana)}</span>`
                        : ""
                    }
                  </div>
                  ${state.showRomaji && item.romaji ? `<span class="romaji-text">${escapeHtml(item.romaji)}</span>` : ""}
                </div>
                <div class="audio-btns">
                  <button type="button" class="comic-btn btn-primary-sm" data-action="speak-word" data-id="${escapeHtml(item.id)}">🔊 日語發音</button>
                  <button type="button" class="comic-btn btn-white-sm" data-action="speak-slow" data-id="${escapeHtml(item.id)}">🐢 慢速</button>
                </div>
              </div>

              <div class="meanings-grid ${hasExtraBox ? "" : "single-col"}">
                <div class="meaning-box meaning-common">
                  <span class="meaning-tag tag-common">繁中意思</span>${escapeHtml(item.meaning)}
                </div>
                ${extraBoxHtml}
              </div>
            </div>

            <!-- Comic Panel 1: Real N5 Example + Chick Memory Tip -->
            <div class="dialogue-panel halftone-matcha">
              <div class="dialogue-head">
                <span class="dialogue-badge dbadge-common">① N5 實戰例句與小雞筆記</span>
                ${
                  item.ex1Jp
                    ? `<button type="button" class="comic-btn btn-white-sm" data-action="speak-ex1" data-id="${escapeHtml(item.id)}">🔊 朗讀例句</button>`
                    : ""
                }
              </div>
              <div class="dialogue-turns">
                <div class="turn-row">
                  <img src="assets/shiba-avatar.webp" alt="柴犬小柴" class="avatar-img" width="42" height="42" />
                  <div class="speech-bubble shiba">
                    <div class="bubble-head">
                      <span class="speaker-name speaker-shiba">🐕 小柴 · 實戰例句</span>
                      ${item.ex1Jp ? `<button type="button" class="line-play-btn" data-action="speak-ex1" data-id="${escapeHtml(item.id)}">▶ 讀這句</button>` : ""}
                    </div>
                    <p class="bubble-jp jp-font">${renderFuriganaHtml(item.ex1Furi || item.ex1Jp)}</p>
                    <p class="bubble-zh">${escapeHtml(item.ex1Zh)}</p>
                  </div>
                </div>
                <div class="turn-row is-chick">
                  <div class="speech-bubble chick">
                    <div class="bubble-head">
                      <span class="speaker-name speaker-chick">🐥 鉢巻小雞 · 必背重點</span>
                    </div>
                    <p class="bubble-zh" style="color:var(--ink);font-weight:700;margin:0">${escapeHtml(item.chickTip)}</p>
                  </div>
                  <img src="assets/chick-avatar.webp" alt="黃色小雞" class="avatar-img" width="42" height="42" />
                </div>
              </div>
            </div>

            ${
              item.ex2Jp
                ? `
            <!-- Comic Panel 2: Extra Example Sentence -->
            <div class="dialogue-panel halftone-yellow">
              <div class="dialogue-head">
                <span class="dialogue-badge dbadge-secondary">② 延伸日常會話例句</span>
                <button type="button" class="comic-btn btn-white-sm" data-action="speak-ex2" data-id="${escapeHtml(item.id)}">🔊 朗讀這句</button>
              </div>
              <div class="turn-row">
                <img src="assets/shiba-avatar.webp" alt="柴犬小柴" class="avatar-img" width="42" height="42" />
                <div class="speech-bubble shiba">
                  <p class="bubble-jp jp-font">${renderFuriganaHtml(item.ex2Furi || item.ex2Jp)}</p>
                  <p class="bubble-zh">${escapeHtml(item.ex2Zh)}</p>
                </div>
              </div>
            </div>`
                : ""
            }
          </article>
        `;
      })
      .join("");
  }

  function switchMode(mode) {
    state.mode = mode;
    window.JaAudioEngine.stopSpeech();

    document.getElementById("topicsView").classList.toggle("hidden", mode !== "topics");
    document.getElementById("studyView").classList.toggle("hidden", mode !== "study");
    document.getElementById("quizView").classList.toggle("hidden", mode !== "quiz");

    document.getElementById("btnModeTopics").classList.toggle("active", mode === "topics");
    document.getElementById("btnModeStudy").classList.toggle("active", mode === "study");
    document.getElementById("btnModeQuiz").classList.toggle("active", mode === "quiz");

    if (mode === "topics") {
      renderTopicsHub();
    } else if (mode === "study") {
      renderStudyFilters();
      renderCards();
    } else if (mode === "quiz") {
      window.JaQuizEngine.updatePoolInfo();
    }
  }

  function markPractice(id) {
    state.practice.add(id);
    state.mastered.delete(id);
    safeSaveJSON(STORAGE_PRACTICE, Array.from(state.practice));
    safeSaveJSON(STORAGE_MASTERED, Array.from(state.mastered));
    updateStats();
  }

  function bindEvents() {
    document.getElementById("btnModeTopics").addEventListener("click", () => switchMode("topics"));
    document.getElementById("btnModeStudy").addEventListener("click", () => switchMode("study"));
    document.getElementById("btnModeQuiz").addEventListener("click", () => {
      switchMode("quiz");
      window.JaQuizEngine.showSetupScreen();
    });

    document.getElementById("topicHubPosBar").addEventListener("click", (e) => {
      const btn = e.target.closest("button[data-hub-pos]");
      if (!btn) return;
      state.hubPos = btn.getAttribute("data-hub-pos");
      document.querySelectorAll("#topicHubPosBar .tier-chip").forEach((b) => b.classList.toggle("active", b === btn));
      renderTopicsHub();
    });

    document.getElementById("topicsGrid").addEventListener("click", (e) => {
      const openBtn = e.target.closest("button[data-open-topic]");
      if (openBtn) {
        state.posGroup = state.hubPos;
        state.topic = openBtn.getAttribute("data-open-topic");
        state.search = "";
        state.onlyFav = false;
        state.onlyPractice = false;
        state.onlyUnmastered = false;
        state.currentIndex = 0;
        document.getElementById("searchInput").value = "";
        switchMode("study");
        return;
      }
      const quizBtn = e.target.closest("button[data-quiz-topic]");
      if (quizBtn) {
        const tid = quizBtn.getAttribute("data-quiz-topic");
        switchMode("quiz");
        window.JaQuizEngine.configureAndOpen({ scopePos: state.hubPos, scopeTopic: tid });
      }
    });

    document.getElementById("searchInput").addEventListener("input", (e) => {
      state.search = e.target.value;
      state.currentIndex = 0;
      renderCards();
    });

    document.getElementById("posTabs").addEventListener("click", (e) => {
      const btn = e.target.closest("button[data-study-pos]");
      if (!btn) return;
      state.posGroup = btn.getAttribute("data-study-pos");
      state.currentIndex = 0;
      renderStudyFilters();
      renderCards();
    });

    document.getElementById("topicSelect").addEventListener("change", (e) => {
      state.topic = e.target.value;
      state.currentIndex = 0;
      renderCards();
    });

    document.getElementById("btnToggleFurigana").addEventListener("click", () => {
      state.showFurigana = !state.showFurigana;
      syncToggleButtonsUI();
      renderCards();
    });

    document.getElementById("btnToggleRomaji").addEventListener("click", () => {
      state.showRomaji = !state.showRomaji;
      syncToggleButtonsUI();
      renderCards();
    });

    document.getElementById("btnFilterUnmastered").addEventListener("click", () => {
      state.onlyUnmastered = !state.onlyUnmastered;
      if (state.onlyUnmastered) {
        state.onlyFav = false;
        state.onlyPractice = false;
      }
      state.currentIndex = 0;
      syncToggleButtonsUI();
      renderCards();
    });

    document.getElementById("btnFilterPractice").addEventListener("click", () => {
      state.onlyPractice = !state.onlyPractice;
      if (state.onlyPractice) {
        state.onlyUnmastered = false;
        state.onlyFav = false;
      }
      state.currentIndex = 0;
      syncToggleButtonsUI();
      renderCards();
    });

    document.getElementById("btnFilterFav").addEventListener("click", () => {
      state.onlyFav = !state.onlyFav;
      if (state.onlyFav) {
        state.onlyUnmastered = false;
        state.onlyPractice = false;
      }
      state.currentIndex = 0;
      syncToggleButtonsUI();
      renderCards();
    });

    document.getElementById("btnToggleLayout").addEventListener("click", (e) => {
      state.layoutMode = state.layoutMode === "single" ? "grid" : "single";
      state.currentIndex = 0;
      e.currentTarget.textContent = state.layoutMode === "single" ? "📋 改看列表" : "🃏 改單張精讀";
      renderCards();
    });

    document.getElementById("btnQuizCurrentFilter").addEventListener("click", () => {
      switchMode("quiz");
      window.JaQuizEngine.configureAndOpen({ scopePos: "FILTER", scopeTopic: "ALL" });
    });

    document.getElementById("btnResetFilters").addEventListener("click", () => {
      state.posGroup = "ALL";
      state.topic = "ALL";
      state.search = "";
      state.onlyFav = false;
      state.onlyPractice = false;
      state.onlyUnmastered = false;
      state.currentIndex = 0;
      document.getElementById("searchInput").value = "";
      renderStudyFilters();
      renderCards();
    });

    // Event Delegation for cardsGrid
    document.getElementById("cardsGrid").addEventListener("click", (e) => {
      const btn = e.target.closest("button[data-action]");
      if (!btn) return;
      const action = btn.getAttribute("data-action");
      const id = btn.getAttribute("data-id");
      const wordObj = wordById.get(id);
      if (!wordObj) return;

      if (action === "fav") {
        if (state.favs.has(id)) {
          state.favs.delete(id);
          showToast(`已取消收藏「${wordObj.word}」`);
        } else {
          state.favs.add(id);
          showToast(`已收藏「${wordObj.word}」⭐`);
        }
        safeSaveJSON(STORAGE_FAVS, Array.from(state.favs));
        updateStats();
        renderCards();
      } else if (action === "practice") {
        if (state.practice.has(id)) {
          state.practice.delete(id);
          showToast(`已取消「${wordObj.word}」需練習標記`);
        } else {
          state.practice.add(id);
          state.mastered.delete(id);
          safeSaveJSON(STORAGE_MASTERED, Array.from(state.mastered));
          showToast(`已將「${wordObj.word}」加入需練習 📌`);
        }
        safeSaveJSON(STORAGE_PRACTICE, Array.from(state.practice));
        updateStats();
        renderCards();
      } else if (action === "master") {
        if (state.mastered.has(id)) {
          state.mastered.delete(id);
          showToast(`已取消「${wordObj.word}」已學會標記`);
        } else {
          state.mastered.add(id);
          state.practice.delete(id);
          safeSaveJSON(STORAGE_PRACTICE, Array.from(state.practice));
          showToast(`太棒了！「${wordObj.word}」已標記為已學會 🌸`);
        }
        safeSaveJSON(STORAGE_MASTERED, Array.from(state.mastered));
        updateStats();
        renderCards();
      } else if (action === "speak-word") {
        window.JaAudioEngine.speakJp(wordObj.kana || wordObj.word, { audioFile: wordObj.wordAudio, btn });
      } else if (action === "speak-slow") {
        window.JaAudioEngine.speakJp(wordObj.kana || wordObj.word, { audioFile: wordObj.wordAudio, rate: 0.65, btn });
      } else if (action === "speak-ex1") {
        window.JaAudioEngine.speakJp(wordObj.ex1Jp, { audioFile: wordObj.ex1Audio, btn });
      } else if (action === "speak-ex2") {
        window.JaAudioEngine.speakJp(wordObj.ex2Jp, { audioFile: wordObj.ex2Audio, btn });
      }
    });

    // Pager & keyboard
    document.getElementById("btnPrev").addEventListener("click", () => {
      if (state.currentIndex > 0) {
        state.currentIndex -= 1;
        window.JaAudioEngine.stopSpeech();
        renderCards();
        window.scrollTo({ top: 0, behavior: "smooth" });
      }
    });
    document.getElementById("btnNext").addEventListener("click", () => {
      const list = getFilteredWords();
      const perPage = state.layoutMode === "single" ? 1 : 6;
      const totalPages = Math.max(1, Math.ceil(list.length / perPage));
      if (state.currentIndex < totalPages - 1) {
        state.currentIndex += 1;
        window.JaAudioEngine.stopSpeech();
        renderCards();
        window.scrollTo({ top: 0, behavior: "smooth" });
      }
    });
    document.getElementById("btnRandom").addEventListener("click", () => {
      const list = getFilteredWords();
      const perPage = state.layoutMode === "single" ? 1 : 6;
      const totalPages = Math.max(1, Math.ceil(list.length / perPage));
      if (totalPages > 1) {
        state.currentIndex = Math.floor(Math.random() * totalPages);
        window.JaAudioEngine.stopSpeech();
        renderCards();
      }
    });
    document.getElementById("jumpInput").addEventListener("change", (e) => {
      const list = getFilteredWords();
      const perPage = state.layoutMode === "single" ? 1 : 6;
      const totalPages = Math.max(1, Math.ceil(list.length / perPage));
      let v = parseInt(e.target.value, 10) || 1;
      v = Math.max(1, Math.min(totalPages, v));
      state.currentIndex = v - 1;
      renderCards();
    });
    document.addEventListener("keydown", (e) => {
      if (state.mode !== "study") return;
      if (["INPUT", "TEXTAREA", "SELECT"].includes(document.activeElement?.tagName)) return;
      if (e.key === "ArrowLeft") document.getElementById("btnPrev").click();
      if (e.key === "ArrowRight") document.getElementById("btnNext").click();
    });

    // Backup / Restore
    const backupModal = document.getElementById("backupModal");
    document.getElementById("btnOpenBackup").addEventListener("click", () => backupModal.classList.remove("hidden"));
    document.getElementById("btnCloseBackup").addEventListener("click", () => backupModal.classList.add("hidden"));
    backupModal.addEventListener("click", (e) => {
      if (e.target === backupModal) backupModal.classList.add("hidden");
    });

    document.getElementById("btnExportProgress").addEventListener("click", () => {
      const payload = {
        app: "jlpt-n5-vocab-comic",
        exportedAt: new Date().toISOString(),
        favs: Array.from(state.favs),
        practice: Array.from(state.practice),
        mastered: Array.from(state.mastered),
      };
      const blob = new Blob([JSON.stringify(payload, null, 2)], { type: "application/json" });
      const url = URL.createObjectURL(blob);
      const a = document.createElement("a");
      a.href = url;
      a.download = `jlpt-n5-backup-${new Date().toISOString().slice(0, 10)}.json`;
      a.click();
      URL.revokeObjectURL(url);
      showToast("已下載 N5 學習紀錄備份檔！");
    });

    document.getElementById("importProgressInput").addEventListener("change", (e) => {
      const file = e.target.files?.[0];
      if (!file) return;
      const reader = new FileReader();
      reader.onload = () => {
        try {
          const data = JSON.parse(String(reader.result || "{}"));
          if (Array.isArray(data.favs)) data.favs.forEach((id) => state.favs.add(id));
          if (Array.isArray(data.practice)) data.practice.forEach((id) => state.practice.add(id));
          if (Array.isArray(data.mastered)) data.mastered.forEach((id) => state.mastered.add(id));
          safeSaveJSON(STORAGE_FAVS, Array.from(state.favs));
          safeSaveJSON(STORAGE_PRACTICE, Array.from(state.practice));
          safeSaveJSON(STORAGE_MASTERED, Array.from(state.mastered));
          updateStats();
          renderTopicsHub();
          if (state.mode === "study") renderCards();
          backupModal.classList.add("hidden");
          showToast("已成功合併匯入 N5 學習紀錄！");
        } catch {
          showToast("匯入失敗：檔案格式不是有效的 JSON 備份檔");
        }
      };
      reader.readAsText(file, "utf-8");
      e.target.value = "";
    });

    document.getElementById("btnClearProgress").addEventListener("click", () => {
      if (!confirm("確定要清空所有 N5 學習進度嗎？")) return;
      state.favs.clear();
      state.practice.clear();
      state.mastered.clear();
      safeSaveJSON(STORAGE_FAVS, []);
      safeSaveJSON(STORAGE_PRACTICE, []);
      safeSaveJSON(STORAGE_MASTERED, []);
      updateStats();
      renderTopicsHub();
      if (state.mode === "study") renderCards();
      backupModal.classList.add("hidden");
      showToast("已清空本機學習紀錄");
    });
  }

  async function bootstrap() {
    try {
      const res = await fetch("data/jlpt_n5.json");
      if (!res.ok) throw new Error(`HTTP ${res.status}`);
      const payload = await res.json();
      topics = payload.topics || [];
      topicMap = new Map(topics.map((t) => [t.id, t]));
      allWords = payload.words || [];
      wordById = new Map(allWords.map((w) => [w.id, w]));

      document.getElementById("headerCountBadge").textContent = `JLPT N5 · ${allWords.length.toLocaleString()} 核心單字`;

      window.JaAudioEngine.initAudioUI(showToast);
      window.JaQuizEngine.initQuizEngine({
        state,
        getAllWords: () => allWords,
        getFilteredWords,
        getTopics: () => topics,
        getTopicMeta: (id) => topicMap.get(id) || { icon: "🌸", name: "N5" },
        renderFuriganaHtml,
        markPractice,
        switchMode,
        showToast,
      });

      bindEvents();
      updateStats();
      renderTopicsHub();
      renderStudyFilters();
    } catch (err) {
      document.getElementById("headerCountBadge").textContent = "載入失敗";
      document.getElementById("topicsGrid").innerHTML = `
        <div class="empty-card" style="grid-column:1/-1">
          <p class="empty-title">無法讀取字庫檔案 data/jlpt_n5.json</p>
          <p class="empty-desc">請透過本機靜態伺服器或 GitHub Pages 開啟本網頁。（${escapeHtml(err.message)}）</p>
        </div>
      `;
    }
  }

  bootstrap();
})();
