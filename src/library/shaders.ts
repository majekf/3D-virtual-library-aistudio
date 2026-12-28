import * as THREE from 'three';

const NOISE_GLSL = `
float hash21(vec2 p) {
  p = fract(p * vec2(123.34, 456.21));
  p += dot(p, p + 45.32);
  return fract(p.x * p.y);
}

float vnoise(vec2 p) {
  vec2 i = floor(p);
  vec2 f = fract(p);
  vec2 u = f * f * (3.0 - 2.0 * f);
  return mix(
    mix(hash21(i + vec2(0.0, 0.0)), hash21(i + vec2(1.0, 0.0)), u.x),
    mix(hash21(i + vec2(0.0, 1.0)), hash21(i + vec2(1.0, 1.0)), u.x),
    u.y
  );
}

float fbm(vec2 p) {
  float v = 0.0;
  float a = 0.5;
  for (int i = 0; i < 4; i++) {
    v += a * vnoise(p);
    p *= 2.04;
    a *= 0.5;
  }
  return v;
}
`;

/**
 * Natural wispy multi-tongue hearth flame shader with soft feathered edges,
 * delicate flickering tips, and physically calibrated ~2000 K ember-to-gold ramp.
 */
export function createFireplaceFlameMaterial(seed: number): THREE.ShaderMaterial {
  return new THREE.ShaderMaterial({
    uniforms: {
      uTime: { value: 0 },
      uSeed: { value: seed },
      uIntensity: { value: 1.0 },
    },
    vertexShader: `
      varying vec2 vUv;
      uniform float uTime;
      uniform float uSeed;
      void main() {
        vUv = uv;
        vec3 pos = position;
        float w = uv.y * uv.y;
        float sway = sin(uTime * 4.4 + uSeed + uv.y * 5.2) * 0.032 + cos(uTime * 7.8 + uSeed * 1.9) * 0.014;
        pos.x += sway * w;
        pos.z += cos(uTime * 3.7 + uSeed * 2.1 + uv.y * 4.0) * 0.018 * w;
        gl_Position = projectionMatrix * modelViewMatrix * vec4(pos, 1.0);
      }
    `,
    fragmentShader: `
      varying vec2 vUv;
      uniform float uTime;
      uniform float uSeed;
      uniform float uIntensity;
      ${NOISE_GLSL}
      void main() {
        vec2 uv = vUv;
        float cx = (uv.x - 0.5) * 2.0;
        float t = uTime * 2.15 + uSeed;

        // Multi-scale turbulent curl so tongues break softly at the tips
        float n1 = fbm(vec2(cx * 2.2 + uSeed * 0.7, uv.y * 2.8 - t));
        float n2 = fbm(vec2(cx * 5.2 - t * 0.22 + uSeed, uv.y * 5.8 - t * 1.75));
        float n3 = vnoise(vec2(cx * 8.0 + t * 0.4, uv.y * 9.0 - t * 2.6));
        float turb = n1 * 0.52 + n2 * 0.34 + n3 * 0.14;

        // Delicate narrow tapering tongues with soft feathered silhouette
        float width = mix(0.82, 0.05, pow(uv.y, 0.68));
        float warpX = cx + (n1 - 0.5) * 0.68 * uv.y + (n2 - 0.5) * 0.34 * uv.y;
        float edge = 1.0 - smoothstep(width * 0.08, width * 1.05, abs(warpX));
        float vFade = smoothstep(0.0, 0.20, uv.y) * (1.0 - smoothstep(0.28 + turb * 0.56, 0.96, uv.y));
        float body = edge * vFade * (0.45 + turb * 1.05);

        // Detach soft wispy ember lick at the top
        float lick = smoothstep(0.58, 0.88, body);

        // Rich deeper orange-amber ~2000 K fire ramp (zero pale cream wash)
        vec3 deepEmber = vec3(0.76, 0.13, 0.004);
        vec3 amber = vec3(1.0, 0.34, 0.012);
        vec3 gold = vec3(1.0, 0.62, 0.055);
        vec3 core = vec3(1.0, 0.84, 0.24);

        float hGrad = smoothstep(0.0, 0.56, uv.y);
        vec3 col = mix(deepEmber, amber, smoothstep(0.08, 0.44, body) * (0.40 + 0.60 * hGrad));
        col = mix(col, gold, smoothstep(0.42, 0.74, body));
        col = mix(col, core, smoothstep(0.76, 0.96, body) * (1.0 - uv.y * 0.65));

        float alpha = clamp(smoothstep(0.10, 0.58, body) * 0.84 + lick * 0.15, 0.0, 0.94) * uIntensity;
        float lumBoost = 0.72 + smoothstep(0.56, 0.95, body) * 0.68;
        gl_FragColor = vec4(col * lumBoost, alpha);
      }
    `,
    transparent: true,
    depthWrite: false,
    blending: THREE.AdditiveBlending,
    side: THREE.DoubleSide,
  });
}

/**
 * Dark nearly-black irregular charcoal chunks dusted with grey ash on upper faces,
 * with slow pulsing deep orange-to-yellow glow strictly inside cracks/fissures.
 */
export function createCharcoalEmberMaterial(): THREE.ShaderMaterial {
  return new THREE.ShaderMaterial({
    uniforms: {
      uTime: { value: 0 },
    },
    vertexShader: `
      varying vec3 vWorldPos;
      varying vec3 vNormal;
      void main() {
        vNormal = normalize(mat3(modelMatrix) * normal);
        vec4 wp = modelMatrix * vec4(position, 1.0);
        vWorldPos = wp.xyz;
        gl_Position = projectionMatrix * viewMatrix * wp;
      }
    `,
    fragmentShader: `
      varying vec3 vWorldPos;
      varying vec3 vNormal;
      uniform float uTime;
      ${NOISE_GLSL}
      void main() {
        vec2 p = vWorldPos.xz * 18.0 + vWorldPos.yy * 9.0;
        float n1 = fbm(p);
        float n2 = vnoise(p * 3.1 + 7.4);
        float crackA = 1.0 - smoothstep(0.0, 0.11, abs(n1 - 0.50));
        float crackB = 1.0 - smoothstep(0.0, 0.08, abs(n2 - 0.52));
        float fissure = clamp(crackA * 0.85 + crackB * 0.55 * n1, 0.0, 1.0);
        float topMask = smoothstep(0.15, 0.82, vNormal.y);
        float crackGlow = fissure * mix(1.0, 0.42, topMask);

        float pulse = 0.68 + 0.32 * sin(uTime * 1.35 + vWorldPos.x * 7.2 + vWorldPos.z * 9.5 + n1 * 4.0);
        float heat = clamp(crackGlow * pulse, 0.0, 1.0);

        float ashPatch = smoothstep(0.40, 0.78, n2) * topMask * (1.0 - fissure);
        vec3 charcoal = mix(vec3(0.018, 0.014, 0.012), vec3(0.12, 0.115, 0.108), ashPatch * 0.86 + n1 * 0.14);

        vec3 glowCol = mix(vec3(0.84, 0.15, 0.002), vec3(1.00, 0.46, 0.015), smoothstep(0.16, 0.68, heat));
        glowCol = mix(glowCol, vec3(1.00, 0.78, 0.08), smoothstep(0.70, 0.98, heat));

        float warmBounce = (0.04 + 0.05 * max(0.0, vNormal.y)) * pulse;
        vec3 finalCol = charcoal + charcoal * vec3(1.2, 0.52, 0.14) * warmBounce + glowCol * (heat * 2.65);
        gl_FragColor = vec4(finalCol, 1.0);
      }
    `,
    side: THREE.FrontSide,
  });
}

export function createEmberBedMaterial(): THREE.ShaderMaterial {
  return new THREE.ShaderMaterial({
    uniforms: {
      uTime: { value: 0 },
    },
    vertexShader: `
      varying vec2 vUv;
      varying vec3 vWorldPos;
      void main() {
        vUv = uv;
        vec4 wp = modelMatrix * vec4(position, 1.0);
        vWorldPos = wp.xyz;
        gl_Position = projectionMatrix * viewMatrix * wp;
      }
    `,
    fragmentShader: `
      varying vec2 vUv;
      varying vec3 vWorldPos;
      uniform float uTime;
      ${NOISE_GLSL}
      void main() {
        vec2 c = (vUv - 0.5) * 2.0;
        float radial = 1.0 - smoothstep(0.28, 0.96, length(c * vec2(1.15, 0.95)));
        float n = fbm(vWorldPos.xz * 16.0);
        float crack = smoothstep(0.28, 0.78, n);
        float pulse = 0.72 + 0.28 * sin(uTime * 1.15 + n * 6.0 + vWorldPos.z * 5.0);
        float heat = radial * crack * pulse;
        vec3 ash = vec3(0.022, 0.018, 0.016);
        vec3 ember = mix(vec3(0.78, 0.13, 0.002), vec3(1.0, 0.48, 0.018), smoothstep(0.22, 0.82, heat));
        gl_FragColor = vec4(mix(ash, ember * 2.25, smoothstep(0.04, 0.80, heat)), 1.0);
      }
    `,
  });
}

/**
 * Delicate teardrop wax-candle flame shader with gentle draft sway and selective bloom core.
 */
export function createCandleFlameMaterial(seed: number): THREE.ShaderMaterial {
  return new THREE.ShaderMaterial({
    uniforms: {
      uTime: { value: 0 },
      uSeed: { value: seed },
    },
    vertexShader: `
      varying vec2 vUv;
      uniform float uTime;
      uniform float uSeed;
      void main() {
        vUv = uv;
        vec3 pos = position;
        float bend = sin(uTime * 5.8 + uSeed) * 0.004 + sin(uTime * 10.6 + uSeed * 2.1) * 0.002;
        pos.x += bend * uv.y * uv.y;
        gl_Position = projectionMatrix * modelViewMatrix * vec4(pos, 1.0);
      }
    `,
    fragmentShader: `
      varying vec2 vUv;
      uniform float uTime;
      uniform float uSeed;
      void main() {
        float x = (vUv.x - 0.5) * 2.0;
        float y = vUv.y;
        float radius = mix(0.28, 0.0, pow(y, 0.88)) * sin(clamp(y, 0.0, 1.0) * 3.14159);
        float pulse = 0.92 + 0.08 * sin(uTime * 8.7 + uSeed);
        float d = length(vec2(x * 1.15, (y - 0.34) * 0.85));
        float shape = smoothstep(0.56, 0.10, d) * smoothstep(0.0, 0.14, y);
        float teardrop = smoothstep(max(radius, 0.06), 0.0, abs(x)) * smoothstep(0.0, 0.15, y) * (1.0 - smoothstep(0.65, 1.0, y));
        float intensity = clamp(max(shape, teardrop) * pulse, 0.0, 1.0);

        vec3 baseBlue = vec3(0.32, 0.52, 0.92);
        vec3 amber = vec3(1.0, 0.62, 0.22);
        vec3 core = vec3(1.0, 0.95, 0.82);

        vec3 col = mix(amber, core, smoothstep(0.38, 0.88, intensity));
        col = mix(baseBlue, col, smoothstep(0.04, 0.22, y));

        gl_FragColor = vec4(col * 1.9, intensity * 0.92);
      }
    `,
    transparent: true,
    depthWrite: false,
    blending: THREE.AdditiveBlending,
    side: THREE.DoubleSide,
  });
}

/**
 * Atmospheric late-autumn twilight blue sky outside the tall mullioned window:
 * misty drifting storm clouds, distant softened treeline, subtle curved branch silhouettes,
 * and falling rain streaks.
 */
export function createWindowBackdropMaterial(): THREE.ShaderMaterial {
  return new THREE.ShaderMaterial({
    uniforms: {
      uTime: { value: 0 },
    },
    vertexShader: `
      varying vec2 vUv;
      void main() {
        vUv = uv;
        gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
      }
    `,
    fragmentShader: `
      varying vec2 vUv;
      uniform float uTime;
      ${NOISE_GLSL}

      float taperBranch(vec2 p, vec2 a, vec2 b, float r0, float r1) {
        vec2 pa = p - a, ba = b - a;
        float h = clamp(dot(pa, ba) / max(dot(ba, ba), 0.0001), 0.0, 1.0);
        float sway = sin(h * 3.14159) * 0.022;
        vec2 perp = normalize(vec2(-ba.y, ba.x));
        float d = length(pa - ba * h - perp * sway);
        // Soft atmospheric edge (slightly blurred outside focus)
        return 1.0 - smoothstep(mix(r0, r1, h) * 0.35, mix(r0, r1, h) * 1.65, d);
      }

      void main() {
        vec2 uv = vUv;
        // Deep late-evening indigo-blue sky (rich contrast behind rain streaks)
        vec3 zenith = vec3(0.010, 0.018, 0.048);
        vec3 midSky = vec3(0.026, 0.052, 0.118);
        vec3 horizon = vec3(0.068, 0.108, 0.195);
        vec3 sky = mix(horizon, midSky, smoothstep(0.0, 0.52, uv.y));
        sky = mix(sky, zenith, smoothstep(0.42, 1.0, uv.y));

        // Soft drifting night clouds
        float cloud = fbm(vec2(uv.x * 2.8 + uTime * 0.012, uv.y * 2.1 + 1.3));
        float cloud2 = fbm(vec2(uv.x * 5.2 + uTime * 0.019, uv.y * 3.8));
        sky += vec3(0.024, 0.042, 0.088) * smoothstep(0.38, 0.82, cloud * 0.68 + cloud2 * 0.32);

        // Restrained cool silver-blue moon glow hidden behind clouds
        float moonGlow = exp(-length((uv - vec2(0.42, 0.72)) * vec2(1.3, 1.0)) * 3.2);
        sky += vec3(0.11, 0.17, 0.30) * moonGlow * 0.55;

        // Soft misty distant autumn treeline silhouette
        float ridge = 0.22 + fbm(vec2(uv.x * 8.5, 2.0)) * 0.16;
        float trees = 1.0 - smoothstep(ridge - 0.025, ridge + 0.03, uv.y);
        sky = mix(sky, vec3(0.008, 0.012, 0.024), trees * 0.94);

        // Gentle atmospheric mist band near ground
        float mist = exp(-pow((uv.y - 0.24) * 5.5, 2.0)) * 0.10;
        sky += vec3(0.07, 0.11, 0.20) * mist;

        // Crisp bare autumn tree trunk & branching silhouettes outside window
        float bm = 0.0;
        bm = max(bm, taperBranch(uv, vec2(0.84, 0.0), vec2(0.80, 0.38), 0.022, 0.012));
        bm = max(bm, taperBranch(uv, vec2(0.80, 0.38), vec2(0.66, 0.62), 0.011, 0.004));
        bm = max(bm, taperBranch(uv, vec2(0.66, 0.62), vec2(0.44, 0.78), 0.005, 0.0018));
        bm = max(bm, taperBranch(uv, vec2(0.66, 0.62), vec2(0.58, 0.88), 0.004, 0.0015));
        bm = max(bm, taperBranch(uv, vec2(0.80, 0.38), vec2(0.94, 0.66), 0.009, 0.003));
        bm = max(bm, taperBranch(uv, vec2(0.75, 0.48), vec2(0.48, 0.56), 0.006, 0.002));
        bm = max(bm, taperBranch(uv, vec2(0.08, 0.0), vec2(0.18, 0.32), 0.014, 0.007));
        bm = max(bm, taperBranch(uv, vec2(0.18, 0.32), vec2(0.38, 0.48), 0.006, 0.002));
        bm = max(bm, taperBranch(uv, vec2(0.18, 0.32), vec2(0.12, 0.60), 0.005, 0.0018));
        sky = mix(sky, vec3(0.009, 0.013, 0.025), bm * 0.88);

        // Angled falling rain streaks catching faint moonlight
        vec2 rainUv = vec2(uv.x * 54.0 + uv.y * 7.8, uv.y * 5.0 + uTime * 2.5);
        float colId = floor(rainUv.x);
        float speed = 0.75 + hash21(vec2(colId, 3.1)) * 0.95;
        float ry = fract(uv.y * 3.2 + uTime * speed + hash21(vec2(colId, 7.3)));
        float rx = fract(rainUv.x);
        float streak = smoothstep(0.075, 0.0, abs(rx - 0.5)) * smoothstep(0.0, 0.04, ry) * (1.0 - smoothstep(0.16, 0.44, ry));
        streak *= step(0.64, hash21(vec2(colId, floor(uv.y * 3.2 + uTime * speed))));
        sky += vec3(0.24, 0.34, 0.52) * streak * 0.48;

        gl_FragColor = vec4(sky, 1.0);
      }
    `,
    side: THREE.FrontSide,
  });
}

/**
 * Raindrops and beaded rivulets sliding slowly down the wet window pane.
 */
export function createWindowRainGlassMaterial(): THREE.ShaderMaterial {
  return new THREE.ShaderMaterial({
    uniforms: {
      uTime: { value: 0 },
    },
    vertexShader: `
      varying vec2 vUv;
      void main() {
        vUv = uv;
        gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
      }
    `,
    fragmentShader: `
      varying vec2 vUv;
      uniform float uTime;
      ${NOISE_GLSL}
      void main() {
        vec2 uv = vUv;
        float cols = 20.0;
        vec2 gv = vec2(uv.x * cols, uv.y * 3.6);
        float id = floor(gv.x);
        float seed = hash21(vec2(id, 19.7));
        float spd = 0.055 + seed * 0.085;
        float t = uTime * spd + seed * 10.0;
        float dropY = fract(-t);
        float wobble = sin(uv.y * 28.0 + seed * 15.0) * 0.12;
        float fx = fract(gv.x) - 0.5 + wobble;
        float dy = uv.y - dropY;

        float bead = smoothstep(0.11, 0.02, length(vec2(fx * 1.1, dy * 6.5)));
        float trail = step(0.0, dy) * (1.0 - smoothstep(0.0, 0.34, dy)) * smoothstep(0.045, 0.008, abs(fx));
        float staticGrid = vnoise(uv * vec2(92.0, 128.0));
        float tiny = smoothstep(0.83, 0.94, staticGrid) * 0.34;

        float wetness = clamp(bead * 0.85 + trail * 0.4 + tiny, 0.0, 1.0);
        vec3 col = mix(vec3(0.46, 0.62, 0.85), vec3(1.0, 0.82, 0.60), smoothstep(0.3, 0.9, uv.y) * 0.25 + bead * 0.38);
        gl_FragColor = vec4(col, wetness * 0.42);
      }
    `,
    transparent: true,
    depthWrite: false,
    side: THREE.DoubleSide,
  });
}

/**
 * Delicate curling steam rising from the warm teacup.
 */
export function createSteamMaterial(seed: number): THREE.ShaderMaterial {
  return new THREE.ShaderMaterial({
    uniforms: {
      uTime: { value: 0 },
      uSeed: { value: seed },
    },
    vertexShader: `
      varying vec2 vUv;
      uniform float uTime;
      uniform float uSeed;
      void main() {
        vUv = uv;
        vec3 pos = position;
        pos.x += sin(uTime * 1.4 + uv.y * 4.5 + uSeed) * 0.014 * uv.y;
        pos.z += cos(uTime * 1.1 + uv.y * 3.8 + uSeed) * 0.01 * uv.y;
        gl_Position = projectionMatrix * modelViewMatrix * vec4(pos, 1.0);
      }
    `,
    fragmentShader: `
      varying vec2 vUv;
      uniform float uTime;
      uniform float uSeed;
      ${NOISE_GLSL}
      void main() {
        float edge = 1.0 - smoothstep(0.08, 0.48, abs(vUv.x - 0.5));
        float rise = fbm(vec2(vUv.x * 3.0 + uSeed, vUv.y * 2.5 - uTime * 0.55));
        float vFade = smoothstep(0.0, 0.22, vUv.y) * (1.0 - smoothstep(0.42, 0.98, vUv.y));
        float alpha = edge * vFade * smoothstep(0.32, 0.78, rise) * 0.14;
        gl_FragColor = vec4(1.0, 0.95, 0.88, alpha);
      }
    `,
    transparent: true,
    depthWrite: false,
    side: THREE.DoubleSide,
  });
}

/**
 * Soft additive volumetric light cone beneath the floor lamp shade.
 */
export function createLightShaftMaterial(colorHex: number, opacity: number): THREE.ShaderMaterial {
  return new THREE.ShaderMaterial({
    uniforms: {
      uColor: { value: new THREE.Color(colorHex) },
      uOpacity: { value: opacity },
    },
    vertexShader: `
      varying vec2 vUv;
      varying vec3 vNormal;
      varying vec3 vViewPos;
      void main() {
        vUv = uv;
        vNormal = normalize(normalMatrix * normal);
        vec4 mv = modelViewMatrix * vec4(position, 1.0);
        vViewPos = -mv.xyz;
        gl_Position = projectionMatrix * mv;
      }
    `,
    fragmentShader: `
      varying vec2 vUv;
      varying vec3 vNormal;
      varying vec3 vViewPos;
      uniform vec3 uColor;
      uniform float uOpacity;
      void main() {
        vec3 viewDir = normalize(vViewPos);
        float facing = pow(abs(dot(vNormal, viewDir)), 1.65);
        float vertical = smoothstep(0.0, 0.80, vUv.y) * (1.0 - smoothstep(0.90, 1.0, vUv.y));
        float alpha = facing * vertical * uOpacity;
        gl_FragColor = vec4(uColor, alpha);
      }
    `,
    transparent: true,
    depthWrite: false,
    blending: THREE.AdditiveBlending,
    side: THREE.DoubleSide,
  });
}
