import assert from "node:assert/strict";
import test from "node:test";
import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { createRecorder } from "../src/records.mjs";
import { economics, learnedRatio } from "../src/economics.mjs";

test("calendar P&L prices actual pings (including open episodes), not shadow decisions or ping hits as savings", t => {
 const home = mkdtempSync(join(tmpdir(),"pnl-")); t.after(()=>rmSync(home,{recursive:true,force:true}));
 const end = new Date(2026,2,1,12).getTime(); let ms=end-86400000; const rec=createRecorder({home,sessionId:"s",now:()=>ms});
 const emit=(type,fields)=>rec.write(type,{episode:"s:1",...fields});
 emit("episode_open",{lane:"claude-subscription",r:.1,contextTokens:1000,mode:"on",model:"m"});
 emit("ping",{ok:true,hit:true,usage:{cacheRead:1000,input:1,output:2,cacheWrite:0}});
 ms=end; emit("episode_close",{kind:"human_return",coldWithoutWarm:true,coveredAtReturn:true});
 emit("return_usage",{model:"m",cacheRead:1100,input:5,cacheWrite:0});
 emit("episode_open",{lane:"claude-subscription",r:.1,contextTokens:1000,mode:"shadow",model:"m"});
 emit("episode_close",{kind:"human_return",coldWithoutWarm:true,coveredAtReturn:true});
 emit("return_usage",{model:"m",cacheRead:1000,input:0,cacheWrite:0});
 emit("episode_open",{lane:"claude-subscription",r:.1,contextTokens:1000,mode:"on",model:"m"});
 emit("ping",{ok:true,hit:false,usage:{cacheRead:0,input:12,output:3,cacheWrite:500}});
 emit("ping",{ok:false});emit("ping",{ok:false});
 const {today,week}=economics(home,end); assert.equal(today.spent,515); assert.equal(week.spent,618);
 assert.equal(today.saved,900);assert.equal(today.net,385);assert.equal(week.net,282);
 assert.equal(today.failed,2);assert.equal(today.streak,2);assert.equal(today.unknownCost,2);
});

test("observed expensive misses raise the auto cost threshold, with a sample floor",()=>{
 assert.equal(learnedRatio(.08,{n:2,spent:1000,prefix:1000}),.08);
 assert.equal(learnedRatio(.08,{n:5,spent:400,prefix:1000}),.4);
 assert.equal(learnedRatio(.08,{n:5,spent:1000,prefix:1000}),1);
});
