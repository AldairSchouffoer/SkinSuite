// A drop of liquid that floats in the dark and takes the shape of the sound.
float melt(float a, float b, float k) {
    float h = max(k - abs(a - b), 0.0) / k;
    return min(a, b) - h * h * k * 0.25;
}
float body(vec3 p) {
    float big = 1.0 + 0.09 * bass + 0.05 * pulse;
    vec3 q = p;
    q.xz *= turn(travel * 0.16);
    q.xy *= turn(0.4 * sin(time * 0.11));
    float t = travel * 0.55;
    // Slow, wide swells from the bass, smaller ones from the rest.
    float w = sin(q.x * 2.1 + t) * sin(q.y * 1.9 - t * 0.8) * sin(q.z * 2.3 + t * 0.6);
    float r = sin(q.x * 4.3 - t * 1.3 + w * 2.0) * sin(q.y * 4.7 + t) * sin(q.z * 4.1 - t * 0.9);
    float d = length(p) - big + w * (0.13 + 0.22 * bass) + r * (0.03 + 0.10 * middle);
    // Small drops that leave it and melt back in.
    for (int i = 0; i < 4; i++) {
        float n = float(i);
        float a = travel * (0.22 + 0.05 * n) + n * 1.9;
        float out_ = 1.28 + 0.34 * sin(travel * 0.31 + n * 2.4) + 0.16 * pulse;
        vec3 c = vec3(cos(a), 0.62 * sin(a * 0.83 + n), sin(a)) * out_;
        d = melt(d, length(p - c) - (0.15 + 0.035 * n), 0.42);
    }
    return d;
}
vec3 slope(vec3 p) {
    vec2 e = vec2(0.004, -0.004);
    return normalize(e.xyy * body(p + e.xyy) + e.yyx * body(p + e.yyx)
        + e.yxy * body(p + e.yxy) + e.xxx * body(p + e.xxx));
}
// The dark room it hangs in: a few wide, soft lamps in the cover's colors.
vec3 room(vec3 d) {
    float t = time * 0.06;
    vec3 a = normalize(vec3(sin(t), 0.75, cos(t)));
    vec3 b = normalize(vec3(-cos(t * 0.8), -0.35, 0.6 * sin(t)));
    vec3 c = normalize(vec3(cos(t * 0.6 + 2.0), 0.1, -0.8));
    vec3 light = one * pow(max(dot(d, a), 0.0), 7.0) * 1.5;
    light += two * pow(max(dot(d, b), 0.0), 5.0) * 1.1;
    light += three * pow(max(dot(d, c), 0.0), 6.0) * 1.0;
    // A long window that slides over the surface.
    float strip = smoothstep(0.22, 0.0, abs(d.y - 0.42 - 0.1 * sin(d.x * 2.0 + t * 3.0)));
    light += mix(one, vec3(1.0), 0.45) * strip * smoothstep(-0.3, 0.8, d.x) * 0.9;
    return light;
}
void main() {
    vec2 uv = centered();
    vec3 eye = vec3(0.0, 0.0, -4.3);
    vec3 ray = normalize(vec3(uv, 2.35));
    // Behind it: a breath of light that swells with the bass.
    float r = length(uv * vec2(0.8, 1.0));
    vec3 light = colors(0.12 * uv.x + time * 0.01) * exp(-r * r * 1.5) * (0.05 + 0.13 * bass + 0.05 * pulse);
    float far = 2.2;
    float nearest = 10.0;
    bool hit = false;
    for (int i = 0; i < 72; i++) {
        float d = body(eye + ray * far);
        nearest = min(nearest, d);
        if (d < 0.002) { hit = true; break; }
        far += d * 0.7;
        if (far > 7.0) break;
    }
    // Light that clings to its edge.
    vec3 rim = colors(atan(uv.y, uv.x) / TAU + time * 0.02);
    light += rim * exp(-max(nearest, 0.0) * 7.0) * (0.10 + 0.30 * bass + 0.12 * treble);
    if (hit) {
        vec3 p = eye + ray * far;
        vec3 n = slope(p);
        float facing = max(dot(n, -ray), 0.0);
        float edge = pow(1.0 - facing, 3.0);
        vec3 inside = colors(0.35 * n.y + 0.25 * n.x + 0.2 * length(p) + time * 0.015);
        vec3 back = room(reflect(ray, n));
        // Light that shines through from behind.
        vec3 through = room(refract(ray, n, 0.72));
        vec3 skin = inside * (0.035 + 0.10 * facing * (0.5 + bass));
        skin += through * inside * 0.55;
        skin += back * (0.35 + 0.9 * edge);
        skin += rim * edge * (0.55 + 0.6 * middle);
        // Sparks where a lamp hits it, with the high notes.
        vec3 lamp = normalize(vec3(sin(time * 0.06), 0.75, -0.9));
        skin += mix(one, vec3(1.0), 0.7) * pow(max(dot(reflect(ray, n), lamp), 0.0), 60.0) * (0.7 + 1.6 * treble);
        // Soft towards the outline.
        light = mix(light, skin, smoothstep(0.0, 0.16, facing));
    }
    result = vec4(light, 1.0);
}
