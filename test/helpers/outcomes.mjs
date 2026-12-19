import { fixture } from './cli.mjs';import { classify } from '../../src/cli.mjs';
export async function report(name,label='Counterfact skill'){const f=await fixture(name);return {name:label,outcome:classify({...f,stdout:typeof f.stdout==='string'?f.stdout:JSON.stringify(f.stdout)}),staleBaseline:null};}
export async function daily(name,fixtureName='daily-recorded',sha='abc123456789'){return {...await report(fixtureName,name),sha};}
