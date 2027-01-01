import {watch as main} from '../skills/poteto-mode/scripts/engine.mjs';
const args=process.argv.slice(2);
if(!args.some(a=>a==='--timeout'||a.startsWith('--timeout=')))args.push('--timeout','1800');
process.exitCode=await main(args);
