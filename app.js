/* FPL Command Center — no framework, no backend, no external data requests.
   The only data load is ./data/dashboard.json. All transfer choices simulate.
   Files should be reviewed before optional publication to GitHub Pages. */
"use strict";
(function () {
  const $ = (selector) => document.querySelector(selector);
  const $$ = (selector) => Array.from(document.querySelectorAll(selector));
  const P = {1:"GK",2:"DEF",3:"MID",4:"FWD"};
  let store = null;
  const now = () => new Date();
  const esc = (value) => String(value === null || value === undefined ? "" : value)
    .replace(/&/g,"&amp;").replace(/</g,"&lt;").replace(/>/g,"&gt;")
    .replace(/"/g,"&quot;").replace(/'/g,"&#39;");
  const num = (x, fallback=null) => (x === null || x === undefined || x === "" || !Number.isFinite(Number(x))) ? fallback : Number(x);
  const points = (x) => num(x) === null ? "—" : num(x).toFixed(2);
  const minutes = (x) => num(x) === null ? "—" : num(x).toFixed(1);
  const percent = (x) => num(x) === null ? "—" : Math.round(num(x)*100) + "%";
  const money = (x) => num(x) === null ? "—" : "£" + num(x).toFixed(1) + "m";
  const playerMap = () => new Map((store.players || []).map(p => [p.id,p]));
  const planning = () => num(store.profile.planningGameweek,14);
  const sourceGw = () => num(store.profile.publicSquadGameweek);
  const isUpcoming = p => Boolean(p && p.kickoff && new Date(p.kickoff)>now());
  const matchingGw = (p,gw,future=true) => p && p.gameweek===gw && (!future || isUpcoming(p)) && num(p.xpts)!==null;
  const isRisk = p => p && (["d","i","s","u"].includes(p.status) || (num(p.start)!==null && p.start<0.7));
  const toNames = arr => arr.map(p=>p.name).join(" · ");
  const empty = text => '<div class="empty-box">'+esc(text)+'</div>';

  function allSquad(gw, upcoming) {
    const byId=playerMap();
    return (store.squad || []).map(person => {
      const latest=byId.get(person.id);
      const matching=matchingGw(latest,gw,upcoming);
      return Object.assign({},person,{
        xpts:matching?num(latest.xpts):null,
        xmins:matching?num(latest.xmins):null,
        start:matching?num(latest.start):null,
        opponent:matching?latest.opponent:null,
        home:matching?latest.home:null,
        gameweek:matching?latest.gameweek:null,
        teamId:person.teamId!==null?person.teamId:(latest?latest.teamId:null),
        club:latest?latest.club:"",
      });
    });
  }
  function isComplete(squad,gw) {
    return squad.length===15 && squad.every(p=>p.gameweek===gw && num(p.xpts)!==null);
  }
  function evaluate(squad,gw) {
    if(!isComplete(squad,gw))return null;
    let best=null;
    // 15 choose 11 = 1,365 combinations; enumerate masks for a transparent exact XI.
    for(let mask=0;mask<(1<<squad.length);mask++){
      let count=0,roles={1:0,2:0,3:0,4:0},chosen=[],score=0;
      for(let i=0;i<squad.length;i++){
        if(mask&(1<<i)){
          count++;chosen.push(squad[i]);score+=num(squad[i].xpts,0);
          roles[squad[i].position]=(roles[squad[i].position]||0)+1;
        }
      }
      if(count!==11||roles[1]!==1||roles[2]<3||roles[2]>5||roles[3]<2||roles[3]>5||roles[4]<1||roles[4]>3)continue;
      if(!best||score>best.score){best={score:score,players:chosen};}
    }
    if(!best)return null;
    const ranked=best.players.slice().sort((a,b)=>num(b.xpts,0)-num(a.xpts,0));
    const captain=ranked.find(p=>num(p.start,0)>=.7)||ranked[0];
    const vice=ranked.find(p=>p.id!==captain.id)||null;
    const selected=new Set(best.players.map(p=>p.id));
    const bench=squad.filter(p=>!selected.has(p.id));
    const outfield=bench.filter(p=>p.position!==1).sort((a,b)=>num(b.xpts,0)-num(a.xpts,0));
    const gk=bench.find(p=>p.position===1);
    return {score:best.score,players:best.players,captain,vice,bench:outfield,benchGk:gk,
      includingCaptain:best.score+num(captain.xpts,0)};
  }
  function archivedReference() {
    const squad=allSquad(sourceGw(),false);
    return {squad:squad,lineup:evaluate(squad,sourceGw()),gw:sourceGw()};
  }
  function nextLineup() {
    const gw=planning(),squad=allSquad(gw,true);
    return {squad:squad,lineup:evaluate(squad,gw),gw:gw};
  }
  function stat(label,value,detail,icon){
    return '<article class="stat-card"><span class="stat-emblem">'+esc(icon||"✦")+'</span>'+
      '<div class="stat-label">'+esc(label)+'</div><div class="stat-value">'+esc(value)+'</div>'+
      '<div class="stat-hint">'+esc(detail||"")+'</div></article>';
  }
  function notice(id,message,kind){
    const el=$(id);if(!el)return;
    el.className="notice"+(kind?" "+kind:"");
    el.innerHTML=message;
  }
  function renderBase(){
    const p=store.profile,m=store.model;
    $("#side-team").textContent=String(p.teamId||3618866);
    $("#hero-week").textContent="GW"+planning()+" PLANNING";
    const stamp=store.snapshotGeneratedAt||store.generatedAt;
    $("#header-time").textContent=stamp?("SAVED "+new Date(stamp).toLocaleDateString(undefined,{month:"short",day:"numeric",year:"numeric"}).toUpperCase()):"DATA UNAVAILABLE";
    $("#footer-generated").textContent=stamp?"SNAPSHOT "+new Date(stamp).toLocaleString():"NO SNAPSHOT";
    $("#overview-stats").innerHTML=[
      stat("Squad loaded",(store.squad||[]).length+"/15","Last publicly locked picks","◈"),
      stat("Free transfers",String(p.freeTransfersNextWeek??"—"),"Confirmed for GW"+planning(),"⇄"),
      stat("Chips remaining",String((p.chips||[]).length),"Triple Captain · Bench Boost","◆"),
      stat("xPts error (RMSE)",points(m.xptsRmse),"1-season backtest · lower is better","▥")
    ].join("");
    $("#squad-stats").innerHTML=[
      stat("Public players",(store.squad||[]).length+"/15","Last locked GW"+(sourceGw()||"?"),"▤"),
      stat("Planning GW","GW"+planning(),"Next active transfer window","◉"),
      stat("Saved bank",money(p.publicBankSnapshot),"Previous locked snapshot only","£"),
      stat("Remaining chips",(p.chips||[]).length,"As confirmed by manager","◆")
    ].join("");
    $("#transfer-stats").innerHTML=[
      stat("Available transfer",String(p.freeTransfersNextWeek??"—"),"Next gameweek","⇄"),
      stat("Planning","GW"+planning(),"Must match all 15 forecasts","◈"),
      stat("Saved bank",money(p.publicBankSnapshot),"Verify actual balance in FPL","£"),
      stat("Simulation","READ ONLY","Never submits a transfer","✓")
    ].join("");
    const benchGw=(sourceGw()||"—");
    $("#squad-source").textContent="LOCKED GW"+benchGw;
    notice("#squad-notice","This roster comes from <strong>the publicly locked GW"+esc(benchGw)+" squad</strong>. Unpublished transfers may have changed your real team. Predictions are labeled for their own fixture, not automatically GW"+planning()+".");
    const valid=nextLineup().lineup!==null;
    if(valid){
      notice("#planning-banner","<strong>GW"+planning()+" forecasts available:</strong> all 15 players have matching upcoming fixture data. The model can compare legal lineups and one-transfer scenarios.","good");
    }else{
      notice("#planning-banner","<strong>Planning GW"+planning()+" — next-fixture forecasts not yet complete.</strong> The pitch below is a locked GW"+esc(benchGw)+" reference, not a GW"+planning()+" recommendation. Transfer scenarios will unlock once a full consistent GW"+planning()+" forecast is saved.","warn");
    }
  }
  function pitchTile(p,captain){
    const risk=isRisk(p);
    return '<div class="pitch-player" title="'+esc(p.name)+'"><div class="topline">'+
      (p.id===captain.id?"CAPTAIN":P[p.position]||"?")+'</div><strong>'+esc(p.name)+
      '</strong><div class="player-score">'+points(p.xpts)+' xPts</div>'+
      (risk?'<div class="player-risk">⚠ Start / fitness</div>':"")+'</div>';
  }
  function renderOverview(){
    const current=nextLineup();
    const ref=archivedReference();
    const visible=current.lineup?current:ref;
    const archived=!current.lineup;
    $("#pitch-heading").textContent=archived?"Locked-week reference XI":"GW"+planning()+" model XI";
    $("#pitch-gw").textContent="GW"+(visible.gw||"—")+(archived?" · ARCHIVE":" · FUTURE");
    $("#pitch-caption").textContent=archived?"Not GW"+planning()+" advice":"Same-GW projections";
    if(visible.lineup){
      const byRole=[4,3,2,1].map(pos=>visible.lineup.players.filter(p=>p.position===pos));
      $("#pitch-container").innerHTML='<div class="pitch-rows">'+byRole.map(group=>
        '<div class="pitch-row">'+group.map(p=>pitchTile(p,visible.lineup.captain)).join("")+'</div>').join("")+'</div>';
      const out=visible.lineup;
      $("#captain-cards").innerHTML=[
        {label:"MODEL CAPTAIN",player:out.captain},{label:"VICE CAPTAIN",player:out.vice}
      ].map(entry=>'<div class="captain-card"><div><span class="cap-caption">'+entry.label+
          (archived?" · REFERENCE":"")+'</span><strong>'+esc(entry.player?entry.player.name:"—")+
          '</strong><small>Start likelihood '+(entry.player?percent(entry.player.start):"—")+
          '</small></div><div class="cap-point">'+(entry.player?points(entry.player.xpts):"—")+
          '<span>xPts</span></div></div>').join("")+
        '<div class="fineprint">Captaincy is an experimental single-fixture estimate. The minutes and injury overlays need additional validation.</div>';
      $("#bench-list").innerHTML=out.bench.concat(out.benchGk?[out.benchGk]:[]).map((p,i)=>
        '<div class="bench-row"><div><b>'+esc(p.name)+'</b><br><small>'+
        (p.position===1?"Reserve GK":"Bench "+(i+1))+'</small></div>'+
        '<span class="bench-score">'+points(p.xpts)+' xPts</span></div>').join("");
    }else{
      $("#pitch-container").innerHTML='<div class="pitch-empty"><b>Lineup cannot be calculated</b>No complete same-gameweek predictions exist for all 15 players.</div>';
      $("#captain-cards").innerHTML=empty("Captaincy comparison requires a comparable 15-player lineup.");
      $("#bench-list").innerHTML=empty("No comparable bench forecast.");
    }
    const rows=(visible.squad||[]).filter(p=>num(p.start)!==null);
    rows.sort((a,b)=>num(a.start,1)-num(b.start,1));
    $("#watchlist").innerHTML=rows.slice(0,3).map(p=>'<article class="watch-card"><b>'+esc(p.name)+'</b><small>'+
      (P[p.position]||"")+' · '+esc(p.club)+'</small><span class="risk-badge">'+percent(p.start)+' predicted start'+
      (p.status!=="a"?" · availability flagged":"")+'</span></article>').join("") || empty("Rotation warnings unavailable.");
  }
  function renderSquad(){
    const gw=planning(),pmap=playerMap();
    const current=allSquad(gw,true);
    const ref=allSquad(sourceGw(),false);
    const visible=evaluate(current,gw)?current:ref;
    $("#squad-table tbody").innerHTML=visible.map(p=>{
      const val=pmap.get(p.id);
      const forecastGw=p.gameweek;
      const match=p.opponent?(p.home?"vs ":"at ")+p.opponent:"—";
      const status=p.status==="a"?'<span class="status-flag status-ok">Available</span>':
        '<span class="status-flag">'+esc(p.status||"Unknown")+' · check</span>';
      return '<tr><td><strong>'+esc(p.name)+'</strong><br><small>'+esc(p.club)+'</small></td>'+
        '<td>'+esc(P[p.position]||"—")+'</td><td>'+money(p.price)+'</td>'+
        '<td>'+esc(match)+(forecastGw?' <small>GW'+forecastGw+'</small>':"")+'</td>'+
        '<td><span class="score">'+points(p.xpts)+'</span></td><td>'+minutes(p.xmins)+'</td>'+
        '<td>'+percent(p.start)+'</td><td>'+status+'</td></tr>';
    }).join("") || '<tr><td colspan="8">No publicly locked squad data found.</td></tr>';
  }
  function renderTransferSetup(){
    const p=store.profile;
    const out=$("#transfer-out");
    out.innerHTML='<option value="">Choose a player</option>'+(store.squad||[]).map(item=>
      '<option value="'+item.id+'">'+esc(item.name)+' ('+esc(P[item.position]||"—")+')</option>').join("");
    $("#transfer-bank").placeholder=p.publicBankSnapshot===null?
      "Enter current FPL bank":("Previous bank "+money(p.publicBankSnapshot)+" — verify");
    $("#transfer-sell").value="";
    const avail=nextLineup().lineup!==null;
    $("#compare-transfer").disabled=!avail;
    notice("#transfer-notice",avail?
      "<strong>GW"+planning()+" data available.</strong> Confirm your current bank and the player's actual selling value. The simulator won't make any real transfers.":
      "<strong>GW"+planning()+" transfer modeling paused.</strong> Current saved forecasts don't cover all 15 players in the same upcoming GW"+planning()+". Older xPts cannot be reused as next week's forecasts.",avail?"good":"warn");
    if(!avail)$("#transfer-results").innerHTML=empty("The model needs full upcoming GW"+planning()+" forecasts before ranking swaps.");
  }
  function compareTransfer(){
    const current=nextLineup();if(!current.lineup)return;
    const outId=Number($("#transfer-out").value);
    const bank=num($("#transfer-bank").value);
    const sell=num($("#transfer-sell").value);
    if(!outId||bank===null||sell===null||bank<0||sell<0){
      $("#transfer-results").innerHTML=empty("Choose a player and enter verified current bank and actual selling price.");
      return;
    }
    const outgoing=current.squad.find(p=>p.id===outId);if(!outgoing)return;
    const ownedIds=new Set(current.squad.map(p=>p.id));
    const clubCounts={};
    current.squad.filter(p=>p.id!==outId).forEach(p=>{clubCounts[p.teamId]=(clubCounts[p.teamId]||0)+1;});
    const candidates=[];
    for(const p of store.players){
      if(ownedIds.has(p.id)||p.position!==outgoing.position||p.teamId===null)continue;
      if(!matchingGw(p,planning(),true)||num(p.price)===null||p.price>bank+sell+1e-9)continue;
      if(num(p.xmins,0)<45||num(p.start,0)<.60||(clubCounts[p.teamId]||0)>=3)continue;
      const swap=current.squad.filter(q=>q.id!==outId).concat([{
        id:p.id,name:p.name,position:p.position,teamId:p.teamId,club:p.club,
        xpts:p.xpts,xmins:p.xmins,start:p.start,status:"a",gameweek:p.gameweek
      }]);
      const result=evaluate(swap,planning());if(!result)continue;
      candidates.push({player:p,delta:result.includingCaptain-current.lineup.includingCaptain,
        bank:bank+sell-p.price});
    }
    candidates.sort((a,b)=>b.delta-a.delta||num(b.player.xpts,0)-num(a.player.xpts,0));
    if(!candidates.length){
      $("#transfer-results").innerHTML=empty("No modeled candidate passed every same-GW, price, role, club and minutes filter.");
      return;
    }
    const winner=candidates[0];
    $("#transfer-results").innerHTML='<div class="result-top"><div><span class="section-overline">TOP WHAT-IF SWAP</span><br>'+
      '<strong>'+esc(outgoing.name)+' → '+esc(winner.player.name)+'</strong></div><div class="gain">'+
      (winner.delta>=0?"+":"")+winner.delta.toFixed(2)+' xPts</div></div>'+
      '<div class="table-wrap"><table><thead><tr><th>Buy</th><th>Opponent</th><th>Price</th><th>xPts</th><th>Start</th><th>Δ XI + Captain</th><th>Bank left</th></tr></thead><tbody>'+
      candidates.slice(0,25).map(c=>'<tr><td><strong>'+esc(c.player.name)+'</strong><br><small>'+esc(c.player.club)+'</small></td>'+
      '<td>'+esc(c.player.opponent)+'</td><td>'+money(c.player.price)+'</td><td><span class="score">'+points(c.player.xpts)+'</span></td>'+
      '<td>'+percent(c.player.start)+'</td><td>'+(c.delta>=0?"+":"")+c.delta.toFixed(2)+'</td><td>'+money(c.bank)+'</td></tr>').join("")+
      '</tbody></table></div><p class="fineprint">The figure compares modeled legal XIs including one captain bonus for a single GW. This does not include future form, transfer hits, double fixtures or price changes.</p>';
  }
  function renderExplorer(){
    const gwSelector=$("#player-gw");
    const weeks=Array.from(new Set((store.players||[]).map(p=>p.gameweek).filter(v=>v!==null))).sort((a,b)=>a-b);
    gwSelector.innerHTML='<option value="">All modeled fixtures</option>'+weeks.map(gw=>
      '<option value="'+gw+'"'+(gw===planning()?' selected':'')+'>GW'+gw+(gw===planning()?' · TARGET':'')+'</option>').join("");
    renderPlayerRows();
  }
  function renderPlayerRows(){
    const search=$("#player-search").value.trim().toLowerCase();
    const pos=num($("#player-position").value);
    const gw=num($("#player-gw").value);
    const sort=$("#player-sort").value;
    let rows=(store.players||[]).filter(p=>num(p.xpts)!==null&&
      (pos===null||p.position===pos)&&(gw===null||p.gameweek===gw)&&
      (!search||(p.name+" "+p.club+" "+p.opponent).toLowerCase().includes(search)));
    const sortVal=p=>sort==="value"?(num(p.xpts,0)/Math.max(.1,num(p.price,5))):num(p[sort],0);
    rows.sort((a,b)=>sortVal(b)-sortVal(a));
    $("#player-count").textContent=rows.length+" PLAYERS";
    $("#player-table tbody").innerHTML=rows.slice(0,100).map(p=>
      '<tr><td><strong>'+esc(p.name)+'</strong><br><small>'+esc(p.club)+'</small></td>'+
      '<td>'+esc(P[p.position]||"?")+'</td><td>'+esc((p.home?"vs ":"at ")+p.opponent)+'</td>'+
      '<td>GW'+esc(p.gameweek||"—")+'</td><td>'+money(p.price)+'</td>'+
      '<td><span class="score">'+points(p.xpts)+'</span></td><td>'+minutes(p.xmins)+'</td>'+
      '<td>'+percent(p.start)+'</td><td>'+(num(p.ownership)===null?"—":num(p.ownership).toFixed(1)+"%")+'</td></tr>'
    ).join("") || '<tr><td colspan="9">No players meet the selected filters.</td></tr>';
    const targetPresent=rows.some(p=>matchingGw(p,planning(),true));
    $("#player-table-note").textContent=rows.length+" matching players · top 100 displayed. "+
      (targetPresent?"Includes current future GW"+planning()+" forecasts. ":
      "No matching upcoming GW"+planning()+" projections. ")+
      "Archived fixture predictions are not forward-looking recommendations.";
  }
  function renderChips(){
    const chips=new Set(store.profile.chips||[]);
    const entries=[
      {id:"triple_captain",title:"Triple Captain",description:"Three times the chosen captain's FPL score, rather than the usual double. Best-week selection needs multi-fixture predictions and risk-aware captaincy analysis."},
      {id:"bench_boost",title:"Bench Boost",description:"All four bench players' FPL points also count. A reliable decision needs projected contributions for the full squad, including doubles and bench availability."}
    ];
    $("#chip-cards").innerHTML=entries.map(chip=>
      '<article class="chip-card"><span class="chip-state">'+(chips.has(chip.id)?"AVAILABLE":"NOT CONFIRMED AVAILABLE")+'</span>'+
      '<h2>'+esc(chip.title)+'</h2><p>'+esc(chip.description)+'</p>'+
      '<p><b>Current model:</b> hold pending six-week forecast and historical validation.</p></article>').join("");
  }
  function renderModel(){
    const m=store.model||{};
    $("#model-stats").innerHTML=[
      stat("xPts RMSE",points(m.xptsRmse),"Held-out points prediction error","◎"),
      stat("Baseline RMSE",points(m.baselineRmse),"Recent-3 match points","▤"),
      stat("Start Brier",num(m.startBrier)===null?"—":m.startBrier.toFixed(3),"Lower is better","◉"),
      stat("Held-out games",String(m.heldoutRows||"—"),"Player-match observations","▥")
    ].join("");
    const vals=[{name:"Our gradient boosted xPts",v:num(m.xptsRmse),className:""},{name:"Recent-three baseline",v:num(m.baselineRmse),className:"muted"}];
    const max=Math.max(1,...vals.map(v=>v.v||0));
    $("#model-bars").innerHTML=vals.map(v=>'<div class="bar-item"><div class="bar-title"><span>'+esc(v.name)+'</span><b>'+
      points(v.v)+'</b></div><div class="bar-track"><div class="bar-fill '+v.className+'" style="width:'+
      (v.v===null?0:Math.min(100,v.v/max*100))+'%"></div></div></div>').join("");
    $("#quality-warnings").innerHTML=(m.warnings||[]).slice(0,8).map(w=>
      '<div class="warning-item">! &nbsp;'+esc(w)+'</div>').join("") || '<p>No automated warnings in the saved report. That is not a guarantee of complete coverage.</p>';
  }
  function nav(view) {
    $$(".page").forEach(el=>el.classList.toggle("active",el.id==="view-"+view));
    $$(".nav-item").forEach(el=>el.classList.toggle("selected",el.dataset.view===view));
    $("#page-breadcrumb").textContent=view.toUpperCase().replace("-"," ");
    $("#sidebar").classList.remove("open");
    $("#mobile-menu").setAttribute("aria-expanded","false");
    window.scrollTo({top:0,behavior:"instant"});
    if(history && history.replaceState)history.replaceState(null,"","#"+view);
  }
  function render(){
    renderBase();renderOverview();renderSquad();renderTransferSetup();renderExplorer();renderChips();renderModel();
  }
  function bind(){
    $$(".nav-item").forEach(btn=>btn.addEventListener("click",()=>nav(btn.dataset.view)));
    $$("[data-jump]").forEach(btn=>btn.addEventListener("click",()=>nav(btn.dataset.jump)));
    $("#mobile-menu").addEventListener("click",()=>{
      const expanded=$("#sidebar").classList.toggle("open");
      $("#mobile-menu").setAttribute("aria-expanded",expanded?"true":"false");
    });
    $("#reload").addEventListener("click",()=>window.location.reload());
    $("#compare-transfer").addEventListener("click",compareTransfer);
    $("#transfer-out").addEventListener("change",()=>{
      const pid=Number($("#transfer-out").value);
      const item=(store.squad||[]).find(p=>p.id===pid);
      $("#transfer-sell").value="";
      $("#transfer-sell").placeholder=item&&num(item.price)!==null?
        "Price now "+money(item.price)+" (not selling price)":"Enter FPL selling value";
    });
    ["#player-search","#player-position","#player-gw","#player-sort"].forEach(selector=>{
      $(selector).addEventListener(selector==="#player-search"?"input":"change",renderPlayerRows);
    });
  }
  async function init(){
    bind();
    try{
      const response=await fetch("./data/dashboard.json",{cache:"no-store"});
      if(!response.ok)throw new Error("Cannot load data/dashboard.json (HTTP "+response.status+")");
      const json=await response.json();
      if(!json||json.schemaVersion!==1||!Array.isArray(json.squad)||!Array.isArray(json.players)||!json.profile)
        throw new Error("Saved dashboard dataset is missing or does not match expected format.");
      // Six-gameweek projections are in an optional second same-origin file.
      // If absent or incomplete, show a clear unavailable state, never fake xPts.
      try {
        const weeklyResponse=await fetch("./data/multiweek.json",{cache:"no-store"});
        if(weeklyResponse.ok) {
          const weekly=await weeklyResponse.json();
          if(Array.isArray(weekly?.weeks)&&Array.isArray(weekly?.playerWeeks))
            json.multiweek=weekly;
        }
      } catch (_) { /* A missing forecast must not break the public squad view. */ }
      store=json;
      render();
      document.dispatchEvent(new CustomEvent("fpl:data",{detail:json}));
      const hash=window.location.hash.slice(1);
      if(["overview","squad","planner","transfer","players","chips","model"].includes(hash))nav(hash);
    }catch(error){
      const warning=$("#load-error");
      warning.classList.remove("hidden");
      warning.textContent="Dashboard data unavailable: "+error.message+". Generate docs/data/dashboard.json with python export_web.py.";
      $$(".page").forEach(page=>page.classList.remove("active"));
    }
  }
  init();
})();