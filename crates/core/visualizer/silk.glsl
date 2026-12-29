// Drifting through folds of lit silk in the dark.
void main() {
    vec2 uv = centered();
    // The view sways, so nothing ever hangs still.
    vec3 ray = normalize(vec3(uv, 1.7));
    ray.xz *= turn(0.16 * sin(time * 0.071));
    ray.yz *= turn(0.12 * sin(time * 0.053 + 1.0));
    ray.xy *= turn(0.35 * sin(time * 0.031));
    float far = 0.35 * hash1(at * size + fract(time) * 61.0);
    vec3 light = vec3(0.0);
    for (int i = 0; i < 44; i++) {
        vec3 p = ray * far;
        p.z += travel * 0.55;
        vec3 q = p;
        // Folds in folds.
        float f = 0.7;
        for (int j = 0; j < 5; j++) {
            q += sin(q.yzx * f + vec3(0.0, time * 0.13, travel * 0.07) + float(j) * 1.7) / f * 0.62;
            f *= 1.72;
        }
        // Two walls of silk with the way through between them.
        float open = 1.55 + 0.35 * bass;
        float wall = abs(open - abs(q.y + 0.35 * sin(q.x * 0.4)));
        float step_ = 0.045 + 0.24 * wall;
        float near = smoothstep(0.1, 1.6, far) * exp(-far * 0.13);
        float shine = 0.0032 / (0.006 + wall * wall * (1.5 - 0.7 * bass));
        // Fine threads that light up with the high notes.
        float thread = pow(0.5 + 0.5 * sin(q.x * 9.0 + q.z * 3.0), 10.0);
        shine *= 1.0 + thread * (0.35 + 2.6 * treble);
        vec3 hue = colors(q.x * 0.055 + p.z * 0.035 + 0.13 * q.y);
        light += hue * shine * near * step_ * (0.8 + 0.9 * middle + 0.5 * pulse);
        far += step_;
        if (far > 17.0) break;
    }
    // Deep shadows between the folds.
    float top = max(max(light.r, light.g), light.b);
    light *= smoothstep(0.02, 0.62, top) * 0.95 + 0.05;
    result = vec4(light * 1.15, 1.0);
}
