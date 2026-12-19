import test from 'node:test';import assert from 'node:assert/strict';import { annotate } from '../src/annotate.mjs';
test('annotations escape workflow-command delimiters and line breaks',()=>{let output='';annotate('warning','50%\r\n::error::injected',s=>{output+=s;});assert.equal(output,'::warning::50%25%0D%0A::error::injected\n');});
