#version 300 es
// Procedural materials, no textures: walnut (grain along the part's own x),
// bamboo (the shuttle), rope, and thread wound on a pirn (palette colour).
precision highp float;
in vec3 vPos;
in vec3 vN;
in vec3 vObj;
uniform vec3 uColor;          // linear
uniform int uMat;             // 0 wood, 1 dark wood, 2 rope, 3 bamboo, 4 thread on a pirn
uniform vec3 uLightDir, uLightColor, uCamPos, uAxis;
uniform float uAmbient, uExposure, uAlpha;
out vec4 outColor;
//TONE

float h3(vec3 p) {
  p = fract(p * 0.3183099 + 0.1);
  p *= 17.0;
  return fract(p.x * p.y * p.z * (p.x + p.y + p.z));
}
float vnoise(vec3 x) {
  vec3 i = floor(x), f = fract(x);
  f = f * f * (3.0 - 2.0 * f);
  return mix(mix(mix(h3(i), h3(i + vec3(1, 0, 0)), f.x), mix(h3(i + vec3(0, 1, 0)), h3(i + vec3(1, 1, 0)), f.x), f.y),
             mix(mix(h3(i + vec3(0, 0, 1)), h3(i + vec3(1, 0, 1)), f.x), mix(h3(i + vec3(0, 1, 1)), h3(i + vec3(1, 1, 1)), f.x), f.y), f.z);
}

void main() {
  vec3 N = normalize(vN);
  float inside = 1.0;
  if (!gl_FrontFacing) { N = -N; inside = 0.45; }  // the inside of the shuttle, through its slot
  vec3 V = normalize(uCamPos - vPos);
  vec3 L = normalize(uLightDir);
  vec3 H = normalize(L + V);
  float nl = dot(N, L);
  float diff = max((nl + 0.25) / 1.25, 0.0);
  vec3 base = uColor;
  float specK = 0.0, specE = 30.0;
  if (uMat <= 1) {
    // Walnut: long grain with wavy rings, fine streaks. Scales are visual choices.
    float ring = sin((vObj.y * 0.9 + vObj.z * 0.6 + 5.0 * vnoise(vObj * vec3(0.02, 0.35, 0.35))) * 2.4);
    float streak = vnoise(vObj * vec3(0.04, 2.5, 2.5));
    base *= (0.78 + 0.16 * ring) * (0.85 + 0.3 * streak);
    specK = 0.22; specE = 36.0;
  } else if (uMat == 2) {
    base *= 0.8 + 0.2 * sin(vObj.x * 9.0 + vObj.y * 40.0);
    specK = 0.05;
  } else if (uMat == 3) {
    // Bamboo: warm, fine straight fibres along the shuttle.
    base *= 0.88 + 0.12 * vnoise(vec3(vObj.x * 0.2, vObj.y * 30.0, vObj.z * 30.0));
    specK = 0.35; specE = 48.0;
  } else {
    // Silk wound round the pirn: fine turns, a highlight round the pirn.
    base *= 0.82 + 0.18 * sin(vObj.x * 6.0);
    vec3 Tw = normalize(cross(normalize(uAxis), N));
    float th = dot(Tw, H);
    float kk = pow(sqrt(max(1.0 - th * th, 0.0)), 24.0);
    base = base * (uAmbient + diff) + 0.35 * kk * smoothstep(-0.2, 0.3, nl);
    outColor = vec4(toSrgb(tonemap(base * uLightColor * uExposure * inside)), uAlpha);
    return;
  }
  float spec = specK * pow(max(dot(N, H), 0.0), specE) * smoothstep(-0.1, 0.2, nl);
  vec3 col = (base * (uAmbient + diff) + spec) * uLightColor * inside;
  outColor = vec4(toSrgb(tonemap(col * uExposure)), uAlpha);
}
