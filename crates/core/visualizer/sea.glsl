// The one sea of Waves, for the pictures that are drawn beforehand: the lines
// far out and the water close by are both this surface.
const float HIGHEST = 0.72;
float heard(float x, float row) {
    // Bass in the middle, the high notes out to both sides.
    float side = sqrt(x * x + 0.0016) - 0.03;
    // Through the bands in one curve, where straight lines show corners.
    float place = min(side, 1.0) * 61.0 + 1.0;
    float on = fract(place);
    float off = 1.0 - on;
    vec4 w = vec4(off * off * off, 0.0, 0.0, on * on * on) / 6.0;
    w.y = 2.0 / 3.0 - 0.5 * on * on * (2.0 - on);
    w.z = 1.0 - w.x - w.y - w.w;
    vec2 pair = vec2(w.x + w.y, w.z + w.w);
    vec2 from = floor(place) + vec2(-0.5, 1.5) + vec2(w.y, w.w) / pair;
    float y = (row + 0.5) / 128.0;
    float level = textureLod(sound, vec2(from.x / 64.0, y), 0.0).r * pair.x
        + textureLod(sound, vec2(from.y / 64.0, y), 0.0).r * pair.y;
    return level * smoothstep(1.25, 0.2, side);
}
// Where a moment of the sound is after rolling on for `row` rows.
float distance_(float row) {
    return 0.70 + row * 0.115;
}
// How high the sea is, with the viewer at 0.
float height(float x, float z) {
    float row = (z - 0.70) / 0.115;
    float near = 1.0 - smoothstep(5.0, 24.0, row);
    // Close by a few moments melt together into one big, soft swell. Further
    // out they part into the ridges that the lines draw.
    float at_ = row - slip + near;
    float level = heard(x, max(at_, 0.0));
    float bass_ = heard(0.10, max(at_, 0.0));
    if (near > 0.0) {
        float apart = 0.9 * near;
        float sum = level, low = bass_, all = 1.0;
        for (float n = 1.0; n < 5.0; n += 1.0) {
            float part = 1.0 - n * n * 0.045;
            float then = max(at_ + n * apart, 0.0);
            // Neighbouring notes too, or each would leave a streak.
            float aside = x + (mod(n, 2.0) - 0.5) * (0.16 + 0.05 * n) * near;
            sum += part * heard(aside, then);
            low += part * heard(0.10, then);
            all += part;
        }
        level = sum / all;
        bass_ = low / all;
    }
    // However loud, no wave gets higher than this, and less so close by, where
    // it would stand in front of the view.
    float most = mix(HIGHEST, 0.26, near);
    float ridge = most * (1.0 - exp(-level * 0.52 * mix(1.0, 0.75, near) / most));
    // Slow swells roll out from the viewer to the horizon. The bass lifts them
    // as it passes under them.
    // Water has long hollows and narrow crests.
    float turn_ = z * 4.4 - roll;
    float main_ = exp(1.3 * sin(turn_ + 1.5 * x + 0.8 * sin(x * 1.9 + travel * 0.17))) - 1.47;
    float swell = 0.62 * main_
        + 0.45 * sin(turn_ * 0.57 - 2.3 * x + 1.3)
        + 0.26 * sin(turn_ * 1.6 + 3.9 * x + 0.4);
    // The bass makes them higher, and close by lifts all the water with them.
    float strong = 1.0 - exp(-1.3 * bass_);
    float lift = mix(0.024, 0.034, near) + mix(0.03, 0.085, near) * strong;
    return ridge + swell * lift + 0.18 * near * strong;
}
