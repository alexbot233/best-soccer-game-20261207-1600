// Keyboard and mouse input for Sepak Tangkis League.
// Tracks held movement keys, one-shot actions, pointer position, and click events.

export function createInput(canvas) {
  const keys = new Set();
  let actions = [];
  const pointer = { x: 640, y: 360, down: false, clicked: false, clickX: 640, clickY: 360 };

  function onKeyDown(e) {
    const code = e.code;
    if (['ArrowUp','ArrowDown','ArrowLeft','ArrowRight','Space','ShiftLeft','ShiftRight','KeyW','KeyA','KeyS','KeyD','KeyX','KeyC','KeyV','KeyP','Escape','Enter'].includes(code)) {
      e.preventDefault();
    }
    if (e.repeat) {
      keys.add(code);
      return;
    }
    keys.add(code);
    if (code === 'Space' || code === 'KeyC') actions.push({ type: 'pass' });
    if (code === 'KeyP' || code === 'Escape') actions.push({ type: 'pause' });
    if (code === 'Enter') actions.push({ type: 'confirm' });
  }

  function onKeyUp(e) {
    keys.delete(e.code);
  }

  function canvasPos(clientX, clientY) {
    const rect = canvas.getBoundingClientRect();
    const scaleX = canvas.width / rect.width;
    const scaleY = canvas.height / rect.height;
    return {
      x: (clientX - rect.left) * scaleX,
      y: (clientY - rect.top) * scaleY,
    };
  }

  function onPointerMove(e) {
    const p = canvasPos(e.clientX, e.clientY);
    pointer.x = p.x;
    pointer.y = p.y;
  }

  function onPointerDown(e) {
    const p = canvasPos(e.clientX, e.clientY);
    pointer.x = p.x;
    pointer.y = p.y;
    pointer.down = true;
    pointer.clicked = true;
    pointer.clickX = p.x;
    pointer.clickY = p.y;
    // Mouse click also counts as confirm for menus
    actions.push({ type: 'click', x: p.x, y: p.y });
  }

  function onPointerUp() {
    pointer.down = false;
  }

  window.addEventListener('keydown', onKeyDown);
  window.addEventListener('keyup', onKeyUp);
  canvas.addEventListener('pointermove', onPointerMove);
  canvas.addEventListener('pointerdown', onPointerDown);
  window.addEventListener('pointerup', onPointerUp);
  window.addEventListener('blur', () => { keys.clear(); pointer.down = false; });

  function moveAxis() {
    let x = 0;
    let y = 0;
    if (keys.has('ArrowLeft') || keys.has('KeyA')) x -= 1;
    if (keys.has('ArrowRight') || keys.has('KeyD')) x += 1;
    if (keys.has('ArrowUp') || keys.has('KeyW')) y -= 1;
    if (keys.has('ArrowDown') || keys.has('KeyS')) y += 1;
    // normalize diagonal
    if (x !== 0 && y !== 0) {
      const inv = 1 / Math.sqrt(2);
      x *= inv;
      y *= inv;
    }
    return { x, y };
  }

  function isSprinting() {
    return keys.has('ShiftLeft') || keys.has('ShiftRight');
  }

  function isShootHeld() {
    return keys.has('KeyX') || keys.has('KeyV');
  }

  function consumeActions() {
    const a = actions;
    actions = [];
    return a;
  }

  return {
    moveAxis,
    isSprinting,
    isShootHeld,
    consumeActions,
    pointer,
    keys,
  };
}
