import test from 'node:test';import assert from 'node:assert/strict';import { annotate, failureDetail } from '../src/annotate.mjs';
test('annotations escape workflow-command delimiters and line breaks',()=>{let output='';annotate('warning','50%\r\n::error::injected',s=>{output+=s;});assert.equal(output,'::warning::50%25%0D%0A::error::injected\n');});
test('failure detail names the step, class, codes, and source line, never the message',()=>{
  const error=Object.assign(new Error('GitHub 422 cf_secret-token /private/path.mjs:9:9'),{status:422,code:'E_X'});
  error.stack=`Error: ${error.message}\n    at run (file:///a/src/run.mjs:12:3)\n    at main (file:///a/src/main.mjs:4:1)`;
  assert.equal(failureDetail('comment',error),'Counterfact failure detail: step=comment name=Error status=422 code=E_X at=run.mjs:12');
  assert.equal(failureDetail('analysis',{code:'ENOENT'},{exitCode:undefined}),'Counterfact failure detail: step=analysis code=ENOENT');
  assert.equal(failureDetail('run',Object.assign(new Error('x'),{code:'has spaces and cf_secret'})),'Counterfact failure detail: step=run name=Error');
});
