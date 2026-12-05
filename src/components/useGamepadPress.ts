/**
 * Menu input from a gamepad: calls `onPress(button)` once per press of a
 * standard-mapping button (0 = A, 1 = B, 9 = Start, 12-15 = D-pad up, down,
 * left, right). Buttons already held when the hook mounts are ignored until
 * released, so the press that opened a screen can't also act on it.
 */
import { useEffect, useRef } from 'react';
import { InputManager } from '../game/InputManager';

export function useGamepadPress(onPress: (button: number) => void, enabled = true) {
  const cb = useRef(onPress);
  cb.current = onPress;

  useEffect(() => {
    if (!enabled) return;
    let prev: boolean[] | null = null;
    let raf = 0;
    const poll = () => {
      raf = requestAnimationFrame(poll);
      const gp = InputManager.getGamepad();
      if (!gp) { prev = null; return; }
      const now = gp.buttons.map((b) => b.pressed);
      // Stick up/down acts like the D-pad in menus.
      const ay = gp.axes[1] ?? 0;
      now[12] = now[12] || ay < -0.6;
      now[13] = now[13] || ay > 0.6;
      if (prev) {
        for (let i = 0; i < now.length; i++) if (now[i] && !prev[i]) cb.current(i);
      }
      prev = now;
    };
    raf = requestAnimationFrame(poll);
    return () => cancelAnimationFrame(raf);
  }, [enabled]);
}
