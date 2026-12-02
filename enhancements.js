/* FPL Command Center upgrades: fixture-aware weekly planner, saved XI/bench,
   device-only watchlist, probabilities, and honest historical chip diagnostics.
   Runs after the original dashboard dispatches fpl:data. No login or backend. */
"use strict";
(() => {
  let data=null, saved={}, newsScenarios={}, watch=new Set(), chosenWeek=null;
  let allWeek=new Map(), byId=new Map(), clubNames=new Map();
  const $=selector=>document.querySelector(selector);
  const esc=v=>String(v===null||v===undefined?"":v).replace(/&/g,"&amp;").replace(/</g,"&lt;").replace(/>/g,"&gt;").replace(/"/g,"&quot;").replace(/'/g,"&#39;");
  const n=v=>v===null||v===undefined||v===""||!Number.isFinite(Number(v))?null:Number(v);
  const pts=v=>n(v)===null?"—":n(v).toFixed(2);
  const mins=v=>n(v)===null?"—":n(v).toFixed(1);
  const pct=v=>n(v)===null?"—":Math.round(n(v)*100)+"%";
  const money=v=>n(v)===null?"—":"£"+n(v).toFixed(1)+"m";
  const POS={1:"GK",2:"DEF",3:"MID",4:"FWD"};
  const lookups={};

  function read(key,def){try{return JSON.parse(localStorage.getItem(key))??def;}catch(_){return def;}}
  function save(key,val){try{localStorage.setItem(key,JSON.stringify(val));}catch(_){}}
  const lineupKey=()=>"fpl-xi-v2-"+data.profile.teamId;
  const watchKey=()=>"fpl-watch-v2-"+data.profile.teamId;
  const newsKey=()=>"fpl-scenario-v1-"+data.profile.teamId;
  function weeks(){return data?.multiweek?.weeks||[];}
  function getWeek(id,gw){return allWeek.get(id+":"+gw)||null;}
  function weekSquad(gw){
    return (data.squad||[]).map(s=>{
      const p=byId.get(s.id)||{},w=getWeek(s.id,gw);
      const raw=n(newsScenarios[String(gw)]?.[String(s.id)]);
      const scenario=raw===null?1:Math.max(0,Math.min(1,raw));
      return {...s,club:p.club||"",week:w,scenario,
        xpts:n(w?.xpts)===null?null:Math.round(n(w.xpts)*scenario*1000)/1000,
        xmins:n(w?.xmins)===null?null:Math.round(n(w.xmins)*scenario*10)/10,
        startAny:n(w?.startAny)===null?null:n(w.startAny)*scenario,
        playAny:n(w?.playAny)===null?null:n(w.playAny)*scenario,
        fixtureCount:w?.fixtureCount??null};
    });
  }
  function complete(sq){
    return sq.length===15&&sq.every(p=>p.week&&p.xpts!==null&&p.xmins!==null&&p.playAny!==null);
  }
  function legal(ids,sq){
    if(ids.length!==11||new Set(ids).size!==11)return false;
    const roles={1:0,2:0,3:0,4:0},by=new Map(sq.map(p=>[p.id,p]));
    for(const id of ids){const p=by.get(id);if(!p)return false;roles[p.position]++;}
    return roles[1]===1&&roles[2]>=3&&roles[2]<=5&&roles[3]>=2&&roles[3]<=5&&roles[4]>=1&&roles[4]<=3;
  }
  function optimized(sq){
    if(!complete(sq))return null;
    let best=-Infinity,win=null;
    // Exact legal XI enumeration; 15 choose 11 = 1,365 possibilities.
    for(let mask=0;mask<(1<<15);mask++){
      const xi=[];let score=0;
      for(let i=0;i<15;i++)if(mask&(1<<i)){xi.push(sq[i]);score+=sq[i].xpts;}
      if(xi.length!==11||!legal(xi.map(p=>p.id),sq))continue;
      if(score>best){best=score;win=xi;}
    }
    if(!win)return null;
    const ranked=win.slice().sort((a,b)=>b.xpts-a.xpts);
    const captain=ranked.find(p=>(p.startAny||0)>=.7)||ranked[0];
    return {ids:win.map(p=>p.id),captainId:captain.id};
  }
  function userChoice(gw,sq){
    const prior=saved[String(gw)];
    if(prior&&Array.isArray(prior.ids)&&legal(prior.ids,sq)){
      return {ids:prior.ids.slice(),captainId:prior.ids.includes(prior.captainId)?prior.captainId:prior.ids[0]};
    }
    const legacy=sq.filter(p=>p.lockedPick<=11).sort((a,b)=>a.lockedPick-b.lockedPick).map(p=>p.id);
    const captain=sq.find(p=>p.wasCaptain&&legacy.includes(p.id));
    if(legal(legacy,sq))return {ids:legacy,captainId:captain?captain.id:legacy[0]};
    return optimized(sq)||{ids:[],captainId:null};
  }
  function calc(gw){
    const sq=weekSquad(gw),selection=userChoice(gw,sq);
    const selected=new Set(selection.ids);
    const xi=sq.filter(p=>selected.has(p.id)),bench=sq.filter(p=>!selected.has(p.id));
    const captain=xi.find(p=>p.id===selection.captainId)||xi[0]||null;
    const covered=complete(sq)&&legal(selection.ids,sq);
    return {gw,sq,xi,bench,captain,selection,covered,
      xiPoints:covered?xi.reduce((a,p)=>a+p.xpts,0):null,
      benchPoints:covered?bench.reduce((a,p)=>a+p.xpts,0):null,
      squadPoints:covered?sq.reduce((a,p)=>a+p.xpts,0):null,
      captainPoints:covered?captain.xpts:null,
      total:covered?xi.reduce((a,p)=>a+p.xpts,0)+captain.xpts:null};
  }
  function update(gw,cfg){
    saved[String(gw)]={ids:cfg.ids.slice(),captainId:cfg.captainId};
    save(lineupKey(),saved);renderAll();
  }
  function layoutRow(p){
    const fixtures=p.fixtureCount===null?"Unknown":p.fixtureCount===0?"Blank":p.fixtureCount===1?"1 fixture":p.fixtureCount+" fixtures";
    const flag=p.status==="a"?'<span class="status-flag status-ok">Available</span>':
      '<span class="status-flag">'+esc(p.status||"Unknown")+' · check</span>';
    return '<tr><td><strong>'+esc(p.name)+'</strong><br><small>'+esc(p.club)+'</small></td>'+
      '<td>'+esc(POS[p.position]||"?")+'</td><td>'+fixtures+'</td>'+
      '<td><span class="score">'+pts(p.xpts)+'</span></td><td>'+mins(p.xmins)+'</td>'+
      '<td>'+pct(p.playAny)+'</td><td>'+flag+'</td><td><select class="news-select"'+
      ' data-late-scenario="'+p.id+'" aria-label="Availability scenario for '+esc(p.name)+'">'+
      [[1,"Model"],[.75,"75% of model"],[.5,"50% of model"],[0,"Out"]].map(([x,label])=>'<option value="'+x+'"'+
      (p.scenario===x?' selected':'')+'>'+label+'</option>').join("")+
      '</select></td></tr>';
  }
  function renderSquad(){
    if(!data)return;
    const list=weeks(),view=calc(chosenWeek);
    const chooser=$("#squad-week");
    chooser.innerHTML=(list.length?list:[data.profile.planningGameweek]).map(g=>
      '<option value="'+g+'"'+(g===chosenWeek?' selected':'')+'>GW'+g+'</option>').join("");
    $("#squad-table tbody").innerHTML=view.xi.slice().sort((a,b)=>a.position-b.position).map(layoutRow).join("")||
      '<tr><td colspan="8">No valid starting XI loaded.</td></tr>';
    $("#bench-table tbody").innerHTML=view.bench.slice().sort((a,b)=>(a.position===1?-1:b.position===1?1:a.position-b.position)).map(layoutRow).join("")||
      '<tr><td colspan="8">No bench selection loaded.</td></tr>';
    const asOptions=players=>players.map(p=>'<option value="'+p.id+'">'+esc(p.name)+' ('+POS[p.position]+')</option>').join("");
    $("#swap-starter").innerHTML=asOptions(view.xi);
    $("#swap-bench").innerHTML=asOptions(view.bench);
    $("#squad-captain").innerHTML=asOptions(view.xi);
    $("#squad-captain").value=String(view.selection.captainId||"");
    $("#squad-totals").innerHTML=[
      ["Your XI + captain",view.total],
      ["XI before captain",view.xiPoints],
      ["Bench (4)",view.benchPoints],
      ["All 15",view.squadPoints],
    ].map(([name,val])=>'<div class="lineup-kpi"><small>'+esc(name)+' · xPts</small><strong>'+pts(val)+'</strong></div>').join("");
    $("#bench-warning").textContent=view.covered?
      "Projected bench points "+pts(view.benchPoints)+". Bench Boost could add this raw amount before normal autosubs; not a guaranteed chip gain. Six-week forecasts are heuristic.":
      "GW"+chosenWeek+" does not have a full projected 15-player weekly forecast. You can edit the lineup, but totals are unavailable.";
    $("#squad-source").textContent="LOCKED SOURCE GW"+(data.profile.publicSquadGameweek||"?");
    $("#squad-notice").className="notice";
    $("#squad-notice").textContent="Publicly locked GW"+(data.profile.publicSquadGameweek||"?")+
      " picks (not your live draft). You can model late team news with 75%, 50% or Out scenarios. These percentages multiply the existing player forecast; they are NOT verified injury updates. All edits stay in this browser.";
  }
  function renderPitch(view){
    if(!view.covered)return;
    $("#pitch-heading").textContent="Your GW"+view.gw+" starting XI";
    $("#pitch-gw").textContent="GW"+view.gw+" · YOUR XI";
    $("#pitch-caption").textContent="Captain included in total · unvalidated 6-week model";
    const byRole=[4,3,2,1].map(pos=>view.xi.filter(p=>p.position===pos));
    $("#pitch-container").innerHTML='<div class="pitch-rows">'+byRole.map(group=>
      '<div class="pitch-row">'+group.map(p=>
      '<div class="pitch-player"><div class="topline">'+(p.id===view.captain.id?"CAPTAIN":POS[p.position])+'</div>'+
      '<strong title="'+esc(p.name)+'">'+esc(p.name)+'</strong>'+
      '<div class="player-score">'+pts(p.xpts)+' xPts</div>'+
      (p.status!=="a"||p.startAny<.7?'<div class="player-risk">⚠ Availability / minutes</div>':"")+
      '</div>').join("")+'</div>').join("")+'</div>';
    const vice=view.xi.filter(p=>p.id!==view.captain.id).sort((a,b)=>b.xpts-a.xpts)[0];
    const renderCap=(p,label)=>'<div class="captain-card"><div><span class="cap-caption">'+label+'</span>'+
      '<strong>'+esc(p.name)+'</strong><small>Chance of starting at least once: '+pct(p.startAny)+'</small></div>'+
      '<div class="cap-point">'+pts(p.xpts)+'<span>xPts</span></div></div>';
    $("#captain-cards").innerHTML=renderCap(view.captain,"YOUR CHOSEN CAPTAIN")+
      (vice?renderCap(vice,"MODEL VICE OPTION"):"")+
      '<div class="fineprint">Your XI + captain: '+pts(view.total)+' xPts. The vice candidate is illustrative; no real FPL selection is changed.</div>';
    $("#bench-list").innerHTML=view.bench.map(p=>'<div class="bench-row"><div><b>'+esc(p.name)+'</b>'+
      '<br><small>'+POS[p.position]+' · '+(p.fixtureCount||0)+' fixture(s)</small></div>'+
      '<span class="bench-score">'+pts(p.xpts)+' xPts</span></div>').join("");
  }
  function renderStrip(){
    const list=weeks();
    if(!list.length){$("#overview-week-strip").innerHTML='<div class="empty-box">Six-week predictions have not been exported yet.</div>';return;}
    $("#overview-week-strip").innerHTML=list.map(gw=>{
      const view=calc(gw),doubles=view.sq.filter(p=>p.fixtureCount>1).length,blanks=view.sq.filter(p=>p.fixtureCount===0).length;
      return '<div class="week-tile"><b>GW'+gw+'</b><div class="week-score">'+pts(view.total)+'</div>'+
        '<small>Your XI + captain xPts</small><br><small>'+doubles+' doubles · '+blanks+' blanks</small></div>';
    }).join("");
  }
  function renderOverview(){
    const current=calc(data.profile.planningGameweek);
    if(current.covered){
      renderPitch(current);
      const banner=$("#planning-banner");
      banner.className="notice good";
      banner.innerHTML="<strong>Six-week planner ready:</strong> all 15 players have projected fixture points for GW"+
        current.gw+". These are opponent-adjusted scenarios based on our independently tested next-fixture model, not independently backtested six-week predictions.";
    }
    renderStrip();
  }
  function renderPlanner(){
    const list=weeks();
    if(!list.length){
      $("#planner-chart").innerHTML='<div class="empty-box">Six-week projections not loaded. Refresh the prediction engine.</div>';
      $("#planner-table tbody").innerHTML='<tr><td colspan="7">Future data not yet available.</td></tr>';
      $("#planner-stats").innerHTML="";
      return;
    }
    const model=new Map((data.multiweek.lineups||[]).map(row=>[row.gw,row]));
    let sum=0,modelSum=0,finished=0;
    const samples=list.map(gw=>{
      const view=calc(gw),m=model.get(gw);
      if(view.covered){sum+=view.total;finished++;}
      if(m?.optimized?.expectedTotalWithCaptain!==undefined)modelSum+=n(m.optimized.expectedTotalWithCaptain)||0;
      return {gw,view,m};
    });
    $("#planner-stats").innerHTML=[
      ["YOUR SIX-WEEK xPts",finished===list.length?sum.toFixed(1):"—","Captain doubled · your selections"],
      ["MODEL SIX-WEEK xPts",finished===list.length?modelSum.toFixed(1):"—","Re-optimize 11 players every GW"],
      ["FORECAST COVERAGE",finished+"/"+list.length,"15-player gameweek projections"],
      ["METHOD","HEURISTIC","Not a validated 6-week model"],
    ].map(([title,value,detail])=>'<article class="stat-card"><div class="stat-label">'+title+
      '</div><div class="stat-value">'+value+'</div><div class="stat-hint">'+detail+'</div></article>').join("");
    const highest=Math.max(1,...samples.map(x=>x.view.total||0));
    $("#planner-chart").innerHTML=samples.map(({gw,view})=>'<div class="forecast-column">'+
      '<span>'+pts(view.total)+'</span><div class="bar-shell"><div class="bar-actual" style="height:'+
      Math.round((view.total||0)/highest*125)+'px"></div></div><small>GW'+gw+'</small></div>').join("");
    $("#planner-table tbody").innerHTML=samples.map(({gw,view,m})=>{
      const nD=view.sq.filter(p=>p.fixtureCount>1).length,nB=view.sq.filter(p=>p.fixtureCount===0).length;
      const opt=m?.optimized?.expectedTotalWithCaptain;
      return '<tr><td><strong>GW'+gw+'</strong></td><td><span class="score">'+pts(view.total)+'</span></td>'+
        '<td>'+pts(opt)+'</td><td>'+pts(view.squadPoints)+'</td><td>'+pts(view.benchPoints)+'</td>'+
        '<td>'+nD+' DGW · '+nB+' blanks</td><td><small>TC +'+pts(view.captainPoints)+
        ' / BB +'+pts(view.benchPoints)+'</small></td></tr>';
    }).join("");
    $("#planner-fixtures").innerHTML=samples.map(({gw,view})=>{
      const ready=view.sq.filter(p=>p.fixtureCount>0).length,df=view.sq.filter(p=>p.fixtureCount>1).length;
      return '<div class="mini-item"><b>GW'+gw+' · '+ready+'/15 with fixtures</b>'+
        '<span>'+df+' players with doubles · '+(15-ready)+' blanks</span></div>';
    }).join("");
    $("#planner-caveat").innerHTML='<strong>Exploratory six-week estimates:</strong> Official fixtures '+
      '(including blanks and doubles) are used, but the longer-range xPts rely on a frozen next-fixture '+
      'model and capped heuristic opponent adjustments. These week-by-week values are not backtested or calibrated.';
  }
  function renderChips(){
    const chips=new Set(data.profile.chips||[]);
    $("#chip-cards").innerHTML=[
      {name:"Triple Captain",key:"triple_captain",description:"An additional copy of your captain’s points beyond the standard doubled score."},
      {name:"Bench Boost",key:"bench_boost",description:"All four bench player scores count, instead of the normal starting XI plus automatic substitutions."},
    ].map(x=>'<article class="chip-card"><span class="chip-state">'+(chips.has(x.key)?"AVAILABLE":"UNCONFIRMED")+
      '</span><h2>'+x.name+'</h2><p>'+x.description+'</p><p><b>Forecast status:</b> exploratory six-week comparison; no evidence-backed chip timing recommendation yet.</p></article>').join("");
    if(!weeks().length){
      $("#chip-weekly").innerHTML='<div class="empty-box">Six-week fixture data is not yet available.</div>';
    }else{
      $("#chip-weekly").innerHTML='<div class="table-wrap"><table><thead><tr><th>Week</th><th>Captain</th>'+
        '<th>TC extra xPts</th><th>BB bench xPts</th><th>Expected bench appearances</th><th>Bench ≥80% appearance</th></tr></thead><tbody>'+
        weeks().map(gw=>{
          const view=calc(gw);
          const plays=view.bench.reduce((s,p)=>s+(p.playAny||0),0);
          const reliable=view.bench.filter(p=>(p.playAny||0)>=.8).length;
          return '<tr><td>GW'+gw+'</td><td>'+esc(view.captain?.name||"—")+'</td>'+
            '<td>'+pts(view.captainPoints)+'</td><td>'+pts(view.benchPoints)+'</td>'+
            '<td>'+(view.covered?plays.toFixed(2):"—")+' / 4</td><td>'+reliable+'/4</td></tr>';
        }).join("")+'</tbody></table></div>'+
        '<p class="fineprint">TC uplift is one extra captain score; BB is raw bench points, not necessarily an incremental gain over ordinary automatic substitutions. These are not validated six-week chip recommendations. FPL’s first-half chips expire at the GW19 deadline—verify dates in the official game.</p>';
    }
    const hist=data.multiweek?.historical||{};
    const hw=hist.weeks||[];
    const bestBy=(forecast,actual)=>{
      if(!hw.length)return "";
      const pick=hw.slice().sort((a,b)=>n(b[forecast])-n(a[forecast]))[0];
      const oracle=hw.slice().sort((a,b)=>n(b[actual])-n(a[actual]))[0];
      const regret=Math.max(0,n(oracle[actual])-n(pick[actual]));
      return '<div class="mini-item"><b>Predicted best: GW'+pick.gw+
        '</b><span>Realized '+pts(pick[actual])+' points · hindsight maximum '+pts(oracle[actual])+
        ' in GW'+oracle.gw+' · hindsight gap '+pts(regret)+' points</span></div>';
    };
    const timingCards=hw.length?
      '<div class="mini-summary">'+
      '<div class="mini-item"><b>'+hw.length+' fully observed GWs</b>'+
      '<span>Too small for reliable chip-timing conclusions</span></div>'+
      bestBy("captainExtraExpected","captainExtraActualBeforeVice")+
      bestBy("benchRawExpected","benchRawActual")+'</div>':"";
    $("#chip-backtest").innerHTML=timingCards+(hw.length?
      '<div class="table-wrap"><table><thead><tr><th>Past GW</th><th>Captain forecast</th><th>Captain actual</th>'+
      '<th>Bench forecast</th><th>Bench actual</th></tr></thead><tbody>'+
      hw.map(w=>'<tr><td>GW'+w.gw+'</td><td>'+pts(w.captainExtraExpected)+'</td>'+
        '<td>'+pts(w.captainExtraActualBeforeVice)+'</td><td>'+pts(w.benchRawExpected)+'</td>'+
        '<td>'+pts(w.benchRawActual)+'</td></tr>').join("")+'</tbody></table></div>'+
      '<p class="fineprint">This is an observed-week timing diagnostic, NOT proof the model selects good future chip weeks: the holdout has only '+hw.length+' complete weeks. The comparison assumes you could select a chip week after seeing those forecasts. Captain values exclude vice fallback; bench values are raw points before auto-subs. Six-week chip timing itself has NOT been independently backtested.</p>':
      '<div class="empty-box">No complete historical 15-player chip observations are available in the model holdout. No measured chip-performance claim is made.</div>');
  }
  function renderTransfers(){
    const gw=data.profile.planningGameweek;
    const ready=calc(gw).covered;
    $("#compare-transfer").disabled=!ready;
    $("#transfer-notice").className="notice"+(ready?" good":" warn");
    $("#transfer-notice").textContent=ready?
      "GW"+gw+" one-transfer simulations are ready, using heuristic future-week points. Enter your actual current bank and FPL selling value; no live transfer is made.":
      "GW"+gw+" transfer simulation is unavailable until all 15 squad players have comparable GW forecasts.";
    if(!ready)$("#transfer-results").innerHTML='<div class="empty-box">Full GW'+gw+' forecast coverage is required.</div>';
  }
  function compareTransfers(){
    const gw=data.profile.planningGameweek,initial=calc(gw);
    const outgoing=initial.sq.find(p=>p.id===Number($("#transfer-out").value));
    const bank=n($("#transfer-bank").value),sell=n($("#transfer-sell").value);
    if(!initial.covered||!outgoing||bank===null||sell===null||bank<0||sell<0){
      $("#transfer-results").innerHTML='<div class="empty-box">Select a player, enter current bank and verify their actual FPL selling value.</div>';
      return;
    }
    const owned=new Set(initial.sq.map(p=>p.id));
    const clubs={};
    initial.sq.filter(p=>p.id!==outgoing.id).forEach(p=>clubs[p.teamId]=(clubs[p.teamId]||0)+1);
    const options=[];
    for(const p of data.players){
      const w=getWeek(p.id,gw);
      if(!w||n(w.xpts)===null||w.fixtureCount===0||n(w.xmins)<45||n(w.startAny)<.60)continue;
      if(p.position!==outgoing.position||owned.has(p.id)||n(p.price)===null||p.price>bank+sell+1e-6)continue;
      if((clubs[p.teamId]||0)>=3)continue;
      const altered=initial.sq.filter(v=>v.id!==outgoing.id).concat([{
        ...p,week:w,xpts:w.xpts,xmins:w.xmins,playAny:w.playAny,startAny:w.startAny
      }]);
      const best=optimized(altered);if(!best)continue;
      const xi=altered.filter(v=>best.ids.includes(v.id));
      const cap=xi.find(v=>v.id===best.captainId);
      const ptsOut=xi.reduce((s,v)=>s+v.xpts,0)+cap.xpts;
      const orig=optimized(initial.sq);
      const origXi=initial.sq.filter(v=>orig.ids.includes(v.id));
      const origCap=origXi.find(v=>v.id===orig.captainId);
      const origPts=origXi.reduce((s,v)=>s+v.xpts,0)+origCap.xpts;
      options.push({p,xpts:w.xpts,prob:w.startAny,delta:ptsOut-origPts,left:bank+sell-p.price});
    }
    options.sort((a,b)=>b.delta-a.delta);
    $("#transfer-results").innerHTML=options.length?
      '<div class="result-top"><div><div class="section-overline">TOP SIMULATED SWAP</div>'+
      '<strong>'+esc(outgoing.name)+' → '+esc(options[0].p.name)+'</strong></div>'+
      '<div class="gain">'+(options[0].delta>=0?"+":"")+options[0].delta.toFixed(2)+' xPts</div></div>'+
      '<div class="table-wrap"><table><thead><tr><th>Buy</th><th>Price</th><th>GW xPts</th><th>Start any fixture</th>'+
      '<th>Optimized XI + captain change</th><th>Bank left</th></tr></thead><tbody>'+
      options.slice(0,25).map(x=>'<tr><td>'+esc(x.p.name)+'</td><td>'+money(x.p.price)+'</td>'+
      '<td>'+pts(x.xpts)+'</td><td>'+pct(x.prob)+'</td>'+
      '<td>'+(x.delta>=0?"+":"")+x.delta.toFixed(2)+'</td><td>'+money(x.left)+'</td></tr>').join("")+
      '</tbody></table></div><p class="fineprint">Comparison is for one GW using heuristic anchors, excluding future transfers, auto-subs, price changes and unverified injury news.</p>':
      '<div class="empty-box">No candidates pass the role, price, club and forecast checks.</div>';
  }
  function scoutRows(){
    const gw=Number($("#player-gw").value)||data.profile.planningGameweek;
    const search=$("#player-search").value.trim().toLowerCase();
    const position=Number($("#player-position").value)||null;
    const sort=$("#player-sort").value;
    let rows=[];
    for(const p of data.players){
      const w=getWeek(p.id,gw);
      if(!w||n(w.xpts)===null)continue;
      if(position&&p.position!==position)continue;
      if(search&&!(p.name+" "+p.club+" "+p.opponent).toLowerCase().includes(search))continue;
      rows.push({p,w});
    }
    const value=x=>sort==="value"?x.w.xpts/Math.max(.1,x.p.price||5):
      sort==="xmins"?x.w.xmins:sort==="start"?x.w.startAny:x.w.xpts;
    rows.sort((a,b)=>value(b)-value(a));
    $("#player-count").textContent=rows.length+" PLAYERS";
    $("#player-table tbody").innerHTML=rows.slice(0,100).map(({p,w})=>
      '<tr><td><button class="watch-star'+(watch.has(p.id)?" saved":"")+
      '" data-watch="'+p.id+'" aria-label="'+(watch.has(p.id)?"Remove ":"Add ")+esc(p.name)+'">'+
      (watch.has(p.id)?"★":"☆")+'</button></td>'+
      '<td><strong>'+esc(p.name)+'</strong><br><small>'+esc(p.club)+'</small></td>'+
      '<td>'+esc(POS[p.position]||"?")+'</td>'+
      '<td>'+esc(w.fixtureCount===0?"Blank":w.fixtureCount===1?"1 fixture":w.fixtureCount+" fixtures")+'</td>'+
      '<td>GW'+gw+'</td><td>'+money(p.price)+'</td>'+
      '<td><span class="score">'+pts(w.xpts)+'</span></td><td>'+mins(w.xmins)+'</td>'+
      '<td>'+pct(w.startAny)+'</td><td>'+(n(p.ownership)===null?"—":p.ownership.toFixed(1)+"%")+'</td></tr>').join("")||
      '<tr><td colspan="10">No player forecasts match these filters for GW'+gw+'.</td></tr>';
    $("#player-table-note").textContent="Top 100 of "+rows.length+" players for GW"+gw+
      ". Official fixture counts, heuristic longer-range xPts. Star a player to keep them on your watchlist.";
    renderWatchlist();
  }
  function renderWatchlist(){
    const gw=Number($("#player-gw").value)||data.profile.planningGameweek;
    const selected=[...watch].map(id=>byId.get(id)).filter(Boolean);
    $("#watchlist-count").textContent=selected.length;
    $("#saved-watchlist").innerHTML=selected.length?
      '<div class="watchlist-grid">'+selected.map(p=>{
        const w=getWeek(p.id,gw);
        return '<article class="watchlist-item"><div class="section-overline">'+esc(POS[p.position]||"?")+' · '+
          esc(p.club)+'</div><h3>'+esc(p.name)+'</h3><p>GW'+gw+' xPts: <span class="score">'+
          pts(w?.xpts)+'</span></p><p>Chance of appearance: '+pct(w?.playAny)+'</p>'+
          '<button class="secondary-button" data-unwatch="'+p.id+'">Remove</button></article>';
      }).join("")+'</div>':
      '<div class="empty-box">Your watchlist is empty. Click ☆ beside any player in the explorer.</div>';
  }
  function toggleWatch(id){
    if(watch.has(id))watch.delete(id);else watch.add(id);
    save(watchKey(),[...watch]);scoutRows();
  }
  function renderAll(){
    if(!data)return;
    renderSquad();renderPlanner();renderOverview();renderChips();renderTransfers();scoutRows();
  }
  function attach(){
    $("#squad-week").addEventListener("change",e=>{chosenWeek=Number(e.target.value);renderSquad();});
    for(const tableId of ["#squad-table","#bench-table"]){
      $(tableId).addEventListener("change",event=>{
        const select=event.target.closest("[data-late-scenario]");
        if(!select)return;
        const id=Number(select.dataset.lateScenario);
        const multiplier=Number(select.value);
        const gw=String(chosenWeek);
        if(!newsScenarios[gw])newsScenarios[gw]={};
        if(multiplier===1)delete newsScenarios[gw][String(id)];
        else newsScenarios[gw][String(id)]=multiplier;
        save(newsKey(),newsScenarios);
        renderAll();
      });
    }
    $("#squad-swap").addEventListener("click",()=>{
      const current=calc(chosenWeek);
      const a=Number($("#swap-starter").value),b=Number($("#swap-bench").value);
      const next=current.selection.ids.map(id=>id===a?b:id);
      if(!legal(next,current.sq)){
        $("#bench-warning").textContent="Invalid FPL formation: 1 GK, 3–5 DEF, 2–5 MID and 1–3 FWD required.";return;
      }
      update(chosenWeek,{ids:next,captainId:current.selection.captainId===a?b:current.selection.captainId});
    });
    $("#squad-captain").addEventListener("change",()=>{
      const current=calc(chosenWeek),id=Number($("#squad-captain").value);
      if(current.selection.ids.includes(id))update(chosenWeek,{ids:current.selection.ids,captainId:id});
    });
    $("#squad-use-optimized").addEventListener("click",()=>{
      const squad=weekSquad(chosenWeek),selected=optimized(squad);
      if(!selected){$("#bench-warning").textContent="A full player forecast is needed to optimize this gameweek.";return;}
      update(chosenWeek,selected);
    });
    $("#squad-use-locked").addEventListener("click",()=>{
      const sq=weekSquad(chosenWeek),ids=sq.filter(p=>p.lockedPick<=11).map(p=>p.id);
      const cap=sq.find(p=>p.wasCaptain);
      if(!legal(ids,sq)){return;}
      update(chosenWeek,{ids,captainId:cap&&ids.includes(cap.id)?cap.id:ids[0]});
    });
    $("#squad-reset").addEventListener("click",()=>{
      delete saved[String(chosenWeek)];save(lineupKey(),saved);renderAll();
    });
    $("#player-table").addEventListener("click",event=>{
      const button=event.target.closest("[data-watch]");
      if(button)toggleWatch(Number(button.dataset.watch));
    });
    $("#saved-watchlist").addEventListener("click",event=>{
      const button=event.target.closest("[data-unwatch]");
      if(button)toggleWatch(Number(button.dataset.unwatch));
    });
    $("#watchlist-clear").addEventListener("click",()=>{
      watch.clear();save(watchKey(),[]);scoutRows();
    });
    // Original explorer handlers are on target/bubble; replace their GW13
    // next-fixture renderer using a capture listener for the weekly UI.
    document.addEventListener("input",event=>{
      if(event.target.matches("#player-search")){
        event.stopPropagation();scoutRows();
      }
    },true);
    document.addEventListener("change",event=>{
      if(event.target.matches("#player-position,#player-gw,#player-sort")){
        event.stopPropagation();scoutRows();
      }
    },true);
    // Capture the transfer comparison before the original next-fixture
    // version, which cannot compare future GW14 data.
    document.addEventListener("click",event=>{
      if(event.target.closest("#compare-transfer")){
        event.preventDefault();event.stopPropagation();compareTransfers();
      }
    },true);
  }
  document.addEventListener("fpl:data",event=>{
    data=event.detail;if(!data?.profile)return;
    byId=new Map((data.players||[]).map(p=>[p.id,p]));
    clubNames=new Map((data.players||[]).filter(p=>p.teamId!==null).map(p=>[p.teamId,p.club]));
    allWeek=new Map((data.multiweek?.playerWeeks||[]).map(r=>[r.id+":"+r.gw,r]));
    saved=read(lineupKey(),{});
    watch=new Set(read(watchKey(),[]).map(Number));
    newsScenarios=read(newsKey(),{});
    chosenWeek=weeks()[0]||data.profile.planningGameweek;
    if(weeks().length){
      $("#player-gw").innerHTML=weeks().map(g=>
        '<option value="'+g+'"'+(g===data.profile.planningGameweek?" selected":"")+
        '>GW'+g+'</option>').join("");
    }
    attach();renderAll();
  });
})();