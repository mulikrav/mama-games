/* Zero-dependency interactive WebGL 3D viewer for Mouse M01 stand + dynamic game cards */
'use strict';

(function () {
  const MAT_COLORS = {
    ochre: { name: 'Медовая охра', rgb: [0.85, 0.36, 0.11] },
    mint: { name: 'Лесная мята', rgb: [0.22, 0.56, 0.45] },
    cream: { name: 'Тёплый крем', rgb: [0.87, 0.77, 0.62] },
    rust: { name: 'Терракота', rgb: [0.77, 0.30, 0.15] },
  };

  // Minimal 4x4 matrix math (column-major for WebGL)
  function mat4Perspective(fovRad, aspect, near, far) {
    const f = 1 / Math.tan(fovRad / 2);
    const nf = 1 / (near - far);
    return new Float32Array([
      f / aspect, 0, 0, 0,
      0, f, 0, 0,
      0, 0, (far + near) * nf, -1,
      0, 0, 2 * far * near * nf, 0,
    ]);
  }

  function mat4LookAt(eye, target, up) {
    let zx = eye[0] - target[0], zy = eye[1] - target[1], zz = eye[2] - target[2];
    let len = Math.hypot(zx, zy, zz) || 1;
    zx /= len; zy /= len; zz /= len;
    let xx = up[1] * zz - up[2] * zy;
    let xy = up[2] * zx - up[0] * zz;
    let xz = up[0] * zy - up[1] * zx;
    len = Math.hypot(xx, xy, xz) || 1;
    xx /= len; xy /= len; xz /= len;
    const yx = zy * xz - zz * xy;
    const yy = zz * xx - zx * xz;
    const yz = zx * xy - zy * xx;
    return new Float32Array([
      xx, yx, zx, 0,
      xy, yy, zy, 0,
      xz, yz, zz, 0,
      -(xx * eye[0] + xy * eye[1] + xz * eye[2]),
      -(yx * eye[0] + yy * eye[1] + yz * eye[2]),
      -(zx * eye[0] + zy * eye[1] + zz * eye[2]),
      1,
    ]);
  }

  function mat4Mul(a, b) {
    const out = new Float32Array(16);
    for (let c = 0; c < 4; c++) {
      for (let r = 0; r < 4; r++) {
        out[c * 4 + r] =
          a[0 * 4 + r] * b[c * 4 + 0] +
          a[1 * 4 + r] * b[c * 4 + 1] +
          a[2 * 4 + r] * b[c * 4 + 2] +
          a[3 * 4 + r] * b[c * 4 + 3];
      }
    }
    return out;
  }

  function mat4Translate(tx, ty, tz) {
    return new Float32Array([
      1, 0, 0, 0,
      0, 1, 0, 0,
      0, 0, 1, 0,
      tx, ty, tz, 1,
    ]);
  }

  function compileShader(gl, type, src) {
    const s = gl.createShader(type);
    gl.shaderSource(s, src);
    gl.compileShader(s);
    if (!gl.getShaderParameter(s, gl.COMPILE_STATUS)) {
      gl.deleteShader(s);
      return null;
    }
    return s;
  }

  function createProgram(gl, vsSrc, fsSrc) {
    const vs = compileShader(gl, gl.VERTEX_SHADER, vsSrc);
    const fs = compileShader(gl, gl.FRAGMENT_SHADER, fsSrc);
    if (!vs || !fs) return null;
    const p = gl.createProgram();
    gl.attachShader(p, vs);
    gl.attachShader(p, fs);
    gl.linkProgram(p);
    if (!gl.getProgramParameter(p, gl.LINK_STATUS)) {
      gl.deleteProgram(p);
      return null;
    }
    return p;
  }

  // Stand shader (warm studio 3-point lighting with subtle AO & plastic specular)
  const STAND_VS = `
    attribute vec3 aPos;
    attribute vec3 aNorm;
    uniform mat4 uMVP;
    varying vec3 vNorm;
    varying vec3 vPos;
    void main() {
      vPos = aPos;
      vNorm = normalize(aNorm);
      gl_Position = uMVP * vec4(aPos, 1.0);
    }
  `;
  const STAND_FS = `
    precision mediump float;
    varying vec3 vNorm;
    varying vec3 vPos;
    uniform vec3 uColor;
    uniform vec3 uCamPos;
    void main() {
      vec3 N = normalize(vNorm);
      vec3 V = normalize(uCamPos - vPos);
      // Key warm softbox, cool fill, warm rim (matches lab/source/studio.py)
      vec3 L1 = normalize(vec3(-135.0, -140.0, 240.0));
      vec3 L2 = normalize(vec3(155.0, -100.0, 130.0));
      vec3 L3 = normalize(vec3(80.0, 130.0, 170.0));
      float d1 = max(dot(N, L1), 0.0);
      float d2 = max(dot(N, L2), 0.0);
      float d3 = max(dot(N, L3), 0.0);
      vec3 H1 = normalize(L1 + V);
      float spec = pow(max(dot(N, H1), 0.0), 28.0) * 0.24;
      float rim = pow(1.0 - max(dot(N, V), 0.0), 3.0) * 0.22;
      float ao = clamp(0.68 + 0.32 * (vPos.z / 42.0), 0.65, 1.0);
      vec3 ambient = uColor * vec3(0.32, 0.36, 0.35);
      vec3 diff = uColor * (d1 * vec3(1.04, 0.96, 0.85) * 0.85 + d2 * vec3(0.84, 0.95, 1.0) * 0.34 + d3 * vec3(1.0, 0.96, 0.86) * 0.42);
      vec3 col = (ambient + diff) * ao + vec3(1.0, 0.96, 0.9) * spec + vec3(1.0, 0.95, 0.85) * rim;
      col = pow(clamp(col, 0.0, 1.0), vec3(0.92));
      gl_FragColor = vec4(col, 1.0);
    }
  `;

  // Textured card shader
  const CARD_VS = `
    attribute vec3 aPos;
    attribute vec3 aNorm;
    attribute vec2 aUV;
    uniform mat4 uMVP;
    varying vec3 vNorm;
    varying vec2 vUV;
    void main() {
      vNorm = normalize(aNorm);
      vUV = aUV;
      gl_Position = uMVP * vec4(aPos, 1.0);
    }
  `;
  const CARD_FS = `
    precision mediump float;
    varying vec3 vNorm;
    varying vec2 vUV;
    uniform sampler2D uTex;
    void main() {
      vec3 N = normalize(vNorm);
      vec3 L = normalize(vec3(-120.0, -160.0, 220.0));
      float light = 0.78 + 0.24 * max(abs(dot(N, L)), 0.0);
      vec4 tex = texture2D(uTex, vUV);
      gl_FragColor = vec4(clamp(tex.rgb * light, 0.0, 1.0), tex.a);
    }
  `;

  // Soft floor shadow shader
  const SHADOW_VS = `
    attribute vec3 aPos;
    attribute vec2 aUV;
    uniform mat4 uMVP;
    varying vec2 vUV;
    void main() {
      vUV = aUV;
      gl_Position = uMVP * vec4(aPos, 1.0);
    }
  `;
  const SHADOW_FS = `
    precision mediump float;
    varying vec2 vUV;
    void main() {
      vec2 d = (vUV - 0.5) * 2.0;
      float r = length(vec2(d.x * 1.0, d.y * 1.65));
      float a = smoothstep(1.0, 0.12, r) * 0.26;
      gl_FragColor = vec4(0.08, 0.25, 0.21, a);
    }
  `;

  function buildCardGeometry() {
    // Exact slot geometry from lab/source/studio.py:
    // center (-27, 66*sin(a)+0.045, 5.25+66*cos(a)), size 92 x 132 mm, tilt a = atan(0.16)
    const a = Math.atan(0.16);
    const cx = -27.0, cy = 66.0 * Math.sin(a) + 0.045, cz = 5.25 + 66.0 * Math.cos(a);
    const hw = 46.0, hh = 66.0, th = 0.55;
    // Card local basis: right = (1,0,0), up = (0, sin(a), cos(a)), frontNormal = (0, -cos(a), sin(a))
    const ux = 0, uy = Math.sin(a), uz = Math.cos(a);
    const nx = 0, ny = -Math.cos(a), nz = Math.sin(a);

    function pt(sx, sy, sz) {
      return [
        cx + sx * hw + sz * th * nx,
        cy + sy * hh * uy + sz * th * ny,
        cz + sy * hh * uz + sz * th * nz,
      ];
    }

    const fl = pt(-1, -1, 1), fr = pt(1, -1, 1), tr = pt(1, 1, 1), tl = pt(-1, 1, 1);
    const bl = pt(-1, -1, -1), br = pt(1, -1, -1), btr = pt(1, 1, -1), btl = pt(-1, 1, -1);

    // Front face (facing -Y) + Back face (facing +Y)
    const pos = new Float32Array([
      // Front
      ...fl, ...fr, ...tr, ...fl, ...tr, ...tl,
      // Back
      ...br, ...bl, ...btl, ...br, ...btl, ...btr,
    ]);
    const norm = new Float32Array([
      nx, ny, nz, nx, ny, nz, nx, ny, nz, nx, ny, nz, nx, ny, nz, nx, ny, nz,
      -nx, -ny, -nz, -nx, -ny, -nz, -nx, -ny, -nz, -nx, -ny, -nz, -nx, -ny, -nz, -nx, -ny, -nz,
    ]);
    const uv = new Float32Array([
      0, 1, 1, 1, 1, 0, 0, 1, 1, 0, 0, 0,
      0, 1, 1, 1, 1, 0, 0, 1, 1, 0, 0, 0,
    ]);
    return { pos, norm, uv, count: 12 };
  }

  function drawCardTextureCanvas(game, imgEl) {
    const c = document.createElement('canvas');
    c.width = 512;
    c.height = 735;
    const ctx = c.getContext('2d');

    // Warm cream card stock
    ctx.fillStyle = '#fffaf0';
    ctx.fillRect(0, 0, c.width, c.height);

    // Bottom 16mm green slot strip (16 / 132 * 735 ≈ 89px)
    const stripH = 90;
    ctx.fillStyle = '#dfece0';
    ctx.fillRect(0, c.height - stripH, c.width, stripH);

    // Subtle border
    ctx.strokeStyle = '#c2d3c6';
    ctx.lineWidth = 4;
    ctx.strokeRect(2, 2, c.width - 4, c.height - 4);

    // Header
    ctx.fillStyle = '#14674f';
    ctx.font = '700 22px Nunito, Arial, sans-serif';
    ctx.fillText('Мама, чем занять?', 28, 44);
    ctx.textAlign = 'right';
    ctx.fillText(game.age || '4–5 лет', c.width - 28, 44);
    ctx.textAlign = 'left';

    // Title
    ctx.fillStyle = '#153e35';
    ctx.font = '700 36px Lora, Georgia, serif';
    ctx.fillText(game.title || '', 28, 96, c.width - 56);

    // Illustration
    if (imgEl && imgEl.complete && imgEl.naturalWidth > 0) {
      ctx.save();
      const ix = 92, iy = 118, iw = 328, ih = 200;
      ctx.beginPath();
      ctx.roundRect(ix, iy, iw, ih, 18);
      ctx.clip();
      ctx.drawImage(imgEl, ix, iy, iw, ih);
      ctx.restore();
    }

    // Subheader
    ctx.fillStyle = '#c44c27';
    ctx.font = '700 18px Nunito, Arial, sans-serif';
    ctx.fillText('СКАЖИТЕ РЕБЁНКУ', 28, 354);
    ctx.textAlign = 'right';
    ctx.fillText(game.mins || '5 мин', c.width - 28, 354);
    ctx.textAlign = 'left';

    // Wrap text helper
    function wrap(text, x, y, maxW, lineH, maxLines) {
      const words = String(text || '').split(/\s+/);
      let line = '', count = 0;
      for (const w of words) {
        const test = (line ? line + ' ' : '') + w;
        if (ctx.measureText(test).width > maxW && line) {
          ctx.fillText(line, x, y);
          y += lineH;
          count++;
          if (count >= maxLines) return y;
          line = w;
        } else {
          line = test;
        }
      }
      if (line) {
        ctx.fillText(line, x, y);
        y += lineH;
      }
      return y;
    }

    ctx.fillStyle = '#153e35';
    ctx.font = '700 22px Nunito, Arial, sans-serif';
    let y = wrap(game.first, 28, 388, c.width - 56, 28, 4);

    ctx.font = '400 20px Nunito, Arial, sans-serif';
    ctx.fillStyle = '#2c4942';
    wrap(game.body, 28, y + 10, c.width - 56, 26, 6);

    // Green strip label
    ctx.fillStyle = '#14674f';
    ctx.font = '700 18px Nunito, Arial, sans-serif';
    ctx.textAlign = 'center';
    ctx.fillText('ВСТАВЬТЕ ЭТИМ КРАЕМ', c.width / 2, c.height - 38);

    return c;
  }

  class Stand3DViewer {
    constructor(canvas) {
      this.canvas = canvas;
      this.gl = canvas.getContext('webgl', { antialias: true, alpha: true, preserveDrawingBuffer: true });
      this.ready = false;
      this.failed = false;

      // Camera orbit state
      this.yaw = -0.36;
      this.pitch = 0.30;
      this.dist = 290;
      this.targetYaw = this.yaw;
      this.targetPitch = this.pitch;
      this.targetDist = this.dist;
      this.autoRotate = true;
      this.dragging = false;
      this.showCard = true;
      this.cardDrop = 0; // animated slide-in offset (mm)
      this.colorKey = 'ochre';
      this.currentGameId = (window.GAMES && window.GAMES[0]) ? window.GAMES[0].id : 'color';
      this.visible = true;
      this.rafId = null;

      if (!this.gl) {
        this.failed = true;
        return;
      }
      this._initGL();
      this._bindEvents();
    }

    _initGL() {
      const gl = this.gl;
      this.standProg = createProgram(gl, STAND_VS, STAND_FS);
      this.cardProg = createProgram(gl, CARD_VS, CARD_FS);
      this.shadowProg = createProgram(gl, SHADOW_VS, SHADOW_FS);
      if (!this.standProg || !this.cardProg || !this.shadowProg) {
        this.failed = true;
        return;
      }

      // Build card buffers
      const card = buildCardGeometry();
      this.cardCount = card.count;
      this.cardPosBuf = gl.createBuffer();
      gl.bindBuffer(gl.ARRAY_BUFFER, this.cardPosBuf);
      gl.bufferData(gl.ARRAY_BUFFER, card.pos, gl.STATIC_DRAW);

      this.cardNormBuf = gl.createBuffer();
      gl.bindBuffer(gl.ARRAY_BUFFER, this.cardNormBuf);
      gl.bufferData(gl.ARRAY_BUFFER, card.norm, gl.STATIC_DRAW);

      this.cardUVBuf = gl.createBuffer();
      gl.bindBuffer(gl.ARRAY_BUFFER, this.cardUVBuf);
      gl.bufferData(gl.ARRAY_BUFFER, card.uv, gl.STATIC_DRAW);

      this.cardTex = gl.createTexture();
      gl.bindTexture(gl.TEXTURE_2D, this.cardTex);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);

      // Floor shadow quad
      const sw = 128, sd = 74;
      this.shadowPosBuf = gl.createBuffer();
      gl.bindBuffer(gl.ARRAY_BUFFER, this.shadowPosBuf);
      gl.bufferData(
        gl.ARRAY_BUFFER,
        new Float32Array([-sw, -sd, -0.3, sw, -sd, -0.3, sw, sd, -0.3, -sw, -sd, -0.3, sw, sd, -0.3, -sw, sd, -0.3]),
        gl.STATIC_DRAW
      );
      this.shadowUVBuf = gl.createBuffer();
      gl.bindBuffer(gl.ARRAY_BUFFER, this.shadowUVBuf);
      gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([0, 0, 1, 0, 1, 1, 0, 0, 1, 1, 0, 1]), gl.STATIC_DRAW);

      this.setGame(this.currentGameId, false);
      this._loadMesh();
    }

    async _loadMesh() {
      try {
        const resp = await fetch('stand/mouse_web.bin');
        if (!resp.ok) throw new Error('mesh fetch failed');
        const buf = await resp.arrayBuffer();
        const dv = new DataView(buf);
        const magic = String.fromCharCode(dv.getUint8(0), dv.getUint8(1), dv.getUint8(2), dv.getUint8(3));
        if (magic !== 'M3D1') throw new Error('bad mesh magic');

        const numVerts = dv.getUint32(4, true);
        const numIndices = dv.getUint32(8, true);
        const scaleMm = dv.getFloat32(12, true);

        let off = 16;
        const posI16 = new Int16Array(buf, off, numVerts * 3);
        off += numVerts * 3 * 2;
        const indices = new Uint16Array(buf, off, numIndices);
        off += numIndices * 2;
        const normI8 = new Int8Array(buf, off, numVerts * 3);

        const posF32 = new Float32Array(numVerts * 3);
        const invS = scaleMm / 32767.0;
        for (let i = 0; i < posI16.length; i++) posF32[i] = posI16[i] * invS;

        const normF32 = new Float32Array(numVerts * 3);
        for (let i = 0; i < normI8.length; i++) normF32[i] = normI8[i] / 127.0;

        const gl = this.gl;
        this.standPosBuf = gl.createBuffer();
        gl.bindBuffer(gl.ARRAY_BUFFER, this.standPosBuf);
        gl.bufferData(gl.ARRAY_BUFFER, posF32, gl.STATIC_DRAW);

        this.standNormBuf = gl.createBuffer();
        gl.bindBuffer(gl.ARRAY_BUFFER, this.standNormBuf);
        gl.bufferData(gl.ARRAY_BUFFER, normF32, gl.STATIC_DRAW);

        this.standIdxBuf = gl.createBuffer();
        gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER, this.standIdxBuf);
        gl.bufferData(gl.ELEMENT_ARRAY_BUFFER, indices, gl.STATIC_DRAW);
        this.standIdxCount = numIndices;

        this.ready = true;
        this.canvas.classList.add('ready');
        this.start();
      } catch (e) {
        this.failed = true;
        document.dispatchEvent(new CustomEvent('stand3d:fallback'));
      }
    }

    setGame(gameId, animate = true) {
      const games = window.GAMES || [];
      const g = games.find(x => x.id === gameId) || games[0];
      if (!g || !this.gl) return;
      this.currentGameId = g.id;
      if (animate) this.cardDrop = 46;

      const upload = imgEl => {
        const texCanvas = drawCardTextureCanvas(g, imgEl);
        const gl = this.gl;
        gl.bindTexture(gl.TEXTURE_2D, this.cardTex);
        gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, texCanvas);
      };

      const img = new Image();
      img.onload = () => upload(img);
      img.onerror = () => upload(null);
      img.src = 'img/' + String(g.img || '1').replace(/[^a-zA-Z0-9_-]/g, '') + '.webp';
      upload(null);
    }

    setColor(key) {
      if (MAT_COLORS[key]) this.colorKey = key;
    }

    setShowCard(show) {
      this.showCard = Boolean(show);
      if (this.showCard) this.cardDrop = 38;
    }

    zoom(delta) {
      this.targetDist = Math.max(150, Math.min(390, this.targetDist + delta));
    }

    toggleAutoRotate() {
      this.autoRotate = !this.autoRotate;
      return this.autoRotate;
    }

    _bindEvents() {
      let lastX = 0, lastY = 0;
      const onDown = (x, y) => {
        this.dragging = true;
        this.autoRotate = false;
        lastX = x;
        lastY = y;
        this.canvas.classList.add('dragging');
      };
      const onMove = (x, y) => {
        if (!this.dragging) return;
        const dx = x - lastX;
        const dy = y - lastY;
        lastX = x;
        lastY = y;
        this.targetYaw -= dx * 0.0095;
        this.targetPitch = Math.max(0.06, Math.min(1.25, this.targetPitch + dy * 0.0075));
      };
      const onUp = () => {
        this.dragging = false;
        this.canvas.classList.remove('dragging');
      };

      this.canvas.addEventListener('pointerdown', e => {
        this.canvas.setPointerCapture(e.pointerId);
        onDown(e.clientX, e.clientY);
      });
      this.canvas.addEventListener('pointermove', e => onMove(e.clientX, e.clientY));
      this.canvas.addEventListener('pointerup', onUp);
      this.canvas.addEventListener('pointercancel', onUp);
      this.canvas.addEventListener(
        'wheel',
        e => {
          e.preventDefault();
          this.zoom(e.deltaY * 0.18);
        },
        { passive: false }
      );
    }

    _resize() {
      const rect = this.canvas.getBoundingClientRect();
      if (!rect.width || !rect.height) return false;
      const dpr = Math.min(window.devicePixelRatio || 1, 2);
      const w = Math.round(rect.width * dpr);
      const h = Math.round(rect.height * dpr);
      if (this.canvas.width !== w || this.canvas.height !== h) {
        this.canvas.width = w;
        this.canvas.height = h;
      }
      return true;
    }

    renderFrame() {
      if (!this.ready || !this.visible) return;
      if (!this._resize()) return;

      const gl = this.gl;
      if (this.autoRotate && !this.dragging) {
        this.targetYaw += 0.0055;
      }
      // Smooth spring damping
      this.yaw += (this.targetYaw - this.yaw) * 0.12;
      this.pitch += (this.targetPitch - this.pitch) * 0.12;
      this.dist += (this.targetDist - this.dist) * 0.12;
      this.cardDrop *= 0.84;
      if (this.cardDrop < 0.08) this.cardDrop = 0;

      gl.viewport(0, 0, this.canvas.width, this.canvas.height);
      gl.clearColor(0, 0, 0, 0);
      gl.clear(gl.COLOR_BUFFER_BIT | gl.DEPTH_BUFFER_BIT);
      gl.enable(gl.DEPTH_TEST);
      gl.enable(gl.BLEND);
      gl.blendFunc(gl.SRC_ALPHA, gl.ONE_MINUS_SRC_ALPHA);

      const aspect = this.canvas.width / Math.max(1, this.canvas.height);
      const proj = mat4Perspective((38 * Math.PI) / 180, aspect, 10, 1200);
      const lookZ = this.showCard ? 54 : 26;
      const camX = Math.sin(this.yaw) * Math.cos(this.pitch) * this.dist;
      const camY = -Math.cos(this.yaw) * Math.cos(this.pitch) * this.dist;
      const camZ = lookZ + Math.sin(this.pitch) * this.dist;
      const view = mat4LookAt([camX, camY, camZ], [-8, 0, lookZ], [0, 0, 1]);
      const mvp = mat4Mul(proj, view);

      // 1. Soft floor shadow
      gl.depthMask(false);
      gl.useProgram(this.shadowProg);
      gl.uniformMatrix4fv(gl.getUniformLocation(this.shadowProg, 'uMVP'), false, mvp);
      const shPos = gl.getAttribLocation(this.shadowProg, 'aPos');
      gl.bindBuffer(gl.ARRAY_BUFFER, this.shadowPosBuf);
      gl.enableVertexAttribArray(shPos);
      gl.vertexAttribPointer(shPos, 3, gl.FLOAT, false, 0, 0);
      const shUV = gl.getAttribLocation(this.shadowProg, 'aUV');
      gl.bindBuffer(gl.ARRAY_BUFFER, this.shadowUVBuf);
      gl.enableVertexAttribArray(shUV);
      gl.vertexAttribPointer(shUV, 2, gl.FLOAT, false, 0, 0);
      gl.drawArrays(gl.TRIANGLES, 0, 6);
      gl.depthMask(true);

      // 2. 3D Mouse Stand Mesh
      gl.useProgram(this.standProg);
      gl.uniformMatrix4fv(gl.getUniformLocation(this.standProg, 'uMVP'), false, mvp);
      const rgb = (MAT_COLORS[this.colorKey] || MAT_COLORS.ochre).rgb;
      gl.uniform3f(gl.getUniformLocation(this.standProg, 'uColor'), rgb[0], rgb[1], rgb[2]);
      gl.uniform3f(gl.getUniformLocation(this.standProg, 'uCamPos'), camX, camY, camZ);

      const sPos = gl.getAttribLocation(this.standProg, 'aPos');
      gl.bindBuffer(gl.ARRAY_BUFFER, this.standPosBuf);
      gl.enableVertexAttribArray(sPos);
      gl.vertexAttribPointer(sPos, 3, gl.FLOAT, false, 0, 0);

      const sNorm = gl.getAttribLocation(this.standProg, 'aNorm');
      gl.bindBuffer(gl.ARRAY_BUFFER, this.standNormBuf);
      gl.enableVertexAttribArray(sNorm);
      gl.vertexAttribPointer(sNorm, 3, gl.FLOAT, false, 0, 0);

      gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER, this.standIdxBuf);
      gl.drawElements(gl.TRIANGLES, this.standIdxCount, gl.UNSIGNED_SHORT, 0);

      // 3. 3D Game Card inside slot
      if (this.showCard) {
        gl.useProgram(this.cardProg);
        const cardMVP = this.cardDrop > 0 ? mat4Mul(mvp, mat4Translate(0, 0, this.cardDrop)) : mvp;
        gl.uniformMatrix4fv(gl.getUniformLocation(this.cardProg, 'uMVP'), false, cardMVP);
        gl.activeTexture(gl.TEXTURE0);
        gl.bindTexture(gl.TEXTURE_2D, this.cardTex);
        gl.uniform1i(gl.getUniformLocation(this.cardProg, 'uTex'), 0);

        const cPos = gl.getAttribLocation(this.cardProg, 'aPos');
        gl.bindBuffer(gl.ARRAY_BUFFER, this.cardPosBuf);
        gl.enableVertexAttribArray(cPos);
        gl.vertexAttribPointer(cPos, 3, gl.FLOAT, false, 0, 0);

        const cNorm = gl.getAttribLocation(this.cardProg, 'aNorm');
        gl.bindBuffer(gl.ARRAY_BUFFER, this.cardNormBuf);
        gl.enableVertexAttribArray(cNorm);
        gl.vertexAttribPointer(cNorm, 3, gl.FLOAT, false, 0, 0);

        const cUV = gl.getAttribLocation(this.cardProg, 'aUV');
        gl.bindBuffer(gl.ARRAY_BUFFER, this.cardUVBuf);
        gl.enableVertexAttribArray(cUV);
        gl.vertexAttribPointer(cUV, 2, gl.FLOAT, false, 0, 0);

        gl.drawArrays(gl.TRIANGLES, 0, this.cardCount);
      }
    }

    start() {
      if (this.rafId) return;
      const tick = () => {
        this.renderFrame();
        this.rafId = requestAnimationFrame(tick);
      };
      this.rafId = requestAnimationFrame(tick);
    }

    stop() {
      if (this.rafId) {
        cancelAnimationFrame(this.rafId);
        this.rafId = null;
      }
    }
  }

  window.Stand3DViewer = Stand3DViewer;
  window.STAND3D_COLORS = MAT_COLORS;
})();
