import { readFile, writeFile, appendFile } from 'node:fs/promises';
if (process.env.CF_FAKE_CLI_HANG === '1') {
  if (process.env.CF_FAKE_CLI_IGNORE_TERM === '1') process.on('SIGTERM',()=>{});
  setInterval(()=>{},1000);
} else {
  const env=process.env;
  const count=Number(await readFile(env.CF_FAKE_CLI_COUNTER,'utf8').catch(()=>0));
  const files=env.CF_FAKE_CLI_FIXTURES.split(',');
  const fixture=JSON.parse(await readFile(files[Math.min(count,files.length-1)],'utf8'));
  await writeFile(env.CF_FAKE_CLI_COUNTER,String(count+1));
  if(env.CF_FAKE_CLI_ARGV_LOG)await appendFile(env.CF_FAKE_CLI_ARGV_LOG,JSON.stringify({args:process.argv.slice(2),cwd:process.cwd(),ci:env.CI,hasToken:!!env.COUNTERFACT_TOKEN,...(env.CF_FAKE_CLI_ECHO_AUTH==="1"?{token:env.COUNTERFACT_TOKEN}:{}),envKeys:Object.keys(env).sort()})+'\n');
  // A CLI may print human lines on stdout around its JSON result.
  const noise=env.CF_FAKE_CLI_NOISE==='1';
  if(noise)process.stdout.write('## Files sent\n\n- "a.md": 3 bytes sent\n{"schemaVersion":0}\n');
  process.stdout.write((typeof fixture.stdout==='string'?fixture.stdout:JSON.stringify(fixture.stdout))+'\n');
  if(noise)process.stdout.write('Full results: https://app.counterfactlabs.com/projects/p/findings\n[1, 2]\n');
  if (fixture.stderr) process.stderr.write(fixture.stderr);
  process.exitCode=fixture.exitCode;
}
