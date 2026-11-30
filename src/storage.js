import { defaultConfig } from './physics.js';
const KEY='haisi-workshop-v1';
export function fresh(){return {config:defaultConfig(),built:[],viewed:[],runs:[],events:[],reflection:'',answers:{},quizSubmitted:false,moves:0};}
export function load(){
 try{const d=JSON.parse(localStorage.getItem(KEY));if(!d||typeof d!=='object')return fresh();const s=fresh();
  if(d.config&&Array.isArray(d.config.walls)&&d.config.walls.length===5&&d.config.walls.every(x=>typeof x==='boolean')&&Array.isArray(d.config.cargo)&&d.config.cargo.length<=16&&d.config.cargo.every(c=>Number.isInteger(c.id)&&c.id>0&&Number.isInteger(c.bay)&&c.bay>=0&&c.bay<6&&[-1,0,1].includes(c.side)&&['ceramic','spice'].includes(c.type)&&typeof c.high==='boolean')&&new Set(d.config.cargo.map(c=>c.id)).size===d.config.cargo.length){s.config={...s.config,...d.config,damageBay:Number.isInteger(d.config.damageBay)&&d.config.damageBay>=0&&d.config.damageBay<6?d.config.damageBay:2,holeArea:0.18};}
  const parts=['keel','ribs','hull','bulkheads','rigging'];s.built=Array.isArray(d.built)?[...new Set(d.built.filter(x=>parts.includes(x)))]:[];s.viewed=Array.isArray(d.viewed)?[...new Set(d.viewed.filter(x=>parts.includes(x)))]:[];
  s.runs=Array.isArray(d.runs)?d.runs.filter(r=>r&&['launch','balance','damage'].includes(r.task)&&typeof r.time==='string'&&Number.isFinite(r.draft)&&Number.isFinite(r.freeboard)&&Number.isFinite(r.heel)&&Number.isFinite(r.trim)&&Number.isFinite(r.flood)&&Number.isFinite(r.elapsed)&&Number.isFinite(r.cargoMass)&&typeof r.passed==='boolean').slice(-100):[];
  s.events=Array.isArray(d.events)?d.events.filter(e=>e&&typeof e.time==='string'&&typeof e.action==='string').slice(-2000):[];
  s.reflection=typeof d.reflection==='string'?d.reflection.slice(0,2000):'';s.moves=Number.isInteger(d.moves)&&d.moves>=0?d.moves:0;
  s.answers=d.answers&&typeof d.answers==='object'?Object.fromEntries(Object.entries(d.answers).filter(([k,v])=>/^[0-5]$/.test(k)&&[0,1,2].includes(v))):{};s.quizSubmitted=d.quizSubmitted===true;return s;
 }catch{return fresh();}
}
export function save(data){try{localStorage.setItem(KEY,JSON.stringify(data));return true;}catch{return false;}}
