/* =====================================================================
   YYT 12·25 圣诞生日网站 — 交互控制与吃面滑块拼图
   ===================================================================== */
(function () {
  const CFG = window.BIRTHDAY_CONFIG;
  if (!CFG) return;

  const $ = (id) => document.getElementById(id);

  // ---------- 全局状态 ----------
  const state = {
    unlockedGifts: new Set(),
    currentQ: 0,
    qSolved: [false, false, false],
    gridPassed: false,
    puzzlePassed: false,
    inTreeStage: false,
    audioUnlocked: false,
    audioPriming: false,
    giftModalNextAction: null
  };

  // ---------- 1. 撒花礼花特效 (Canvas Confetti) ----------
  const confettiCanvas = $("confettiCanvas");
  const cCtx = confettiCanvas.getContext("2d");
  let confettiPieces = [];
  let confettiRaf = null;

  function resizeConfetti() {
    const dpr = Math.min(window.devicePixelRatio || 1, 2);
    confettiCanvas.width = window.innerWidth * dpr;
    confettiCanvas.height = window.innerHeight * dpr;
    cCtx.setTransform(dpr, 0, 0, dpr, 0, 0);
  }
  resizeConfetti();
  window.addEventListener("resize", resizeConfetti);

  function launchConfetti(count = 75) {
    const colors = ["#d4653b", "#f5cf72", "#3a7554", "#ff8ab4", "#64b5f6", "#fff6dd"];
    const w = window.innerWidth;
    const h = window.innerHeight;
    for (let i = 0; i < count; i++) {
      confettiPieces.push({
        x: w * (0.15 + Math.random() * 0.7),
        y: h * (0.2 + Math.random() * 0.25),
        vx: (Math.random() - 0.5) * 11,
        vy: -4 - Math.random() * 7,
        size: 5 + Math.random() * 6,
        rot: Math.random() * Math.PI * 2,
        vRot: (Math.random() - 0.5) * 0.25,
        color: colors[i % colors.length],
        life: 1.0
      });
    }
    if (!confettiRaf) tickConfetti();
  }

  function tickConfetti() {
    cCtx.clearRect(0, 0, window.innerWidth, window.innerHeight);
    confettiPieces = confettiPieces.filter((p) => p.life > 0.02);
    for (const p of confettiPieces) {
      p.x += p.vx;
      p.y += p.vy;
      p.vy += 0.28;
      p.vx *= 0.99;
      p.rot += p.vRot;
      p.life -= 0.011;

      cCtx.save();
      cCtx.globalAlpha = Math.max(0, p.life);
      cCtx.translate(p.x, p.y);
      cCtx.rotate(p.rot);
      cCtx.fillStyle = p.color;
      cCtx.fillRect(-p.size / 2, -p.size / 3, p.size, p.size * 0.66);
      cCtx.restore();
    }
    if (confettiPieces.length > 0) {
      confettiRaf = requestAnimationFrame(tickConfetti);
    } else {
      confettiRaf = null;
      cCtx.clearRect(0, 0, window.innerWidth, window.innerHeight);
    }
  }

  // ---------- 2. 音频权限预解锁（兼容 iOS Safari / 微信内置浏览器） ----------
  function primeAudioOnce() {
    if (state.audioUnlocked || state.audioPriming || state.inTreeStage) return;
    const audio = $("bgmAudio");
    if (!audio) return;
    state.audioPriming = true;
    try {
      audio.muted = true;
      const p = audio.play();
      if (p && typeof p.then === "function") {
        p.then(() => {
          state.audioPriming = false;
          state.audioUnlocked = true;
          audio.muted = false;
          if (!state.inTreeStage) {
            audio.pause();
            audio.currentTime = 0;
          }
        }).catch(() => {
          state.audioPriming = false;
          audio.muted = false;
        });
      } else {
        state.audioPriming = false;
        audio.muted = false;
      }
    } catch (e) {
      state.audioPriming = false;
      audio.muted = false;
    }
  }

  // ---------- 3. 填充文案配置 ----------
  function initTexts() {
    $("lockStamp").textContent = CFG.lockScreen.stamp;
    $("lockEyebrow").textContent = CFG.lockScreen.eyebrow;
    $("lockTitle").textContent = CFG.lockScreen.title;
    $("lockHint").textContent = CFG.lockScreen.hint;
    $("unlockBtn").textContent = CFG.lockScreen.buttonText;
    $("lockFooter").textContent = CFG.lockScreen.footerNote;
    $("lockSuccessTitle").textContent = CFG.lockScreen.successTitle;
    $("lockSuccessDesc").textContent = CFG.lockScreen.successDesc;

    $("navTitle").textContent = CFG.hero.navTitle;
    $("heroBadge").textContent = CFG.hero.badge;
    $("heroTarget").textContent = CFG.hero.targetText;
    $("heroHeadlineBlack").textContent = CFG.hero.headlineBlack;
    $("heroHeadlineAccent").textContent = CFG.hero.headlineAccent;
    $("heroIntro").textContent = CFG.hero.intro;
    $("startFlowBtn").textContent = CFG.hero.startBtn;
    $("heroSubNote").textContent = CFG.hero.subNote;

    $("gridStepLabel").textContent = CFG.verifyGrid.stepLabel;
    $("gridTitle").textContent = CFG.verifyGrid.title;
    $("gridSideNote").textContent = CFG.verifyGrid.sideNote;
    $("gridBoxHeader").textContent = CFG.verifyGrid.boxHeader;
    $("gridTip").textContent = CFG.verifyGrid.tip;
    $("verifyGridBtn").textContent = CFG.verifyGrid.btnIdle;

    $("puzzleStepLabel").textContent = CFG.puzzle.stepLabel;
    $("puzzleTitle").textContent = CFG.puzzle.title;
    $("puzzleSideNote").textContent = CFG.puzzle.sideNote;
    $("puzzleFeedback").textContent = CFG.puzzle.instruction;
    $("puzzleFooterHint").textContent = CFG.puzzle.footerHint;

    $("treeEyebrow").textContent = CFG.treeOverlay.eyebrow;
    $("treeLine1").textContent = CFG.treeOverlay.line1;
    $("treeLine2").textContent = CFG.treeOverlay.line2;
    $("treeSub").textContent = CFG.treeOverlay.sub;
    $("treeTagBottom").textContent = CFG.treeOverlay.bottomTag;
    $("envBadgeText").textContent = CFG.treeOverlay.envelopeBadge;

    $("letterHeader").textContent = CFG.letter.header;
    const letterVideoWrap = $("letterVideoWrap");
    const letterVideoEl = $("letterVideo");
    if (letterVideoWrap && letterVideoEl) {
      if (CFG.letter.video) {
        letterVideoEl.playsInline = true;
        letterVideoWrap.classList.remove("hidden");
      } else {
        letterVideoWrap.classList.add("hidden");
      }
    }
    $("letterSalutation").textContent = CFG.letter.salutation;
    $("letterSignature").textContent = CFG.letter.signature;
    $("letterDate").textContent = CFG.letter.date;
    const bodyEl = $("letterBody");
    bodyEl.innerHTML = "";
    CFG.letter.paragraphs.forEach((txt) => {
      const p = document.createElement("p");
      p.textContent = txt;
      bodyEl.appendChild(p);
    });
  }

  // ---------- 4. 阶段 0：密码锁屏逻辑 ----------
  const pinInput = $("pinInput");
  const lockCard = $("lockCard");
  const lockErrorMsg = $("lockErrorMsg");

  pinInput.addEventListener("input", () => {
    pinInput.value = pinInput.value.replace(/\D/g, "").slice(0, 4);
    lockErrorMsg.textContent = "";
  });

  pinInput.addEventListener("keydown", (e) => {
    if (e.key === "Enter") handleUnlock();
  });

  $("unlockBtn").addEventListener("click", handleUnlock);

  function handleUnlock() {
    primeAudioOnce();
    const val = pinInput.value.trim();
    if (val === CFG.birthdayPassword) {
      pinInput.blur();
      $("lockFormState").classList.add("hidden");
      $("lockSuccessState").classList.remove("hidden");
      requestAnimationFrame(() => {
        $("lockProgressBar").style.width = "100%";
      });
      setTimeout(() => {
        $("lockOverlay").classList.add("fade-out");
        $("mainApp").classList.remove("hidden");
        setTimeout(() => {
          $("lockOverlay").classList.add("hidden");
        }, 460);
      }, 1280);
    } else {
      lockCard.classList.remove("shake");
      void lockCard.offsetWidth;
      lockCard.classList.add("shake");
      if (!val) {
        lockErrorMsg.textContent = "还没输入密码呢！提示：圣诞节是哪天呀？";
      } else if (val.length < 4) {
        lockErrorMsg.textContent = "密码是 4 位数字哦（比如 12 月 25 日就是 1225）";
      } else {
        lockErrorMsg.textContent = "口令不对哦~ 再想想圣诞节寿星的生日日期！";
      }
    }
  }

  // ---------- 5. 顶部引导与步骤条 ----------
  function updateStepPills(activeStep) {
    for (let i = 1; i <= 4; i++) {
      const pill = $("pill" + i);
      if (!pill) continue;
      pill.classList.remove("active", "done");
      if (i < activeStep) pill.classList.add("done");
      else if (i === activeStep) pill.classList.add("active");
    }
  }

  $("startFlowBtn").addEventListener("click", () => {
    primeAudioOnce();
    $("stage1").scrollIntoView({ behavior: "smooth", block: "start" });
  });

  // ---------- 5.5 国内多镜像加速 + 自动兜底 + 分阶段预加载 ----------
  const preloadCache = new Map();
  const resolvedAssetUrl = new Map();
  let puzzleLoadStarted = false;
  let letterVideoAttached = false;
  let letterVideoBlobUrl = null;
  let letterVideoPrefetchPromise = null;
  let letterVideoProgress = 0;

  // 锁定 bce6e45 不可变资源版本：优先走国内加速镜像，任意节点失败或卡顿时自动切备用镜像并兜底站内原文件
  const ASSET_COMMIT = "bce6e45";
  const VIDEO_EXPECTED_MIN_BYTES = 1500000;
  const IS_LOCAL_DEV =
    window.location.protocol === "file:" ||
    window.location.hostname === "localhost" ||
    window.location.hostname === "127.0.0.1";

  function getAssetCandidates(relPath) {
    if (!relPath) return [];
    if (IS_LOCAL_DEV || /^https?:\/\//i.test(relPath)) return [relPath];
    const cleanPath = relPath.replace(/^\.?\//, "");
    return [
      `https://cdn.jsdmirror.com/gh/yunxiang1218/xmas-card-26f8@${ASSET_COMMIT}/${cleanPath}`,
      `https://gcore.jsdelivr.net/gh/yunxiang1218/xmas-card-26f8@${ASSET_COMMIT}/${cleanPath}`,
      `https://fastly.jsdelivr.net/gh/yunxiang1218/xmas-card-26f8@${ASSET_COMMIT}/${cleanPath}`,
      relPath
    ];
  }

  function getVideoCandidateUrls() {
    return getAssetCandidates(CFG.letter.video);
  }

  function updateVideoLoaderUI(pct) {
    letterVideoProgress = Math.max(0, Math.min(100, Math.round(pct)));
    const txt = $("letterVideoLoaderText");
    const bar = $("letterVideoProgressFill");
    if (txt) {
      txt.textContent = letterVideoProgress > 0
        ? `正在缓冲高清视频 ${letterVideoProgress}%…`
        : "正在缓冲高清视频…";
    }
    if (bar) {
      bar.style.width = `${letterVideoProgress}%`;
    }
  }

  // 给任意 <img> / Image 绑定多镜像自动切换与超时救援（支持 canvas crossOrigin）
  function loadImgWithFallback(imgEl, relPath, options) {
    const opts = options || {};
    const candidates = resolvedAssetUrl.has(relPath)
      ? [resolvedAssetUrl.get(relPath), ...getAssetCandidates(relPath).filter((u) => u !== resolvedAssetUrl.get(relPath))]
      : getAssetCandidates(relPath);
    if (!candidates.length) return Promise.resolve(false);

    const token = String((Number(imgEl.dataset ? imgEl.dataset.loadToken : 0) || 0) + 1);
    if (imgEl.dataset) imgEl.dataset.loadToken = token;

    return new Promise((resolve) => {
      let idx = 0;
      let timer = null;
      let finished = false;

      const isStale = () => imgEl.dataset && imgEl.dataset.loadToken !== token;
      const clearWatchdog = () => {
        if (timer) {
          clearTimeout(timer);
          timer = null;
        }
      };

      const done = (ok) => {
        if (finished) return;
        finished = true;
        clearWatchdog();
        imgEl.onload = null;
        imgEl.onerror = null;
        if (ok && typeof opts.onSuccess === "function" && !isStale()) {
          opts.onSuccess(imgEl);
        }
        resolve(ok);
      };

      const tryNext = () => {
        if (finished || isStale()) {
          done(false);
          return;
        }
        if (idx >= candidates.length) {
          done(false);
          return;
        }
        const url = candidates[idx];
        const isLast = idx === candidates.length - 1;
        idx += 1;

        clearWatchdog();
        if (opts.crossOrigin) {
          imgEl.crossOrigin = isLast ? null : "anonymous";
        }

        imgEl.onload = () => {
          if (isStale()) return;
          if (imgEl.naturalWidth > 0) {
            resolvedAssetUrl.set(relPath, url);
            done(true);
          } else {
            tryNext();
          }
        };
        imgEl.onerror = () => {
          if (isStale()) return;
          tryNext();
        };

        if (!isLast) {
          // 若当前镜像 5 秒内未完成加载，自动无缝切下一条镜像
          timer = setTimeout(() => {
            if (!finished && !isStale() && !(imgEl.complete && imgEl.naturalWidth > 0)) {
              tryNext();
            }
          }, 5000);
        }

        imgEl.src = url;
      };

      tryNext();
    });
  }

  function preloadImage(relPath) {
    if (!relPath) return Promise.resolve(false);
    if (preloadCache.has(relPath)) return preloadCache.get(relPath);
    const img = new Image();
    img.decoding = "async";
    const p = loadImgWithFallback(img, relPath);
    preloadCache.set(relPath, p);
    return p;
  }

  async function preloadSequential(urls) {
    for (const url of urls) {
      await preloadImage(url);
    }
  }

  function ensurePuzzleLoaded() {
    if (puzzleLoadStarted || !CFG.puzzle.image) return;
    puzzleLoadStarted = true;
    loadImgWithFallback(puzzleImg, CFG.puzzle.image, {
      crossOrigin: true,
      onSuccess: () => {
        try {
          preparePuzzleLayers();
        } catch (e) {
          // 极端跨域异常兜底：直接切站内同源原图重绘
          puzzleImg.crossOrigin = null;
          puzzleImg.onload = preparePuzzleLayers;
          puzzleImg.src = CFG.puzzle.image;
        }
      }
    });
  }

  async function fetchVideoFromUrl(url, enforceSpeedWatchdog) {
    const controller = typeof AbortController !== "undefined" ? new AbortController() : null;
    let connectTimer = null;
    let speedTimer = null;
    let received = 0;

    try {
      if (controller && enforceSpeedWatchdog) {
        connectTimer = setTimeout(() => controller.abort(), 5000);
      }
      const res = await fetch(url, controller ? { signal: controller.signal } : undefined);
      if (connectTimer) {
        clearTimeout(connectTimer);
        connectTimer = null;
      }
      if (!res.ok) throw new Error("HTTP " + res.status);

      const total = Number(res.headers.get("content-length")) || 0;
      let blob;

      if (res.body && typeof res.body.getReader === "function") {
        if (controller && enforceSpeedWatchdog) {
          // 若 5 秒内下载不足 180 KB（< 36 KB/s），说明该节点被限速，立刻切下一条高速线路
          speedTimer = setTimeout(() => {
            if (received < 180000) controller.abort();
          }, 5000);
        }
        const reader = res.body.getReader();
        const chunks = [];
        const estTotal = total || 1885000;
        while (true) {
          const { done, value } = await reader.read();
          if (done) break;
          chunks.push(value);
          received += value.byteLength;
          updateVideoLoaderUI(Math.min(99, (received / estTotal) * 100));
        }
        blob = new Blob(chunks, { type: "video/mp4" });
      } else {
        blob = await res.blob();
      }

      if (!blob || blob.size < VIDEO_EXPECTED_MIN_BYTES) {
        throw new Error("Incomplete video blob");
      }
      return blob;
    } finally {
      if (connectTimer) clearTimeout(connectTimer);
      if (speedTimer) clearTimeout(speedTimer);
    }
  }

  // 通过国内优选镜像将整段原画视频秒速缓存进本地内存 Blob，绕过 GitHub Pages 晚高峰限速与 iOS/微信 忽略 preload 问题
  function startLetterVideoPrefetch() {
    if (!CFG.letter.video) return Promise.resolve(null);
    if (letterVideoBlobUrl) return Promise.resolve(letterVideoBlobUrl);
    if (letterVideoPrefetchPromise) return letterVideoPrefetchPromise;

    letterVideoPrefetchPromise = (async () => {
      const candidates = getVideoCandidateUrls();
      for (let i = 0; i < candidates.length; i++) {
        const isLast = i === candidates.length - 1;
        try {
          const blob = await fetchVideoFromUrl(candidates[i], !isLast);
          letterVideoBlobUrl = URL.createObjectURL(blob);
          updateVideoLoaderUI(100);
          const vid = $("letterVideo");
          if (vid && !letterVideoAttached) {
            letterVideoAttached = true;
            vid.src = letterVideoBlobUrl;
            vid.playsInline = true;
            vid.load();
          }
          return letterVideoBlobUrl;
        } catch (err) {
          // 当前镜像超时、限速或失败，重置进度并自动尝试下一个源
          if (!isLast) updateVideoLoaderUI(0);
        }
      }
      letterVideoPrefetchPromise = null;
      return null;
    })();

    return letterVideoPrefetchPromise;
  }

  function ensureLetterVideoAttached(preloadNow) {
    const vid = $("letterVideo");
    if (!vid || !CFG.letter.video) return;
    if (letterVideoBlobUrl) {
      if (vid.src !== letterVideoBlobUrl) {
        letterVideoAttached = true;
        vid.src = letterVideoBlobUrl;
        vid.playsInline = true;
      }
      return;
    }
    if (preloadNow) {
      startLetterVideoPrefetch();
    } else if (!letterVideoAttached) {
      letterVideoAttached = true;
      vid.src = CFG.letter.video;
      vid.playsInline = true;
    }
  }

  // ---------- 6. 第一关：九选三照片验证 ----------
  const selectedPhotoIds = new Set();

  function buildPhotoGrid() {
    const items = [
      { id: "yyt-1", src: "assets/verify-1.webp", isTarget: true },
      { id: "decoy-1", src: "assets/decoy-1.webp", isTarget: false },
      { id: "yyt-2", src: "assets/verify-2.webp", isTarget: true },
      { id: "decoy-2", src: "assets/decoy-2.webp", isTarget: false },
      { id: "decoy-3", src: "assets/decoy-3.webp", isTarget: false },
      { id: "yyt-3", src: "assets/verify-3.webp", isTarget: true },
      { id: "decoy-4", src: "assets/decoy-4.webp", isTarget: false },
      { id: "decoy-5", src: "assets/decoy-5.webp", isTarget: false },
      { id: "decoy-6", src: "assets/decoy-6.webp", isTarget: false }
    ];
    // 洗牌打乱（保证每次打开顺序自然）
    for (let i = items.length - 1; i > 0; i--) {
      const j = Math.floor(Math.random() * (i + 1));
      [items[i], items[j]] = [items[j], items[i]];
    }

    const grid = $("photoGrid");
    grid.innerHTML = "";
    const gridPromises = [];
    items.forEach((item) => {
      const btn = document.createElement("button");
      btn.type = "button";
      btn.className = "photo-tile";
      btn.dataset.id = item.id;
      btn.dataset.target = item.isTarget ? "1" : "0";
      btn.innerHTML = `<img alt="候选照片" decoding="async" /><span class="tile-check">✓</span>`;
      const imgEl = btn.querySelector("img");
      const p = loadImgWithFallback(imgEl, item.src, {
        onSuccess: () => btn.classList.add("img-ready")
      }).then((ok) => {
        if (!ok) btn.classList.add("img-ready");
        return ok;
      });
      gridPromises.push(p);
      btn.addEventListener("click", () => {
        if (state.gridPassed) return;
        $("gridFeedback").textContent = "";
        $("gridFeedback").className = "feedback-msg";
        if (selectedPhotoIds.has(item.id)) {
          selectedPhotoIds.delete(item.id);
          btn.classList.remove("selected");
        } else {
          selectedPhotoIds.add(item.id);
          btn.classList.add("selected");
        }
      });
      grid.appendChild(btn);
    });

    // 九宫格（共仅 86 KB）全部通过国内高速镜像加载完后：
    // 1) 立即加载吃面拼图 + 顺序预加载礼物图（总计仅 331 KB，避免第三关出现灰框）
    // 2) 全部图片就绪后，再静默通过国内镜像把 1.8 MB 原画视频缓存进本地内存
    Promise.all(gridPromises).then(async () => {
      ensurePuzzleLoaded();
      const stage2Urls = [];
      CFG.questions.forEach((q) => {
        if (q.image) stage2Urls.push(q.image);
        if (q.gift && q.gift.image) stage2Urls.push(q.gift.image);
      });
      await preloadSequential(stage2Urls);
      startLetterVideoPrefetch();
    });
  }

  $("verifyGridBtn").addEventListener("click", () => {
    primeAudioOnce();
    if (state.gridPassed) return;

    const tiles = Array.from(document.querySelectorAll("#photoGrid .photo-tile"));
    const selectedTiles = tiles.filter((el) => selectedPhotoIds.has(el.dataset.id));
    const wrongPicked = selectedTiles.some((el) => el.dataset.target !== "1");
    const targetCount = selectedTiles.filter((el) => el.dataset.target === "1").length;
    const fb = $("gridFeedback");

    if (wrongPicked) {
      fb.textContent = CFG.verifyGrid.failWrong;
      fb.className = "feedback-msg error";
      return;
    }
    if (targetCount < 3) {
      fb.textContent = CFG.verifyGrid.failTooFew;
      fb.className = "feedback-msg error";
      return;
    }

    // 全部 3 张均选中
    state.gridPassed = true;
    fb.textContent = CFG.verifyGrid.successMsg;
    fb.className = "feedback-msg success";
    $("verifyGridBtn").textContent = CFG.verifyGrid.btnPassed;
    $("verifyGridBtn").classList.add("passed");
    launchConfetti(45);

    // 解锁第二关
    const stage2 = $("stage2");
    stage2.classList.remove("stage-locked");
    updateStepPills(2);
    setTimeout(() => {
      stage2.scrollIntoView({ behavior: "smooth", block: "start" });
    }, 650);
  });

  // ---------- 7. 第二关：三道有奖问答 + 当场拆礼物 ----------
  function renderGiftShelf() {
    const shelf = $("giftShelfCards");
    shelf.innerHTML = "";
    CFG.questions.forEach((q, idx) => {
      const unlocked = state.unlockedGifts.has(idx);
      const card = document.createElement("button");
      card.type = "button";
      card.className = `gift-box-item ${unlocked ? "unlocked" : "locked"}`;
      card.innerHTML = `
        <span class="box-emoji">${unlocked ? "🎉" : "🎁"}</span>
        <span class="box-name">礼物 ${idx + 1}</span>
        <span class="box-sub">${unlocked ? "点击查看原图" : "答对第" + (idx + 1) + "题解锁"}</span>
      `;
      if (unlocked) {
        card.addEventListener("click", () => openGiftModal(idx, false));
      }
      shelf.appendChild(card);
    });
    const count = state.unlockedGifts.size;
    const bagCountEl = $("giftBagCount");
    if (bagCountEl) bagCountEl.textContent = `${count}/3`;
    $("quizScore").textContent = `已获礼物 ${count} / 3`;
  }

  function renderQuestion(idx) {
    state.currentQ = idx;
    const q = CFG.questions[idx];
    const isSolved = state.qSolved[idx];

    $("quizTag").textContent = q.tag;
    $("quizQuestion").textContent = q.question;

    const photoWrap = $("quizPhotoWrap");
    if (q.image) {
      loadImgWithFallback($("quizPhotoImg"), q.image);
      photoWrap.classList.remove("hidden");
    } else {
      photoWrap.classList.add("hidden");
    }

    const optWrap = $("quizOptions");
    optWrap.innerHTML = "";
    const fb = $("quizFeedback");
    fb.textContent = isSolved ? q.correctFeedback : "";
    fb.className = isSolved ? "feedback-msg success" : "feedback-msg";

    q.options.forEach((optText, optIdx) => {
      const btn = document.createElement("button");
      btn.type = "button";
      btn.className = "quiz-opt-btn";
      if (isSolved && optIdx === q.correctIndex) {
        btn.classList.add("correct");
      }
      btn.textContent = optText;
      btn.addEventListener("click", () => handleOptionClick(idx, optIdx, btn));
      optWrap.appendChild(btn);
    });

    const actions = $("quizActions");
    if (isSolved) {
      actions.classList.remove("hidden");
      $("nextQuestionBtn").textContent =
        idx < CFG.questions.length - 1 ? "继续下一题 →" : "前往终极吃面拼图 →";
    } else {
      actions.classList.add("hidden");
    }
  }

  function handleOptionClick(qIdx, optIdx, btn) {
    primeAudioOnce();
    if (state.qSolved[qIdx]) return;
    const q = CFG.questions[qIdx];
    const fb = $("quizFeedback");

    if (optIdx !== q.correctIndex) {
      btn.classList.remove("wrong");
      void btn.offsetWidth;
      btn.classList.add("wrong");
      fb.textContent = q.wrongFeedback;
      fb.className = "feedback-msg error";
      return;
    }

    // 答对：当场解锁礼物并撒花弹出礼物原图！
    state.qSolved[qIdx] = true;
    state.unlockedGifts.add(qIdx);
    btn.classList.add("correct");
    fb.textContent = q.correctFeedback;
    fb.className = "feedback-msg success";
    renderGiftShelf();
    launchConfetti(85);

    $("quizActions").classList.remove("hidden");
    $("nextQuestionBtn").textContent =
      qIdx < CFG.questions.length - 1 ? "继续下一题 →" : "前往终极吃面拼图 →";

    setTimeout(() => {
      openGiftModal(qIdx, true);
    }, 320);
  }

  $("viewCurrentGiftBtn").addEventListener("click", () => {
    openGiftModal(state.currentQ, false);
  });

  $("nextQuestionBtn").addEventListener("click", () => {
    if (state.currentQ < CFG.questions.length - 1) {
      renderQuestion(state.currentQ + 1);
    } else {
      unlockPuzzleStage();
    }
  });

  function unlockPuzzleStage() {
    ensurePuzzleLoaded();
    ensureLetterVideoAttached(true);
    const stage3 = $("stage3");
    stage3.classList.remove("stage-locked");
    updateStepPills(3);
    setTimeout(() => {
      stage3.scrollIntoView({ behavior: "smooth", block: "start" });
    }, 200);
  }

  // ---------- 8. 礼物开箱弹窗 & 礼物收集包弹窗 ----------
  function openGiftModal(giftIdx, autoAdvanceAfterClose) {
    const q = CFG.questions[giftIdx];
    const g = q.gift;
    $("giftModalTitle").textContent = g.title;
    $("giftModalVoucher").textContent = g.voucherTitle;
    loadImgWithFallback($("giftModalImg"), g.image);
    $("giftModalDesc").textContent = g.desc;

    if (autoAdvanceAfterClose) {
      $("giftModalConfirmBtn").textContent =
        giftIdx < CFG.questions.length - 1 ? "收下礼物，进入下一题 →" : "3 份礼物集齐！前往吃面拼图 →";
      state.giftModalNextAction = () => {
        if (giftIdx < CFG.questions.length - 1) {
          renderQuestion(giftIdx + 1);
        } else {
          unlockPuzzleStage();
        }
      };
    } else {
      $("giftModalConfirmBtn").textContent = "关闭 ✓";
      state.giftModalNextAction = null;
    }

    $("giftModal").classList.remove("hidden");
  }

  function closeGiftModal() {
    $("giftModal").classList.add("hidden");
    if (typeof state.giftModalNextAction === "function") {
      const fn = state.giftModalNextAction;
      state.giftModalNextAction = null;
      fn();
    }
  }

  $("closeGiftModalBtn").addEventListener("click", closeGiftModal);
  $("giftModalConfirmBtn").addEventListener("click", closeGiftModal);
  $("giftModal").addEventListener("click", (e) => {
    if (e.target === $("giftModal")) closeGiftModal();
  });

  function openBagModal() {
    const list = $("bagList");
    list.innerHTML = "";
    if (state.unlockedGifts.size === 0) {
      list.innerHTML = `<p style="color:#656259;font-size:14px;">还没有解锁礼物哦，快去回答问题把礼物装进来吧~</p>`;
    } else {
      CFG.questions.forEach((q, idx) => {
        if (!state.unlockedGifts.has(idx)) return;
        const div = document.createElement("div");
        div.className = "bag-item";
        div.innerHTML = `<h4>${q.gift.title}</h4><img alt="${q.gift.title}" />`;
        loadImgWithFallback(div.querySelector("img"), q.gift.image);
        list.appendChild(div);
      });
    }
    $("bagModal").classList.remove("hidden");
  }

  const giftBagBtn = $("giftBagBtn");
  if (giftBagBtn) giftBagBtn.addEventListener("click", openBagModal);
  $("treeBagBtn").addEventListener("click", openBagModal);
  $("closeBagModalBtn").addEventListener("click", () => $("bagModal").classList.add("hidden"));
  $("bagModal").addEventListener("click", (e) => {
    if (e.target === $("bagModal")) $("bagModal").classList.add("hidden");
  });

  // ---------- 9. 第三关：吃乌冬面滑块拼图 ----------
  const puzzleCanvas = $("puzzleCanvas");
  const pCtx = puzzleCanvas.getContext("2d");
  const sliderTrack = $("sliderTrack");
  const sliderThumb = $("sliderThumb");
  const sliderProgress = $("sliderProgress");

  const puzzleImg = new Image();
  let puzzleReady = false;
  let sliderRatio = 0.0; // 0..1 映射滑块从左到右
  let isDragging = false;
  let dragMode = "thumb"; // 'thumb' or 'canvas'
  let dragStartX = 0;
  let dragStartRatio = 0;

  // 原图裁剪视窗：完整保留人物、筷子、乌冬面碗与三盘寿司，避开最右边黑线
  const CROP = { x: 0.0, y: 0.06, w: 0.88, h: 0.72 };
  // 面碗中心在原图上的精确归一化坐标 (x:0.455, y:0.502) -> 映射到裁剪框内
  const HOLE_CX = (0.455 - CROP.x) / CROP.w; // ~0.5170
  const HOLE_CY = (0.502 - CROP.y) / CROP.h; // ~0.6139
  const BOWL_RX = 0.138 / CROP.w;            // ~0.1568
  const BOWL_RY_TOP = 0.044 / CROP.h;        // ~0.0611
  const BOWL_RY_BOT = 0.088 / CROP.h;        // ~0.1222
  const PIECE_MIN_CX = 0.175;
  const PIECE_MAX_CX = 0.845;
  const TARGET_RATIO = (HOLE_CX - PIECE_MIN_CX) / (PIECE_MAX_CX - PIECE_MIN_CX); // ~0.510

  // 离屏缓存：底图与抠出的“那碗面”滑块贴图
  const baseLayer = document.createElement("canvas");
  const bowlLayer = document.createElement("canvas");
  let boardW = 720;
  let boardH = 785;

  function traceBowlPath(ctx, cx, cy, rx, ryTop, ryBot) {
    ctx.beginPath();
    // 碗口上半椭圆弧（左 -> 上 -> 右）
    ctx.ellipse(cx, cy - ryTop * 0.25, rx, ryTop, 0, Math.PI, 0, false);
    // 碗身下半弧（右 -> 底部 -> 左）
    ctx.bezierCurveTo(
      cx + rx * 0.96, cy + ryBot * 0.78,
      cx + rx * 0.45, cy + ryBot * 1.02,
      cx, cy + ryBot * 1.02
    );
    ctx.bezierCurveTo(
      cx - rx * 0.45, cy + ryBot * 1.02,
      cx - rx * 0.96, cy + ryBot * 0.78,
      cx - rx, cy - ryTop * 0.25
    );
    ctx.closePath();
  }

  function preparePuzzleLayers() {
    const iw = puzzleImg.naturalWidth;
    const ih = puzzleImg.naturalHeight;
    const sx = CROP.x * iw;
    const sy = CROP.y * ih;
    const sw = CROP.w * iw;
    const sh = CROP.h * ih;

    boardW = 720;
    boardH = Math.round(boardW * (sh / sw));
    puzzleCanvas.width = boardW;
    puzzleCanvas.height = boardH;

    baseLayer.width = boardW;
    baseLayer.height = boardH;
    const bCtx = baseLayer.getContext("2d");
    bCtx.drawImage(puzzleImg, sx, sy, sw, sh, 0, 0, boardW, boardH);

    // 抠出单独的“那碗面”离屏画布
    bowlLayer.width = boardW;
    bowlLayer.height = boardH;
    const pCtxOff = bowlLayer.getContext("2d");
    const cx = HOLE_CX * boardW;
    const cy = HOLE_CY * boardH;
    const rx = BOWL_RX * boardW;
    const ryTop = BOWL_RY_TOP * boardH;
    const ryBot = BOWL_RY_BOT * boardH;

    pCtxOff.save();
    traceBowlPath(pCtxOff, cx, cy, rx, ryTop, ryBot);
    pCtxOff.clip();
    pCtxOff.drawImage(puzzleImg, sx, sy, sw, sh, 0, 0, boardW, boardH);
    pCtxOff.restore();

    // 在底图碗位绘制挖空阴影 + 提示虚线描边
    bCtx.save();
    traceBowlPath(bCtx, cx, cy, rx, ryTop, ryBot);
    bCtx.fillStyle = "rgba(18, 22, 20, 0.72)";
    bCtx.fill();
    bCtx.lineWidth = 4;
    bCtx.setLineDash([10, 7]);
    bCtx.strokeStyle = "rgba(255, 224, 150, 0.95)";
    bCtx.stroke();
    bCtx.restore();

    puzzleReady = true;
    drawPuzzle();
  }

  function getPieceOffsetPx() {
    const pieceCx = (PIECE_MIN_CX + sliderRatio * (PIECE_MAX_CX - PIECE_MIN_CX)) * boardW;
    return pieceCx - HOLE_CX * boardW;
  }

  function drawPuzzle() {
    if (!puzzleReady) return;
    pCtx.clearRect(0, 0, boardW, boardH);
    pCtx.drawImage(baseLayer, 0, 0);

    const dx = getPieceOffsetPx();
    const cx = HOLE_CX * boardW + dx;
    const cy = HOLE_CY * boardH;
    const rx = BOWL_RX * boardW;
    const ryTop = BOWL_RY_TOP * boardH;
    const ryBot = BOWL_RY_BOT * boardH;

    pCtx.save();
    pCtx.shadowColor = state.puzzlePassed ? "rgba(101, 193, 125, 0.9)" : "rgba(0, 0, 0, 0.62)";
    pCtx.shadowBlur = state.puzzlePassed ? 24 : 18;
    pCtx.shadowOffsetY = state.puzzlePassed ? 0 : 8;
    pCtx.drawImage(bowlLayer, dx, 0);
    pCtx.restore();

    // 给“这碗面”加一圈细腻亮边，辨识度拉满
    pCtx.save();
    traceBowlPath(pCtx, cx, cy, rx, ryTop, ryBot);
    pCtx.lineWidth = state.puzzlePassed ? 4.5 : 3.2;
    pCtx.strokeStyle = state.puzzlePassed ? "#72e391" : "#fff1c7";
    pCtx.stroke();
    pCtx.restore();

    // 同步下方滑块条位置
    const trackW = sliderTrack.clientWidth || 220;
    const thumbW = sliderThumb.offsetWidth || 54;
    const maxPx = Math.max(1, trackW - thumbW);
    sliderThumb.style.transform = `translate(${sliderRatio * maxPx}px, -50%)`;
    sliderProgress.style.width = `${Math.round(sliderRatio * 100)}%`;
  }

  window.addEventListener("resize", () => {
    if (puzzleReady) drawPuzzle();
  });

  function setSliderRatio(r) {
    sliderRatio = Math.max(0, Math.min(1, r));
    drawPuzzle();
  }

  function finishDrag() {
    if (!isDragging || state.puzzlePassed) return;
    isDragging = false;
    const errPx = Math.abs(getPieceOffsetPx());
    const tolerance = boardW * 0.048; // ~34px on 720px canvas (about 4.8% width)

    if (errPx <= tolerance) {
      // 成功吸附归位！
      state.puzzlePassed = true;
      setSliderRatio(TARGET_RATIO);
      sliderThumb.classList.add("done");
      sliderThumb.textContent = "✓";
      $("puzzleGlowRing").classList.remove("hidden");
      $("puzzleFeedback").textContent = CFG.puzzle.successText;
      $("puzzleFeedback").className = "feedback-msg success";
      updateStepPills(4);
      launchConfetti(90);

      setTimeout(() => {
        enterTreeStage();
      }, 1150);
    } else {
      $("puzzleFeedback").textContent = "还差一点点对准碗口，再轻轻移一移~";
      $("puzzleFeedback").className = "feedback-msg error";
    }
  }

  // 滑块条拖动（Pointer Events）
  sliderThumb.addEventListener("pointerdown", (e) => {
    if (state.puzzlePassed) return;
    primeAudioOnce();
    isDragging = true;
    dragMode = "thumb";
    dragStartX = e.clientX;
    dragStartRatio = sliderRatio;
    sliderThumb.setPointerCapture(e.pointerId);
    $("puzzleFeedback").textContent = CFG.puzzle.instruction;
    $("puzzleFeedback").className = "feedback-msg puzzle-hint";
  });

  sliderThumb.addEventListener("pointermove", (e) => {
    if (!isDragging || dragMode !== "thumb" || state.puzzlePassed) return;
    const trackW = sliderTrack.clientWidth || 220;
    const thumbW = sliderThumb.offsetWidth || 54;
    const maxPx = Math.max(1, trackW - thumbW);
    const deltaRatio = (e.clientX - dragStartX) / maxPx;
    setSliderRatio(dragStartRatio + deltaRatio);
  });

  sliderThumb.addEventListener("pointerup", finishDrag);
  sliderThumb.addEventListener("pointercancel", finishDrag);

  // 直接按住画面中的“面碗”拖动
  puzzleCanvas.addEventListener("pointerdown", (e) => {
    if (state.puzzlePassed || !puzzleReady) return;
    primeAudioOnce();
    isDragging = true;
    dragMode = "canvas";
    dragStartX = e.clientX;
    dragStartRatio = sliderRatio;
    puzzleCanvas.setPointerCapture(e.pointerId);
  });

  puzzleCanvas.addEventListener("pointermove", (e) => {
    if (!isDragging || dragMode !== "canvas" || state.puzzlePassed) return;
    const rect = puzzleCanvas.getBoundingClientRect();
    const spanPx = rect.width * (PIECE_MAX_CX - PIECE_MIN_CX);
    const deltaRatio = (e.clientX - dragStartX) / Math.max(1, spanPx);
    setSliderRatio(dragStartRatio + deltaRatio);
  });

  puzzleCanvas.addEventListener("pointerup", finishDrag);
  puzzleCanvas.addEventListener("pointercancel", finishDrag);

  // 键盘无障碍支持
  sliderThumb.addEventListener("keydown", (e) => {
    if (state.puzzlePassed) return;
    if (e.key === "ArrowRight") setSliderRatio(sliderRatio + 0.04);
    if (e.key === "ArrowLeft") setSliderRatio(sliderRatio - 0.04);
    if (e.key === "Enter" || e.key === " ") finishDrag();
  });

  // ---------- 10. 进入 3D 粒子圣诞树 & 树上信封 ----------
  const letterVideo = $("letterVideo");
  const letterVideoPlayBtn = $("letterVideoPlayBtn");
  const letterVideoLoader = $("letterVideoLoader");

  function startVideoPlaybackNow(restart) {
    if (!letterVideo || !CFG.letter.video) return;
    if (letterVideoLoader) letterVideoLoader.classList.add("hidden");
    if (window.XmasTreeStage && typeof window.XmasTreeStage.pauseForVideo === "function") {
      window.XmasTreeStage.pauseForVideo();
    }
    letterVideo.muted = false;
    letterVideo.volume = 1.0;
    if (restart) {
      try {
        letterVideo.currentTime = 0;
      } catch (e) {}
    }
    if (letterVideoPlayBtn) letterVideoPlayBtn.classList.add("hidden");
    const p = letterVideo.play();
    if (p && typeof p.catch === "function") {
      p.catch(() => {
        if (letterVideoPlayBtn) {
          letterVideoPlayBtn.textContent = "▶ 视频已就绪，点击播放";
          letterVideoPlayBtn.classList.remove("hidden");
        }
      });
    }
  }

  function playLetterVideo(restart) {
    if (!letterVideo || !CFG.letter.video) return;
    if (window.XmasTreeStage && typeof window.XmasTreeStage.pauseForVideo === "function") {
      window.XmasTreeStage.pauseForVideo();
    }

    // 如果整段视频已经缓存在本地内存 Blob 中，直接零延迟流畅播放
    if (letterVideoBlobUrl) {
      ensureLetterVideoAttached(false);
      startVideoPlaybackNow(restart);
      return;
    }

    // 若弱网下刚点开时还没缓冲完，短暂等待缓存至 100% 后本地播放，避免边下边播反复卡顿
    if (letterVideoLoader) {
      updateVideoLoaderUI(letterVideoProgress);
      letterVideoLoader.classList.remove("hidden");
    }
    if (letterVideoPlayBtn) letterVideoPlayBtn.classList.add("hidden");

    startLetterVideoPrefetch().then((blobUrl) => {
      const modal = $("letterModal");
      if (!modal || modal.classList.contains("hidden")) return;
      if (blobUrl) {
        ensureLetterVideoAttached(false);
      } else {
        // 兜底：若 fetch 失败则回退到普通直连播放
        ensureLetterVideoAttached(false);
      }
      startVideoPlaybackNow(restart);
    });
  }

  if (letterVideo) {
    letterVideo.addEventListener("play", () => {
      if (letterVideoPlayBtn) letterVideoPlayBtn.classList.add("hidden");
      if (window.XmasTreeStage && typeof window.XmasTreeStage.pauseForVideo === "function") {
        window.XmasTreeStage.pauseForVideo();
      }
    });
  }

  if (letterVideoPlayBtn) {
    letterVideoPlayBtn.addEventListener("click", () => playLetterVideo(false));
  }

  function enterTreeStage() {
    state.inTreeStage = true;
    $("treeStage").classList.remove("hidden");
    document.documentElement.style.overflow = "hidden";
    document.body.style.overflow = "hidden";
    ensureLetterVideoAttached(true);
    if (window.XmasTreeStage) {
      window.XmasTreeStage.start();
    }
  }

  // 点击树上的发光信封 -> 暂停圣诞树 BGM 并竖屏内联播放彩蛋视频
  $("treeEnvelopeBtn").addEventListener("click", () => {
    if (window.XmasTreeStage && typeof window.XmasTreeStage.pauseForVideo === "function") {
      window.XmasTreeStage.pauseForVideo();
    }
    $("letterModal").classList.remove("hidden");
    const scrollEl = document.querySelector("#letterModal .letter-scroll");
    if (scrollEl) scrollEl.scrollTop = 0;
    playLetterVideo(true);
  });

  function closeLetterModal() {
    const modal = $("letterModal");
    if (!modal || modal.classList.contains("hidden")) return;
    if (letterVideo) {
      letterVideo.pause();
      try {
        letterVideo.currentTime = 0;
      } catch (e) {}
    }
    if (letterVideoLoader) letterVideoLoader.classList.add("hidden");
    if (letterVideoPlayBtn) letterVideoPlayBtn.classList.add("hidden");
    modal.classList.add("hidden");
    if (window.XmasTreeStage && typeof window.XmasTreeStage.resumeAfterVideo === "function") {
      window.XmasTreeStage.resumeAfterVideo();
    }
  }
  $("closeLetterBtn").addEventListener("click", closeLetterModal);
  $("letterBackToTreeBtn").addEventListener("click", closeLetterModal);
  $("letterModal").addEventListener("click", (e) => {
    if (e.target === $("letterModal")) closeLetterModal();
  });
  document.addEventListener("keydown", (e) => {
    if (e.key === "Escape" && !document.fullscreenElement && !document.webkitFullscreenElement) {
      closeLetterModal();
    }
  });

  $("treeReplayBtn").addEventListener("click", () => {
    if (window.XmasTreeStage) {
      window.XmasTreeStage.replay();
    }
  });

  $("treeAudioBtn").addEventListener("click", () => {
    if (window.XmasTreeStage) {
      window.XmasTreeStage.toggleMute();
    }
  });

  // ---------- 初始化 ----------
  initTexts();
  buildPhotoGrid();
  renderGiftShelf();
  renderQuestion(0);
  updateStepPills(1);
})();
