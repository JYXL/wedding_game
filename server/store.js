import { DatabaseSync } from 'node:sqlite';
import { randomBytes, createHash, randomInt } from 'node:crypto';
export const id = (n=12) => randomBytes(n).toString('hex');
export const hash = s => createHash('sha256').update(s).digest('hex');
export const ACTIVITY_TITLE = '表情包大作战';
export const MONEY_TITLE = '数钞票';
export const LOTTERY_TITLE = '随机抽奖';
export const MUSIC_TITLE = '听歌识曲';
export const PRIZE_NAME = '婚礼礼品';
export const nicknameKey = s => String(s).normalize('NFKC').trim().toLowerCase().replace(/\s+/gu,' ');
export const normalize = s => String(s).normalize('NFKC').trim().toLowerCase().replace(/[\s，。！？、,.!?]/gu,'');
export function fail(status, message) { throw Object.assign(new Error(message), {status}); }
export function str(value, max, label, optional=false) {
  if (typeof value !== 'string' || value.length>max || (!optional && !value.trim())) fail(400, `${label}格式错误`);
  return value.trim();
}
export function imageData(value, max=800000) {
  if (!value) return null;
  if (typeof value!=='string' || value.length>Math.ceil(max*4/3)+100) fail(400,'图片太大');
  const m = /^data:image\/(png|jpeg|webp);base64,([A-Za-z0-9+/=]+)$/.exec(value);
  if (!m) fail(400,'仅支持 PNG/JPEG/WebP 图片');
  const b=Buffer.from(m[2],'base64');
  const ok = m[1]==='png' ? b.subarray(0,8).equals(Buffer.from([137,80,78,71,13,10,26,10])) : m[1]==='jpeg' ? b[0]===255&&b[1]===216&&b[2]===255 : b.toString('ascii',0,4)==='RIFF'&&b.toString('ascii',8,12)==='WEBP';
  if (!ok || b.length>max) fail(400,'图片格式或大小无效');
  return {type:'image/'+m[1],data:b};
}
export const sampleQuestions = [
  {
    "prompt": "看表情猜四字成语",
    "emoji": "⚪ 👧 👟 🎅",
    "options": [],
    "answers": [
      "白头偕老"
    ],
    "prize": "婚礼礼品"
  },
  {
    "prompt": "看表情猜四字成语",
    "emoji": "🎹 🏀 👕 🌍",
    "options": [],
    "answers": [
      "情投意合"
    ],
    "prize": "婚礼礼品"
  },
  {
    "prompt": "看表情猜四字成语",
    "emoji": "🌅 🫘 💰 👶",
    "options": [],
    "answers": [
      "早生贵子"
    ],
    "prize": "婚礼礼品"
  },
  {
    "prompt": "看表情猜四字成语",
    "emoji": "💯 📅 👌 🪷",
    "options": [],
    "answers": [
      "百年好合"
    ],
    "prize": "婚礼礼品"
  },
  {
    "prompt": "看表情猜四字成语",
    "emoji": "🌬️ 🌧️ 🧍 🚣",
    "options": [],
    "answers": [
      "风雨同舟"
    ],
    "prize": "婚礼礼品"
  },
  {
    "prompt": "看表情猜四字成语",
    "emoji": "🍅 🍅 🍼 👗",
    "options": [],
    "answers": [
      "事事如意"
    ],
    "prize": "婚礼礼品"
  },
  {
    "prompt": "看表情猜四字成语",
    "emoji": "🏊 🎀 🏅 ❤️",
    "options": [],
    "answers": [
      "永结同心"
    ],
    "prize": "婚礼礼品"
  },
  {
    "prompt": "看表情猜四字成语",
    "emoji": "💰 ⭐ 🎂 🔦",
    "options": [],
    "answers": [
      "吉星高照"
    ],
    "prize": "婚礼礼品"
  },
  {
    "prompt": "看表情猜四字成语",
    "emoji": "🌹 🍚 🌾 ⭕",
    "options": [],
    "answers": [
      "美满良缘"
    ],
    "prize": "婚礼礼品"
  },
  {
    "prompt": "看表情猜四字成语",
    "emoji": "❌ 🐲 🥢 👨",
    "options": [],
    "answers": [
      "乘龙快婿"
    ],
    "prize": "婚礼礼品"
  },
  {
    "prompt": "看表情猜四字成语",
    "emoji": "🚩 ❤️ 👟 💪",
    "options": [],
    "answers": [
      "齐心协力"
    ],
    "prize": "婚礼礼品"
  },
  {
    "prompt": "看表情猜四字成语",
    "emoji": "🪨 ✊ 🪨 🌹",
    "options": [],
    "answers": [
      "十全十美"
    ],
    "prize": "婚礼礼品"
  }
];
function drawCount(value,available,unit){
  if(!Number.isInteger(value)||value<1)fail(400,'随机抽取数量须为正整数');
  if(value>available)fail(400,`当前只有 ${available} ${unit}，请补充内容或调低抽取数量`);
  return value;
}
export function drawQuestions(pool, count=5) { return sampleWithoutReplacement(pool,count); }
function sampleWithoutReplacement(pool,count) {
  const copy=[...pool]; for(let i=copy.length-1;i>0;i--){const j=randomInt(i+1);[copy[i],copy[j]]=[copy[j],copy[i]];} return copy.slice(0,count);
}
export class Store {
  constructor(path) {
    this.db=new DatabaseSync(path);
    this.statements=new Map();this.moneyLeaderboardCache=new Map();
    this.db.exec(`PRAGMA journal_mode=WAL; PRAGMA synchronous=FULL; PRAGMA foreign_keys=ON; PRAGMA secure_delete=ON; PRAGMA busy_timeout=5000;
      CREATE TABLE IF NOT EXISTS activities(id TEXT PRIMARY KEY,name TEXT NOT NULL, rules TEXT NOT NULL, current INTEGER NOT NULL DEFAULT -1, finished INTEGER NOT NULL DEFAULT 0, created INTEGER NOT NULL);
      CREATE TABLE IF NOT EXISTS rounds(id TEXT PRIMARY KEY, activity TEXT NOT NULL REFERENCES activities(id) ON DELETE CASCADE, pos INTEGER NOT NULL, prompt TEXT NOT NULL, emoji TEXT NOT NULL, options TEXT NOT NULL, answers TEXT NOT NULL, prize TEXT NOT NULL, image BLOB, image_type TEXT, status TEXT NOT NULL DEFAULT 'WAITING', start INTEGER, deadline INTEGER, winner TEXT, won_at INTEGER, claimed INTEGER NOT NULL DEFAULT 0, UNIQUE(activity,pos));
      CREATE TABLE IF NOT EXISTS people(id TEXT PRIMARY KEY, activity TEXT NOT NULL REFERENCES activities(id) ON DELETE CASCADE, identity TEXT NOT NULL, nickname TEXT NOT NULL, avatar BLOB, avatar_type TEXT, joined INTEGER NOT NULL, UNIQUE(activity,identity));
      CREATE TABLE IF NOT EXISTS wedding_welcome(
        wedding TEXT PRIMARY KEY REFERENCES activities(id) ON DELETE CASCADE,
        groom TEXT NOT NULL, bride TEXT NOT NULL, date TEXT NOT NULL, greeting TEXT NOT NULL,
        photoVersion TEXT, mime TEXT, photo BLOB
      );
      CREATE TABLE IF NOT EXISTS qr_codes(activity TEXT PRIMARY KEY REFERENCES activities(id) ON DELETE CASCADE, mime TEXT NOT NULL, data BLOB NOT NULL);
      CREATE TABLE IF NOT EXISTS sessions(token TEXT PRIMARY KEY, person TEXT NOT NULL REFERENCES people(id) ON DELETE CASCADE, expires INTEGER NOT NULL);
      CREATE TABLE IF NOT EXISTS submissions(seq INTEGER PRIMARY KEY AUTOINCREMENT, round TEXT NOT NULL REFERENCES rounds(id) ON DELETE CASCADE, person TEXT NOT NULL REFERENCES people(id) ON DELETE CASCADE, request TEXT NOT NULL, answer TEXT NOT NULL, received INTEGER NOT NULL, result TEXT NOT NULL, UNIQUE(round,person,request));
      CREATE INDEX IF NOT EXISTS attempts_idx ON submissions(round,person);
      CREATE INDEX IF NOT EXISTS winners_idx ON rounds(activity,winner);
      CREATE TABLE IF NOT EXISTS awards(id TEXT PRIMARY KEY, round TEXT NOT NULL REFERENCES rounds(id) ON DELETE CASCADE, person TEXT NOT NULL REFERENCES people(id) ON DELETE CASCADE, rank INTEGER NOT NULL CHECK(rank BETWEEN 1 AND 3), won_at INTEGER NOT NULL, claimed INTEGER NOT NULL DEFAULT 0, UNIQUE(round,person), UNIQUE(round,rank));`);
    // Quiz awards have a three-place constraint. Lottery prizes have no ranking.
    this.db.exec(`CREATE TABLE IF NOT EXISTS lottery_awards(
      id TEXT PRIMARY KEY,
      round TEXT NOT NULL REFERENCES rounds(id) ON DELETE CASCADE,
      person TEXT NOT NULL REFERENCES people(id) ON DELETE CASCADE,
      pos INTEGER NOT NULL,
      kind TEXT NOT NULL CHECK(kind IN ('gift','redPacket')),
      prize TEXT NOT NULL,
      claimed INTEGER NOT NULL DEFAULT 0,
      UNIQUE(round,person), UNIQUE(round,pos)
    )`);
    // The entrance owns the guest identities. Each game owns only its rounds.
    if(!this.all('PRAGMA table_info(activities)').some(c=>c.name==='wedding')){
      this.db.exec('ALTER TABLE activities ADD COLUMN wedding TEXT REFERENCES activities(id) ON DELETE CASCADE');
    }
    this.db.exec(`CREATE INDEX IF NOT EXISTS wedding_games ON activities(wedding);
      CREATE INDEX IF NOT EXISTS game_winners ON awards(person);
      CREATE INDEX IF NOT EXISTS draw_winners ON lottery_awards(person);`);
    this.db.exec(`CREATE TABLE IF NOT EXISTS songs(id TEXT PRIMARY KEY, title TEXT NOT NULL, artist TEXT NOT NULL, metadata TEXT NOT NULL, created INTEGER NOT NULL);`);
    if(!this.all('PRAGMA table_info(rounds)').some(c=>c.name==='music'))this.db.exec('ALTER TABLE rounds ADD COLUMN music TEXT');
    this.db.exec(`CREATE TABLE IF NOT EXISTS money_scores(round TEXT NOT NULL REFERENCES rounds(id) ON DELETE CASCADE, person TEXT NOT NULL REFERENCES people(id) ON DELETE CASCADE, score INTEGER NOT NULL DEFAULT 0, reached INTEGER NOT NULL, credit REAL NOT NULL, updated INTEGER NOT NULL, PRIMARY KEY(round,person));
      CREATE TABLE IF NOT EXISTS money_batches(round TEXT NOT NULL REFERENCES rounds(id) ON DELETE CASCADE, person TEXT NOT NULL REFERENCES people(id) ON DELETE CASCADE, request TEXT NOT NULL, accepted INTEGER NOT NULL, score INTEGER NOT NULL, PRIMARY KEY(round,person,request));
      CREATE INDEX IF NOT EXISTS money_order ON money_scores(round,score DESC,reached,person);`);
    this.tx(()=>{this.db.exec('DROP INDEX IF EXISTS one_winner');this.db.exec(`INSERT OR IGNORE INTO awards(id,round,person,rank,won_at,claimed) SELECT id||':'||winner,id,winner,1,won_at,claimed FROM rounds WHERE winner IS NOT NULL AND won_at IS NOT NULL AND NOT EXISTS(SELECT 1 FROM awards WHERE awards.round=rounds.id)`)});
  }
  statement(sql){let stmt=this.statements.get(sql);if(!stmt){if(this.statements.size>=256)this.statements.clear();stmt=this.db.prepare(sql);this.statements.set(sql,stmt)}return stmt}
  get(sql,...p){return this.statement(sql).get(...p)}
  all(sql,...p){return this.statement(sql).all(...p)}
  run(sql,...p){return this.statement(sql).run(...p)}
  tx(fn){
    // Synchronous nested store operations participate in the outer transaction.
    if(this.writing)return fn();
    this.db.exec('BEGIN IMMEDIATE');
    this.writing=true;
    try{const v=fn();this.db.exec('COMMIT');return v}
    catch(e){this.db.exec('ROLLBACK');throw e}
    finally{this.writing=false}
  }
  wedding(){
    return this.tx(()=>{
      const existing=this.get("SELECT id FROM activities WHERE json_extract(rules,'$.mode')='welcome' AND finished=0");
      if(existing){
        // Older welcome screens allowed 500 arrivals before the first game.
        if(this.liveId(existing.id)===existing.id){
          const capacity=Math.max(300,this.get('SELECT count(*) n FROM people WHERE activity=?',existing.id).n);
          if(this.rules(this.activity(existing.id)).capacity!==capacity)
            this.run('UPDATE activities SET rules=? WHERE id=?',JSON.stringify({mode:'welcome',capacity}),existing.id);
        }
        return {id:existing.id};
      }
      const entry=id(8);
      this.run('INSERT INTO activities(id,name,rules,created) VALUES(?,?,?,?)',entry,'欢迎参加我们的婚礼',
        JSON.stringify({mode:'welcome',capacity:300}),Date.now());
      return {id:entry};
    });
  }
  welcome(entry){
    // Never read the photo blob when polling game state.
    return this.get('SELECT groom,bride,date,greeting,photoVersion FROM wedding_welcome WHERE wedding=?',entry)
      ??{groom:'',bride:'',date:'',greeting:'',photoVersion:null};
  }
  saveWelcome(body){
    const entry=str(body.id,16,'婚礼编号');
    if(this.rules(this.activity(entry)).mode!=='welcome')fail(409,'请使用婚礼入场编号');
    const groom=str(body.groom,20,'新郎姓名',true),bride=str(body.bride,20,'新娘姓名',true);
    const date=str(body.date,10,'婚礼日期',true),greeting=str(body.greeting,100,'欢迎语',true);
    if(date&&(!/^\d{4}-\d{2}-\d{2}$/.test(date)||!Number.isFinite(Date.parse(date))||
       new Date(date).toISOString().slice(0,10)!==date||date.startsWith('0000')))fail(400,'婚礼日期无效');
    const photo=body.photo==null?null:imageData(body.photo,4*1024*1024);
    if(body.photo!=null&&!photo)fail(400,'婚纱照无效');
    return this.tx(()=>{
      this.run(`INSERT INTO wedding_welcome(wedding,groom,bride,date,greeting) VALUES(?,?,?,?,?)
        ON CONFLICT(wedding) DO UPDATE SET groom=excluded.groom,bride=excluded.bride,
        date=excluded.date,greeting=excluded.greeting`,entry,groom,bride,date,greeting);
      // Omitting the photo keeps it. An explicit null removes it.
      if(body.photo!==undefined)this.run('UPDATE wedding_welcome SET photoVersion=?,mime=?,photo=? WHERE wedding=?',
        photo?id():null,photo?.type??null,photo?.data??null,entry);
      return this.welcome(entry);
    });
  }
  liveId(entry){
    return this.get('SELECT id FROM activities WHERE wedding=? AND finished=0 ORDER BY rowid DESC LIMIT 1',entry)?.id??entry;
  }
  startGame({weddingId,previousId,...config}){
    this.settleDueMoney();
    return this.tx(()=>{
      const entry=this.activity(str(weddingId,16,'婚礼编号'));
      if(this.rules(entry).mode!=='welcome'||entry.finished)fail(409,'请刷新主持人后台');
      const current=this.liveId(entry.id);
      if(current!==previousId)fail(409,'现场已切换，请刷新后重试');
      if(current!==entry.id)this.control(current,'finish');
      const count=this.get('SELECT count(*) n FROM people WHERE activity=?',entry.id).n;
      const game=this.create({capacity:Math.max(300,count),...config});
      const capacity=this.rules(this.activity(game.id)).capacity;
      if(count>capacity)fail(409,`已有 ${count} 人入场，请调高人数上限`);
      this.run('UPDATE activities SET wedding=? WHERE id=?',entry.id,game.id);
      this.run('UPDATE activities SET rules=? WHERE id=?',JSON.stringify({mode:'welcome',capacity}),entry.id);
      return game;
    });
  }
  clearWedding(entry){
    return this.tx(()=>{
      const a=this.activity(entry);
      if(this.rules(a).mode!=='welcome')fail(409,'婚礼编号无效');
      const game=this.liveId(entry);
      if(game!==entry)fail(409,'请先结束当前游戏');
      this.run('DELETE FROM activities WHERE id=?',entry);
      return this.wedding();
    });
  }
  lotteryPool(entry){
    // A guest keeps one person id for every game in this wedding, including when offline.
    return this.all(`SELECT p.id FROM people p WHERE p.activity=?
      AND NOT EXISTS (SELECT 1 FROM awards WHERE person=p.id)
      AND NOT EXISTS (SELECT 1 FROM lottery_awards WHERE person=p.id)`,entry);
  }
  guestPrizes(person,now){
    return this.all(`SELECT a.name,r.pos+1 AS number,w.id,w.prize,w.kind,w.claimed,w.rank FROM (
      SELECT id,round,'婚礼礼品' prize,'game' kind,claimed,rank FROM awards WHERE person=?
      UNION ALL SELECT id,round,prize,kind,claimed,NULL FROM lottery_awards WHERE person=?
    ) w JOIN rounds r ON r.id=w.round JOIN activities a ON a.id=r.activity
    WHERE r.start<=? ORDER BY r.start DESC`,person,person,now);
  }
  liveState(entry,person,admin){
    const game=this.liveId(entry);
    const state=this.publicState(game,person,admin);
    if(state.mode==='welcome'||game!==entry)state.welcome=this.welcome(entry);
    if(person&&(game!==entry||state.mode==='welcome'))state.history=this.guestPrizes(person.id,state.now);
    return state;
  }
  activity(a){const row=this.get('SELECT * FROM activities WHERE id=?',a);if(!row)fail(404,'活动不存在');return row}
  round(a){return this.get('SELECT id,activity,pos,prompt,emoji,options,answers,prize,image IS NOT NULL AS has_image,status,start,deadline,winner,won_at,claimed,music FROM rounds WHERE activity=? AND pos=?',a.id,a.current)}
  rules(a){return {winnersPerRound:1,...JSON.parse(a.rules)}}
  songs(){return this.all('SELECT id,metadata FROM songs ORDER BY created DESC,id').map(x=>({id:x.id,...JSON.parse(x.metadata)}))}
  saveSong(song){const sid=id();return this.tx(()=>{if(this.songs().some(x=>normalize(x.title)===normalize(song.title)))fail(409,'曲库已存在同名歌曲');this.run('INSERT INTO songs VALUES(?,?,?,?,?)',sid,song.title,song.artist,JSON.stringify(song),Date.now());return {id:sid,...song}})}
  deleteSong(sid){if(!this.run('DELETE FROM songs WHERE id=?',sid).changes)fail(404,'歌曲不存在');return {ok:true}}
  createMusic(body){
    const pool=this.songs();
    const count=drawCount(body.songCount===undefined?3:body.songCount,pool.length,'首歌曲');
    const capacity=body.capacity??300;if(!Number.isInteger(capacity)||capacity<1||capacity>500)fail(400,'人数上限须为1–500');
    const rules={mode:'music',seconds:0,maxAttempts:0,manualEnd:false,maxWins:0,winnersPerRound:3,capacity,autoReveal:true};const a=id(8);
    return this.tx(()=>{this.run('INSERT INTO activities(id,name,rules,created) VALUES(?,?,?,?)',a,MUSIC_TITLE,JSON.stringify(rules),Date.now());drawQuestions(pool,count).forEach((song,i)=>this.run('INSERT INTO rounds(id,activity,pos,prompt,emoji,options,answers,prize,music) VALUES(?,?,?,?,?,?,?,?,?)',id(),a,i,'请听现场音响，输入歌曲名称','🎵','[]',JSON.stringify(song.answers),PRIZE_NAME,JSON.stringify(song)));return {id:a,name:MUSIC_TITLE}});
  }
  createLottery({capacity=300,slots,gifts=[]}){
    if(!Number.isInteger(capacity)||capacity<1||capacity>500)fail(400,'人数上限须为 1–500');
    if(!Number.isInteger(slots)||slots<1||slots>capacity)fail(400,'抽奖名额须为正整数且不能超过人数上限');
    if(!Array.isArray(gifts)||gifts.length>slots)fail(400,'婚礼礼品清单无效或超出抽奖名额');
    let redPackets=slots;
    const items=gifts.map(item=>{
      const name=str(item?.name,40,'礼品名称');
      const quantity=item.quantity;
      if(!Number.isInteger(quantity)||quantity<1)fail(400,'礼品数量须为正整数');
      redPackets-=quantity;
      if(redPackets<0)fail(400,'婚礼礼品总数不能超过抽奖名额');
      return {name,quantity};
    });
    const rules={mode:'lottery',capacity,winnersPerRound:slots,gifts:items,redPackets};
    const aid=id(8);
    this.run('INSERT INTO activities(id,name,rules,created) VALUES(?,?,?,?)',aid,LOTTERY_TITLE,JSON.stringify(rules),Date.now());
    return {id:aid,name:LOTTERY_TITLE};
  }
  // Called inside control's write transaction so the entrant list and all prizes freeze together.
  #drawLottery(a,rules,now){
    if(a.current!==-1)fail(409,'本场已开奖，不能重复抽奖');
    const people=this.lotteryPool(a.wedding??a.id);
    if(people.length<rules.winnersPerRound)fail(409,`可抽人数不足，排除已中奖宾客后仅剩 ${people.length} 人`);
    const winners=sampleWithoutReplacement(people,rules.winnersPerRound);
    const rid=id();
    this.run(`INSERT INTO rounds(id,activity,pos,prompt,emoji,options,answers,prize,status,start)
              VALUES(?,?,0,'','','[]','[]','','DRAWN',?)`,rid,a.id,now+3000);
    this.run('UPDATE activities SET current=0 WHERE id=?',a.id);
    // The shuffled entrants are equally likely to occupy any prize slot.
    let pos=0;
    const award=(kind,prize)=>{
      this.run('INSERT INTO lottery_awards(id,round,person,pos,kind,prize) VALUES(?,?,?,?,?,?)',
        id(),rid,winners[pos].id,pos,kind,prize);
      pos++;
    };
    for(const gift of rules.gifts)for(let i=0;i<gift.quantity;i++)award('gift',gift.name);
    for(let i=0;i<rules.redPackets;i++)award('redPacket','红包');
    return {ok:true};
  }
  lotteryWinners(roundId){
    return this.all(`SELECT w.id AS awardId,p.nickname,w.kind,w.prize,w.claimed
      FROM lottery_awards w JOIN people p ON p.id=w.person WHERE w.round=? ORDER BY w.pos`,roundId);
  }
  lotteryState(a,r,phase,now,rules,person,admin,count){
    const visible=r&&['REVEALED','FINISHED'].includes(phase);
    const round=r?{id:r.id,start:r.start}:null;
    const mine=[];
    if(visible&&person){
      const prize=this.get('SELECT id,kind,prize,claimed FROM lottery_awards WHERE round=? AND person=?',r.id,person.id);
      if(prize)mine.push({...prize,claimed:!!prize.claimed});
    }else if(visible){
      round.winners=this.lotteryWinners(r.id).map(({nickname,kind,prize})=>({nickname,kind,prize}));
    }
    return {id:a.id,name:a.name,mode:'lottery',phase,now,total:1,number:r?1:0,round,mine,
      rules:admin?rules:{mode:'lottery',winnersPerRound:rules.winnersPerRound},
      ...(admin?{count,eligible:this.lotteryPool(a.wedding??a.id).length}:{}),
      ...(person?{nickname:person.nickname}:{})};
  }
  createMoney(body){
    const integer=(v,d,min,max)=>{v=v??d;if(!Number.isInteger(v)||v<min||v>max)fail(400,'数钞票规则超出范围');return v};
    const rules={mode:'money',seconds:integer(body.seconds,45,10,120),denomination:integer(body.denomination,100,1,10000),maxAttempts:0,maxWins:0,winnersPerRound:3,capacity:integer(body.capacity,300,1,500),autoReveal:true,manualEnd:true};
    const count=integer(body.rounds,3,1,10),a=id(8);
    return this.tx(()=>{this.run('INSERT INTO activities(id,name,rules,created) VALUES(?,?,?,?)',a,MONEY_TITLE,JSON.stringify(rules),Date.now());for(let i=0;i<count;i++)this.run('INSERT INTO rounds(id,activity,pos,prompt,emoji,options,answers,prize) VALUES(?,?,?,?,?,?,?,?)',id(),a,i,'快速向上滑动婚礼钞票','','[]','[]',PRIZE_NAME);return {id:a,name:MONEY_TITLE}});
  }
  moneyRanking(r,limit=10){return this.all('SELECT m.person AS id,p.nickname,m.score,m.reached FROM money_scores m JOIN people p ON p.id=m.person WHERE m.round=? AND m.score>0 ORDER BY m.score DESC,m.reached,m.person LIMIT ?',r.id,limit).map((x,i)=>({id:x.id,nickname:x.nickname,score:x.score,rank:i+1}));}
  cachedMoneyRanking(r,now){const cached=this.moneyLeaderboardCache.get(r.id);if(cached&&now-cached.at<200)return cached.rows;const rows=this.moneyRanking(r);if(this.moneyLeaderboardCache.size>=128)this.moneyLeaderboardCache.clear();this.moneyLeaderboardCache.set(r.id,{at:now,rows});return rows;}
  settleMoney(a,r,now){
    if(this.rules(a).mode!=='money'||!r||r.status!=='ACTIVE'||now<r.start)return;
    const cutoff=Math.min(now,r.deadline);const leaders=this.moneyRanking(r,3);
    for(const w of leaders)this.run('INSERT OR IGNORE INTO awards(id,round,person,rank,won_at) VALUES(?,?,?,?,?)',id(),r.id,w.id,w.rank,cutoff);
    this.run("UPDATE rounds SET status='REVEALED',deadline=? WHERE id=?",cutoff,r.id);
  }
  settleDueMoney(now=Date.now()){
    const due=this.all("SELECT a.id FROM activities a JOIN rounds r ON r.activity=a.id AND r.pos=a.current WHERE a.finished=0 AND r.status='ACTIVE' AND r.deadline<=? AND json_extract(a.rules,'$.mode')='money'",now);
    if(due.length)this.tx(()=>{for(const {id:aid} of due){const a=this.activity(aid),r=this.round(a);if(r?.deadline<=now)this.settleMoney(a,r,now)}});
  }
  swipe(aid,p,body,received=Date.now()){
    const rid=str(body.roundId,64,'轮次'),req=str(body.requestId,80,'请求ID'),count=body.count;
    if(!Number.isInteger(count)||count<1||count>20)fail(400,'每批钞票数须为1–20');
    this.db.exec('PRAGMA synchronous=NORMAL');
    try{return this.tx(()=>{const a=this.activity(aid),r=this.round(a);if(this.rules(a).mode!=='money')fail(409,'非数钞票活动');
      const prev=this.get('SELECT accepted,score FROM money_batches WHERE round=? AND person=? AND request=?',rid,p.id,req);if(prev)return {...prev,result:'OK',replayed:true};
      if(!r||r.id!==rid||this.phase(a,r,received)!=='ACTIVE')return {result:'CLOSED',accepted:0};
      const old=this.get('SELECT * FROM money_scores WHERE round=? AND person=?',rid,p.id);
      // Per-user token bucket: 15 notes/second, burst 12, server time only.
      const credit=Math.min(12,(old?.credit??0)+Math.max(0,received-(old?.updated??r.start))*0.015);
      const accepted=Math.min(count,Math.floor(credit+1e-9)),score=(old?.score??0)+accepted;
      this.run('INSERT INTO money_scores(round,person,score,reached,credit,updated) VALUES(?,?,?,?,?,?) ON CONFLICT(round,person) DO UPDATE SET score=excluded.score,reached=excluded.reached,credit=excluded.credit,updated=excluded.updated',rid,p.id,score,accepted?received:(old?.reached??received),credit-accepted,received);
      this.run('INSERT INTO money_batches VALUES(?,?,?,?,?)',rid,p.id,req,accepted,score);
      return {result:'OK',accepted,score};
    });}finally{this.db.exec('PRAGMA synchronous=FULL')}
  }
  create(body){
    if(body.weddingId!==undefined)return this.startGame(body);
    if(body.mode==='lottery')return this.createLottery(body);
    if(body.mode==='money')return this.createMoney(body);
    if(body.mode==='music')return this.createMusic(body);
    const name=ACTIVITY_TITLE;const wedding=body.wedding===true||body.questions===undefined||body.questionCount!==undefined;const questions=body.questions??sampleQuestions;
    if(!Array.isArray(questions)||questions.length<1||questions.length>50)fail(400,'题目数量须为 1–50');
    const integer=(v,d,min,max)=>{v=v??d;if(!Number.isInteger(v)||v<min||v>max)fail(400,'规则数值超出范围');return v};
    const rules={seconds:0,maxAttempts:0,manualEnd:true,maxWins:wedding?0:integer(body.maxWins,0,0,50),winnersPerRound:wedding?3:integer(body.winnersPerRound,3,1,3),capacity:integer(body.capacity,300,1,500),autoReveal:body.autoReveal!==false};
    let rows=questions.map(q=>{
      const prompt=str(q.prompt??'看表情猜答案',100,'题干'),emoji=str(q.emoji??'',200,'表情',true),prize=PRIZE_NAME;
      const image=imageData(q.image,800000);
      if(!emoji&&!image)fail(400,'题目必须包含表情或图片');
      if(!Array.isArray(q.answers)||!q.answers.length||q.answers.length>12)fail(400,'必须设置正确答案');
      const answers=q.answers.map(s=>str(s,100,'答案'));if(answers.some(s=>!normalize(s)))fail(400,'答案不能为空');
      const options=wedding?[]:(q.options??[]);if(!Array.isArray(options)||options.length>6||options.length===1)fail(400,'选项应为 0 或 2–6 个');
      const opts=options.map(s=>str(s,100,'选项'));
      if(new Set(opts.map(normalize)).size!==opts.length|| (opts.length&&opts.filter(s=>answers.map(normalize).includes(normalize(s))).length!==1))fail(400,'选择题须有唯一正确选项且选项不能重复');
      return {prompt,emoji,prize,answers,options:opts,image};
    });
    if(wedding){
      const count=drawCount(body.questionCount===undefined?5:body.questionCount,rows.length,'道题');
      if(new Set(rows.map(q=>normalize(q.answers[0]))).size!==rows.length)fail(400,'题库中的首选答案不能重复');
      rows=drawQuestions(rows,count);
    }
    const a=id(8);
    return this.tx(()=>{this.run('INSERT INTO activities(id,name,rules,created) VALUES(?,?,?,?)',a,name,JSON.stringify(rules),Date.now());rows.forEach((q,i)=>this.run('INSERT INTO rounds(id,activity,pos,prompt,emoji,options,answers,prize,image,image_type) VALUES(?,?,?,?,?,?,?,?,?,?)',id(),a,i,q.prompt,q.emoji,JSON.stringify(q.options),JSON.stringify(q.answers),q.prize,q.image?.data??null,q.image?.type??null));return {id:a,name}});
  }
  join(aid,identity,body){
    if(body.consent!==true)fail(400,'请先同意活动资料展示规则');
    const nick=str(body.nickname,40,'昵称'), key=nicknameKey(nick);
    if(!key)fail(400,'昵称不能为空');
    return this.tx(()=>{
      const a=this.activity(aid);
      if(a.finished)fail(409,'活动已结束');
      if(a.wedding)fail(409,'请使用婚礼入场码');
      let p=this.get('SELECT id,nickname FROM people WHERE activity=? AND identity=?',aid,identity);
      if(p&&this.rules(a).mode==='welcome'&&p.nickname!==nick)fail(409,'请使用本场婚礼首次入场的昵称');
      if(a.current>=0&&this.rules(a).mode==='lottery'&&p?.nickname!==nick)fail(409,'抽奖已开始，不能再入场或改名');
      if(this.all('SELECT id,nickname FROM people WHERE activity=?',aid).some(other=>other.id!==p?.id&&nicknameKey(other.nickname)===key))fail(409,'该昵称已被使用，请更换昵称后再加入');if(!p){if(this.get('SELECT count(*) AS n FROM people WHERE activity=?',aid).n>=this.rules(a).capacity)fail(409,'活动人数已满');p={id:id()};this.run('INSERT INTO people VALUES(?,?,?,?,?,?,?)',p.id,aid,identity,nick,null,null,Date.now())}else{this.run('UPDATE people SET nickname=? WHERE id=?',nick,p.id)}const token=id(32);this.run('DELETE FROM sessions WHERE expires<?',Date.now());this.run('INSERT INTO sessions VALUES(?,?,?)',hash(token),p.id,Date.now()+7*86400000);return {token,id:p.id}});
  }
  auth(token,aid){if(!token||token.length!==64)fail(401,'请重新入场');const p=this.get('SELECT p.id,p.activity,p.nickname FROM sessions s JOIN people p ON p.id=s.person WHERE s.token=? AND s.expires>?',hash(token),Date.now());if(!p||p.activity!==aid)fail(401,'请重新入场');return p}
  phase(a,r,now){if(a.finished)return 'FINISHED';if(!r)return 'LOBBY';if(r.status==='DRAWN')return now<r.start?'COUNTDOWN':'REVEALED';if(r.status==='ACTIVE'){if(now<r.start)return 'COUNTDOWN';if(r.deadline!==null&&now>=r.deadline)return this.rules(a).autoReveal?'REVEALED':'LOCKED'}return r.status}
  participant(p){return p?{id:p.id,nickname:p.nickname,avatar:''}:null}
  publicState(aid,person=null,admin=false){
    const a=this.activity(aid),now=Date.now(),rules=this.rules(a);let r=this.round(a);if(rules.mode==='money'&&r?.status==='ACTIVE'&&r.deadline<=now){this.tx(()=>this.settleMoney(a,r,now));r=this.round(a)}const phase=this.phase(a,r,now);
    const roster=[];
    const count=admin?this.get('SELECT count(*) AS n FROM people WHERE activity=?',a.wedding??aid).n:undefined;
    if(rules.mode==='welcome')return {id:aid,name:a.name,mode:'welcome',phase,now,rules,round:null,mine:[],
      nickname:person?.nickname,...(admin?{count}:{})};
    if(rules.mode==='lottery')return this.lotteryState(a,r,phase,now,rules,person,admin,count);
    const total=this.get('SELECT count(*) AS n FROM rounds WHERE activity=?',aid).n;
    let round=null;
    const awards=r&&!(rules.mode==='money'&&['ACTIVE','COUNTDOWN','WAITING'].includes(phase))?this.all('SELECT w.id AS awardId,w.rank,w.won_at,w.claimed,p.id,p.nickname,p.avatar IS NOT NULL AS has_avatar FROM awards w JOIN people p ON p.id=w.person WHERE w.round=? ORDER BY w.rank',r.id):[];
    if(r){const song=r.music?JSON.parse(r.music):null;const visible=admin||['ACTIVE','LOCKED','REVEALED'].includes(phase);round={id:r.id,number:r.pos+1,start:r.start,deadline:r.deadline,prize:PRIZE_NAME};if(visible)Object.assign(round,{prompt:r.prompt,emoji:r.emoji,options:JSON.parse(r.options),image:r.has_image?`/api/activity/${aid}/image/${r.id}`:''});if(song){if(admin)round.music={title:song.title,artist:song.artist,platform:song.platform,kind:song.kind,durationMs:song.durationMs};else if(phase==='REVEALED')round.music={title:song.title,artist:song.artist};}if(admin||phase==='REVEALED'||(rules.mode==='money'&&phase==='FINISHED')){round.winners=awards.map(w=>({...this.participant(w),awardId:w.awardId,rank:w.rank,elapsedMs:w.won_at-r.start,claimed:!!w.claimed}));if(rules.mode!=='money'&&(admin||phase==='REVEALED'))round.answers=JSON.parse(r.answers);round.winner=round.winners[0]??null;round.elapsedMs=round.winner?.elapsedMs??null;round.claimed=round.winner?.claimed??false}}
    const mine=person?this.all('SELECT w.id,r.id AS roundId,r.pos,w.rank,r.prize,w.claimed,w.won_at,r.start FROM awards w JOIN rounds r ON r.id=w.round WHERE r.activity=? AND w.person=? ORDER BY r.pos',aid,person.id).map(x=>({id:x.id,roundId:x.roundId,number:x.pos+1,rank:x.rank,prize:PRIZE_NAME,claimed:!!x.claimed,elapsedMs:x.won_at-x.start})):[];
    const attempts=rules.mode!=='money'&&person&&r?this.get('SELECT count(*) AS n FROM submissions WHERE round=? AND person=?',r.id,person.id).n:0;
    const myRank=person?awards.find(w=>w.id===person.id)?.rank??null:null;
    if(r&&rules.mode==='money'){
      round.leaderboard=phase==='ACTIVE'?this.cachedMoneyRanking(r,now):['REVEALED','FINISHED'].includes(phase)?this.moneyRanking(r):[];
      if(round.winners)for(const w of round.winners)w.score=this.get('SELECT score FROM money_scores WHERE round=? AND person=?',r.id,w.id)?.score??0;
      if(person){const own=this.get('SELECT score,reached FROM money_scores WHERE round=? AND person=?',r.id,person.id);round.myScore=own?.score??0;round.myPosition=round.myScore?1+this.get('SELECT count(*) AS n FROM money_scores WHERE round=? AND (score>? OR (score=? AND (reached<? OR (reached=? AND person<?))))',r.id,own.score,own.score,own.reached,own.reached,person.id).n:null;}
    }
    return {id:aid,name:rules.mode==='money'?MONEY_TITLE:rules.mode==='music'?MUSIC_TITLE:ACTIVITY_TITLE,mode:rules.mode??'emoji',phase,now,...(admin?{count}:{}),total,number:r?r.pos+1:0,roster,rules,round,mine,attempts,myRank,me:person?.id??null};
  }
  submit(aid,p,body,received){
    const rid=str(body.roundId,64,'轮次'),req=str(body.requestId,80,'请求ID'),answer=str(body.answer,100,'答案');
    return this.tx(()=>{const a=this.activity(aid),r=this.round(a),rules=this.rules(a);if(rules.mode==='lottery')fail(409,'抽奖活动无需答题');if(rules.mode==='money')fail(409,'请使用数钞票接口');const previous=this.get('SELECT result,seq FROM submissions WHERE round=? AND person=? AND request=?',rid,p.id,req);const award=this.get('SELECT rank FROM awards WHERE round=? AND person=?',rid,p.id);if(previous)return {result:previous.result,seq:previous.seq,rank:previous.result==='WINNER'?award?.rank:null,replayed:true};if(!r||r.id!==rid||this.phase(a,r,received)!=='ACTIVE')return {result:'CLOSED'};
      if(award)return {result:'ALREADY_WON',rank:award.rank};
      const won=this.get('SELECT count(*) AS n FROM awards WHERE round=?',rid).n;if(won>=rules.winnersPerRound&&!rules.manualEnd)return {result:'CLOSED'};
      if(rules.maxWins>0&&this.get('SELECT count(*) AS n FROM awards w JOIN rounds rr ON rr.id=w.round WHERE rr.activity=? AND w.person=?',aid,p.id).n>=rules.maxWins)return {result:'WIN_LIMIT'};
      const counts=this.get('SELECT count(*) AS n,max(received) AS last FROM submissions WHERE round=? AND person=?',rid,p.id);if(rules.maxAttempts>0&&counts.n>=rules.maxAttempts)return {result:'ATTEMPT_LIMIT'};if(counts.last!==null&&received-counts.last<350)return {result:'RATE_LIMIT'};
      const opts=JSON.parse(r.options);if(opts.length&&!opts.includes(answer))fail(400,'请选择有效选项');const correct=JSON.parse(r.answers).map(normalize).includes(normalize(answer));const wins=correct&&won<rules.winnersPerRound;const result=wins?'WINNER':correct?'CORRECT':'WRONG';const row=this.run('INSERT INTO submissions(round,person,request,answer,received,result) VALUES(?,?,?,?,?,?)',rid,p.id,req,answer,received,result);
      const rank=wins?won+1:null;
      if(wins){this.run('INSERT INTO awards(id,round,person,rank,won_at) VALUES(?,?,?,?,?)',id(),rid,p.id,rank,received);if(rank===1)this.run('UPDATE rounds SET winner=?,won_at=? WHERE id=?',p.id,received,rid);if(rank===rules.winnersPerRound&&!rules.manualEnd)this.run('UPDATE rounds SET status=?,deadline=? WHERE id=?',rules.autoReveal?'REVEALED':'LOCKED',received,rid)}
      return {result,seq:Number(row.lastInsertRowid),rank};
    });
  }
  control(aid,action,body={}){this.settleDueMoney();return this.tx(()=>{const a=this.activity(aid),r=this.round(a),now=Date.now(),phase=this.phase(a,r,now);
    const rules=this.rules(a);
    if(rules.mode==='welcome'||(a.wedding&&action==='delete'))fail(409,'请使用整场婚礼的清理功能');
    if(rules.mode==='lottery'){
      if(action==='claim'){
        if(!r||!['REVEALED','FINISHED'].includes(phase))fail(409,'尚未公布中奖结果');
        const updated=this.run('UPDATE lottery_awards SET claimed=1 WHERE id=? AND round=?',body.awardId??'',r.id);
        if(!updated.changes)fail(404,'中奖记录不存在');
        return {ok:true};
      }
      if(action==='draw'&&!a.finished)return this.#drawLottery(a,rules,now);
      if(!['finish','delete'].includes(action))fail(409,'当前抽奖活动不可执行此操作');
    }
    if(action==='claim'){const updated=this.run('UPDATE awards SET claimed=1 WHERE id=? AND round IN (SELECT id FROM rounds WHERE activity=?)',body.awardId??'',aid);if(!updated.changes)fail(404,'中奖记录不存在');return {ok:true}}if(action==='delete'){if(!a.finished)fail(409,'请先结束活动');this.run('DELETE FROM activities WHERE id=?',aid);return {ok:true}}if(a.finished)fail(409,'活动已结束');
    if(action==='next'){if(!['LOBBY','REVEALED'].includes(phase))fail(409,'请先公布本轮结果');const n=this.get('SELECT id FROM rounds WHERE activity=? AND pos=?',aid,a.current+1);if(!n)fail(409,'没有下一题');this.run('UPDATE activities SET current=current+1 WHERE id=?',aid)}
    else if(action==='start'){if(phase!=='WAITING')fail(409,'本轮不可开始');if(r.music){const song=JSON.parse(r.music);if(body.roundId!==r.id||!Number.isFinite(body.durationMs)||Math.abs(body.durationMs-song.durationMs)>1500)fail(409,'音频未就绪或时长变化，请先检查资源');const duration=Math.ceil(body.durationMs);if(duration<1000||duration>1800000)fail(400,'音频时长无效');this.run("UPDATE rounds SET status='ACTIVE',start=?,deadline=? WHERE id=?",now,now+duration+10000,r.id)}else{const start=now+(this.rules(a).mode==='money'?4000:3000);this.run("UPDATE rounds SET status='ACTIVE',start=?,deadline=? WHERE id=?",start,this.rules(a).seconds>0?start+this.rules(a).seconds*1000:null,r.id)}}
    else if(action==='music-progress'){if(!r?.music||body.roundId!==r.id)fail(409,'播放事件不属于当前歌曲');if(phase!=='ACTIVE')return {ok:true};const song=JSON.parse(r.music);if(!Number.isFinite(body.positionMs)||body.positionMs<0||body.positionMs>song.durationMs+1500)fail(400,'播放进度无效');const remaining=Math.max(0,song.durationMs-body.positionMs);this.run('UPDATE rounds SET deadline=? WHERE id=?',Math.ceil(now+remaining+10000),r.id)}
    else if(action==='music-ended'){if(!r?.music||body.roundId!==r.id)fail(409,'播放事件不属于当前歌曲');if(['REVEALED','LOCKED'].includes(phase))return {ok:true};if(phase!=='ACTIVE')fail(409,'本轮未开始');this.run("UPDATE rounds SET status='REVEALED',deadline=? WHERE id=?",now,r.id)}
    else if(action==='stop'){if(!['ACTIVE','COUNTDOWN'].includes(phase))fail(409,'当前不可停止');if(this.rules(a).mode==='money'&&phase==='ACTIVE'){this.settleMoney(a,r,now);return {ok:true}}this.run('UPDATE rounds SET status=?,deadline=? WHERE id=?',this.rules(a).autoReveal?'REVEALED':'LOCKED',now,r.id)}
    else if(action==='reveal'){if(phase!=='LOCKED')fail(409,'当前不可公布');this.run("UPDATE rounds SET status='REVEALED' WHERE id=?",r.id)}
    else if(action==='finish'){if(!['LOBBY','WAITING','REVEALED'].includes(phase))fail(409,'请先结束并公布本轮');this.run('UPDATE activities SET finished=1 WHERE id=?',aid)}else fail(400,'未知操作');return {ok:true}})}
  winners(aid){
    this.settleDueMoney();
    const a=this.activity(aid);
    if(this.rules(a).mode==='welcome'){
      const games=this.all('SELECT id,name FROM activities WHERE wedding=? ORDER BY rowid DESC',a.id);
      return games.flatMap(game=>this.winners(game.id).map(w=>({...w,gameId:game.id,gameName:game.name})));
    }
    if(this.rules(a).mode==='lottery'){
      const r=this.round(a);
      return r&&Date.now()>=r.start?this.lotteryWinners(r.id):[];
    }
    return this.all('SELECT w.id AS awardId,r.id AS roundId,r.pos+1 AS number,w.rank,r.prize,w.claimed,w.won_at-r.start AS elapsedMs,p.nickname FROM awards w JOIN rounds r ON r.id=w.round JOIN people p ON p.id=w.person WHERE r.activity=? ORDER BY r.pos,w.rank',aid).map(w=>({...w,prize:PRIZE_NAME,score:this.get('SELECT m.score FROM money_scores m JOIN awards aw ON aw.round=m.round AND aw.person=m.person WHERE aw.id=?',w.awardId)?.score??null}))}
  close(){this.statements.clear();this.moneyLeaderboardCache.clear();this.db.close()}
}
