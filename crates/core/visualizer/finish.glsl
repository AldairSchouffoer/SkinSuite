// Puts a scene on the screen: a soft glow, gentle edges, and a fine grain
// that keeps the dark gradients from showing steps.
uniform sampler2D scene;
uniform sampler2D soft;     // its glow
uniform float shown;        // 0 dark, 1 there

void main() {
    vec3 light = textureLod(scene, at, 0.0).rgb;
    light += textureLod(soft, at, 0.0).rgb * (0.55 + 0.35 * bass);
    vec2 c = at - 0.5;
    light *= 1.0 - 0.95 * dot(c, c);
    light *= shown;
    // Bright light keeps its color instead of turning flat.
    float top = max(max(light.r, light.g), light.b);
    float kept = 1.0 - exp(-top * 1.35);
    light = light / max(top, 1e-5) * kept;
    light = mix(light, vec3(kept), 0.35 * smoothstep(0.75, 1.0, kept));
    vec3 srgb = pow(max(light, 0.0), vec3(1.0 / 2.2));
    float grain = hash1(gl_FragCoord.xy + fract(time) * 71.0) + hash1(gl_FragCoord.yx + fract(time) * 37.0) - 1.0;
    result = vec4(srgb + grain * 1.6 / 255.0, 1.0);
}
