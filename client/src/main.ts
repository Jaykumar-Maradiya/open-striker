import './styles/main.css';
import { Engine } from './core/Engine.js';

const canvas = document.getElementById('game-canvas') as HTMLCanvasElement;
const hudEl = document.getElementById('hud-layer') as HTMLElement;
const mobileEl = document.getElementById('mobile-layer') as HTMLElement;
const uiEl = document.getElementById('ui-layer') as HTMLElement;

const engine = new Engine(canvas, hudEl, mobileEl, uiEl);
engine.start().catch((err) => {
  console.error('[OPERATION STRIKE] Failed to initialize game engine:', err);
});

const tryLockLandscape = async (): Promise<void> => {
  const isTouch = 'ontouchstart' in window || navigator.maxTouchPoints > 0;
  if (!isTouch) return;
  try {
    const orientation = screen.orientation as ScreenOrientation & {
      lock?: (orientation: string) => Promise<void>;
    };
    await orientation?.lock?.('landscape');
  } catch {
    // Browsers like iOS Safari or non-fullscreen tabs disallow orientation.lock;
    // the CSS portrait guard overlay handles those automatically.
  }
};

document.addEventListener('fullscreenchange', () => {
  if (document.fullscreenElement) {
    void tryLockLandscape();
  }
});

document.getElementById('btn-force-landscape')?.addEventListener('click', async () => {
  try {
    if (!document.fullscreenElement) {
      await document.documentElement.requestFullscreen?.({ navigationUI: 'hide' });
    }
  } catch {
    // ignore fullscreen denial
  }
  await tryLockLandscape();
});
