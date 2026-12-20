// Pointer lock must be requested directly in a user gesture. A later animation
// frame may lose activation, especially after the browser's own Escape gesture.
export function mouseLook({ canvas, active, pause, getGame }) {
  const hint = document.getElementById("captureHint");
  const owns = () => document.pointerLockElement === canvas;
  let requested,
    waiting = false,
    captured = false;
  const wanted = () => active() && requested && requested === getGame();
  function release() {
    requested = null;
    waiting = false;
    captured = false;
    hint.hidden = true;
    if (owns()) document.exitPointerLock();
  }
  function denied() {
    waiting = false;
    if (!wanted() || owns()) return;
    hint.textContent = canvas.requestPointerLock
      ? "Click to lock mouse  ·  Arrows to look"
      : "Mouse lock unavailable  ·  Arrows to look";
    hint.hidden = false;
  }
  function request() {
    if (!wanted() || waiting || owns()) return;
    if (!canvas.requestPointerLock) return denied();
    waiting = true;
    try {
      // Safari and older browsers return void and report the result via events.
      canvas.requestPointerLock()?.then(granted, denied);
    } catch {
      denied();
    }
  }
  document.addEventListener("pointerlockerror", denied);
  function granted() {
    if (!owns()) return;
    waiting = false;
    if (!wanted()) return release(); // a late grant must never trap the menu
    captured = true;
    hint.hidden = true;
  }
  document.addEventListener("pointerlockchange", () => {
    if (owns()) granted();
    else if (captured) {
      // The browser can consume Escape before the game sees a keydown.
      captured = false;
      if (wanted()) pause();
    }
  });
  return {
    screen(capture) {
      // Pointer lock is a mouse transport, never a camera mode. Touch,
      // gamepad and a denied lock all keep the same steerable view.
      if (!capture) return release();
      requested = getGame();
      request();
    },
    retry() {
      if (!hint.hidden && wanted()) request();
    },
  };
}
