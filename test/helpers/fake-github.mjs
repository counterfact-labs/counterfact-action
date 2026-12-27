export function createFakeGitHub({pull={number:7,open:true,draft:false,headSha:'abc123456789',fork:false},pullFiles=['skills/counterfact/SKILL.md'],compare={files:[],complete:true},branchHead='head-main',permission='write',comments=[],issues=[]}={}){
 const state={calls:[],comments:structuredClone(comments),issues:structuredClone(issues)};
 const method=(name,fn)=>{state[name]=async(...args)=>{state.calls.push({method:name,args});return fn(...args);};};
 method('getFileContent',()=>JSON.stringify({version:1,agents:[{name:'A',files:[{path:'prompt.md',role:'prompt'}]}]}));
 method('statPath',()=>({isDirectory:()=>false,isFile:()=>true,isSymbolicLink:()=>false}));
 method('listDirectory',()=>[]);
 method('getPull',()=>pull);method('listPullFiles',()=>pullFiles);method('compareFiles',()=>compare);method('branchHeadSha',()=>branchHead);method('permission',()=>permission);
 method('listIssueComments',()=>structuredClone(state.comments));
 method('createIssueComment',(number,body)=>{const c={id:Math.max(0,...state.comments.map(c=>c.id))+1,number,body,userType:'Bot'};state.comments.push(c);return c;});
 method('updateIssueComment',(id,body)=>{const c=state.comments.find(c=>c.id===id);if(!c)throw Error('Comment not found');c.body=body;return c;});
 method('listBotIssues',()=>structuredClone(state.issues));
 method('createIssue',(title,body)=>{const i={number:Math.max(0,...state.issues.map(i=>i.number))+1,title,body,userType:'Bot',state:'open'};state.issues.push(i);return i;});
 method('updateIssue',(number,body,issueState)=>{const i=state.issues.find(i=>i.number===number);if(!i)throw Error('Issue not found');i.body=body;if(issueState)i.state=issueState;return i;});
 return state;
}
