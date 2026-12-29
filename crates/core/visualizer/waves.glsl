// The sound as a sea at night: each moment rolls away to the horizon. Close
// by it is seen as big, soft swells, for lines there would rush past and
// flicker. Further out the same swells carry the lines.
const float ROWS = 64.0;
// Looking down on it from well above the highest wave.
const float EYE = 1.2;
// No water stands higher than this.
const float TALLEST = 0.80;
// Waves before this one can't be seen.
const float FIRST = 6.0;
uniform sampler2D crests;    // from crests.glsl
uniform sampler2D swells;    // from swells.glsl
vec4 swell(float row) {
    return textureLod(swells, vec2(at.x, (row + 0.5) / 64.0), 0.0);
}
// The water at a place on the screen, `down` below the horizon.
vec3 water_at(float across, float down) {
    // The first swell from the viewer on that reaches up to it.
    float i = max(floor(log2((EYE - TALLEST) / max(down, 0.02) / 0.45) * 16.0), 0.0);
    float z = 0.45 * exp2(i / 16.0);
    float gap = (EYE - swell(i).x) / z - down;
    float on = 0.0;
    for (; i < 62.0; i += 1.0) {
        z *= 1.04427378;
        float next = (EYE - swell(i + 1.0).x) / z - down;
        if (next <= 0.0) {
            on = clamp(gap / max(gap - next, 1e-5), 0.0, 1.0);
            break;
        }
        gap = next;
    }
    z *= exp2((on - 1.0) / 16.0);
    // Curved between the rows, where straight lines would show as bands.
    float off = 1.0 - on;
    float a = off * off * off / 6.0;
    float d = on * on * on / 6.0;
    float b = 2.0 / 3.0 - 0.5 * on * on * (2.0 - on);
    float c = 1.0 - a - b - d;
    vec4 here = swell(i - 1.0 + b / (a + b)) * (a + b) + swell(i + 1.0 + d / (c + d)) * (c + d);
    float row = (z - 0.70) / 0.115;
    float x = across * z / 2.15;
    // It mirrors the sky: brightest low above the horizon, where the moon is.
    vec3 ray = normalize(vec3(across * 0.5, -down, 1.0));
    vec3 up = normalize(vec3(-here.y, 1.0, -here.z));
    vec3 back = reflect(ray, up);
    float high = back.y / max(length(back.xz), 0.05);
    float sky = exp(-max(high, 0.0) * 2.0);
    float edge = pow(1.0 - max(dot(-ray, up), 0.0), 2.0);
    float moon = exp(-back.x * back.x * 2.0);
    vec3 hue = colors(0.10 + 0.24 * abs(x) + row * 0.007);
    vec3 light = hue * sky * edge * (0.25 + 0.55 * moon);
    // And its crests are lit from within.
    float crest = smoothstep(0.0, 0.45, here.x);
    light += mix(hue, vec3(1.0), 0.12 * crest) * crest * (0.02 + 0.16 * edge);
    light += hue * 0.007;
    // A loud beat lifts the water without flooding the screen with light.
    light *= 1.7 / (1.0 + 9.0 * dot(light, vec3(0.30, 0.45, 0.25)));
    light *= 0.78 + 0.40 * bass;
    return light * exp(-down * 0.35) * (1.0 - smoothstep(12.0, 40.0, row));
}
void main() {
    vec2 uv = centered();
    uv.x += 0.04 * sin(time * 0.05);
    float level = 0.50 + 0.02 * sin(time * 0.07);
    // The sky: a low moon behind the horizon, its light on the bass.
    vec2 m = vec2(uv.x, uv.y - level);
    float moon = exp(-dot(m * vec2(0.55, 1.25), m * vec2(0.55, 1.25)) * 2.6);
    vec3 light = colors(0.05 + 0.1 * uv.x) * moon * (0.022 + 0.085 * bass + 0.03 * pulse);
    light += two * exp(-abs(m.y) * 9.0) * exp(-m.x * m.x * 0.5) * (0.03 + 0.06 * middle);
    // Stars that twinkle with the high notes.
    vec2 cell = floor(gl_FragCoord.xy / size.y * 46.0);
    vec3 h = hash3(cell + 7.0);
    vec2 in_ = fract(gl_FragCoord.xy / size.y * 46.0) - 0.25 - 0.5 * h.xy;
    float star = step(0.972, h.z) * exp(-dot(in_, in_) * 260.0);
    float seen = smoothstep(0.05, 0.6, uv.y - level);
    light += mix(three, vec3(1.0), 0.6) * star * seen * (0.05 + 0.45 * h.x * h.x + treble * (0.5 + 0.5 * sin(time * 2.0 + h.y * 40.0)));
    // From the front to the back; what stands in front hides what is behind.
    float pixel = 2.0 / size.y;
    float cover = 0.0;
    vec3 sea = vec3(0.0);
    for (float i = FIRST; i < ROWS; i += 1.0) {
        float row = i + slip;
        float z = 0.70 + row * 0.115;
        // In the sky the waves further on are too far below to be seen.
        if ((uv.y - level) * z > 0.35) break;
        vec4 crest = texelFetch(crests, ivec2(gl_FragCoord.x, i), 0);
        vec3 hue = crest.rgb;
        float up = crest.a;
        float y = level - (EYE - up) / z;
        float away = uv.y - y;
        // Too far above this one for any of its light.
        if (away * z > 0.65) continue;
        float fog = exp(-row * 0.052) * smoothstep(7.0, 23.0, row);
        float end = smoothstep(ROWS, ROWS - 14.0, row);
        float thin = max(pixel * 0.9, 0.0055 / z);
        float line = exp(-away * away / (thin * thin));
        float glow = exp(-abs(away) * z * 15.0) * 0.16 * smoothstep(-0.02, 0.0, away + 0.02);
        float high = clamp(up * 2.6, 0.0, 1.0);
        vec3 c = mix(hue, mix(hue, vec3(1.0), 0.35), high) * (0.22 + 1.7 * high) * (line + glow);
        // Below a crest there is dark water with a little of its light in it.
        float solid = smoothstep(pixel, -pixel, away);
        sea += (1.0 - cover) * c * fog * end;
        float water = solid * 0.93 * end;
        sea += (1.0 - cover) * hue * solid * end * 0.05 * high * exp(away * z * 5.0) * fog;
        water *= smoothstep(FIRST, FIRST + 3.0, row);
        cover += (1.0 - cover) * water;
        if (cover > 0.995) break;
    }
    light = light * (1.0 - cover) + sea * 1.25;
    if (cover > 0.0) light += water_at(uv.x, level - uv.y) * cover;
    result = vec4(light, 1.0);
}
