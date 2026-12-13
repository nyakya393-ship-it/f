import {loadVendorScript} from '../core/vendor-loader.js';
let charts=[];
export function clearCharts(){charts.forEach(c=>c.destroy());charts=[];}
export async function ensureChartSupport(){await loadVendorScript('./vendor/chart.umd.min.js',()=>Boolean(globalThis.Chart));}
export function makeChart(canvas,type,data,options={}){if(!globalThis.Chart||!canvas)return;const c=new Chart(canvas,{type,data,options:{responsive:true,maintainAspectRatio:false,plugins:{legend:{display:type==='doughnut'}},...options}});charts.push(c);return c;}
