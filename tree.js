/* =====================================================================
   YYT 12·25 3D 粒子星光圣诞树舞台模块（移动端 & 桌面端全适配）
   基于素材一 WebGL2 13层粒子引擎重构：
   - 修复竖屏 uAspect 拉伸
   - 手机竖屏自适应相机与居中构图
   - 移动端粒子分级与 FBO 安全降级（兼容 iOS Safari / Android Chrome）
   - 18s 动画结束后保持星光呼吸与飘落，并在树枝正面锚定发光信封
   ===================================================================== */
(function () {
  const canvas = document.getElementById("glCanvas");
  const audioEl = document.getElementById("bgmAudio");
  const fallbackVideo = document.getElementById("fallbackVideo");
  const envBtn = document.getElementById("treeEnvelopeBtn");
  const audioBtn = document.getElementById("treeAudioBtn");

  const elEyebrow = document.getElementById("treeEyebrow");
  const elLine1 = document.getElementById("treeLine1");
  const elLine2 = document.getElementById("treeLine2");
  const elRule = document.getElementById("treeRule");
  const elSub = document.getElementById("treeSub");
  const elTag = document.getElementById("treeTagBottom");

  let initialized = false;
  let useFallbackVideo = false;
  let rafId = null;
  let animStartTime = 0;
  let currentElapsed = 0;
  let seekOffset = 0;
  let isMuted = false;
  let bgmPlayCount = 0;
  let pausedByVideo = false;
  let bgmSuppressed = false;
  let renderPaused = false;
  let renderPausedAt = 0;
  const BGM_MAX_PLAYS = 2;

  if (audioEl) {
    audioEl.addEventListener("ended", () => {
      if (bgmSuppressed) return;
      if (bgmPlayCount < BGM_MAX_PLAYS) {
        bgmPlayCount += 1;
        audioEl.currentTime = 0;
        audioEl.play().catch(() => {});
      } else if (audioBtn && !isMuted) {
        audioBtn.textContent = "🎵 再听一遍";
      }
    });
  }

  // WebGL 资源句柄
  let gl = null;
  let W = 390, H = 844;
  let sceneFBO, bloomA, bloomB, bloomC, bloomD, flareA, flareB;
  let bgProg, partProg, blurProg, compProg;
  let quadVAO, pVAO, particleCount = 0;

  const isMobileDevice = () =>
    /Android|iPhone|iPad|iPod|Mobile/i.test(navigator.userAgent) ||
    Math.min(window.innerWidth, window.innerHeight) < 768;

  // 工具函数
  function mulberry32(a) {
    return function () {
      a |= 0;
      a = (a + 0x6d2b79f5) | 0;
      let t = Math.imul(a ^ (a >>> 15), 1 | a);
      t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
      return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
    };
  }
  const clamp = (x, lo, hi) => Math.max(lo, Math.min(hi, x));
  const lerp = (a, b, t) => a + (b - a) * t;
  const smoothstep = (e0, e1, x) => {
    const t = clamp((x - e0) / (e1 - e0), 0, 1);
    return t * t * (3 - 2 * t);
  };
  const smootherstep = (e0, e1, x) => {
    const t = clamp((x - e0) / (e1 - e0), 0, 1);
    return t * t * t * (t * (t * 6 - 15) + 10);
  };
  function spring(x, w = 11.0, z = 0.86) {
    if (x <= 0) return 0;
    const wd = w * Math.sqrt(Math.max(0.0001, 1 - z * z));
    return 1 - Math.exp(-z * w * x) * (Math.cos(wd * x) + (z * w / wd) * Math.sin(wd * x));
  }

  function perspective(fov, aspect, near, far) {
    const f = 1.0 / Math.tan(fov / 2);
    const nf = 1 / (near - far);
    return new Float32Array([
      f / aspect, 0, 0, 0,
      0, f, 0, 0,
      0, 0, (far + near) * nf, -1,
      0, 0, 2 * far * near * nf, 0
    ]);
  }
  function lookAt(eye, center, up) {
    let zx = eye[0] - center[0], zy = eye[1] - center[1], zz = eye[2] - center[2];
    let l = Math.hypot(zx, zy, zz) || 1;
    zx /= l; zy /= l; zz /= l;
    let xx = up[1] * zz - up[2] * zy, xy = up[2] * zx - up[0] * zz, xz = up[0] * zy - up[1] * zx;
    l = Math.hypot(xx, xy, xz) || 1;
    xx /= l; xy /= l; xz /= l;
    let yx = zy * xz - zz * xy, yy = zz * xx - zx * xz, yz = zx * xy - zy * xx;
    return new Float32Array([
      xx, yx, zx, 0,
      xy, yy, zy, 0,
      xz, yz, zz, 0,
      -(xx * eye[0] + xy * eye[1] + xz * eye[2]),
      -(yx * eye[0] + yy * eye[1] + yz * eye[2]),
      -(zx * eye[0] + zy * eye[1] + zz * eye[2]),
      1
    ]);
  }
  function mulMat(a, b) {
    const o = new Float32Array(16);
    for (let c = 0; c < 4; c++) {
      for (let r = 0; r < 4; r++) {
        o[c * 4 + r] =
          a[r] * b[c * 4] +
          a[4 + r] * b[c * 4 + 1] +
          a[8 + r] * b[c * 4 + 2] +
          a[12 + r] * b[c * 4 + 3];
      }
    }
    return o;
  }

  function projectToScreen(vp, worldPos) {
    const x = worldPos[0], y = worldPos[1], z = worldPos[2];
    const cx = vp[0] * x + vp[4] * y + vp[8] * z + vp[12];
    const cy = vp[1] * x + vp[5] * y + vp[9] * z + vp[13];
    const cw = vp[3] * x + vp[7] * y + vp[11] * z + vp[15];
    if (cw <= 0.001) return null;
    const ndcX = cx / cw;
    const ndcY = cy / cw;
    return {
      xPct: (ndcX * 0.5 + 0.5) * 100,
      yPct: (0.5 - ndcY * 0.5) * 100
    };
  }

  // =====================================================================
  // 初始化 WebGL2 场景
  // =====================================================================
  function initWebGL() {
    if (initialized) return;
    initialized = true;

    gl = canvas.getContext("webgl2", {
      antialias: false,
      alpha: false,
      powerPreference: "high-performance"
    });

    if (!gl) {
      activateFallbackVideo();
      return;
    }

    try {
      setupEngine();
    } catch (err) {
      console.warn("WebGL2 粒子初始化降级:", err);
      activateFallbackVideo();
    }
  }

  function activateFallbackVideo() {
    useFallbackVideo = true;
    canvas.classList.add("hidden");
    fallbackVideo.classList.remove("hidden");
    fallbackVideo.play().catch(() => {});
  }

  function setupEngine() {
    const mobile = isMobileDevice();
    const densityScale = mobile ? 0.52 : 1.0;
    const ptBoost = mobile ? 1.20 : 1.0;

    function computeCanvasSize() {
      const vw = Math.max(320, window.innerWidth);
      const vh = Math.max(320, window.innerHeight);
      const dprCap = mobile ? 1.5 : 1.75;
      const dpr = Math.min(window.devicePixelRatio || 1, dprCap);
      let rw = Math.round(vw * dpr);
      let rh = Math.round(vh * dpr);
      const maxEdge = mobile ? 1360 : 1920;
      const maxCur = Math.max(rw, rh);
      if (maxCur > maxEdge) {
        const s = maxEdge / maxCur;
        rw = Math.round(rw * s);
        rh = Math.round(rh * s);
      }
      W = rw;
      H = rh;
      canvas.width = W;
      canvas.height = H;
    }
    computeCanvasSize();

    function compile(type, src) {
      const s = gl.createShader(type);
      gl.shaderSource(s, src);
      gl.compileShader(s);
      if (!gl.getShaderParameter(s, gl.COMPILE_STATUS)) {
        throw new Error(gl.getShaderInfoLog(s));
      }
      return s;
    }
    function makeProg(vs, fs) {
      const p = gl.createProgram();
      gl.attachShader(p, compile(gl.VERTEX_SHADER, vs));
      gl.attachShader(p, compile(gl.FRAGMENT_SHADER, fs));
      gl.linkProgram(p);
      if (!gl.getProgramParameter(p, gl.LINK_STATUS)) {
        throw new Error(gl.getProgramInfoLog(p));
      }
      return p;
    }

    // FBO 浮点能力检测 + 安全降级
    const extFloat = gl.getExtension("EXT_color_buffer_float");
    gl.getExtension("OES_texture_float_linear");
    let useFloat = !!extFloat;

    function createFBO(w, h, forceByte) {
      const internal = useFloat && !forceByte ? gl.RGBA16F : gl.RGBA8;
      const type = useFloat && !forceByte ? gl.HALF_FLOAT : gl.UNSIGNED_BYTE;
      const tex = gl.createTexture();
      gl.bindTexture(gl.TEXTURE_2D, tex);
      gl.texImage2D(gl.TEXTURE_2D, 0, internal, w, h, 0, gl.RGBA, type, null);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
      const fb = gl.createFramebuffer();
      gl.bindFramebuffer(gl.FRAMEBUFFER, fb);
      gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, gl.TEXTURE_2D, tex, 0);
      const ok = gl.checkFramebufferStatus(gl.FRAMEBUFFER) === gl.FRAMEBUFFER_COMPLETE;
      return { fb, tex, w, h, ok };
    }

    function allocateFBOs() {
      const bw2 = Math.max(64, W >> 1);
      const bh2 = Math.max(64, H >> 1);
      const bw4 = Math.max(32, W >> 2);
      const bh4 = Math.max(32, H >> 2);

      sceneFBO = createFBO(W, H, false);
      if (!sceneFBO.ok && useFloat) {
        useFloat = false;
        sceneFBO = createFBO(W, H, true);
      }
      if (!sceneFBO.ok) {
        throw new Error("FBO incomplete");
      }
      bloomA = createFBO(bw2, bh2, !useFloat);
      bloomB = createFBO(bw2, bh2, !useFloat);
      bloomC = createFBO(bw4, bh4, !useFloat);
      bloomD = createFBO(bw4, bh4, !useFloat);
      flareA = createFBO(bw4, bh4, !useFloat);
      flareB = createFBO(bw4, bh4, !useFloat);
    }
    allocateFBOs();

    window.addEventListener("resize", () => {
      if (!gl || useFallbackVideo) return;
      computeCanvasSize();
      allocateFBOs();
    });

    quadVAO = gl.createVertexArray();
    gl.bindVertexArray(quadVAO);
    const qBuf = gl.createBuffer();
    gl.bindBuffer(gl.ARRAY_BUFFER, qBuf);
    gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([-1, -1, 1, -1, -1, 1, 1, 1]), gl.STATIC_DRAW);
    gl.enableVertexAttribArray(0);
    gl.vertexAttribPointer(0, 2, gl.FLOAT, false, 0, 0);

    // 1. 背景银河星空着色器（动态 uAspect 适配竖屏与横屏）
    bgProg = makeProg(`#version 300 es
      layout(location=0) in vec2 p; out vec2 uv;
      void main(){ uv = p * 0.5 + 0.5; gl_Position = vec4(p, 0.0, 1.0); }
    `, `#version 300 es
      precision highp float;
      in vec2 uv; out vec4 fragColor;
      uniform float uTime;
      uniform float uAspect;
      uniform vec2 uCenterUV;
      uniform float uEnergy;
      uniform float uFlash;

      float hash(vec2 p){ return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453123); }
      vec2 hash2(vec2 p){
        p = vec2(dot(p, vec2(127.1, 311.7)), dot(p, vec2(269.5, 183.3)));
        return fract(sin(p) * 43758.5453123);
      }
      float noise(vec2 p){
        vec2 i = floor(p), f = fract(p);
        f = f * f * (3.0 - 2.0 * f);
        return mix(mix(hash(i), hash(i+vec2(1,0)), f.x), mix(hash(i+vec2(0,1)), hash(i+vec2(1,1)), f.x), f.y);
      }
      float fbm(vec2 p){
        float v = 0.0, a = 0.5;
        mat2 m = mat2(0.80, -0.60, 0.60, 0.80);
        for(int i = 0; i < 5; i++){
          v += a * noise(p);
          p = m * p * 2.06;
          a *= 0.5;
        }
        return v;
      }
      vec3 starLayer(vec2 suv, float scale, float density, float timeSeed, float mwBoost) {
        vec2 g = suv * scale;
        vec2 id = floor(g);
        vec2 f = fract(g) - 0.5;
        vec2 rnd = hash2(id + timeSeed);
        float h = hash(id * 1.37 + timeSeed * 3.1);
        float thresh = clamp(density * (1.0 + mwBoost * 0.65), 0.0, 0.14);
        if (h > thresh) return vec3(0.0);
        vec2 d = f - (rnd - 0.5) * 0.68;
        float dist2 = dot(d, d);
        float dist = sqrt(dist2);
        float sizeVar = 0.95 + pow(fract(h * 17.3), 1.6) * 1.35;
        float core = exp(-dist2 * (58.0 / (sizeVar * sizeVar)));
        float halo = exp(-dist * (9.5 / sizeVar)) * 0.34;
        float tw = 0.68 + 0.32 * sin(uTime * (1.8 + rnd.x * 3.2) + rnd.y * 62.8);
        vec3 scol = (rnd.x < 0.36) ? vec3(0.55, 0.84, 1.00)
                  : (rnd.x < 0.68) ? vec3(1.00, 0.86, 0.48)
                  : (rnd.x < 0.86) ? vec3(1.00, 0.97, 0.94)
                  :                  vec3(1.00, 0.56, 0.84);
        float bright = (0.35 + pow(fract(h * 53.7), 1.9) * 1.25) * tw;
        return scol * (core + halo) * bright;
      }

      void main(){
        vec2 p = uv - uCenterUV;
        p.x *= uAspect;
        float r = length(p);

        vec3 col = vec3(0.00014, 0.00022, 0.00055);
        vec2 mwP = uv - vec2(0.50, 0.54);
        mwP.x *= uAspect;
        float cA = 0.8910, sA = -0.4540;
        vec2 rP = vec2(cA * mwP.x - sA * mwP.y, sA * mwP.x + cA * mwP.y);

        vec2 warp = vec2(
          fbm(rP * vec2(2.2, 3.8) + vec2(0.0, uTime * 0.002)),
          fbm(rP * vec2(2.9, 5.1) + vec2(4.3, -1.2))
        ) - 0.5;
        vec2 wP = rP + warp * 0.28;

        float spineWave = sin(wP.x * 1.45 + 0.4) * 0.065;
        float bandDist = abs(wP.y - spineWave);
        float bandEnv = exp(-bandDist * bandDist * 38.0);
        float wideEnv = exp(-bandDist * bandDist * 16.5);

        float nBlueMacro = fbm(wP * vec2(2.8, 5.4) + vec2(uTime * 0.003, 0.0));
        float nBlueClump = fbm(wP * vec2(7.4, 13.5) - vec2(uTime * 0.002, 1.8));
        float riftNoise  = fbm(wP * vec2(4.6, 11.5) + vec2(3.7, -0.9));
        float dustRift   = smoothstep(0.32, 0.62, riftNoise) * exp(-abs(wP.y - spineWave * 0.8) * 11.5);

        float blueCloud = pow(clamp((nBlueMacro * 0.72 + nBlueClump * 0.52) - 0.50, 0.0, 1.0), 2.05);
        float blueCarved = blueCloud * (1.0 - 0.90 * dustRift);

        vec2 gP = wP + vec2(0.45, -0.10) + warp * 0.14;
        float goldBandDist = abs(gP.y + sin(gP.x * 1.75 - 0.6) * 0.10);
        float goldEnv = exp(-goldBandDist * goldBandDist * 28.0);
        float nGold1 = fbm(gP * vec2(3.0, 5.8) + vec2(7.2, -2.4 + uTime * 0.002));
        float nGold2 = fbm(gP * vec2(8.2, 14.5) - vec2(1.9, 3.1));
        float goldCloud = pow(clamp((nGold1 * 0.74 + nGold2 * 0.50) - 0.52, 0.0, 1.0), 2.10);
        float goldCarved = goldCloud * (1.0 - 0.85 * dustRift);

        vec3 deepRoyalBlue  = vec3(0.0040, 0.0160, 0.0700);
        vec3 sapphireBlue   = vec3(0.0290, 0.0900, 0.2480);
        vec3 iceBlueWisp    = vec3(0.0760, 0.1720, 0.3400);

        vec3 deepBronzeGold = vec3(0.0420, 0.0260, 0.0050);
        vec3 amberGoldWisp  = vec3(0.1680, 0.1100, 0.0210);
        vec3 champGoldCore  = vec3(0.2800, 0.2050, 0.0580);

        float skyMask = smoothstep(0.16, 0.34, uv.y);
        float edgeVoid = 1.0 - smoothstep(0.55, 1.05, length((uv - vec2(0.54, 0.52)) * vec2(1.15, 1.0)));
        float mwVis = (0.36 + 0.64 * uEnergy) * skyMask * (0.25 + 0.75 * edgeVoid);
        float titleGuard = uAspect > 1.1 ? (1.0 - 0.85 * (1.0 - smoothstep(0.14, 0.42, uv.x)) * smoothstep(0.38, 0.62, uv.y)) : 1.0;
        float mwFactor = mwVis * titleGuard;

        col += deepRoyalBlue * wideEnv * (0.18 + 1.05 * blueCloud) * mwFactor;
        col += sapphireBlue * bandEnv * blueCarved * 1.45 * mwFactor;
        col += iceBlueWisp * bandEnv * pow(blueCarved, 1.80) * 1.35 * mwFactor;

        col += deepBronzeGold * goldEnv * (0.14 + 1.05 * goldCloud) * mwFactor;
        col += amberGoldWisp * goldEnv * goldCarved * 1.35 * mwFactor;
        col += champGoldCore * goldEnv * pow(goldCarved, 1.75) * 1.25 * mwFactor;

        float mwStarDensity = clamp((bandEnv * blueCarved + goldEnv * goldCarved) * 1.2 * mwFactor, 0.0, 0.8);
        vec2 starUV = vec2(uv.x * uAspect, uv.y) + vec2(uTime * 0.0012, 0.0);
        vec3 stars = starLayer(starUV, 21.0, 0.011, 1.7, mwStarDensity) * 0.72;
        col += stars * skyMask * (0.45 + 0.55 * uEnergy);

        if (uv.y < 0.24) {
          float refFade = smoothstep(0.0, 0.24, uv.y) * (1.0 - smoothstep(0.18, 0.24, uv.y)) * 0.28;
          col += (deepRoyalBlue * 0.70 + deepBronzeGold * 0.35) * refFade * mwVis;
        }

        col += vec3(0.014, 0.010, 0.008) * exp(-r * 3.2) * (0.12 + 0.88 * uEnergy);
        col += vec3(0.28, 0.20, 0.08) * exp(-r * 3.4) * uFlash;
        fragColor = vec4(col, 1.0);
      }
    `);

    // 2. 13层 3D 粒子主着色器
    partProg = makeProg(`#version 300 es
      precision highp float;
      layout(location=0) in vec3 aPos;
      layout(location=1) in vec3 aCol;
      layout(location=2) in vec4 aMeta;
      uniform mat4 uVP;
      uniform float uTime;
      uniform float uHeight;
      uniform float uBeatPulse;
      uniform float uReflect;
      out vec3 vCol;
      out float vKind;
      out float vAlpha;

      float sstep(float e0, float e1, float x){
        float t = clamp((x - e0) / (e1 - e0), 0.0, 1.0);
        return t * t * (3.0 - 2.0 * t);
      }
      float springVal(float x, float w, float z){
        if (x <= 0.0) return 0.0;
        float wd = w * sqrt(max(0.001, 1.0 - z * z));
        return 1.0 - exp(-z * w * x) * (cos(wd * x) + (z * w / wd) * sin(wd * x));
      }
      vec2 rot2(vec2 v, float a){
        float c = cos(a), s = sin(a);
        return vec2(c * v.x - s * v.y, s * v.x + c * v.y);
      }

      void main() {
        vec3 pos = aPos;
        vec3 col = aCol;
        float sz = aMeta.x;
        float phase = aMeta.y;
        float kind = aMeta.z;
        float aux = aMeta.w;
        float alpha = 1.0;

        const float floorY = -2.65;
        const float baseY = -1.52;
        const float treeH = 4.66;
        const float topY = baseY + treeH + 0.24;

        if (uReflect < 0.0 && ((kind > 2.5 && kind < 4.5) || (kind > 10.5 && kind < 11.5))) {
          gl_Position = vec4(2.0, 2.0, 2.0, 1.0); gl_PointSize = 0.0;
          vAlpha = 0.0; vCol = vec3(0.0); vKind = kind; return;
        }

        float pWeave = clamp((uTime - 2.50) / 5.42, 0.0, 1.0);
        float weaveU = 1.0 - pow(1.0 - pWeave, 1.85);

        float waveGlow = 0.0;
        if (uTime >= 8.0) {
          float barLocal = mod(uTime - 8.0, 2.048);
          float waveU = barLocal * 0.85;
          float uNorm = clamp((pos.y - baseY) / treeH, 0.0, 1.0);
          waveGlow = exp(-pow((uNorm - waveU) * 7.2, 2.0)) * (1.0 - sstep(1.25, 1.9, barLocal));
        }

        if (kind < 0.5) {
          float u = aux;
          float tBirth = 2.52 + (1.0 - pow(max(0.0, 1.0 - u), 1.0 / 1.85)) * 5.38;
          float age = uTime - tBirth;
          if (age <= 0.0) {
            gl_Position = vec4(2.0, 2.0, 2.0, 1.0); gl_PointSize = 0.0;
            vAlpha = 0.0; vCol = vec3(0.0); vKind = 0.0; return;
          }
          float bloom = max(0.0, springVal(age, 14.5, 0.56));
          float settle = clamp(age / 0.68, 0.0, 1.0);
          float inv = 1.0 - (1.0 - pow(1.0 - settle, 3.0));
          pos.xz = rot2(pos.xz * (0.28 + 0.72 * bloom), uTime * 0.36 + inv * 2.2);
          pos.y += inv * (-0.32 + sin(phase * 18.0) * 0.16);

          float birthFlash = exp(-age * 4.5);
          float glint = (phase > 0.78) ? pow(0.5 + 0.5 * sin(uTime * 8.6 + phase * 190.0), 7.0) * 2.8 : 0.0;
          col = mix(col, vec3(1.0, 0.97, 1.0), clamp(birthFlash * 0.82 + glint * 0.58 + waveGlow * 0.52, 0.0, 1.0));
          float tw = 0.58 + 0.42 * sin(uTime * (3.6 + phase * 4.2) + phase * 92.0);
          float apexTame = 1.0 - 0.28 * sstep(0.74, 0.98, u);
          float skirtBoost = (0.092 + 0.132 * pow(1.0 - u, 1.35)) * apexTame;
          col = pow(col, vec3(1.16)) * (skirtBoost + birthFlash * 0.36 + waveGlow * 0.28 + glint * 0.48);
          alpha = sstep(0.0, 0.10, age) * tw;
          sz *= (0.86 + 0.14 * (1.0 - u) + 0.36 * birthFlash + 0.20 * waveGlow + glint * 0.44);
        } else if (kind < 1.5) {
          float u = aux;
          float strand = floor(phase * 4.0);
          if (uTime < 2.48) {
            gl_Position = vec4(2.0, 2.0, 2.0, 1.0); gl_PointSize = 0.0;
            vAlpha = 0.0; vCol = vec3(0.0); vKind = 1.0; return;
          }
          float visible = sstep(u - 0.025, u + 0.015, weaveU);
          if (visible <= 0.001) {
            gl_Position = vec4(2.0, 2.0, 2.0, 1.0); gl_PointSize = 0.0;
            vAlpha = 0.0; vCol = vec3(0.0); vKind = 1.0; return;
          }
          float ang = uTime * 0.46 + (strand - 1.5) * 0.08 * sin(uTime * 0.8);
          pos.xz = rot2(pos.xz, ang);
          pos.y += sin(uTime * 2.8 + u * 20.0 + strand * 1.6) * 0.032;

          float headDist = abs(u - weaveU);
          float headGlow = (uTime < 8.35) ? exp(-headDist * 22.0) * (1.0 - sstep(7.95, 8.35, uTime)) : 0.0;
          if (headGlow > 0.08 && uTime < 8.05) {
            float spray = fract(phase * 37.0) * headGlow;
            pos.xz *= (1.0 + spray * 0.20);
            pos.y -= spray * 0.14;
          }
          float flowSpark = 0.65 + 0.75 * pow(0.5 + 0.5 * sin(u * 26.0 - uTime * 6.0 + strand * 1.6), 3.0);
          col = mix(col, vec3(1.0, 0.99, 0.96), headGlow * 0.90);
          col = pow(col, vec3(1.22)) * (0.18 * flowSpark + headGlow * 1.65 + waveGlow * 0.46);
          alpha = visible * (0.76 + 0.24 * sin(uTime * 5.4 + phase * 62.0));
          sz *= (0.96 + headGlow * 1.35 + waveGlow * 0.24);
        } else if (kind < 2.5) {
          float u = aux;
          float tBirth = 2.66 + (1.0 - pow(max(0.0, 1.0 - u), 1.0 / 1.85)) * 5.24;
          float age = uTime - tBirth;
          if (age <= 0.0) {
            gl_Position = vec4(2.0, 2.0, 2.0, 1.0); gl_PointSize = 0.0;
            vAlpha = 0.0; vCol = vec3(0.0); vKind = 2.0; return;
          }
          float pop = max(0.0, springVal(age, 18.0, 0.48));
          pos.xz = rot2(pos.xz, uTime * 0.36);
          float beatGlow = 1.0 + uBeatPulse * 0.58 + waveGlow * 1.15;
          float tw = 0.58 + 0.65 * pow(0.5 + 0.5 * sin(uTime * (3.8 + phase * 4.5) + phase * 55.0), 2.0);
          col = pow(col, vec3(1.14)) * 2.05 * beatGlow;
          alpha = min(1.0, age * 6.0) * tw;
          sz *= pop * (0.92 + 0.36 * tw + uBeatPulse * 0.18);
        } else if (kind < 3.5) {
          float rDist = length(pos.xz);
          float wakeR = max(0.0, (uTime - 0.96) * 7.2);
          float wake = sstep(rDist - 0.65, rDist + 0.15, wakeR);
          float preDust = exp(-rDist * 0.55) * 0.08;
          float vis = max(preDust, wake);

          float angSpd = 0.08 + 0.45 / (rDist + 0.85);
          pos.xz = rot2(pos.xz, uTime * angSpd * 0.28);

          float swell = sin(rDist * 2.1 - uTime * 2.9) * 0.095 + cos(rDist * 3.8 + pos.x * 0.6 - uTime * 2.1) * 0.042;
          swell *= smoothstep(0.35, 1.8, rDist) * (0.75 + 0.45 * uBeatPulse);

          float ringPhase = mod(max(0.0, uTime - 1.0), 2.048);
          float rWave = ringPhase * 4.6;
          float ringGlow = (uTime >= 1.0) ? exp(-pow((rDist - rWave) * 2.6, 2.0)) * (1.0 - sstep(1.35, 2.04, ringPhase)) : 0.0;
          float imp1 = (uTime > 1.0 && uTime < 3.8) ? exp(-pow((rDist - (uTime - 1.0) * 4.5) * 2.2, 2.0)) * exp(-(uTime - 1.0) * 0.78) : 0.0;
          float imp2 = (uTime > 8.0 && uTime < 11.5) ? exp(-pow((rDist - (uTime - 8.0) * 4.8) * 1.9, 2.0)) * exp(-(uTime - 8.0) * 0.70) : 0.0;
          float totalRing = clamp(ringGlow * 0.85 + imp1 * 1.65 + imp2 * 1.75, 0.0, 2.2);

          pos.y = floorY + swell + totalRing * 0.16;

          float crest = smoothstep(-0.02, 0.11, swell);
          float innerCarpet = exp(-rDist * 0.38);
          float trunkPool = exp(-rDist * 1.15);
          float trunkContrast = 0.52 + 0.48 * sstep(0.25, 1.55, rDist);
          vec3 rippleTint = mix(vec3(0.45, 0.88, 1.0), vec3(1.0, 0.90, 0.58), 0.5 + 0.5 * sin(rDist * 1.8 - uTime * 2.2));
          col = mix(col, rippleTint, clamp(crest * 0.14 + innerCarpet * 0.06 + totalRing * 0.62, 0.0, 1.0));
          col = pow(col, vec3(1.16)) * (0.30 + innerCarpet * 0.18 + trunkPool * 0.05 + crest * 0.24 + totalRing * 1.05) * trunkContrast;
          alpha = vis * (0.78 + 0.22 * sin(uTime * 3.4 + phase * 58.0));
          sz *= (1.14 + innerCarpet * 0.16 + crest * 0.24 + totalRing * 0.58);
        } else if (kind < 4.5) {
          if (aux > 0.65) {
            float isBelt = step(0.90, aux);
            float tw = 0.45 + 0.55 * sin(uTime * (2.2 + phase * 3.8) + phase * 90.0);
            col = pow(col, vec3(1.25)) * (isBelt > 0.5 ? 0.58 : 0.52);
            alpha = tw * (isBelt > 0.5 ? (0.42 + 0.58 * sstep(1.2, 4.5, uTime)) : 1.0);
          } else {
            float fallSpd = 0.22 + aux * 0.55;
            pos.y = mod(pos.y - uTime * fallSpd + 6.5, 13.0) - 6.5;
            pos.x += sin(uTime * 0.68 + phase * 12.0) * 0.36;
            pos.z += cos(uTime * 0.58 + phase * 9.0) * 0.30;
            float snowVis = 0.14 + 0.35 * sstep(2.5, 6.5, uTime) + 0.52 * sstep(7.9, 8.6, uTime);
            col = pow(col, vec3(1.32)) * 0.24;
            alpha = snowVis * (0.60 + 0.40 * sin(uTime * 2.2 + phase * 30.0));
          }
        } else if (kind < 5.5) {
          float isCore = step(0.95, aux);
          float preGlow = sstep(7.25, 8.0, uTime) * 0.35;
          float ignite = (uTime >= 8.0) ? springVal(uTime - 8.0, 15.0, 0.42) : 0.0;
          float burstFlash = (uTime >= 8.0) ? exp(-(uTime - 8.0) * 3.2) * 2.0 : 0.0;
          float vis = max(preGlow, ignite);
          if (vis <= 0.005) {
            gl_Position = vec4(2.0, 2.0, 2.0, 1.0); gl_PointSize = 0.0;
            vAlpha = 0.0; vCol = vec3(0.0); vKind = 5.0; return;
          }
          vec3 rel = pos - vec3(0.0, topY, 0.0);
          if (isCore < 0.5) {
            float ringIdx = floor(aux * 3.0);
            float spin = uTime * (1.45 + ringIdx * 0.60) * (ringIdx == 1.0 ? -1.0 : 1.0);
            rel.xz = rot2(rel.xz, spin);
            if (ringIdx < 0.5) rel.xy = rot2(rel.xy, 0.52);
            else if (ringIdx < 1.5) rel.yz = rot2(rel.yz, -0.66);
            else { rel.xy = rot2(rel.xy, -0.44); rel.yz = rot2(rel.yz, 0.48); }
            rel *= (0.45 + 0.55 * ignite + burstFlash * 0.30);
          }
          pos = vec3(0.0, topY, 0.0) + rel;
          float pulse = 1.0 + uBeatPulse * 0.35 + burstFlash;
          col = pow(col, vec3(1.18)) * (isCore > 0.5 ? 2.35 : 1.18) * pulse;
          alpha = vis * (0.88 + 0.16 * sin(uTime * 5.5 + phase * 20.0));
          sz *= (0.45 + 0.55 * vis) * (1.0 + burstFlash * 0.50 + uBeatPulse * 0.12);
        } else if (kind < 6.5) {
          if (uTime > 1.62) {
            gl_Position = vec4(2.0, 2.0, 2.0, 1.0); gl_PointSize = 0.0;
            vAlpha = 0.0; vCol = vec3(0.0); vKind = 6.0; return;
          }
          float p = clamp(uTime / 1.00, 0.0, 1.0);
          vec3 centerP = vec3(0.0, mix(0.22, floorY + 0.18, pow(p, 1.6)), 0.0);
          float hotCore = exp(-abs(uTime - 1.0) * 8.5);
          float fadeIn = sstep(0.0, 0.10, uTime);
          float fadeOut = 1.0 - sstep(1.02, 1.58, uTime);

          if (aux >= 0.92) {
            float subR = (uTime <= 1.0)
              ? (0.28 + (1.0 - p) * 1.15 + sin(uTime * 9.0 + phase * 18.0) * 0.08)
              : (0.20 + (uTime - 1.0) * 16.5);
            vec3 rp = aPos * subR;
            rp.xz = rot2(rp.xz, uTime * (5.2 + p * 8.0) + phase * 6.28);
            rp.xy = rot2(rp.xy, uTime * 3.1);
            pos = centerP + rp;
            col = mix(col, vec3(1.0, 0.98, 0.92), hotCore * 0.85);
            col = pow(col, vec3(1.16)) * (1.85 + hotCore * 3.4);
            alpha = fadeIn * fadeOut * (0.78 + 0.25 * sin(uTime * 14.0 + phase * 70.0));
            sz *= (1.18 + hotCore * 0.95);
          } else {
            float ringNorm = aux / 0.92;
            float ringIdx = floor(ringNorm * 3.0);
            float subFrac = fract(ringNorm * 3.0);
            float isNode = step(0.84, subFrac);
            float isWake = step(0.62, subFrac) * (1.0 - isNode);
            float wakeLag = isWake * fract(phase * 17.3) * 0.20;
            float tEff = max(0.0, uTime - wakeLag);
            float pEff = clamp(tEff / 1.00, 0.0, 1.0);
            float shEff = 1.0 - pow(pEff, 2.05);

            float radiusScale = (tEff <= 1.0)
              ? (0.08 + shEff * (3.35 + ringIdx * 0.82))
              : (0.08 + (tEff - 1.0) * 15.2 * (0.82 + ringIdx * 0.25));

            float spinSpd = 2.4 + pEff * 6.8;
            vec3 rp = aPos * radiusScale;
            rp.xz = rot2(rp.xz, tEff * spinSpd * (ringIdx == 1.0 ? -1.0 : 1.0) + ringIdx * 1.05);
            if (ringIdx < 0.5) {
              rp.xy = rot2(rp.xy, 0.42 + tEff * 1.25);
            } else if (ringIdx < 1.5) {
              rp.yz = rot2(rp.yz, -0.58 - tEff * 1.45);
            } else {
              rp.xy = rot2(rp.xy, -0.75 + tEff * 1.65);
              rp.yz = rot2(rp.yz, 0.35);
            }
            pos = centerP + rp;

            col = mix(col, vec3(1.0, 0.98, 0.92), hotCore * 0.82 + isNode * 0.45);
            col = pow(col, vec3(1.18)) * (isWake > 0.5 ? 1.15 : (1.95 + isNode * 1.45)) * (1.0 + hotCore * 1.65);
            alpha = fadeIn * fadeOut * (isWake > 0.5 ? 0.68 : 0.94) * (0.80 + 0.22 * sin(uTime * 13.0 + phase * 64.0));
            sz *= (1.22 + hotCore * 0.78 + isNode * 0.88 - isWake * 0.22);
          }
        } else if (kind < 7.5) {
          if (aux < 0.45) {
            float dt = uTime - 1.00;
            if (dt <= 0.0 || dt > 3.0) {
              gl_Position = vec4(2.0, 2.0, 2.0, 1.0); gl_PointSize = 0.0;
              vAlpha = 0.0; vCol = vec3(0.0); vKind = 7.0; return;
            }
            float ringK = floor((aux / 0.45) * 3.0);
            float spd = 1.30 - ringK * 0.24;
            float rad = (1.0 - exp(-dt * 2.5)) * 8.2 * spd + dt * 1.45 * spd;
            vec3 dir = normalize(vec3(aPos.x, 0.0, aPos.z) + vec3(0.0001));
            pos = vec3(dir.x * rad, floorY + 0.08 + ringK * 0.10 + aPos.y * (0.22 + dt * 0.28), dir.z * rad);
            float fade = sstep(0.0, 0.05, dt) * (1.0 - sstep(1.15, 2.95, dt));
            col = pow(col, vec3(1.22)) * 1.55 * fade;
            alpha = fade * (0.82 + 0.24 * sin(uTime * 10.0 + phase * 40.0));
            sz *= (1.22 - 0.50 * sstep(0.0, 2.8, dt));
          } else if (aux >= 0.84) {
            float trailLag = (aux - 0.84) / 0.16;
            float dt = uTime - 8.00 - trailLag * 0.22;
            if (dt <= 0.0 || dt > 4.6) {
              gl_Position = vec4(2.0, 2.0, 2.0, 1.0); gl_PointSize = 0.0;
              vAlpha = 0.0; vCol = vec3(0.0); vKind = 7.0; return;
            }
            float speed = 0.72 + phase * 0.95;
            float rad = (1.0 - exp(-dt * 2.5)) * 10.5 * speed + dt * 1.35 * speed;
            vec3 dir = aPos;
            dir.xz = rot2(dir.xz, dt * 0.34);
            pos = vec3(0.0, topY, 0.0) + dir * rad;
            pos.y -= dt * dt * 0.26;
            float fade = sstep(0.0, 0.04, dt) * (1.0 - sstep(1.6, 4.5, dt));
            float tailFade = pow(1.0 - trailLag, 1.25);
            float sparkle = 0.72 + 0.55 * sin(uTime * 15.0 + phase * 96.0);
            col = mix(col, vec3(1.0, 0.98, 0.94), (1.0 - trailLag) * 0.38);
            col = pow(col, vec3(1.14)) * 1.55 * fade * tailFade * sparkle;
            alpha = fade * tailFade;
            sz *= (1.48 - 0.60 * trailLag) * (1.0 - 0.36 * sstep(0.8, 4.4, dt));
          } else {
            float isRing = step(aux, 0.66);
            float dt = uTime - 8.00;
            if (dt <= 0.0 || dt > 5.0) {
              gl_Position = vec4(2.0, 2.0, 2.0, 1.0); gl_PointSize = 0.0;
              vAlpha = 0.0; vCol = vec3(0.0); vKind = 7.0; return;
            }
            float speed = (isRing > 0.5) ? (0.88 + phase * 0.42) : (0.50 + phase * 1.25);
            float rad = (1.0 - exp(-dt * 2.35)) * (isRing > 0.5 ? 10.8 : 9.8) * speed + dt * 1.25 * speed;
            vec3 dir = aPos;
            dir.xz = rot2(dir.xz, dt * (isRing > 0.5 ? 0.55 : 0.36));
            pos = vec3(0.0, topY, 0.0) + dir * rad;
            pos.y -= dt * dt * (isRing > 0.5 ? 0.08 : 0.18);
            float fade = sstep(0.0, 0.04, dt) * (1.0 - sstep(1.8, 4.9, dt));
            float sparkle = 0.72 + 0.56 * sin(uTime * 14.0 + phase * 88.0);
            col = pow(col, vec3(1.14)) * (isRing > 0.5 ? 1.52 : 1.34) * fade * sparkle;
            alpha = fade;
            sz *= (1.48 - 0.56 * sstep(0.0, 4.8, dt));
          }
        } else if (kind < 8.5) {
          float fwIdx = floor(aux * 4.0);
          float trailLag = fract(aux * 4.0);
          float t0 = (fwIdx < 0.5) ? 9.00 : (fwIdx < 1.5 ? 10.05 : (fwIdx < 2.5 ? 11.10 : 12.10));
          float dt = uTime - t0 - trailLag * 0.16;
          if (dt <= 0.0 || dt > 2.8) {
            gl_Position = vec4(2.0, 2.0, 2.0, 1.0); gl_PointSize = 0.0;
            vAlpha = 0.0; vCol = vec3(0.0); vKind = 8.0; return;
          }
          vec3 origin;
          if (fwIdx < 0.5) origin = vec3(-4.4, 2.8, -3.2);
          else if (fwIdx < 1.5) origin = vec3(4.6, 3.1, -2.8);
          else if (fwIdx < 2.5) origin = vec3(-3.9, 3.4, 3.6);
          else origin = vec3(4.2, 2.6, 3.4);

          float rad = (1.0 - exp(-dt * 2.8)) * (2.6 + phase * 1.1);
          vec3 pOut = origin + aPos * rad;
          pOut.y -= dt * dt * 0.40;
          pos = pOut;

          float fade = sstep(0.0, 0.05, dt) * (1.0 - sstep(1.1, 2.75, dt));
          float tailFade = pow(1.0 - trailLag, 1.25);
          float tw = 0.65 + 0.55 * sin(uTime * 15.0 + phase * 90.0);
          col = pow(col, vec3(1.26)) * 1.38 * fade * tailFade * tw;
          alpha = fade * tailFade;
          sz *= (1.12 - 0.52 * trailLag) * (1.0 - 0.45 * sstep(0.6, 2.7, dt));
        } else if (kind < 9.5) {
          float v = aux;
          float tBirth = 1.05 + v * 1.25;
          float age = uTime - tBirth;
          if (age <= 0.0) {
            gl_Position = vec4(2.0, 2.0, 2.0, 1.0); gl_PointSize = 0.0;
            vAlpha = 0.0; vCol = vec3(0.0); vKind = 9.0; return;
          }
          float settle = clamp(age / 0.62, 0.0, 1.0);
          float inv = 1.0 - (1.0 - pow(1.0 - settle, 3.0));
          pos.xz = rot2(pos.xz * (1.0 + inv * 1.15), uTime * 0.36 + inv * 2.2);
          pos.y -= inv * 0.38;

          float veinPulse = pow(0.5 + 0.5 * sin(v * 14.0 - uTime * 4.4 + phase * 6.28), 3.6);
          float birthFlash = exp(-age * 4.0);
          float topBlend = 1.0 - sstep(0.68, 1.0, v);
          float tw = 0.78 + 0.22 * sin(uTime * 3.0 + phase * 42.0);
          col = mix(col, vec3(1.0, 0.92, 0.54), clamp(birthFlash * 0.65 + veinPulse * 0.48 + waveGlow * 0.60, 0.0, 1.0));
          col = pow(col, vec3(1.24)) * (0.58 + veinPulse * 0.48 + birthFlash * 0.85 + waveGlow * 0.80);
          alpha = sstep(0.0, 0.14, age) * tw * topBlend;
          sz *= (1.06 + 0.35 * birthFlash + 0.24 * veinPulse);
        } else if (kind < 10.5) {
          float seg = floor(aux * 8.0);
          float u = fract(aux * 8.0);
          float tEnable = 2.85 + (1.0 - pow(max(0.0, 1.0 - u), 1.0 / 1.85)) * 5.05;
          float enableVis = sstep(tEnable, tEnable + 0.85, uTime);
          if (enableVis <= 0.002) {
            gl_Position = vec4(2.0, 2.0, 2.0, 1.0); gl_PointSize = 0.0;
            vAlpha = 0.0; vCol = vec3(0.0); vKind = 10.0; return;
          }
          float cycleDur = 2.2 + fract(phase * 13.7) * 1.45;
          float lagSec = seg * 0.042;
          float localT = mod(uTime - lagSec + phase * cycleDur * 3.7, cycleDur);
          float frac = localT / cycleDur;

          float detachTime = uTime - localT;
          vec3 startP = aPos;
          startP.xz = rot2(startP.xz, detachTime * 0.36 + localT * 0.14);

          float totalDrop = max(0.85, startP.y - floorY);
          pos.y = startP.y - totalDrop * pow(frac, 1.24);
          float outFlare = 1.0 + 0.22 * pow(frac, 0.75);
          float sway = (0.04 + 0.16 * frac);
          pos.x = startP.x * outFlare + sin(uTime * 1.8 + phase * 31.4 + frac * 4.5) * sway;
          pos.z = startP.z * outFlare + cos(uTime * 1.5 + phase * 27.1 + frac * 4.0) * sway;

          float lifeEnv = sstep(0.0, 0.10, frac) * (1.0 - sstep(0.80, 1.0, frac));
          float tailFade = pow(1.0 - seg / 8.0, 1.45);
          float climaxRich = 0.62 + 0.58 * sstep(7.9, 8.6, uTime) + uBeatPulse * 0.38;
          float sparkle = 0.68 + 0.52 * sin(uTime * 10.0 + phase * 88.0 - seg * 0.75);
          float isHead = step(seg, 0.5);

          col = mix(col, vec3(1.0, 0.98, 0.90), isHead * 0.65);
          col = pow(col, vec3(1.26)) * (isHead > 0.5 ? 1.75 : 0.72) * climaxRich * sparkle;
          alpha = enableVis * lifeEnv * tailFade;
          sz *= (isHead > 0.5 ? 1.32 : (0.98 - seg * 0.095)) * (0.78 + 0.32 * lifeEnv);
        } else if (kind < 11.5) {
          float u = aux;
          float tBirth = 2.58 + (1.0 - pow(max(0.0, 1.0 - u), 1.0 / 1.85)) * 5.32;
          float age = uTime - tBirth;
          if (age <= 0.0) {
            gl_Position = vec4(2.0, 2.0, 2.0, 1.0); gl_PointSize = 0.0;
            vAlpha = 0.0; vCol = vec3(0.0); vKind = 11.0; return;
          }
          float grow = sstep(0.0, 0.75, age);
          pos.xz = rot2(pos.xz * (0.45 + 0.55 * grow), uTime * 0.24);
          pos.y += sin(uTime * 1.4 + phase * 18.0) * 0.04;
          float apexGuard = 1.0 - 0.55 * sstep(0.68, 0.96, u);
          float breathe = 0.82 + 0.22 * sin(uTime * 2.2 + u * 6.0) + uBeatPulse * 0.16 + waveGlow * 0.35;
          col = pow(col, vec3(1.22)) * 0.0155 * breathe * apexGuard;
          alpha = grow * (0.75 + 0.25 * sin(uTime * 1.8 + phase * 30.0));
          sz *= (0.75 + 0.25 * grow);
        } else {
          float u = aux;
          float tBirth = 2.45 + (1.0 - pow(max(0.0, 1.0 - u), 1.0 / 1.85)) * 5.45;
          float age = uTime - tBirth;
          if (age <= 0.0) {
            gl_Position = vec4(2.0, 2.0, 2.0, 1.0); gl_PointSize = 0.0;
            vAlpha = 0.0; vCol = vec3(0.0); vKind = 12.0; return;
          }
          float settle = sstep(0.0, 0.55, age);
          pos.xz = rot2(pos.xz * (0.65 + 0.35 * settle), uTime * 0.62 - u * 1.2);
          float riseWave = pow(0.5 + 0.5 * sin(u * 16.0 - uTime * 4.8 + phase * 6.28), 3.2);
          float birthFlash = exp(-age * 4.0);
          float apexTame = 1.0 - 0.38 * sstep(0.72, 0.98, u);
          float tw = 0.68 + 0.32 * sin(uTime * 4.6 + phase * 74.0);
          col = mix(col, vec3(1.0, 0.98, 0.96), clamp(birthFlash * 0.65 + riseWave * 0.35, 0.0, 1.0));
          col = pow(col, vec3(1.16)) * (0.14 + riseWave * 0.24 + birthFlash * 0.45 + uBeatPulse * 0.14 + waveGlow * 0.28) * apexTame;
          alpha = settle * tw;
          sz *= (0.92 + riseWave * 0.36 + birthFlash * 0.35);
        }

        if (uReflect < 0.0) {
          if (pos.y < floorY) {
            gl_Position = vec4(2.0, 2.0, 2.0, 1.0); gl_PointSize = 0.0;
            vAlpha = 0.0; vCol = vec3(0.0); vKind = kind; return;
          }
          float hAbove = pos.y - floorY;
          pos.y = floorY - hAbove;
          float rDist = length(pos.xz);
          float rip = sin(rDist * 3.8 - uTime * 3.4 + hAbove * 2.4) * (0.028 + 0.020 * hAbove);
          pos.x += rip;
          pos.z += rip * 0.7;
          alpha *= 0.34 * exp(-hAbove * 0.30);
          if (kind > 1.5 && kind < 2.5) alpha *= 0.38;
        }

        vec4 clip = uVP * vec4(pos, 1.0);
        gl_Position = clip;
        float dist = max(clip.w, 0.38);
        vCol = col;
        vKind = kind;
        vAlpha = alpha;
        float starMaxPt = mix(92.0, 175.0, sstep(4.2, 9.6, dist));
        float maxPt = (kind > 1.5 && kind < 2.5) ? starMaxPt
                    : (kind > 6.5 && kind < 8.5) ? 36.0
                    : (kind > 2.5 && kind < 3.5) ? 22.0
                    : 180.0;
        float minPt = (kind > 6.5 && kind < 8.5) ? 3.8
                    : (kind > 2.5 && kind < 3.5) ? 3.2
                    : (kind > 3.5 && kind < 4.5) ? 1.4
                    : 1.85;
        gl_PointSize = clamp(sz * (uHeight * 0.52) / dist, minPt, maxPt);
      }
    `, `#version 300 es
      precision highp float;
      in vec3 vCol;
      in float vKind;
      in float vAlpha;
      out vec4 fragColor;
      void main() {
        if (vAlpha <= 0.002) discard;
        vec2 p = gl_PointCoord * 2.0 - 1.0;
        float r2 = dot(p, p);
        if (r2 > 1.0) discard;
        float r = sqrt(r2);

        float shape = 0.0;
        if (vKind > 4.5 && vKind < 5.5) {
          float core = exp(-r * 6.8);
          float ray1 = exp(-abs(p.x) * 22.0) * exp(-abs(p.y) * 1.45);
          float ray2 = exp(-abs(p.y) * 22.0) * exp(-abs(p.x) * 1.45);
          vec2 rp = mat2(0.7071, -0.7071, 0.7071, 0.7071) * p;
          float ray3 = exp(-abs(rp.x) * 26.0) * exp(-abs(rp.y) * 2.2) * 0.85;
          float ray4 = exp(-abs(rp.y) * 26.0) * exp(-abs(rp.x) * 2.2) * 0.85;
          shape = clamp(core * 1.9 + (ray1 + ray2 + ray3 + ray4) * 1.35, 0.0, 3.2);
        } else if (vKind > 1.5 && vKind < 2.5) {
          float edgeFade = smoothstep(1.0, 0.68, r);
          float core = exp(-r * 11.5);
          float innerGlow = exp(-r * 5.8) * 0.28;
          float r1 = exp(-abs(p.x) * 38.0) * exp(-abs(p.y) * 1.10);
          float r2 = exp(-abs(p.y) * 38.0) * exp(-abs(p.x) * 1.10);
          vec2 rp = mat2(0.7071, -0.7071, 0.7071, 0.7071) * p;
          float r3 = exp(-abs(rp.x) * 44.0) * exp(-abs(rp.y) * 1.65) * 0.85;
          float r4 = exp(-abs(rp.y) * 44.0) * exp(-abs(rp.x) * 1.65) * 0.85;
          shape = clamp((core * 2.95 + innerGlow + (r1 + r2 + r3 + r4) * 1.95) * edgeFade, 0.0, 4.2);
        } else if (vKind > 2.5 && vKind < 3.5) {
          float core = exp(-r2 * 7.8);
          float glow = exp(-r * 4.2) * 0.30;
          float rim = smoothstep(1.0, 0.42, r) * 0.14;
          shape = core * 1.18 + glow + rim;
        } else if (vKind > 6.5 && vKind < 8.5) {
          float core = exp(-r2 * 7.6);
          float glow = exp(-r * 4.0) * 0.34;
          float glint = (exp(-abs(p.x) * 20.0) * exp(-abs(p.y) * 2.4) + exp(-abs(p.y) * 20.0) * exp(-abs(p.x) * 2.4)) * 0.52;
          shape = core * 1.32 + glow + glint;
        } else if (vKind > 3.5 && vKind < 4.5) {
          float core = exp(-r2 * 5.2);
          float disc = smoothstep(1.0, 0.18, r) * 0.44;
          shape = core * 1.15 + disc * 0.58;
        } else if (vKind > 11.5) {
          float core = exp(-r2 * 8.2);
          float glow = exp(-r * 3.8) * 0.38;
          shape = core * 1.20 + glow;
        } else if (vKind > 10.5) {
          float puff = exp(-r2 * 3.8) * smoothstep(1.0, 0.12, r);
          shape = puff;
        } else if (vKind > 9.5) {
          float core = exp(-r2 * 8.2);
          float vStreak = exp(-abs(p.x) * 22.0) * exp(-abs(p.y) * 1.10) * 1.10;
          float hGlint = exp(-abs(p.y) * 22.0) * exp(-abs(p.x) * 4.2) * 0.55;
          shape = core * 1.35 + vStreak + hGlint;
        } else {
          float core = exp(-r2 * 13.5);
          float glow = exp(-r * 5.0) * 0.28;
          float micro = (exp(-abs(p.x) * 22.0) * exp(-abs(p.y) * 5.5) + exp(-abs(p.y) * 22.0) * exp(-abs(p.x) * 5.5)) * 0.22;
          shape = core + glow + micro;
        }
        fragColor = vec4(vCol * shape * vAlpha, 1.0);
      }
    `);

    // 3. 高斯模糊着色器
    blurProg = makeProg(`#version 300 es
      layout(location=0) in vec2 p; out vec2 uv;
      void main(){ uv = p * 0.5 + 0.5; gl_Position = vec4(p, 0.0, 1.0); }
    `, `#version 300 es
      precision highp float;
      in vec2 uv; out vec4 fragColor;
      uniform sampler2D uTex;
      uniform vec2 uDir;
      uniform float uThresh;
      vec3 sampleC(vec2 c){
        vec3 v = texture(uTex, c).rgb;
        if (uThresh > 0.0) {
          float l = dot(v, vec3(0.2126, 0.7152, 0.0722));
          v *= max(0.0, l - uThresh) / max(l, 0.0001);
        }
        return v;
      }
      void main() {
        vec3 sum = sampleC(uv) * 0.227027;
        sum += sampleC(uv + uDir * 1.384615) * 0.316216;
        sum += sampleC(uv - uDir * 1.384615) * 0.316216;
        sum += sampleC(uv + uDir * 3.230769) * 0.070270;
        sum += sampleC(uv - uDir * 3.230769) * 0.070270;
        fragColor = vec4(sum, 1.0);
      }
    `);

    // 4. 合成后处理着色器（ACES Tonemap + 辉光 + 星芒耀斑）
    compProg = makeProg(`#version 300 es
      layout(location=0) in vec2 p; out vec2 uv;
      void main(){ uv = p * 0.5 + 0.5; gl_Position = vec4(p, 0.0, 1.0); }
    `, `#version 300 es
      precision highp float;
      in vec2 uv; out vec4 fragColor;
      uniform sampler2D uScene;
      uniform sampler2D uBloom1;
      uniform sampler2D uBloom2;
      uniform sampler2D uFlare;
      uniform float uTime;
      vec3 aces(vec3 x){
        return clamp((x * (2.51 * x + 0.03)) / (x * (2.43 * x + 0.59) + 0.14), 0.0, 1.0);
      }
      float hash12(vec2 p){
        vec3 p3 = fract(vec3(p.xyx) * 0.1031);
        p3 += dot(p3, p3.yzx + 33.33);
        return fract((p3.x + p3.y) * p3.z);
      }
      void main(){
        vec3 hdr = texture(uScene, uv).rgb;
        vec3 b1 = texture(uBloom1, uv).rgb;
        vec3 b2 = texture(uBloom2, uv).rgb;
        vec3 fl = texture(uFlare, uv).rgb;
        vec3 col = hdr + b1 * 0.42 + b2 * 0.30 + fl * vec3(1.14, 0.94, 0.72) * 0.20;
        col = aces(col * 1.08);
        col = pow(col, vec3(1.0 / 2.2));
        vec2 v = uv - 0.5;
        col *= 1.0 - dot(v, v) * 0.22;
        float r1 = hash12(gl_FragCoord.xy + fract(uTime * 17.3) * 100.0);
        float r2 = hash12(gl_FragCoord.xy + fract(uTime * 31.7) * 100.0 + 47.0);
        col += (r1 + r2 - 1.0) * (1.2 / 255.0);
        fragColor = vec4(clamp(col, 0.0, 1.0), 1.0);
      }
    `);

    // =====================================================================
    // 构建 13 层粒子数据
    // =====================================================================
    const rng = mulberry32(20261225);
    const positions = [], colors = [], metas = [];
    function pushP(x, y, z, r, g, b, size, kind, aux) {
      positions.push(x, y, z);
      colors.push(r, g, b);
      metas.push(size, rng(), kind, aux);
    }

    const floorY = -2.65;
    const baseY = -1.52;
    const treeH = 4.66;
    const maxR = 3.08;
    const topY = baseY + treeH + 0.24;
    const tiers = 9;

    function treeProfileR(u) {
      return Math.pow(Math.max(0.0, 1.0 - u * 0.96), 1.58) * maxR + 0.12;
    }

    // Layer 1 (Kind 0): 9层树枝 + 针叶
    for (let tIdx = 0; tIdx < tiers; tIdx++) {
      const uTier = tIdx / (tiers - 0.55);
      const tierMaxR = treeProfileR(uTier);
      const branchCount = Math.max(8, Math.round(26 - uTier * 18));
      const tierWeight = Math.pow(1.0 - uTier * 0.78, 1.50);
      const ptsPerBranch = Math.max(360, Math.round(4700 * tierWeight * densityScale));
      const tierY0 = baseY + uTier * treeH + 0.20 * (1.0 - uTier);

      for (let bIdx = 0; bIdx < branchCount; bIdx++) {
        const baseAng = (bIdx / branchCount) * Math.PI * 2 + tIdx * 0.618 * Math.PI + (rng() - 0.5) * 0.10;
        const bLen = tierMaxR * (0.94 + rng() * 0.14);
        const swirlSweep = 0.44 + rng() * 0.14;

        for (let k = 0; k < ptsPerBranch; k++) {
          const s = Math.pow(rng(), 0.68);
          const rad = 0.06 + s * bLen;
          const ang = baseAng + s * swirlSweep;
          const catenaryDrop = (-0.42 * Math.sin(s * Math.PI * 0.78) + 0.11 * Math.pow(s, 3.0)) * (1.0 - uTier * 0.52);
          const bx = Math.cos(ang) * rad;
          const bz = Math.sin(ang) * rad;
          const by = tierY0 + catenaryDrop;

          const tx = Math.cos(ang), tz = Math.sin(ang);
          const sx = -tz, sz = tx;
          const isSpine = k < ptsPerBranch * 0.42;
          let px, py, pz, cr, cg, cb, szP;

          if (isSpine) {
            const crestSpread = (0.030 + 0.072 * Math.sin(s * Math.PI)) * (1.0 - uTier * 0.45);
            const jitter = (rng() - 0.5) * crestSpread;
            px = bx + sx * jitter;
            pz = bz + sz * jitter;
            py = by + 0.045 + (rng() - 0.5) * 0.032;
            const spRoll = rng();
            if (s > 0.42 && spRoll < 0.50) {
              const lav = rng() < 0.48;
              cr = lav ? 0.90 : 1.00; cg = lav ? 0.80 : 0.98; cb = 1.00;
            } else if (spRoll < 0.70) {
              cr = 1.00; cg = 0.95; cb = 0.88;
            } else if (spRoll < 0.82) {
              cr = 1.00; cg = 0.78; cb = 0.26;
            } else if (spRoll < 0.93) {
              cr = 1.00; cg = 0.42; cb = 0.78;
            } else {
              cr = 0.30; cg = 0.78; cb = 1.00;
            }
            const tipBoost = 1.16 + 0.42 * Math.pow(s, 1.4);
            cr *= tipBoost; cg *= tipBoost; cb *= tipBoost;
            szP = (0.020 + rng() * 0.039 * (0.72 + 0.48 * s)) * ptBoost;
          } else {
            const sideSign = k % 2 === 0 ? 1.0 : -1.0;
            const needleLen = (0.11 + 0.32 * Math.sin(s * Math.PI * 0.90 + 0.14)) * (1.0 - uTier * 0.48);
            const nFrac = Math.pow(rng(), 0.68);
            const fwd = nFrac * needleLen * 0.56;
            const lat = sideSign * nFrac * needleLen * 0.86;
            const vDrop = -nFrac * needleLen * 0.34 + (rng() - 0.5) * 0.038;

            px = bx + tx * fwd + sx * lat;
            pz = bz + tz * fwd + sz * lat;
            py = by + vDrop;

            const shade = 0.60 + 0.40 * (1.0 - nFrac * 0.42);
            const cRoll = rng();
            if (nFrac > 0.74 && cRoll < 0.40) { cr = 0.94; cg = 0.84; cb = 1.00; }
            else if (cRoll < 0.40) { cr = 1.00; cg = 0.72 + rng() * 0.16; cb = 0.18 + rng() * 0.16; }
            else if (cRoll < 0.60) { cr = 1.00; cg = 0.94; cb = 0.82; }
            else if (cRoll < 0.76) { cr = 1.00; cg = 0.38 + rng() * 0.18; cb = 0.74 + rng() * 0.14; }
            else if (cRoll < 0.84) { cr = 0.84; cg = 0.46; cb = 1.00; }
            else if (cRoll < 0.92) { cr = 0.24; cg = 0.72; cb = 1.00; }
            else if (cRoll < 0.97) { cr = 0.24; cg = 0.96; cb = 0.78; }
            else { cr = 1.00; cg = 0.48; cb = 0.28; }
            cr *= shade; cg *= shade; cb *= shade;
            szP = (0.015 + rng() * 0.030) * ptBoost;
          }
          const uNorm = clamp((py - baseY) / treeH, 0.005, 0.995);
          pushP(px, py, pz, cr, cg, cb, szP, 0.0, uNorm);
        }
      }
    }

    // Layer 1B: 内部丰满度填充
    const nFiller = Math.round(110000 * densityScale);
    for (let i = 0; i < nFiller; i++) {
      const u = Math.pow(rng(), 1.48) * 0.88 + 0.02;
      const maxAtU = treeProfileR(u);
      const rFrac = 0.14 + 0.62 * Math.sqrt(rng());
      const rad = maxAtU * rFrac;
      const whorlArm = i % 7;
      const theta = (whorlArm / 7) * Math.PI * 2 + u * 9.5 + (rng() - 0.5) * 0.78;
      const droop = -0.18 * rFrac * (1.0 - u * 0.5);
      const px = Math.cos(theta) * rad;
      const pz = Math.sin(theta) * rad;
      const py = baseY + u * treeH + droop + (rng() - 0.5) * 0.18;

      const depthShade = 0.52 + 0.32 * rFrac;
      const cp = rng();
      let cr, cg, cb;
      if (cp < 0.44) { cr = 1.00; cg = 0.70 + rng() * 0.14; cb = 0.18 + rng() * 0.12; }
      else if (cp < 0.64) { cr = 1.00; cg = 0.40 + rng() * 0.16; cb = 0.76 + rng() * 0.12; }
      else if (cp < 0.80) { cr = 0.24; cg = 0.72; cb = 1.00; }
      else if (cp < 0.92) { cr = 1.00; cg = 0.92; cb = 0.82; }
      else { cr = 0.84; cg = 0.48; cb = 1.00; }
      pushP(px, py, pz, cr * depthShade, cg * depthShade, cb * depthShade, (0.017 + rng() * 0.029) * ptBoost, 0.0, clamp(u, 0.01, 0.96));
    }

    // Layer 2 (Kind 1): 流光螺旋彩带
    const nPerStrand = Math.round(18000 * densityScale);
    for (let strand = 0; strand < 4; strand++) {
      const offset = strand * (Math.PI * 0.5);
      for (let i = 0; i < nPerStrand; i++) {
        const u = i / nPerStrand;
        const theta = u * 4.5 * Math.PI * 2 + offset;
        const tierWave = Math.sin(u * tiers * Math.PI * 2);
        const scatter = Math.pow(rng(), 2.1) * 0.105 * (rng() < 0.5 ? -1 : 1);
        const rad = treeProfileR(u) * (1.03 + 0.05 * tierWave) + scatter;
        const y = baseY + u * treeH + tierWave * 0.045 + (rng() - 0.5) * 0.050;
        const ph = (strand + rng() * 0.96) / 4.0;
        positions.push(Math.cos(theta) * rad, y, Math.sin(theta) * rad);
        const jewelSpark = rng();
        if (jewelSpark < 0.14) {
          const j = Math.floor(rng() * 4);
          if (j === 0) colors.push(0.32, 0.80, 1.0);
          else if (j === 1) colors.push(1.0, 0.40, 0.76);
          else if (j === 2) colors.push(0.84, 0.48, 1.0);
          else colors.push(0.28, 0.96, 0.80);
        } else if (strand === 0) colors.push(1.0, 0.98, 1.0);
        else if (strand === 1) colors.push(0.86, 0.76, 1.0);
        else if (strand === 2) colors.push(1.0, 0.78 + rng() * 0.16, 0.24);
        else colors.push(0.76, 0.90, 1.0);
        metas.push((0.018 + rng() * 0.034) * ptBoost, ph, 1.0, u);
      }
    }

    // Layer 3 (Kind 2): 310 颗施华洛世奇八芒星闪烁（100%保留）
    for (let i = 0; i < 310; i++) {
      const isHero = i < 64;
      const tIdx = Math.floor(Math.pow(rng(), 1.42) * tiers);
      const uTier = tIdx / (tiers - 0.55);
      const u = clamp(uTier + (rng() - 0.5) * 0.042, 0.02, 0.94);
      const theta = rng() * Math.PI * 2;
      const rad = treeProfileR(u) * (0.95 + rng() * 0.13);
      const pal = i % 10;
      let r, g, b;
      if (pal === 0 || pal === 3) { r = 1.00; g = 0.38; b = 0.76; }
      else if (pal === 5 || pal === 8) { r = 1.00; g = 0.58; b = 0.86; }
      else if (pal === 1 || pal === 6) { r = 1.00; g = 0.99; b = 1.00; }
      else if (pal === 2 || pal === 7) { r = 1.00; g = 0.82; b = 0.28; }
      else if (pal === 4) { r = 0.30; g = 0.80; b = 1.00; }
      else { r = 0.88; g = 0.64; b = 1.00; }
      const sz = isHero ? (0.42 + Math.pow(rng(), 1.38) * 0.30) : (0.16 + Math.pow(rng(), 1.75) * 0.24);
      pushP(Math.cos(theta) * rad, baseY + u * treeH, Math.sin(theta) * rad, r, g, b, sz, 2.0, u);
    }

    // Layer 4 (Kind 3): 底部蓝金星海
    const nSea = Math.round(62000 * densityScale);
    const nSeaCore = Math.round(nSea * 0.71);
    for (let i = 0; i < nSea; i++) {
      let dist, theta, bandType = 0;
      if (i < nSeaCore) {
        dist = Math.min(13.0, Math.sqrt(-Math.log(1.0 - rng() * 0.996)) * 3.15);
        theta = rng() * Math.PI * 2;
        const swirlVal = Math.sin(theta * 2.0 + dist * 1.28);
        bandType = swirlVal + (rng() - 0.5) * 0.26 > -0.04 ? 1 : 0;
      } else {
        const arm = i % 4;
        dist = Math.min(13.2, 0.55 + Math.sqrt(-Math.log(1.0 - rng() * 0.994)) * 3.85);
        theta = arm * (Math.PI * 0.5) + dist * 0.66 + (rng() - 0.5) * (0.62 + dist * 0.09);
        bandType = arm % 2 === 0 ? 1 : 0;
      }
      const fade = Math.max(0.20, Math.exp(-dist * 0.130));
      const cPick = rng();
      let cr, cg, cb;
      if (bandType === 1) {
        if (cPick < 0.46) { cr = 0.08; cg = 0.46; cb = 1.00; }
        else if (cPick < 0.78) { cr = 0.22; cg = 0.78; cb = 1.00; }
        else if (cPick < 0.90) { cr = 0.78; cg = 0.92; cb = 1.00; }
        else { cr = 1.00; cg = 0.48; cb = 0.82; }
      } else {
        if (cPick < 0.60) { cr = 1.00; cg = 0.76; cb = 0.22; }
        else if (cPick < 0.84) { cr = 1.00; cg = 0.95; cb = 0.86; }
        else if (cPick < 0.94) { cr = 0.22; cg = 0.72; cb = 1.00; }
        else { cr = 1.00; cg = 0.46; cb = 0.80; }
      }
      pushP(Math.cos(theta) * dist, floorY, Math.sin(theta) * dist, cr * fade, cg * fade, cb * fade, (0.044 + rng() * 0.068) * ptBoost, 3.0, dist);
    }

    // Layer 5 (Kind 4): 星空光斑与飘雪
    for (let i = 0; i < 110; i++) {
      const th = rng() * Math.PI * 2;
      const ph = Math.acos(2 * rng() - 1);
      const rr = 17.5 + rng() * 13.5;
      const cp = rng();
      let cr, cg, cb;
      if (cp < 0.38) { cr = 1.0; cg = 0.84; cb = 0.42; }
      else if (cp < 0.72) { cr = 0.34; cg = 0.80; cb = 1.0; }
      else if (cp < 0.88) { cr = 1.0; cg = 0.54; cb = 0.84; }
      else { cr = 1.0; cg = 0.97; cb = 0.95; }
      pushP(rr * Math.sin(ph) * Math.cos(th), Math.abs(rr * Math.cos(ph)) - 2.0, rr * Math.sin(ph) * Math.sin(th), cr, cg, cb, 0.085 + rng() * 0.115, 4.0, 0.82);
    }
    for (let i = 0; i < 135; i++) {
      const sz = 0.095 + rng() * 0.145;
      const cp = rng();
      let cr, cg, cb;
      if (cp < 0.42) { cr = 1.0; cg = 0.82; cb = 0.34; }
      else if (cp < 0.74) { cr = 0.28; cg = 0.78; cb = 1.0; }
      else if (cp < 0.90) { cr = 1.0; cg = 0.50; cb = 0.82; }
      else { cr = 1.0; cg = 0.97; cb = 0.92; }
      pushP((rng() - 0.5) * 21.0, (rng() - 0.5) * 13.5, (rng() - 0.5) * 16.5, cr, cg, cb, sz, 4.0, rng() * 0.55);
    }

    // Layer 6 (Kind 5): 树顶钻石星冠与三环星仪
    pushP(0, topY, 0, 1.0, 0.99, 0.96, 1.72, 5.0, 0.99);
    pushP(0, topY, 0, 1.0, 0.82, 0.34, 0.98, 5.0, 0.99);
    pushP(0, topY, 0, 0.56, 0.90, 1.00, 0.58, 5.0, 0.99);
    for (let i = 0; i < 640; i++) {
      const a = (i / 640) * Math.PI * 2;
      const rad = 0.32 + (rng() - 0.5) * 0.024;
      const isIce = i % 6 === 0;
      pushP(Math.cos(a) * rad, topY + Math.sin(a) * rad, (rng() - 0.5) * 0.04, isIce ? 0.62 : 1.00, isIce ? 0.92 : 0.96, isIce ? 1.00 : 0.90, 0.025 + rng() * 0.024, 5.0, 0.98);
    }
    for (let ring = 0; ring < 3; ring++) {
      const rad = 0.48 + ring * 0.21;
      const nPts = 520;
      for (let i = 0; i < nPts; i++) {
        const a = (i / nPts) * Math.PI * 2;
        const isJewel = i % 44 === 0;
        const cp = rng();
        let cr, cg, cb;
        if (ring === 1) {
          if (isJewel) { cr = 0.78; cg = 0.97; cb = 1.00; }
          else if (cp < 0.65) { cr = 0.22; cg = 0.84; cb = 1.00; }
          else { cr = 0.42; cg = 0.92; cb = 1.00; }
        } else {
          if (isJewel) { cr = 1.00; cg = 0.98; cb = 0.92; }
          else if (cp < 0.32) { cr = 1.00; cg = 0.95; cb = 0.86; }
          else { cr = 1.00; cg = 0.79; cb = 0.26; }
        }
        pushP(Math.cos(a) * rad, topY + (rng() - 0.5) * 0.026, Math.sin(a) * rad, cr, cg, cb, isJewel ? 0.046 + rng() * 0.026 : 0.025 + rng() * 0.025, 5.0, (ring + 0.25) / 3.0);
      }
    }

    // Layer 7 (Kind 6): 0~1.5s 开场星环汇聚
    const ringRailPts = Math.round(7600 * densityScale);
    const ringWakePts = Math.round(2600 * densityScale);
    for (let ring = 0; ring < 3; ring++) {
      for (let i = 0; i < ringRailPts; i++) {
        const a = (i / ringRailPts) * Math.PI * 2 + (rng() - 0.5) * 0.003;
        const subBand = i % 5;
        const railOffset = subBand === 0 ? 0.0 : subBand === 1 ? 0.042 : subBand === 2 ? -0.042 : (rng() - 0.5) * 0.058;
        const rad = 1.0 + railOffset + (rng() - 0.5) * 0.014;
        const yJit = (rng() - 0.5) * (subBand < 3 ? 0.018 : 0.048);
        const cp = rng();
        let cr, cg, cb;
        if (cp < 0.46) { cr = 1.00; cg = 0.78; cb = 0.24; }
        else if (cp < 0.74) { cr = 1.00; cg = 0.97; cb = 0.92; }
        else if (cp < 0.84) { cr = 0.88; cg = 0.66; cb = 1.00; }
        else if (cp < 0.92) { cr = 0.34; cg = 0.84; cb = 1.00; }
        else { cr = 1.00; cg = 0.44; cb = 0.78; }
        pushP(Math.cos(a) * rad, yJit, Math.sin(a) * rad, cr, cg, cb, (0.025 + rng() * 0.032) * ptBoost, 6.0, ((ring + rng() * 0.58) / 3.0) * 0.92);
      }
      for (let i = 0; i < ringWakePts; i++) {
        const a = rng() * Math.PI * 2;
        const rad = 1.0 + (rng() - 0.42) * 0.18;
        const yJit = (rng() - 0.5) * 0.13;
        const cp = rng();
        const cr = cp < 0.52 ? 1.0 : cp < 0.78 ? 0.86 : 0.38;
        const cg = cp < 0.52 ? 0.82 : cp < 0.78 ? 0.70 : 0.84;
        const cb = cp < 0.52 ? 0.28 : 1.0;
        pushP(Math.cos(a) * rad, yJit, Math.sin(a) * rad, cr, cg, cb, (0.022 + rng() * 0.032) * ptBoost, 6.0, ((ring + 0.64 + rng() * 0.18) / 3.0) * 0.92);
      }
      for (let n = 0; n < 12; n++) {
        const a0 = (n / 12) * Math.PI * 2;
        for (let j = 0; j < 40; j++) {
          const isRadialSpike = j % 2 === 0;
          const s = rng() - 0.5;
          const a = a0 + (isRadialSpike ? s * 0.006 : s * 0.024);
          const rad = 1.0 + (isRadialSpike ? s * 0.11 : s * 0.012);
          const yJit = (rng() - 0.5) * 0.018;
          const isJewel = n % 2 === 1;
          const cr = isJewel ? (ring === 0 ? 1.0 : ring === 1 ? 0.36 : 0.88) : 1.0;
          const cg = isJewel ? (ring === 0 ? 0.46 : ring === 1 ? 0.86 : 0.64) : 0.98;
          const cb = isJewel ? (ring === 0 ? 0.78 : 1.0) : 0.90;
          pushP(Math.cos(a) * rad, yJit, Math.sin(a) * rad, cr, cg, cb, 0.020 + rng() * 0.032, 6.0, ((ring + 0.86 + rng() * 0.12) / 3.0) * 0.92);
        }
      }
    }
    for (let i = 0; i < 2400; i++) {
      const u = rng() * 2 - 1;
      const th = rng() * Math.PI * 2;
      const s = Math.sqrt(1 - u * u);
      const rr = Math.pow(rng(), 0.75);
      const cp = rng();
      const cr = cp < 0.55 ? 1.0 : cp < 0.82 ? 1.0 : 0.84;
      const cg = cp < 0.55 ? 0.84 : cp < 0.82 ? 0.98 : 0.78;
      const cb = cp < 0.55 ? 0.30 : cp < 0.82 ? 0.92 : 1.0;
      pushP(s * Math.cos(th) * rr, u * rr * 0.65, s * Math.sin(th) * rr, cr, cg, cb, 0.022 + rng() * 0.036, 6.0, 0.96);
    }

    // Layer 8 (Kind 7): 1s 冲击波 + 8s 树冠超新星爆发
    const nShock1 = Math.round(12000 * densityScale);
    for (let i = 0; i < nShock1; i++) {
      const a = rng() * Math.PI * 2;
      const sub = rng();
      const cp = rng();
      let cr, cg, cb;
      if (cp < 0.48) { cr = 1.00; cg = 0.80; cb = 0.26; }
      else if (cp < 0.78) { cr = 1.00; cg = 0.97; cb = 0.90; }
      else if (cp < 0.88) { cr = 0.88; cg = 0.72; cb = 1.00; }
      else if (cp < 0.95) { cr = 0.38; cg = 0.84; cb = 1.00; }
      else { cr = 1.00; cg = 0.48; cb = 0.78; }
      pushP(Math.cos(a), (rng() - 0.5) * 0.44, Math.sin(a), cr, cg, cb, 0.024 + rng() * 0.038, 7.0, sub * 0.44);
    }
    const nShockHalo = Math.round(5000 * densityScale);
    for (let i = 0; i < nShockHalo; i++) {
      const a = rng() * Math.PI * 2;
      const tilt = i < nShockHalo / 2 ? Math.sin(a) * 0.24 + (rng() - 0.5) * 0.14 : Math.cos(a) * -0.44 + (rng() - 0.5) * 0.14;
      const cp = rng();
      let cr, cg, cb;
      if (cp < 0.45) { cr = 1.00; cg = 0.82; cb = 0.26; }
      else if (cp < 0.74) { cr = 1.00; cg = 0.98; cb = 0.94; }
      else if (cp < 0.87) { cr = 1.00; cg = 0.46; cb = 0.80; }
      else { cr = 0.34; cg = 0.82; cb = 1.00; }
      pushP(Math.cos(a), tilt, Math.sin(a), cr, cg, cb, 0.062 + rng() * 0.086, 7.0, 0.56);
    }
    const nShockOrb = Math.round(6500 * densityScale);
    for (let i = 0; i < nShockOrb; i++) {
      const u = rng() * 2 - 1;
      const th = rng() * Math.PI * 2;
      const s = Math.sqrt(1 - u * u);
      const cp = rng();
      let cr, cg, cb;
      if (cp < 0.36) { cr = 1.00; cg = 0.80; cb = 0.24; }
      else if (cp < 0.62) { cr = 1.00; cg = 0.97; cb = 0.92; }
      else if (cp < 0.78) { cr = 1.00; cg = 0.42; cb = 0.78; }
      else if (cp < 0.90) { cr = 0.30; cg = 0.82; cb = 1.00; }
      else { cr = 0.86; cg = 0.56; cb = 1.00; }
      pushP(s * Math.cos(th), u, s * Math.sin(th), cr, cg, cb, 0.062 + rng() * 0.094, 7.0, 0.74);
    }
    const nJets = Math.round(900 * densityScale);
    for (let rIdx = 0; rIdx < nJets; rIdx++) {
      const u = rng() * 2 - 1;
      const th = rng() * Math.PI * 2;
      const s = Math.sqrt(1 - u * u);
      const dx = s * Math.cos(th), dy = u * 0.82 + 0.14, dz = s * Math.sin(th);
      const rayPhase = rng();
      const cp = rng();
      let cr, cg, cb;
      if (cp < 0.40) { cr = 1.00; cg = 0.82; cb = 0.26; }
      else if (cp < 0.66) { cr = 1.00; cg = 0.98; cb = 0.94; }
      else if (cp < 0.82) { cr = 1.00; cg = 0.44; cb = 0.78; }
      else if (cp < 0.92) { cr = 0.32; cg = 0.84; cb = 1.00; }
      else { cr = 0.86; cg = 0.56; cb = 1.00; }
      for (let seg = 0; seg < 8; seg++) {
        const lag = seg / 8.0;
        positions.push(dx, dy, dz);
        colors.push(cr, cg, cb);
        metas.push(0.052 + (1.0 - lag) * 0.068, rayPhase, 7.0, 0.842 + lag * 0.152);
      }
    }

    // Layer 9 (Kind 8): 4 朵背景烟花
    for (let fw = 0; fw < 4; fw++) {
      const rays = Math.round(280 * densityScale), perRay = 10;
      for (let rIdx = 0; rIdx < rays; rIdx++) {
        const u = rng() * 2 - 1;
        const th = rng() * Math.PI * 2;
        const s = Math.sqrt(1 - u * u);
        const dx = s * Math.cos(th), dy = u, dz = s * Math.sin(th);
        const pal = (fw + rIdx) % 5;
        let cr, cg, cb;
        if (pal === 0) { cr = 1.00; cg = 0.82; cb = 0.26; }
        else if (pal === 1) { cr = 1.00; cg = 0.97; cb = 0.92; }
        else if (pal === 2) { cr = 1.00; cg = 0.46; cb = 0.78; }
        else if (pal === 3) { cr = 0.36; cg = 0.84; cb = 1.00; }
        else { cr = 0.86; cg = 0.56; cb = 1.00; }
        for (let k = 0; k < perRay; k++) {
          const lag = k / perRay;
          pushP(dx, dy, dz, cr, cg, cb, 0.056 + (1.0 - lag) * 0.068, 8.0, (fw + lag * 0.95) / 4.0);
        }
      }
    }

    // Layer 10 (Kind 9): 金铜树干与树根
    const trunkH = 2.08;
    const nTrunk = Math.round(14000 * densityScale);
    for (let i = 0; i < nTrunk; i++) {
      const v = i < nTrunk * 0.28 ? Math.pow(rng(), 1.80) * 0.38 : Math.pow(rng(), 0.90);
      const y = floorY + v * trunkH;
      const th = rng() * Math.PI * 2;
      const rootFlare = 0.78 * Math.pow(1.0 - v, 2.25) * (0.76 + 0.40 * Math.cos(th * 5.0 + v * 1.8));
      const barkFlute = 0.92 + 0.09 * Math.cos(th * 11.0 + v * 6.0);
      const coreTaper = 1.0 - v * 0.52;
      const outerR = (0.42 * coreTaper + rootFlare) * barkFlute;
      const radialFill = rng() < 0.86 ? 0.74 + 0.26 * rng() : rng() * 0.74;
      const rad = outerR * radialFill;
      const x = Math.cos(th) * rad, z = Math.sin(th) * rad;
      const veinCheck = Math.abs(Math.sin((th + v * 2.5) * 1.5));
      let r, g, b;
      if (veinCheck < 0.19 && radialFill > 0.80) { r = 1.00; g = 0.94; b = 0.58; }
      else if (rng() < 0.68) { r = 0.90; g = 0.45 + rng() * 0.14; b = 0.08 + rng() * 0.06; }
      else { r = 1.00; g = 0.68 + rng() * 0.14; b = 0.16; }
      pushP(x, y, z, r, g, b, (veinCheck < 0.19 ? 0.028 : 0.023 + rng() * 0.032) * ptBoost, 9.0, v);
    }

    // Layer 11 (Kind 10): 飘落星辉
    const dropStreams = Math.round(2000 * densityScale);
    for (let sIdx = 0; sIdx < dropStreams; sIdx++) {
      const fromCrown = sIdx < dropStreams * 0.1;
      const u = fromCrown ? 0.94 + rng() * 0.06 : 0.04 + Math.pow(rng(), 0.76) * 0.92;
      const th = rng() * Math.PI * 2;
      const outerR = fromCrown ? 0.18 + rng() * 0.48 : treeProfileR(u) * (0.94 + rng() * 0.16);
      const sx = Math.cos(th) * outerR;
      const sz = Math.sin(th) * outerR;
      const sy = fromCrown ? topY - 0.04 : baseY + u * treeH - 0.04;

      const isPearl = rng() < 0.42;
      const cr = 1.0, cg = isPearl ? 0.97 : 0.80 + rng() * 0.14, cb = isPearl ? 0.90 : 0.26 + rng() * 0.14;
      const streamPhase = rng();
      const baseSz = (0.026 + rng() * 0.036) * ptBoost;
      for (let seg = 0; seg < 8; seg++) {
        positions.push(sx, sy, sz);
        colors.push(cr, cg, cb);
        metas.push(baseSz, streamPhase, 10.0, (seg + clamp(u, 0.01, 0.98) * 0.98) / 8.0);
      }
    }

    // Layer 12 (Kind 11): 内部星云雾气
    const nNebula = Math.round(10000 * densityScale);
    for (let i = 0; i < nNebula; i++) {
      const u = Math.pow(rng(), 1.38) * 0.88 + 0.02;
      const rad = treeProfileR(u) * (0.06 + 0.56 * Math.sqrt(rng()));
      const th = rng() * Math.PI * 2;
      const cp = rng();
      let cr, cg, cb;
      if (cp < 0.48) { cr = 1.00; cg = 0.74; cb = 0.26; }
      else if (cp < 0.74) { cr = 1.00; cg = 0.46; cb = 0.80; }
      else if (cp < 0.92) { cr = 0.22; cg = 0.68; cb = 1.00; }
      else { cr = 0.86; cg = 0.64; cb = 1.00; }
      pushP(Math.cos(th) * rad, baseY + u * treeH + (rng() - 0.5) * 0.24, Math.sin(th) * rad, cr, cg, cb, 0.24 + rng() * 0.26, 11.0, clamp(u, 0.01, 0.96));
    }

    // Layer 13 (Kind 12): 双螺旋心脏能量光柱
    const nHelix = Math.round(11000 * densityScale);
    for (let strand = 0; strand < 2; strand++) {
      const isBlue = strand === 1;
      for (let i = 0; i < nHelix; i++) {
        const u = i / nHelix;
        const y = floorY + 0.85 + u * (topY - floorY - 0.95);
        const th = u * 4.2 * Math.PI * 2 + strand * Math.PI;
        const coreR = (0.34 * Math.pow(1.0 - u * 0.72, 0.85) + 0.04) * (0.72 + 0.56 * rng());
        const scatter = Math.pow(rng(), 1.8) * 0.14 * (rng() < 0.5 ? -1 : 1);
        const rad = Math.max(0.02, coreR + scatter);
        let cr, cg, cb;
        if (isBlue) {
          const bPick = rng();
          if (bPick < 0.55) { cr = 0.18; cg = 0.78; cb = 1.00; }
          else if (bPick < 0.85) { cr = 0.08; cg = 0.52; cb = 1.00; }
          else { cr = 0.76; cg = 0.94; cb = 1.00; }
        } else {
          const gPick = rng();
          if (gPick < 0.62) { cr = 1.00; cg = 0.80; cb = 0.26; }
          else if (gPick < 0.84) { cr = 1.00; cg = 0.48; cb = 0.82; }
          else { cr = 1.00; cg = 0.97; cb = 0.90; }
        }
        pushP(Math.cos(th) * rad, y + (rng() - 0.5) * 0.08, Math.sin(th) * rad, cr, cg, cb, (0.020 + rng() * 0.034) * ptBoost, 12.0, clamp(u, 0.01, 0.99));
      }
    }

    particleCount = positions.length / 3;
    pVAO = gl.createVertexArray();
    gl.bindVertexArray(pVAO);
    function bindAttr(loc, data, size) {
      const b = gl.createBuffer();
      gl.bindBuffer(gl.ARRAY_BUFFER, b);
      gl.bufferData(gl.ARRAY_BUFFER, new Float32Array(data), gl.STATIC_DRAW);
      gl.enableVertexAttribArray(loc);
      gl.vertexAttribPointer(loc, size, gl.FLOAT, false, 0, 0);
    }
    bindAttr(0, positions, 3);
    bindAttr(1, colors, 3);
    bindAttr(2, metas, 4);

    // =====================================================================
    // 自适应手机竖屏 & 桌面横屏相机路径
    // =====================================================================
    function getCamera(t, aspect) {
      const portrait = aspect < 1.0;
      const distBoost = portrait ? 1.0 + Math.max(0, (0.85 / Math.max(aspect, 0.42) - 1.0) * 0.48) : 1.0;
      let angle, radius, camY, lookX = 0, lookY = 0, lookZ = 0, bank = 0, fov = portrait ? 48 : 45;

      if (t < 2.5) {
        if (t < 1.0) {
          const p = smootherstep(0.0, 1.0, t);
          angle = lerp(-0.45, 0.0, p);
          radius = lerp(10.6, 6.4, p) * distBoost;
          camY = lerp(2.15, -0.55, p);
          lookY = lerp(0.15, -2.35, p);
          bank = lerp(-0.04, 0.0, p);
          fov = lerp(45, 48, p);
        } else {
          const p = smootherstep(0.0, 1.0, (t - 1.0) / 1.5);
          angle = lerp(0.0, 0.35, p);
          radius = lerp(6.4, 4.15, p) * (portrait ? 1.25 : 1.0);
          camY = lerp(-0.55, -2.22, p);
          lookY = lerp(-2.35, -1.25, p);
          bank = lerp(0.0, -0.055, p);
          fov = lerp(48, portrait ? 64 : 62, p);
        }
      } else if (t < 8.0) {
        const p = (t - 2.5) / 5.5;
        const pFastSlow = 1.0 - Math.pow(1.0 - p, 1.85);
        angle = 0.35 + pFastSlow * (Math.PI * 1.5);
        radius = lerp(4.15, 4.95, Math.sin(p * Math.PI)) * (1.0 - p * 0.16) * (portrait ? 1.32 : 1.0);
        const waveY = baseY + pFastSlow * treeH;
        lookY = lerp(-1.25, waveY - 0.15, smoothstep(0.0, 0.18, p));
        camY = lerp(-2.22, Math.min(2.05, waveY - 1.38), smoothstep(0.0, 0.92, pFastSlow));
        bank = -0.072 * Math.sin(p * Math.PI);
        fov = lerp(portrait ? 64 : 62, 50, pFastSlow);
      } else if (t < 13.0) {
        const p = (t - 8.0) / 5.0;
        const pull = 1.0 - Math.exp(-(t - 8.0) * 2.8);
        const pe = smootherstep(0.0, 1.0, p);
        angle = 5.062389 + p * 1.32 + 0.12 * Math.sin(p * Math.PI);
        const finalPullR = portrait ? 11.4 * Math.max(1.0, 0.76 / Math.max(aspect, 0.42)) : 11.4;
        radius = lerp(3.8, finalPullR, pull) - 0.45 * Math.sin(p * Math.PI);
        camY = lerp(2.15, 0.35, pe) + 0.45 * Math.sin(p * Math.PI);
        lookY = lerp(3.30, portrait ? 0.45 : -0.35, 1.0 - Math.exp(-(t - 8.0) * 2.2));
        bank = 0.036 * Math.sin(p * Math.PI);
        fov = lerp(50, 44, pe) + Math.exp(-(t - 8.0) * 4.5) * 6.0;
      } else {
        // 13s 之后一直延续优雅环绕与呼吸，永不黑屏或归零
        const dt = t - 13.0;
        const g = smootherstep(0.0, 1.65, dt);
        const drift = dt * 0.042;
        angle = lerp(6.382389, 6.2831853 + 0.18, g) + drift;
        const baseR = portrait ? 11.4 * Math.max(1.0, 0.76 / Math.max(aspect, 0.42)) : 11.1;
        radius = lerp(baseR + 0.25, baseR, g);
        camY = lerp(0.35, portrait ? 0.42 : 0.28, g) + Math.sin(dt * 0.48) * 0.08;
        lookX = portrait ? 0.0 : lerp(0.0, -1.58, g);
        lookY = portrait ? 0.48 : lerp(-0.35, -0.32, g);
        bank = 0.0;
        fov = 44;
      }

      let shakeX = 0, shakeY = 0;
      if (t >= 1.0 && t < 1.55) {
        const d = t - 1.0, amp = Math.exp(-d * 9.0) * 0.16;
        shakeX += Math.sin(d * 62.0) * amp;
        shakeY += Math.cos(d * 74.0) * amp;
      }
      if (t >= 8.0 && t < 8.65) {
        const d = t - 8.0, amp = Math.exp(-d * 7.8) * 0.18;
        shakeX += Math.sin(d * 56.0) * amp;
        shakeY += Math.cos(d * 68.0) * amp;
      }

      const eye = [
        Math.sin(angle) * radius + lookX + shakeX,
        Math.max(floorY + 0.30, camY + shakeY),
        Math.cos(angle) * radius
      ];
      const center = [lookX, lookY, lookZ];
      const up = [Math.sin(bank), Math.cos(bank), 0];
      return { eye, center, up, fov, lookX, angle };
    }

    function runBlur(srcTex, dstA, dstB, w, h, passes, thresh, scaleX, scaleY) {
      gl.useProgram(blurProg);
      gl.bindVertexArray(quadVAO);
      gl.disable(gl.BLEND);
      gl.viewport(0, 0, w, h);
      let cur = srcTex;
      for (let i = 0; i < passes; i++) {
        gl.bindFramebuffer(gl.FRAMEBUFFER, dstA.fb);
        gl.activeTexture(gl.TEXTURE0);
        gl.bindTexture(gl.TEXTURE_2D, cur);
        gl.uniform1i(gl.getUniformLocation(blurProg, "uTex"), 0);
        gl.uniform1f(gl.getUniformLocation(blurProg, "uThresh"), i === 0 ? thresh : 0.0);
        gl.uniform2f(gl.getUniformLocation(blurProg, "uDir"), scaleX / w, 0);
        gl.drawArrays(gl.TRIANGLE_STRIP, 0, 4);

        gl.bindFramebuffer(gl.FRAMEBUFFER, dstB.fb);
        gl.bindTexture(gl.TEXTURE_2D, dstA.tex);
        gl.uniform1f(gl.getUniformLocation(blurProg, "uThresh"), 0.0);
        gl.uniform2f(gl.getUniformLocation(blurProg, "uDir"), 0, scaleY / h);
        gl.drawArrays(gl.TRIANGLE_STRIP, 0, 4);
        cur = dstB.tex;
      }
    }

    function runAnamorphicFlare(srcTex) {
      gl.useProgram(blurProg);
      gl.bindVertexArray(quadVAO);
      gl.disable(gl.BLEND);
      gl.viewport(0, 0, flareA.w, flareA.h);
      let cur = srcTex;
      const steps = [1.1, 1.9, 3.1, 4.8, 7.2];
      for (let i = 0; i < steps.length; i++) {
        const dst = i % 2 === 0 ? flareA : flareB;
        gl.bindFramebuffer(gl.FRAMEBUFFER, dst.fb);
        gl.activeTexture(gl.TEXTURE0);
        gl.bindTexture(gl.TEXTURE_2D, cur);
        gl.uniform1i(gl.getUniformLocation(blurProg, "uTex"), 0);
        gl.uniform1f(gl.getUniformLocation(blurProg, "uThresh"), i === 0 ? 2.35 : 0.0);
        gl.uniform2f(gl.getUniformLocation(blurProg, "uDir"), steps[i] / flareA.w, 0.0);
        gl.drawArrays(gl.TRIANGLE_STRIP, 0, 4);
        cur = dst.tex;
      }
      return cur;
    }

    // 导出渲染单帧方法
    window.__renderTreeFrame = function (t) {
      const aspect = W / H;
      const cam = getCamera(t, aspect);
      const vp = mulMat(perspective((cam.fov * Math.PI) / 180, aspect, 0.1, 140), lookAt(cam.eye, cam.center, cam.up));

      const beatFrac = (t / 0.512) % 1.0;
      const beatRaw = Math.exp(-beatFrac * 5.2);
      const beatWeight = t < 1.0 ? 0.25 : t < 6.2 ? 0.58 : t < 7.98 ? 0.12 : t < 16.5 ? 1.0 : 0.45;
      const beatPulse = beatRaw * beatWeight;

      const energy = smoothstep(0.95, 2.5, t) * 0.45 + smoothstep(2.5, 8.0, t) * 0.55;
      let flash = 0.0;
      if (t >= 1.0 && t < 1.9) flash += Math.exp(-(t - 1.0) * 6.5) * 0.58;
      if (t >= 8.0 && t < 9.2) flash += Math.exp(-(t - 8.0) * 5.2) * 0.68;

      gl.bindFramebuffer(gl.FRAMEBUFFER, sceneFBO.fb);
      gl.viewport(0, 0, W, H);
      gl.disable(gl.DEPTH_TEST);
      gl.disable(gl.BLEND);

      gl.useProgram(bgProg);
      gl.bindVertexArray(quadVAO);
      gl.uniform1f(gl.getUniformLocation(bgProg, "uTime"), t);
      gl.uniform1f(gl.getUniformLocation(bgProg, "uAspect"), aspect);
      gl.uniform2f(gl.getUniformLocation(bgProg, "uCenterUV"), 0.5 - cam.lookX * 0.080, 0.46);
      gl.uniform1f(gl.getUniformLocation(bgProg, "uEnergy"), energy);
      gl.uniform1f(gl.getUniformLocation(bgProg, "uFlash"), flash);
      gl.drawArrays(gl.TRIANGLE_STRIP, 0, 4);

      gl.enable(gl.BLEND);
      gl.blendFunc(gl.ONE, gl.ONE);

      // 镜面反射
      if (t >= 1.0) {
        gl.useProgram(partProg);
        gl.bindVertexArray(pVAO);
        gl.uniformMatrix4fv(gl.getUniformLocation(partProg, "uVP"), false, vp);
        gl.uniform1f(gl.getUniformLocation(partProg, "uTime"), t);
        gl.uniform1f(gl.getUniformLocation(partProg, "uHeight"), H);
        gl.uniform1f(gl.getUniformLocation(partProg, "uBeatPulse"), beatPulse);
        gl.uniform1f(gl.getUniformLocation(partProg, "uReflect"), -1.0);
        gl.drawArrays(gl.POINTS, 0, particleCount);
      }

      // 主树体粒子
      gl.useProgram(partProg);
      gl.bindVertexArray(pVAO);
      gl.uniformMatrix4fv(gl.getUniformLocation(partProg, "uVP"), false, vp);
      gl.uniform1f(gl.getUniformLocation(partProg, "uTime"), t);
      gl.uniform1f(gl.getUniformLocation(partProg, "uHeight"), H);
      gl.uniform1f(gl.getUniformLocation(partProg, "uBeatPulse"), beatPulse);
      gl.uniform1f(gl.getUniformLocation(partProg, "uReflect"), 1.0);
      gl.drawArrays(gl.POINTS, 0, particleCount);

      // Bloom + 耀斑
      runBlur(sceneFBO.tex, bloomA, bloomB, bloomA.w, bloomA.h, 2, 0.72, 1.7, 1.7);
      runBlur(bloomB.tex, bloomC, bloomD, bloomC.w, bloomC.h, 3, 0.0, 1.9, 1.9);
      const flareTex = runAnamorphicFlare(sceneFBO.tex);

      gl.bindFramebuffer(gl.FRAMEBUFFER, null);
      gl.viewport(0, 0, W, H);
      gl.disable(gl.BLEND);
      gl.useProgram(compProg);
      gl.bindVertexArray(quadVAO);
      gl.activeTexture(gl.TEXTURE0);
      gl.bindTexture(gl.TEXTURE_2D, sceneFBO.tex);
      gl.uniform1i(gl.getUniformLocation(compProg, "uScene"), 0);
      gl.activeTexture(gl.TEXTURE1);
      gl.bindTexture(gl.TEXTURE_2D, bloomB.tex);
      gl.uniform1i(gl.getUniformLocation(compProg, "uBloom1"), 1);
      gl.activeTexture(gl.TEXTURE2);
      gl.bindTexture(gl.TEXTURE_2D, bloomD.tex);
      gl.uniform1i(gl.getUniformLocation(compProg, "uBloom2"), 2);
      gl.activeTexture(gl.TEXTURE3);
      gl.bindTexture(gl.TEXTURE_2D, flareTex);
      gl.uniform1i(gl.getUniformLocation(compProg, "uFlare"), 3);
      gl.uniform1f(gl.getUniformLocation(compProg, "uTime"), t);
      gl.drawArrays(gl.TRIANGLE_STRIP, 0, 4);

      updateTypography(t);
      updateEnvelopeAnchor(t, vp, cam.angle);
    };
  }

  // =====================================================================
  // 结尾祝语文字常驻动画（13.2s 起依次浮现，不再淡出消失）
  // =====================================================================
  function updateTypography(t) {
    function setReveal(el, t0, dy) {
      if (t < t0) {
        el.style.opacity = "0";
        el.style.transform = `translateY(${dy}px)`;
        return;
      }
      const s = spring(t - t0, 10.5, 0.88);
      const op = smoothstep(t0, t0 + 0.45, t);
      el.style.opacity = op.toFixed(4);
      el.style.transform = `translateY(${((1 - s) * dy).toFixed(2)}px)`;
    }
    setReveal(elEyebrow, 13.15, 16);
    setReveal(elLine1, 13.30, 24);
    setReveal(elLine2, 13.45, 24);
    setReveal(elSub, 13.80, 18);
    setReveal(elTag, 14.00, 10);

    if (t < 13.62) {
      elRule.style.opacity = "0";
      elRule.style.transform = "scaleX(0)";
    } else {
      const rs = spring(t - 13.62, 12.0, 0.85);
      elRule.style.opacity = smoothstep(13.62, 13.95, t).toFixed(4);
      elRule.style.transform = `scaleX(${Math.max(0, rs).toFixed(4)})`;
      const sweep = clamp(((t - 13.85) % 4.6) / 3.8, 0, 1);
      const posPct = (100 - sweep * 100).toFixed(2);
      elLine1.style.backgroundPosition = `${posPct}% 50%`;
      elLine2.style.backgroundPosition = `${posPct}% 50%`;
      elRule.style.backgroundPosition = `${posPct}% 50%`;
    }
  }

  // =====================================================================
  // 将树上信封实时锚定在圣诞树中段正前方枝头上
  // =====================================================================
  function updateEnvelopeAnchor(t, vp, camAngle) {
    if (t < 14.8) {
      envBtn.classList.add("hidden");
      return;
    }
    envBtn.classList.remove("hidden");
    const fadeIn = smoothstep(14.8, 15.8, t);
    envBtn.style.opacity = fadeIn.toFixed(3);

    if (vp) {
      // 挂在树冠中段前侧半径 1.48、高度 y = 0.28 处（朝向当前镜头，绝不转到背面）
      const worldAnchor = [
        Math.sin(camAngle) * 1.48,
        0.28,
        Math.cos(camAngle) * 1.48
      ];
      const screen = projectToScreen(vp, worldAnchor);
      if (screen) {
        const clampedX = clamp(screen.xPct, 18, 82);
        const clampedY = clamp(screen.yPct, 34, 72);
        envBtn.style.left = `${clampedX.toFixed(2)}%`;
        envBtn.style.top = `${clampedY.toFixed(2)}%`;
        return;
      }
    }
    // 降级居中定位
    envBtn.style.left = window.innerWidth > window.innerHeight ? "62%" : "50%";
    envBtn.style.top = "52%";
  }

  // =====================================================================
  // 主动画循环
  // =====================================================================
  function loop(now) {
    if (!animStartTime) animStartTime = now;
    const t = (now - animStartTime) / 1000 + seekOffset;
    currentElapsed = t;

    if (useFallbackVideo) {
      updateTypography(t);
      updateEnvelopeAnchor(t, null, 0);
    } else if (window.__renderTreeFrame) {
      window.__renderTreeFrame(t);
    }

    rafId = requestAnimationFrame(loop);
  }

  function playAudio() {
    if (!audioEl) return;
    pausedByVideo = false;
    bgmSuppressed = false;
    audioEl.loop = false;
    bgmPlayCount = 1;
    audioEl.currentTime = Math.min(seekOffset, 17.5);
    audioEl.muted = isMuted;
    if (audioBtn) {
      audioBtn.textContent = isMuted ? "🔇 已静音" : "🎵 音乐中";
    }
    const tryPlay = () => {
      if (bgmSuppressed || isMuted) return Promise.resolve();
      return audioEl.play().then(() => {
        if (audioBtn) audioBtn.textContent = "🎵 音乐中";
      });
    };
    tryPlay().catch(() => {
      // 微信内置浏览器自动播放兜底：借助 WeixinJSBridge 触发播放
      if (window.WeixinJSBridge && typeof window.WeixinJSBridge.invoke === "function") {
        window.WeixinJSBridge.invoke("getNetworkType", {}, () => {
          tryPlay().catch(() => {
            if (audioBtn) audioBtn.textContent = "🔇 点此开声音";
          });
        });
      } else {
        if (audioBtn) audioBtn.textContent = "🔇 点此开声音";
      }
      // 兜底：若仍被拦截，轻触圣诞树画面任意处即可立刻恢复音乐
      const stageEl = document.getElementById("treeStage");
      if (stageEl) {
        const onFirstTap = (ev) => {
          if (ev.target && ev.target.closest && ev.target.closest("#treeEnvelopeBtn, #treeAudioBtn")) return;
          stageEl.removeEventListener("pointerdown", onFirstTap);
          tryPlay().catch(() => {});
        };
        stageEl.addEventListener("pointerdown", onFirstTap);
      }
    });
  }

  window.XmasTreeStage = {
    start() {
      initWebGL();
      seekOffset = 0;
      animStartTime = 0;
      renderPaused = false;
      renderPausedAt = 0;
      if (rafId) cancelAnimationFrame(rafId);
      playAudio();
      rafId = requestAnimationFrame(loop);
    },
    replay() {
      renderPaused = false;
      renderPausedAt = 0;
      if (useFallbackVideo) {
        fallbackVideo.currentTime = 0;
        fallbackVideo.play().catch(() => {});
      }
      seekOffset = 0;
      animStartTime = 0;
      playAudio();
      if (!rafId) rafId = requestAnimationFrame(loop);
    },
    // 方便调试或跳过前奏直达任意秒数
    seek(sec) {
      seekOffset = Math.max(0, Number(sec) || 0);
      animStartTime = performance.now();
      if (useFallbackVideo && fallbackVideo) {
        fallbackVideo.currentTime = Math.min(seekOffset, 17.9);
      }
      if (audioEl && seekOffset < 18) {
        audioEl.currentTime = seekOffset;
        audioEl.play().catch(() => {});
      }
    },
    pauseForVideo() {
      bgmSuppressed = true;
      if (audioEl && !audioEl.paused && !audioEl.ended && !isMuted) {
        pausedByVideo = true;
        audioEl.pause();
      }
      // 播放视频时暂停底层 3D 粒子 WebGL 渲染，释放手机 GPU 避免视频掉帧卡顿
      if (!renderPaused) {
        renderPaused = true;
        renderPausedAt = performance.now();
        if (rafId) {
          cancelAnimationFrame(rafId);
          rafId = null;
        }
        if (useFallbackVideo && fallbackVideo && !fallbackVideo.paused) {
          fallbackVideo.pause();
        }
      }
    },
    resumeAfterVideo() {
      bgmSuppressed = false;
      if (renderPaused) {
        renderPaused = false;
        if (animStartTime && renderPausedAt) {
          animStartTime += performance.now() - renderPausedAt;
        }
        renderPausedAt = 0;
        if (useFallbackVideo && fallbackVideo) {
          fallbackVideo.play().catch(() => {});
        }
        if (!rafId) {
          rafId = requestAnimationFrame(loop);
        }
      }
      if (pausedByVideo && audioEl && !isMuted && !audioEl.ended) {
        pausedByVideo = false;
        audioEl.play().catch(() => {
          if (audioBtn) audioBtn.textContent = "🔇 点此开声音";
        });
        if (audioBtn) {
          audioBtn.textContent = "🎵 音乐中";
        }
      } else {
        pausedByVideo = false;
      }
    },
    toggleMute() {
      pausedByVideo = false;
      bgmSuppressed = false;
      if (audioEl && audioEl.ended && bgmPlayCount >= BGM_MAX_PLAYS) {
        isMuted = false;
        playAudio();
        return;
      }
      isMuted = !isMuted;
      if (audioEl) {
        audioEl.muted = isMuted;
        if (!isMuted && audioEl.paused && bgmPlayCount <= BGM_MAX_PLAYS) {
          audioEl.play().catch(() => {});
        }
      }
      if (audioBtn) {
        audioBtn.textContent = isMuted ? "🔇 已静音" : "🎵 音乐中";
      }
    }
  };
})();
