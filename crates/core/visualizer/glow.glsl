// The soft glow of a scene, from its smaller sizes. It is so soft that a
// small picture of it is enough.
uniform sampler2D scene;

vec3 wide(float level) {
    vec2 px = exp2(level) / vec2(textureSize(scene, 0));
    vec3 sum = textureLod(scene, at, level).rgb * 0.25;
    sum += textureLod(scene, at + px * vec2(0.5, 0.5), level).rgb * 0.125;
    sum += textureLod(scene, at + px * vec2(-0.5, 0.5), level).rgb * 0.125;
    sum += textureLod(scene, at + px * vec2(0.5, -0.5), level).rgb * 0.125;
    sum += textureLod(scene, at + px * vec2(-0.5, -0.5), level).rgb * 0.125;
    sum += textureLod(scene, at + px * vec2(1.0, 0.0), level).rgb * 0.0625;
    sum += textureLod(scene, at + px * vec2(-1.0, 0.0), level).rgb * 0.0625;
    sum += textureLod(scene, at + px * vec2(0.0, 1.0), level).rgb * 0.0625;
    sum += textureLod(scene, at + px * vec2(0.0, -1.0), level).rgb * 0.0625;
    return sum;
}
void main() {
    vec3 soft = wide(2.0) * 0.30 + wide(3.0) * 0.28 + wide(4.0) * 0.24 + wide(5.0) * 0.18;
    result = vec4(soft, 1.0);
}
