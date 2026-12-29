// Draws a scene on the graphics card: into a picture of its own, and that
// picture with a soft glow onto the screen.

/** The place of each picture on the graphics card, by its name in the shaders. */
const PLACES = ["sound", "scene", "soft", "crests", "swells"];
/** The part of the screen's own pixels a scene needs: a soft one looks the same with fewer. */
const FINENESS = { silk: 0.5, liquid: 0.8, waves: 1, stardust: 0.7 };
/** A scene is never drawn with more lines than this. */
const LINES = 1600;
const HEAD = "#version 300 es\nprecision highp float;\nprecision highp sampler2D;\n";
const CORNERS = `
out vec2 at;
void main() {
    vec2 corner = vec2(float(gl_VertexID % 2), float(gl_VertexID / 2)) * 2.0;
    at = corner;
    gl_Position = vec4(corner * 2.0 - 1.0, 0.0, 1.0);
}`;
const shaderText = (name) => document.getElementById(name).textContent;

class Stage {
  constructor(canvas, scene) {
    this.canvas = canvas;
    this.scene = scene;
    const gl = (this.gl = canvas.getContext("webgl2", { alpha: false, antialias: false, depth: false, stencil: false }));
    if (!gl) throw new Error("no WebGL2");
    this.make();
  }

  make() {
    const { gl } = this;
    if (!gl.getExtension("EXT_color_buffer_float")) throw new Error("can't draw into fine pictures");
    // Waves' heights are looked up between two columns.
    const fine = !!gl.getExtension("OES_texture_float_linear");
    gl.bindVertexArray(gl.createVertexArray());
    this.sound = gl.createTexture();
    gl.activeTexture(gl.TEXTURE0);
    gl.bindTexture(gl.TEXTURE_2D, this.sound);
    this.smooth(gl.LINEAR);
    gl.texImage2D(gl.TEXTURE_2D, 0, gl.R16F, BANDS, ROWS, 0, gl.RED, gl.FLOAT, null);
    this.glow = this.program(shaderText("glow"));
    this.finish = this.program(shaderText("finish"));
    this.main = this.program(shaderText(this.scene));
    this.sea = this.scene === "waves" ? ["crests", "swells"].map((n) => this.program(shaderText("sea") + shaderText(n))) : null;
    const canvas = (format, kind) => ({ texture: gl.createTexture(), frame: gl.createFramebuffer(), size: [0, 0], format, kind });
    this.picture = canvas(gl.RGBA16F, gl.HALF_FLOAT);
    this.soft = canvas(gl.RGBA16F, gl.HALF_FLOAT);
    // A wave's height needs more than half a number, where the card can do that.
    this.crests = fine ? canvas(gl.RGBA32F, gl.FLOAT) : canvas(gl.RGBA16F, gl.HALF_FLOAT);
    this.swells = canvas(gl.RGBA16F, gl.HALF_FLOAT);
  }

  smooth(smaller) {
    const { gl } = this, set = (name, value) => gl.texParameteri(gl.TEXTURE_2D, name, value);
    set(gl.TEXTURE_MIN_FILTER, smaller);
    set(gl.TEXTURE_MAG_FILTER, gl.LINEAR);
    set(gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
    set(gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
  }

  program(source) {
    const { gl } = this, it = gl.createProgram();
    for (const [kind, text] of [[gl.VERTEX_SHADER, HEAD + CORNERS], [gl.FRAGMENT_SHADER, HEAD + shaderText("common") + source]]) {
      const shader = gl.createShader(kind);
      gl.shaderSource(shader, text);
      gl.compileShader(shader);
      if (!gl.getShaderParameter(shader, gl.COMPILE_STATUS) && !gl.isContextLost()) throw new Error(gl.getShaderInfoLog(shader));
      gl.attachShader(it, shader);
    }
    gl.linkProgram(it);
    if (!gl.getProgramParameter(it, gl.LINK_STATUS) && !gl.isContextLost()) throw new Error(gl.getProgramInfoLog(it));
    const spots = {};
    for (let i = 0; i < gl.getProgramParameter(it, gl.ACTIVE_UNIFORMS); i++) {
      const { name } = gl.getActiveUniform(it, i);
      spots[name] = gl.getUniformLocation(it, name);
    }
    gl.useProgram(it);
    PLACES.forEach((name, place) => spots[name] && gl.uniform1i(spots[name], place));
    return { it, spots };
  }

  /** Draws into `canvas` with `program`, and shows the result to the ones after it. */
  into(canvas, place, size, program, look) {
    const { gl } = this;
    gl.bindFramebuffer(gl.FRAMEBUFFER, canvas.frame);
    gl.activeTexture(gl.TEXTURE0 + place);
    if (canvas.size[0] !== size[0] || canvas.size[1] !== size[1]) {
      gl.bindTexture(gl.TEXTURE_2D, canvas.texture);
      this.smooth(place === 1 ? gl.LINEAR_MIPMAP_LINEAR : gl.LINEAR);
      // The glow is made of a scene's smaller sizes, down to the fifth.
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAX_LEVEL, place === 1 ? 5 : 0);
      gl.texImage2D(gl.TEXTURE_2D, 0, canvas.format, ...size, 0, gl.RGBA, canvas.kind, null);
      gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, gl.TEXTURE_2D, canvas.texture, 0);
      canvas.size = size;
    }
    // A picture can't be looked at while it is drawn into.
    gl.bindTexture(gl.TEXTURE_2D, null);
    gl.viewport(0, 0, ...size);
    this.tell(program, look, size);
    gl.drawArrays(gl.TRIANGLES, 0, 3);
    gl.bindTexture(gl.TEXTURE_2D, canvas.texture);
  }

  tell({ it, spots }, look, size) {
    const { gl } = this;
    gl.useProgram(it);
    gl.uniform2f(spots.size, ...size);
    for (const name of ["time", "travel", "bass", "middle", "treble", "pulse", "slip", "roll"])
      if (spots[name]) gl.uniform1f(spots[name], look.sound[name]);
    if (spots.shown) gl.uniform1f(spots.shown, look.shown);
    ["one", "two", "three"].forEach((name, i) => spots[name] && gl.uniform3f(spots[name], ...look.colors[i]));
  }

  draw(look) {
    const { gl, canvas } = this;
    if (gl.isContextLost()) return;
    const { width, height } = canvas;
    const finest = Math.min(LINES / height, 1) * FINENESS[this.scene] * look.detail;
    const part = (side) => Math.max(8, Math.floor(side * finest));
    const size = [part(width), part(height)];
    gl.activeTexture(gl.TEXTURE0);
    gl.bindTexture(gl.TEXTURE_2D, this.sound);
    gl.texSubImage2D(gl.TEXTURE_2D, 0, 0, 0, BANDS, ROWS, gl.RED, gl.FLOAT, look.sound.rows);
    if (this.sea) {
      this.into(this.crests, 3, [size[0], ROWS / 2], this.sea[0], look);
      // The water is soft, so fewer columns do.
      this.into(this.swells, 4, [Math.max(size[0] >> 2, 2), 64], this.sea[1], look);
    }
    this.into(this.picture, 1, size, this.main, look);
    gl.generateMipmap(gl.TEXTURE_2D);
    this.into(this.soft, 2, [Math.max(size[0] >> 2, 2), Math.max(size[1] >> 2, 2)], this.glow, look);
    gl.bindFramebuffer(gl.FRAMEBUFFER, null);
    gl.viewport(0, 0, width, height);
    this.tell(this.finish, look, [width, height]);
    gl.drawArrays(gl.TRIANGLES, 0, 3);
  }
}
