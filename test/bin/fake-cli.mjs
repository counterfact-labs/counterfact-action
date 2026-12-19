import { readFile, writeFile, appendFile } from 'node:fs/promises';
if (process.env.FAKE_CLI_HANG === '1') {
  if (process.env.FAKE_CLI_IGNORE_TERM === '1') process.on('SIGTERM',()=>{});
  setInterval(()=>{},1000);
} else {
  const env=process.env;
  const count=Number(await readFile(env.FAKE_CLI_COUNTER,'utf8').catch(()=>0));
  const files=env.FAKE_CLI_FIXTURES.split(',');
  const fixture=JSON.parse(await readFile(files[Math.min(count,files.length-1)],'utf8'));
  await writeFile(env.FAKE_CLI_COUNTER,String(count+1));
  if(env.FAKE_CLI_ARGV_LOG)await appendFile(env.FAKE_CLI_ARGV_LOG,JSON.stringify({args:process.argv.slice(2),cwd:process.cwd(),ci:env.CI,hasToken:!!env.COUNTERFACT_TOKEN})+'\n');
  process.stdout.write((typeof fixture.stdout==='string'?fixture.stdout:JSON.stringify(fixture.stdout))+'\n');
  process.exitCode=fixture.exitCode;
}
