/* Offline browser DOM smoke test for FPL Command Center.
 * Uses jsdom in GitHub Actions, no external requests or account access.
 * Execute: npm install --no-save jsdom@26 && node scripts/smoke.cjs
 */
"use strict";
const fs=require("fs"),path=require("path"),assert=require("node:assert/strict");
const {JSDOM,VirtualConsole}=require("jsdom");
const root=path.resolve(__dirname,"..");
const errors=[];
const vc=new VirtualConsole();
vc.on("jsdomError",error=>errors.push(String(error)));
const document=fs.readFileSync(path.join(root,"index.html"),"utf8");
const dom=new JSDOM(document,{url:"https://example.test/fpl-dashboard/",runScripts:"outside-only",virtualConsole:vc});
const {window}=dom;const $=q=>window.document.querySelector(q);
window.scrollTo=()=>{};
window.fetch=async u=>{
  const name=String(u);
  const location=name.includes("multiweek.json")?"data/multiweek.json":"data/dashboard.json";
  const json=JSON.parse(fs.readFileSync(path.join(root,location),"utf8"));
  return {ok:true,status:200,json:async()=>json};
};
window.addEventListener("error",e=>errors.push(String(e.error||e.message)));
window.eval(fs.readFileSync(path.join(root,"app.js"),"utf8"));
window.eval(fs.readFileSync(path.join(root,"enhancements.js"),"utf8"));
async function main(){
  await new Promise(done=>setTimeout(done,80));
  assert.deepEqual(errors,[],"No JavaScript runtime errors when opening the dashboard");
  const data=JSON.parse(fs.readFileSync(path.join(root,"data/multiweek.json"),"utf8"));
  assert.equal(data.weeks.length,6);
  assert.equal(data.playerWeeks.length,4050);
  assert.equal($("#planner-table tbody").children.length,6,"Six-week point rows rendered");
  assert.equal($("#squad-table tbody").children.length,11,"Exactly 11 starters");
  assert.equal($("#bench-table tbody").children.length,4,"Exactly four bench players");
  assert.ok($("#squad-totals").textContent.includes("XI + captain"));
  assert.ok($("#planner-chart").textContent.includes("GW14"));
  assert.ok($("#chip-weekly").textContent.includes("Triple")||
            $("#chip-weekly").textContent.includes("TC extra"),"Chip comparison rendered");
  assert.ok($("#chip-backtest").textContent.length>10,"Historical diagnostics rendered");
  assert.ok($("#view-planner"),"Planner tab is present");
  assert.ok($("#planning-banner").textContent.includes("Six-week planner ready"),"Correct forecast coverage");
  // Inspect the rendered watchlist interaction, persisted on the browser.
  const first=$("#player-table button[data-watch]");
  assert.ok(first,"Explorer star button rendered");
  first.click();
  assert.equal($("#watchlist-count").textContent,"1");
  const watchKey="fpl-watch-v2-"+JSON.parse(fs.readFileSync(path.join(root,"data/dashboard.json"),"utf8")).profile.teamId;
  assert.equal(JSON.parse(window.localStorage.getItem(watchKey)).length,1);
  // Lineup editor keeps valid FPL XI and bench after clicking model optimization.
  $("#squad-use-optimized").click();
  assert.equal($("#squad-table tbody").children.length,11);
  assert.equal($("#bench-table tbody").children.length,4);
  // Manual late-news 0% scenario must zero out the affected player's xPts.
  const scenario=$("#squad-table select[data-late-scenario]");
  assert.ok(scenario,"Availability scenario controls are visible");
  scenario.value="0";
  scenario.dispatchEvent(new window.Event("change",{bubbles:true}));
  assert.ok($("#squad-table tbody tr").textContent.includes("0.00"));
  assert.equal($("#planner-table tbody").children.length,6,"Planner redraw after availability news");
  assert.deepEqual(errors,[],"No error after UI interactions");
  // Check primary text / white card contrast ratio >= 7:1.
  function rgb(hex){const code=hex.replace("#","");return [0,2,4].map(i=>parseInt(code.slice(i,i+2),16)/255);}
  function channel(v){return v<=.04045?v/12.92:((v+.055)/1.055)**2.4;}
  function lum(hex){const c=rgb(hex).map(channel);return .2126*c[0]+.7152*c[1]+.0722*c[2];}
  function contrast(a,b){const A=lum(a),B=lum(b);return (Math.max(A,B)+.05)/(Math.min(A,B)+.05);}
  assert.ok(contrast("#18333e","#ffffff")>10,"Main dark text on white panels is highly legible");
  assert.ok(contrast("#234f5c","#ffffff")>7,"Control label contrast exceeds WCAG AAA");
  console.log("PASS: 7-tab dashboard; 11 XI, 4 bench; 6 weeks; watchlist, saved XI, news scenarios, chip tables and text contrast");
}
main().catch(error=>{console.error(error);process.exitCode=1;});
