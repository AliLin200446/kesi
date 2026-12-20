#version 300 es
// Background of the loom scene: an out-of-focus warm room, procedural (no
// image): a low evening glow from the left, a few soft bokeh discs, dark
// floor, vignette. Moves a little with the camera for parallax.
precision highp float;
uniform vec2 uViewport;
uniform float uYaw, uPitch, uExposure, uFade, uBack;
uniform vec3 uClear;          // sRGB of the plain background it fades to (off the loom)
out vec4 outColor;
//TONE
float h1(float n) { return fract(sin(n * 127.1) * 43758.5453); }
void main() {
  vec2 uv = gl_FragCoord.xy / uViewport;
  float asp = uViewport.x / uViewport.y;
  vec2 q = uv + vec2(-uYaw * 0.12, uPitch * 0.08);
  vec3 col = vec3(0.010, 0.007, 0.005);
  // Evening light through a window on the left.
  float glow = exp(-pow((q.x - 0.1) / 0.32, 2.0)) * smoothstep(0.05, 0.75, q.y);
  col += vec3(0.62, 0.33, 0.12) * 0.55 * glow;
  // A cooler, dimmer opening on the right.
  col += vec3(0.10, 0.11, 0.09) * 0.4 * exp(-pow((q.x - 0.92) / 0.2, 2.0)) * smoothstep(0.3, 0.9, q.y);
  // Bokeh: soft discs, fixed positions.
  for (int i = 0; i < 9; i++) {
    float fi = float(i);
    vec2 c = vec2(h1(fi + 1.0) * 1.2 - 0.1, 0.45 + h1(fi + 7.0) * 0.55);
    float r = 0.03 + 0.07 * h1(fi + 13.0);
    float d = length((q - c) * vec2(asp, 1.0));
    float disc = 1.0 - smoothstep(r * 0.7, r, d);
    col += mix(vec3(0.9, 0.55, 0.25), vec3(0.6, 0.7, 0.55), h1(fi + 3.0)) * 0.06 * disc;
  }
  // Held to the light: a bright window behind the loom.
  col += vec3(1.0, 0.78, 0.5) * 0.9 * uBack * exp(-pow(length((q - vec2(0.5, 0.62)) * vec2(asp * 0.9, 1.4)) / 0.45, 2.0));
  col *= mix(0.35, 1.0, smoothstep(0.0, 0.35, q.y));            // darker floor
  col *= 1.0 - 0.45 * pow(length((uv - 0.5) * vec2(1.1, 1.3)), 2.0); // vignette
  vec3 c = toSrgb(tonemap(col * uExposure));
  outColor = vec4(mix(uClear, c, uFade), 1.0);
}
