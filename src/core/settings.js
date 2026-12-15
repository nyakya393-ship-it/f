import {state} from './state.js';
export function applyTheme(theme){state.settings.theme=theme;document.body.classList.toggle('dark',theme==='dark');localStorage.setItem('hbv-theme',theme);const meta=document.querySelector('meta[name="theme-color"]');if(meta)meta.content=theme==='dark'?'#15171b':'#f4f5f7';}
export function applyAnimations(enabled){state.settings.animations=!!enabled;document.body.classList.toggle('no-animations',!enabled);document.body.classList.toggle('animations-enabled',!!enabled);localStorage.setItem('hbv-animations',String(!!enabled));}
export function initSettings(){applyTheme(state.settings.theme);applyAnimations(state.settings.animations);}
