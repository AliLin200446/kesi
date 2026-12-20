#version 300 es
// Silk tail ribbon: a round thread seen from the side, Kajiya–Kay sheen
// along its tangent, lit by the same camera-relative light as the cloth.
precision highp float;

in vec3 vT;
in vec3 vS;
in vec3 vV;
in vec3 vNb;
in float vSide;
in float vColor;
in float vAlpha;
in float vEdge;
in float vEdgeGeom;
in float vAlong;
in float vTwistVis;

uniform sampler2D uPalette;
uniform vec3 uLightDir;
uniform vec3 uLightColor;
uniform float uAmbient;
uniform float uSheen;
uniform float uBacklight;
uniform vec3 uBackColor;
uniform float uExposure;

out vec4 outColor;

vec3 toSrgb(vec3 c) {
  c = clamp(c, 0.0, 1.0);
  return mix(c * 12.92, 1.055 * pow(c, vec3(1.0 / 2.4)) - 0.055, step(0.0031308, c));
}
vec3 tonemap(vec3 x) {
  const float k = 0.75;
  vec3 over = max(x - k, 0.0);
  return min(x, vec3(k)) + (1.0 - k) * (1.0 - exp(-over / (1.0 - k)));
}

void main() {
  float s = vSide;
  vec3 thread = texelFetch(uPalette, ivec2(int(vColor + 0.5), 0), 0).rgb;
  vec3 N = normalize(vV * sqrt(max(1.0 - s * s, 0.0)) + vS * s);
  vec3 L = normalize(uLightDir);
  vec3 H = normalize(L + vV);
  float th = dot(normalize(vT), H);
  float sheen = pow(sqrt(max(1.0 - th * th, 0.0)), 40.0);
  // Lying against the back: the side towards the cloth is shaded.
  float ao = mix(0.55, 1.0, clamp(0.5 + 0.5 * dot(N, vNb), 0.0, 1.0));
  // Twisted filaments: oblique stripes around the thread, fading when small.
  float stripe = 0.5 + 0.5 * sin(6.2831853 * (vAlong / 0.35 + 0.5 * s));
  ao *= 1.0 - 0.22 * vTwistVis * stripe;
  float front = 1.0 - 0.85 * uBacklight;
  vec3 col = front * uLightColor * (thread * (uAmbient + max(dot(N, L), 0.0)) * ao + uSheen * 0.4 * sheen)
           + uBacklight * 0.08 * thread * uBackColor;
  // Anti-aliased edge, a one-pixel ramp centred on the intended edge.
  float edge = 1.0 - smoothstep(vEdge - 0.5, vEdge + 0.5, abs(s) * vEdgeGeom);
  float a = vAlpha * edge;
  if (a < 0.003) discard;
  outColor = vec4(toSrgb(tonemap(col * uExposure)), a);
}
