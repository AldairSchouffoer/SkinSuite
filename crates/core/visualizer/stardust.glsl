// Floating through motes of light, near ones large and soft.
void main() {
    vec2 uv = centered();
    uv *= turn(0.12 * sin(time * 0.04) + time * 0.006);
    // Faint clouds far behind them.
    vec2 q = uv * 1.1 + vec2(time * 0.012, 0.0);
    for (int i = 1; i < 6; i++) {
        float n = float(i);
        q += 0.55 / n * sin(q.yx * n * 1.25 + vec2(time * 0.05, travel * 0.05) + n * 1.3);
    }
    float cloud = 0.5 + 0.5 * sin(q.x * 1.6 + q.y * 1.1);
    float r = length(uv);
    vec3 light = colors(0.2 * q.x + 0.1 * q.y) * cloud * cloud * (0.018 + 0.05 * bass + 0.015 * middle);
    light += colors(time * 0.01) * exp(-r * r * 2.2) * (0.02 + 0.07 * bass + 0.05 * pulse);
    const int LAYERS = 22;
    for (int i = 0; i < LAYERS; i++) {
        float n = float(i);
        float at_ = n / float(LAYERS) + travel * 0.035;
        float near = fract(at_);            // 0 far away, 1 passing by
        float round_ = floor(at_);
        float z = mix(3.6, 0.28, near);
        vec2 p = uv * z * 1.25 + vec2(n * 3.71 + round_ * 5.3, n * 7.13 - round_ * 2.9);
        vec2 cell = floor(p);
        vec3 h = hash3(cell + n * 17.0 + round_ * 3.0);
        vec2 to = fract(p) - 0.5 - (h.xy - 0.5) * 0.44;
        to += 0.05 * vec2(sin(time * 0.3 + h.z * 40.0), cos(time * 0.26 + h.x * 40.0));
        float d = length(to);
        // Out of focus when near, sharp in the middle distance.
        float blur = 0.014 + 0.10 * smoothstep(0.35, 1.0, near) + 0.02 * smoothstep(0.35, 0.0, near);
        float size_ = blur * (0.7 + 0.8 * h.y);
        // Each mote has its own note.
        float note = textureLod(sound, vec2(h.x * 0.9 + 0.03, 1.5 / 128.0), 0.0).r;
        float disc = smoothstep(size_, size_ * 0.6, d) * (0.65 + 0.35 * d * d / (size_ * size_)) * 0.0024 / (blur * blur + 0.0012);
        // It ends before its cell does, so that no edge shows.
        vec2 rim = 0.5 - abs(fract(p) - 0.5);
        float inside = smoothstep(0.0, 0.2, min(rim.x, rim.y));
        float halo = exp(-d * d / (size_ * size_ * 6.0)) * 0.05 * inside;
        disc *= smoothstep(0.0, 0.03, min(rim.x, rim.y));
        float show = smoothstep(0.0, 0.25, near) * smoothstep(1.0, 0.86, near) * step(0.55, h.z);
        vec3 hue = mix(colors(h.z * 1.7 + 0.08 * time * 0.1), vec3(1.0), 0.22 * h.y);
        light += hue * (disc + halo) * show * (0.22 + 2.4 * note * note + 0.35 * pulse * h.y);
    }
    result = vec4(light, 1.0);
}
