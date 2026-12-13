const test=require('node:test'),assert=require('node:assert/strict'),fs=require('node:fs'),vm=require('node:vm');
test('guest initialization preserves the account card used by the rank preview',()=>{
 const html=fs.readFileSync(require.resolve('../app/html/leaderboard.html'),'utf8');
 const start=html.indexOf("    if (loggedIn) $('.plsLogIn, .rankDemo').remove()");
 const end=html.indexOf('    if (!data.moderator)',start);
 let mounted=true;
 const node={style:{setProperty(){}}};
 const stub={remove(){return this},first(){return this},prop(){return ''},each(){return this}};
 const $=selector=>selector==='#accountInfo'?{remove(){mounted=false},get 0(){return mounted?node:undefined}}:stub;
 vm.runInNewContext(html.slice(start,end),{loggedIn:false,$});
 assert.equal(mounted,true,'guest cleanup must retain the actual rank card');
 assert.doesNotThrow(()=>$ ('#accountInfo')[0].style.setProperty('--lv','#fff'));
});

test('initial markup has no empty-state claims or invented guest statistics', () => {
 const html = fs.readFileSync(require.resolve('../app/html/leaderboard.html'), 'utf8');
 const readable = html.replace(/<script\b[^>]*>[\s\S]*?<\/script>/gi, '');
 assert.doesNotMatch(readable, /Usuario de ejemplo|DEMO|Zafiro|¡Nadie en este servidor tiene XP todavía!|¡Este servidor no tiene roles de recompensa!|¡Aún no tienes XP!/);
 assert.doesNotMatch(html, /<!--public-data-->|id="publicData"/);
});

test('browser scripts stay valid and guest examples mount only after data is available', () => {
 for (const name of ['home', 'leaderboard']) {
  const html = fs.readFileSync(require.resolve('../app/html/' + name + '.html'), 'utf8');
  for (const [, attributes, source] of html.matchAll(/<script\b([^>]*)>([\s\S]*?)<\/script>/gi)) {
   if (!attributes.includes('application/json') && !attributes.includes('application/ld+json')) new vm.Script(source);
  }
  if (name === 'leaderboard') {
   const source = html.slice(html.indexOf('<script>') + '<script>'.length, html.indexOf('// Discord y la web'));
   const mount = {};
   const context = { document: { getElementById: id => { assert.equal(id, 'rankDemoMount'); return mount; } } };
   vm.runInNewContext(source, context);
   assert.equal(mount.outerHTML, undefined, 'no invented member before the data loads');
   vm.runInNewContext('mountRankPreview()', context);
   assert.match(mount.outerHTML, /class="lbBox rankDemo"/);
   assert.match(mount.outerHTML, /Usuario de ejemplo/);
  }
 }
});
