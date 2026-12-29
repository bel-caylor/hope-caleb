const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { spawnSync } = require('node:child_process');
const { build } = require('esbuild');
const bridge = `import json,sqlite3,sys
data=json.loads(sys.stdin.read())
db=sqlite3.connect(sys.argv[1]); db.row_factory=sqlite3.Row
db.execute('PRAGMA foreign_keys=ON')
out=[]
with db:
 for stmt in data:
  cur=db.execute(stmt['sql'],stmt.get('params',[]))
  out.append([dict(row) for row in cur.fetchall()])
print(json.dumps(out))`;
(async () => {
  const folder = fs.mkdtempSync(path.join(os.tmpdir(), 'dance-sync-'));
  try {
    function execute(statements) {
      const result = spawnSync('python', ['-c', bridge, path.join(folder,'test.sqlite')], { input: JSON.stringify(statements), encoding: 'utf8' });
      if (result.status !== 0) throw Error(result.stderr);
      return JSON.parse(result.stdout);
    }
    execute(fs.readFileSync('wedding-planner-proxy/dance-schema.sql','utf8').split(';').filter(sql => sql.trim()).map(sql => ({sql})));
    const db = { prepare(sql) { return { sql, params: [], bind(...params) { this.params=params; return this; }, async first() { return execute([this])[0][0] || null; }, async all() { return {results:execute([this])[0]}; } }; }, async batch(statements) { return execute(statements); } };
    const compiled = await build({ entryPoints:['wedding-planner-proxy/src/dance-sync.ts'], bundle:true, write:false, format:'esm', platform:'node' });
    const {syncReceptionPlaylist,classifySong} = await import(`data:text/javascript;base64,${Buffer.from(compiled.outputFiles[0].text).toString('base64')}`);
    const known = { id:'0KKkJNfGyhkQ5aFogxQAPU',name:"That's What I Like",artists:[{name:'Bruno Mars'}],type:'track' };
    const unknown = { id:'a'.repeat(22),name:'Unfamiliar Song',artists:[{name:'Unfamiliar Artist'}],type:'track' };
    const related = { id:'b'.repeat(22),name:'Another Song',artists:[{name:'Bruno Mars'}],type:'track' };
    let changed=false, denied=false, pages=0;
    const request = async url => {
      if (String(url).includes('/api/token')) return Response.json({access_token:'test',expires_in:3600});
      if (denied) return new Response('{}',{status:403});
      if (String(url).includes('/items')) { pages++; const offset=Number(new URL(url).searchParams.get('offset')); const entries=[...Array(50).fill(known),unknown,related,null]; return Response.json({total:entries.length,items:entries.slice(offset,offset+50).map(track=>({track}))}); }
      return Response.json({name:'Reception',snapshot_id:changed ? String(Math.random()) : 'stable'});
    };
    const env = {DANCE_DB:db,SPOTIFY_CLIENT_ID:'test-sync',SPOTIFY_CLIENT_SECRET:'test'};
    assert.deepEqual(classifySong({id:unknown.id,title:unknown.name,artist:'Unfamiliar Artist'}).styles,[]);
    let result=await syncReceptionPlaylist(env,request);
    assert.equal(result.added,3); assert.equal(result.review,2); assert.equal(result.skipped,1);
    const rows=execute([{sql:'SELECT id,title FROM dance_songs'}])[0];
    const id=rows.find(row=>row.title===unknown.name).id;
    execute([
      {sql:"INSERT INTO dance_guests VALUES('voter','Test','Guest',1)"},
      {sql:"INSERT INTO dance_votes VALUES('voter',?,1,1,1)",params:[id]},
      {sql:"INSERT INTO dance_song_styles VALUES(?,'slow')",params:[id]},
      {sql:"UPDATE dance_song_music SET groups_json='[\"country\"]' WHERE song_id=?",params:[id]},
      {sql:"INSERT INTO dance_queue VALUES(?,1)",params:[id]},
      {sql:"INSERT INTO dance_song_status VALUES(?,'played')",params:[id]},
      {sql:"UPDATE dance_playlist_songs SET review_note='DJ edited' WHERE song_id=?",params:[id]}
    ]);
    result=await syncReceptionPlaylist(env,request);
    assert.equal(result.added,0); assert.equal(result.review,0);
    assert.equal(execute([{sql:'SELECT COUNT(*) AS n FROM dance_songs'}])[0][0].n,3);
    assert.equal(execute([{sql:'SELECT COUNT(*) AS n FROM dance_votes WHERE active=1'}])[0][0].n,1);
    assert.equal(execute([{sql:'SELECT style FROM dance_song_styles WHERE song_id=?',params:[id]}])[0][0].style,'slow');
    assert.equal(execute([{sql:'SELECT groups_json FROM dance_song_music WHERE song_id=?',params:[id]}])[0][0].groups_json,'["country"]');
    assert.equal(execute([{sql:'SELECT review_note FROM dance_playlist_songs WHERE song_id=?',params:[id]}])[0][0].review_note,'DJ edited');
    assert.equal(execute([{sql:'SELECT status FROM dance_song_status WHERE song_id=?',params:[id]}])[0][0].status,'played');
    changed=true; await assert.rejects(syncReceptionPlaylist(env,request),/changed during sync/);
    denied=true; await assert.rejects(syncReceptionPlaylist(env,request),/authorization/);
    assert.ok(pages>=3);
    const authBuild=await build({entryPoints:['wedding-planner-proxy/src/dance-spotify-auth.ts'],bundle:true,write:false,format:'esm',platform:'node'});
    const {connectDanceSpotify,completeDanceSpotify}=await import(`data:text/javascript;base64,${Buffer.from(authBuild.outputFiles[0].text).toString('base64')}`);
    const kv=new Map();
    const authEnv={...env,PLANNER_SESSIONS:{put:async(key,value)=>kv.set(key,value),get:async(key,type)=>type==='json' ? JSON.parse(kv.get(key)||'null') : kv.get(key),delete:async key=>kv.delete(key)}};
    const connection=new URL(await connectDanceSpotify(authEnv,'dj@example.com'));
    assert.equal(connection.origin,'https://accounts.spotify.com');
    assert.equal(connection.searchParams.get('redirect_uri'),'https://hope-caleb.site/dance-dj.html');
    const callback={state:connection.searchParams.get('state'),code:'authorization-code'};
    await assert.rejects(completeDanceSpotify(authEnv,'other@example.com',callback),/another DJ/);
    await completeDanceSpotify(authEnv,'dj@example.com',callback,async()=>Response.json({refresh_token:'private-test-token'}));
    assert.equal(kv.get('dance-spotify-refresh'),'private-test-token');
    await assert.rejects(completeDanceSpotify(authEnv,'dj@example.com',callback),/expired/);
    console.log('Passed Spotify sync: import, classification/review, repeat sync, preserved votes/categories/queue/played status, changed snapshots, and denied access.');
  } finally { fs.rmSync(folder,{recursive:true,force:true}); }
})().catch(error=>{console.error(error);process.exitCode=1;});
