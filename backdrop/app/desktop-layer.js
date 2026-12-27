// Keeps a window glued to the desktop: under every app, above the wallpaper, and still there after Win+D.
let api = null;
if (process.platform === 'win32') {
  try {
    const koffi = require('koffi');
    const user32 = koffi.load('user32.dll');
    api = {
      FindWindow: user32.func('intptr_t __stdcall FindWindowW(str16 cls, str16 name)'),
      SetLong: user32.func('intptr_t __stdcall SetWindowLongPtrW(intptr_t hwnd, int index, intptr_t value)'),
      SetPos: user32.func('bool __stdcall SetWindowPos(intptr_t hwnd, intptr_t after, int x, int y, int cx, int cy, uint flags)'),
    };
  } catch (e) {
    console.error('Desktop layer unavailable, widgets may hide on Win+D:', e.message);
  }
}

const GWLP_HWNDPARENT = -8;
const HWND_BOTTOM = 1;
const NOSIZE_NOMOVE_NOACTIVATE = 0x0001 | 0x0002 | 0x0010;

const handleOf = (win) => win.getNativeWindowHandle().readBigInt64LE(0);

function pin(win) {
  if (!api || win.isDestroyed()) return;
  const hwnd = handleOf(win);
  const progman = api.FindWindow('Progman', null);
  if (progman) api.SetLong(hwnd, GWLP_HWNDPARENT, progman);
  sink(win);
}

function sink(win) {
  if (!api || win.isDestroyed()) return;
  api.SetPos(handleOf(win), HWND_BOTTOM, 0, 0, 0, 0, NOSIZE_NOMOVE_NOACTIVATE);
}

module.exports = { pin, sink };
