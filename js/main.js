(() => {
  "use strict";

  const CONFIG = window.APP_CONFIG;
  const byId = (id) => document.getElementById(id);
  const elements = {
    loading: byId("loading-screen"),
    loadingProgress: byId("loading-progress"),
    loadingPercent: byId("loading-percent"),
    splash: byId("splash-screen"),
    start: byId("start-button"),
    app: byId("app-ui"),
    backdrop: byId("scene-backdrop"),
    banner: byId("title-banner"),
    giftLayer: byId("gift-layer"),
    sceneOne: byId("scene-one"),
    sceneTwo: byId("scene-two"),
    sceneThree: byId("scene-three"),
    sceneFour: byId("scene-four"),
    openGift: byId("open-gift"),
    openInstruction: byId("open-instruction"),
    continueButton: byId("continue-instruction"),
    coinLayer2: byId("coin-layer-scene2"),
    revealedCardWindow: byId("revealed-card-window"),
    cardWrapper: byId("card-wrapper"),
    helper: byId("helper-sticker"),
    helperImage: byId("helper-image"),
    cardPeeker: byId("card-peeker"),
    cardDisplay: byId("card-display"),
    save: byId("save-button"),
    next: byId("next-button"),
    chooseAgain: byId("choose-again-button"),
    trainCard: byId("train-card"),
    trainCardActions: document.querySelector(".train-card-actions"),
    audioToggle: byId("audio-toggle"),
    audioControls: byId("audio-controls"),
    volume: byId("volume-control"),
    toast: byId("toast"),
    imageSavePreview: byId("image-save-preview"),
    imageSavePreviewImage: byId("image-save-preview-image"),
    imageSavePreviewClose: byId("image-save-preview-close"),
    snowCanvas: byId("snow-canvas"),
    fireworksCanvas: byId("fireworks-canvas"),
    train: byId("train")
  };

  const reducedMotion = window.matchMedia("(prefers-reduced-motion: reduce)");
  const state = {
    scene: "splash",
    currentGift: null,
    currentCard: null,
    selectedCard: null,
    lastCard: null,
    lastHelper: null,
    currentHelper: null,
    bannerTimer: 0,
    bannerPlaced: false,
    toastTimer: 0,
    musicStarted: false,
    userMuted: false,
    musicBaseVolume: Number(elements.volume.value) || 0.7,
    musicVolumeSupported: null,
    systemPaused: false,
    fireworksRunning: false,
    fireworksFrame: 0,
    snowFrame: 0,
    lastFrame: 0,
    nextVolleyAt: 0,
    canvasPixelRatio: 1,
    rocketQueue: [],
    rockets: [],
    sparks: [],
    sparkPool: [],
    flashes: [],
    burstSeq: 0,
    fpsScale: 1,
    frameMsEma: 16.7,
    fireworksWakeTimer: 0,
    fireworksPausedUntil: 0,
    lastFrameBbox: null,
    coinsTimer: 0,
    playlistIndex: 0,
    bgmPlaying: false,
    bgmPlayPromise: null,
    bgmPlayPromiseSrc: "",
    bgmAdvancing: false,
    bgmFailStreak: 0,
    currentTrackSrc: "",
    lastFailedSrc: "",
  };
  const loadedImages = new Map();
  const helperStickerCache = new Map();
  const FIREWORKS = {
    volleyIntervalMs: [2500, 3500],
    mobileVolleyIntervalMs: [3000, 4000],
    doubleLaunchChance: 0.25,
    doubleLaunchGapMs: 400,
    maxRocketsOnScreen: 2,
    burstRadiusPx: [70, 120],
    mobileBurstRadiusPx: [45, 80],
    chrysanthemumStreaks: [35, 50],
    glitterBallSparks: [45, 70],
    streakFriction: [0.95, 0.97],
    glitterFriction: [0.94, 0.96],
    streakGravity: [0.03, 0.05],
    glitterGravity: [0.015, 0.03],
    renderScale: 0.5,
    maxSparks: 160,
    palette: ["#ffd36b", "#ff9d3c", "#ffe9b0", "#c98a2b"],
    ...(CONFIG.FIREWORKS || {})
  };
  const MAX_SPARKS = FIREWORKS.maxSparks;
  const imagePaths = [
    CONFIG.LOBBY_BACKGROUND,
    CONFIG.GREEN_BACKGROUND,
    ...CONFIG.CARDS.map((name) => CONFIG.CARD_DIRECTORY + name),
    ...CONFIG.HELPERS.map((name) => CONFIG.HELPER_DIRECTORY + name)
  ];

  function preloadImages(paths) {
    const uniquePaths = [...new Set(paths)];
    if (!uniquePaths.length) {
      updateLoading(100);
      return Promise.resolve();
    }

    return new Promise((resolve) => {
      let completed = 0;
      const finish = (path, image) => {
        if (loadedImages.has(`__settled:${path}`)) return;
        loadedImages.set(`__settled:${path}`, true);
        if (image && image.naturalWidth > 0) loadedImages.set(path, image);
        completed += 1;
        updateLoading(Math.round((completed / uniquePaths.length) * 100));
        if (completed === uniquePaths.length) resolve();
      };

      const requestImage = (path, attempt = 0) => {
        const image = new Image();
        let attemptSettled = false;
        const retryOrFinish = (reason) => {
          if (attemptSettled) return;
          attemptSettled = true;
          window.clearTimeout(timeout);
          if (attempt === 0) {
            console.warn(`[Images] ${reason}; retrying in 2 seconds:`, path);
            window.setTimeout(() => requestImage(path, 1), 2000);
            return;
          }
          console.warn("[Images] Could not load after retry; using plain background fallback when applicable:", path);
          finish(path, null);
        };
        const timeout = window.setTimeout(() => retryOrFinish("Timed out loading image"), 5000);
        image.onload = () => {
          if (attemptSettled) return;
          if (!(image.naturalWidth > 0 && image.naturalHeight > 0)) {
            retryOrFinish("Image decoded with invalid dimensions");
            return;
          }
          attemptSettled = true;
          window.clearTimeout(timeout);
          finish(path, image);
        };
        image.onerror = () => retryOrFinish("Failed to load image");
        image.src = path;
      };

      // Let the image loader use the same GET request as the CSS image
      // background; a HEAD preflight can fail independently in in-app browsers.
      uniquePaths.forEach((path) => requestImage(path));
    });
  }

  function updateLoading(percent) {
    elements.loadingProgress.style.width = `${percent}%`;
    elements.loadingPercent.textContent = `${percent}%`;
  }

  function makeGift(position, index) {
    const button = document.createElement("button");
    const style = CONFIG.BOX_STYLES[index % CONFIG.BOX_STYLES.length];
    const isHanging = position.anchor !== "ground";
    button.type = "button";
    button.className = `gift ${position.anchor}${isHanging ? " is-hanging" : ""}`;
    button.setAttribute("aria-label", `เปิดกล่องของขวัญ ${index + 1}`);
    button.style.left = `${position.x}%`;
    button.style.top = `${position.y}%`;
    button.style.setProperty("--gift-body", style.body);
    button.style.setProperty("--gift-ribbon", style.ribbon);
    button.style.setProperty("--gift-lid", style.lid);
    button.style.setProperty("--drop-delay", `${80 + Math.random() * 100}ms`);
    button.style.setProperty("--tilt", `${(Math.random() - 0.5) * 12}deg`);
    // Staggered float tiers (slow / mid / brisk) with a negative delay so
    // each gift starts at a different phase of its bounce and they move
    // against each other instead of in sync.
    const floatTiers = [[3.2, 4.0], [2.4, 3.0], [1.9, 2.3]];
    const [floatMin, floatMax] = floatTiers[Math.floor(Math.random() * floatTiers.length)];
    button.style.setProperty("--float-duration", `${(floatMin + Math.random() * (floatMax - floatMin)).toFixed(2)}s`);
    button.style.setProperty("--float-delay", `${(-(0.4 + Math.random() * 3.1)).toFixed(2)}s`);
    // Ceiling-rope length reference: this gift's center distance from the
    // top of the screen (used by .gift-hanger's height calc).
    button.style.setProperty("--rope-top", `${position.y}vh`);
    button.innerHTML = '<span class="gift-hanger" aria-hidden="true"></span><span class="gift-box" aria-hidden="true"></span><span class="gift-lid-small" aria-hidden="true"></span><span class="gift-ribbon-v" aria-hidden="true"></span><span class="gift-ribbon-h" aria-hidden="true"></span><span class="gift-bow-small" aria-hidden="true"><svg viewBox="0 0 100 40" aria-hidden="true"><path class="bow-loop" d="M50 22C34 4 12 2 6 12C1 22 10 34 24 32C36 30 46 26 50 22Z"/><path class="bow-loop" d="M50 22C66 4 88 2 94 12C99 22 90 34 76 32C64 30 54 26 50 22Z"/><path class="bow-inner" d="M46 21C36 12 24 10 19 15C15 20 21 27 30 26C38 25 44 23 46 21Z"/><path class="bow-inner" d="M54 21C64 12 76 10 81 15C85 20 79 27 70 26C62 25 56 23 54 21Z"/><rect class="bow-knot" x="43" y="13" width="14" height="18" rx="6"/></svg></span>';
    button.addEventListener("click", () => selectGift(button, style, index));
    button.addEventListener("pointerdown", () => button.classList.add("gift-pressed"));
    button.addEventListener("pointerup", () => button.classList.remove("gift-pressed"));
    return button;
  }

  function renderGifts() {
    elements.giftLayer.replaceChildren();
    CONFIG.GIFT_POSITIONS.forEach((position, index) => {
      elements.giftLayer.append(makeGift(position, index));
    });
  }

  function selectGift(button, style, index) {
    // First-gift-click unlock (normally already started from Splash).
    if (!state.musicStarted) startMusic();
    state.currentGift = { button, style, index };
    elements.openGift.style.setProperty("--selected-body", style.body);
    elements.openGift.style.setProperty("--selected-ribbon", style.ribbon);
    elements.openGift.style.setProperty("--selected-lid", style.lid);
    cleanupExpandingWrapper(true);
    elements.openGift.classList.remove("opened", "expanding");
    elements.openInstruction.hidden = false;
    showScene("two");
    elements.openInstruction.focus({ preventScroll: true });
  }

  function randomWithoutRepeat(items, last) {
    if (!items.length) return null;
    const lastUrl = last && last.url;
    const choices = items.length > 1 ? items.filter((item) => item.url !== lastUrl) : items;
    return choices[Math.floor(Math.random() * choices.length)];
  }

  function randomCard() {
    const available = CONFIG.CARDS
      .map((filename) => ({ filename, url: CONFIG.CARD_DIRECTORY + filename }))
      .filter((card) => loadedImages.has(card.url));
    const card = randomWithoutRepeat(available, state.lastCard);
    state.lastCard = card;
    return card;
  }

  function randomHelper() {
    const configured = CONFIG.HELPERS
      .map((filename) => ({ filename, url: CONFIG.HELPER_DIRECTORY + filename }))
    const loaded = configured.filter((helper) => loadedImages.has(helper.url));
    const available = loaded.length ? loaded : configured;
    const helper = randomWithoutRepeat(available, state.lastHelper);
    state.lastHelper = helper;
    return helper;
  }

  function showGiftHelper(firstHelper) {
    const configured = CONFIG.HELPERS
      .map((filename) => ({ filename, url: CONFIG.HELPER_DIRECTORY + filename }));
    const remaining = configured.filter((helper) => helper.url !== firstHelper?.url);
    for (let index = remaining.length - 1; index > 0; index -= 1) {
      const swapIndex = Math.floor(Math.random() * (index + 1));
      [remaining[index], remaining[swapIndex]] = [remaining[swapIndex], remaining[index]];
    }
    const candidates = firstHelper ? [firstHelper, ...remaining] : remaining;

    const loadCandidate = (index, useOriginal = false) => {
      const candidate = candidates[index];
      if (!candidate) {
        cleanupHelperSplit();
        elements.helper.classList.remove("has-image");
        elements.helperImage.removeAttribute("src");
        return;
      }
      cleanupHelperSplit();
      state.currentHelper = candidate;
      elements.helper.classList.add("has-image");
      let src = candidate.url;
      if (!useOriginal) {
        try { src = processHelperSticker(candidate.url); }
        catch (error) {
          console.warn("Could not prepare a helper sticker; using its source image.", error);
        }
      }
      elements.helperImage.onerror = () => {
        if (!useOriginal) loadCandidate(index, true);
        else loadCandidate(index + 1, false);
      };
      elements.helperImage.src = src;
      elements.helperImage.alt = "น้องหมากับซานต้ากำลังเกาะการ์ดคำอวยพร";
      splitHelperImage();
    };
    loadCandidate(0);
  }

  function processHelperSticker(path) {
    if (helperStickerCache.has(path)) return helperStickerCache.get(path);
    const source = loadedImages.get(path);
    if (!source) return path;
    const maxDimension = 512;
    const scale = Math.min(1, maxDimension / Math.max(source.naturalWidth, source.naturalHeight));
    const canvas = document.createElement("canvas");
    canvas.width = Math.max(1, Math.round(source.naturalWidth * scale));
    canvas.height = Math.max(1, Math.round(source.naturalHeight * scale));
    const context = canvas.getContext("2d", { willReadFrequently: true });
    if (!context) return path;
    context.drawImage(source, 0, 0, canvas.width, canvas.height);
    const frame = context.getImageData(0, 0, canvas.width, canvas.height);
    const pixels = frame.data;
    const width = canvas.width;
    const height = canvas.height;
    const pixelCount = width * height;
    const isGreenBackground = (offset) => {
      const red = pixels[offset];
      const green = pixels[offset + 1];
      const blue = pixels[offset + 2];
      return green > 35 && green > red * 1.05 && green > blue * 1.05 &&
        green - Math.max(red, blue) > 8;
    };
    // The outer white panel/margin is bright (min channel ~241+), while the
    // grey drop-shadow outline around Santa's beard and the cream fur sit
    // below 240. Keeping the threshold at 240 stops the edge flood-fill from
    // leaking through that shadow outline and erasing beard/trim/fur.
    const isNearWhite = (offset) => {
      const red = pixels[offset];
      const green = pixels[offset + 1];
      const blue = pixels[offset + 2];
      return Math.min(red, green, blue) >= 240 &&
        Math.max(red, green, blue) - Math.min(red, green, blue) < 32;
    };

    const edgeVisited = new Uint8Array(pixelCount);
    const edgeQueue = new Int32Array(pixelCount);
    let read = 0;
    let write = 0;
    const enqueueBackgroundPixel = (index, matchesBackground, queue) => {
      if (edgeVisited[index]) return;
      edgeVisited[index] = 1;
      const offset = index * 4;
      if (!pixels[offset + 3] || !matchesBackground(offset)) return;
      pixels[offset + 3] = 0;
      queue[write] = index;
      write += 1;
    };
    for (let x = 0; x < width; x += 1) {
      enqueueBackgroundPixel(x, isGreenBackground, edgeQueue);
      enqueueBackgroundPixel((height - 1) * width + x, isGreenBackground, edgeQueue);
    }
    for (let y = 1; y < height - 1; y += 1) {
      enqueueBackgroundPixel(y * width, isGreenBackground, edgeQueue);
      enqueueBackgroundPixel(y * width + width - 1, isGreenBackground, edgeQueue);
    }

    const visitGreenNeighbor = (index) => {
      if (edgeVisited[index]) return;
      edgeVisited[index] = 1;
      const offset = index * 4;
      if (!pixels[offset + 3] || !isGreenBackground(offset)) return;
      pixels[offset + 3] = 0;
      edgeQueue[write] = index;
      write += 1;
    };
    while (read < write) {
      const index = edgeQueue[read];
      read += 1;
      const x = index % width;
      const y = Math.floor(index / width);
      if (x > 0) visitGreenNeighbor(index - 1);
      if (x < width - 1) visitGreenNeighbor(index + 1);
      if (y > 0) visitGreenNeighbor(index - width);
      if (y < height - 1) visitGreenNeighbor(index + width);
    }

    edgeVisited.fill(0);
    read = 0;
    write = 0;
    const enqueueWhiteEdge = (index) => {
      if (edgeVisited[index]) return;
      edgeVisited[index] = 1;
      const offset = index * 4;
      if (!pixels[offset + 3] || !isNearWhite(offset)) return;
      pixels[offset + 3] = 0;
      edgeQueue[write] = index;
      write += 1;
    };
    for (let x = 0; x < width; x += 1) {
      enqueueWhiteEdge(x);
      enqueueWhiteEdge((height - 1) * width + x);
    }
    for (let y = 1; y < height - 1; y += 1) {
      enqueueWhiteEdge(y * width);
      enqueueWhiteEdge(y * width + width - 1);
    }
    const visitWhiteEdge = (index) => {
      if (edgeVisited[index]) return;
      edgeVisited[index] = 1;
      const offset = index * 4;
      if (!pixels[offset + 3] || !isNearWhite(offset)) return;
      pixels[offset + 3] = 0;
      edgeQueue[write] = index;
      write += 1;
    };
    while (read < write) {
      const index = edgeQueue[read];
      read += 1;
      const x = index % width;
      const y = Math.floor(index / width);
      if (x > 0) visitWhiteEdge(index - 1);
      if (x < width - 1) visitWhiteEdge(index + 1);
      if (y > 0) visitWhiteEdge(index - width);
      if (y < height - 1) visitWhiteEdge(index + width);
    }

    const greenVisited = new Uint8Array(pixelCount);
    let greenRead = 0;
    let greenWrite = 0;
    const enqueueGreenBackground = (index) => {
      if (greenVisited[index]) return;
      greenVisited[index] = 1;
      const offset = index * 4;
      if (!pixels[offset + 3] || !isGreenBackground(offset)) return;
      pixels[offset + 3] = 0;
      edgeQueue[greenWrite] = index;
      greenWrite += 1;
    };
    for (let index = 0; index < pixelCount; index += 1) {
      if (!edgeVisited[index]) continue;
      const x = index % width;
      const y = Math.floor(index / width);
      if (x > 0) enqueueGreenBackground(index - 1);
      if (x < width - 1) enqueueGreenBackground(index + 1);
      if (y > 0) enqueueGreenBackground(index - width);
      if (y < height - 1) enqueueGreenBackground(index + width);
    }
    while (greenRead < greenWrite) {
      const index = edgeQueue[greenRead];
      greenRead += 1;
      const x = index % width;
      const y = Math.floor(index / width);
      if (x > 0) enqueueGreenBackground(index - 1);
      if (x < width - 1) enqueueGreenBackground(index + 1);
      if (y > 0) enqueueGreenBackground(index - width);
      if (y < height - 1) enqueueGreenBackground(index + width);
    }

    // Clear leftover green background pockets (the corridor between Santa and
    // the dog, plus green anti-alias fringe) that the edge flood-fill could
    // not reach once the characters touch and close the corridor off. A
    // remaining green component is removed when it touches already-cleared
    // transparent pixels, or when it is a large enclosed pocket (> 2000 px);
    // small green artwork enclosed by the characters (holly leaves, cat
    // eyes) has only opaque neighbours and stays well below that size.
    edgeVisited.fill(0);
    for (let start = 0; start < pixelCount; start += 1) {
      const startOffset = start * 4;
      if (edgeVisited[start] || pixels[startOffset + 3] < 16 || !isGreenBackground(startOffset)) continue;
      let componentRead = 0;
      let componentWrite = 0;
      let componentTouchesTransparent = false;
      edgeVisited[start] = 1;
      edgeQueue[componentWrite] = start;
      componentWrite += 1;
      const visitGreenPocket = (neighbor) => {
        const offset = neighbor * 4;
        if (pixels[offset + 3] < 16) {
          componentTouchesTransparent = true;
          return;
        }
        if (edgeVisited[neighbor] || !isGreenBackground(offset)) return;
        edgeVisited[neighbor] = 1;
        edgeQueue[componentWrite] = neighbor;
        componentWrite += 1;
      };
      while (componentRead < componentWrite) {
        const index = edgeQueue[componentRead];
        componentRead += 1;
        const x = index % width;
        const y = Math.floor(index / width);
        if (x > 0) visitGreenPocket(index - 1);
        else componentTouchesTransparent = true;
        if (x < width - 1) visitGreenPocket(index + 1);
        else componentTouchesTransparent = true;
        if (y > 0) visitGreenPocket(index - width);
        else componentTouchesTransparent = true;
        if (y < height - 1) visitGreenPocket(index + width);
        else componentTouchesTransparent = true;
      }
      if (componentTouchesTransparent || componentWrite > 2000) {
        for (let index = 0; index < componentWrite; index += 1) {
          pixels[edgeQueue[index] * 4 + 3] = 0;
        }
      }
    }

    edgeVisited.fill(0);
    for (let start = 0; start < pixelCount; start += 1) {
      const startOffset = start * 4;
      if (edgeVisited[start] || pixels[startOffset + 3] < 16 || !isNearWhite(startOffset)) continue;
      let componentRead = 0;
      let componentWrite = 0;
      let componentTouchesTransparent = false;
      edgeVisited[start] = 1;
      edgeQueue[componentWrite] = start;
      componentWrite += 1;
      const visitWhiteDetail = (neighbor) => {
        if (edgeVisited[neighbor]) return;
        edgeVisited[neighbor] = 1;
        const offset = neighbor * 4;
        if (pixels[offset + 3] < 16) {
          componentTouchesTransparent = true;
          return;
        }
        if (!isNearWhite(offset)) return;
        edgeQueue[componentWrite] = neighbor;
        componentWrite += 1;
      };
      while (componentRead < componentWrite) {
        const index = edgeQueue[componentRead];
        componentRead += 1;
        const x = index % width;
        const y = Math.floor(index / width);
        if (x > 0) visitWhiteDetail(index - 1);
        if (x < width - 1) visitWhiteDetail(index + 1);
        if (y > 0) visitWhiteDetail(index - width);
        if (y < height - 1) visitWhiteDetail(index + width);
      }
      // Only clear small white specks left in cleared background (snow dots).
      // Small white details enclosed by artwork (e.g. Santa's eyebrows on his
      // face) never touch transparent pixels, so they are preserved.
      if (componentWrite < 350 && componentTouchesTransparent) {
        for (let index = 0; index < componentWrite; index += 1) {
          pixels[edgeQueue[index] * 4 + 3] = 0;
        }
      }
    }

    // Remove tiny isolated specks left by anti-aliased snow dots and panel
    // edges (neither green- nor white-classified). Character artwork forms
    // one large connected component, so small details joined to it (pom-pom,
    // eyebrows, whiskers, collar snowflakes) are never isolated here.
    edgeVisited.fill(0);
    for (let start = 0; start < pixelCount; start += 1) {
      const startOffset = start * 4;
      if (edgeVisited[start] || pixels[startOffset + 3] < 16) continue;
      let componentRead = 0;
      let componentWrite = 0;
      edgeVisited[start] = 1;
      edgeQueue[componentWrite] = start;
      componentWrite += 1;
      const visitSpeck = (neighbor) => {
        if (edgeVisited[neighbor]) return;
        edgeVisited[neighbor] = 1;
        if (pixels[neighbor * 4 + 3] < 16) return;
        edgeQueue[componentWrite] = neighbor;
        componentWrite += 1;
      };
      while (componentRead < componentWrite) {
        const index = edgeQueue[componentRead];
        componentRead += 1;
        const x = index % width;
        const y = Math.floor(index / width);
        if (x > 0) visitSpeck(index - 1);
        if (x < width - 1) visitSpeck(index + 1);
        if (y > 0) visitSpeck(index - width);
        if (y < height - 1) visitSpeck(index + width);
      }
      if (componentWrite < 100) {
        for (let index = 0; index < componentWrite; index += 1) {
          pixels[edgeQueue[index] * 4 + 3] = 0;
        }
      }
    }

    // Remove leftover panel-border lines: the white panel in the source
    // art has a thin neutral-grey outline that survives the colour passes
    // as a long 1-2px rule floating beside the characters. A run is only
    // removed when it is long, neutral grey, and has transparent pixels on
    // BOTH sides (panel interior and background were both cleared there).
    // Artwork outlines (e.g. the grey shadow around Santa's beard) always
    // have opaque artwork on one side, so they are never touched.
    const isNeutralGrey = (offset) => {
      const min = Math.min(pixels[offset], pixels[offset + 1], pixels[offset + 2]);
      const max = Math.max(pixels[offset], pixels[offset + 1], pixels[offset + 2]);
      return min >= 120 && max - min <= 55;
    };
    const borderLinePixels = [];
    // A side counts as clear when transparency is reached within a few
    // pixels through only neutral-grey pixels, so a 2px-thick border rule
    // still qualifies while grey pixels backed by opaque artwork do not.
    const sideIsClear = (x, y, stepX, stepY) => {
      for (let step = 1; step <= 3; step += 1) {
        const nx = x + stepX * step;
        const ny = y + stepY * step;
        if (nx < 0 || ny < 0 || nx >= width || ny >= height) return true;
        const offset = (ny * width + nx) * 4;
        if (pixels[offset + 3] < 16) return true;
        if (!isNeutralGrey(offset)) return false;
      }
      return false;
    };
    // Pixels are judged individually inside a long run: a fringe pixel or
    // two where the line meets a character's silhouette must not save the
    // whole run, and artwork pixels backed by opaque interior on one side
    // still never qualify.
    const pixelIsBorderLine = (index) => {
      const x = index % width;
      const y = Math.floor(index / width);
      const horizontal = sideIsClear(x, y, 0, -1) && sideIsClear(x, y, 0, 1);
      const vertical = sideIsClear(x, y, -1, 0) && sideIsClear(x, y, 1, 0);
      return horizontal || vertical;
    };
    for (let y = 1; y < height - 1; y += 1) {
      let run = [];
      const flushRun = () => {
        if (run.length >= 50) run.forEach((index) => { if (pixelIsBorderLine(index)) borderLinePixels.push(index); });
        run = [];
      };
      for (let x = 1; x < width - 1; x += 1) {
        const index = y * width + x;
        const offset = index * 4;
        if (pixels[offset + 3] >= 16 && isNeutralGrey(offset)) run.push(index);
        else flushRun();
      }
      flushRun();
    }
    for (let x = 1; x < width - 1; x += 1) {
      let run = [];
      const flushRun = () => {
        if (run.length >= 50) run.forEach((index) => { if (pixelIsBorderLine(index)) borderLinePixels.push(index); });
        run = [];
      };
      for (let y = 1; y < height - 1; y += 1) {
        const index = y * width + x;
        const offset = index * 4;
        if (pixels[offset + 3] >= 16 && isNeutralGrey(offset)) run.push(index);
        else flushRun();
      }
      flushRun();
    }
    borderLinePixels.forEach((index) => { pixels[index * 4 + 3] = 0; });

    for (let y = 1; y < height - 1; y += 1) {
      for (let x = 1; x < width - 1; x += 1) {
        const index = y * width + x;
        const offset = index * 4;
        if (pixels[offset + 3] < 16) continue;
        const touchesTransparent = pixels[offset - 4 + 3] < 16 ||
          pixels[offset + 4 + 3] < 16 ||
          pixels[offset - width * 4 + 3] < 16 ||
          pixels[offset + width * 4 + 3] < 16;
        if (touchesTransparent) pixels[offset + 3] = Math.round(pixels[offset + 3] * .72);
      }
    }

    let minX = width;
    let minY = height;
    let maxX = -1;
    let maxY = -1;
    for (let y = 0; y < height; y += 1) {
      for (let x = 0; x < width; x += 1) {
        if (pixels[(y * width + x) * 4 + 3] < 16) continue;
        minX = Math.min(minX, x);
        minY = Math.min(minY, y);
        maxX = Math.max(maxX, x);
        maxY = Math.max(maxY, y);
      }
    }
    context.putImageData(frame, 0, 0);
    if (maxX < minX || maxY < minY) {
      helperStickerCache.set(path, path);
      return path;
    }
    const cropped = document.createElement("canvas");
    cropped.width = maxX - minX + 1;
    cropped.height = maxY - minY + 1;
    const croppedContext = cropped.getContext("2d");
    if (!croppedContext) return path;
    croppedContext.drawImage(canvas, minX, minY, cropped.width, cropped.height, 0, 0, cropped.width, cropped.height);
    const sticker = cropped.toDataURL("image/png");
    helperStickerCache.set(path, sticker);
    return sticker;
  }

  /* Pre-cut every helper sticker during idle time after the splash appears
     so tapping a gift never freezes on the pixel work in processHelperSticker.
     One sticker per idle callback keeps frames free; openGift() still falls
     back to processing synchronously if a sticker has not been warmed yet. */
  function warmHelperStickers() {
    const pending = CONFIG.HELPERS
      .map((name) => CONFIG.HELPER_DIRECTORY + name)
      .filter((path) => loadedImages.has(path) && !helperStickerCache.has(path));
    let index = 0;
    const schedule = () => {
      if (index >= pending.length) return;
      if (window.requestIdleCallback) window.requestIdleCallback(step, { timeout: 1500 });
      else window.setTimeout(step, 350);
    };
    const step = () => {
      try {
        processHelperSticker(pending[index]);
      } catch (error) {
        // Leave this sticker to the lazy path in openGift().
      }
      index += 1;
      schedule();
    };
    schedule();
  }

  function setCardContent(target, card) {
    target.replaceChildren();
    if (!card?.url || !loadedImages.has(card.url)) {
      delete target.dataset.cardKey;
      return false;
    }
    target.dataset.cardKey = "u:" + card.url;
    const image = document.createElement("img");
    image.src = card.url;
    image.alt = "Greeting card";
    image.draggable = false;
    image.onerror = () => {
      target.replaceChildren();
      delete target.dataset.cardKey;
      showToast("The greeting card could not be displayed. Please refresh and try again.");
    };
    target.append(image);
    return true;
  }
  function persistSelectedCard(card) {
    if (!card?.url || !loadedImages.has(card.url)) {
      state.selectedCard = null;
      try { window.localStorage.removeItem("selectedGreetingCard"); } catch (error) { /* Storage may be unavailable. */ }
      return;
    }
    const saved = { filename: card.filename, url: card.url, savedAt: Date.now() };
    state.selectedCard = saved;
    try { window.localStorage.setItem("selectedGreetingCard", JSON.stringify(saved)); } catch (error) { /* State remains available for this session. */ }
  }

  function readPersistedCard() {
    try {
      const raw = window.localStorage.getItem("selectedGreetingCard");
      if (!raw) return null;
      const parsed = JSON.parse(raw);
      const card = CONFIG.CARDS
        .map((filename) => ({ filename, url: CONFIG.CARD_DIRECTORY + filename }))
        .find((candidate) => candidate.url === parsed?.url && loadedImages.has(candidate.url));
      return card || null;
    } catch (error) {
      return null;
    }
  }

  function renderTrainCard() {
    const card = state.selectedCard || readPersistedCard();
    if (!card?.url || !loadedImages.has(card.url)) {
      elements.trainCard.hidden = true;
      elements.trainCard.replaceChildren();
      delete elements.trainCard.dataset.cardKey;
      return false;
    }
    state.selectedCard = card;
    if (elements.trainCard.dataset.cardKey !== "u:" + card.url) setCardContent(elements.trainCard, card);
    elements.trainCard.hidden = false;
    return true;
  }
  function cleanupHelperSplit() {
    const sticker = elements.helper;
    sticker.querySelectorAll(".helper-half").forEach((half) => half.remove());
    sticker.classList.remove("is-split");
    delete sticker.dataset.split;
    sticker.style.removeProperty("--helper-ratio");
  }

  /* Split the single diecut sticker into left/right halves (same image,
     clipped) so Santa and the cat can surface staggered by .12s instead
     of moving as one rigid piece. Rebuilt whenever a new helper loads. */
  function splitHelperImage() {
    const sticker = elements.helper;
    const src = elements.helperImage.src;
    if (!src) return;
    const existing = sticker.querySelector(".helper-half img");
    if (sticker.dataset.split === "1" && existing && existing.src === src) return;
    cleanupHelperSplit();
    const makeHalf = (side) => {
      // A div, not a span: .helper-sticker.has-image span hides the emoji
      // fallback text and would otherwise hide the halves too.
      const half = document.createElement("div");
      half.className = "helper-half half-" + side;
      half.setAttribute("aria-hidden", "true");
      const clone = document.createElement("img");
      clone.src = src;
      clone.alt = "";
      half.appendChild(clone);
      return half;
    };
    sticker.appendChild(makeHalf("left"));
    sticker.appendChild(makeHalf("right"));
    sticker.classList.add("is-split");
    sticker.dataset.split = "1";
    const applyHelperRatio = () => {
      if (elements.helperImage.naturalWidth) {
        sticker.style.setProperty("--helper-ratio", `${elements.helperImage.naturalWidth} / ${elements.helperImage.naturalHeight}`);
      }
    };
    applyHelperRatio();
    if (!elements.helperImage.naturalWidth) {
      elements.helperImage.addEventListener("load", applyHelperRatio, { once: true });
    }
  }

  /* Gift-open state machine: idle -> opening (lid/pop/pull) -> showing
     (showcase hold, waits for the user) -> expanding -> back to idle via
     cleanupExpandingWrapper. The hold has no timeout: it waits until the
     user taps the continue pill, the card/box, or presses Enter/Space.
     continueArmed flips true only once the pill has fully faded in, so
     the tap that opened the gift can never bleed through as a continue. */
  let openingPhase = "idle";
  let continueArmed = false;
  let showTimer = 0;
  let continueArmTimer = 0;
  let exitTimer = 0;
  let continueHideTimer = 0;
  let boxFadeTimer = 0;

  function showContinueButton() {
    const button = elements.continueButton;
    button.hidden = false;
    void button.offsetHeight;
    button.classList.add("is-visible");
  }

  function hideContinueButton(instant) {
    const button = elements.continueButton;
    button.classList.remove("is-visible");
    window.clearTimeout(continueHideTimer);
    if (instant) {
      button.hidden = true;
      return;
    }
    continueHideTimer = window.setTimeout(() => { button.hidden = true; }, 220);
  }

  function continueFromShow() {
    if (openingPhase !== "showing" || !continueArmed) return;
    // Lock first: any repeat tap/keypress from here on is ignored.
    openingPhase = "expanding";
    continueArmed = false;
    elements.openGift.classList.remove("card-on-display");
    hideContinueButton(false);
    stopCoins2(true);
    expandCardToScene3(state.currentGift);
  }

  /* Scene 2 coin rain: a fixed pool of gold/silver coins (same look as
     the Scene 3 celebration coins, but falling straight down with a
     gentle scaleX glint) built once and reused. CSS animations do the
     falling; JS only toggles the
     layer classes, caps the visible count by viewport + the existing FPS
     EMA (state.frameMsEma; below 45fps cuts the pool by 40%), and
     stops/fades the rain on continue. No per-frame loop of its own. */
  let coinPool2 = [];
  let coinRaining = false;
  let coinFpsTimer = 0;
  let coinStartTimer = 0;
  let coinStopTimer = 0;
  let coinPoolMobile = null;

  const coin2Number = (name, fallback) => {
    const value = parseFloat(getComputedStyle(document.documentElement).getPropertyValue(name));
    return Number.isFinite(value) ? value : fallback;
  };

  function sizeCoin2(coin, t, mobile) {
    const sizeMin = mobile ? 10 : 12;
    const sizeMax = mobile ? 20 : 26;
    const size = sizeMin + (sizeMax - sizeMin) * t;
    coin.style.width = `${size}px`;
    coin.style.height = `${size * 1.32}px`;
  }

  function buildCoinPool2() {
    if (coinPool2.length) return;
    const layer = elements.coinLayer2;
    const poolSize = Math.max(1, Math.round(coin2Number("--coin-max-desktop", 22)));
    const goldRatio = Math.min(1, Math.max(0, coin2Number("--coin-gold-ratio", 0.6)));
    const fallMin = coin2Number("--coin-fall-min", 3.2);
    const fallMax = Math.max(fallMin, coin2Number("--coin-fall-max", 5.5));
    coinPoolMobile = window.innerWidth <= 700;
    for (let index = 0; index < poolSize; index += 1) {
      const coin = document.createElement("span");
      coin.className = "coin2 " + (Math.random() < goldRatio ? "gold" : "silver");
      const t = Math.random(); // 0 = smallest / slowest / dimmest
      coin.dataset.t = String(t);
      sizeCoin2(coin, t, coinPoolMobile);
      const duration = fallMax + (fallMin - fallMax) * t;
      coin.style.setProperty("--fall-dur", `${duration}s`);
      const flipDur = 1.6 + Math.random() * .8;
      coin.style.setProperty("--flip-dur", `${flipDur}s`);
      coin.dataset.flipDelay = `${-Math.random() * flipDur}s`;
      const shineDur = 2 + Math.random() * 1.2;
      coin.style.setProperty("--shine-dur", `${shineDur}s`);
      coin.dataset.shineDelay = `${-Math.random() * shineDur}s`;
      layer.append(coin);
      coinPool2.push(coin);
    }
    laneAssign2();
  }

  /* Even lane distribution: the screen width is split into lanes dealt
     out shuffled (repeated to fill the pool), each coin jitters within
     its lane, and fall phases are offset per lane so coins travelling
     together never share a lane or neighboring lanes. Re-dealt when the
     viewport crosses the mobile/desktop breakpoint. */
  function laneAssign2() {
    const mobile = window.innerWidth <= 700;
    const laneCount = Math.max(1, Math.round(coin2Number(mobile ? "--coin-lanes-mobile" : "--coin-lanes-desktop", mobile ? 8 : 15)));
    const seq = [];
    while (seq.length < coinPool2.length) {
      const lanes = Array.from({ length: laneCount }, (_, i) => i).sort(() => Math.random() - .5);
      seq.push(...lanes);
    }
    coinPool2.forEach((coin, index) => {
      const lane = seq[index];
      const leftPct = ((lane + .1 + Math.random() * .8) / laneCount) * 100;
      coin.style.left = `${leftPct}%`;
      const t = parseFloat(coin.dataset.t || 0);
      const centerDim = 1 - .45 * Math.max(0, 1 - Math.abs(leftPct - 50) / 18);
      coin.style.setProperty("--coin-opacity", String((0.55 + 0.45 * t) * centerDim));
      const duration = parseFloat(coin.style.getPropertyValue("--fall-dur")) || 4.5;
      const releaseDelay = index === 0 ? 0 : Math.random() * 3.5;
      coin.style.animationDelay = `${releaseDelay}s, ${coin.dataset.flipDelay || "0s"}, ${coin.dataset.shineDelay || "0s"}`;
    });
  }

  function applyCoinCap2() {
    const mobile = window.innerWidth <= 700;
    if (coinPoolMobile !== mobile) {
      coinPoolMobile = mobile;
      coinPool2.forEach((coin) => sizeCoin2(coin, parseFloat(coin.dataset.t || 0), mobile));
      laneAssign2();
    }
    const base = mobile ? Math.round(coin2Number("--coin-max-mobile", 12)) : Math.round(coin2Number("--coin-max-desktop", 22));
    const fps = state.frameMsEma ? 1000 / state.frameMsEma : 60;
    const cap = Math.max(1, Math.round(base * (fps < 45 ? .6 : 1)));
    coinPool2.forEach((coin, index) => coin.classList.toggle("coin2-off", index >= cap));
  }

  function resetCoins2() {
    window.clearTimeout(coinStopTimer);
    elements.coinLayer2.classList.remove("is-raining", "is-fading", "is-paused");
  }

  function startCoins2() {
    if (reducedMotion.matches || coinRaining) return;
    buildCoinPool2();
    coinRaining = true;
    window.clearTimeout(coinStopTimer);
    const layer = elements.coinLayer2;
    layer.classList.remove("is-fading");
    layer.classList.add("is-raining");
    if (document.hidden) layer.classList.add("is-paused");
    applyCoinCap2();
    window.clearInterval(coinFpsTimer);
    coinFpsTimer = window.setInterval(applyCoinCap2, 1000);
  }

  function stopCoins2(fade) {
    window.clearTimeout(coinStartTimer);
    window.clearInterval(coinFpsTimer);
    coinFpsTimer = 0;
    if (!coinRaining) return;
    coinRaining = false;
    if (fade) {
      // Coins finish their current fall (iteration count drops to 1 in
      // CSS) while the whole layer fades out softly over .8s, inside the
      // Scene 2 crossfade — nothing carries over to the green scene.
      elements.coinLayer2.classList.add("is-fading");
      coinStopTimer = window.setTimeout(resetCoins2, 850);
    } else {
      resetCoins2();
    }
  }

  /* Move the single held card (#train-card) into the gift wrapper at its
     true final size (measured from its Scene 4 rect, synchronously with no
     paint in between), fill it once, and set the wrapper's in-box scale so
     the card paints exactly box-mouth wide while keeping the final card's
     proportions and content layout untouched. The wrapper's transform is
     the only thing that changes from here on; the card node returns home
     via restoreCardToScene4(). */
  function parkCardInBox() {
    const cardNode = elements.trainCard;
    const wrapper = elements.cardWrapper;
    setCardContent(cardNode, state.currentCard);
    cardNode.hidden = false;
    if (cardNode.parentElement !== elements.sceneFour) restoreCardToScene4();
    cardNode.style.width = "";
    cardNode.style.height = "";
    elements.sceneFour.classList.add("active");
    const finalRect = cardNode.getBoundingClientRect();
    elements.sceneFour.classList.remove("active");
    if (!finalRect.width) return;
    wrapper.appendChild(cardNode);
    cardNode.style.width = `${finalRect.width}px`;
    cardNode.style.height = `${finalRect.height}px`;
    wrapper.style.width = `${finalRect.width}px`;
    const windowRect = elements.revealedCardWindow.getBoundingClientRect();
    const windowWidth = windowRect.width;
    if (!windowWidth) return;
    const boxScale = windowWidth / finalRect.width;
    wrapper.style.setProperty("--card-box-scale", String(boxScale));
    // Showcase-hold layout: measured from --hold-card-height (resolved
    // through a probe so breakpoint tuning in CSS just works), shrunk
    // only if the sticker would clip the top edge or the continue pill
    // would leave the screen. The wrapper then grows box->hold scale
    // while the window mask grows/descends in sync (see wrapperRise /
    // windowGrow keyframes), landing the card centered at hold size.
    const probe = document.createElement("div");
    probe.style.cssText = "position:absolute;visibility:hidden;height:var(--hold-card-height);";
    elements.openGift.appendChild(probe);
    let holdHeight = probe.offsetHeight || Math.min(window.innerHeight * .68, 640);
    probe.remove();
    const giftRect = elements.openGift.getBoundingClientRect();
    let centerY = window.innerHeight / 2 + 24;
    const stickerPaintedH = elements.helper.offsetHeight * boxScale;
    let keep = 1;
    const stickerTopFor = (h, k) => centerY - h / 2 + 18 - stickerPaintedH * k;
    if (stickerTopFor(holdHeight, 1) < 24) {
      keep = .88;
      if (stickerTopFor(holdHeight, keep) < 24) holdHeight = Math.min(window.innerHeight * .64, holdHeight);
    }
    const buttonH = window.innerHeight <= 650 ? 42 : 62;
    const overflow = centerY + holdHeight / 2 + 20 + buttonH - (window.innerHeight - 10);
    if (overflow > 0) centerY -= overflow;
    const holdScale = holdHeight / finalRect.height;
    const cardBottomTarget = centerY + holdHeight / 2;
    const windowScaleEnd = holdScale / boxScale;
    wrapper.style.setProperty("--card-hold-scale", String(holdScale));
    // The windowGrow keyframes run on the window element, so they resolve
    // var(--card-hold-scale) there — it must be set on the window too.
    elements.revealedCardWindow.style.setProperty("--card-hold-scale", String(holdScale));
    wrapper.style.setProperty("--sticker-keep", String(keep));
    elements.revealedCardWindow.style.setProperty("--window-end-scale", String(windowScaleEnd));
    // The window grows about its top-center, so translate it by however
    // much lands the wrapper bottom (glued to the window bottom edge)
    // exactly on the target card bottom.
    elements.revealedCardWindow.style.setProperty("--window-end-ty", `${cardBottomTarget - (windowRect.top + windowRect.height * windowScaleEnd)}px`);
    // Wrapper stop where the card top just reaches the box mouth (the
    // characters have emerged, the card is about to be pulled).
    wrapper.style.setProperty("--rise-emerge-pct", `${(finalRect.height * boxScale / (wrapper.offsetHeight || 1)) * 100}%`);
    elements.continueButton.style.top = `${cardBottomTarget + 20 - giftRect.top}px`;
  }

  /* Return the single card node to its Scene 4 slot at its natural CSS
     size and clear the opening animation's inline sizing on the wrapper.
     Idempotent; safe to call from every cleanup path. */
  function restoreCardToScene4() {
    const cardNode = elements.trainCard;
    if (cardNode.parentElement !== elements.sceneFour) elements.sceneFour.appendChild(cardNode);
    cardNode.style.width = "";
    cardNode.style.height = "";
    const wrapper = elements.cardWrapper;
    wrapper.style.removeProperty("width");
    wrapper.style.animation = "";
    wrapper.style.transform = "";
    wrapper.style.removeProperty("--card-box-scale");
    wrapper.style.removeProperty("--card-hold-scale");
    wrapper.style.removeProperty("--rise-end-pct");
    wrapper.style.removeProperty("--rise-emerge-pct");
    wrapper.style.removeProperty("--sticker-keep");
    const win = elements.revealedCardWindow;
    win.style.cssText = "";
    win.style.removeProperty("--window-end-scale");
    win.style.removeProperty("--window-end-ty");
    win.style.removeProperty("--card-hold-scale");
  }

  function openGift() {
    if (!state.currentGift || elements.openGift.classList.contains("opened")) return;
    const openingGift = state.currentGift;
    state.currentCard = randomCard();
    if (!state.currentCard) {
      showToast("Greeting cards could not be loaded. Please refresh and try again.");
      return;
    }
    persistSelectedCard(state.currentCard);
    elements.helper.classList.remove("helper-fading");
    elements.helper.style.removeProperty("scale");
    const helper = randomHelper();
    showGiftHelper(helper);
    elements.openInstruction.hidden = true;
    // Parked after the helper image is set and the instruction pill is
    // hidden, so measured rects (gift center, window mouth) reflect the
    // settled gift position with the pill gone.
    parkCardInBox();
    elements.openGift.classList.add("opened");
    // The opening sequence itself is one CSS timeline (style.css
    // keyframes driven by the --open-* phase vars / --open-speed). JS
    // only flips state gates at the computed absolute times: characters
    // emerge (coins + bright hold background start), box fades away,
    // then the continue pill shows and arms. No timer
    // advances the scene past the hold — that still waits for the tap.
    // Reduced-motion users get near-instant animations and a shorter wait.
    openingPhase = "opening";
    continueArmed = false;
    const rootStyle = getComputedStyle(document.documentElement);
    const speedValue = parseFloat(rootStyle.getPropertyValue("--open-speed")) || 1;
    const tVar = (name, fallback) => {
      const value = parseFloat(rootStyle.getPropertyValue(name));
      return (Number.isFinite(value) ? value : fallback) / speedValue;
    };
    const pullStart = tVar("--open-pull-start", 4.6);
    const exitStart = tVar("--open-exit-start", 7.0);
    const showStart = exitStart + tVar("--open-exit", .6) + tVar("--open-btn-delay", .4);
    showTimer = window.setTimeout(() => {
      if (state.scene !== "two" || state.currentGift !== openingGift || openingPhase !== "opening") return;
      openingPhase = "showing";
      elements.openGift.classList.add("card-on-display");
      // Bake the mask window's grown transform into plain layout now
      // that the box/lid/light are gone: the indefinite hold then has no
      // scaled ancestor repainting every bob frame. Painted rects are
      // preserved exactly, so the continue FLIP measures the same rects.
      const win = elements.revealedCardWindow;
      const winRect = win.getBoundingClientRect();
      const giftNow = elements.openGift.getBoundingClientRect();
      const holdScaleNow = parseFloat(getComputedStyle(elements.cardWrapper).getPropertyValue("--card-hold-scale")) || 1;
      win.style.animation = "none";
      win.style.transform = "none";
      win.style.left = `${winRect.left - giftNow.left}px`;
      win.style.top = `${winRect.top - giftNow.top}px`;
      win.style.width = `${winRect.width}px`;
      win.style.height = `${winRect.height}px`;
      win.style.right = "auto";
      win.style.bottom = "auto";
      const wrapNow = elements.cardWrapper;
      wrapNow.style.animation = "none";
      wrapNow.style.setProperty("--wrap-scale", String(holdScaleNow));
      wrapNow.style.transform = `translate3d(-50%, 0, 0) scale(${holdScaleNow})`;
      const wrapStyle = getComputedStyle(wrapNow);
      const keep = parseFloat(wrapStyle.getPropertyValue("--sticker-keep")) || 1;
      const boxScale = parseFloat(wrapStyle.getPropertyValue("--card-box-scale")) || 1;
      const stickerBaseScale = window.matchMedia("(max-width: 768px)").matches ? 1 : boxScale;
      // Write a concrete number instead of relying on CSS calc division,
      // which older iOS Safari releases can reject during the hold.
      elements.helper.style.scale = String((stickerBaseScale / holdScaleNow) * keep);
      showContinueButton();
      continueArmTimer = window.setTimeout(() => { continueArmed = true; }, reducedMotion.matches ? 0 : Math.round(tVar("--open-btn-fade", .5) * 1000));
    }, reducedMotion.matches ? 900 : Math.round(showStart * 1000));
    exitTimer = window.setTimeout(() => {
      if (state.scene !== "two" || state.currentGift !== openingGift) return;
      // The helper stays on the card throughout the hold. Only release its
      // promotion after the reveal animation has settled; it fades on the
      // continue tap via .helper-fading in expandCardToScene3().
      elements.helper.style.willChange = "auto";
      elements.cardWrapper.style.willChange = "auto";
      elements.revealedCardWindow.style.willChange = "auto";
    }, reducedMotion.matches ? 600 : Math.round(exitStart * 1000));
    // Coins and the box fade share the card-pull start at 4.6s.
    boxFadeTimer = window.setTimeout(() => {
      if (state.scene !== "two" || state.currentGift !== openingGift) return;
      elements.openGift.classList.add("box-fading");
    }, reducedMotion.matches ? 0 : Math.round(pullStart * 1000));
    coinStartTimer = window.setTimeout(() => {
      if (state.scene !== "two" || state.currentGift !== openingGift) return;
      startCoins2();
    }, reducedMotion.matches ? 0 : Math.round(pullStart * 1000));
    scheduleFireworkVolley({ types: ["gold", "rose", "glitter"], count: 1 });
  }

  function showScene(name) {
    state.scene = name;
    const scenes = [
      ["one", elements.sceneOne],
      ["two", elements.sceneTwo],
      ["three", elements.sceneThree],
      ["four", elements.sceneFour]
    ];
    scenes.forEach(([sceneName, node]) => {
      const active = sceneName === name;
      node.classList.toggle("active", active);
      node.setAttribute("aria-hidden", String(!active));
    });
    const greenScene = name === "four";
    elements.backdrop.classList.toggle("is-green", greenScene);
    // Scenes 2-3 sit over the blurred lobby photo; Scene 1 shows it sharp.
    elements.backdrop.classList.toggle("is-blurred", name === "two" || name === "three");
    elements.app.classList.toggle("scene-is-green", greenScene);
    if (name !== "three") stopCoinRain();
    if (name === "four") {
      // The held card/notice sits center-screen, so make sure the banner is
      // in its pinned top-left state and can never cover them (in the normal
      // flow it pinned long before Scene 4 is reached).
      clearTimeout(state.bannerTimer);
      state.bannerPlaced = true;
      elements.banner.classList.add("pinned");
      renderTrainCard();
      updateCardPeeker();
    } else if (elements.cardPeeker) {
      hideCardPeeker();
    }
  }

  let peekerHideTimer = 0;
  function hideCardPeeker() {
    const peeker = elements.cardPeeker;
    if (!peeker) return;
    window.clearTimeout(peekerHideTimer);
    peeker.classList.remove("is-visible");
    peeker.classList.add("is-leaving");
    peekerHideTimer = window.setTimeout(() => {
      peeker.hidden = true;
      peeker.classList.remove("is-leaving");
    }, 220);
  }

  function updateCardPeeker() {
    const peeker = elements.cardPeeker;
    const card = elements.trainCard;
    if (!CONFIG.PEEKER_ENABLED || !peeker || state.scene !== "four" || !state.currentHelper) {
      if (peeker && !peeker.hidden) hideCardPeeker();
      return;
    }
    const sticker = helperStickerCache.get(state.currentHelper.url);
    if (!sticker) { peeker.hidden = true; console.warn("Peeker image unavailable:", state.currentHelper.url); return; }
    const cardRect = card.getBoundingClientRect();
    const sceneRect = elements.sceneFour.getBoundingClientRect();
    if (!cardRect.width || !sceneRect.width) { peeker.hidden = true; return; }
    if (peeker.src !== sticker) {
      peeker.onload = () => updateCardPeeker();
      peeker.src = sticker;
      if (!peeker.complete || !peeker.naturalWidth) return;
    }
    if (!peeker.naturalWidth) return;
    const cardLeft = cardRect.left - sceneRect.left;
    const cardTop = cardRect.top - sceneRect.top;
    const rootStyle = getComputedStyle(document.documentElement);
    const gap = parseFloat(rootStyle.getPropertyValue("--peek-gap")) || 8;
    const tuck = Math.max(.04, Math.min(.12, parseFloat(rootStyle.getPropertyValue("--peek-tuck")) || .04));
    const centerY = parseFloat(rootStyle.getPropertyValue("--peek-center-y")) || .12;
    const configuredWidth = parseFloat(rootStyle.getPropertyValue("--peek-width")) || 30;
    const collisionRects = [elements.banner, elements.audioControls, elements.trainCardActions]
      .filter((node) => node && !node.hidden && getComputedStyle(node).visibility !== "hidden")
      .map((node) => node.getBoundingClientRect())
      .filter((rect) => rect.width > 0 && rect.height > 0);
    // The RSP mark is part of the background artwork rather than a DOM node.
    collisionRects.push(new DOMRect(sceneRect.left + sceneRect.width * .445, sceneRect.top + sceneRect.height * .105, sceneRect.width * .11, sceneRect.height * .075));
    const rotatedBounds = (left, top, width, height, degrees) => {
      const radians = degrees * Math.PI / 180;
      const ox = width * .88;
      const oy = height * .92;
      const points = [[0, 0], [width, 0], [0, height], [width, height]].map(([x, y]) => {
        const dx = x - ox, dy = y - oy;
        return { x: left + ox + dx * Math.cos(radians) - dy * Math.sin(radians), y: top + oy + dx * Math.sin(radians) + dy * Math.cos(radians) };
      });
      const xs = points.map((point) => point.x), ys = points.map((point) => point.y);
      return { left: Math.min(...xs), right: Math.max(...xs), top: Math.min(...ys), bottom: Math.max(...ys) };
    };
    const isSafe = (left, top, width, height, degrees) => {
      const rect = rotatedBounds(left, top, width, height, degrees);
      if (rect.left < gap || rect.right > sceneRect.width - gap || rect.top < gap || rect.bottom > sceneRect.height - gap) return false;
      return collisionRects.every((obstacle) => rect.right + gap <= obstacle.left - sceneRect.left || rect.left - gap >= obstacle.right - sceneRect.left || rect.bottom + gap <= obstacle.top - sceneRect.top || rect.top - gap >= obstacle.bottom - sceneRect.top);
    };
    let width = Math.max(88, Math.min(200, cardRect.width * configuredWidth / 100));
    let height = width * (peeker.naturalWidth ? peeker.naturalHeight / peeker.naturalWidth : 1);
    let left = cardLeft - width * (1 - tuck);
    let top = cardTop + cardRect.height * centerY - height * .5;
    let mode = "side";
    if (!isSafe(left, top, width, height, -14)) {
      mode = "hidden";
      const smallestCorner = 56;
      const cornerStart = Math.max(smallestCorner, Math.min(width, cardRect.width * .22));
      for (let cornerWidth = cornerStart; cornerWidth >= smallestCorner; cornerWidth = Math.max(smallestCorner, cornerWidth - 4)) {
        const cornerHeight = cornerWidth * (peeker.naturalWidth ? peeker.naturalHeight / peeker.naturalWidth : 1);
        let cornerLeft = Math.max(gap, cardLeft - cornerWidth * .74);
        const cornerTop = cardTop - cornerHeight * .70;
        const rotated = rotatedBounds(cornerLeft, cornerTop, cornerWidth, cornerHeight, -10);
        if (rotated.left < gap) cornerLeft += gap - rotated.left;
        if (isSafe(cornerLeft, cornerTop, cornerWidth, cornerHeight, -10)) {
          width = cornerWidth;
          height = cornerHeight;
          left = cornerLeft;
          top = cornerTop;
          mode = "corner";
          break;
        }
        if (cornerWidth === smallestCorner) break;
      }
    }
    if (mode === "hidden") {
      // Compact screens can leave no full sticker-sized gap beside the card
      // because the title and controls occupy the edges. Keep the helper
      // attached to the card's upper-left edge instead of hiding it.
      width = Math.max(52, Math.min(76, cardRect.width * .18));
      height = width * (peeker.naturalHeight / peeker.naturalWidth);
      left = cardLeft + cardRect.width * .08;
      top = Math.max(gap, cardTop - height * .62);
      mode = "corner";
    }
    window.clearTimeout(peekerHideTimer);
    peeker.dataset.mode = mode;
    peeker.style.setProperty("--peeker-angle", mode === "side" ? `${parseFloat(rootStyle.getPropertyValue("--peek-rotate")) || -14}deg` : "-10deg");
    peeker.style.setProperty("--peeker-width", `${width}px`);
    peeker.style.setProperty("--peeker-left", `${left}px`);
    peeker.style.setProperty("--peeker-top", `${top}px`);
    peeker.hidden = false;
    peeker.classList.remove("is-leaving");
    peeker.classList.remove("is-visible");
    void peeker.offsetWidth;
    peeker.classList.add("is-visible");
  }

  function beginSceneOne() {
    cleanupExpandingWrapper(true);
    showScene("one");
    if (!state.bannerPlaced) {
      // One-time center -> top-left transform animation on first entry.
      // Later BACK navigation keeps the pinned banner still in place.
      state.bannerPlaced = true;
      elements.banner.classList.remove("pinned");
      clearTimeout(state.bannerTimer);
      state.bannerTimer = window.setTimeout(() => elements.banner.classList.add("pinned"), 2500);
    }
    renderGifts();
  }

  function cleanupExpandingWrapper(interrupted) {
    const wrapper = elements.cardWrapper;
    activeMobileFlip = null;
    if (mobileFlipPlaceholder) {
      mobileFlipPlaceholder.remove();
      mobileFlipPlaceholder = null;
    }
    elements.app.classList.remove("mobile-flip-preparing");
    elements.backdrop.classList.remove("mobile-flip-preparing");
    // Back to idle: cancel any pending continue-pill timers and hide it.
    openingPhase = "idle";
    continueArmed = false;
    window.clearTimeout(showTimer);
    window.clearTimeout(continueArmTimer);
    window.clearTimeout(exitTimer);
    window.clearTimeout(boxFadeTimer);
    elements.openGift.classList.remove("box-fading");
    elements.openGift.classList.remove("card-on-display");
    elements.helper.classList.remove("helper-fading");
    elements.helper.style.removeProperty("scale");
    hideContinueButton(true);
    elements.continueButton.style.top = "";
    elements.sceneTwo.classList.remove("hold-bg-on");
    stopCoins2(false);
    // The single card node always ends up back in its Scene 4 slot.
    restoreCardToScene4();
    if (!wrapper || !wrapper.classList.contains("is-expanding")) {
      elements.sceneTwo.classList.remove("fading-out");
      elements.sceneTwo.style.transition = "";
      elements.trainCard.style.visibility = "";
      if (interrupted) elements.sceneFour.classList.remove("entering");
      return;
    }
    wrapper.classList.remove("is-expanding");
    wrapper.style.cssText = "";
    elements.helper.classList.remove("helper-fading");
    elements.openGift.classList.remove("expanding");
    elements.revealedCardWindow.appendChild(wrapper);
    elements.sceneTwo.classList.remove("fading-out");
    elements.sceneTwo.style.transition = "";
    elements.trainCard.style.visibility = "";
    if (interrupted) {
      elements.sceneFour.classList.remove("entering", "active");
      elements.backdrop.classList.remove("is-green");
      elements.app.classList.remove("scene-is-green");
    }
  }

  /* One continuous hand-off (pull-up -> green-scene finale): the single
     card node has been riding inside the wrapper at its true final size,
     scaled down by --card-box-scale. The wrapper — lifted to fixed
     position at its current painted rect — now animates scale from that
     in-box scale to exactly 1 while translating so the card lands
     pixel-identical on its Scene 4 rect (1.5s, cubic-bezier(0.22, 1,
     0.36, 1), no overshoot). The box fades/sinks away, Scene 2 fades out
     over the green scene fading in, and the sticker rides the card's top
     edge fading out. At the end the same card node is returned to its
     Scene 4 slot (cleanupExpandingWrapper) at scale(1), so the swap is
     invisible and no card DOM is rebuilt. */
  function expandCardToScene3(openingGift) {
    if (window.matchMedia("(max-width: 768px)").matches && !reducedMotion.matches) {
      expandMobileCardToScene4(openingGift).catch((error) => {
        console.error("Mobile card hand-off failed.", error);
        cleanupExpandingWrapper(true);
        showScene("four");
      });
      return;
    }
    if (reducedMotion.matches) {
      elements.sceneTwo.style.transition = "opacity .3s ease";
      elements.sceneTwo.classList.add("fading-out");
      window.setTimeout(() => {
        if (state.scene !== "two" || state.currentGift !== openingGift) return;
        elements.sceneTwo.classList.remove("fading-out");
        elements.sceneTwo.style.transition = "";
        cleanupExpandingWrapper(true);
        showScene("four");
      }, 300);
      return;
    }
    const wrapper = elements.cardWrapper;
    const cardNode = elements.trainCard;
    const sourceWrapper = wrapper.getBoundingClientRect();
    const sourceCard = cardNode.getBoundingClientRect();
    const layoutWidth = wrapper.offsetWidth;
    const layoutHeight = wrapper.offsetHeight;
    // Measure the card's final Scene 4 rect synchronously: briefly park
    // the node in its slot at natural CSS size (no paint in between),
    // then put it back in the wrapper.
    elements.sceneFour.classList.add("active");
    elements.sceneFour.appendChild(cardNode);
    cardNode.style.width = "";
    cardNode.style.height = "";
    const target = cardNode.getBoundingClientRect();
    wrapper.appendChild(cardNode);
    cardNode.style.width = `${target.width}px`;
    cardNode.style.height = `${target.height}px`;
    elements.sceneFour.classList.remove("active");
    if (!target.width || !sourceCard.width || !layoutWidth) {
      cleanupExpandingWrapper(true);
      showScene("four");
      return;
    }
    const startScale = sourceWrapper.width / layoutWidth;
    // Freeze the registered scale var at the measured hold scale so the
    // sticker's counter-scale stays put while the wrapper is reparented
    // for the expansion (its rise animation no longer applies there).
    wrapper.style.setProperty("--wrap-scale", String(startScale));
    const cardOffsetX = (sourceCard.left - sourceWrapper.left) / startScale;
    const cardOffsetY = (sourceCard.top - sourceWrapper.top) / startScale;
    const deltaX = target.left - cardOffsetX - sourceWrapper.left;
    const deltaY = target.top - cardOffsetY - sourceWrapper.top;
    elements.openGift.classList.add("expanding");
    elements.sceneFour.classList.add("active", "entering");
    elements.backdrop.classList.add("is-green");
    elements.app.classList.add("scene-is-green");
    elements.sceneTwo.classList.add("fading-out");
    document.body.appendChild(wrapper);
    wrapper.classList.add("is-expanding");
    wrapper.style.left = `${sourceWrapper.left}px`;
    wrapper.style.top = `${sourceWrapper.top}px`;
    wrapper.style.width = `${layoutWidth}px`;
    wrapper.style.height = `${layoutHeight}px`;
    wrapper.style.transform = `scale(${startScale})`;
    void wrapper.offsetHeight;
    // Added after the reflow above: reparenting in the same task as the
    // class change would otherwise skip the helper's fade transition.
    elements.helper.classList.add("helper-fading");
    wrapper.style.transform = `translate3d(${deltaX}px, ${deltaY}px, 0) scale(1)`;
    const expandMs = Math.round((parseFloat(getComputedStyle(document.documentElement).getPropertyValue("--expand-duration")) || 1.5) * 1000);
    window.setTimeout(() => {
      if (state.scene !== "two" || state.currentGift !== openingGift) return;
      cleanupExpandingWrapper(false);
      showScene("four");
    }, expandMs + 30);
  }

  let mobileFlipPlaceholder = null;
  let activeMobileFlip = null;
  let lastMobileFlipMeasurement = null;

  function waitForAnimationFrames(count = 2) {
    return new Promise((resolve) => {
      const step = () => { if (--count <= 0) resolve(); else requestAnimationFrame(step); };
      requestAnimationFrame(step);
    });
  }

  async function expandMobileCardToScene4(openingGift) {
    const wrapper = elements.cardWrapper;
    const cardNode = elements.trainCard;
    const sourceWrapper = wrapper.getBoundingClientRect();
    const sourceCard = cardNode.getBoundingClientRect();
    const layoutWidth = wrapper.offsetWidth;
    const layoutHeight = wrapper.offsetHeight;
    if (!sourceWrapper.width || !sourceCard.width || !layoutWidth) throw new Error("The opening card has no measurable starting bounds.");
    const startScale = sourceWrapper.width / layoutWidth;

    // Pin the live card at its current painted position before revealing the
    // final mobile layout underneath it; this prevents the source from moving.
    document.body.appendChild(wrapper);
    wrapper.classList.add("is-expanding");
    wrapper.style.left = `${sourceWrapper.left}px`;
    wrapper.style.top = `${sourceWrapper.top}px`;
    wrapper.style.width = `${layoutWidth}px`;
    wrapper.style.height = `${layoutHeight}px`;
    wrapper.style.transform = `scale(${startScale})`;
    wrapper.style.setProperty("--wrap-scale", String(startScale));
    void wrapper.offsetHeight;

    elements.sceneFour.classList.add("active", "entering");
    elements.app.classList.add("scene-is-green", "mobile-flip-preparing");
    elements.backdrop.classList.add("is-green", "mobile-flip-preparing");
    elements.sceneTwo.classList.add("fading-out");

    // Wait for CSS fonts and the already-preloaded background art before the
    // mobile flow layout is measured. The green scene uses stable 100svh.
    await document.fonts.ready;
    const logoImage = loadedImages.get(CONFIG.GREEN_BACKGROUND);
    if (logoImage?.decode) await logoImage.decode().catch(() => {});
    await waitForAnimationFrames(2);
    if (state.scene !== "two" || state.currentGift !== openingGift) return;

    elements.sceneFour.appendChild(cardNode);
    cardNode.style.width = "";
    cardNode.style.height = "";
    const target = cardNode.getBoundingClientRect();
    if (!target.width || !target.height) throw new Error("The final mobile card slot has no measurable bounds.");
    mobileFlipPlaceholder = document.createElement("div");
    mobileFlipPlaceholder.className = "train-card mobile-flip-placeholder";
    mobileFlipPlaceholder.setAttribute("aria-hidden", "true");
    mobileFlipPlaceholder.style.width = `${target.width}px`;
    mobileFlipPlaceholder.style.height = `${target.height}px`;
    elements.sceneFour.appendChild(mobileFlipPlaceholder);
    wrapper.appendChild(cardNode);
    cardNode.style.width = `${target.width}px`;
    cardNode.style.height = `${target.height}px`;
    const endCardOffsetX = cardNode.offsetLeft;
    const endCardOffsetY = cardNode.offsetTop;
    const pinnedLeft = sourceCard.left - endCardOffsetX * startScale;
    const pinnedTop = sourceCard.top - endCardOffsetY * startScale;
    wrapper.style.left = `${pinnedLeft}px`;
    wrapper.style.top = `${pinnedTop}px`;
    elements.openGift.classList.add("expanding");

    const durationMs = (parseFloat(getComputedStyle(document.documentElement).getPropertyValue("--expand-duration")) || 1.5) * 1000;
    const startedAt = performance.now();
    const end = {
      wrapper,
      placeholder: mobileFlipPlaceholder,
      sourceLeft: pinnedLeft,
      sourceTop: pinnedTop,
      cardOffsetX: endCardOffsetX,
      cardOffsetY: endCardOffsetY,
      startScale,
      startedAt,
      endAt: startedAt + durationMs,
      frames: debugCaptureEnabled() ? [] : null,
      lastFrameAt: 0,
      target: { left: target.left, top: target.top, width: target.width, height: target.height }
    };
    activeMobileFlip = end;
    lastMobileFlipMeasurement = { start: rectData(sourceCard), target: end.target };
    elements.app.classList.remove("mobile-flip-preparing");
    elements.backdrop.classList.remove("mobile-flip-preparing");
    elements.helper.classList.add("helper-fading");
    await waitForAnimationFrames(1);
    if (state.scene !== "two" || state.currentGift !== openingGift) return;
    retargetMobileFlip(end, true);
    if (end.frames) sampleMobileFlipFrames(end);

    await new Promise((resolve) => {
      const duration = Math.max(0, end.endAt - performance.now());
      const timer = window.setTimeout(done, duration + 80);
      function done(event) {
        if (event && (event.target !== wrapper || event.propertyName !== "transform")) return;
        clearTimeout(timer);
        wrapper.removeEventListener("transitionend", done);
        resolve();
      }
      wrapper.addEventListener("transitionend", done);
    });
    activeMobileFlip = null;
    if (end.frames) {
      const finalDuringFlight = cardNode.getBoundingClientRect();
      end.frames.push({ t: Math.round(performance.now() - end.startedAt), y: finalDuringFlight.top });
    }
    if (state.scene !== "two" || state.currentGift !== openingGift) return;
    const expected = mobileFlipPlaceholder.getBoundingClientRect();
    cleanupExpandingWrapper(false);
    showScene("four");
    const actual = cardNode.getBoundingClientRect();
    const dx = Math.abs(actual.left - expected.left);
    const dy = Math.abs(actual.top - expected.top);
    const frameYs = (end.frames || []).map((frame) => frame.y);
    const direction = frameYs.length > 1 ? Math.sign(frameYs.at(-1) - frameYs[0]) : 0;
    const monotonic = frameYs.every((y, index) => index === 0 || (y - frameYs[index - 1]) * direction >= -0.75);
    if (debugCaptureEnabled()) {
      console.info("[mobile FLIP] target rect", rectData(expected), "actual rect", rectData(actual), "delta px", { x: dx, y: dy });
      if (dx > 1 || dy > 1) console.warn("[mobile FLIP] final card differs from measured target by more than 1px.", { dx, dy });
      if (!monotonic) console.warn("[mobile FLIP] sampled card Y positions were not monotonic.", frameYs);
    }
    lastMobileFlipMeasurement = { ...lastMobileFlipMeasurement, actual: rectData(actual), delta: { x: dx, y: dy }, frames: end.frames, monotonic };
    updateFlipDebugPanel();
  }

  function retargetMobileFlip(flip, first = false) {
    if (!flip?.placeholder?.isConnected) return;
    const target = flip.placeholder.getBoundingClientRect();
    flip.target = { left: target.left, top: target.top, width: target.width, height: target.height };
    const deltaX = target.left - flip.cardOffsetX - flip.sourceLeft;
    const deltaY = target.top - flip.cardOffsetY - flip.sourceTop;
    if (!first) flip.wrapper.style.transitionDuration = `${Math.max(80, flip.endAt - performance.now())}ms`;
    flip.wrapper.style.transform = `translate3d(${deltaX}px, ${deltaY}px, 0) scale(1)`;
    if (debugCaptureEnabled()) console.info("[mobile FLIP] measured target", { ...flip.target });
  }

  function sampleMobileFlipFrames(flip) {
    const sample = (time) => {
      if (activeMobileFlip !== flip || !flip.frames) return;
      if (time - flip.lastFrameAt >= 1000 / 30) {
        const card = flip.wrapper.querySelector(".train-card");
        if (card) flip.frames.push({ t: Math.round(time - flip.startedAt), y: card.getBoundingClientRect().top });
        flip.lastFrameAt = time;
      }
      requestAnimationFrame(sample);
    };
    requestAnimationFrame(sample);
  }

  function rectData(rect) {
    return { left: rect.left, top: rect.top, right: rect.right, bottom: rect.bottom, width: rect.width, height: rect.height };
  }

  function updateFlipDebugPanel() {
    if (!debugCaptureEnabled() || !lastMobileFlipMeasurement) return;
    let panel = document.getElementById("mobile-flip-debug");
    if (!panel) {
      panel = document.createElement("pre"); panel.id = "mobile-flip-debug";
      panel.style.cssText = "position:fixed;z-index:999;left:6px;bottom:6px;max-width:48vw;max-height:22vh;overflow:auto;margin:0;padding:6px;background:rgba(0,0,0,.82);color:#fff;font:10px/1.3 monospace;pointer-events:none";
      document.body.append(panel);
    }
    panel.textContent = JSON.stringify(lastMobileFlipMeasurement);
  }

  if (window.visualViewport) {
    window.visualViewport.addEventListener("resize", () => {
      if (activeMobileFlip) retargetMobileFlip(activeMobileFlip);
    }, { passive: true });
  }

  function openCardScene() {
    if (!state.currentCard) return;
    setCardContent(elements.cardDisplay, state.currentCard);
    elements.sceneThree.classList.add("active");
    showScene("three");
    launchCardCelebration();
  }

  function showToast(message) {
    elements.toast.textContent = message;
    elements.toast.classList.add("visible");
    clearTimeout(state.toastTimer);
    state.toastTimer = window.setTimeout(() => elements.toast.classList.remove("visible"), 2600);
  }

  function roundedRect(ctx, x, y, width, height, radius, color) {
    ctx.fillStyle = color;
    ctx.beginPath();
    ctx.moveTo(x + radius, y);
    ctx.lineTo(x + width - radius, y);
    ctx.quadraticCurveTo(x + width, y, x + width, y + radius);
    ctx.lineTo(x + width, y + height - radius);
    ctx.quadraticCurveTo(x + width, y + height, x + width - radius, y + height);
    ctx.lineTo(x + radius, y + height);
    ctx.quadraticCurveTo(x, y + height, x, y + height - radius);
    ctx.lineTo(x, y + radius);
    ctx.quadraticCurveTo(x, y, x + radius, y);
    ctx.fill();
  }

  async function saveCard() {
    const card = state.currentCard;
    const image = card?.url ? loadedImages.get(card.url) : null;
    if (!image || !image.naturalWidth || !image.naturalHeight) throw new Error("The selected greeting card is unavailable.");
    const canvas = document.createElement("canvas");
    canvas.width = image.naturalWidth;
    canvas.height = image.naturalHeight;
    const context = canvas.getContext("2d");
    if (!context) throw new Error("Canvas is unavailable for exporting the selected card.");
    context.drawImage(image, 0, 0);
    await deliverPngCanvas(canvas, "christmas-scene-2027.png");
  }

  function canvasToPngBlob(canvas) {
    return new Promise((resolve, reject) => {
      if (typeof canvas.toBlob !== "function") {
        reject(new Error("PNG export is unavailable in this browser."));
        return;
      }
      canvas.toBlob((blob) => blob ? resolve(blob) : reject(new Error("PNG export returned an empty image.")), "image/png");
    });
  }

  function isIOSDevice() {
    return /iPad|iPhone|iPod/.test(navigator.userAgent) ||
      (navigator.platform === "MacIntel" && navigator.maxTouchPoints > 1);
  }

  let previewObjectUrl = "";
  function showImageSavePreview(blob) {
    if (previewObjectUrl) URL.revokeObjectURL(previewObjectUrl);
    previewObjectUrl = URL.createObjectURL(blob);
    elements.imageSavePreviewImage.src = previewObjectUrl;
    elements.imageSavePreview.hidden = false;
    elements.imageSavePreviewClose.focus({ preventScroll: true });
  }

  function closeImageSavePreview() {
    elements.imageSavePreview.hidden = true;
    elements.imageSavePreviewImage.removeAttribute("src");
    if (previewObjectUrl) URL.revokeObjectURL(previewObjectUrl);
    previewObjectUrl = "";
    elements.save.focus({ preventScroll: true });
  }

  async function deliverPngCanvas(canvas, filename) {
    const blob = await canvasToPngBlob(canvas);
    if (isIOSDevice()) {
      let file = null;
      try { file = new File([blob], filename, { type: "image/png" }); } catch (error) { /* Preview fallback below. */ }
      const shareData = file ? { files: [file], title: filename } : null;
      let canShareFile = Boolean(shareData && typeof navigator.share === "function");
      if (canShareFile && typeof navigator.canShare === "function") {
        try { canShareFile = navigator.canShare(shareData); } catch (error) { canShareFile = false; }
      }
      if (canShareFile) {
        try {
          await navigator.share(shareData);
          return;
        } catch (error) {
          // Cancellation and unavailable in-app share handlers use preview.
        }
      }
      showImageSavePreview(blob);
      return;
    }
    const objectUrl = URL.createObjectURL(blob);
    const link = document.createElement("a");
    link.href = objectUrl;
    link.download = filename;
    link.rel = "noopener";
    document.body.append(link);
    link.click();
    link.remove();
    window.setTimeout(() => URL.revokeObjectURL(objectUrl), 60000);
  }
  function drawImageCover(ctx, image, x, y, width, height) {
    const scale = Math.max(width / image.naturalWidth, height / image.naturalHeight);
    const drawnWidth = image.naturalWidth * scale;
    const drawnHeight = image.naturalHeight * scale;
    ctx.drawImage(image, x + (width - drawnWidth) / 2, y + (height - drawnHeight) / 2, drawnWidth, drawnHeight);
  }

  async function drawBannerSnow(ctx, x, y, width) {
    const svg = document.querySelector(".banner-snow");
    if (!svg) return;
    const clone = svg.cloneNode(true);
    clone.setAttribute("xmlns", "http://www.w3.org/2000/svg");
    clone.setAttribute("width", "300");
    clone.setAttribute("height", "30");
    clone.setAttribute("style", "filter: drop-shadow(0 2px 2px rgba(110, 135, 165, 0.35))");
    const snowStops = clone.querySelectorAll("stop");
    if (snowStops[0]) snowStops[0].setAttribute("stop-color", "#ffffff");
    if (snowStops[1]) snowStops[1].setAttribute("stop-color", "#cfe0f2");
    clone.querySelectorAll(".snow-spark").forEach((spark) => spark.removeAttribute("style"));
    const xml = new XMLSerializer().serializeToString(clone);
    const url = URL.createObjectURL(new Blob([xml], { type: "image/svg+xml;charset=utf-8" }));
    try {
      const image = new Image();
      await new Promise((resolve, reject) => {
        image.onload = resolve;
        image.onerror = reject;
        image.src = url;
      });
      ctx.drawImage(image, x - 2, y - 7, width + 4, 16);
    } finally {
      window.setTimeout(() => URL.revokeObjectURL(url), 1000);
    }
  }

  /* Gold plaque matching the live banner, but drawn fully opaque and
     saturated for the export (the live --banner-bg-alpha translucency
     washes out over the green scene): rich champagne-gold fill, dark-
     gold outer frame, cream inner line, deep burgundy English and
     deep-brown Thai, snow SVG along the top edge. Sized at the pinned
     Scene 4 proportions (~420px wide on the 1920x1080 capture). */
  async function drawCaptureBanner(ctx) {
    const english = "Merry Christmas & Happy New Year";
    const thai = "อุทยานวิทยาศาสตร์ภูมิภาค ภาคใต้";
    const engStyle = getComputedStyle(document.querySelector(".banner-english"));
    const thaiStyle = getComputedStyle(document.querySelector(".banner-thai"));
    const designScale = .52;
    const englishSize = Math.max(16, parseFloat(engStyle.fontSize) * designScale);
    const thaiSize = Math.max(11, parseFloat(thaiStyle.fontSize) * designScale * 1.1);
    ctx.save();
    ctx.globalAlpha = 1;
    ctx.font = `900 ${englishSize}px "Playfair Display", Georgia, serif`;
    const englishWidth = ctx.measureText(english).width;
    ctx.font = `800 ${thaiSize}px "LINE Seed Sans TH", sans-serif`;
    const thaiWidth = ctx.measureText(thai).width;
    const padX = 18;
    const padY = 6;
    const x = 28;
    const y = 28;
    const width = Math.ceil(Math.max(englishWidth, thaiWidth)) + padX * 2;
    const englishLH = englishSize * 1.08;
    const thaiLH = thaiSize * 1.4;
    const height = padY * 2 + englishLH + 5 + 1 + thaiLH;
    const goldGradient = ctx.createLinearGradient(x, y, x + width, y + height);
    goldGradient.addColorStop(0, "#f3cf63");
    goldGradient.addColorStop(.35, "#e2a933");
    goldGradient.addColorStop(.65, "#f0c14f");
    goldGradient.addColorStop(1, "#d99a22");
    roundedRect(ctx, x, y, width, height, 5, goldGradient);
    const borderGradient = ctx.createLinearGradient(x, y, x + width, y + height);
    borderGradient.addColorStop(0, "#b8862b");
    borderGradient.addColorStop(.5, "#d9a441");
    borderGradient.addColorStop(1, "#8f6418");
    ctx.strokeStyle = borderGradient;
    ctx.lineWidth = 3;
    ctx.stroke();
    ctx.strokeStyle = "#fff1c1";
    ctx.lineWidth = 1;
    ctx.beginPath();
    if (ctx.roundRect) ctx.roundRect(x + 6, y + 6, width - 12, height - 12, 3);
    else ctx.rect(x + 6, y + 6, width - 12, height - 12);
    ctx.stroke();
    await drawBannerSnow(ctx, x, y, width);
    // Thin gold divider between the two lines, fading at both ends.
    const dividerY = y + padY + englishLH + 2;
    const dividerGradient = ctx.createLinearGradient(x, 0, x + width, 0);
    dividerGradient.addColorStop(0, "rgba(143, 100, 24, 0)");
    dividerGradient.addColorStop(.18, "rgba(143, 100, 24, 0.9)");
    dividerGradient.addColorStop(.82, "rgba(143, 100, 24, 0.9)");
    dividerGradient.addColorStop(1, "rgba(143, 100, 24, 0)");
    ctx.fillStyle = dividerGradient;
    ctx.fillRect(x + width * .09, dividerY, width * .82, 1.5);
    ctx.textAlign = "center";
    ctx.textBaseline = "middle";
    ctx.font = `900 ${englishSize}px "Playfair Display", Georgia, serif`;
    ctx.fillStyle = "#7a0f1c";
    ctx.shadowColor = "rgba(255, 255, 255, 0.6)";
    ctx.shadowBlur = 0;
    ctx.shadowOffsetY = 1;
    ctx.fillText(english, x + width / 2, y + padY + englishLH / 2);
    ctx.font = `800 ${thaiSize}px "LINE Seed Sans TH", sans-serif`;
    ctx.fillStyle = "#3a2204";
    ctx.shadowColor = "rgba(255, 255, 255, 0.5)";
    ctx.fillText(thai, x + width / 2, dividerY + 5 + thaiLH / 2);
    ctx.shadowColor = "rgba(0, 0, 0, 0)";
    ctx.shadowOffsetY = 0;
    ctx.fillStyle = "#8f6418";
    ctx.font = "11px Kanit, sans-serif";
    [[x + 10, y + 10], [x + width - 10, y + 10], [x + 10, y + height - 10], [x + width - 10, y + height - 10]]
      .forEach(([cornerX, cornerY]) => ctx.fillText("❄", cornerX, cornerY));
    ctx.restore();
  }

  /* The track the parked train stands on, drawn to match the live
     .train-track band (4.7% from the bottom, 5.5% tall) so the wheels in
     the capture rest on the top rail instead of floating over the snow. */
  function drawCaptureTrack(ctx) {
    const trackHeight = 1080 * 0.055;
    const trackY = 1080 - 1080 * 0.047 - trackHeight;
    ctx.save();
    const gradient = ctx.createLinearGradient(0, trackY, 0, trackY + trackHeight);
    gradient.addColorStop(0, "rgba(63, 53, 35, .8)");
    gradient.addColorStop(.38, "rgba(92, 62, 31, .85)");
    gradient.addColorStop(.41, "rgba(196, 216, 218, .35)");
    gradient.addColorStop(.47, "rgba(230, 243, 243, .85)");
    gradient.addColorStop(.52, "rgba(68, 51, 32, .8)");
    gradient.addColorStop(.58, "rgba(174, 209, 213, .55)");
    gradient.addColorStop(1, "rgba(174, 209, 213, 0)");
    ctx.fillStyle = gradient;
    ctx.fillRect(0, trackY, 1920, trackHeight);
    ctx.beginPath();
    ctx.rect(0, trackY, 1920, trackHeight);
    ctx.clip();
    ctx.globalAlpha = .76;
    ctx.fillStyle = "#4b331f";
    for (let x = 0; x < 1920; x += 46) ctx.fillRect(x, trackY, 11, trackHeight);
    ctx.globalAlpha = 1;
    [0.22, 0.56].forEach((fraction) => {
      const railY = trackY + trackHeight * fraction;
      const railGradient = ctx.createLinearGradient(0, railY, 0, railY + 4);
      railGradient.addColorStop(0, "#f8f6dd");
      railGradient.addColorStop(.5, "#858b7c");
      railGradient.addColorStop(1, "#ffffff");
      ctx.fillStyle = railGradient;
      ctx.fillRect(0, railY, 1920, 4);
    });
    ctx.restore();
  }

  async function drawTrainForCapture(ctx) {
    const svg = document.querySelector(".train-svg");
    if (!svg) return;
    const clone = svg.cloneNode(true);
    clone.setAttribute("xmlns", "http://www.w3.org/2000/svg");
    clone.setAttribute("width", "1110");
    clone.setAttribute("height", "250");
    clone.setAttribute("style", "overflow:visible");
    // Standalone SVG images do not see the page stylesheet, so give the
    // wheels (styled via .wheel) their fills inline.
    clone.querySelectorAll(".wheel").forEach((wheel) => {
      wheel.setAttribute("fill", "#343c40");
      wheel.setAttribute("stroke", "#9ca8a7");
      wheel.setAttribute("stroke-width", "6");
    });
    const xml = new XMLSerializer().serializeToString(clone);
    const url = URL.createObjectURL(new Blob([xml], { type: "image/svg+xml;charset=utf-8" }));
    try {
      const image = new Image();
      await new Promise((resolve, reject) => {
        image.onload = resolve;
        image.onerror = reject;
        image.src = url;
      });
      const trainWidth = 1200;
      const trainHeight = trainWidth * 250 / 1110;
      const wheelInset = (250 - 230) / 250 * trainHeight;
      const railTopY = 1080 * (1 - 0.0899);
      ctx.drawImage(image, (1920 - trainWidth) / 2, railTopY + wheelInset - trainHeight, trainWidth, trainHeight);
    } finally {
      window.setTimeout(() => URL.revokeObjectURL(url), 1000);
    }
  }

  /* Full-scene souvenir capture for Scene 4: renders the whole green scene
     (background artwork, banner, held card, train) onto a 1920x1080 canvas
     and downloads it as a postcard. The train is centered in the capture
     only (drawTrainForCapture clones the SVG) — the live train keeps
     running its loop uninterrupted. UI buttons are hidden via the
     .scene-capturing class while rendering and restored afterwards. */
  async function saveScene4Capture() {
    const filename = "christmas-scene-2027.png";
    elements.app.classList.add("scene-capturing");
    try {
      await document.fonts.ready;
      if (!document.querySelector('link[data-line-seed-800]')) {
        await new Promise((resolve) => {
          const link = document.createElement("link");
          link.rel = "stylesheet";
          link.dataset.lineSeed800 = "";
          link.href = "https://cdn.jsdelivr.net/fontsource/css/line-seed-sans-th@5.2.1/800.css";
          link.onload = resolve;
          link.onerror = resolve;
          document.head.appendChild(link);
        });
      }
      await Promise.all([
        document.fonts.load('900 24px "Playfair Display"'),
        document.fonts.load('800 14px "LINE Seed Sans TH"')
      ]).catch(() => {});
      const canvas = document.createElement("canvas");
      canvas.width = 1920;
      canvas.height = 1080;
      const ctx = canvas.getContext("2d");
      if (!ctx) throw new Error("Canvas is unavailable for capturing Scene 4.");

      const background = loadedImages.get(CONFIG.GREEN_BACKGROUND);
      if (background) {
        drawImageCover(ctx, background, 0, 0, 1920, 1080);
      } else {
        const gradient = ctx.createLinearGradient(0, 0, 0, 1080);
        gradient.addColorStop(0, "#148344");
        gradient.addColorStop(1, "#06472f");
        ctx.fillStyle = gradient;
        ctx.fillRect(0, 0, 1920, 1080);
      }

      const card = state.selectedCard || readPersistedCard() || state.currentCard;
      let cardSource;
      if (card && card.url && loadedImages.has(card.url)) {
        const image = loadedImages.get(card.url);
        cardSource = document.createElement("canvas");
        cardSource.width = image.naturalWidth;
        cardSource.height = image.naturalHeight;
        cardSource.getContext("2d").drawImage(image, 0, 0);
      } else {
        throw new Error("The selected greeting card is unavailable for export.");
      }
      // 560px card (up from 480px): centered at x=960, top edge at y=152
      // (clear of the RSP mark and banner) and bottom edge at y=712 (clear
      // of the centered train below, whose top is at ~734px).
      const cardSize = 560;
      const cardX = (1920 - cardSize) / 2;
      const cardY = 1080 * 0.40 - cardSize / 2;
      if (CONFIG.PEEKER_ENABLED && CONFIG.PEEKER_IN_SAVED_IMAGE && state.currentHelper && !elements.cardPeeker.hidden && elements.cardPeeker.dataset.mode !== "hidden") {
        const peeker = elements.cardPeeker;
        const sticker = helperStickerCache.get(state.currentHelper.url);
        if (peeker && sticker) {
          try {
            if (peeker.src !== sticker) peeker.src = sticker;
            if (typeof peeker.decode === "function") await peeker.decode();
            if (peeker.naturalWidth > 0 && peeker.naturalHeight > 0) {
              const cardRect = elements.trainCard.getBoundingClientRect();
              const sceneRect = elements.sceneFour.getBoundingClientRect();
              const liveLeft = parseFloat(peeker.style.getPropertyValue("--peeker-left"));
              const liveTop = parseFloat(peeker.style.getPropertyValue("--peeker-top"));
              const liveWidth = parseFloat(peeker.style.getPropertyValue("--peeker-width"));
              if (cardRect.width > 0 && Number.isFinite(liveLeft) && Number.isFinite(liveTop) && liveWidth > 0) {
                const x = cardX + (liveLeft - (cardRect.left - sceneRect.left)) / cardRect.width * cardSize;
                const y = cardY + (liveTop - (cardRect.top - sceneRect.top)) / cardRect.height * cardSize;
                const width = liveWidth / cardRect.width * cardSize;
                const height = width * peeker.naturalHeight / peeker.naturalWidth;
                const originX = width * .88;
                const originY = height * .92;
                ctx.save();
                ctx.translate(x + originX, y + originY);
                ctx.rotate(-14 * Math.PI / 180);
                ctx.drawImage(peeker, -originX, -originY, width, height);
                ctx.restore();
              }
            }
          } catch (error) {
            console.warn("Could not include the selected peeker in the saved image.", error);
          }
        }
      }
      ctx.save();
      ctx.shadowColor = "rgba(0,0,0,.4)";
      ctx.shadowBlur = 36;
      ctx.shadowOffsetY = 12;
      ctx.fillStyle = "#dfb84e";
      ctx.fillRect(cardX - 3, cardY - 3, cardSize + 6, cardSize + 6);
      ctx.restore();
      const cardScale = Math.min(cardSize / cardSource.width, cardSize / cardSource.height);
      const drawnCardWidth = cardSource.width * cardScale;
      const drawnCardHeight = cardSource.height * cardScale;
      ctx.drawImage(
        cardSource,
        cardX + (cardSize - drawnCardWidth) / 2,
        cardY + (cardSize - drawnCardHeight) / 2,
        drawnCardWidth,
        drawnCardHeight
      );

      await drawCaptureBanner(ctx);
      drawCaptureTrack(ctx);
      await drawTrainForCapture(ctx);

      await deliverPngCanvas(canvas, filename);
    } finally {
      elements.app.classList.remove("scene-capturing");
    }
  }

  function stopCoinRain() {
    clearTimeout(state.coinsTimer);
    elements.sceneThree.querySelector(".coin-layer")?.remove();
  }

  function launchCardCelebration() {
    state.rocketQueue.length = 0;
    state.nextVolleyAt = performance.now() + nextFireworkDelay();
    scheduleFireworkVolley({ types: ["willow", "rose", "glitter"], count: 1, scale: .8 });
    elements.sceneThree.querySelector(".coin-layer")?.remove();
    const layer = document.createElement("div");
    layer.className = "coin-layer";
    layer.setAttribute("aria-hidden", "true");
    elements.sceneThree.prepend(layer);
    const count = reducedMotion.matches ? 10 : 36;
    for (let index = 0; index < count; index += 1) {
      const coin = document.createElement("span");
      coin.className = `coin ${index % 2 ? "silver" : "gold"}`;
      coin.style.left = `${Math.random() * 100}%`;
      // Each coin takes 12-15s to fall and loops (CSS) with a negative
      // delay so coins are already spread across the screen on entry and
      // keep raining behind the card for as long as Scene 3 stays open.
      // stopCoinRain() removes the layer when leaving the scene.
      const duration = 12 + Math.random() * 3;
      coin.style.animationDuration = `${duration}s`;
      coin.style.animationDelay = `${-Math.random() * duration}s`;
      coin.style.setProperty("--coin-wobble", `${Math.random() * 360}deg`);
      layer.append(coin);
    }
    clearTimeout(state.coinsTimer);
  }

  /* Fireworks tuning (tune here): thin rising shells — one small rocket
     every few seconds, never more than 2 bursts on screen, rays drawn as
     short streaks with a soft pre-rendered glow sprite (no shadowBlur).
     Counts also scale with state.fpsScale (existing FPS tiers). */
  const FW_INTERVAL_MIN = 3000;
  const FW_INTERVAL_MAX = 4500;
  const FW_INTERVAL_MOBILE_MIN = 4500;
  const FW_INTERVAL_MOBILE_MAX = 6000;
  const FW_INTERVAL_QUIET_MIN = 5000;
  const FW_INTERVAL_QUIET_MAX = 6000;
  const FW_RADIUS_MIN = 70;
  const FW_RADIUS_MAX = 120;
  const FW_RADIUS_MOBILE = [45, 80];
  const FW_RAYS = [28, 40];
  const FW_RAYS_MOBILE = [20, 28];
  const FW_COLORS = ["#ffd36b", "#ff9d3c", "#ffe9b0", "#ffb6a3"];
  const FW_PALE_COLOR = "#e6f0ff";
  const FW_GRAVITY = [.03, .05];
  const FW_FRICTION = [.94, .96];
  const FW_MAX_CONCURRENT = 2;
  const FW_GLOW_SIZE = 128;
  const FW_DOUBLE_CHANCE = .2;
  const FW_DOUBLE_GAP = 500;
  let fwLastScene = null;
  let fwSceneChangedAt = 0;

  function nextFireworkDelay() {
    const quiet = state.scene === "four" || (state.scene === "two" && openingPhase === "showing");
    if (quiet) return randomInt(FW_INTERVAL_QUIET_MIN, FW_INTERVAL_QUIET_MAX);
    if (window.innerWidth < 700) return randomInt(FW_INTERVAL_MOBILE_MIN, FW_INTERVAL_MOBILE_MAX);
    return randomInt(FW_INTERVAL_MIN, FW_INTERVAL_MAX);
  }

  function scheduleFireworkVolley(options = {}) {
    if (reducedMotion.matches) return;
    const customTypes = options.types;
    const types = customTypes || ["peony", "chrysanthemum", "willow", "champagne", "ring", "doubleRing", "heart", "star", "palm", "crossette", "glitter"];
    const count = options.count ?? (Math.random() < FW_DOUBLE_CHANCE ? 2 : 1);
    const gap = options.gap ?? FW_DOUBLE_GAP;
    for (let index = 0; index < count; index += 1) {
      state.rocketQueue.push({
        at: performance.now() + index * gap,
        type: customTypes ? types[index % types.length] : types[randomInt(0, types.length - 1)],
        scale: options.scale ?? 1
      });
    }
    ensureFireworksLoop();
  }

  function randomInt(min, max) {
    return Math.floor(Math.random() * (max - min + 1)) + min;
  }

  function randomRange(range) {
    return range[0] + Math.random() * (range[1] - range[0]);
  }

  function randomColor() {
    // Luxury champagne / warm gold palette only (see CONFIG.FIREWORKS).
    const colors = FIREWORKS.palette;
    return colors[randomInt(0, colors.length - 1)];
  }

  function launchRocket(type, scale = 1) {
    const activeBursts = new Set(state.sparks.map((spark) => spark.burstId)).size;
    if (state.rockets.length + activeBursts >= FW_MAX_CONCURRENT) return;
    const width = window.innerWidth;
    const height = window.innerHeight;
    const mobile = width < 700;
    const radiusRange = mobile ? FW_RADIUS_MOBILE : [FW_RADIUS_MIN, FW_RADIUS_MAX];
    const radius = Math.min(randomInt(radiusRange[0], radiusRange[1]) * scale, width * .12);
    const target = pickBurstTarget(radius);
    const pale = Math.random() < .2;
    const color = pale ? FW_PALE_COLOR : FW_COLORS[randomInt(0, FW_COLORS.length - 1)];
    const color2 = pale || Math.random() >= .3 ? color : FW_COLORS[randomInt(0, FW_COLORS.length - 1)];
    const startX = Math.min(Math.max(target.x + (Math.random() - .5) * 120, width * .04), width * .96);
    state.rockets.push({
      x: startX,
      y: height + 6,
      startX,
      startY: height + 6,
      targetX: target.x,
      targetY: target.y,
      age: 0,
      riseFrames: (0.9 + Math.random() * .4) * 60,
      curve: (Math.random() - .5) * 28,
      radius,
      color,
      color2,
      scale,
      type,
      trail: []
    });
  }

  /* Pick a burst point in open sky: never inside the inflated rects of
     the card, sticker, banner, audio controls or continue pill, so a
     burst never explodes over the card, the characters or the buttons.
     Resamples a few times, then falls back to preset corner zones. */
  function pickBurstTarget(radius) {
    const width = window.innerWidth;
    const height = window.innerHeight;
    const exclusions = [];
    const pushRect = (el, pad) => {
      if (!el) return;
      const rect = el.getBoundingClientRect();
      if (!rect.width) return;
      exclusions.push({ x1: rect.left - pad, y1: rect.top - pad, x2: rect.right + pad, y2: rect.bottom + pad });
    };
    pushRect(elements.trainCard, radius + 18);
    if (state.scene === "two") {
      pushRect(elements.helper, radius + 14);
      // The card grows/moves during the opening, so also keep bursts out
      // of the predicted hold rect (centered, --hold-card-height tall,
      // widened upward for the sticker) for the whole scene.
      const holdH = width < 700 ? Math.min(height * .62, width * .88) : height <= 650 ? Math.min(height * .62, 640) : Math.min(height * .68, 640);
      const holdCx = width / 2;
      const holdCy = height / 2 + 24;
      exclusions.push({
        x1: holdCx - holdH / 2 - radius - 10,
        y1: holdCy - holdH / 2 - 180 - radius,
        x2: holdCx + holdH / 2 + radius + 10,
        y2: holdCy + holdH / 2 + radius + 10
      });
    }
    pushRect(elements.banner, radius + 10);
    pushRect(elements.audioToggle, radius + 8);
    pushRect(elements.continueButton, radius + 10);
    const clearOf = (x, y) => !exclusions.some((r) => x > r.x1 && x < r.x2 && y > r.y1 && y < r.y2);
    for (let tries = 0; tries < 14; tries += 1) {
      const x = width * (.06 + Math.random() * .88);
      const y = height * (.10 + Math.random() * .32);
      if (clearOf(x, y)) return { x, y };
    }
    const corners = [[.12, .18], [.88, .18], [.12, .34], [.88, .34], [.5, .12]];
    for (const [fx, fy] of corners) {
      const x = width * fx;
      const y = height * fy;
      if (clearOf(x, y)) return { x, y };
    }
    return { x: width * .5, y: height * .2 };
  }

  function hexToRgba(hex, alpha) {
    const value = parseInt(hex.slice(1), 16);
    return `rgba(${(value >> 16) & 255}, ${(value >> 8) & 255}, ${value & 255}, ${alpha})`;
  }

  /* Pre-rendered soft glow sprites (created once per color, reused via
     drawImage) — glow without shadowBlur or per-frame gradient churn. */
  const glowSpriteCache = new Map();
  function glowSprite(color) {
    let sprite = glowSpriteCache.get(color);
    if (sprite) return sprite;
    sprite = document.createElement("canvas");
    sprite.width = FW_GLOW_SIZE;
    sprite.height = FW_GLOW_SIZE;
    const sctx = sprite.getContext("2d");
    if (sctx) {
      const half = FW_GLOW_SIZE / 2;
      const gradient = sctx.createRadialGradient(half, half, 0, half, half, half);
      gradient.addColorStop(0, "rgba(255,255,255,0.85)");
      gradient.addColorStop(.25, hexToRgba(color, .5));
      gradient.addColorStop(1, hexToRgba(color, 0));
      sctx.fillStyle = gradient;
      sctx.fillRect(0, 0, FW_GLOW_SIZE, FW_GLOW_SIZE);
    }
    glowSpriteCache.set(color, sprite);
    return sprite;
  }

  /* One burst pattern for every rocket: thin streaks radiating evenly
     (28-40 desktop, 20-28 mobile), fast start then friction ~0.95, tips
     drooping under light gravity and twinkling out over 1.6-2.2s. The
     legacy type names from celebration volleys only carry `scale`. */
  function obtainSpark() {
    return state.sparkPool.pop() || {};
  }

  function releaseSpark(spark) {
    if (state.sparkPool.length < 260) state.sparkPool.push(spark);
  }

  function burst(rocket) {
    const mobile = window.innerWidth < 700;
    const raysRange = mobile ? FW_RAYS_MOBILE : FW_RAYS;
    const count = Math.max(12, Math.round(randomInt(raysRange[0], raysRange[1]) * state.fpsScale));
    const radius = rocket.radius;
    const burstId = ++state.burstSeq;
    for (let index = 0; index < count; index += 1) {
      if (state.sparks.length >= MAX_SPARKS) break;
      const angle = (index / count) * Math.PI * 2 + (Math.random() - .5) * .05;
      const drag = randomRange(FW_FRICTION);
      const speedScale = .85 + Math.random() * .3;
      // Initial velocity sized so friction alone carries the spark about
      // one burst-radius (geometric series v / (1 - drag)).
      const velocity = radius * (1 - drag) * 1.12 * speedScale;
      const spark = obtainSpark();
      Object.assign(spark, {
        x: rocket.x,
        y: rocket.y,
        px: rocket.x,
        py: rocket.y,
        vx: Math.cos(angle) * velocity,
        vy: Math.sin(angle) * velocity,
        alpha: 1,
        decay: .0075 + Math.random() * .0035,
        gravity: randomRange(FW_GRAVITY),
        drag,
        radius: .8 + Math.random() * .7,
        color: Math.random() < .7 ? rocket.color : rocket.color2,
        tailColor: rocket.color,
        kind: "streak",
        glitter: Math.random() < .25,
        seed: Math.random(),
        burstId,
        crossette: false,
        split: false
      });
      state.sparks.push(spark);
    }
    state.flashes.push({ x: rocket.x, y: rocket.y, radius: radius * .9, alpha: .5, color: rocket.color });
  }

  function updateCanvasSize() {
    // Snow scales with devicePixelRatio (capped at 2). The fireworks
    // canvas renders at a fixed half scale (CSS stretches it full-screen):
    // streaks stay smooth while fill cost drops roughly 4x on retina.
    const snowRatio = Math.min(window.devicePixelRatio || 1, 2);
    const fireworksRatio = FIREWORKS.renderScale || .5;
    state.canvasPixelRatio = fireworksRatio;
    const sizeCanvas = (canvas, ratio) => {
      canvas.width = Math.floor(window.innerWidth * ratio);
      canvas.height = Math.floor(window.innerHeight * ratio);
      canvas.style.width = `${window.innerWidth}px`;
      canvas.style.height = `${window.innerHeight}px`;
      const context = canvas.getContext("2d");
      if (context) context.setTransform(ratio, 0, 0, ratio, 0, 0);
    };
    sizeCanvas(elements.snowCanvas, snowRatio);
    sizeCanvas(elements.fireworksCanvas, fireworksRatio);
    state.snowParticles = Array.from({ length: 42 }, () => ({
      x: Math.random() * window.innerWidth,
      y: Math.random() * window.innerHeight,
      radius: 1.5 + Math.random() * 1.5,
      speed: .2 + Math.random() * .75,
      drift: (Math.random() - .5) * .35,
      phase: Math.random() * Math.PI * 2
    }));
    const fwCtx = elements.fireworksCanvas.getContext("2d");
    const snowCtx = elements.snowCanvas.getContext("2d");
    if (fwCtx) fwCtx.setTransform(fireworksRatio, 0, 0, fireworksRatio, 0, 0);
    if (snowCtx) snowCtx.setTransform(snowRatio, 0, 0, snowRatio, 0, 0);
    state.lastFrameBbox = null;
  }

  function drawSnow() {
    if (document.hidden || elements.splash.hidden) {
      state.snowFrame = 0;
      return;
    }
    const ctx = elements.snowCanvas.getContext("2d");
    if (!ctx) return;
    ctx.globalCompositeOperation = "source-over";
    ctx.clearRect(0, 0, window.innerWidth, window.innerHeight);
    state.snowParticles.forEach((particle) => {
      particle.y += particle.speed;
      particle.x += particle.drift;
      if (particle.y > window.innerHeight + 5) {
        particle.y = -5;
        particle.x = Math.random() * window.innerWidth;
      }
      if (particle.x < -5) particle.x = window.innerWidth + 5;
      if (particle.x > window.innerWidth + 5) particle.x = -5;
      ctx.globalAlpha = 1;
      ctx.beginPath();
      ctx.arc(particle.x, particle.y, particle.radius, 0, Math.PI * 2);
      ctx.fillStyle = "rgba(255, 255, 255, 0.75)";
      ctx.fill();
    });
    ctx.globalAlpha = 1;
    state.snowFrame = requestAnimationFrame(drawSnow);
  }

  function clearFireworksArea(ctx) {
    const box = state.lastFrameBbox;
    if (!box) return;
    const ratio = state.canvasPixelRatio || 1;
    ctx.save();
    ctx.setTransform(1, 0, 0, 1, 0, 0);
    ctx.clearRect(
      Math.max(0, (box.x1 - 6) * ratio),
      Math.max(0, (box.y1 - 6) * ratio),
      (box.x2 - box.x1 + 12) * ratio,
      (box.y2 - box.y1 + 12) * ratio
    );
    ctx.restore();
    state.lastFrameBbox = null;
  }

  function ensureFireworksLoop() {
    if (!state.fireworksRunning || reducedMotion.matches || document.hidden || state.fireworksFrame) return;
    if (performance.now() < state.fireworksPausedUntil) {
      if (!state.fireworksWakeTimer) {
        state.fireworksWakeTimer = window.setTimeout(() => {
          state.fireworksWakeTimer = 0;
          ensureFireworksLoop();
        }, Math.max(50, state.fireworksPausedUntil - performance.now()));
      }
      return;
    }
    state.lastFrame = 0;
    state.fireworksFrame = requestAnimationFrame(drawFireworks);
  }

  function scheduleNextVolleyWake() {
    if (state.fireworksWakeTimer) return;
    const delay = Math.max(0, state.nextVolleyAt - performance.now());
    state.fireworksWakeTimer = window.setTimeout(() => {
      state.fireworksWakeTimer = 0;
      if (!state.fireworksRunning || reducedMotion.matches) return;
      if (document.hidden) {
        state.nextVolleyAt = performance.now() + 1000;
        scheduleNextVolleyWake();
        return;
      }
      scheduleFireworkVolley();
      state.nextVolleyAt = performance.now() + nextFireworkDelay();
      ensureFireworksLoop();
    }, delay);
  }

  function drawFireworks(now) {
    if (document.hidden || !state.fireworksRunning || reducedMotion.matches) {
      state.fireworksFrame = 0;
      return;
    }
    const ctx = elements.fireworksCanvas.getContext("2d");
    if (!ctx) {
      state.fireworksFrame = 0;
      return;
    }
    const rawDeltaMs = state.lastFrame ? Math.min(now - state.lastFrame, 100) : 16.7;
    state.frameMsEma = state.frameMsEma * .92 + rawDeltaMs * .08;
    if (state.frameMsEma > 33.3 && now >= state.fireworksPausedUntil) {
      // Sustained below ~30fps: rest the show for 10s, retry lighter.
      state.fireworksPausedUntil = now + 10000;
      state.fpsScale = .5;
      state.frameMsEma = 16.7;
      state.rockets.length = 0;
      while (state.sparks.length) releaseSpark(state.sparks.pop());
      state.flashes.length = 0;
      state.rocketQueue.length = 0;
      clearFireworksArea(ctx);
      state.fireworksFrame = 0;
      clearTimeout(state.fireworksWakeTimer);
      state.fireworksWakeTimer = window.setTimeout(() => {
        state.fireworksWakeTimer = 0;
        ensureFireworksLoop();
      }, 10000);
      return;
    }
    state.fpsScale = state.frameMsEma > 22.2 ? .6 : state.frameMsEma > 19 ? .8 : 1;
    const delta = state.lastFrame ? Math.min((now - state.lastFrame) / 16.67, 2.5) : 1;
    state.lastFrame = now;
    const dimFactor = 1;
    // Clear only the union of last frame's drawn area — never a
    // full-screen fade fill. Streak segments carry their own short trails.
    clearFireworksArea(ctx);
    if (!state.rockets.length && !state.sparks.length && !state.flashes.length && !state.rocketQueue.length) {
      state.fireworksFrame = 0;
      scheduleNextVolleyWake();
      return;
    }
    let bbox = null;
    const growBbox = (x, y, margin) => {
      if (!bbox) bbox = { x1: x - margin, y1: y - margin, x2: x + margin, y2: y + margin };
      else {
        if (x - margin < bbox.x1) bbox.x1 = x - margin;
        if (y - margin < bbox.y1) bbox.y1 = y - margin;
        if (x + margin > bbox.x2) bbox.x2 = x + margin;
        if (y + margin > bbox.y2) bbox.y2 = y + margin;
      }
    };
    ctx.globalCompositeOperation = "lighter";
    state.flashes = state.flashes.filter((flash) => {
      flash.alpha *= Math.pow(.86, delta);
      if (flash.alpha < .02) return false;
      const sprite = glowSprite(flash.color);
      ctx.globalAlpha = Math.min(1, flash.alpha * 1.6) * dimFactor;
      ctx.drawImage(sprite, flash.x - flash.radius, flash.y - flash.radius, flash.radius * 2, flash.radius * 2);
      ctx.globalAlpha = 1;
      growBbox(flash.x, flash.y, flash.radius + 18);
      return true;
    });
    // Pause new launches briefly around scene changes and during the
    // card expansion so the transition never stutters for a launch.
    if (state.scene !== fwLastScene) {
      fwLastScene = state.scene;
      fwSceneChangedAt = now;
    }
    const launchPaused = elements.cardWrapper.classList.contains("is-expanding") || (fwSceneChangedAt > 0 && now - fwSceneChangedAt < 1500);
    while (!launchPaused && state.rocketQueue.length && state.rocketQueue[0].at <= now) {
      const queued = state.rocketQueue.shift();
      launchRocket(queued.type, queued.scale);
    }
    // Rockets rise on a parametric ease-out path (fast launch, gentle
    // arrival at the burst point) with a short fading trail and a small
    // glow sprite at the head (no shadowBlur).
    state.rockets = state.rockets.filter((rocket) => {
      rocket.trail.push({ x: rocket.x, y: rocket.y });
      if (rocket.trail.length > 5) rocket.trail.shift();
      rocket.age += delta;
      const k = Math.min(1, rocket.age / rocket.riseFrames);
      const eased = 1 - Math.pow(1 - k, 3);
      rocket.x = rocket.startX + (rocket.targetX - rocket.startX) * eased + Math.sin(eased * Math.PI) * rocket.curve;
      rocket.y = rocket.startY + (rocket.targetY - rocket.startY) * eased;
      ctx.lineCap = "round";
      ctx.beginPath();
      rocket.trail.forEach((point, index) => index ? ctx.lineTo(point.x, point.y) : ctx.moveTo(point.x, point.y));
      ctx.globalAlpha = .15 * dimFactor;
      ctx.strokeStyle = rocket.color;
      ctx.lineWidth = 2;
      ctx.stroke();
      ctx.globalAlpha = dimFactor;
      ctx.lineWidth = 1.1;
      ctx.stroke();
      const headSprite = glowSprite(rocket.color);
      ctx.globalAlpha = .55 * dimFactor;
      ctx.drawImage(headSprite, rocket.x - 7, rocket.y - 7, 14, 14);
      ctx.globalAlpha = 1;
      growBbox(rocket.x, rocket.y + 16, 26);
      // The trail can stretch far below the head during the fast launch;
      // include its oldest point so every trail pixel is cleared next frame.
      const trailTail = rocket.trail[0];
      if (trailTail) growBbox(trailTail.x, trailTail.y, 12);
      if (k >= 1) {
        burst(rocket);
        return false;
      }
      return true;
    });
    // Sparks are batched by color+alpha bucket: one beginPath/stroke per
    // group instead of a stroke per spark.
    const headGroups = new Map();
    const tailGroups = new Map();
    const dotGroups = new Map();
    const pushToGroup = (map, color, alpha, seg) => {
      const bucket = Math.max(.1, Math.round(alpha * 4) / 4);
      const key = color + "|" + bucket;
      let arr = map.get(key);
      if (!arr) {
        arr = [];
        map.set(key, arr);
      }
      arr.push(seg);
    };
    const extraSparks = [];
    const tipDraws = [];
    state.sparks = state.sparks.filter((spark) => {
      spark.px = spark.x;
      spark.py = spark.y;
      spark.vx *= spark.drag;
      spark.vy = spark.vy * spark.drag + spark.gravity * delta;
      spark.x += spark.vx * delta;
      spark.y += spark.vy * delta;
      spark.alpha -= spark.decay * delta;
      if (spark.crossette && !spark.split && spark.alpha < .65) {
        spark.split = true;
        for (let index = 0; index < 4; index += 1) {
          const angle = index * Math.PI / 2 + Math.random() * .3;
          if (state.sparks.length + extraSparks.length < MAX_SPARKS) {
            const child = obtainSpark();
            Object.assign(child, spark, { vx: Math.cos(angle) * 2.2, vy: Math.sin(angle) * 2.2, alpha: .8, decay: .025, crossette: false, split: true });
            extraSparks.push(child);
          }
        }
      }
      if (spark.alpha <= 0) {
        releaseSpark(spark);
        return false;
      }
      const flicker = spark.glitter && Math.random() < .34 ? .18 : 1;
      const twinkle = spark.glitter && spark.alpha < .35 && Math.random() < .5 ? .35 : 1;
      const fade = Math.max(0, spark.alpha) * dimFactor * flicker * twinkle;
      if (spark.seed !== undefined && spark.seed < .18 && spark.alpha > .4 && tipDraws.length < 14) tipDraws.push([spark.x, spark.y, fade]);
      growBbox(spark.x, spark.y, 10);
      if (spark.kind === "dot") {
        pushToGroup(dotGroups, spark.color, fade * .9, [spark.x, spark.y, spark.radius]);
      } else {
        pushToGroup(tailGroups, spark.tailColor, fade * .35, [spark.px, spark.py, spark.x, spark.y]);
        pushToGroup(headGroups, spark.color, fade * .95, [(spark.px + spark.x) / 2, (spark.py + spark.y) / 2, spark.x, spark.y]);
      }
      return true;
    });
    if (extraSparks.length) state.sparks.push(...extraSparks.slice(0, MAX_SPARKS - state.sparks.length));
    const drawGroups = (map, drawSeg, isFill) => {
      for (const [key, segs] of map) {
        const cut = key.lastIndexOf("|");
        ctx.globalAlpha = Math.min(1, parseFloat(key.slice(cut + 1)));
        ctx.strokeStyle = key.slice(0, cut);
        ctx.fillStyle = key.slice(0, cut);
        ctx.beginPath();
        segs.forEach(drawSeg);
        if (isFill) ctx.fill();
        else ctx.stroke();
      }
    };
    ctx.lineCap = "round";
    ctx.lineWidth = 1.25;
    drawGroups(tailGroups, ([x1, y1, x2, y2]) => { ctx.moveTo(x1, y1); ctx.lineTo(x2, y2); }, false);
    drawGroups(headGroups, ([x1, y1, x2, y2]) => { ctx.moveTo(x1, y1); ctx.lineTo(x2, y2); }, false);
    drawGroups(dotGroups, ([x, y, r]) => { ctx.moveTo(x + r, y); ctx.arc(x, y, r, 0, Math.PI * 2); }, true);
    // Sparse sparkle sprites at a few ray tips (pre-rendered, cheap).
    if (tipDraws.length) {
      const tipSprite = glowSprite("#ffe9b0");
      for (const [tx, ty, ta] of tipDraws) {
        ctx.globalAlpha = ta * .6;
        ctx.drawImage(tipSprite, tx - 4, ty - 4, 8, 8);
      }
    }
    ctx.globalAlpha = 1;
    ctx.globalCompositeOperation = "source-over";
    state.lastFrameBbox = bbox;
    if (!state.rockets.length && !state.sparks.length && !state.flashes.length && !state.rocketQueue.length) {
      clearFireworksArea(ctx);
      state.fireworksFrame = 0;
      scheduleNextVolleyWake();
      return;
    }
    state.fireworksFrame = requestAnimationFrame(drawFireworks);
  }

  function startFireworks() {
    if (reducedMotion.matches) {
      state.fireworksRunning = false;
      return;
    }
    state.fireworksRunning = true;
    // Pre-render the glow sprites once at startup (one per palette color).
    for (const color of [...FW_COLORS, FW_PALE_COLOR]) glowSprite(color);
    if ((navigator.hardwareConcurrency || 8) <= 4 || window.innerWidth < 700) {
      state.fpsScale = Math.min(state.fpsScale || 1, .6);
    }
    if (!state.nextVolleyAt || state.nextVolleyAt < performance.now()) {
      state.nextVolleyAt = performance.now() + nextFireworkDelay();
    }
    scheduleNextVolleyWake();
    ensureFireworksLoop();
  }

  function stopFireworks() {
    state.fireworksRunning = false;
    clearTimeout(state.fireworksWakeTimer);
    state.fireworksWakeTimer = 0;
    cancelAnimationFrame(state.fireworksFrame);
    state.fireworksFrame = 0;
    state.rockets.length = 0;
    state.flashes.length = 0;
    state.rocketQueue.length = 0;
    while (state.sparks.length) releaseSpark(state.sparks.pop());
    const ctx = elements.fireworksCanvas.getContext("2d");
    if (ctx) clearFireworksArea(ctx);
  }

  function startSnow() {
    cancelAnimationFrame(state.snowFrame);
    if (document.hidden || elements.splash.hidden) {
      state.snowFrame = 0;
      return;
    }
    state.snowFrame = requestAnimationFrame(drawSnow);
  }

  function onVisibilityChange() {
    if (document.hidden) {
      state.systemPaused = true;
      if (bgmAudio && !bgmAudio.paused) bgmAudio.pause();
      cancelAnimationFrame(state.snowFrame);
      cancelAnimationFrame(state.fireworksFrame);
      state.snowFrame = 0;
      state.fireworksFrame = 0;
      elements.coinLayer2.classList.add("is-paused");
      return;
    }
    state.systemPaused = false;
    if (coinRaining) elements.coinLayer2.classList.remove("is-paused");
    if (!elements.splash.hidden) startSnow();
    if (state.musicStarted && !state.userMuted && bgmAudio && bgmAudio.paused) {
      playBgm().catch(() => {});
    }
    if (state.fireworksRunning) {
      state.lastFrame = 0;
      state.fireworksFrame = requestAnimationFrame(drawFireworks);
    }
  }

  function pauseMusicForPageHide() {
    state.systemPaused = true;
    if (bgmAudio && !bgmAudio.paused) bgmAudio.pause();
  }

  function resumeMusicAfterPageShow() {
    if (document.hidden) return;
    state.systemPaused = false;
    if (state.musicStarted && !state.userMuted && bgmAudio && bgmAudio.paused) {
      playBgm().catch(() => {});
    }
  }

  /* Single looping 2-track MP3 playlist (CONFIG.PLAYLIST, in order):
     track 1 plays to its end, 'ended' advances to track 2, then back to
     track 1 — forever, never random, never touching playback on scene
     changes. One singleton Audio element for the music itself; the next
     track is only preloaded (never played) on a separate Audio object. */
  let bgmAudio = null;
  let nextBgmPreload = null;
  let bgmMissingNotice = null;

  function showBgmMissingNotice() {
    if (!bgmMissingNotice) {
      bgmMissingNotice = document.createElement("span");
      bgmMissingNotice.id = "bgm-missing-notice";
      bgmMissingNotice.textContent = "ไม่พบไฟล์เพลง";
      bgmMissingNotice.style.cssText = "position:absolute; top:calc(100% + 8px); right:0; z-index:10; padding:4px 10px; border-radius:999px; background:rgba(2,6,23,0.85); color:#FCA5A5; border:1px solid rgba(252,165,165,.5); font-size:12px; white-space:nowrap; pointer-events:none;";
      elements.audioToggle.parentElement.appendChild(bgmMissingNotice);
    }
    bgmMissingNotice.hidden = false;
  }

  function hideBgmMissingNotice() {
    if (bgmMissingNotice) bgmMissingNotice.hidden = true;
  }

  function ensureBgmAudio() {
    if (!bgmAudio) {
      bgmAudio = new Audio();
      bgmAudio.loop = false;
      bgmAudio.preload = "auto";
      const originalVolume = bgmAudio.volume;
      try {
        bgmAudio.volume = .5;
        state.musicVolumeSupported = Math.abs(bgmAudio.volume - .5) < .01;
        bgmAudio.volume = originalVolume;
      } catch (error) {
        state.musicVolumeSupported = false;
        try { bgmAudio.volume = originalVolume; } catch (restoreError) {}
      }
      elements.audioControls.classList.toggle("volume-unsupported", !state.musicVolumeSupported);
      window.__bgmAudio = bgmAudio;
      bgmAudio.addEventListener("playing", () => {
        console.log("[BGM] playing:", bgmAudio.currentSrc, "volume=", bgmAudio.volume);
        state.bgmPlaying = true;
        state.bgmFailStreak = 0;
        hideBgmMissingNotice();
        preloadNextBgmTrack();
      });
      bgmAudio.addEventListener("pause", () => {
        console.warn("[BGM] paused (ended=" + bgmAudio.ended + ", advancing=" + state.bgmAdvancing + ", userMuted=" + state.userMuted + ")");
        state.bgmPlaying = false;
        // A pause the user did not ask for (system interruption): resume
        // right away. Pauses from a track switch/end are flagged, and the
        // user's own mute works through volume, never through pause().
        if (document.hidden || state.systemPaused || bgmAudio.ended || state.bgmAdvancing || !state.musicStarted || state.userMuted) return;
        playBgm().catch(() => {});
      });
      bgmAudio.addEventListener("ended", () => {
        console.log("[BGM] ended, advancing to next track");
        state.bgmPlaying = false;
        advanceBgmTrack();
      });
      bgmAudio.addEventListener("waiting", () => {
        console.warn("[BGM] waiting (buffering) at", Math.round(bgmAudio.currentTime * 10) / 10, "s");
        // Buffering dip: keep src and position untouched; 'canplay'
        // below resumes from exactly where playback stalled.
      });
      bgmAudio.addEventListener("stalled", () => {
        console.warn("[BGM] stalled at", Math.round(bgmAudio.currentTime * 10) / 10, "s");
        if (bgmAudio.paused && !state.userMuted && !document.hidden && !state.systemPaused) playBgm().catch(() => {});
      });
      bgmAudio.addEventListener("canplay", () => {
        console.log("[BGM] canplay:", bgmAudio.currentSrc, "readyState=", bgmAudio.readyState);
        if (state.musicStarted && !state.userMuted && bgmAudio.paused && !state.bgmAdvancing && !document.hidden && !state.systemPaused) {
          playBgm().catch(() => {});
        }
      });
      bgmAudio.addEventListener("error", () => {
        const mediaError = bgmAudio.error;
        console.error("[BGM] audio error code=", mediaError ? mediaError.code : null, mediaError ? mediaError.message : "", "src=", bgmAudio.currentSrc || bgmAudio.src);
        if (!state.musicStarted) return;
        const failedSrc = bgmAudio.currentSrc || bgmAudio.src || "";
        if (!failedSrc.endsWith(state.currentTrackSrc)) return;
        if (state.lastFailedSrc === state.currentTrackSrc) return;
        state.lastFailedSrc = state.currentTrackSrc;
        state.bgmPlaying = false;
        advanceBgmTrack();
      });
    }
    return bgmAudio;
  }

  function preloadNextBgmTrack() {
    const list = CONFIG.PLAYLIST || [];
    if (list.length < 2) return;
    const nextSrc = list[(state.playlistIndex + 1) % list.length];
    if (nextBgmPreload && nextBgmPreload.src.endsWith(nextSrc)) return;
    nextBgmPreload = new Audio();
    nextBgmPreload.preload = "auto";
    nextBgmPreload.src = nextSrc;
  }

  function syncBgmVolume() {
    if (!bgmAudio) return;
    bgmAudio.muted = state.userMuted;
    if (state.musicVolumeSupported) {
      bgmAudio.volume = Math.max(0, Math.min(1, state.musicBaseVolume));
    }
  }

  const AUDIO_ICON_ON = '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M4 9v6h4l5 4V5L8 9H4z" fill="currentColor"/><path d="M15.5 8.5c1.6 1.6 1.6 5.4 0 7" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round"/><path d="M18.2 6c2.6 2.6 2.6 9.4 0 12" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round"/></svg>';
  const AUDIO_ICON_MUTED = '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M4 9v6h4l5 4V5L8 9H4z" fill="currentColor"/><path d="M16 9l6 6M22 9l-6 6" fill="none" stroke="#ff4d4d" stroke-width="2.2" stroke-linecap="round"/></svg>';

  function updateMusicVolume() {
    syncBgmVolume();
    elements.audioToggle.innerHTML = state.userMuted ? AUDIO_ICON_MUTED : AUDIO_ICON_ON;
    elements.audioToggle.setAttribute("aria-label", state.userMuted ? "เปิดเสียงเพลง" : "ปิดเสียงเพลง");
    elements.audioToggle.setAttribute("title", state.userMuted ? "เปิดเสียงเพลง" : "ปิดเสียงเพลง");
    elements.audioToggle.setAttribute("aria-pressed", String(state.userMuted));
    elements.audioToggle.parentElement.classList.toggle("is-muted", state.userMuted);
  }

  /* Single guarded play entry point: never calls play() while already
     playing or while a previous play() request is still pending, so
     repeated clicks/scene changes cannot interrupt or restart the song. */
  function playBgm() {
    if (document.hidden || state.systemPaused) return Promise.resolve();
    const audio = ensureBgmAudio();
    if (!audio.paused) {
      state.bgmPlaying = true;
      return Promise.resolve();
    }
    if (state.bgmPlayPromise && state.bgmPlayPromiseSrc === audio.src) return state.bgmPlayPromise;
    let attempt;
    try {
      attempt = audio.play();
    } catch (error) {
      return Promise.reject(error);
    }
    if (!attempt || typeof attempt.catch !== "function") return Promise.resolve();
    state.bgmPlayPromise = attempt;
    state.bgmPlayPromiseSrc = audio.src;
    const clearPending = () => {
      if (state.bgmPlayPromise === attempt) {
        state.bgmPlayPromise = null;
        state.bgmPlayPromiseSrc = "";
      }
    };
    attempt.then(() => {
      state.bgmPlaying = true;
    }).catch((error) => {
      console.warn("[BGM] play() rejected:", error && error.name, error && error.message);
    }).finally(clearPending);
    return attempt;
  }

  function playBgmTrack(index) {
    const audio = ensureBgmAudio();
    const list = CONFIG.PLAYLIST || [];
    if (!list.length) return;
    state.playlistIndex = ((index % list.length) + list.length) % list.length;
    const src = list[state.playlistIndex];
    console.log("[BGM] loading track", state.playlistIndex + 1, "/", list.length, ":", src);
    state.bgmPlaying = false;
    state.bgmAdvancing = true;
    state.currentTrackSrc = src;
    audio.src = src;
    syncBgmVolume();
    playBgm().then(() => {
      state.bgmAdvancing = false;
      preloadNextBgmTrack();
    }).catch((error) => {
      // Interrupted by a newer track load: not a failure of this track,
      // and the newer call owns the advancing flag now.
      if (error && error.name === "AbortError") return;
      state.bgmAdvancing = false;
      // Autoplay-policy block is not a broken file: keep this track
      // current and retry on the next user interaction instead of
      // skipping through (and exhausting) the whole playlist.
      if (error && error.name === "NotAllowedError") {
        console.warn("[BGM] autoplay blocked, will retry on next interaction:", src);
        return;
      }
      if (!audio.src.endsWith(src)) return;
      console.error("[BGM] track failed, skipping:", src, error && error.name, error && error.message);
      state.lastFailedSrc = src;
      state.bgmFailStreak += 1;
      if (state.musicStarted && state.bgmFailStreak < list.length) {
        playBgmTrack(state.playlistIndex + 1);
      } else if (state.musicStarted) {
        console.error("[BGM] all playlist tracks failed (missing or unplayable files)");
        showBgmMissingNotice();
      }
    });
  }

  function advanceBgmTrack() {
    if (!state.musicStarted) return;
    playBgmTrack(state.playlistIndex + 1);
  }

  function startMusic() {
    const audio = ensureBgmAudio();
    state.musicStarted = true;
    audio.loop = false;
    audio.preload = "auto";
    updateMusicVolume();
    if (state.bgmPlaying || !audio.paused) return;
    if (audio.src) {
      playBgm().catch(() => {
        if (!state.bgmAdvancing) playBgmTrack(state.playlistIndex);
      });
    } else {
      playBgmTrack(state.playlistIndex || 0);
    }
  }

  function unlockAndStartAudio() {
    if (document.hidden || state.systemPaused) return;
    const audio = ensureBgmAudio();
    if (!state.musicStarted) {
      startMusic();
      return;
    }
    // A previous attempt exhausted the playlist (files were missing):
    // retry from the first track on this new interaction instead of
    // staying silent forever.
    const listLength = (CONFIG.PLAYLIST || []).length;
    if (!state.bgmPlaying && state.bgmFailStreak >= listLength && listLength > 0) {
      console.warn("[BGM] retrying playlist from track 1 after new interaction");
      state.bgmFailStreak = 0;
      state.lastFailedSrc = "";
      hideBgmMissingNotice();
      playBgmTrack(0);
      return;
    }
    if (audio.paused && !state.userMuted) playBgm().catch(() => {});
  }

  function toggleMute() {
    if (!state.musicStarted) {
      startMusic();
      return;
    }
    state.userMuted = !state.userMuted;
    if (!state.userMuted && state.musicBaseVolume <= 0) {
      state.musicBaseVolume = 0.7;
      elements.volume.value = "0.7";
    }
    updateMusicVolume();
    if (!state.userMuted) {
      const audio = ensureBgmAudio();
      if (audio.paused) playBgm().catch(() => {});
    }
  }

  function startExperience() {
    if (state.scene !== "splash") return;
    cancelAnimationFrame(state.snowFrame);
    state.snowFrame = 0;
    elements.splash.hidden = true;
    elements.app.hidden = false;
    startMusic();
    startFireworks();
    scheduleFireworkVolley({ count: 1, types: ["gold", "rose", "glitter"], gap: 220 });
    beginSceneOne();
  }

  elements.start.addEventListener("click", startExperience);
  // Any first interaction unlocks/starts the music (except on the audio
  // controls themselves, whose own handlers manage start-vs-mute so a
  // first toggle press does not start then mute). While the song is
  // playing these handlers are no-ops (paused/pending guards), and if
  // playback was blocked or the files were missing they retry on the
  // next interaction until it succeeds.
  const unlockFromInteraction = (event) => {
    if (event.target.closest && event.target.closest("#audio-controls")) return;
    unlockAndStartAudio();
  };
  document.addEventListener("pointerdown", unlockFromInteraction);
  document.addEventListener("touchstart", unlockFromInteraction, { passive: true });
  document.addEventListener("keydown", () => unlockAndStartAudio());
  elements.audioToggle.addEventListener("click", toggleMute);
  elements.volume.addEventListener("input", () => {
    state.musicBaseVolume = Number(elements.volume.value);
    state.userMuted = state.musicBaseVolume <= 0;
    updateMusicVolume();
  });
  elements.openInstruction.addEventListener("click", openGift);
  elements.openGift.addEventListener("click", openGift);
  // During the showcase hold, tapping the pill or anywhere on the
  // gift/card continues (the phase + arm gates inside reject early taps
  // and repeat presses).
  elements.continueButton.addEventListener("click", continueFromShow);
  elements.openGift.addEventListener("click", continueFromShow);
  elements.save.addEventListener("click", () => {
    const task = state.scene === "four" ? saveScene4Capture() : saveCard();
    task.catch((error) => {
      console.error("Could not save the selected greeting card.", error);
      showToast("บันทึกไม่สำเร็จ โปรดลองอีกครั้ง / Save failed");
    });
  });
  elements.imageSavePreviewClose.addEventListener("click", closeImageSavePreview);
  elements.imageSavePreview.addEventListener("click", (event) => {
    if (event.target === elements.imageSavePreview) closeImageSavePreview();
  });
  document.addEventListener("keydown", (event) => {
    if (event.key === "Escape" && !elements.imageSavePreview.hidden) closeImageSavePreview();
  });
  elements.next.addEventListener("click", () => showScene("four"));
  elements.chooseAgain.addEventListener("click", beginSceneOne);
  document.addEventListener("visibilitychange", onVisibilityChange);
  window.addEventListener("pagehide", pauseMusicForPageHide);
  window.addEventListener("pageshow", resumeMusicAfterPageShow);
  window.addEventListener("resize", updateCanvasSize, { passive: true });
  window.addEventListener("resize", updateCardPeeker, { passive: true });
  window.addEventListener("orientationchange", updateCardPeeker, { passive: true });
  window.visualViewport?.addEventListener("resize", updateCardPeeker, { passive: true });
  if (window.ResizeObserver) {
    const peekerResizeObserver = new ResizeObserver(() => {
      if (state.scene === "four" && !elements.cardPeeker.hidden) updateCardPeeker();
    });
    peekerResizeObserver.observe(elements.trainCard);
  }
  document.addEventListener("visibilitychange", () => {
    elements.cardPeeker.style.animationPlayState = document.hidden ? "paused" : "running";
  });
  reducedMotion.addEventListener?.("change", () => {
    if (reducedMotion.matches) stopFireworks();
    else startFireworks();
  });
  document.addEventListener("keydown", (event) => {
    if (event.key === "Escape") {
      if (state.scene === "two") beginSceneOne();
      else if (state.scene === "three") beginSceneOne();
      return;
    }
    if (openingPhase === "showing" && (event.key === "Enter" || event.key === " ")) {
      event.preventDefault();
      continueFromShow();
    }
  });

  async function initialize() {
    elements.volume.value = "0.7";
    state.musicBaseVolume = 0.7;
    updateMusicVolume();
    state.selectedCard = readPersistedCard();
    updateCanvasSize();
    startSnow();
    await preloadImages(imagePaths);
    await new Promise((resolve) => window.setTimeout(resolve, 220));
    elements.loading.hidden = true;
    elements.splash.hidden = false;
    startSnow();
    warmHelperStickers();
  }

  initialize();
})();
