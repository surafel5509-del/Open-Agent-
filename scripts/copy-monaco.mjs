import { cpSync, existsSync, mkdirSync } from 'node:fs';
const source='node_modules/monaco-editor/min/vs';
const target='public/monaco/vs';
if (existsSync(source)) { mkdirSync('public/monaco',{recursive:true}); cpSync(source,target,{recursive:true}); console.log('Monaco assets copied for offline/self-hosted loading.'); }
