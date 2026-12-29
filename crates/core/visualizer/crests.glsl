// The crest of every line, for each column of the picture: how high it is and
// its color. A row of this picture is a row of the sea, so the sea itself
// only has to look them up.
void main() {
    float row = floor(gl_FragCoord.y) + slip;
    float z = distance_(row);
    float x = (centered().x + 0.04 * sin(time * 0.05)) * z / 2.15;
    result = vec4(colors(0.10 + 0.24 * abs(x) + row * 0.007), height(x, z));
}
