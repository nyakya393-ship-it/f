import {state} from './state.js';
let systemThemeListener=false;
function applyResolvedTheme(){if(state.settings.theme!=='system')return;const dark=window.matchMedia?.('(prefers-color-scheme: dark)').matches||false;document.body.classList.toggle('dark',dark);const meta=document.querySelector('meta[name="theme-color"]');if(meta)meta.content=dark?'#15171b':'#f4f5f7';}
export function applyTheme(theme){state.settings.theme=theme;localStorage.setItem('hbv-theme',theme);if(theme==='system'){applyResolvedTheme();if(!systemThemeListener&&window.matchMedia){window.matchMedia('(prefers-color-scheme: dark)').addEventListener('change',applyResolvedTheme);systemThemeListener=true;}}else{document.body.classList.toggle('dark',theme==='dark');const meta=document.querySelector('meta[name="theme-color"]');if(meta)meta.content=theme==='dark'?'#15171b':'#f4f5f7';}}
export function applyAccent(color){if(!/^#[0-9a-f]{6}$/i.test(color))return;document.body.style.setProperty('--accent',color);document.body.style.setProperty('--accent-soft','color-mix(in srgb,'+color+' 14%,transparent)');localStorage.setItem('hbv-accent',color);}
export function applyFontSize(size){const scale={small:0.92,normal:1,large:1.1}[size]||1;document.documentElement.style.fontSize=(16*scale)+'px';localStorage.setItem('hbv-font-size',size);}
export function applyDensity(density){document.body.classList.toggle('density-compact',density==='compact');document.body.classList.toggle('density-comfortable',density==='comfortable');localStorage.setItem('hbv-density',density);}
export function applyRadius(value){const radius=Math.max(4,Math.min(24,Number(value)||16));document.documentElement.style.setProperty('--radius',radius+'px');localStorage.setItem('hbv-radius',String(radius));}
export function applyAppIcon(icon){const selected=icon==='classic'?'classic':'conch';state.settings.appIcon=selected;localStorage.setItem('hbv-app-icon',selected);const path=selected==='classic'?'assets/icons/icon-classic.svg':'assets/icons/icon.svg';const manifest=document.getElementById('app-manifest');if(manifest)manifest.href=selected==='classic'?'manifest-classic.json':'manifest.json';const favicon=document.getElementById('app-favicon');if(favicon)favicon.href=path;const touch=document.getElementById('app-touch-icon');if(touch)touch.href=selected==='classic'?'assets/icons/icon-classic-192.png':'assets/icons/icon-192.png';const logo=document.querySelector('.brand-logo');if(logo)logo.src=path;return selected;}
export function applyAnimations(enabled){state.settings.animations=!!enabled;document.body.classList.toggle('no-animations',!enabled);document.body.classList.toggle('animations-enabled',!!enabled);localStorage.setItem('hbv-animations',String(!!enabled));}

const UI_FONT_FAMILIES=Object.freeze({noto:"Noto Sans JP",mplus2:"M PLUS 2",mplusRounded:"M PLUS Rounded 1c",zenKaku:"Zen Kaku Gothic New",bizUdp:"BIZ UDPGothic",ibmPlex:"IBM Plex Sans JP",zenMaru:"Zen Maru Gothic",dotGothic:"DotGothic16"});
const NUMBER_FONT_FAMILIES=Object.freeze({roboto:"Roboto",robotoCondensed:"Roboto Condensed",oswald:"Oswald",rajdhani:"Rajdhani",orbitron:"Orbitron",barlow:"Barlow Condensed"});
function loadGoogleFont(id,family){
 let link=document.getElementById(id);
 if(!link){link=document.createElement('link');link.id=id;link.rel='stylesheet';document.head.appendChild(link);}
 const weights=family==='DotGothic16'?'':family==='BIZ UDPGothic'?':wght@400;700':':wght@400;500;600;700';
 link.href='https://fonts.googleapis.com/css2?family='+family.replace(/ /g,'+')+weights+'&display=swap';
}
export function applyUIFont(key){
 const selected=Object.prototype.hasOwnProperty.call(UI_FONT_FAMILIES,key)?key:'noto';
 const family=UI_FONT_FAMILIES[selected];
 document.documentElement.style.setProperty('--font-ui',"'"+family+"',system-ui,sans-serif");
 localStorage.setItem('hbv-ui-font',selected);
 loadGoogleFont('hbv-ui-font-link',family);
}
export function applyNumberFont(key){
 const selected=key==='same'?'same':(Object.prototype.hasOwnProperty.call(NUMBER_FONT_FAMILIES,key)?key:'roboto');
 if(selected==='same'){
  document.documentElement.style.setProperty('--font-numbers','var(--font-ui)');
  document.getElementById('hbv-number-font-link')?.remove();
 }else{
  const family=NUMBER_FONT_FAMILIES[selected];
  document.documentElement.style.setProperty('--font-numbers',"'"+family+"',var(--font-ui)");
  loadGoogleFont('hbv-number-font-link',family);
 }
 localStorage.setItem('hbv-number-font',selected);
}
export function initSettings(){applyTheme(state.settings.theme);applyAccent(localStorage.getItem('hbv-accent')||'#ee7042');applyFontSize(localStorage.getItem('hbv-font-size')||'normal');applyDensity(localStorage.getItem('hbv-density')||'comfortable');applyRadius(localStorage.getItem('hbv-radius')||16);applyUIFont(localStorage.getItem('hbv-ui-font')||'noto');applyNumberFont(localStorage.getItem('hbv-number-font')||'roboto');applyAnimations(state.settings.animations);applyAppIcon(state.settings.appIcon);}
