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
