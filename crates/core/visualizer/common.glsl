// Shared by every scene. The app puts the version and precision above it.
in vec2 at;                 // 0 to 1, from the bottom left
out vec4 result;
uniform vec2 size;          // in pixels
uniform float time;         // seconds, always the same speed
uniform float travel;       // seconds, faster with a faster song
uniform float bass;         // each 0 to 1, eased
uniform float middle;
uniform float treble;
uniform float pulse;        // 1 on a beat, then dying out
uniform float slip;         // how far the newest row of the sound has moved on
uniform float roll;         // how far the big swells of Waves have rolled
uniform vec3 one;           // the cover's colors, linear
uniform vec3 two;
uniform vec3 three;
uniform sampler2D sound;    // bass to treble across, newest first down

const float TAU = 6.2831853;

float hash1(vec2 p) {
    vec3 q = fract(vec3(p.xyx) * 0.1031);
    q += dot(q, q.yzx + 33.33);
    return fract((q.x + q.y) * q.z);
}
vec3 hash3(vec2 p) {
    vec3 q = fract(vec3(p.xyx) * vec3(0.1031, 0.1030, 0.0973));
    q += dot(q, q.yxz + 33.33);
    return fract((q.xxy + q.yzz) * q.zyx);
}
mat2 turn(float a) {
    float c = cos(a), s = sin(a);
    return mat2(c, -s, s, c);
}
// The cover's colors in a ring, so that going round has no seam.
vec3 colors(float t) {
    vec3 w = 0.5 + 0.5 * cos(TAU * (t - vec3(0.0, 0.3333, 0.6667)));
    w *= w;
    return (one * w.x + two * w.y + three * w.z) / (w.x + w.y + w.z);
}
// Across from the middle, with the height 2.
vec2 centered() {
    return (at * 2.0 - 1.0) * vec2(size.x / size.y, 1.0);
}
