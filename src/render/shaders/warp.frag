#version 300 es
// Raw silk warp (or a weft behind a shuttle): a thin round thread, lit with
// wrap diffuse, a Kajiya-Kay highlight along the thread, and light shining
// through it when the light is behind (translucent raw silk).
precision highp float;
in vec3 vT;
in vec3 vPos;
in float vAcross;
in float vCover;
in float vAlong;
uniform vec3 uColor;        // linear
uniform vec3 uLightDir, uLightColor, uCamPos;
uniform float uAmbient, uExposure, uAlpha;
out vec4 outColor;
//TONE

void main() {
  vec3 V = normalize(uCamPos - vPos);
  vec3 T = normalize(vT);
  vec3 S = normalize(cross(T, V));
  vec3 F = normalize(cross(S, T));
  float a = clamp(vAcross, -1.0, 1.0);
  vec3 N = normalize(S * a + F * sqrt(max(0.0, 1.0 - a * a)));
  vec3 L = normalize(uLightDir);
  float nl = dot(N, L);
  float diff = max((nl + 0.5) / 1.5, 0.0);
  vec3 H = normalize(L + V);
  float th = dot(T, H);
  // Taut raw silk shines like a string (UX step 3): a narrow, bright line
  // along each thread, plus a broader soft sheen. Visual choices.
  float sinTH = sqrt(max(1.0 - th * th, 0.0));
  float kk = pow(sinTH, 90.0) * smoothstep(-0.3, 0.2, nl);
  float soft = pow(sinTH, 12.0) * smoothstep(-0.3, 0.2, nl);
  float trans = pow(max(dot(-V, L), 0.0), 3.0);
  vec3 col = uColor * uLightColor * (uAmbient + 0.8 * diff) + uLightColor * (0.6 * kk + 0.1 * soft) + uColor * uLightColor * 1.1 * trans;
  float alpha = uAlpha * vCover * (0.7 + 0.3 * sqrt(max(0.0, 1.0 - a * a)));
  outColor = vec4(toSrgb(tonemap(col * uExposure)), alpha);
}
