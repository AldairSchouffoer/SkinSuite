// The surface of the sea from the viewer on: its height, and how it leans
// across and away. Further rows are further apart, as the eye sees them.
void main() {
    float z = 0.45 * exp2(floor(gl_FragCoord.y) * 0.0625);
    float x = (centered().x + 0.04 * sin(time * 0.05)) * z / 2.15;
    float up = height(x, z);
    float e = 0.03 * z;
    float across = (height(x + e, z) - height(x - e, z)) / (2.0 * e * 2.15);
    float away = (height(x, z + e) - height(x, z - e)) / (2.0 * e);
    result = vec4(up, across, away, 1.0);
}
