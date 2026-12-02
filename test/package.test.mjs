import assert from "node:assert/strict";
import test from "node:test";
import { existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { tmpdir } from "node:os";
import { start, readPark } from "../extension/keepwarm.mjs";
import { createFakePi, createFakeCtx, createFakeClock, models } from "./helpers/fake-host.mjs";

test("fresh package entry defaults to shadow; command shows real P&L even when off", async t=>{
 const parent=mkdtempSync(join(tmpdir(),"keepwarm-entry-"));t.after(()=>rmSync(parent,{recursive:true,force:true}));
 const home=join(parent,".omo-keepwarm");
 const pi=createFakePi(), commands=new Map();pi.registerCommand=(name,cmd)=>commands.set(name,cmd);
 const clock=createFakeClock(1_800_000_000_000); const ctx=createFakeCtx({model:models.openaiCodex});
 ctx.ui={}; const status=new Map();ctx.ui.setStatus=(k,v)=>status.set(k,v);const notes=[];ctx.ui.notify=text=>notes.push(text);
 const args={home,homeDir:home,piAi:{},convertToLlm:x=>x,...clock};
 start(pi,args);assert.equal(existsSync(join(home,"config.json")),false);
 await pi.emit("session_start",{reason:"startup"},ctx);
 assert.equal(JSON.parse(readFileSync(join(home,"config.json"))).mode,"shadow");
 assert.match(status.get("omo-keepwarm"),/◌/);await commands.get("keepwarm").handler("set mode off",ctx);
 await commands.get("keepwarm").handler("",ctx);assert.match(notes.at(-1),/오늘.*순.*7일.*순/s);
 assert.equal(JSON.parse(readFileSync(join(home,"config.json"))).mode,"off");await pi.emit("session_shutdown",{},ctx);
});

test("park file is scoped to this session; missing is optional, malformed or expired cannot authorize pings",t=>{
 const home=mkdtempSync(join(tmpdir(),"keepwarm-park-"));t.after(()=>rmSync(home,{recursive:true,force:true}));
 const dir=join(home,".omo/keepalive/park-state");mkdirSync(dir,{recursive:true}); const path=join(dir,"a.json");
 assert.equal(readPark(home,"a",100),null);
 for(const [record,expect] of [[{sessionId:"b",resetAt:1000},false],[{sessionId:"a",resetAt:90},false],[{sessionId:"a",resetAt:1000},true]]){
  writeFileSync(path,JSON.stringify({v:1,parked:true,allowBackground:true,...record}));assert.equal(readPark(home,"a",100).warm,expect);
 }
});

test("missing config in an existing data directory remains off across starts",async t=>{
 const home=mkdtempSync(join(tmpdir(),"keepwarm-existing-"));t.after(()=>rmSync(home,{recursive:true,force:true}));
 mkdirSync(join(home,"records")); const clock=createFakeClock();const pi=createFakePi(),ctx=createFakeCtx();
 const kw=start(pi,{home,homeDir:home,piAi:{},...clock});await pi.emit("session_start",{reason:"startup"},ctx);
 assert.equal(kw.controller.snapshot().mode,"off");assert.equal(existsSync(join(home,"config.json")),false);
 assert.equal(existsSync(join(home,"status")),false);await pi.emit("session_shutdown",{},ctx);
});
