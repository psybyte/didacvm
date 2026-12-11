(function () {
  const $ = (sel, root = document) => root.querySelector(sel);
  const $$ = (sel, root = document) => [...root.querySelectorAll(sel)];
  const reduce = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
  const COPY = window.COPY || { en: {}, es: {} };

  let lang = document.documentElement.dataset.lang === "es" ? "es" : "en";

  function t(key) {
    return (COPY[lang] && COPY[lang][key]) || (COPY.en && COPY.en[key]) || "";
  }

  function applyLang(next) {
    lang = next === "es" ? "es" : "en";
    document.documentElement.lang = lang;
    document.documentElement.dataset.lang = lang;
    $$("[data-i18n]").forEach((el) => {
      const value = t(el.dataset.i18n);
      if (!value) return;
      if (el.hasAttribute("data-i18n-html")) el.innerHTML = value;
      else el.textContent = value;
    });
    document.title = t("doc.title");
    $$("[data-lang]").forEach((btn) => btn.setAttribute("aria-pressed", String(btn.dataset.lang === lang)));
    const cv = lang === "es" ? "assets/cv/didac-vallhonesta-mendoza-es.pdf" : "assets/cv/didac-vallhonesta-mendoza-en.pdf";
    $$("#cv-link, #cv-link-2").forEach((a) => { a.href = cv; });
    const themeBtn = $("#theme");
    if (themeBtn) themeBtn.setAttribute("aria-label", t(document.documentElement.dataset.theme === "light" ? "theme.toDark" : "theme.toLight"));
    try { localStorage.setItem("didacvm-lang", lang); } catch (e) {}
    document.documentElement.classList.remove("i18n-pending");
  }

  applyLang(lang);

  function syncAside() {
    const current = $(".block.is-current") || $(".block");
    if (!current) return;
    const num = $("#aside-num");
    const time = $("#aside-time");
    const org = $("#aside-org");
    if (!num || !time || !org) return;
    num.textContent = current.dataset.block;
    time.textContent = $(".block__role .mono", current).textContent;
    org.textContent = $("h3", current).textContent;
  }

  $$("[data-lang]").forEach((btn) => {
    btn.addEventListener("click", () => {
      applyLang(btn.dataset.lang);
      const tamper = $("#tamper");
      if (tamper && tamper.getAttribute("aria-pressed") === "true") tamper.textContent = t("chain.stop");
      syncAside();
      if (window.__chain) window.__chain.remine();
    });
  });

  const themeBtn = $("#theme");
  function paintThemeIcon() {
    const light = document.documentElement.dataset.theme === "light"
      || (!document.documentElement.dataset.theme && window.matchMedia("(prefers-color-scheme: light)").matches);
    themeBtn.setAttribute("aria-pressed", String(light));
    themeBtn.setAttribute("aria-label", t(light ? "theme.toDark" : "theme.toLight"));
  }
  paintThemeIcon();
  themeBtn.addEventListener("click", () => {
    const current = document.documentElement.dataset.theme
      || (window.matchMedia("(prefers-color-scheme: light)").matches ? "light" : "dark");
    const next = current === "light" ? "dark" : "light";
    document.documentElement.dataset.theme = next;
    try { localStorage.setItem("didacvm-theme", next); } catch (e) {}
    paintThemeIcon();
    window.dispatchEvent(new Event("themechange"));
  });
  window.matchMedia("(prefers-color-scheme: light)").addEventListener("change", () => {
    if (!document.documentElement.dataset.theme) window.dispatchEvent(new Event("themechange"));
  });

  const clock = $("#clock");
  const tick = () => {
    clock.textContent = new Intl.DateTimeFormat("en-GB", {
      timeZone: "Europe/Madrid", hour: "2-digit", minute: "2-digit", hourCycle: "h23"
    }).format(new Date());
  };
  tick();
  setInterval(tick, 15000);

  const bar = $("#progress");
  const onScroll = () => {
    const h = document.documentElement.scrollHeight - window.innerHeight;
    bar.style.transform = `scaleX(${h > 0 ? window.scrollY / h : 0})`;
  };
  onScroll();
  window.addEventListener("scroll", onScroll, { passive: true });

  const menu = $("#menu");
  const openMenu = $("#menu-open");
  const closeMenu = () => { menu.hidden = true; openMenu.setAttribute("aria-expanded", "false"); };
  openMenu.addEventListener("click", () => {
    menu.hidden = false;
    openMenu.setAttribute("aria-expanded", "true");
    $("#menu-close").focus();
  });
  $("#menu-close").addEventListener("click", closeMenu);
  menu.addEventListener("click", (e) => { if (e.target.closest("a")) closeMenu(); });
  document.addEventListener("keydown", (e) => { if (e.key === "Escape" && !menu.hidden) closeMenu(); });

  const DIFFICULTY = "00";
  const ZERO = "0".repeat(64);
  const encoder = new TextEncoder();

  async function sha256(str) {
    if (crypto.subtle) {
      const buf = await crypto.subtle.digest("SHA-256", encoder.encode(str));
      return [...new Uint8Array(buf)].map((b) => b.toString(16).padStart(2, "0")).join("");
    }
    let out = "";
    for (let k = 0; k < 8; k++) {
      let h = 0x811c9dc5 ^ (k * 0x9e3779b1);
      for (let i = 0; i < str.length; i++) { h ^= str.charCodeAt(i); h = Math.imul(h, 0x01000193); }
      out += (h >>> 0).toString(16).padStart(8, "0");
    }
    return out;
  }

  const short = (h) => `${h.slice(0, 10)}…${h.slice(-6)}`;

  function initChain() {
    const nodes = $$(".block").reverse();
    const chain = nodes.map((el) => ({
      el,
      content: $("[data-content]", el),
      status: $("[data-status]", el),
      prevEl: $("[data-prev]", el),
      hashEl: $("[data-hash]", el),
      nonceEl: $("[data-nonce]", el),
      prev: ZERO,
      hash: "",
      nonce: 0
    }));
    const payload = (b, i) => `${i}|${b.prev}|${b.el.dataset.time}|${b.content.textContent.replace(/\s+/g, " ").trim()}`;

    function paint(b, state, label) {
      b.el.classList.remove("is-mining", "is-valid", "is-invalid");
      if (state) b.el.classList.add(state);
      b.status.textContent = label;
      b.prevEl.textContent = short(b.prev);
      b.prevEl.title = b.prev;
      b.hashEl.textContent = short(b.hash || ZERO);
      b.hashEl.title = b.hash;
      b.nonceEl.textContent = String(b.nonce).padStart(4, "0");
    }

    async function mine(i) {
      const b = chain[i];
      b.prev = i ? chain[i - 1].hash : ZERO;
      const base = payload(b, i);
      let nonce = 0;
      let h = "";
      paint(b, "is-mining", t("chain.mining"));
      do {
        h = await sha256(`${base}|${nonce}`);
        nonce += 1;
      } while (!h.startsWith(DIFFICULTY));
      b.nonce = nonce - 1;
      b.hash = h;
      paint(b, "is-valid", t("chain.verified"));
    }

    let job = 0;
    async function remine() {
      const id = ++job;
      for (let i = 0; i < chain.length; i++) {
        if (id !== job) return;
        await mine(i);
      }
      if (id === job) $("#remine").hidden = true;
    }

    const bullets = $$(".block__list li");
    const tamperBtn = $("#tamper");
    const hint = $("#tamper-hint");
    let tampering = false;
    let timer = 0;

    async function verify() {
      let bad = -1;
      const lives = [];
      for (let i = 0; i < chain.length; i++) {
        const b = chain[i];
        const body = b.content.textContent.replace(/\s+/g, " ").trim();
        const live = await sha256(`${i}|${b.prev}|${b.el.dataset.time}|${body}|${b.nonce}`);
        lives.push(live);
        const linked = b.prev === (i ? lives[i - 1] : ZERO);
        const pow = live === b.hash && live.startsWith(DIFFICULTY);
        b.hashEl.textContent = short(live);
        b.hashEl.title = live;
        b.el.classList.remove("is-mining", "is-valid", "is-invalid");
        if (pow && linked && bad < 0) {
          b.el.classList.add("is-valid");
          b.status.textContent = t("chain.verified");
        } else {
          if (bad < 0) bad = i;
          b.el.classList.add("is-invalid");
          b.status.textContent = linked ? t("chain.invalid") : t("chain.broken");
        }
      }
      $("#remine").hidden = bad < 0;
    }

    tamperBtn.addEventListener("click", () => {
      tampering = !tampering;
      tamperBtn.setAttribute("aria-pressed", String(tampering));
      tamperBtn.textContent = tampering ? t("chain.stop") : t("chain.tamper");
      hint.hidden = !tampering;
      bullets.forEach((li) => {
        if (tampering) li.contentEditable = "true";
        else li.removeAttribute("contenteditable");
      });
    });

    bullets.forEach((li) => {
      li.addEventListener("input", () => {
        if (!tampering) return;
        clearTimeout(timer);
        timer = setTimeout(verify, 120);
      });
    });

    $("#remine").addEventListener("click", remine);

    const asideNum = $("#aside-num");
    const asideTime = $("#aside-time");
    const asideOrg = $("#aside-org");
    const follow = new IntersectionObserver((entries) => {
      entries.forEach((entry) => {
        if (!entry.isIntersecting) return;
        chain.forEach((b) => b.el.classList.toggle("is-current", b.el === entry.target));
        asideNum.textContent = entry.target.dataset.block;
        asideTime.textContent = $(".block__role .mono", entry.target).textContent;
        asideOrg.textContent = $("h3", entry.target).textContent;
      });
    }, { rootMargin: "-40% 0px -50% 0px" });
    $$(".block").forEach((el) => follow.observe(el));

    remine();
    return { remine };
  }

  window.__chain = initChain();

  const fine = window.matchMedia("(pointer: fine)").matches;
  if (fine && !reduce) {
    document.documentElement.classList.add("has-cursor");
    const cur = $(".cursor");
    const label = $(".cursor__label");
    let x = window.innerWidth / 2;
    let y = window.innerHeight / 2;
    let tx = x;
    let ty = y;
    cur.style.opacity = "0";
    window.addEventListener("pointermove", (e) => {
      if (cur.style.opacity === "0") { x = e.clientX; y = e.clientY; cur.style.opacity = "1"; }
      tx = e.clientX;
      ty = e.clientY;
    }, { passive: true });
    document.addEventListener("pointerover", (e) => {
      const hit = e.target.closest("[data-cursor], a, button, [contenteditable='true']");
      const text = hit && hit.dataset ? hit.dataset.cursor : "";
      cur.classList.toggle("is-label", !!text);
      cur.classList.toggle("is-hover", !!hit && !text);
      label.textContent = text || "";
    });
    document.addEventListener("pointerleave", () => { cur.style.opacity = "0"; });
    document.addEventListener("pointerenter", () => { cur.style.opacity = "1"; });
    const follow = () => {
      x += (tx - x) * 0.2;
      y += (ty - y) * 0.2;
      cur.style.transform = `translate3d(${x}px, ${y}px, 0)`;
      requestAnimationFrame(follow);
    };
    follow();
  }

  const navLinks = $$(".nav__links a");
  const navMap = new Map(navLinks.map((a) => [a.getAttribute("href").slice(1), a]));
  const navWatch = new IntersectionObserver((entries) => {
    entries.forEach((entry) => {
      if (!entry.isIntersecting) return;
      navLinks.forEach((a) => a.classList.remove("is-active"));
      const link = navMap.get(entry.target.id);
      if (link) link.classList.add("is-active");
    });
  }, { rootMargin: "-45% 0px -50% 0px" });
  navMap.forEach((_, id) => {
    const section = document.getElementById(id);
    if (section) navWatch.observe(section);
  });

  initPortrait();
})();

function initPortrait() {
  const wrap = document.querySelector(".portrait");
  if (!wrap) return;
  const img = wrap.querySelector("img");
  const canvas = wrap.querySelector("canvas");
  if (!img || !canvas) return;
  const gl = canvas.getContext("webgl", { antialias: false, premultipliedAlpha: false });
  if (!gl) return;

  const VERT = "attribute vec2 aPos; varying vec2 vUv; void main(){ vUv = aPos * 0.5 + 0.5; gl_Position = vec4(aPos, 0.0, 1.0); }";
  const FRAG = [
    "precision highp float;",
    "varying vec2 vUv;",
    "uniform sampler2D uTex;",
    "uniform vec2 uRes;",
    "uniform vec2 uMouse;",
    "uniform float uHover;",
    "uniform float uPx;",
    "uniform float uIntro;",
    "uniform vec3 uInk;",
    "uniform vec3 uDot;",
    "uniform vec3 uBg;",
    "uniform float uMode;",
    "float bayer2(vec2 a){ a = floor(a); return fract(a.x * 0.5 + a.y * a.y * 0.75); }",
    "float bayer4(vec2 a){ return bayer2(0.5 * a) * 0.25 + bayer2(a); }",
    "float bayer8(vec2 a){ return bayer4(0.5 * a) * 0.25 + bayer2(a); }",
    "void main(){",
    "  vec2 cell = floor(gl_FragCoord.xy / uPx);",
    "  vec2 cuv = (cell + 0.5) * uPx / uRes;",
    "  vec3 c = texture2D(uTex, cuv).rgb;",
    "  float l = dot(c, vec3(0.299, 0.587, 0.114));",
    "  float vd = length((cuv - vec2(0.5, 0.42)) * vec2(1.0, 0.85));",
    "  float vDark = smoothstep(0.22, 0.72, vd);",
    "  float vLight = smoothstep(0.14, 0.55, vd);",
    "  l = mix(l * mix(1.0, 0.35, vDark), mix(pow(l, 0.85), 1.0, vLight), uMode);",
    "  l = clamp((l - 0.5) * 1.25 + 0.5, 0.0, 1.0);",
    "  float on = step(bayer8(cell), l);",
    "  vec3 dith = mix(uInk, uDot, on);",
    "  float r = uRes.x * 0.34;",
    "  float d = length(gl_FragCoord.xy - uMouse);",
    "  float lens = (1.0 - smoothstep(r * 0.45, r, d)) * uHover;",
    "  vec3 col = mix(dith, texture2D(uTex, vUv).rgb, lens);",
    "  col = mix(uBg, col, step(1.0 - vUv.y, uIntro));",
    "  gl_FragColor = vec4(col, 1.0);",
    "}"
  ].join("\n");

  const compile = (type, src) => {
    const shader = gl.createShader(type);
    gl.shaderSource(shader, src);
    gl.compileShader(shader);
    if (!gl.getShaderParameter(shader, gl.COMPILE_STATUS)) return null;
    return shader;
  };

  const rgb = (hex) => [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16) / 255);
  const colors = {
    dark: { off: rgb("#0c0c0b"), on: rgb("#f3f1ea"), bg: rgb("#0c0c0b"), mode: 0 },
    light: { off: rgb("#14140f"), on: rgb("#f4f1e8"), bg: rgb("#f4f1e8"), mode: 1 }
  };
  const theme = () => document.documentElement.dataset.theme
    || (window.matchMedia("(prefers-color-scheme: light)").matches ? "light" : "dark");

  const start = () => {
    const vs = compile(gl.VERTEX_SHADER, VERT);
    const fs = compile(gl.FRAGMENT_SHADER, FRAG);
    if (!vs || !fs) return;
    const prog = gl.createProgram();
    gl.attachShader(prog, vs);
    gl.attachShader(prog, fs);
    gl.linkProgram(prog);
    if (!gl.getProgramParameter(prog, gl.LINK_STATUS)) return;
    gl.useProgram(prog);

    const buf = gl.createBuffer();
    gl.bindBuffer(gl.ARRAY_BUFFER, buf);
    gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([-1, -1, 1, -1, -1, 1, 1, 1]), gl.STATIC_DRAW);
    const loc = gl.getAttribLocation(prog, "aPos");
    gl.enableVertexAttribArray(loc);
    gl.vertexAttribPointer(loc, 2, gl.FLOAT, false, 0, 0);

    const shot = document.createElement("canvas");
    shot.width = 800;
    shot.height = 1000;
    const ctx = shot.getContext("2d");
    const ir = img.naturalWidth / img.naturalHeight;
    const cr = shot.width / shot.height;
    let sx = 0;
    let sy = 0;
    let sw = img.naturalWidth;
    let sh = img.naturalHeight;
    if (ir > cr) {
      sw = sh * cr;
      sx = (img.naturalWidth - sw) * 0.5;
    } else {
      sh = sw / cr;
      sy = (img.naturalHeight - sh) * 0.28;
    }
    ctx.drawImage(img, sx, sy, sw, sh, 0, 0, shot.width, shot.height);

    const tex = gl.createTexture();
    gl.bindTexture(gl.TEXTURE_2D, tex);
    gl.pixelStorei(gl.UNPACK_FLIP_Y_WEBGL, true);
    gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGB, gl.RGB, gl.UNSIGNED_BYTE, shot);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR);

    const u = (name) => gl.getUniformLocation(prog, name);
    const U = {
      res: u("uRes"), mouse: u("uMouse"), hover: u("uHover"), px: u("uPx"),
      intro: u("uIntro"), ink: u("uInk"), dot: u("uDot"), bg: u("uBg"), mode: u("uMode")
    };
    const setColors = () => {
      const p = colors[theme()] || colors.dark;
      gl.uniform3f(U.ink, p.off[0], p.off[1], p.off[2]);
      gl.uniform3f(U.dot, p.on[0], p.on[1], p.on[2]);
      gl.uniform3f(U.bg, p.bg[0], p.bg[1], p.bg[2]);
      gl.uniform1f(U.mode, p.mode);
    };
    setColors();
    window.addEventListener("themechange", setColors);

    const reduceMotion = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    const dpr = Math.min(window.devicePixelRatio || 1, 2);
    const pxTarget = 2 * dpr;
    const state = {
      hover: 0, hoverTarget: 0, mx: 0, my: 0, tx: 0, ty: 0,
      px: reduceMotion ? pxTarget : 18 * dpr,
      intro: reduceMotion ? 1 : 0,
      visible: true
    };
    let userHover = false;
    let lastLeave = -Infinity;

    const resize = () => {
      const w = Math.max(1, Math.round(canvas.clientWidth * dpr));
      const h = Math.max(1, Math.round(canvas.clientHeight * dpr));
      if (canvas.width !== w || canvas.height !== h) {
        canvas.width = w;
        canvas.height = h;
        gl.viewport(0, 0, w, h);
      }
    };
    window.addEventListener("resize", resize);
    resize();

    wrap.addEventListener("pointermove", (e) => {
      if (e.pointerType && e.pointerType !== "mouse") return;
      const r = canvas.getBoundingClientRect();
      state.tx = (e.clientX - r.left) * dpr;
      state.ty = (r.bottom - e.clientY) * dpr;
      userHover = true;
    });
    wrap.addEventListener("pointerleave", () => {
      userHover = false;
      lastLeave = performance.now();
    });
    if ("IntersectionObserver" in window) {
      new IntersectionObserver(([entry]) => { state.visible = entry.isIntersecting; }).observe(canvas);
    }

    const frame = (now) => {
      requestAnimationFrame(frame);
      if (!state.visible) return;
      state.intro += (1 - state.intro) * 0.04;
      state.px += (pxTarget - state.px) * 0.05;
      if (userHover) state.hoverTarget = 1;
      else if (state.intro > 0.9 && now - lastLeave > 900) {
        const t = reduceMotion ? 0 : now / 1000;
        state.tx = (0.5 + 0.08 * Math.sin(t * 0.5)) * canvas.width;
        state.ty = (0.48 + 0.06 * Math.cos(t * 0.37)) * canvas.height;
        state.hoverTarget = 0.85;
      } else state.hoverTarget = 0;
      const ease = userHover ? 0.35 : 0.08;
      state.mx += (state.tx - state.mx) * ease;
      state.my += (state.ty - state.my) * ease;
      state.hover += (state.hoverTarget - state.hover) * 0.12;
      gl.uniform2f(U.res, canvas.width, canvas.height);
      gl.uniform2f(U.mouse, state.mx, state.my);
      gl.uniform1f(U.hover, state.hover);
      gl.uniform1f(U.px, Math.max(1, Math.round(state.px)));
      gl.uniform1f(U.intro, state.intro > 0.998 ? 1 : state.intro);
      gl.drawArrays(gl.TRIANGLE_STRIP, 0, 4);
    };
    wrap.classList.add("gl-ready");
    requestAnimationFrame(frame);
  };

  if (img.complete && img.naturalWidth) start();
  else img.addEventListener("load", start, { once: true });
}
