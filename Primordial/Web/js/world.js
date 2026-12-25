// ===================== 3D WORLD (three.js r128) =====================
// Draws whatever the engine says. Never changes the rules or uses the game's seeded dice.
const $ = (id) => document.getElementById(id);

const W = (function () {
  'use strict';
  const { CH, meterLevel } = ENG;
  const { U, GEO, canvas, tex, memo, glow, glowTex, std, matte } = LIFE;
  let S = null,
    renderer,
    scene,
    camera,
    sky,
    envGroup,
    actorGroup,
    fxGroup,
    envUpdate = () => {},
    envStep = () => {};
  let sprites = new Map(),
    neighbors = [],
    predator = null,
    fx = [],
    shake = 0,
    HFOV = 50,
    eraToken = 0,
    sheltered = 0,
    calm = false,
    resting = false, // a picture hides the scene completely
    lvlNow = 0,
    titleMode = false,
    storyMode = false, // the opening story: a few cells up close, words below
    labMode = false,
    labRig = null,
    cast = null,
    onPick = null;
  const CAM = {
    yaw: 0,
    pitch: 0,
    tYaw: 0,
    tPitch: 0,
    zoom: 1,
    tZoom: 1,
    drag: null,
    base: V3(0, 5, 17),
    target: V3(0, 3.6, 0),
  };
  const HUE_ME = 186 / 360,
    HUE_NB = 28 / 360;
  let BOUNDS = { x: [-6.6, 6.6], y: [1, 6.6], z: [-2.5, 2.5] };

  // ---------- textures ----------
  const smokeTex = () =>
    memo('smoke', () => {
      const [c, g] = canvas(128, 128);
      for (let i = 0; i < 6; i++) {
        const x = 64 + rnd(-18, 18),
          y = 64 + rnd(-18, 18),
          q = rnd(26, 44),
          r = g.createRadialGradient(x, y, 0, x, y, q);
        r.addColorStop(0, 'rgba(255,255,255,.35)');
        r.addColorStop(1, 'rgba(255,255,255,0)');
        g.fillStyle = r;
        g.fillRect(0, 0, 128, 128);
      }
      return new THREE.CanvasTexture(c);
    });
  const labelTex = (gene) =>
    memo('l_' + gene, () => {
      const [c, g] = canvas(320, 72);
      g.fillStyle = 'rgba(6,20,32,.92)';
      g.beginPath();
      g.roundRect ? g.roundRect(4, 8, 268, 56, 28) : g.rect(4, 8, 268, 56);
      g.fill();
      g.fillStyle = GCOL[gene];
      g.beginPath();
      g.arc(36, 36, 22, 0, 7);
      g.fill();
      drawIcon(g, gene, 36, 36, 30, '#fff');
      g.fillStyle = '#fff';
      g.font = '800 30px Nunito, sans-serif';
      g.textBaseline = 'middle';
      g.fillText('NEW GENE!', 72, 38);
      return tex(c);
    });
  const soilTex = () =>
    memo('soil', () => {
      const [c, g] = canvas(1024, 512),
        r = g.createLinearGradient(0, 0, 0, 512);
      r.addColorStop(0, '#7d5a35');
      r.addColorStop(0.06, '#5f4126');
      r.addColorStop(0.35, '#3c2614');
      r.addColorStop(1, '#1c1009');
      g.fillStyle = r;
      g.fillRect(0, 0, 1024, 512);
      for (let i = 0; i < 620; i++) {
        const y = rnd(8, 512),
          l = rnd(-18, 26);
        g.fillStyle = `rgba(${(70 + l) | 0},${(46 + l * 0.7) | 0},${(26 + l * 0.4) | 0},.55)`;
        g.beginPath();
        g.ellipse(rnd(0, 1024), y, rnd(2, 11), rnd(1.5, 6), rnd(0, 3), 0, 7);
        g.fill();
      }
      for (let i = 0; i < 30; i++) {
        let x = rnd(0, 1024),
          y = 0,
          a = rnd(-0.5, 0.5);
        g.strokeStyle = `rgba(186,150,104,${rnd(0.18, 0.4)})`;
        g.lineWidth = rnd(1, 3);
        g.beginPath();
        g.moveTo(x, y);
        for (let k = 0; k < rnd(8, 20); k++) {
          a += rnd(-0.35, 0.35);
          x += Math.sin(a) * 11;
          y += 8;
          g.lineTo(x, y);
        }
        g.stroke();
      }
      return tex(c);
    });
  // small light and dark specks that make sand, mud and stone look like sand, mud and stone
  const grainTex = () =>
    memo('grain', () => {
      const [c, g] = canvas(256, 256);
      g.fillStyle = '#b9b9b9';
      g.fillRect(0, 0, 256, 256);
      for (let i = 0; i < 5200; i++) {
        const v = Math.random() < 0.5 ? rnd(110, 165) : rnd(195, 245),
          r = i < 160 ? rnd(5, 18) : rnd(0.4, 1.1);
        g.fillStyle = `rgba(${v | 0},${v | 0},${v | 0},${i < 160 ? 0.14 : 0.5})`;
        g.beginPath();
        g.ellipse(rnd(0, 256), rnd(0, 256), r, r * rnd(0.5, 1), rnd(0, 3), 0, 7);
        g.fill();
      }
      const t = tex(c);
      t.wrapS = t.wrapT = THREE.RepeatWrapping;
      t.repeat.set(1, 1);
      return t;
    });
  // glowing cracks in the chimneys
  const crackTex = () =>
    memo('crack', () => {
      const [c, g] = canvas(256, 256);
      g.fillStyle = '#000';
      g.fillRect(0, 0, 256, 256);
      for (let i = 0; i < 11; i++) {
        let x = rnd(0, 256),
          y = rnd(120, 256),
          a = rnd(-0.6, 0.6);
        const path = [[x, y]];
        for (let k = 0; k < rnd(6, 13); k++) {
          a += rnd(-0.7, 0.7);
          x += Math.sin(a) * 13;
          y -= 12;
          path.push([x, y]);
        }
        for (const [w, col] of [
          [9, 'rgba(120,20,0,.5)'],
          [4, 'rgba(255,80,10,.7)'],
          [1.6, '#ffd08a'],
        ]) {
          g.strokeStyle = col;
          g.lineWidth = w;
          g.beginPath();
          path.forEach(([q, r], n) => (n ? g.lineTo(q, r) : g.moveTo(q, r)));
          g.stroke();
        }
      }
      return tex(c);
    });
  const speckTex = () =>
    memo('speck', () => {
      const [c, g] = canvas(64, 64),
        r = g.createRadialGradient(32, 32, 0, 32, 32, 32);
      r.addColorStop(0, '#fffbe0');
      r.addColorStop(0.13, '#ffe08a');
      r.addColorStop(0.22, 'rgba(255,184,60,.5)');
      r.addColorStop(1, 'rgba(255,150,20,0)');
      g.fillStyle = r;
      g.fillRect(0, 0, 64, 64);
      return tex(c);
    });

  // ---------- shaders ----------
  const SKY_V = 'varying vec2 vUv; void main(){ vUv=uv; gl_Position=vec4(position.xy,1.,1.); }';
  const SKY_F = `precision highp float; varying vec2 vUv; uniform vec3 a,b,c,rayCol,tint; uniform float t,rays,horizon,mixT,aspect,stars,picOn,picAsp,movOn; uniform sampler2D pic,mov; uniform vec3 movF; uniform vec2 look;
float h(vec2 p){ return fract(sin(dot(p,vec2(41.3,289.1)))*43758.5453); }
// one frame of the moving layer: how much brighter or darker than the still picture it is
vec3 fr(vec2 p,float i){ p=clamp(p,vec2(.003,.005),vec2(.997,.995)); return texture2D(mov,vec2((p.x+mod(i,5.))/5.,1.-(floor(i/5.)+1.-p.y)/movF.z)).rgb; }
float n(vec2 p){ vec2 i=floor(p),f=fract(p); f=f*f*(3.-2.*f); return mix(mix(h(i),h(i+vec2(1,0)),f.x),mix(h(i+vec2(0,1)),h(i+vec2(1,1)),f.x),f.y); }
void main(){ float y=vUv.y; vec3 col=y>horizon?mix(b,a,smoothstep(horizon,1.,y)):mix(c,b,smoothstep(0.,horizon,y));
 if(picOn>0.){ vec2 k=aspect>picAsp?vec2(1.,picAsp/aspect):vec2(aspect/picAsp,1.); vec2 w=(vUv-.5)*k*.9+.5+clamp(look,-.05,.05); vec3 q=texture2D(pic,w).rgb; if(movOn>0.) q=clamp(q+(mix(fr(w,floor(movF.x)),fr(w,movF.y),fract(movF.x))-.502)*2.*movOn,0.,1.); col=mix(col,q,picOn); }
 col=mix(col,tint,mixT*(.55+.45*n(vUv*3.+t*.05))*(1.-.35*picOn));
 vec2 p=vec2((vUv.x-.62)*aspect,1.25-y); float ang=atan(p.x,p.y); float r=n(vec2(ang*7.+t*.06,t*.05))*.65+n(vec2(ang*17.-t*.09,3.+length(p)*.6))*.35;
 r=smoothstep(.36,1.12,r)*smoothstep(1.35,.1,length(p)); col+=rayCol*r*rays*(1.-.7*picOn);
 col+=(n(vUv*vec2(4.*aspect,4.)+t*.03)-.5)*.035;
 if(stars>0.){ vec2 g=floor(vUv*vec2(150.*aspect,150.)); float s=step(.9965,h(g)); col+=s*stars*(.5+.5*sin(t*2.+h(g+3.)*40.))*smoothstep(.45,1.,y); }
 col+=(h(gl_FragCoord.xy)-.5)/160.; gl_FragColor=vec4(col,1.); }`;
  function setSky(a, b, c, o = {}) {
    const u = sky.material.uniforms;
    u.a.value.set(a);
    u.b.value.set(b);
    u.c.value.set(c);
    u.rays.value = o.rays || 0;
    u.rayCol.value.set(o.rayCol || '#ffffff');
    u.horizon.value = o.horizon == null ? 0.5 : o.horizon;
    u.tint.value.set(o.tint || b);
    u.mixT.value = 0;
    u.stars.value = o.stars || 0;
  }

  // ripples of sunlight on the sea floor
  function caustics(mat, color, amt) {
    mat.onBeforeCompile = (sh) => {
      sh.uniforms.uT = U.t;
      sh.uniforms.uC = { value: new THREE.Color(color) };
      sh.uniforms.uA = { value: amt };
      sh.vertexShader = sh.vertexShader
        .replace('#include <common>', '#include <common>\nvarying vec3 vWp;')
        .replace(
          '#include <fog_vertex>',
          '#include <fog_vertex>\nvWp=(modelMatrix*vec4(transformed,1.)).xyz;',
        );
      sh.fragmentShader = sh.fragmentShader
        .replace(
          '#include <common>',
          '#include <common>\nvarying vec3 vWp; uniform float uT,uA; uniform vec3 uC; float ca(vec2 p){ float v=0.; vec2 q=p; for(int i=0;i<3;i++){ q+=vec2(sin(q.y*1.3+uT*.6),cos(q.x*1.2-uT*.5)); v+=1./(1.+22.*abs(sin(q.x)*cos(q.y))); } return v/3.; }',
        )
        .replace(
          '#include <fog_fragment>',
          'gl_FragColor.rgb+=uC*uA*pow(ca(vWp.xz*.55),1.6);\n#include <fog_fragment>',
        );
    };
    return mat;
  }

  // The chapter's own picture, far behind everything. It already shows the ground, so the drawn ground steps aside.
  let picTok = 0;
  function backdrop(ch) {
    resting = false;
    const u = sky.material.uniforms,
      tok = ++picTok,
      url = window.PIC && PIC(`ch${ch + 1}_world`);
    u.picOn.value = 0;
    u.movOn.value = 0;
    if (!url) return;
    new THREE.TextureLoader().load(
      url,
      (t) => {
        if (tok !== picTok) return t.dispose();
        t.minFilter = THREE.LinearFilter;
        t.generateMipmaps = false;
        if (u.pic.value) u.pic.value.dispose();
        u.pic.value = t;
        u.picAsp.value = t.image.width / t.image.height;
        u.picOn.value = 1;
        envGroup.children.forEach((o) => o.userData.ground && (o.visible = false));
        moving(ch, tok);
      },
      undefined,
      () => {}, // no picture: the drawn scene stays
    );
  }

  // The moving layer of the painting: light, smoke and water, looped. Without it the painting stands still.
  function moving(ch, tok) {
    const u = sky.material.uniforms,
      url = window.MOVE && MOVE.url(`ch${ch + 1}_world`);
    if (!url) return;
    new THREE.TextureLoader().load(
      url,
      (t) => {
        if (tok !== picTok || !MOVE.url(`ch${ch + 1}_world`)) return t.dispose();
        t.minFilter = THREE.LinearFilter;
        t.generateMipmaps = false;
        if (u.mov.value) u.mov.value.dispose();
        u.mov.value = t;
        u.movF.value.z = Math.round((t.image.height * 16 * 5) / (t.image.width * 9));
        u.movOn.value = 0.001; // fades in with the next frames
      },
      undefined,
      () => {},
    );
  }

  // ---------- init ----------
  function init(cv, pickCb) {
    onPick = pickCb;
    renderer = new THREE.WebGLRenderer({
      canvas: cv,
      antialias: true,
      powerPreference: 'high-performance',
    });
    pr = Math.min(2, window.devicePixelRatio || 1);
    renderer.setPixelRatio(pr);
    renderer.outputEncoding = THREE.sRGBEncoding;
    renderer.toneMapping = THREE.ACESFilmicToneMapping;
    renderer.toneMappingExposure = 1;
    scene = new THREE.Scene();
    camera = new THREE.PerspectiveCamera(42, 1, 0.1, 300);
    sky = new THREE.Mesh(
      new THREE.PlaneGeometry(2, 2),
      new THREE.ShaderMaterial({
        vertexShader: SKY_V,
        fragmentShader: SKY_F,
        depthTest: false,
        depthWrite: false,
        uniforms: {
          t: U.t,
          a: { value: new THREE.Color() },
          b: { value: new THREE.Color() },
          c: { value: new THREE.Color() },
          rayCol: { value: new THREE.Color() },
          tint: { value: new THREE.Color() },
          rays: { value: 0 },
          horizon: { value: 0.5 },
          mixT: { value: 0 },
          aspect: { value: 1 },
          stars: { value: 0 },
          pic: { value: null },
          picOn: { value: 0 },
          mov: { value: null },
          movOn: { value: 0 },
          movF: { value: V3(0, 1, 1) }, // frame now, frame next, rows
          picAsp: { value: 16 / 9 },
          look: { value: new THREE.Vector2() },
        },
      }),
    );
    sky.frustumCulled = false;
    sky.renderOrder = -100;
    envGroup = new THREE.Group();
    actorGroup = new THREE.Group();
    fxGroup = new THREE.Group();
    scene.add(sky, envGroup, actorGroup, fxGroup);
    LIFE.init();
    resize();
    window.addEventListener('resize', resize);
    cv.addEventListener('webglcontextlost', (e) => e.preventDefault());
    // drag to look, tap to inspect, wheel or pinch to zoom
    const pts = new Map();
    let pinch = 0;
    cv.addEventListener('pointerdown', (e) => {
      pts.set(e.pointerId, e);
      try {
        cv.setPointerCapture(e.pointerId);
      } catch (_) {}
      CAM.drag = {
        x: e.clientX,
        y: e.clientY,
        yaw: CAM.tYaw,
        pitch: CAM.tPitch,
        moved: pts.size > 1,
      };
      if (pts.size === 2) {
        const [a, b] = [...pts.values()];
        pinch = Math.hypot(a.clientX - b.clientX, a.clientY - b.clientY) * CAM.tZoom;
      }
    });
    cv.addEventListener('pointermove', (e) => {
      if (!pts.has(e.pointerId)) return;
      pts.set(e.pointerId, e);
      if (pts.size === 2) {
        const [a, b] = [...pts.values()];
        CAM.tZoom = clampZ(
          pinch / Math.max(20, Math.hypot(a.clientX - b.clientX, a.clientY - b.clientY)),
        );
        if (CAM.drag) CAM.drag.moved = true;
        return;
      }
      const d = CAM.drag;
      if (!d) return;
      const dx = e.clientX - d.x,
        dy = e.clientY - d.y;
      if (Math.hypot(dx, dy) > 8) d.moved = true;
      if (!d.moved) return;
      CAM.tYaw = Math.max(-0.7, Math.min(0.7, d.yaw - dx * 0.006));
      CAM.tPitch = Math.max(-0.15, Math.min(0.35, d.pitch + dy * 0.004));
    });
    const end = (e) => {
      const d = CAM.drag;
      pts.delete(e.pointerId);
      if (d && !d.moved && e.type === 'pointerup') pick(e.clientX, e.clientY);
      if (!pts.size) CAM.drag = null;
    };
    cv.addEventListener('pointerup', end);
    cv.addEventListener('pointercancel', end);
    cv.addEventListener(
      'wheel',
      (e) => {
        e.preventDefault();
        CAM.tZoom = clampZ(CAM.tZoom * (1 + e.deltaY * 0.001));
      },
      { passive: false },
    );
  }
  const clampZ = (z) => Math.max(0.55, Math.min(1.25, z));
  let pr = 1;
  function resize() {
    if (!renderer) return;
    const w = window.innerWidth,
      h = window.innerHeight;
    renderer.setSize(w, h, false);
    const aspect = w / h;
    camera.aspect = aspect;
    sky.material.uniforms.aspect.value = aspect;
    // keep the play area's width in view on tall phones; use a normal lens on wide screens
    const vf =
      aspect < 1.15
        ? (2 * Math.atan(Math.tan((HFOV * Math.PI) / 360) / aspect) * 180) / Math.PI
        : 44;
    // shift and widen the picture so the action sits between the top and bottom panels
    const topH = titleMode ? h * 0.3 : storyMode ? h * 0.06 : $('top').offsetHeight,
      side = $('bottom').offsetTop <= 0 && !titleMode && !storyMode,
      botH = titleMode ? h * 0.3 : storyMode ? h * 0.52 : side ? 0 : $('bottom').offsetHeight;
    // in the lab the card sits low (or to the right on wide screens) and the phage gets the rest
    if (labMode) {
      const wide = w > h;
      camera.fov = wide
        ? 40
        : Math.min(
            70,
            (2 * Math.atan((Math.tan((14 * Math.PI) / 180) * h) / (h * 0.3)) * 180) / Math.PI,
          );
      camera.setViewOffset(
        w,
        h,
        wide ? Math.round(w * 0.22) : 0,
        wide ? 0 : Math.round(h * 0.335),
        w,
        h,
      );
      camera.updateProjectionMatrix();
      return;
    }
    // in the story the cast fills the upper part and the speech bubbles sit below
    if (cast) {
      const d = CAM.base.distanceTo(CAM.target);
      camera.fov = Math.max(
        w > h ? 34 : 30,
        (2 * Math.atan(cast.wide / d / aspect) * 180) / Math.PI,
      );
      camera.setViewOffset(w, h, 0, Math.round(h * (w > h ? 0.14 : 0.18)), w, h);
      camera.updateProjectionMatrix();
      return;
    }
    const fit =
      (2 *
        Math.atan(
          ((7.6 / 2 / CAM.base.distanceTo(CAM.target)) * h) /
            Math.max(120, h - (side ? 0 : topH) - botH),
        ) *
        180) /
      Math.PI;
    // on sideways phones the panels sit on the right, so the action moves to the left side
    const sideFit = side
      ? (2 * Math.atan(((6.6 / CAM.base.distanceTo(CAM.target)) * h) / (w * 0.45)) * 180) / Math.PI
      : 0;
    camera.fov = Math.min(84, Math.max(38, vf, fit, sideFit));
    const centerY = topH + (h - topH - botH) / 2;
    camera.setViewOffset(
      w,
      h,
      side ? Math.round(w * 0.27) : document.body.classList.contains('docked') ? 175 : 0,
      Math.round(h / 2 - centerY),
      w,
      h,
    );
    camera.updateProjectionMatrix();
  }
  function clearGroup(g) {
    while (g.children.length) {
      const o = g.children.pop();
      o.traverse((n) => {
        if (n.material)
          (Array.isArray(n.material) ? n.material : [n.material]).forEach((m) => {
            if (m.dispose && !m._shared) m.dispose();
          });
        if (n.geometry && !Object.values(GEO).includes(n.geometry) && n.type !== 'Sprite')
          n.geometry.dispose();
      });
    }
  }

  // ---------- environment helpers ----------
  function setCamera(pos, target, hf = 50) {
    CAM.base.copy(pos);
    CAM.target.copy(target);
    HFOV = hf;
    resize();
  }
  function addLights(skyC, ground, int, dir, dirInt, pos) {
    const h = new THREE.HemisphereLight(skyC, ground, int),
      d = new THREE.DirectionalLight(dir, dirInt);
    d.position.set(...pos);
    envGroup.add(h, d);
    return { h, d };
  }
  const ground = (m) => {
    m.userData.ground = true;
    envGroup.add(m);
    return m;
  };
  const gritty = (color, u, v, o = {}) => {
    const map = grainTex().clone();
    map.repeat.set(u, v);
    map.needsUpdate = true;
    return matte(color, Object.assign({ map }, o));
  };
  function terrain(w, d, seg, amp, color, y, freq = 0.25, ca) {
    const geo = new THREE.PlaneGeometry(w, d, seg, seg);
    geo.rotateX(-Math.PI / 2);
    const p = geo.attributes.position;
    for (let i = 0; i < p.count; i++) {
      const x = p.getX(i),
        z = p.getZ(i);
      p.setY(
        i,
        Math.sin(x * freq) * amp +
          Math.cos(z * freq * 1.3 + 1) * amp * 0.7 +
          Math.sin((x + z) * freq * 2.7) * amp * 0.3 +
          Math.sin(z * 5 + Math.sin(x * 0.9) * 1.6) * amp * 0.07,
      );
    }
    geo.computeVertexNormals();
    const mat = gritty(color, w / 5, d / 5);
    if (ca) caustics(mat, ca[0], ca[1]);
    const m = new THREE.Mesh(geo, mat);
    m.position.y = y;
    return ground(m);
  }
  function particles(n, box, color, size, op = 0.7) {
    const geo = new THREE.BufferGeometry(),
      a = new Float32Array(n * 3);
    for (let i = 0; i < n; i++) {
      a[i * 3] = rnd(box[0], box[1]);
      a[i * 3 + 1] = rnd(box[2], box[3]);
      a[i * 3 + 2] = rnd(box[4], box[5]);
    }
    geo.setAttribute('position', new THREE.BufferAttribute(a, 3));
    const m = new THREE.Points(
      geo,
      new THREE.PointsMaterial({
        color,
        size,
        transparent: true,
        opacity: op,
        depthWrite: false,
        map: glowTex(),
        blending: THREE.AdditiveBlending,
        fog: false,
      }),
    );
    m.userData.box = box;
    m.frustumCulled = false;
    envGroup.add(m);
    return m;
  }
  function drift(pts, vy, t) {
    const p = pts.geometry.attributes.position,
      b = pts.userData.box;
    for (let i = 0; i < p.count; i++) {
      let y = p.getY(i) + vy * (0.6 + (0.4 * (i % 5)) / 2);
      if (y < b[2]) y = b[3];
      if (y > b[3]) y = b[2];
      p.setY(i, y);
      p.setX(i, p.getX(i) + Math.sin(t + i) * 0.002);
    }
    p.needsUpdate = true;
  }
  function floaters(n, make) {
    const a = [];
    for (let i = 0; i < n; i++) {
      const g = make();
      g.position.set(rnd(-9, 9), rnd(0.8, 7.5), rnd(-4, 2));
      g.userData.v = V3(rnd(-0.006, 0.006), rnd(-0.004, 0.004), rnd(-0.004, 0.004));
      envGroup.add(g);
      a.push(g);
    }
    return {
      a,
      step(left) {
        const k = Math.round(n * left);
        a.forEach((f, i) => {
          const s = lerp(f.scale.x, i < k ? 1 : 0, 0.05);
          f.scale.setScalar(Math.max(0.001, s));
          f.visible = s > 0.02;
          f.position.add(f.userData.v);
          f.rotation.x += 0.01;
          f.rotation.y += 0.013;
          [
            ['x', -9, 9],
            ['y', 0.6, 7.8],
            ['z', -4, 2],
          ].forEach(([q, lo, hi]) => {
            if (f.position[q] < lo || f.position[q] > hi) f.userData.v[q] *= -1;
          });
        });
      },
    };
  }
  // one weathered stone; many stones are joined into a single shape, so they cost one draw call together
  function stone(at, size, turn, rough = 1, seg = 26) {
    const rows = Math.round(seg * 0.7),
      g = new THREE.SphereGeometry(1, seg, rows),
      p = g.attributes.position,
      s = rnd(0, 50),
      v = V3();
    for (let i = 0; i < p.count; i++) {
      v.fromBufferAttribute(p, i);
      const x = v.x + s,
        n =
          Math.sin(x * 2.3) * Math.sin(v.y * 2.9 + s) * 0.2 +
          Math.abs(Math.sin(x * 4.1 + v.z * 3.3)) * Math.sin(v.y * 5.3 + v.z * 4.7 + s) * 0.13 +
          Math.sin(x * 9.7 + v.y * 8.1) * Math.sin(v.z * 10.3 + s) * 0.045;
      v.multiplyScalar(1 + n * rough);
      p.setXYZ(i, v.x, v.y, v.z);
    }
    g.computeVertexNormals();
    // the first and last column are the same edge: give them the same normals, or a seam shows
    const nr = g.attributes.normal;
    for (let k = 0; k <= rows; k++) {
      const a = k * (seg + 1),
        b = a + seg;
      v.set(nr.getX(a) + nr.getX(b), nr.getY(a) + nr.getY(b), nr.getZ(a) + nr.getZ(b)).normalize();
      nr.setXYZ(a, v.x, v.y, v.z);
      nr.setXYZ(b, v.x, v.y, v.z);
    }
    const o = new THREE.Object3D();
    o.position.copy(at);
    o.scale.copy(size);
    o.rotation.set(0, turn, rnd(-0.3, 0.3));
    o.updateMatrix();
    return g.applyMatrix4(o.matrix);
  }
  function rocks(n, color, zr = [-13, -2], y = -0.4, sz = [0.4, 1.3]) {
    const list = [];
    for (let i = 0; i < n; i++) {
      const s = rnd(...sz);
      list.push(
        stone(
          V3(rnd(-15, 15), y, rnd(...zr)),
          V3(s * rnd(0.9, 1.6), s * rnd(0.6, 1), s),
          rnd(0, 6),
          1,
          sz[1] < 0.5 ? 9 : 18, // small or far away: fewer triangles
        ),
      );
    }
    ground(new THREE.Mesh(LIFE.merge(list), gritty(color, 3, 2)));
  }
  // Darker stones near the camera give depth and fill the bottom of tall screens.
  // Only stones: for most of this story there were no plants anywhere, not even seaweed.
  function foreground(color) {
    const list = [];
    for (const sx of [-1, 1])
      for (let i = 0; i < 4; i++) {
        const k = rnd(0.35, 1);
        list.push(
          stone(
            V3(sx * rnd(1.6 + i * 0.9, 3 + i * 1.5), -0.75, 2.5 + i * 1.6),
            V3(k * rnd(1, 1.7), k * rnd(0.5, 0.8), k),
            rnd(0, 6),
          ),
        );
      }
    ground(new THREE.Mesh(LIFE.merge(list), gritty(color, 3, 2)));
  }

  const ENV = {
    soup() {
      setSky('#63d3e6', '#1a7ba6', '#06304c', {
        rays: 0.42,
        rayCol: '#c9fbff',
        horizon: 0.42,
        tint: '#0b3f5e',
      });
      scene.fog = new THREE.FogExp2('#12607f', 0.034);
      addLights('#bff4ff', '#0a3a50', 0.75, '#e8fbff', 0.7, [2, 12, 5]);
      terrain(90, 60, 60, 0.5, '#7d9a94', -0.6, 0.25, ['#8ff3ff', 0.42]);
      rocks(14, '#2a3a40');
      foreground('#3a5258');
      const fm = new THREE.SpriteMaterial({
        map: speckTex(),
        transparent: true,
        depthWrite: false,
        blending: THREE.AdditiveBlending,
        fog: false,
        toneMapped: false,
      });
      fm._shared = true;
      const food = floaters(44, () => {
        const g = new THREE.Group(),
          s = new THREE.Sprite(fm);
        s.scale.setScalar(rnd(0.45, 0.95));
        g.add(s);
        return g;
      });
      const snow = particles(220, [-16, 16, -1, 14, -12, 6], '#cdf3ff', 0.1, 0.5);
      envStep = (t, l) => {
        food.step(1 - l);
        drift(snow, -0.006, t);
      };
      envUpdate = (t, l) => {
        sky.material.uniforms.mixT.value = l * 0.65;
      };
    },
    swap() {
      setSky('#2a0f1c', '#5a1c1f', '#120509', {
        horizon: 0.36,
        rays: 0.1,
        rayCol: '#ff7a3a',
        tint: '#8c2c14',
      });
      scene.fog = new THREE.FogExp2('#2a0f14', 0.045);
      const L = addLights('#ff9a7a', '#1c0608', 0.5, '#ffb08a', 0.5, [-3, 10, 6]);
      terrain(90, 60, 50, 0.6, '#4a2c28', -0.6, 0.35, ['#ff5a1c', 0.4]);
      rocks(12, '#2b1a18');
      foreground('#3a2220');
      const vents = [];
      [
        [-5.5, -1.8, 5.2, 1.1],
        [5.2, -2.6, 4.4, 1.2],
        [-1, -8, 7, 1.4],
        [11, -7, 6, 1.3],
        [-12, -6, 5, 1.1],
      ].forEach(([x, z, h, r]) => {
        const geo = new THREE.CylinderGeometry(r * 0.4, r * 1.15, h, 36, 30),
          p = geo.attributes.position;
        for (let i = 0; i < p.count; i++) {
          const a = Math.atan2(p.getZ(i), p.getX(i)),
            k =
              1 +
              Math.sin(a * 5 + p.getY(i) * 2) * 0.1 +
              Math.sin(p.getY(i) * 4) * 0.07 +
              Math.sin(a * 11 - p.getY(i) * 5) * 0.05;
          p.setX(i, p.getX(i) * k);
          p.setZ(i, p.getZ(i) * k);
        }
        geo.computeVertexNormals();
        const m = new THREE.Mesh(
          geo,
          gritty('#4a3a38', 2, 3, {
            emissive: '#ffffff',
            emissiveMap: crackTex(),
            emissiveIntensity: 0.5,
          }),
        );
        m.position.set(x, h / 2 - 0.6, z);
        const lava = new THREE.Mesh(
          new THREE.CylinderGeometry(r * 0.3, r * 0.3, 0.14, 12),
          new THREE.MeshBasicMaterial({ color: '#ffb04a', toneMapped: false }),
        );
        lava.position.set(x, h - 0.55, z);
        const gl = glow(0xff6a1c, 0.7, 4);
        gl.position.set(x, h - 0.4, z);
        const pl = new THREE.PointLight('#ff6a1c', 1.4, 14, 2);
        pl.position.set(x, h, z);
        ground(m);
        ground(lava);
        envGroup.add(gl, pl);
        vents.push({ pl, gl, top: V3(x, h - 0.4, z), m });
      });
      const smk = [],
        heat = particles(150, [-14, 14, -0.5, 10, -10, 5], '#ff9a5a', 0.13, 0.6);
      envStep = (t, l) => {
        if (Math.random() < 0.3 && smk.length < 70) {
          const v = vents[Math.floor(Math.random() * vents.length)];
          const s = new THREE.Sprite(
            new THREE.SpriteMaterial({
              map: smokeTex(),
              color: '#5a3035',
              transparent: true,
              opacity: 0.5,
              depthWrite: false,
            }),
          );
          s.position.copy(v.top);
          s.scale.setScalar(0.8);
          s.userData = { v: V3(rnd(-0.01, 0.01), rnd(0.03, 0.05), rnd(-0.01, 0.01)), life: 0 };
          envGroup.add(s);
          smk.push(s);
        }
        for (let i = smk.length - 1; i >= 0; i--) {
          const s = smk[i];
          s.position.add(s.userData.v);
          s.userData.life++;
          s.scale.multiplyScalar(1.011);
          s.material.opacity = Math.max(0, 0.5 - s.userData.life / 280);
          if (s.userData.life > 140 * 1.0 && s.material.opacity <= 0) {
            envGroup.remove(s);
            s.material.dispose();
            smk.splice(i, 1);
          }
        }
        drift(heat, 0.012 + l * 0.025, t);
      };
      envUpdate = (t, l) => {
        vents.forEach((v, i) => {
          v.pl.intensity = 1.2 + l * 2.6 + Math.sin(t * 6 + i) * 0.2;
          v.gl.scale.setScalar(3.2 + l * 3 + Math.sin(t * 5 + i) * 0.2);
          v.m.material.emissiveIntensity = 0.5 + l * 0.9;
        });
        sky.material.uniforms.mixT.value = l * 0.85;
        L.h.intensity = 0.5 + l * 0.4;
      };
    },
    nitro() {
      setSky('#c9f0e4', '#4fa3a8', '#123f4a', {
        horizon: 0.45,
        rays: 0.35,
        rayCol: '#f4ffdc',
        tint: '#6b7f63',
      });
      scene.fog = new THREE.FogExp2('#3f8a90', 0.032);
      addLights('#e8ffff', '#1d4a48', 0.7, '#fffbe0', 0.65, [3, 12, 4]);
      terrain(90, 60, 50, 0.32, '#8f8258', -0.6, 0.2, ['#f0ffd0', 0.4]);
      foreground('#5c6a5c');
      strom(['#5f7f5f', '#6c8a62', '#557658']);
      // nitrogen gas always comes in pairs; one shape per pair keeps them cheap to draw
      const nm = std('#d5f6ff', { emissive: '#5fc6e4', emissiveIntensity: 0.45, roughness: 0.25 });
      nm._shared = true;
      const pair = LIFE.merge(
        [-0.1, 0.1].map((x) => new THREE.SphereGeometry(0.13, 16, 12).translate(x, 0, 0)),
      );
      const n2 = floaters(38, () => new THREE.Mesh(pair, nm));
      const bub = particles(70, [-14, 14, -0.5, 14, -10, 4], '#ffffff', 0.18, 0.5);
      envStep = (t, l) => {
        n2.step(1 - l);
        drift(bub, 0.03, t);
      };
      envUpdate = (t, l) => {
        sky.material.uniforms.mixT.value = l * 0.75;
      };
    },
    oxygen() {
      setSky('#f0c27a', '#b8703c', '#3a2018', {
        horizon: 0.5,
        rays: 0.4,
        rayCol: '#fff0c0',
        tint: '#4fb4d8',
      });
      scene.fog = new THREE.FogExp2('#8a5230', 0.034);
      const L = addLights('#ffe6c0', '#4a2412', 0.75, '#fff4d8', 0.7, [3, 12, 4]);
      terrain(90, 60, 50, 0.35, '#8a4a2a', -0.6, 0.22, ['#ffe0a0', 0.4]);
      foreground('#6a4433');
      strom(['#3f7a5c', '#4b8a5a', '#3a6d58']);
      // banded iron: the rust that oxygen left behind
      for (let i = 0; i < 5; i++) {
        const m = new THREE.Mesh(
          new THREE.BoxGeometry(34, 0.42, 3),
          gritty(i % 2 ? '#a8492f' : '#6a6268', 9, 0.4),
        );
        m.position.set(0, -0.2 + i * 0.42, -15 - i * 0.5);
        ground(m);
      }
      const bub = particles(220, [-14, 14, -0.5, 14, -10, 5], '#d9fbff', 0.26, 0.1),
        dust = particles(120, [-14, 14, -0.5, 12, -10, 5], '#ff9a5a', 0.1, 0.6);
      const fa = new THREE.Color('#8a5230'),
        fb = new THREE.Color('#3a93b5');
      let pulse = 0,
        seen = 0;
      envStep = (t, l) => {
        if (l > seen) {
          pulse = 1;
        }
        seen = l;
        pulse *= 0.985;
        drift(bub, 0.03 + pulse * 0.12, t);
        drift(dust, -0.01, t);
      };
      envUpdate = (t, l) => {
        const k = sky.material.uniforms.mixT;
        k.value = lerp(k.value, l * 0.95, 0.03);
        scene.fog.color.lerpColors(fa, fb, k.value);
        bub.material.opacity = 0.12 + l * 0.5 + pulse * 0.3;
        dust.material.opacity = 0.6 * (1 - l);
      };
    },
    merger() {
      setSky('#7fb6e8', '#3a5fa8', '#141c4a', {
        horizon: 0.45,
        rays: 0.32,
        rayCol: '#ffe2f2',
        tint: '#5a3f8c',
      });
      scene.fog = new THREE.FogExp2('#35539a', 0.032);
      addLights('#dfe8ff', '#2a2058', 0.75, '#fff0fa', 0.7, [2, 12, 6]);
      terrain(90, 60, 50, 0.45, '#4a4a8c', -0.6, 0.22, ['#c9b8ff', 0.4]);
      rocks(10, '#3a3a70');
      foreground('#3e3e72');
      const o2 = particles(160, [-14, 14, -0.5, 14, -10, 5], '#bfe9ff', 0.2, 0.3),
        snow = particles(120, [-14, 14, -1, 14, -12, 6], '#ffd9ee', 0.1, 0.5);
      envStep = (t, l) => {
        drift(o2, 0.02 + l * 0.03, t);
        drift(snow, -0.006, t);
      };
      envUpdate = (t, l) => {
        o2.material.opacity = 0.2 + l * 0.6;
        sky.material.uniforms.mixT.value = l * 0.4;
      };
    },
    together() {
      setSky('#5fd0b8', '#1f7a8c', '#0a2338', {
        horizon: 0.45,
        rays: 0.34,
        rayCol: '#eaffd0',
        tint: '#5a2350',
      });
      scene.fog = new THREE.FogExp2('#1c6676', 0.034);
      addLights('#d8fff2', '#103848', 0.75, '#fbffe0', 0.7, [2, 12, 6]);
      terrain(90, 60, 50, 0.5, '#2c6a68', -0.6, 0.24, ['#b8ffe0', 0.45]);
      rocks(9, '#235356');
      foreground('#2e5254');
      const snow = particles(220, [-16, 16, -1, 14, -12, 6], '#e4fff0', 0.1, 0.5);
      envStep = (t) => drift(snow, -0.005, t);
      envUpdate = (t, l) => {
        sky.material.uniforms.mixT.value = l * 0.6;
      };
    },
    land() {
      setSky('#3f86d8', '#f7c98c', '#e8b27a', { horizon: 0.56, rays: 0.0, tint: '#ffb46a' });
      scene.fog = new THREE.Fog('#e6bd92', 30, 80);
      const L = addLights('#ffeccc', '#5a3d22', 0.6, '#fff1c8', 0.55, [6, 10, 8]);
      [
        [-14, -26, 10, '#75687c'],
        [8, -30, 14, '#6b6078'],
        [22, -24, 9, '#796a7e'],
        [-2, -20, 7, '#86705c'],
      ].forEach(([x, z, r, c]) => {
        const h = new THREE.Mesh(stone(V3(x, -1, z), V3(r * 1.6, r * 0.5, r), 0, 0.3), matte(c));
        ground(h);
      });
      const side = matte('#3a2716'),
        mats = [
          side,
          side,
          matte('#8a6a42'),
          side,
          new THREE.MeshBasicMaterial({ map: soilTex(), fog: false, toneMapped: false }),
          side,
        ];
      const slab = new THREE.Mesh(new THREE.BoxGeometry(40, 13, 12), mats);
      slab.position.set(0, -6.5, -1.9);
      ground(slab);
      const top = terrain(40, 12, 34, 0.07, '#97794c', 0.03, 0.6);
      top.position.z = -1.95;
      // bare stones and a thin crust of microbes; no grass, no leaves
      rocks(16, '#8a7660', [-7, 2.6], 0.05, [0.12, 0.42]);
      const crust = new THREE.InstancedMesh(GEO.sphereLo, matte('#6d8a3c'), 46),
        m4 = new THREE.Matrix4();
      for (let i = 0; i < 46; i++) {
        const s = rnd(0.08, 0.3);
        m4.compose(
          V3(rnd(-13, 13), 0.08, rnd(-6, 3.8)),
          new THREE.Quaternion(),
          V3(s * 1.8, s * 0.28, s),
        );
        crust.setMatrixAt(i, m4);
      }
      ground(crust);
      const pond = new THREE.Mesh(
        new THREE.CircleGeometry(3.4, 36),
        new THREE.MeshStandardMaterial({ color: '#3f86b5', roughness: 0.12, metalness: 0.3 }),
      );
      pond.rotation.x = -Math.PI / 2;
      pond.scale.y = 0.55;
      pond.position.set(-7, 0.16, -5.5);
      ground(pond);
      const sp = V3(5, 11.5, -20),
        sun = new THREE.Mesh(
          GEO.sphere,
          new THREE.MeshBasicMaterial({ color: '#fffbe2', fog: false, toneMapped: false }),
        );
      sun.position.copy(sp);
      const sg = glow(0xffd98a, 0.6, 12);
      sg.position.copy(sp).add(V3(0, 0, -1));
      envGroup.add(sg, sun);
      const beams = [];
      for (let i = 0; i < 7; i++) {
        const dir = V3(-9 + i * 3, 0, rnd(-1, 1)).sub(sp),
          len = dir.length();
        const m = new THREE.Mesh(
          new THREE.CylinderGeometry(0.05, 0.5, len, 10, 1, true),
          new THREE.MeshBasicMaterial({
            color: '#b06cff',
            transparent: true,
            opacity: 0,
            blending: THREE.AdditiveBlending,
            depthWrite: false,
            side: THREE.DoubleSide,
            fog: false,
          }),
        );
        m.position.copy(sp).addScaledVector(dir, 0.5);
        m.quaternion.setFromUnitVectors(V3(0, -1, 0), dir.normalize());
        envGroup.add(m);
        beams.push(m);
      }
      const dust = particles(90, [-14, 14, 0, 10, -8, 4], '#fff1c8', 0.09, 0.4);
      envStep = (t) => drift(dust, 0.002, t);
      envUpdate = (t, l) => {
        sun.scale.setScalar(1.5 + l * 0.8);
        sg.scale.setScalar(10 + l * 10);
        L.d.intensity = 0.5 + l * 0.35;
        beams.forEach(
          (b, i) => (b.material.opacity = (0.01 + l * 0.075) * (0.75 + 0.25 * Math.sin(t * 2 + i))),
        );
        sky.material.uniforms.mixT.value = l * 0.45;
      };
    },
    today() {
      setSky('#e88a9a', '#b84a68', '#4a1230', {
        horizon: 0.5,
        rays: 0.16,
        rayCol: '#ffd0d8',
        tint: '#7f9ad0',
      });
      scene.fog = new THREE.FogExp2('#b04a66', 0.038);
      addLights('#ffe0e6', '#6a1c38', 0.7, '#ffe9ec', 0.6, [2, 10, 8]);
      // body cells, packed the way soft things pack: uneven, overlapping, no two the same size
      const cnt = 20 * 11 + 18 * 7,
        inst = new THREE.InstancedMesh(
          new THREE.SphereGeometry(1, 15, 10),
          std('#d9748a', { roughness: 0.34, emissive: '#6a1a34', emissiveIntensity: 0.35 }),
          cnt,
        ),
        m4 = new THREE.Matrix4(),
        q = new THREE.Quaternion(),
        tone = new THREE.Color();
      let k = 0;
      const put = (x, y, z, flatten) => {
        const s = rnd(0.95, 1.35);
        q.setFromEuler(new THREE.Euler(rnd(-0.2, 0.2), rnd(0, 6), rnd(-0.2, 0.2)));
        m4.compose(V3(x, y, z), q, V3(s, s * flatten, s * rnd(0.85, 1.1)));
        inst.setMatrixAt(k, m4);
        inst.setColorAt(k++, tone.setHSL(0.96 + rnd(-0.015, 0.02), 0.55, rnd(0.6, 0.78)));
      };
      for (let i = 0; i < 20; i++)
        for (let j = 0; j < 11; j++)
          put(
            -17 + i * 1.75 + (j % 2) * 0.85 + rnd(-0.3, 0.3),
            -1.25 + Math.sin(i * 0.7) * 0.18 + rnd(-0.12, 0.12),
            -9 + j * 1.5 + rnd(-0.25, 0.25),
            0.62,
          );
      for (let i = 0; i < 18; i++)
        for (let j = 0; j < 7; j++)
          put(
            -15 + i * 1.75 + (j % 2) * 0.85 + rnd(-0.3, 0.3),
            j * 1.45 + rnd(-0.2, 0.2),
            -10.2 + rnd(-0.4, 0.3),
            0.9,
          );
      ground(inst);
      const g1 = new THREE.TorusGeometry(0.32, 0.2, 12, 24),
        rm = std('#d2203f', { roughness: 0.4, emissive: '#6a0818', emissiveIntensity: 0.4 });
      rm._shared = true;
      const rb = [];
      for (let i = 0; i < 14; i++) {
        const r = new THREE.Group(),
          c = new THREE.Mesh(GEO.sphere, rm);
        c.scale.set(0.34, 0.34, 0.08);
        r.add(new THREE.Mesh(g1, rm), c);
        r.position.set(rnd(-14, 14), rnd(0.5, 8), rnd(-6, -2));
        r.rotation.set(rnd(0, 3), rnd(0, 3), 0);
        r.userData.v = rnd(0.008, 0.02);
        envGroup.add(r);
        rb.push(r);
      }
      const med = particles(160, [-14, 14, -0.5, 12, -8, 5], '#ffffff', 0.2, 0);
      let haze = 0,
        seen = 0;
      envStep = (t, l) => {
        if (l > seen) haze = 1;
        seen = l;
        haze *= 0.992;
        rb.forEach((r) => {
          r.position.x += r.userData.v;
          r.rotation.x += 0.004;
          r.rotation.y += 0.006;
          if (r.position.x > 15) r.position.x = -15;
        });
        drift(med, -0.02, t);
      };
      envUpdate = () => {
        med.material.opacity = haze * 0.8;
        sky.material.uniforms.mixT.value = haze * 0.7;
      };
    },
  };
  function strom(cols) {
    [
      [-7, -3, 2.4, 2],
      [-2.5, -7, 1.8, 1.6],
      [6.6, -4, 2.8, 2.5],
      [12, -8, 2.4, 2],
      [-12, -8, 3, 2.4],
      [3, -10, 2, 1.5],
    ].forEach(([x, z, w, h], n) => {
      // a dome of thin layers, one laid on top of the other by microbes
      const prof = [];
      for (let k = 0; k <= 64; k++) {
        const u = k / 64,
          layer = 1 + 0.035 * Math.abs(Math.sin(u * 34)) - 0.02 * Math.sin(u * 9 + n);
        prof.push(
          new THREE.Vector2(
            Math.max(0.001, w * Math.cos((u * Math.PI) / 2) ** 0.62 * layer),
            h * u,
          ),
        );
      }
      const g = new THREE.LatheGeometry(prof, 44),
        p = g.attributes.position;
      for (let i = 0; i < p.count; i++) {
        const a = Math.atan2(p.getZ(i), p.getX(i)),
          k = 1 + 0.07 * Math.sin(a * 3 + n) + 0.04 * Math.sin(a * 7 + p.getY(i) * 3);
        p.setX(i, p.getX(i) * k);
        p.setZ(i, p.getZ(i) * k);
      }
      g.computeVertexNormals();
      const m = new THREE.Mesh(g, gritty(cols[n % cols.length], 6, 3));
      m.position.set(x, -0.6, z);
      ground(m);
    });
  }

  // ---------- fx ----------
  function addFx(o) {
    fxGroup.add(o.obj);
    fx.push(o);
  }
  function burstAt(pos, color, n = 10) {
    for (let k = 0; k < n; k++) {
      const m = new THREE.Mesh(
        GEO.sphereLo,
        new THREE.MeshBasicMaterial({ color, transparent: true, fog: false }),
      );
      const s = rnd(0.05, 0.13);
      m.scale.setScalar(s);
      m.position.copy(pos);
      const v = V3(rnd(-1, 1), rnd(-1, 1), rnd(-1, 1)).normalize().multiplyScalar(rnd(0.03, 0.08));
      addFx({
        obj: m,
        life: 0,
        max: 45,
        upd: (o) => {
          m.position.add(v);
          v.multiplyScalar(0.95);
          v.y += 0.0008;
          m.material.opacity = 1 - o.life / o.max;
        },
      });
    }
  }
  function ringAt(pos, color) {
    const m = new THREE.Mesh(
      GEO.ring,
      new THREE.MeshBasicMaterial({
        color,
        transparent: true,
        blending: THREE.AdditiveBlending,
        depthWrite: false,
        fog: false,
      }),
    );
    m.position.copy(pos);
    addFx({
      obj: m,
      life: 0,
      max: 38,
      upd: (o) => {
        m.quaternion.copy(camera.quaternion);
        m.scale.setScalar(0.4 + o.life * 0.05);
        m.material.opacity = 1 - o.life / o.max;
      },
    });
    for (let k = 0; k < 12; k++) {
      const s = glow(new THREE.Color(color), 1, 0.32);
      s.position.copy(pos);
      const v = V3(rnd(-1, 1), rnd(-1, 1), rnd(-0.5, 0.5)).normalize().multiplyScalar(0.07);
      addFx({
        obj: s,
        life: 0,
        max: 34,
        upd: (o) => {
          s.position.add(v);
          v.multiplyScalar(0.93);
          s.material.opacity = 1 - o.life / o.max;
        },
      });
    }
  }
  function labelAt(pos, gene) {
    const s = new THREE.Sprite(
      new THREE.SpriteMaterial({
        map: labelTex(gene),
        transparent: true,
        depthTest: false,
        fog: false,
        toneMapped: false,
      }),
    );
    s.scale.set(2.9, 0.65, 1);
    s.position.copy(pos).add(V3(0.3, 1, 0));
    s.renderOrder = 10;
    addFx({
      obj: s,
      life: 0,
      max: 100,
      upd: (o) => {
        s.position.y += 0.008;
        s.material.opacity = o.life < 70 ? 1 : 1 - (o.life - 70) / 30;
      },
    });
  }
  function plasmidFly(from, to, gene, land) {
    const g = new THREE.Group(),
      m = new THREE.Mesh(
        GEO.plasmid,
        new THREE.MeshBasicMaterial({ color: GCOL[gene], fog: false, toneMapped: false }),
      );
    g.add(m, glow(new THREE.Color(GCOL[gene]), 0.8, 1.3));
    g.position.copy(from);
    const curve = new THREE.QuadraticBezierCurve3(
      from.clone(),
      from
        .clone()
        .lerp(to, 0.5)
        .add(V3(0, 2.2, 0)),
      to.clone(),
    );
    addFx({
      obj: g,
      life: -Math.floor(rnd(0, 18)),
      max: 50,
      upd: (o) => {
        g.visible = o.life > 0;
        const k = Math.max(0, o.life) / o.max,
          e = k < 0.5 ? 2 * k * k : 1 - Math.pow(-2 * k + 2, 2) / 2;
        g.position.copy(curve.getPoint(e));
        m.rotation.x += 0.15;
        m.rotation.y += 0.1;
        if (o.life === o.max - 1) {
          ringAt(to, GCOL[gene]);
          land && land();
        }
      },
    });
  }
  function virusFly(to) {
    const g = LIFE.miniPhage('#a64be0');
    g.scale.setScalar(0.2);
    const from = V3(Math.random() < 0.5 ? -9 : 9, to.y + rnd(-1, 1), to.z);
    addFx({
      obj: g,
      life: 0,
      max: 90,
      upd: (o) => {
        g.position.lerpVectors(from, to, Math.min(1, o.life / 45));
        g.rotation.y += 0.06;
        if (o.life > 60) g.scale.setScalar(0.2 * (1 - (o.life - 60) / 30));
      },
    });
  }
  function pillDrop() {
    const g = new THREE.Group(),
      cy = new THREE.CylinderGeometry(0.18, 0.18, 0.36, 14);
    [
      ['#ffffff', 0.18],
      ['#ff4d66', -0.18],
    ].forEach(([c, y]) => {
      const m = std(c, { roughness: 0.3, fog: false }),
        a = new THREE.Mesh(cy, m),
        s = new THREE.Mesh(GEO.sphereLo, m);
      a.position.y = y;
      s.scale.setScalar(0.18);
      s.position.y = y * 2;
      g.add(a, s);
    });
    const land = rnd(1, 4),
      v = rnd(0.12, 0.18);
    g.position.set(rnd(-6, 6), rnd(10, 14), rnd(-2, 2));
    g.rotation.set(rnd(0, 3), 0, rnd(0, 3));
    addFx({
      obj: g,
      life: 0,
      max: 400,
      upd: (o) => {
        g.position.y -= v;
        g.rotation.x += 0.05;
        g.rotation.z += 0.04;
        if (g.position.y < land) {
          o.life = o.max;
          cloudAt(g.position.clone());
        }
      },
    });
  }
  function cloudAt(pos, col = '#ffffff') {
    const s = glow(new THREE.Color(col), 0.5, 0.5);
    s.position.copy(pos);
    addFx({
      obj: s,
      life: 0,
      max: 90,
      upd: (o) => {
        s.scale.setScalar(0.5 + o.life * 0.07);
        s.material.opacity = 0.5 * (1 - o.life / o.max);
      },
    });
  }
  function meteor() {
    const g = new THREE.Group(),
      r = new THREE.Mesh(
        new THREE.DodecahedronGeometry(0.5, 0),
        new THREE.MeshBasicMaterial({ color: '#ffcf8a', fog: false, toneMapped: false }),
      );
    g.add(r, glow(0xff8a2a, 1, 5));
    const a = V3(12, 15, -10),
      b = V3(-3, -0.5, -6);
    addFx({
      obj: g,
      life: 0,
      max: 42,
      upd: (o) => {
        g.position.lerpVectors(a, b, o.life / o.max);
        cloudAt(g.position.clone(), '#ff9a4a');
        if (o.life === o.max - 1) {
          if (!calm) shake = 1.4;
          for (let i = 0; i < 5; i++)
            cloudAt(b.clone().add(V3(rnd(-1, 1), rnd(0, 1), 0)), '#ffd08a');
          burstAt(b, '#ffb46a', 22);
        }
      },
    });
  }

  // ---------- era build / sync ----------
  function lab() {
    S = { ch: 0, gen: 0, cells: [], hosts: [] };
    eraToken++;
    titleMode = true;
    storyMode = false;
    labMode = true;
    cast = null;
    backdrop(-1);
    clearGroup(envGroup);
    clearGroup(actorGroup);
    clearGroup(fxGroup);
    fx = [];
    sprites = new Map();
    neighbors = [];
    predator = null;
    sheltered = 0;
    lvlNow = 0;
    shake = 0;
    CAM.tYaw = CAM.yaw = 0;
    CAM.tPitch = CAM.pitch = 0;
    CAM.zoom = 1.25;
    CAM.tZoom = 1;
    setSky('#4a3f9c', '#1c2358', '#070b22', {
      rays: 0.12,
      rayCol: '#bda6ff',
      horizon: 0.45,
      tint: '#241a5a',
    });
    scene.fog = new THREE.FogExp2('#141a44', 0.02);
    addLights('#d9d0ff', '#1a1440', 0.8, '#ffffff', 0.9, [4, 10, 8]);
    setCamera(V3(0, 2.6, 12.5), V3(0, 1.75, 0), 40);
    const host = new THREE.Mesh(
      GEO.sphere,
      LIFE.skin(0.49, 0.6, { wob: 0.02, lump: 0.03, alpha: 0.8, l: 0.4, zoom: 3 }),
    );
    host.scale.set(7.5, 3, 3.4);
    host.position.y = -2.95;
    envGroup.add(host);
    const ph = LIFE.makePhage();
    envGroup.add(ph);
    const small = [];
    for (let i = 0; i < 5; i++) {
      const q = LIFE.miniPhage(['#5db4ff', '#ff8ec0', '#59d99a'][i % 3]);
      q.scale.setScalar(rnd(0.16, 0.26));
      q.position.set((i % 2 ? 1 : -1) * rnd(3, 6.5), rnd(1.5, 5.5), rnd(-6, -2));
      q.rotation.set(rnd(0, 3), rnd(0, 3), rnd(0, 3));
      envGroup.add(q);
      small.push(q);
    }
    const dust = particles(90, [-9, 9, -1, 8, -8, 3], '#cfc4ff', 0.08, 0.5);
    labRig = { ph, host, push: 0 };
    envStep = (t) => {
      const u = ph.userData;
      labRig.push *= 0.95;
      const sq = 1 - 0.14 * labRig.push;
      ph.scale.y = sq;
      ph.rotation.y += 0.004;
      u.dna.rotation.y += 0.02;
      u.dna.scale.setScalar(1.35 * (1 + 0.05 * Math.sin(t * 2)));
      ph.position.y = Math.sin(t * 1.3) * 0.03;
      small.forEach((q, i) => {
        q.rotation.x += 0.003;
        q.rotation.z += 0.002;
        q.position.y += Math.sin(t + i * 2) * 0.003;
      });
      drift(dust, 0.004, t);
    };
    envUpdate = () => {};
    resize();
  }
  function labPulse(ok) {
    if (!labMode || !labRig) return;
    labRig.push = 1;
    ringAt(V3(0, 0.2, 0.6), ok ? '#ffcf5a' : '#7f8fb8');
    if (ok) burstAt(V3(0, 3.2, 0.6), '#ffcf5a', 16);
  }

  function buildEra(state, o = {}) {
    S = state;
    eraToken++;
    titleMode = !!o.title;
    storyMode = !!o.story;
    labMode = false;
    labRig = null;
    cast = null;
    const key = CH[S.ch].key,
      c = CH[S.ch];
    clearGroup(envGroup);
    clearGroup(actorGroup);
    clearGroup(fxGroup);
    fx = [];
    sprites = new Map();
    neighbors = [];
    predator = null;
    sheltered = 0;
    lvlNow = 0;
    shake = 0;
    CAM.tYaw = CAM.yaw = 0;
    CAM.tPitch = CAM.pitch = 0;
    CAM.zoom = 1.5;
    CAM.tZoom = 1;
    BOUNDS = { x: [-5, 5], y: [1, 6.8], z: [-2, 2] };
    if (key === 'land') {
      BOUNDS = { x: [-5, 5], y: [-3.4, -0.8], z: [4.3, 4.3] };
      setCamera(V3(0, 2.2, 15), V3(0, -0.4, 0), 50);
    } else setCamera(V3(0, 4.4, 15.5), V3(0, 3.7, 0), 49);
    ENV[key]();
    backdrop(S.ch);
    star = { id: null, tag: null };
    if (!titleMode) {
      star.tag = new THREE.Sprite(
        new THREE.SpriteMaterial({
          map: tagTex(starName()),
          transparent: true,
          depthTest: false,
          fog: false,
          toneMapped: false,
        }),
      );
      star.tag.scale.set(1.5, 0.5, 1);
      star.tag.renderOrder = 9;
      star.tag.visible = false;
      actorGroup.add(star.tag);
    }
    if (c.neighbors)
      for (let i = 0; i < 6; i++) {
        const n = LIFE.makeCell(HUE_NB, {
          far: 1,
          tails: 1,
          rod: 0.55,
          ridge: 1,
          sat: 0.9,
          l: 0.5,
        });
        n.scale.setScalar(0.56);
        n.position.set(i % 2 ? rnd(5.7, 6.1) : rnd(-6.1, -5.7), 1.4 + i * 0.95, rnd(-1.5, 1));
        n.userData.ph = rnd(0, 6);
        n.userData.vy = rnd(-0.006, 0.006);
        n.userData.pickInfo = 'neighbor';
        actorGroup.add(n);
        neighbors.push(n);
      }
    if (c.clump && !titleMode) {
      predator = LIFE.makePredator();
      actorGroup.add(predator);
    }
    sync(null);
    if (storyMode) {
      zoom(o.view, true);
      for (const sp of sprites.values()) sp.obj.position.copy(CAM.target);
    }
  }
  // the opening story moves back as the colony grows, and the cells stay in view
  function zoom(k, now) {
    CAM.tZoom = k;
    if (now) CAM.zoom = calm ? k : k * 1.5;
    BOUNDS = { x: [-4.4 * k, 4.4 * k], y: [3.7 - 2.6 * k, 3.7 + 2.6 * k], z: [-1.6 * k, 1.6 * k] };
  }
  // no two cells look quite the same, and the same cell always looks the same
  function bornCell(key, id) {
    const r = (k) => (((Math.sin(id * 12.9898 + k * 78.233) * 43758.5453) % 1) + 1) % 1;
    if (key === 'together')
      return LIFE.makeCell(0.755 + r(1) * 0.02, {
        euk: 1,
        far: 1,
        collar: 1,
        tails: 1,
        up: 1,
        sat: 0.42,
        l: 0.54,
        lump: 0.03 + r(2) * 0.05,
      });
    const rods = key === 'land' || key === 'today';
    return LIFE.makeCell(HUE_ME + r(1) * 0.035 - 0.012, {
      far: 1,
      scar: S.ch > 5,
      rod: rods ? 0.5 + r(2) * 0.35 : 0.06 + r(2) * 0.34,
      tails: S.ch > 0 && key !== 'land' && key !== 'merger' ? 1 : 0,
      lump: 0.04 + r(3) * 0.08,
      l: 0.42 + r(4) * 0.08,
    });
  }
  // One cell carries a name, so there is always somebody to look out for. When it dies, a relative takes the name over.
  let star = null;
  const starName = () => (S.ch > 5 ? 'Grudge' : 'Pip');
  function pickStar() {
    if (S.cells.some((x) => x.id === star.id)) return;
    const kids = S.cells.filter((x) => x.parent === star.id && !x.bad),
      next = kids[0] || S.cells.find((x) => !x.bad) || S.cells[0];
    star.id = next ? next.id : null;
  }
  const tagTex = (name) =>
    memo('tag_' + name, () => {
      const [c, g] = canvas(192, 64);
      g.font = '800 34px Nunito, sans-serif';
      g.textAlign = 'center';
      g.textBaseline = 'middle';
      const w = g.measureText(name).width + 40;
      g.fillStyle = 'rgba(4,20,31,.78)';
      g.beginPath();
      g.roundRect ? g.roundRect(96 - w / 2, 8, w, 48, 24) : g.rect(96 - w / 2, 8, w, 48);
      g.fill();
      g.fillStyle = '#ffe2a0';
      g.fillText(name, 96, 34);
      return tex(c);
    });
  // ---------- the story: one chapter's world with its cast in close-up ----------
  // on land the plant stands in the sun and the cells sit in the soil, in front of its cut edge
  const LAND = [
    [0.2, 0.95, 4.2],
    [-1.6, -1.35, 4.6],
    [1.75, -1.2, 4.6],
    [0.15, -2.5, 4.8],
    [-1.9, -3, 4.8],
  ];
  const SPOTS = {
    1: [[0, 3.4, 0, 1.7]],
    2: [
      [-1.5, 3.1, 0.6, 1.15],
      [1.6, 3.9, -0.6, 1.2],
    ],
    3: [
      [-2, 3.1, 0.4, 1.05],
      [0.35, 4.6, -1, 1.15],
      [2.1, 2.9, 0.6, 1.05],
    ],
    4: [
      [-2.15, 2.9, 0.8, 0.95],
      [-0.75, 4.75, -0.8, 1.05],
      [0.75, 2.75, 1, 0.95],
      [2.3, 4.2, -0.2, 1],
    ],
    5: [
      [-2.3, 2.7, 0.8, 0.88],
      [-1.35, 4.7, -0.8, 0.98],
      [0.1, 3.1, 1, 0.88],
      [1.35, 4.8, -0.6, 0.92],
      [2.4, 2.9, 0.4, 0.9],
    ],
  };
  function stage(ch, keys = []) {
    buildEra({ ch, gen: 0, cells: [], hosts: [] }, { title: true });
    neighbors.forEach((n) => actorGroup.remove(n));
    neighbors = [];
    const spots = SPOTS[Math.min(5, keys.length)] || [];
    let under = 0;
    cast = { on: null, say: 0, list: [], wide: 3.7 };
    if (CH[ch].key === 'land') setCamera(V3(0, 0.7, 14), V3(0, 0.1, 0), 42);
    else setCamera(V3(0, 4.1, 12.5), V3(0, 3.7, 0), 42);
    keys.slice(0, 5).forEach((key, i) => {
      const o = LIFE.makeCast(key);
      if (!o) return;
      const [x, y, z, k] = spots[i],
        big = key === 'mo' ? 1.55 : key === 'gulp' ? 1.2 : 1;
      o.position.set(x, y, z);
      if (CH[ch].key === 'land') o.position.set(...LAND[key === 'sprig' ? 0 : ++under]);
      actorGroup.add(o);
      cast.list.push({ key, o, k: k * big, at: o.position.clone(), ph: i * 1.7 });
    });
    CAM.zoom = calm ? 1 : 1.12;
    resize();
  }
  // Whoever talks comes forward and lets go of a few glowing dots: real cells send signals, not words.
  function speak(key) {
    if (!cast) return;
    cast.on = key;
    const who = cast.list.find((a) => a.key === key);
    if (!who || calm) return;
    const rest = cast.list.filter((a) => a !== who);
    for (let i = 0; i < 14; i++) {
      const s = glow(new THREE.Color('#ffe2a0'), 0.9, rnd(0.16, 0.3)),
        to = rest.length ? rest[i % rest.length].at : who.at.clone().add(V3(0, 2, 0)),
        a = who.at.clone().add(V3(rnd(-0.9, 0.9), rnd(-0.9, 0.9), 0.6)),
        b = to.clone().add(V3(rnd(-0.8, 0.8), rnd(-0.8, 0.8), 0.6));
      s.visible = false;
      addFx({
        obj: s,
        life: -i * 5,
        max: 110,
        upd: (o) => {
          const k = Math.max(0, o.life) / o.max;
          s.visible = o.life > 0;
          s.position.lerpVectors(a, b, k * k * (3 - 2 * k));
          s.position.y += Math.sin(k * 9 + i) * 0.16;
          s.material.opacity = 0.9 * Math.sin(k * Math.PI);
        },
      });
    }
  }
  // a round portrait of one character, taken from the 3D models, for whoever has no painted one
  const faces = {};
  function portrait(key) {
    if (faces[key] || !renderer) return faces[key] || '';
    const o = LIFE.makeCast(key);
    if (!o) return '';
    const N = 192,
      rt = new THREE.WebGLRenderTarget(N, N),
      sc = new THREE.Scene(),
      cam = new THREE.PerspectiveCamera(26, 1, 0.1, 50),
      sun = new THREE.DirectionalLight('#fff', 0.9),
      px = new Uint8Array(N * N * 4),
      [c, g] = canvas(N, N),
      img = g.createImageData(N, N);
    rt.texture.encoding = THREE.sRGBEncoding;
    sc.background = new THREE.Color('#0a2733');
    sun.position.set(-3, 5, 6);
    sc.add(new THREE.HemisphereLight('#dff6ff', '#123', 0.9), sun, o);
    cam.position.z = { twins: 7.6, gulp: 8.4, murmur: 7.4, ember: 7.6, sprig: 6.4 }[key] || 6;
    U.haze.value.set('#0a2733');
    LIFE.setCast(o, false, 2, true);
    renderer.setRenderTarget(rt);
    renderer.render(sc, cam);
    renderer.readRenderTargetPixels(rt, 0, 0, N, N, px);
    renderer.setRenderTarget(null);
    for (let y = 0; y < N; y++)
      img.data.set(px.subarray((N - 1 - y) * N * 4, (N - y) * N * 4), y * N * 4);
    for (let i = 3; i < img.data.length; i += 4) img.data[i] = 255;
    g.putImageData(img, 0, 0);
    rt.dispose();
    return (faces[key] = c.toDataURL());
  }
  function cellRadius() {
    const k = CH[S.ch].key;
    if (k === 'land') return 0.52;
    if (k === 'merger') return 0.44;
    return 0.76 * Math.max(0.68, 1 - Math.max(0, S.cells.length - 14) * 0.012);
  }
  function sync(rep) {
    const c = CH[S.ch],
      flat = c.key === 'land',
      ids = new Set([...S.cells, ...S.hosts].map((x) => x.id));
    let boom = 0;
    for (const [id, sp] of sprites)
      if (!ids.has(id) && !sp.die) {
        sp.die = 1;
        if (sp.kind === 'me') sp.delay = Math.floor(8 + boom++ * 2.2);
      }
    pickStar();
    S.cells.forEach((x) => {
      let sp = sprites.get(x.id);
      if (!sp) {
        const par = x.parent ? sprites.get(x.parent) : null,
          obj = bornCell(c.key, x.id);

        actorGroup.add(obj);
        sp = {
          id: x.id,
          kind: 'me',
          obj,
          v: V3(rnd(-0.02, 0.02), rnd(-0.02, 0.02), flat ? 0 : rnd(-0.02, 0.02)),
          ph: rnd(0, 6),
          born: par ? 0 : 1,
        };
        if (par) {
          obj.position.copy(par.obj.position);
          const d = V3(rnd(-1, 1), rnd(-1, 1), flat ? 0 : rnd(-1, 1))
            .normalize()
            .multiplyScalar(0.06);
          sp.v.copy(d);
          par.v.copy(d).multiplyScalar(-0.6);
          par.obj.userData.mat.uniforms.flash.value = 0.35;
        } else obj.position.set(rnd(...BOUNDS.x), rnd(...BOUNDS.y), rnd(...BOUNDS.z));
        obj.userData.cellId = x.id;
        sprites.set(x.id, sp);
      }
      sp.has = x.g.has(c.need);
      sp.half = c.key === 'nitro' && x.g.has('half');
      sp.sig = c.boost && x.g.has(c.boost);
      sp.bad = x.bad;
    });
    S.hosts.forEach((x, i) => {
      let sp = sprites.get(x.id);
      if (!sp) {
        const plant = c.hostKind === 'plant',
          obj = plant ? LIFE.makePlant() : LIFE.makeHost();
        const X = -5.2 + (i * 10.4) / Math.max(1, c.hosts - 1);
        if (plant) obj.position.set(X, 0.05, rnd(-1, 0.5));
        else {
          obj.position.set(X, i % 2 ? 2.1 : 5.2, -1.2);
          obj.scale.setScalar(1.25);
        }
        obj.userData.side = Math.random() < 0.5 ? -1 : 1;
        actorGroup.add(obj);
        sp = { id: x.id, kind: 'host', plant, obj, y0: obj.position.y, ph: rnd(0, 6) };
        sprites.set(x.id, sp);
      }
      if (!rep || !x.g.has(c.need)) sp.has = x.g.has(c.need);
    });
    if (!rep) return;
    const tok = eraToken,
      me = [...sprites.values()].filter((s) => s.kind === 'me' && !s.die);
    rep.gained.forEach((gn, i) => {
      const sp = sprites.get(gn.id);
      if (sp)
        setTimeout(
          () => {
            if (tok !== eraToken) return;
            ringAt(sp.obj.position.clone(), GCOL[gn.gene]);
            if (i < 3) labelAt(sp.obj.position.clone(), gn.gene);
          },
          250 + i * 90,
        );
    });
    for (const gn of rep.got) {
      const sp = sprites.get(gn.id);
      if (!sp) continue;
      const src = c.hosts
        ? me.filter((m) => m.has)[Math.floor(Math.random() * me.filter((m) => m.has).length)]
        : null;
      const from = src
        ? src.obj.position.clone()
        : neighbors.length
          ? neighbors[Math.floor(Math.random() * neighbors.length)].position.clone()
          : null;
      const to = sp.obj.position.clone().add(V3(0, sp.plant ? 2.2 : 0, 0));
      const done = () => {
        sp.has = true;
      };
      if (from) plasmidFly(from, to, gn.gene, done);
      else {
        ringAt(to, GCOL[gn.gene]);
        done();
      }
    }
    sheltered = rep.act === 'shelter' ? 1 : 0;
    if (rep.dose) {
      if (!calm) shake = 0.8;
      for (let i = 0; i < 12; i++)
        setTimeout(() => {
          if (tok === eraToken) pillDrop();
        }, i * 50);
    }
    if (rep.virus || rep.event === 'phage')
      for (let i = 0; i < 5; i++)
        virusFly(V3(rnd(...BOUNDS.x), rnd(...BOUNDS.y), rnd(...BOUNDS.z)));
    if (rep.event === 'meteor') meteor();
    if (predator && rep.died) {
      predator.userData.lunge = 1;
    }
  }

  // ---------- picking ----------
  const ray = new THREE.Raycaster();
  function pick(x, y) {
    if (!onPick || titleMode || !S) return;
    const v = new THREE.Vector2((x / window.innerWidth) * 2 - 1, -(y / window.innerHeight) * 2 + 1);
    ray.setFromCamera(v, camera);
    let best = null,
      bd = 1e9;
    for (const sp of sprites.values()) {
      if (sp.die || sp.kind !== 'me') continue;
      const p = sp.obj.position,
        d = ray.ray.distanceToPoint(p),
        z = p.distanceTo(camera.position);
      if (d < cellRadius() * 1.35 && z < bd) {
        bd = z;
        best = sp;
      }
    }
    if (best) {
      best.obj.userData.mat.uniforms.flash.value = 0.6;
      onPick(best.id, x, y);
    } else onPick(null);
  }

  // ---------- loop ----------
  let last = 0,
    acc = 0,
    slow = 0,
    frames = 0;
  function stepWorld(t) {
    const lvl = lvlNow,
      flat = CH[S.ch].key === 'land',
      clump = CH[S.ch].clump,
      live = [];
    envStep(t, lvl);
    if (shake > 0) {
      shake *= 0.92;
      if (shake < 0.02) shake = 0;
    }
    neighbors.forEach((n) => {
      n.position.y += n.userData.vy;
      if (n.position.y < 1 || n.position.y > 7) n.userData.vy *= -1;
    });
    for (const sp of sprites.values()) {
      if (sp.kind === 'host') {
        if (sp.die) {
          sp.die++;
          const k = Math.max(0.01, 1 - sp.die / 80);
          if (sp.plant) {
            sp.obj.scale.y = k;
          } else sp.obj.scale.setScalar(1.25 * k);
          if (sp.die > 80) {
            if (!sp.plant) burstAt(sp.obj.position, '#a98bff');
            actorGroup.remove(sp.obj);
            sprites.delete(sp.id);
          }
        }
        continue;
      }
      if (sp.die) {
        if (--sp.delay <= 0) {
          burstAt(sp.obj.position.clone(), sp.obj.userData.mat.uniforms.rim.value);
          actorGroup.remove(sp.obj);
          sprites.delete(sp.id);
        }
        continue;
      }
      live.push(sp);
    }
    const rad = cellRadius(),
      R2 = (rad * 1.9) ** 2;
    let cx = 0,
      cy = 0,
      cz = 0,
      n = 0;
    if (clump)
      for (const s of live)
        if (s.has) {
          cx += s.obj.position.x;
          cy += s.obj.position.y;
          cz += s.obj.position.z;
          n++;
        }
    if (n) {
      cx /= n;
      cy /= n;
      cz /= n;
    }
    for (let i = 0; i < live.length; i++) {
      const a = live[i],
        p = a.obj.position;
      for (let j = i + 1; j < live.length; j++) {
        const q = live[j].obj.position,
          dx = p.x - q.x,
          dy = p.y - q.y,
          dz = flat ? 0 : p.z - q.z,
          d = dx * dx + dy * dy + dz * dz;
        if (d < R2 && d > 1e-4) {
          const k = 0.0016 / Math.sqrt(d);
          a.v.x += dx * k;
          a.v.y += dy * k;
          a.v.z += dz * k;
          live[j].v.x -= dx * k;
          live[j].v.y -= dy * k;
          live[j].v.z -= dz * k;
        }
      }
      const jit = sheltered ? 0.0005 : 0.0015;
      a.v.x += rnd(-jit, jit);
      a.v.y += rnd(-jit, jit);
      if (!flat) a.v.z += rnd(-jit, jit);
      if (clump && a.has && n > 1) {
        a.v.x += (cx - p.x) * 0.0009;
        a.v.y += (cy - p.y) * 0.0009;
        a.v.z += (cz - p.z) * 0.0009;
      }
      if (sheltered && !flat) a.v.y -= 0.0009;
      a.v.multiplyScalar(0.985);
      const mx = a.born < 1 ? 0.06 : 0.022;
      if (a.v.length() > mx) a.v.setLength(mx);
      p.add(a.v);
      [
        ['x', BOUNDS.x],
        ['y', BOUNDS.y],
        ['z', BOUNDS.z],
      ].forEach(([k, b]) => {
        if (p[k] < b[0]) {
          p[k] = b[0];
          a.v[k] = Math.abs(a.v[k]);
        }
        if (p[k] > b[1]) {
          p[k] = b[1];
          a.v[k] = -Math.abs(a.v[k]);
        }
      });
      if (a.born < 1) a.born = Math.min(1, a.born + 0.025);
    }
    if (predator) {
      const u = predator.userData;
      if (u.lunge > 0) {
        u.lunge -= 0.012;
        const k = 1 - u.lunge;
        predator.position.set(lerp(-9.5, 9.5, k) * u.dir, 3.8 + Math.sin(k * 9) * 1.1, 1.2);
        if (u.lunge <= 0) u.dir *= -1;
      } else {
        u.a += 0.0035;
        predator.position.set(Math.sin(u.a) * 6.4 * -1, 5.4 + Math.sin(u.a * 2.3) * 1.1, -4.6);
      }
      const vx = u.lunge > 0 ? u.dir : -Math.cos(u.a);
      predator.rotation.y = vx > 0 ? -0.35 : Math.PI + 0.35;
    }
    for (let i = fx.length - 1; i >= 0; i--) {
      const f = fx[i];
      f.life++;
      f.upd(f);
      if (f.life >= f.max) {
        fxGroup.remove(f.obj);
        f.obj.traverse((n) => {
          if (n.material && !n.material._shared) n.material.dispose();
        });
        fx.splice(i, 1);
      }
    }
  }
  function frame(now) {
    requestAnimationFrame(frame);
    if (!S || !renderer || resting) return;
    const dt = Math.min(100, now - last);
    last = now;
    acc += dt;
    const t = now / 1000;
    U.t.value = t;
    U.haze.value.copy(scene.fog.color);
    U.fog.value = scene.fog.density || 0;
    sky.material.uniforms.look.value.set(CAM.yaw * 0.06, -CAM.pitch * 0.06);
    const mv = sky.material.uniforms;
    if (mv.movOn.value > 0) {
      const frames = mv.movF.value.z * 5,
        f = (t * 10) % frames;
      mv.movF.value.x = f;
      mv.movF.value.y = (Math.floor(f) + 1) % frames;
      mv.movOn.value = calm ? 0 : Math.min(1, mv.movOn.value + dt * 0.001);
    }
    const c = CH[S.ch],
      flat = c.key === 'land';
    lvlNow = lerp(lvlNow, titleMode ? 0.05 : meterLevel(S), Math.min(1, dt * 0.003));
    let n = 0;
    while (acc >= 16.6 && n < 5) {
      stepWorld(t);
      acc -= 16.6;
      n++;
    }
    if (n === 5) acc = 0;
    envUpdate(t, lvlNow);
    CAM.yaw = lerp(
      CAM.yaw,
      CAM.tYaw +
        (CAM.drag || calm ? 0 : Math.sin(t * (titleMode ? 0.1 : 0.15)) * (titleMode ? 0.3 : 0.06)),
      0.06,
    );
    CAM.pitch = lerp(CAM.pitch, CAM.tPitch, 0.06);
    CAM.zoom = lerp(CAM.zoom, CAM.tZoom, 0.05);
    const off = CAM.base.clone().sub(CAM.target),
      r = off.length() * CAM.zoom,
      yaw = Math.atan2(off.x, off.z) + CAM.yaw,
      pit = Math.asin(off.y / off.length()) + CAM.pitch;
    camera.position.set(
      CAM.target.x + r * Math.cos(pit) * Math.sin(yaw),
      CAM.target.y + r * Math.sin(pit),
      CAM.target.z + r * Math.cos(pit) * Math.cos(yaw),
    );
    if (shake > 0) {
      camera.position.x += rnd(-0.15, 0.15) * shake;
      camera.position.y += rnd(-0.15, 0.15) * shake;
    }
    camera.lookAt(CAM.target);
    if (cast)
      for (const a of cast.list) {
        const on = cast.on === a.key,
          m = a.o.userData;
        a.up = lerp(a.up || 0, on ? 1 : 0, 0.07);
        a.o.position.copy(a.at);
        if (!calm) a.o.position.y += Math.sin(t * 0.8 + a.ph) * 0.12;
        a.o.position.z += a.up * 0.9;
        a.o.scale.setScalar(a.k * (1 + 0.07 * a.up));
        if (m.spin || m.parts || m.guests) a.o.lookAt(camera.position);
        LIFE.setCast(a.o, on, t, calm);
      }
    neighbors.forEach((n) => {
      n.lookAt(camera.position);
      LIFE.setCell(n, { kind: 'ok', badge: c.shareGene, calm }, t);
    });
    const rad = cellRadius();
    for (const sp of sprites.values()) {
      const o = sp.obj;
      if (sp.kind === 'host') {
        const burn = sp.has ? 0 : Math.max(0, lvlNow - 0.25) * 1.1;
        if (sp.plant) LIFE.setPlant(o, sp.has, sp.die ? 1 : Math.min(1, burn));
        else {
          o.position.y = sp.y0 + Math.sin(t * 0.7 + sp.ph) * 0.18;
          o.lookAt(camera.position);
          LIFE.setHost(o, sp.has, Math.min(1, burn), t, sp.die);
        }
        continue;
      }
      const mine = sp.id === star.id;
      o.scale.setScalar(rad * (0.55 + 0.45 * sp.born) * (sp.bad ? 0.86 : 1) * (mine ? 1.16 : 1));
      o.lookAt(camera.position);
      const q = o.userData.mat.uniforms,
        named = mine && !titleMode;
      q.spark.value = lerp(q.spark.value, mine && S.ch < 6 ? 1 : 0, 0.08);
      q.scar.value = lerp(q.scar.value, mine && S.ch > 5 ? 1 : 0, 0.08);
      if (named) {
        star.tag.visible = true;
        star.tag.position.copy(o.position);
        star.tag.position.y -= rad * 1.45 + 0.12;
      }
      const need = !flat && c.key !== 'merger',
        danger = need && !sp.has && lvlNow > 0.4 && !titleMode;
      LIFE.setCell(
        o,
        {
          kind: sp.die
            ? 'scared'
            : sheltered
              ? 'rest'
              : sp.bad
                ? 'broken'
                : danger
                  ? 'scared'
                  : 'ok',
          badge: titleMode
            ? null
            : flat
              ? sp.sig
                ? 'sig'
                : null
              : sp.has
                ? c.need
                : sp.half
                  ? 'half'
                  : null,
          lit: sp.has && !flat && GCOL[c.need],
          calm,
        },
        t,
      );
    }
    if (star.tag && !S.cells.length) star.tag.visible = false;
    // drop the resolution on devices that cannot keep up. This empties the canvas, so it comes before drawing
    if (dt < 100) {
      frames++;
      slow += dt;
      if (frames >= 90) {
        const avg = slow / frames;
        if (avg > 27 && pr > 0.8) {
          pr = Math.max(0.8, pr * 0.8);
          renderer.setPixelRatio(pr);
          resize();
        }
        frames = 0;
        slow = 0;
      }
    }
    renderer.render(scene, camera);
  }
  const api = {
    init,
    buildEra,
    lab,
    labPulse,
    sync,
    resize,
    stage,
    speak,
    zoom,
    portrait,
    star: () => star && star.id,
    starName,
    start() {
      requestAnimationFrame(frame);
    },
    calm(v) {
      calm = v;
    },
    rest(v) {
      resting = v;
    },
    webgl: (() => {
      try {
        const c = document.createElement('canvas');
        return !!(c.getContext('webgl') || c.getContext('experimental-webgl'));
      } catch (e) {
        return false;
      }
    })(),
    screenOf(id) {
      const sp = sprites.get(id);
      if (!sp || sp.die) return null;
      const at = (dy) => {
        const p = sp.obj.position.clone();
        p.y += dy;
        p.project(camera);
        return { x: ((p.x + 1) / 2) * innerWidth, y: ((1 - p.y) / 2) * innerHeight };
      };
      const p = at(0);
      return { ...p, r: Math.abs(at(cellRadius()).y - p.y) };
    },
  };
  return api;
})();
