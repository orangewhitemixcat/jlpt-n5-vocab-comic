/**
 * 日文 N5 單字漫畫館｜JLPT N5 多題型非拼字測驗引擎
 * 支援 5 種單一題型＋綜合混考（全部皆為四選一選擇題，免手寫／免打字拼字）：
 *  - kanji2kana: 🔤 漢字選讀音（JLPT 文字語彙第一大題必考）
 *  - jp2zh:      📝 日翻中辨義
 *  - zh2jp:      🇹🇼 中翻日選字
 *  - listening:  🎧 聽力辨字訓練（播音藏字，答後揭曉）
 *  - cloze:      📖 例句克漏字（以真實 N5 例句 <b> 目標字精準挖空）
 *  - mixed:      🎲 綜合混考
 */
(function () {
  const TYPE_LABELS = {
    mixed: "🎲 綜合混考",
    kanji2kana: "🔤 漢字選讀音",
    jp2zh: "📝 日翻中辨義",
    zh2jp: "🇹🇼 中翻日選字",
    listening: "🎧 聽力辨字",
    cloze: "📖 例句克漏字",
  };

  let ctx = null;

  const quizCfg = {
    type: "mixed",
    scopePos: "ALL",
    scopeTopic: "ALL",
    count: 10,
  };

  let runState = {
    questions: [],
    index: 0,
    score: 0,
    combo: 0,
    maxCombo: 0,
    answered: false,
    finished: false,
    showClozeHint: false,
    wrongItems: [],
  };

  function shuffle(arr) {
    const a = arr.slice();
    for (let i = a.length - 1; i > 0; i--) {
      const j = Math.floor(Math.random() * (i + 1));
      [a[i], a[j]] = [a[j], a[i]];
    }
    return a;
  }

  function escapeHtml(str) {
    return String(str ?? "")
      .replace(/&/g, "&amp;")
      .replace(/</g, "&lt;")
      .replace(/>/g, "&gt;")
      .replace(/"/g, "&quot;")
      .replace(/'/g, "&#39;");
  }

  function canAskKanjiReading(w) {
    return Boolean(w.hasKanji && w.kana && w.kana !== w.word && !w.isKatakana);
  }

  function buildCloze(w) {
    if (!w.ex1Furi || !w.ex1Furi.includes("<b>")) return null;
    const match = w.ex1Furi.match(/<b>([\s\S]*?)<\/b>/);
    if (!match) return null;
    const targetSurface = match[1].replace(/\[[^\]]+\]/g, "").trim();
    if (!targetSurface) return null;
    const blankedRaw = w.ex1Furi.replace(/<b>[\s\S]*?<\/b>/, "___BLANK___");
    return {
      blankedRaw,
      targetSurface,
      zh: w.ex1Zh || "",
    };
  }

  function getScopePool() {
    const all = ctx.getAllWords();
    let pool = all;

    if (["名詞", "動詞", "形容詞", "外來語", "副詞・句構"].includes(quizCfg.scopePos)) {
      pool = all.filter((w) => w.posGroup === quizCfg.scopePos);
    } else if (quizCfg.scopePos === "PRACTICE") {
      pool = all.filter((w) => ctx.state.practice.has(w.id));
    } else if (quizCfg.scopePos === "FAV") {
      pool = all.filter((w) => ctx.state.favs.has(w.id));
    } else if (quizCfg.scopePos === "FILTER") {
      pool = ctx.getFilteredWords();
    }

    if (quizCfg.scopeTopic && quizCfg.scopeTopic !== "ALL") {
      pool = pool.filter((w) => w.topic === quizCfg.scopeTopic);
    }

    if (quizCfg.type === "kanji2kana") {
      pool = pool.filter(canAskKanjiReading);
    } else if (quizCfg.type === "cloze") {
      pool = pool.filter((w) => buildCloze(w) !== null);
    }

    return pool;
  }

  function pickDistractors(target, pool, mode) {
    const all = ctx.getAllWords();
    const keyOf = (w) => {
      if (mode === "kanji2kana") return w.kana;
      if (mode === "zh2jp" || mode === "cloze") return w.word;
      return w.meaning;
    };
    const targetKey = keyOf(target);

    const isValid = (w) => {
      if (w.id === target.id || w.word === target.word) return false;
      if (mode === "kanji2kana" && (!w.kana || w.isKatakana)) return false;
      const k = keyOf(w);
      return Boolean(k && k !== targetKey);
    };

    // 優先從同主題／同詞性挑誘答選項，模擬真實 JLPT N5 鑑別度
    const samePosTopic = shuffle(pool.filter((w) => isValid(w) && w.posGroup === target.posGroup && w.topic === target.topic));
    const samePos = shuffle(pool.filter((w) => isValid(w) && w.posGroup === target.posGroup));
    const fromPool = shuffle(pool.filter(isValid));
    const fallback = shuffle(all.filter(isValid));

    const chosen = [];
    const seen = new Set([targetKey]);
    for (const cand of [...samePosTopic, ...samePos, ...fromPool, ...fallback]) {
      const k = keyOf(cand);
      if (seen.has(k)) continue;
      seen.add(k);
      chosen.push(cand);
      if (chosen.length === 3) break;
    }
    return chosen;
  }

  function buildQuestion(target, pool, requestedType) {
    let qtype = requestedType;
    if (requestedType === "mixed") {
      const eligible = ["jp2zh", "zh2jp", "listening"];
      if (canAskKanjiReading(target)) eligible.push("kanji2kana");
      if (buildCloze(target)) eligible.push("cloze");
      qtype = eligible[Math.floor(Math.random() * eligible.length)];
    }

    let clozeData = null;
    if (qtype === "cloze") {
      clozeData = buildCloze(target);
      if (!clozeData) qtype = "jp2zh";
    }
    if (qtype === "kanji2kana" && !canAskKanjiReading(target)) {
      qtype = "jp2zh";
    }

    const distractors = pickDistractors(target, pool, qtype);
    const options = shuffle([target, ...distractors]).map((w) => {
      if (qtype === "kanji2kana") {
        return { id: w.id, text: w.kana, sub: "" };
      }
      if (qtype === "zh2jp" || qtype === "cloze") {
        const sub = w.hasKanji && w.kana !== w.word ? w.kana : "";
        return { id: w.id, text: w.word, sub };
      }
      return { id: w.id, text: w.meaning, sub: "" };
    });

    return { target, qtype, clozeData, options, selectedId: null };
  }

  function updatePoolInfo() {
    const infoEl = document.getElementById("quizPoolInfo");
    const btnStart = document.getElementById("btnStartQuiz");
    if (!infoEl || !btnStart) return;
    const pool = getScopePool();
    if (pool.length < 4) {
      infoEl.textContent = `目前範圍僅有 ${pool.length} 字（至少需 4 字才能出選擇題）`;
      btnStart.disabled = true;
    } else {
      const actual = Math.min(quizCfg.count, pool.length);
      infoEl.textContent = `符合題庫：${pool.length.toLocaleString()} 字（將抽出 ${actual} 題）`;
      btnStart.disabled = false;
    }
  }

  function startQuiz(customTargets = null) {
    const pool = customTargets || getScopePool();
    if (pool.length < 4 && !customTargets) {
      ctx.showToast("此範圍字數不足 4 字，請調整詞性或主題範圍！");
      return;
    }

    const targets = customTargets
      ? shuffle(customTargets)
      : shuffle(pool).slice(0, Math.min(quizCfg.count, pool.length));
    const distractorPool = customTargets ? ctx.getAllWords() : pool;
    const questions = targets.map((t) => buildQuestion(t, distractorPool, quizCfg.type));

    runState = {
      questions,
      index: 0,
      score: 0,
      combo: 0,
      maxCombo: 0,
      answered: false,
      finished: false,
      showClozeHint: false,
      wrongItems: [],
    };

    document.getElementById("quizSetupCard").classList.add("hidden");
    document.getElementById("quizRunnerCard").classList.remove("hidden");
    document.getElementById("quizModeBadge").textContent = TYPE_LABELS[quizCfg.type] || "N5 測驗中";
    renderActiveQuestion();
  }

  function showSetupScreen() {
    window.JaAudioEngine.stopSpeech();
    document.getElementById("quizRunnerCard").classList.add("hidden");
    document.getElementById("quizSetupCard").classList.remove("hidden");
    updatePoolInfo();
  }

  function renderActiveQuestion() {
    const body = document.getElementById("quizBody");
    const scoreEl = document.getElementById("quizScore");
    const progEl = document.getElementById("quizProgress");
    const barEl = document.getElementById("quizProgressBar");
    const comboEl = document.getElementById("quizComboBadge");
    const { questions, index, score, combo, answered, finished } = runState;

    scoreEl.textContent = String(score);
    progEl.textContent = finished ? `${questions.length} / ${questions.length}` : `${index + 1} / ${questions.length}`;
    const pct = finished ? 100 : Math.round(((index + (answered ? 1 : 0)) / questions.length) * 100);
    barEl.style.width = `${pct}%`;

    if (combo >= 2 && !finished) {
      comboEl.textContent = `🔥 連對 ${combo} 題`;
      comboEl.classList.remove("hidden");
    } else {
      comboEl.classList.add("hidden");
    }

    if (finished) {
      renderSummary(body);
      return;
    }

    const q = questions[index];
    const t = q.target;
    const topicMeta = ctx.getTopicMeta(t.topic);
    const isTwoCol = q.qtype === "kanji2kana" || q.qtype === "zh2jp" || q.qtype === "cloze";

    let promptHtml = "";
    if (q.qtype === "kanji2kana") {
      promptHtml = `
        <span class="quiz-qtype-tag">🔤 漢字選讀音（JLPT 文字語彙）· ${escapeHtml(topicMeta.icon)} ${escapeHtml(topicMeta.name)}</span>
        <div class="quiz-word-hero">
          <h3 class="quiz-big-word jp-font">${escapeHtml(t.word)}</h3>
        </div>
        <p class="quiz-sub-prompt">中文提示：<strong>${escapeHtml(t.meaning)}</strong>（${escapeHtml(t.pos)}）</p>
        <p class="quiz-sub-prompt">請問這個日文漢字的正確平假名讀音是？</p>
      `;
    } else if (q.qtype === "jp2zh") {
      promptHtml = `
        <span class="quiz-qtype-tag">📝 日翻中辨義 · ${escapeHtml(topicMeta.icon)} ${escapeHtml(topicMeta.name)}</span>
        <div class="quiz-word-hero">
          <h3 class="quiz-big-word jp-font">${escapeHtml(t.word)}</h3>
          <button id="btnQuizSpeak" type="button" class="comic-btn btn-primary-sm">🔊 聽發音</button>
        </div>
        <p class="quiz-sub-prompt jp-font">
          ${t.hasKanji ? `${escapeHtml(t.kana)} · ` : ""}${escapeHtml(t.pos)} ${t.accent ? `· 音調 ${escapeHtml(t.accent)}` : ""}
        </p>
        <p class="quiz-sub-prompt">請問這個日文單字的中文意思是？</p>
      `;
    } else if (q.qtype === "zh2jp") {
      promptHtml = `
        <span class="quiz-qtype-tag">🇹🇼 中翻日選字 · ${escapeHtml(topicMeta.icon)} ${escapeHtml(topicMeta.name)}</span>
        <div class="quiz-word-hero">
          <h3 class="quiz-big-word" style="font-size:1.55rem">${escapeHtml(t.meaning)}</h3>
        </div>
        <p class="quiz-sub-prompt">詞性提示：<strong>${escapeHtml(t.pos)}</strong> · 請選出對應的日文單字</p>
      `;
    } else if (q.qtype === "listening") {
      promptHtml = `
        <span class="quiz-qtype-tag">🎧 N5 聽力辨字 · ${escapeHtml(topicMeta.icon)} ${escapeHtml(topicMeta.name)}</span>
        <div class="listening-stage">
          <p class="quiz-sub-prompt" style="margin:0">請聆聽清亮日文發音，選出聽到的單字意思！</p>
          <div class="listening-btn-row">
            <button id="btnQuizSpeak" type="button" class="comic-btn btn-primary">🔊 再聽一次</button>
            <button id="btnQuizSpeakSlow" type="button" class="comic-btn btn-white-sm">🐢 慢速重聽</button>
          </div>
          ${
            answered
              ? `<p class="jp-font" style="margin:4px 0 0;font-weight:900;font-size:1.25rem">揭曉：${escapeHtml(t.word)}（${escapeHtml(t.kana)}）${escapeHtml(t.accent)}</p>`
              : ""
          }
        </div>
      `;
    } else if (q.qtype === "cloze") {
      const renderedFuri = ctx.renderFuriganaHtml(q.clozeData.blankedRaw).replace(
        "___BLANK___",
        answered
          ? `<span class="cloze-blank jp-font" style="color:var(--green);border-color:var(--green)">${escapeHtml(q.clozeData.targetSurface)}</span>`
          : `<span class="cloze-blank">（　　）</span>`
      );
      promptHtml = `
        <span class="quiz-qtype-tag">📖 N5 例句克漏字 · ${escapeHtml(topicMeta.icon)} ${escapeHtml(topicMeta.name)}</span>
        <div class="cloze-sentence-box">
          <p class="cloze-jp jp-font">${renderedFuri}</p>
          ${runState.showClozeHint || answered ? `<p class="cloze-zh">💡 中文句意：${escapeHtml(q.clozeData.zh)}</p>` : ""}
        </div>
        ${!answered && !runState.showClozeHint && q.clozeData.zh ? `<button id="btnShowClozeHint" type="button" class="comic-btn btn-white-sm">💡 看中文提示</button>` : ""}
      `;
    }

    const optionsHtml = q.options
      .map((opt, idx) => {
        let cls = "";
        if (answered) {
          if (opt.id === t.id) cls = "opt-correct";
          else if (opt.id === q.selectedId) cls = "opt-wrong";
          else cls = "opt-dim";
        }
        return `
          <button type="button" class="opt-btn ${isTwoCol ? "jp-font" : ""} ${cls}" data-opt-id="${escapeHtml(opt.id)}" ${answered ? "disabled" : ""}>
            <span class="opt-letter">${String.fromCharCode(65 + idx)}</span>
            <span>${escapeHtml(opt.text)}${opt.sub && answered ? ` <small style="color:var(--sakura-deep);font-weight:700">(${escapeHtml(opt.sub)})</small>` : ""}</span>
          </button>
        `;
      })
      .join("");

    const feedbackHtml = answered
      ? `
        <div class="quiz-feedback">
          <img src="assets/chick-avatar.webp" alt="黃色小雞" class="avatar-img" width="44" height="44" />
          <div class="feedback-content">
            <p class="feedback-title">${
              q.selectedId === t.id
                ? "🎉 正解！小雞給你蓋一個櫻花印章🌸"
                : "😅 答錯囉！已自動收入「📌 需練習」錯題本："
            }</p>
            <p class="feedback-word-line jp-font">
              ${escapeHtml(t.word)}（${escapeHtml(t.kana)}）${escapeHtml(t.accent)} · ${escapeHtml(t.pos)} — ${escapeHtml(t.meaning)}
            </p>
            ${t.ex1Furi ? `<p class="feedback-dlg jp-font">🐕 ${ctx.renderFuriganaHtml(t.ex1Furi)}</p>` : ""}
            ${t.ex1Zh ? `<p class="feedback-dlg">（${escapeHtml(t.ex1Zh)}）</p>` : ""}
          </div>
        </div>
        <div class="quiz-next-row">
          <button id="btnQuizNext" type="button" class="comic-btn btn-primary">
            ${index + 1 === questions.length ? "查看測驗總結 →" : "下一題 →"}
          </button>
        </div>
      `
      : "";

    body.innerHTML = `
      <div class="quiz-stage">
        <div class="quiz-prompt-box">${promptHtml}</div>
        <div class="options-list ${isTwoCol ? "two-col" : ""}">${optionsHtml}</div>
        ${feedbackHtml}
      </div>
    `;

    const btnSpeak = document.getElementById("btnQuizSpeak");
    if (btnSpeak) {
      btnSpeak.addEventListener("click", (e) => {
        window.JaAudioEngine.speakJp(t.kana || t.word, { audioFile: t.wordAudio, btn: e.currentTarget });
      });
    }
    const btnSlow = document.getElementById("btnQuizSpeakSlow");
    if (btnSlow) {
      btnSlow.addEventListener("click", (e) => {
        window.JaAudioEngine.speakJp(t.kana || t.word, { audioFile: t.wordAudio, rate: 0.65, btn: e.currentTarget });
      });
    }
    const btnHint = document.getElementById("btnShowClozeHint");
    if (btnHint) {
      btnHint.addEventListener("click", () => {
        runState.showClozeHint = true;
        renderActiveQuestion();
      });
    }

    if (!answered && q.qtype === "listening") {
      setTimeout(() => {
        window.JaAudioEngine.speakJp(t.kana || t.word, { audioFile: t.wordAudio });
      }, 120);
    }

    if (!answered) {
      body.querySelectorAll("button[data-opt-id]").forEach((btn) => {
        btn.addEventListener("click", () => {
          const chosen = btn.getAttribute("data-opt-id");
          q.selectedId = chosen;
          runState.answered = true;
          if (chosen === t.id) {
            runState.score += 1;
            runState.combo += 1;
            if (runState.combo > runState.maxCombo) runState.maxCombo = runState.combo;
            window.JaAudioEngine.speakJp(t.kana || t.word, { audioFile: t.wordAudio });
          } else {
            runState.combo = 0;
            runState.wrongItems.push(t);
            ctx.markPractice(t.id);
          }
          renderActiveQuestion();
        });
      });
    } else {
      document.getElementById("btnQuizNext").addEventListener("click", () => {
        if (runState.index + 1 >= questions.length) {
          runState.finished = true;
        } else {
          runState.index += 1;
          runState.answered = false;
          runState.showClozeHint = false;
        }
        renderActiveQuestion();
      });
    }
  }

  function renderSummary(body) {
    const { score, questions, maxCombo, wrongItems } = runState;
    const rate = Math.round((score / Math.max(1, questions.length)) * 100);
    const comment =
      rate >= 90
        ? "すごい！這實力考 JLPT N5 穩穩合格啦！"
        : rate >= 70
        ? "很棒喔！把下面錯題複習一遍就離滿分超近了！"
        : "大丈夫！小雞跟小柴陪你再刷一輪錯題，馬上就記牢！";

    const wrongHtml = wrongItems.length
      ? `
        <div class="wrong-review-box">
          <h4 class="wrong-review-title">📌 本輪答錯單字（${wrongItems.length} 字，已自動加入需練習清單）</h4>
          <div class="wrong-list">
            ${wrongItems
              .map(
                (w) => `
              <div class="wrong-item">
                <div>
                  <strong class="jp-font">${escapeHtml(w.word)}</strong>
                  <span class="kana-reading jp-font" style="font-size:0.86rem;margin-left:6px">${escapeHtml(w.kana)}</span>
                  <span style="margin-left:4px">${escapeHtml(w.accent)}</span>
                  <div style="color:var(--ink-soft);margin-top:2px">${escapeHtml(w.meaning)}</div>
                </div>
                <button type="button" class="comic-btn btn-white-sm" data-review-speak="${escapeHtml(w.kana || w.word)}" data-review-audio="${escapeHtml(w.wordAudio || "")}">🔊 發音</button>
              </div>
            `
              )
              .join("")}
          </div>
        </div>
      `
      : "";

    body.innerHTML = `
      <div class="quiz-stage summary-box">
        <img src="assets/chick-avatar.webp" alt="黃色小雞" class="summary-avatar" width="88" height="88" />
        <h3 class="summary-score">測驗完成！得分 ${score} / ${questions.length}（${rate}%）</h3>
        <p class="summary-comment">最高連對 ${maxCombo} 題 · 🐥 小雞：「${comment}」</p>
        <div class="summary-actions">
          <button id="btnQuizAgain" type="button" class="comic-btn btn-primary">🔄 再測一次</button>
          ${wrongItems.length ? `<button id="btnQuizWrongOnly" type="button" class="comic-btn btn-accent-sm">📌 只重測這 ${wrongItems.length} 個錯題</button>` : ""}
          <button id="btnQuizSettings" type="button" class="comic-btn btn-white-sm">⚙️ 換題型／範圍</button>
          <button id="btnQuizToStudy" type="button" class="comic-btn btn-mint">📖 回字卡複習</button>
        </div>
        ${wrongHtml}
      </div>
    `;

    document.getElementById("btnQuizAgain").addEventListener("click", () => startQuiz());
    document.getElementById("btnQuizSettings").addEventListener("click", showSetupScreen);
    document.getElementById("btnQuizToStudy").addEventListener("click", () => ctx.switchMode("study"));
    const btnWrong = document.getElementById("btnQuizWrongOnly");
    if (btnWrong) {
      btnWrong.addEventListener("click", () => startQuiz(wrongItems.slice()));
    }
    body.querySelectorAll("button[data-review-speak]").forEach((btn) => {
      btn.addEventListener("click", () => {
        window.JaAudioEngine.speakJp(btn.getAttribute("data-review-speak"), {
          audioFile: btn.getAttribute("data-review-audio"),
          btn,
        });
      });
    });
  }

  function populateTopicSelect() {
    const sel = document.getElementById("quizScopeTopic");
    if (!sel) return;
    const topics = ctx.getTopics();
    sel.innerHTML =
      `<option value="ALL">全部 12 大生活主題</option>` +
      topics.map((t) => `<option value="${escapeHtml(t.id)}">${escapeHtml(t.icon)} ${escapeHtml(t.name)}</option>`).join("");
    sel.value = quizCfg.scopeTopic;
  }

  function configureAndOpen(opts = {}) {
    if (opts.scopePos) quizCfg.scopePos = opts.scopePos;
    if (opts.scopeTopic) quizCfg.scopeTopic = opts.scopeTopic;
    if (opts.type) quizCfg.type = opts.type;

    const posSel = document.getElementById("quizScopePos");
    const topicSel = document.getElementById("quizScopeTopic");
    if (posSel) posSel.value = quizCfg.scopePos;
    if (topicSel) topicSel.value = quizCfg.scopeTopic;

    document.querySelectorAll(".quiz-type-card").forEach((c) => {
      c.classList.toggle("active", c.getAttribute("data-qtype") === quizCfg.type);
    });
    showSetupScreen();
  }

  function initQuizEngine(appContext) {
    ctx = appContext;
    populateTopicSelect();

    document.querySelectorAll(".quiz-type-card").forEach((card) => {
      card.addEventListener("click", () => {
        quizCfg.type = card.getAttribute("data-qtype");
        document.querySelectorAll(".quiz-type-card").forEach((c) => c.classList.toggle("active", c === card));
        updatePoolInfo();
      });
    });

    document.getElementById("quizScopePos").addEventListener("change", (e) => {
      quizCfg.scopePos = e.target.value;
      updatePoolInfo();
    });

    document.getElementById("quizScopeTopic").addEventListener("change", (e) => {
      quizCfg.scopeTopic = e.target.value;
      updatePoolInfo();
    });

    document.querySelectorAll(".count-btn").forEach((btn) => {
      btn.addEventListener("click", () => {
        quizCfg.count = parseInt(btn.getAttribute("data-qcount"), 10) || 10;
        document.querySelectorAll(".count-btn").forEach((b) => b.classList.toggle("active", b === btn));
        updatePoolInfo();
      });
    });

    document.getElementById("btnStartQuiz").addEventListener("click", () => startQuiz());
    document.getElementById("btnQuitQuiz").addEventListener("click", showSetupScreen);
    updatePoolInfo();
  }

  window.JaQuizEngine = {
    initQuizEngine,
    configureAndOpen,
    showSetupScreen,
    updatePoolInfo,
  };
})();
