/**
 * 日文 N5 單字漫畫館｜清亮日語語音引擎（ja-JP）
 * - 優先挑選清亮日文女聲自然模型（Nanami Online / Google 日本語 / Kyoko / O-Ren / Haruka）
 * - 預設清亮 Pitch 1.12 ＋ 慢速 0.75x（慢速鈕 0.58x），清晰不低沉
 */
(function () {
  const STORAGE_VOICE_PREF = "jlptN5Comic_voicePref_v1";
  const DEFAULT_RATE = 0.75;
  const DEFAULT_PITCH = 1.12;

  const PRESETS = {
    bright: { pitch: 1.12 },
    crisp: { pitch: 1.22 },
    standard: { pitch: 1.0 },
  };

  let availableJaVoices = [];
  let voicePrefs = loadVoicePrefs();
  let toastFn = () => {};

  function defaultPrefs() {
    return { mainURI: "", rate: DEFAULT_RATE, pitch: DEFAULT_PITCH, preset: "bright" };
  }

  function loadVoicePrefs() {
    try {
      const raw = localStorage.getItem(STORAGE_VOICE_PREF);
      return raw ? { ...defaultPrefs(), ...JSON.parse(raw) } : defaultPrefs();
    } catch {
      return defaultPrefs();
    }
  }

  function saveVoicePrefs() {
    try {
      localStorage.setItem(STORAGE_VOICE_PREF, JSON.stringify(voicePrefs));
    } catch {}
  }

  function stopSpeech() {
    try {
      if ("speechSynthesis" in window) {
        window.speechSynthesis.cancel();
      }
    } catch {}
  }

  function cleanJpForSpeech(text) {
    return String(text || "")
      .replace(/[〜～]/g, "")
      .replace(/（[^）]*）/g, "")
      .replace(/\([^)]*\)/g, "")
      .trim();
  }

  function scoreBrightJaVoice(v) {
    const name = (v.name || "").toLowerCase();
    const lang = (v.lang || "").toLowerCase();
    let score = 0;

    if (lang === "ja-jp" || lang === "ja") score += 50;
    else if (lang.startsWith("ja")) score += 35;

    if (name.includes("natural")) score += 120;
    if (name.includes("neural") || name.includes("online")) score += 90;
    if (name.includes("premium") || name.includes("enhanced") || name.includes("siri")) score += 80;

    // 清亮日文女聲清單（Edge / Chrome / Apple / Windows / Android）
    if (name.includes("nanami")) score += 95;
    if (name.includes("google 日本語") || name.includes("google japanese")) score += 90;
    if (["kyoko", "o-ren", "haruka", "sayaka", "ayumi", "mayu", "shiori", "aoi", "ja-jp-x-jab", "ja-jp-x-jac"].some((k) => name.includes(k))) {
      score += 70;
    }
    if (name.includes("female")) score += 35;

    // 降低低沉男聲權重
    if (["keita", "otoya", "ichiro", "hattori", "daichi", "naoki", "male", "ja-jp-x-jad", "ja-jp-x-htm"].some((k) => name.includes(k))) {
      score -= 60;
    }
    if (name.includes("espeak") || name.includes("compact")) score -= 100;
    if (!v.localService) score += 12;
    return score;
  }

  function getSelectedVoice() {
    if (!availableJaVoices.length) return null;
    if (voicePrefs.mainURI) {
      const found = availableJaVoices.find((v) => v.voiceURI === voicePrefs.mainURI);
      if (found) return found;
    }
    return availableJaVoices[0];
  }

  function speakJp(text, opts = {}) {
    const cleaned = cleanJpForSpeech(text);
    if (!cleaned) {
      toastFn("沒有可朗讀的日文內容");
      return;
    }
    if (!("speechSynthesis" in window)) {
      toastFn("目前瀏覽器不支援日文語音朗讀，建議使用 Edge / Chrome / Safari");
      return;
    }
    stopSpeech();

    const chosen = getSelectedVoice();
    const utter = new SpeechSynthesisUtterance(cleaned);
    utter.lang = (chosen && chosen.lang) || "ja-JP";
    if (chosen) utter.voice = chosen;
    utter.rate = opts.rate || voicePrefs.rate || DEFAULT_RATE;
    utter.pitch = Math.max(0.85, Math.min(1.32, Number(voicePrefs.pitch || DEFAULT_PITCH)));

    if (opts.btn) {
      opts.btn.classList.add("pulse-ring");
      utter.onend = () => opts.btn.classList.remove("pulse-ring");
      utter.onerror = () => opts.btn.classList.remove("pulse-ring");
    }
    window.speechSynthesis.speak(utter);
  }

  function escapeHtml(str) {
    return String(str ?? "")
      .replace(/&/g, "&amp;")
      .replace(/</g, "&lt;")
      .replace(/>/g, "&gt;")
      .replace(/"/g, "&quot;")
      .replace(/'/g, "&#39;");
  }

  function syncControlsUI() {
    document.querySelectorAll("#voicePresetRow [data-vpreset]").forEach((btn) => {
      btn.classList.toggle("active", btn.getAttribute("data-vpreset") === voicePrefs.preset);
    });
    const pitchInput = document.getElementById("voicePitchRange");
    const pitchLabel = document.getElementById("voicePitchLabel");
    if (pitchInput && pitchLabel) {
      const p = Number(voicePrefs.pitch || DEFAULT_PITCH);
      pitchInput.value = String(p);
      pitchLabel.textContent = p.toFixed(2);
    }
    const rateInput = document.getElementById("voiceRateRange");
    const rateLabel = document.getElementById("voiceRateLabel");
    if (rateInput && rateLabel) {
      const r = Number(voicePrefs.rate || DEFAULT_RATE);
      rateInput.value = String(r);
      rateLabel.textContent = `${r.toFixed(2)}x`;
    }
  }

  function refreshVoiceList() {
    if (!("speechSynthesis" in window)) return;
    const raw = window.speechSynthesis.getVoices() || [];
    availableJaVoices = raw
      .filter((v) => (v.lang || "").toLowerCase().startsWith("ja"))
      .sort((a, b) => scoreBrightJaVoice(b) - scoreBrightJaVoice(a));

    const note = document.getElementById("voiceCountNote");
    const sel = document.getElementById("voiceMainSelect");
    syncControlsUI();
    if (!sel) return;

    if (!availableJaVoices.length) {
      if (note) note.textContent = "目前未偵測到系統日語聲線，將使用瀏覽器預設 ja-JP 發音。";
      sel.innerHTML = '<option value="">系統預設日語發音 (ja-JP)</option>';
      return;
    }

    if (!voicePrefs.mainURI) voicePrefs.mainURI = availableJaVoices[0].voiceURI;
    sel.innerHTML = availableJaVoices
      .map((v) => {
        const s = scoreBrightJaVoice(v);
        const tag = s >= 150 ? " ★清亮推薦" : s >= 90 ? " ·清晰" : "";
        return `<option value="${escapeHtml(v.voiceURI)}">${escapeHtml(v.name)} (${escapeHtml(v.lang)})${tag}</option>`;
      })
      .join("");
    sel.value = voicePrefs.mainURI || availableJaVoices[0].voiceURI;
    if (note) note.textContent = `已偵測 ${availableJaVoices.length} 個日語聲線（已優先排入清亮女聲）`;
  }

  function initAudioUI(onToast) {
    toastFn = onToast || (() => {});
    if ("speechSynthesis" in window) {
      refreshVoiceList();
      if ("onvoiceschanged" in window.speechSynthesis) {
        window.speechSynthesis.onvoiceschanged = refreshVoiceList;
      }
    }
    syncControlsUI();

    const modal = document.getElementById("voiceModal");
    document.getElementById("btnOpenVoice").addEventListener("click", () => {
      refreshVoiceList();
      modal.classList.remove("hidden");
    });
    document.getElementById("btnCloseVoice").addEventListener("click", () => modal.classList.add("hidden"));
    modal.addEventListener("click", (e) => {
      if (e.target === modal) modal.classList.add("hidden");
    });

    document.getElementById("voicePresetRow").addEventListener("click", (e) => {
      const btn = e.target.closest("button[data-vpreset]");
      if (!btn) return;
      const key = btn.getAttribute("data-vpreset");
      if (!PRESETS[key]) return;
      voicePrefs.preset = key;
      voicePrefs.pitch = PRESETS[key].pitch;
      saveVoicePrefs();
      syncControlsUI();
      speakJp("おはようございます！日本語の勉強をがんばりましょう！");
    });

    document.getElementById("voiceMainSelect").addEventListener("change", (e) => {
      voicePrefs.mainURI = e.target.value;
      saveVoicePrefs();
    });
    document.getElementById("voicePitchRange").addEventListener("input", (e) => {
      voicePrefs.pitch = parseFloat(e.target.value) || DEFAULT_PITCH;
      voicePrefs.preset = "";
      saveVoicePrefs();
      syncControlsUI();
    });
    document.getElementById("voiceRateRange").addEventListener("input", (e) => {
      voicePrefs.rate = parseFloat(e.target.value) || DEFAULT_RATE;
      saveVoicePrefs();
      syncControlsUI();
    });
    document.getElementById("btnTestMainVoice").addEventListener("click", (e) => {
      speakJp("妹は高校に通っています。今日も楽しく勉強しましょう！", { btn: e.currentTarget });
    });
    document.getElementById("btnResetVoice").addEventListener("click", () => {
      voicePrefs = defaultPrefs();
      saveVoicePrefs();
      refreshVoiceList();
      toastFn("已重設為最清亮日語女聲（清亮度 1.12 · 語速 0.75x）！");
    });
  }

  window.JaAudioEngine = {
    initAudioUI,
    speakJp,
    stopSpeech,
  };
})();
