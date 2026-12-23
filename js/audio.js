/**
 * 日文 N5 單字漫畫館｜真人日語 MP3 ＋ 瀏覽器日語 TTS 雙軌引擎
 * - 預設（mp3-audio）：直接播放 NHK / 新明解真人東京腔單字 MP3 與 VOICEPEAK 清亮日語例句 MP3，
 *   完全不依賴系統是否安裝日文語音包，絕不會出現中文語音誤唸！
 * - 備援／選用（browser-tts）：僅在偵測到真正的 ja-JP 聲線時才使用瀏覽器語音，絕不降級為中文語音。
 */
(function () {
  const STORAGE_VOICE_PREF = "jlptN5Comic_voicePref_v2";
  const DEFAULT_RATE = 0.85;
  const DEFAULT_PITCH = 1.12;
  const DEFAULT_ENGINE = "mp3-audio";

  const MEDIA_BASE_RAW = "https://raw.githubusercontent.com/5mdld/anki-jlpt-decks/main/deck-source/medias/";
  const SAMPLE_MP3 = "voicepeak-2732a5793ffe4e41-260118.mp3"; // 妹は高校に通っています

  const PRESETS = {
    bright: { pitch: 1.12 },
    crisp: { pitch: 1.22 },
    standard: { pitch: 1.0 },
  };

  let activeAudioEl = null;
  let availableJaVoices = [];
  let voicePrefs = loadVoicePrefs();
  let toastFn = () => {};

  function defaultPrefs() {
    return {
      mainURI: "",
      rate: DEFAULT_RATE,
      pitch: DEFAULT_PITCH,
      engine: DEFAULT_ENGINE,
      preset: "bright",
    };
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
      if (activeAudioEl) {
        activeAudioEl.pause();
        activeAudioEl.currentTime = 0;
        activeAudioEl = null;
      }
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

    if (name.includes("nanami")) score += 95;
    if (name.includes("google 日本語") || name.includes("google japanese")) score += 90;
    if (["kyoko", "o-ren", "haruka", "sayaka", "ayumi", "mayu", "shiori", "aoi", "ja-jp-x-jab", "ja-jp-x-jac"].some((k) => name.includes(k))) {
      score += 70;
    }
    if (name.includes("female")) score += 35;
    if (["keita", "otoya", "ichiro", "hattori", "daichi", "naoki", "male", "ja-jp-x-jad", "ja-jp-x-htm"].some((k) => name.includes(k))) {
      score -= 60;
    }
    if (name.includes("espeak") || name.includes("compact")) score -= 100;
    if (!v.localService) score += 12;
    return score;
  }

  function getSelectedJaVoice() {
    if (!availableJaVoices.length) return null;
    if (voicePrefs.mainURI) {
      const found = availableJaVoices.find((v) => v.voiceURI === voicePrefs.mainURI);
      if (found) return found;
    }
    return availableJaVoices[0];
  }

  function playMp3File(fileName, opts = {}) {
    return new Promise((resolve) => {
      if (!fileName) {
        resolve(false);
        return;
      }
      const url = MEDIA_BASE_RAW + encodeURIComponent(fileName);
      const audio = new Audio(url);
      if ("preservesPitch" in audio) audio.preservesPitch = true;
      const targetRate = Number(opts.rate || voicePrefs.rate || DEFAULT_RATE);
      audio.playbackRate = Math.max(0.55, Math.min(1.25, targetRate));
      activeAudioEl = audio;

      if (opts.btn) opts.btn.classList.add("pulse-ring");

      const cleanup = () => {
        if (activeAudioEl === audio) activeAudioEl = null;
        if (opts.btn) opts.btn.classList.remove("pulse-ring");
      };

      audio.onended = () => {
        cleanup();
        resolve(true);
      };
      audio.onerror = () => {
        cleanup();
        resolve(false);
      };

      audio.play().catch(() => {
        cleanup();
        resolve(false);
      });
    });
  }

  function speakBrowserJaTTS(text, opts = {}) {
    const cleaned = cleanJpForSpeech(text);
    if (!cleaned) return false;
    if (!("speechSynthesis" in window)) return false;

    const chosen = getSelectedJaVoice();
    // 關鍵保護：若裝置完全沒有 ja-JP 聲線，絕不讓系統改用中文語音亂唸！
    if (!chosen) {
      toastFn("你的裝置未安裝日語系統語音包，請維持使用「🎧 NHK/VOICEPEAK 日語音檔」模式！");
      return false;
    }

    const utter = new SpeechSynthesisUtterance(cleaned);
    utter.voice = chosen;
    utter.lang = chosen.lang || "ja-JP";
    utter.rate = Number(opts.rate || voicePrefs.rate || DEFAULT_RATE);
    utter.pitch = Math.max(0.85, Math.min(1.32, Number(voicePrefs.pitch || DEFAULT_PITCH)));

    if (opts.btn) {
      opts.btn.classList.add("pulse-ring");
      utter.onend = () => opts.btn.classList.remove("pulse-ring");
      utter.onerror = () => opts.btn.classList.remove("pulse-ring");
    }
    window.speechSynthesis.speak(utter);
    return true;
  }

  async function speakJp(text, opts = {}) {
    stopSpeech();

    const useMp3First = voicePrefs.engine !== "browser-tts";
    if (useMp3First && opts.audioFile) {
      const ok = await playMp3File(opts.audioFile, opts);
      if (ok) return;
    }

    // 若使用者選 browser-tts，或 MP3 載入失敗時，先檢查是否有真正的日語聲線
    if (availableJaVoices.length > 0) {
      speakBrowserJaTTS(text, opts);
      return;
    }

    // 若沒裝日語系統聲線，但有 MP3 檔則強制播放 MP3
    if (opts.audioFile) {
      const ok = await playMp3File(opts.audioFile, opts);
      if (ok) return;
    }

    toastFn("音檔載入中或網路連線不穩，請再點一次發音鈕試試！");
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
    document.querySelectorAll("#voiceEngineRow [data-vengine]").forEach((btn) => {
      btn.classList.toggle("active", btn.getAttribute("data-vengine") === voicePrefs.engine);
    });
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
    if ("speechSynthesis" in window) {
      const raw = window.speechSynthesis.getVoices() || [];
      availableJaVoices = raw
        .filter((v) => (v.lang || "").toLowerCase().startsWith("ja"))
        .sort((a, b) => scoreBrightJaVoice(b) - scoreBrightJaVoice(a));
    }

    const note = document.getElementById("voiceCountNote");
    const sel = document.getElementById("voiceMainSelect");
    syncControlsUI();
    if (!sel) return;

    if (!availableJaVoices.length) {
      if (note) note.textContent = "本裝置未安裝系統日語聲線，已自動啟用 NHK/VOICEPEAK 日語 MP3 音檔！";
      sel.innerHTML = '<option value="">（裝置未安裝日語 TTS，已使用線上日語 MP3）</option>';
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
    if (note) note.textContent = `已啟用 NHK/VOICEPEAK 日語音檔（另偵測到 ${availableJaVoices.length} 個系統日語聲線）`;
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

    document.getElementById("voiceEngineRow").addEventListener("click", (e) => {
      const btn = e.target.closest("button[data-vengine]");
      if (!btn) return;
      const mode = btn.getAttribute("data-vengine");
      if (mode === "browser-tts" && availableJaVoices.length === 0) {
        toastFn("你的裝置沒有安裝日語語音包，建議維持使用「NHK/VOICEPEAK 日語音檔」！");
        return;
      }
      voicePrefs.engine = mode;
      saveVoicePrefs();
      syncControlsUI();
      toastFn(mode === "mp3-audio" ? "已切換為 NHK/VOICEPEAK 真人日語音檔 🎧" : "已切換為瀏覽器日語 TTS 🗣️");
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
      speakJp("妹は高校に通っています", { audioFile: SAMPLE_MP3 });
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
      speakJp("妹は高校に通っています", { audioFile: SAMPLE_MP3, btn: e.currentTarget });
    });
    document.getElementById("btnResetVoice").addEventListener("click", () => {
      voicePrefs = defaultPrefs();
      saveVoicePrefs();
      refreshVoiceList();
      toastFn("已重設為 NHK/VOICEPEAK 真人日語音檔（語速 0.85x）！");
    });
  }

  window.JaAudioEngine = {
    initAudioUI,
    speakJp,
    stopSpeech,
  };
})();
