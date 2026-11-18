/* activities_v2 — same activities page, with three sacks-recorder fixes:
   leaving a heat stops the upload timer and the lap watcher and drops the audio pieces;
   a lap counted from voice is not also marked as a hand tap;
   playback skips only numbers said while the audio was actually playing.
   The Flow-HE transcription path and the tokens in this file are unchanged. */
/* SilenceChunker — copied from chunker.js (flow-he port, sacks settings). */
// פורט ל-JS של chunker.py מ-zolo-lab/flow-he (מצב "הקלטה רציפה", cut_at="start")
class SilenceChunker {
  constructor({ sr = 16000, minS = 10, maxS = 20, silenceS = 1.5, frameS = 0.03,
                absTh = 0.004, relTh = 0.25, padS = 0.4, smooth = 5 } = {}) {
    Object.assign(this, { sr, absTh, relTh, smooth });
    this.frame = Math.round(frameS * sr);
    this.minN = Math.round(minS * sr); this.maxN = Math.round(maxS * sr);
    this.silFrames = Math.max(1, Math.floor(silenceS / frameS));
    this.padFrames = Math.max(0, Math.floor(padS / frameS));
    this.buf = new Float32Array(0); this.speech = 0; this.pos = 0;
  }
  rms(x) { const n = Math.floor(x.length / this.frame), r = new Float64Array(n);
    for (let i = 0; i < n; i++) { let s = 0; for (let j = i * this.frame; j < (i + 1) * this.frame; j++) s += x[j] * x[j]; r[i] = Math.sqrt(s / this.frame); }
    return r; }
  th() { return Math.max(this.absTh, this.relTh * this.speech); }
  feed(x) {                      // x: Float32Array במונו 16kHz; מחזיר [{start, audio}] מוכנים לתמלול
    const b = new Float32Array(this.buf.length + x.length); b.set(this.buf); b.set(x, this.buf.length); this.buf = b;
    const t = this.th(), loud = Array.from(this.rms(x)).filter(v => v > t);
    if (loud.length) { const m = loud.reduce((a, c) => a + c, 0) / loud.length; this.speech = this.speech ? 0.9 * this.speech + 0.1 * m : m; }
    const out = []; let cut;
    while ((cut = this.findCut()) != null) {
      out.push({ start: this.pos / this.sr, audio: this.buf.slice(0, cut) });
      this.buf = this.buf.slice(cut); this.pos += cut;
    }
    return out;
  }
  findCut() {
    if (this.buf.length < this.minN) return null;
    const rms = this.rms(this.buf), k = this.smooth; let q = rms;
    if (k > 1 && rms.length >= k) {               // חציון נע (~150ms): נשימה לא שוברת שקט
      const lo = Math.floor(k / 2); q = new Float64Array(rms.length);
      for (let i = 0; i < rms.length; i++) { const w = [];
        for (let j = i - lo; j < i - lo + k; j++) w.push(rms[Math.min(rms.length - 1, Math.max(0, j))]);
        w.sort((a, c) => a - c); q[i] = w[Math.floor(k / 2)]; }
    }
    let th = this.th();
    if (k > 1 && q.length >= 20) {                 // סף לפי רעש הרקע (אחוזון 15), עם תקרה
      const tail = Array.from(q.slice(-333)).sort((a, c) => a - c);
      const nf = tail[Math.floor(0.15 * (tail.length - 1))];
      th = Math.max(th, Math.min(2.5 * nf, 0.012, this.speech ? 0.6 * this.speech : 0.012));
    }
    const startF = Math.floor(this.minN / this.frame); let run = 0;
    for (let i = startF; i < q.length; i++) {
      run = q[i] < th ? run + 1 : 0;
      if (run >= this.silFrames) return (i - run + 1 + this.padFrames) * this.frame; // חותכים בתחילת השקט
    }
    if (this.buf.length >= this.maxN) {            // אין שקט: חותכים בנקודה השקטה ביותר בשנייה האחרונה
      const lo = Math.max(startF, Math.floor((this.maxN - this.sr) / this.frame)), hi = Math.floor(this.maxN / this.frame);
      let best = lo; for (let i = lo; i < hi; i++) if (rms[i] < rms[best]) best = i;
      return best * this.frame;
    }
    return null;
  }
  flush() { const r = { start: this.pos / this.sr, audio: this.buf }; this.pos += this.buf.length; this.buf = new Float32Array(0); return r; }
}
function isSilent(x, sr = 16000, minSpeechS = 0.2) {   // קטע בלי דיבור — לא שולחים לשרת
  const f = Math.round(0.03 * sr), n = Math.floor(x.length / f); if (!n) return true;
  const r = []; for (let i = 0; i < n; i++) { let s = 0; for (let j = i * f; j < (i + 1) * f; j++) s += x[j] * x[j]; r.push(Math.sqrt(s / f)); }
  const srt = [...r].sort((a, c) => a - c), floor = srt[Math.floor(0.10 * (n - 1))];
  const th = Math.max(0.004, Math.min(3 * floor, 0.008));
  return r.filter(v => v > th).length * 0.03 < minSpeechS;
}
if (typeof module !== 'undefined') module.exports = { SilenceChunker, isSilent };

var GIBUSH_API_TOKEN = "jfhf3fUVRKuAlHoRqkgcAcv0me3q31Ii0LFawlUa3bQ";
var initialElement = null;
var currentGame = null;
var currentTeamNumber = "{loggedInUser.צוות שטח}";
var currentTeamID = null;
var assesseeNumbers = [];
var raceAssesseesOrder = null;
var stretcherBracketResults = null;
var firstPlaceBracketResults = null;
var jerrycanResultsBracketResults = null;
var activityNumberMap = {};
var numberToIdMap = {};
var engToHeb = {
    "sprints": "ספרינטים", "crawls": "זחילות", "sociometric_stretcher": "אלונקה סוציומטרית", 
    "holes": "חפירת בור", "sacks": "שקים", "stretcher": "מסע אלונקה",
    "odt": "ODT", "rescue": "הצלת יישוב", "gaza": "כניסה לעזה", "lectures": "הרצאות",
    "tasks": "משימות"
}

if (!currentTeamNumber) {
    alert("למשתמש המחובר לא מוגדר צוות שטח.");
} else {
TB.render("component_26", async function (data) {
    if(!initialSetup()){
        return;
    }
    
    processAssesseeTableData(data);
    
    if (currentGame === null) {
        showLoading();
        
        await syncActivityNumbers(); 
        
        hideLoading();
        displayMenu();
    }

    activityNumberMap = JSON.parse(localStorage.getItem("gameState") || "{}");
    const activityNumbers = activityNumberMap[currentGame] || [];
    const highestNumber = activityNumbers.length > 0 ? Math.max(...activityNumbers.map(Number)) : 0;
    const nextActivityNumber = highestNumber + 1;
    switch (currentGame){
        case "sprints":
            sprintsOrCrawls("sprints", nextActivityNumber);
            break;
        case "crawls":
            sprintsOrCrawls("crawls", nextActivityNumber);
            break;
        case "sacks":
            await sacks(nextActivityNumber);
            break;
        case "holes":
            await holes();
            break;
        case "odt":
        case "rescue":
        case "gaza":
        case "lectures":
            await openFieldTask(currentGame);
            break;
        case "sociometric_stretcher":
            sociometricStretcher(nextActivityNumber);
            break;
        case "stretcher":
            stretcher(nextActivityNumber);
            break;
    }
});
}

async function syncActivityNumbers() {
    const localState = JSON.parse(localStorage.getItem("gameState") || "{}");
    console.log("in syncActivityNumbers, localState:", localState);
    activityNumberMap = localState;

    try {
        const response = await fetch("https://misc-ten.vercel.app/get_game_state_for_team", {
            method: "POST",
            headers: {
                "Content-Type": "application/json",
                "Authorization": "Bearer " + GIBUSH_API_TOKEN
            },
            body: JSON.stringify({
                team_number: currentTeamNumber
            })
        });

        if (!response.ok) {
            console.error("Failed to fetch game state:", response.statusText);
            return;
        }

        const data = await response.json();
        console.log("in syncActivityNumbers, fetched from server and updating to:", data);

        if (Object.keys(data).length === 0) {
            console.log("No game state data for team:", currentTeamNumber);
        }

        activityNumberMap = data;
        localStorage.setItem("gameState", JSON.stringify(activityNumberMap));
    } catch (error) {
        console.error("Error fetching game state:", error);
    }
} 

function processAssesseeTableData(payload) {
    const rows = payload?.records || [];

    numberToIdMap = {};
    currentTeamID = null;

    rows.forEach(row => {
        const number = row.field_61;
        const id = row.id;
        if (number !== undefined && number !== null && id) {
            numberToIdMap[Number(number)] = id;
        }

        if (!currentTeamID && row.field_243 && typeof row.field_243 === "object") {
            const teamIds = Object.keys(row.field_243);
            if (teamIds.length > 0) {
                currentTeamID = teamIds[0]; // the connected team's record ID
            }
        }
    });

    assesseeNumbers = Object.keys(numberToIdMap); // integer-keyed, so this comes out numerically sorted

    console.log("numberToIdMap:", numberToIdMap);
    console.log("assessee numbers:", JSON.stringify(assesseeNumbers));
    console.log("currentTeamID:", currentTeamID);

    if (rows.length > 0 && !currentTeamID) {
        console.warn("Assessee rows loaded but no team ID found in field_243 — check field config.");
    }
}

function initialSetup(){
    window.trun = function() { return false; };
    initialElement = document.querySelector("article div[ui-view]");
    const existing = initialElement.nextSibling;
    if (existing) existing.remove();

    if(!currentTeamNumber){
        alert("המשתמש לא מחובר, נא להתחבר ולנסות שוב");
        return false;
    }
    return true;
}

// gx-fix 2026-11-12: compact score table for pits / field tasks. Tap a cell -> pick 1-6 in a bottom sheet,
// then it moves to the next assessee. The original .score-input fields stay (hidden) and remain the source of truth,
// so saving, validation and submit are unchanged.
function gxScoreCss() {
    if (document.getElementById("gx-score-css")) return;
    var s = document.createElement("style");
    s.id = "gx-score-css";
    s.textContent = [
        ".gx-st-hidden{display:none!important}",
        ".gx-st{margin:6px 0 16px;direction:rtl;width:100%;align-self:stretch;box-sizing:border-box}",
        ".gx-st-status{font-size:13px;font-weight:600;color:#B3261E;margin:0 4px 8px}",
        ".gx-st-status.gx-st-done{color:var(--gx-accent,#156A15)}",
        ".gx-st-table{background:var(--gx-surface,#fff);border:1px solid var(--gx-line,#E6E8E1);border-radius:14px;overflow:hidden}",
        ".gx-st-row{display:grid;grid-template-columns:64px repeat(var(--gx-st-cols,1),minmax(0,1fr));gap:10px;align-items:center;padding:0 12px;min-height:46px;border-bottom:1px solid var(--gx-line,#F0F1EC)}",
        ".gx-st-row:last-child{border-bottom:0}",
        ".gx-st-head{background:var(--gx-surface-2,#F7F8F5);font-size:13px;font-weight:700;color:var(--gx-mut,#6B7466);text-align:center;line-height:1.25;padding-top:7px;padding-bottom:7px}",
        ".gx-st-head span:first-child{text-align:right}",
        ".gx-st-num{font-weight:800;font-size:15px;color:var(--gx-ink,#16210F)}",
        ".gx-st-cell{line-height:1!important;height:36px;border-radius:10px;border:1px solid var(--gx-line,#E6E8E1);background:var(--gx-surface-2,#FAFBF8);font:800 16px inherit;font-family:inherit;color:var(--gx-ink,#16210F);padding:0;cursor:pointer}",
        ".gx-st-cell{display:flex;align-items:center;justify-content:center;text-align:center}",
        ".gx-st-cell.gx-st-empty{color:var(--gx-mut,#9AA394);font-weight:600}",
        ".gx-st-cell.gx-st-focus{border-color:var(--gx-accent,#156A15);box-shadow:0 0 0 2px var(--gx-accent-soft,#E3F0DE)}",
        ".gx-st-sheet{position:fixed;inset:0;z-index:10050;direction:rtl}",
        ".gx-st-backdrop{position:absolute;inset:0;background:rgba(0,0,0,.35)}",
        ".gx-st-panel{position:absolute;left:12px;right:12px;bottom:12px;max-width:520px;margin:0 auto;background:var(--gx-surface,#fff);color:var(--gx-ink,#16210F);border:1px solid var(--gx-line,#E6E8E1);border-radius:18px;padding:14px;box-shadow:0 10px 40px rgba(0,0,0,.25)}",
        ".gx-st-title{font-weight:800;font-size:16px}",
        ".gx-st-sub{font-size:13px;color:var(--gx-mut,#6B7466);margin:2px 0 12px}",
        ".gx-st-grid{display:grid;grid-template-columns:repeat(6,1fr);gap:8px}",
        ".gx-st-grid button{height:52px;border-radius:12px;border:1px solid var(--gx-line,#E6E8E1);background:var(--gx-surface-2,#FAFBF8);font-weight:800;font-size:19px;font-family:inherit;color:var(--gx-ink,#16210F);padding:0!important;cursor:pointer;display:flex!important;align-items:center!important;justify-content:center!important;text-align:center!important;line-height:1!important}",
        ".gx-st-top{display:flex;align-items:flex-start;justify-content:space-between;gap:8px}",
        ".gx-st-close{flex:0 0 auto;width:36px;height:36px;border-radius:10px;border:1px solid var(--gx-line,#E6E8E1);background:var(--gx-surface-2,#FAFBF8);color:var(--gx-ink,#16210F);font-size:20px;line-height:1;padding:0!important;display:flex!important;align-items:center!important;justify-content:center!important;cursor:pointer}",
        ".gx-st-grid button.gx-st-sel{background:var(--gx-accent,#156A15);color:#fff;border-color:var(--gx-accent,#156A15)}",
        ".gx-guide{margin:4px 0 12px;background:var(--gx-surface,#fff);border:1px solid var(--gx-line,#E6E8E1);border-radius:14px;direction:rtl;width:100%;align-self:stretch;box-sizing:border-box;text-align:right}",
        ".gx-guide>summary{list-style:none;cursor:pointer;padding:12px 14px;font-weight:700;font-size:15px;color:var(--gx-ink,#16210F);display:flex;align-items:center;justify-content:space-between}",
        ".gx-guide>summary::-webkit-details-marker{display:none}",
        ".gx-guide>summary::after{content:'\\25BE';color:var(--gx-mut,#6B7466);font-size:14px;transition:transform .15s}",
        ".gx-guide[open]>summary::after{transform:rotate(180deg)}",
        ".gx-guide-body{padding:0 14px 14px;font-size:14.5px;line-height:1.55;color:var(--gx-ink,#16210F)}",
        ".gx-guide-body .task-guide-card{border:0!important;box-shadow:none!important;padding:0!important;background:transparent!important}",
        ".gx-guide-body .task-guide-card h2{font-size:16px;margin:0 0 8px;color:var(--gx-ink,#16210F)}",
        ".gx-guide-body .task-guide-meta{display:flex;flex-wrap:wrap;gap:6px;margin-bottom:10px}",
        ".gx-guide-body .task-guide-badge{display:inline-block;padding:3px 10px;border-radius:999px;font-size:12.5px;font-weight:600;background:var(--gx-surface-2,#F1F3EF);color:var(--gx-ink,#16210F)}",
        ".gx-guide-body .task-guide-section{margin-top:12px}",
        ".gx-guide-body .task-guide-section h3{margin:0 0 6px;font-size:14.5px;font-weight:700;color:var(--gx-accent,#156A15)}",
        ".gx-guide-body .task-guide-section p{margin:0 0 6px}",
        ".gx-guide-body .task-guide-section ul,.gx-guide-body .task-guide-section ol{margin:0;padding-right:1.2rem}",
        ".gx-guide-body .task-guide-section li{margin-bottom:4px}",
        ".gx-guide-body .task-guide-note{margin-top:10px;padding:8px 10px;border-radius:8px;background:var(--gx-surface-2,#FFF8E6);border-right:4px solid #EB8E15}",
        ".gx-st-head span{display:block;text-align:center!important}",
        ".gx-st-head span:first-child{text-align:right!important}",
        ".gx-guide-body .task-guide-info-row{display:flex;flex-wrap:wrap;gap:4px;margin-top:4px}",
        ".gx-guide-body .task-guide-info-label{font-weight:700}",
        ".gx-guide-body .task-guide-section-title{margin:14px 0 6px;font-size:14.5px;font-weight:700;color:var(--gx-accent,#156A15);border-bottom:1px solid var(--gx-line,#E6E8E1);padding-bottom:4px}",
        ".gx-guide-body .task-guide-text-block{white-space:pre-wrap;line-height:1.55;margin-top:6px}",
        ".gx-guide-body .task-guide-bullets{margin:6px 0 0;padding-right:1.2rem;line-height:1.55}",
        ".gx-st-legend{display:flex;justify-content:space-between;font-size:12px;color:var(--gx-mut,#6B7466);margin-top:6px}"
    ].join("\n");
    document.head.appendChild(s);
}
function gxScoreTable(list, labels, resetButton) {
    try {
        gxScoreCss();
        var rows = Array.prototype.slice.call(list.querySelectorAll(".assessee-row"));
        if (!rows.length || !labels || !labels.length) return null;
        var old = list.parentNode.querySelectorAll(".gx-st");
        for (var o = 0; o < old.length; o++) old[o].remove();
        var wrap = document.createElement("div");
        wrap.className = "gx-st";
        var status = document.createElement("div");
        status.className = "gx-st-status";
        var table = document.createElement("div");
        table.className = "gx-st-table";
        table.style.setProperty("--gx-st-cols", String(labels.length));
        var head = document.createElement("div");
        head.className = "gx-st-row gx-st-head";
        var h0 = document.createElement("span"); h0.textContent = "מוערך"; head.appendChild(h0);
        labels.forEach(function (l) { var h = document.createElement("span"); h.textContent = l; head.appendChild(h); });
        table.appendChild(head);
        var cells = [];
        rows.forEach(function (row, r) {
            var line = document.createElement("div");
            line.className = "gx-st-row";
            var n = document.createElement("span");
            n.className = "gx-st-num";
            n.textContent = row.dataset.number;
            line.appendChild(n);
            labels.forEach(function (l, c) {
                var b = document.createElement("button");
                b.type = "button";
                b.className = "gx-st-cell";
                b.setAttribute("aria-label", row.dataset.number + " " + l);
                b.addEventListener("click", function () { openPick(r, c); });
                line.appendChild(b);
                cells.push(b);
            });
            table.appendChild(line);
        });
        wrap.appendChild(status);
        wrap.appendChild(table);
        list.parentNode.insertBefore(wrap, list);
        list.classList.add("gx-st-hidden");

        function inp(r, c) { return rows[r].querySelectorAll(".score-input")[c]; }
        function val(r, c) { var i = inp(r, c); var v = i ? parseInt(i.value, 10) : 0; return v >= 1 && v <= 6 ? v : 0; }
        function render() {
            var missing = 0;
            cells.forEach(function (b, k) {
                var r = Math.floor(k / labels.length), c = k % labels.length, v = val(r, c);
                b.textContent = v ? String(v) : "—";
                b.classList.toggle("gx-st-empty", !v);
                if (!v) missing++;
            });
            status.textContent = missing ? "חסרים " + missing + " ציונים" : "כל הציונים מולאו ✓";
            status.classList.toggle("gx-st-done", !missing);
        }
        function set(r, c, v) {
            var i = inp(r, c);
            if (!i) return;
            i.value = String(v);
            i.dispatchEvent(new Event("input", { bubbles: true }));
            render();
        }
        var sheet = null;
        function closePick() {
            if (sheet) { sheet.remove(); sheet = null; }
            // gx-fix 2026-11-15: the bottom room stays while the sheet moves from cell to cell (and after it closes); removing it made the list jump at the last rows
            cells.forEach(function (b) { b.classList.remove("gx-st-focus"); });
        }
        function openPick(r, c) {
            closePick();
            var cell = cells[r * labels.length + c];
            cell.classList.add("gx-st-focus");
            sheet = document.createElement("div");
            sheet.className = "gx-st-sheet";
            var back = document.createElement("div"); back.className = "gx-st-backdrop";
            var panel = document.createElement("div"); panel.className = "gx-st-panel";
            panel.setAttribute("role", "dialog"); panel.setAttribute("aria-modal", "true");
            var top = document.createElement("div"); top.className = "gx-st-top";
            var t = document.createElement("div"); t.className = "gx-st-title"; t.textContent = rows[r].dataset.number + " · " + labels[c];
            var x = document.createElement("button"); x.type = "button"; x.className = "gx-st-close"; x.setAttribute("aria-label", "סגור"); x.textContent = "\u00D7";
            x.addEventListener("click", closePick);
            top.appendChild(t); top.appendChild(x);
            var sub = document.createElement("div"); sub.className = "gx-st-sub"; sub.textContent = labels.length > 1 ? "הבחירה עוברת לציון הבא" : "הבחירה עוברת למוערך הבא";
            var grid = document.createElement("div"); grid.className = "gx-st-grid";
            var cur = val(r, c);
            for (var k = 1; k <= 6; k++) (function (k) {
                var b = document.createElement("button");
                b.type = "button";
                b.textContent = String(k);
                if (k === cur) b.className = "gx-st-sel";
                b.addEventListener("click", function () {
                    set(r, c, k);
                    var nr = r, nc = c + 1;
                    if (nc >= labels.length) { nc = 0; nr = r + 1; }
                    if (nr < rows.length) openPick(nr, nc); else closePick();
                });
                grid.appendChild(b);
            })(k);
            var lg = document.createElement("div"); lg.className = "gx-st-legend";
            lg.innerHTML = "<span>נמוך</span><span>גבוה</span>";
            panel.appendChild(top); panel.appendChild(sub); panel.appendChild(grid); panel.appendChild(lg);
            back.addEventListener("click", closePick);
            sheet.appendChild(back); sheet.appendChild(panel);
            document.body.appendChild(sheet);
            try { // keep the chosen cell visible above the sheet: scroll only as much as needed (the app scrolls an inner container)
                var ph = panel.getBoundingClientRect().height + 24;
                wrap.style.paddingBottom = ph + "px";
                var sc = cell.parentNode;
                while (sc && sc !== document.body) {
                    var oy = getComputedStyle(sc).overflowY;
                    if ((oy === "auto" || oy === "scroll") && sc.scrollHeight > sc.clientHeight + 4) break;
                    sc = sc.parentNode;
                }
                var rc = cell.getBoundingClientRect();
                var limit = window.innerHeight - ph - 12, dy = 0;
                if (rc.bottom > limit) dy = rc.bottom - limit;
                else if (rc.top < 70) dy = rc.top - 70;
                if (dy) {
                    if (sc && sc !== document.body) sc.scrollBy({ top: dy, behavior: "smooth" });
                    else window.scrollBy({ top: dy, behavior: "smooth" });
                }
            } catch (e) {}
        }
        if (resetButton) resetButton.addEventListener("click", function () { setTimeout(render, 60); });
        render();
        return { render: render, close: closePick };
    } catch (e) {
        try { list.classList.remove("gx-st-hidden"); } catch (e2) {}
        return null;
    }
}

// gx-fix 2026-11-12: full task briefings shown inside the scoring screen — the verbatim guides of the page
// "משימות- מגבשים" (slug tasks): TASK_GUIDE_ID_BY_TASK_ID + TASK_GUIDES_BY_ID + renderGuideContent, unchanged text.
var GX_TASK_GUIDE = (function () {
    try {
        var TASK_GUIDE_ID_BY_TASK_ID = {
            gaza: 5,
            walker: 3,
            lectures: 4,
            rescue: 2,
            sandpipe: 1,
            spiderweb: 6,
            holes: 7 // gx-fix 2026-11-17
        };

        var TASK_GUIDES_BY_ID = {
  7: {"id":7,"name":"חפירת בור מכשול","header":{"unit":"מערך מדעי ההתנהגות - סיירת גולני","classification":"-סודי אישי-"},"metadata":{"intensity":"2","duration":"חלק א 5 דקות הסבר משימה + זמן תכנון, משימה 30 דק. | חלק ב- תחקיר 10 דק | סה\"כ 45 דק.","metrics":"עבודת צוות · נחישות ואגרסיביות"},"sections":{"candidate_instructions":"1. אתם לוחמים בסיירת גולני – משימתכם להתחבר אל שטח האויב. הגדר האלקטרונית – ברגע שנוגעים בה האויב מקבל אינדיקציה\n2. עליכם לעבור מתחת לגדר מבלי לגעת בה.\n3. לרשותכם 30 דקות לחפור בור קבוצתי בו תטמינו את הציוד הקבוצתי שלא הכרחי למעבר הגדר – כלל הציוד למעט תיק אישי. במקביל על כל חייל לחפור לעצמו בור אישי על מנת לחצות את הגדר מבלי לגעת בה. על כל חייל לעבור עם התד”ל האישי שלו\nעל מנת להצליח במשימה על כל החיילים לעבור לצד השני בבור האישי לאחר שכלל הציוד הקבוצתי הוטמן.","constraints":"על כל נגיעה בגדר תרד לכם דקה מהזמן הכללי ועליכם לבצע 10 שכיבות סמיכה מלאות בקצה הסוללה. באחריות כל מי שנוגע לדווח.","hints":["לאחר 10 דקות מתחילת המשימה – בכל זמן נתון צריך 5 מאבטחים (לא חופרים בזמן שמאבטחים). ניתן להחליף בכל זמן נתון. בנוסף רק מי שעבר יכול לעזור לחבר מהצוות לחפור מהצד השני.","כאשר שלושה חיילים עברו באפשרותם להיכנס לכוח האבטחה ולהיחשב כחלק מחמשת המאבטחים.","לאחר 20 דקות מתחילת המשימה – על כל חייל לסיים את החזר המלחים האישי שלו – רק לאחר שעבר לצד השני. תנאי להצלחה מלאה במשימה."],"safety":["יש להנחות את החיילים לחפור בור בזהירות מרבית (מצב את ולא מעדר).","בסיום התרגיל יש לוודא את סגירת הבור.","יש לשים לב שמגיע צופה ומוודא שכיבות סמיכה בקצה הסוללה"]}}, // gx-fix 2026-11-17 pit brief (Tal)
            1: {
                id: 1,
                name: "משימת צינור חול",
                header: {
                    unit: "מערך מדעי ההתנהגות - סיירת גולני",
                    classification: "-סודי אישי-",
                    date_hebrew: "י\"ד שבט תשפ\"ה",
                    date_gregorian: "12 פברואר 2025"
                },
                metadata: {
                    intensity: "0",
                    duration: "תדריך: 5 דקות | תכנון: 3 דקות | ביצוע: 10 דקות | תחקיר: 5 דקות",
                    equipment: "4 דליים עם חול, 20 חבלים קצרים, 2 צינורות קצרים ו-2 צינורות ארוכים, 2 בקבוק פלסטיק ריק, 2 מספריים, 2 שקי חול מלאים",
                    metrics: "השתלבות בקבוצה · התמודדות עם לחץ ושינויים. זכרו! המיקוד הוא על התנהלות הדיון והתנהלות החיילים במהלך המשימה ולא על התוצאה הסופית."
                },
                sections: {
                    assessor_instructions: "מטרת המשימה היא להעביר את החול מהדלי הראשון לדלי השני בלי לגעת בדלי, בחול או בצינור. יש לוודא שבמשימה ישנם שני צינורות ארוכים, 2 צינורות קצרים, דלי עם חול ובתוכו בקבוק ריק ומספריים ו-20 חבלים קצרים.",
                    candidate_instructions: "לפניכם שני דליים, דלי אחד מלא בחול ודלי שני ריק, שני הדליים מוצבים בשתי קצוות הצינור. המטרה שלכם היא להעביר את החול מדלי אחד לדלי השני דרך הצינור בלבד.",
                    rules: [
                        "אסור לגעת בחול.",
                        "אסור לגעת בצינור.",
                        "אסור להעביר חול ישירות מדלי אחד לדלי השני.",
                        "חייבים להשתמש בכל 10 החוטים.",
                        "אסור לקשור או לגזור את החוטים."
                    ],
                    available_tools: "בתוך דלי החול, יש בקבוק ריק, מספריים וחבלים קצרים בעזרתם ניתן לבצע את המשימה.",
                    timing_flow: "כעת תתחלקו לשני צוותים, כל קבוצה מקבלת שלוש דקות של תכנון ראשוני על מנת לבצע את המשימה.\nלאחר 3 דקות - לרשותכם 10 דקות לבצע את המשימה.\n3 דקות לאחר תחילת המשימה (רצוי לאחר שהצליחו להעביר חול) - כעת תקבלו צינור נוסף לביצוע המשימה. גם בצינור זה אסור לכם לגעת, יש להשתמש בחוטים שלרשותכם.",
                    interventions: [
                        "להוסיף שק פק\"ל מלא חול בקצה של הצינור",
                        "להוריד חוטים שמחזיקים את הצינור",
                        "על המועמד/ים לבצע את התרגיל עם יד אחת מאחורי הגב",
                        "על המועמד/ים לאחוז חוט אחד ולא שניים",
                        "בכל זמן נתון שני מועמדים מבצעים סקוואטים/חילופי מיקומי מועמדים תו\"כ המשימה"
                    ]
                }
            },
            2: {
                id: 2,
                name: "דיון הצלת ישוב",
                header: {
                    unit: "מערך מדעי ההתנהגות - סיירת גולני",
                    classification: "-סודי אישי-",
                    date_hebrew: "י\"ד שבט תשפ\"ה",
                    date_gregorian: "12 פברואר 2025"
                },
                metadata: {
                    intensity: "0",
                    duration: "תדריך: 5 דקות | ביצוע: 5 דק' אישי ו-10 דק' קבוצתית | תחקיר: 10 דקות",
                    equipment: "דף מנחה עם פירוט הכוחות, עטים.",
                    metrics: "יכולות בין-אישיות. זכרו! המיקוד הוא על התנהלות הדיון עצמו ולא על התוצאה הסופית."
                },
                sections: {
                    assessor_instructions: "1. על הצוות לייצר שיבוץ קרבי מהיר ל-13 אנשי צוות שיכולים לעלות על מסוק, על מנת לעמוד במשימה של הגנת שני הישובים.\n2. המשימה מתחלקת לשני חלקים - חלק אישי וחלק קבוצתי.\n3. בחלק האישי הם יקבלו דף עזר ולרשותם 5 דק' לתכנן את כח המשימה שיעלה למסוק.\n4. בחלק הקבוצתי לרשותם 10 דק' לקבל החלטה קבוצתית מי יעלה למסוק. אין לקבל החלטות על סמך הצבעה.",
                    candidate_instructions: "הנכם לוחמים בסיירת גולני, במסגרת פעילות הגנת יישובי גבול הצפון הוזנקתם לתכנן כוח משימה אשר יגיע על גבי מסוק לישובים. כוח של אויב פרץ את הגבול ונכנס בשני מוקדים- מול נטועה מאזור עייתא שעב ומול זרעית מאזור מרווחין בגליל העליון.",
                    objective: "לשמור על תושבי נטועה וזרעית ולהשמיד אויב.",
                    mission: "לבנות כח משימה שיעלה למסוק, המונה מקום לסד\"כ של 13 אנשים.",
                    available_forces: [
                        "צוות כוננות של סיירת גולני שמונה 15 לוחמים (אפשר לפצל את הצוות).",
                        "שני קשרי אוגדה עם ציוד.",
                        "שני קציני ארטילריה.",
                        "ארבעה רופאים.",
                        "שני לוחמי הנדסה מיקום.",
                        "שני לוחמי עוקץ עם שני כלבים (כלב לא תופס מקום ישיבה במסוק)."
                    ],
                    candidate_mission_goal: "להחליט מי הם 13 אנשים הצוות שאתם מעלים על המסוק. המשימה היא אישית.\n1. לרשותכם 5 דקות לפתרון אישי של התרגיל, לצורך כך תוכלו להיעזר בדף עזר שקבלתם.\n2. לאחר 5 דקות – כעת לרשותכם 10 דקות על מנת לקבוע באופן קבוצתי מי עולה למסוק. המטרה שהבחירה האישית שלכם תהיה כמה שיותר תואמת לבחירה הקבוצתית. תצטרכו להגיע להסכמה מלאה של כל הקבוצה – אין לבצע הצבעה. זכרו שהרוב לא קובע.\n3. לאחר 10 דקות – הסתיים התרגיל. כעת נערוך תחקיר קצר על התרגיל עצמו."
                }
            },
            3: {
                id: 3,
                name: "הולכת לוחם A",
                header: {
                    unit: "מערך מדעי ההתנהגות - סיירת גולני",
                    classification: "-סודי אישי-",
                    date_hebrew: "י\"ד שבט תשפ\"ה",
                    date_gregorian: "12 פברואר 2025"
                },
                metadata: {
                    intensity: "1",
                    duration: "5 דקות - הסבר | 5 דקות - תכנון | 10 דקות – ביצוע | 5 דקות – תחקיר.",
                    equipment: "שקי חול, מסגרת A, חבלים, קסדות (רק למי שעל ה-A)",
                    metrics: "השתלבות בקבוצה · התמודדות עם לחץ ושינויים"
                },
                sections: {
                    assessor_instructions: "עליכם להקריא למועמדים את המשימה ולצפות בהם במהלך הביצוע. יש לכם אפשרות למנות את מוביל המשימה ולשנותו במהלכה בהתאם לצורך.\nיש למקם את השקים ב-3 קווים, הצבת השקים במיקומים שונים מייצר לצוות דילמה כיצד לגשת למשימה:\nא. שק ראשון מלא קצת\nב. שק שני חצי מלא\nג. שק שלישי מלא עד הסוף",
                    safety_dgeshim: "- החייל שעל ה-A נדרש לחבוש קסדה.\n- על קצין הבטיחות של הצוות לעמוד צמוד למסגרת ה-A ולאבטח את החייל במידה ונופל.",
                    candidate_instructions: "לפניכם מרחב שבו מונחים שקי חול בעלי משקל שונה. במרחב ניתן לנוע באמצעות מסגרת A בלבד, שעליה חייל. רק לחייל שעל המסגרת מותר לאסוף את שקי החול.\n1. לחייל על ה-A מותר לאסוף בכל פעם רק שק אחד, להניח בנקודת ההתחלה ולחזור לאסוף שק נוסף.\n2. המטרה - להביא לנקודת ההתחלה כמה שיותר שקים במסגרת הזמנים.\n3. עליכם להחליט מי מוביל את המשימה, מיהו החייל על ה-A ומיהו קצין הבטיחות של הצוות (אם לא נקבע כבר לפני על ידי המגבשים).\n4. לרשותכם 5 דקות לתכנון המשימה. יש לכם 10 דקות לצורך הביצוע.\n5. כל נפילה של המסגרת או נגיעה בקרקע על חייל שעל ה-A – תגרום לחזרה לנקודת ההתחלה.\n6. אין להשתמש ב-A בצורה אופקית - עליה לעמוד!"
                }
            },
            4: {
                id: 4,
                name: "הרצאות",
                header: {
                    unit: "מערך מדעי ההתנהגות - סיירת גולני",
                    classification: "-סודי אישי-",
                    date_hebrew: "י\"ד שבט תשפ\"ה",
                    date_gregorian: "12 פברואר 2025"
                },
                metadata: {
                    intensity: "1",
                    duration: "5 דקות - הסבר | 7 דקות עבור כל מועמד (יכול להתרחש בפרקי זמן שונים בלו\"ז)",
                    equipment: "דפים, עטים",
                    metrics: "רוח לחימה ומוטיבציה"
                },
                sections: {
                    assessor_instructions: "התרגיל בוחן את יכולת התכנון של המועמדים מול הביצוע, באמצעות תכנון הרצאה לפרק זמן מוגדר והצגתה לצוות.",
                    candidate_instructions: "עליכם להרצות מול שאר חברי הצוות על נושא שברצונכם להציג.\nעליכם לכתוב את ההרצאה על דף שיחולק לכם.\nלרשותכם 15 דקות לתכנון ההרצאה ולאחר מכן מתחילה המשימה.\nבכל פעם יציג חייל אחד לחברי הצוות.\nאסור לדבר ביניכם במהלך התרגיל.\nלכל הצגה מוקצב זמן של 7 דקות בלבד.\nלא ניתן לחרוג מהזמן המוקצב לכל חייל.\nהנושא יכול להיות קשור לצבא או לכל נושא אזרחי אחר."
                }
            },
            5: {
                id: 5,
                name: "משימת לימוד - כניסה לעזה",
                header: {
                    unit: "מערך מדעי ההתנהגות - סיירת גולני",
                    classification: "-סודי אישי-",
                    date_hebrew: "י\"ד שבט תשפ\"ה",
                    date_gregorian: "12 פברואר 2025"
                },
                metadata: {
                    intensity: "0",
                    duration: "תדריך - 5 דקות | ביצוע - 15 דקות | הצגת הדיון - 5 דקות | סה\"כ: 20 דקות",
                    metrics: "השתלבות בקבוצה. משימת הלימוד הינה תרגיל קבוצתי ללא מאמץ המהווה סימולציה לתפקוד החיילים בעבודת צוות ויכולות בין אישיות. תכלית התרגיל היא לבדוק עבודת צוות. זכרו! ההתמצאות במרחב, יכולת הלמידה והיצירתיות חשובות אך לא במוקד התרגיל. יש לתצפת בזמן בניית השוו״ח (התוצאה פחות חשובה)."
                },
                sections: {
                    assessor_instructions: "עליכם לחלק לצוות 2/3 מפות של מרחב \"בארי\". התרגיל מחולק לשני שלבים:\n1. שלב א' - שלב הלימוד: איך הצוות לומד למשימה כאשר ברשותו רק 2/3 מפות בחינת הדינמיקה הקבוצתית והאופן בו אנשים מתנהלים במשימה שלא דורשת יכולת פיזית. כל צוות יקבל דף מכוון לשלב הלימוד.\n2. שלב ב' - שלב הביצוע שולחן חול:\nא. 5 דקות לפני תחילת המשימה יש לחלק את הקבוצה לחוליות של 5/4 חיילים.\nב. על כל קבוצה לבנות שולחן חול המדמה את תא השטח שלמדו.\nג. 15 דקות זמן בנייה (לאחר 7 דקות ניתן להחליף בין החוליות לראות כיצד מתמודדים).\nד. בסיום הזמן המגבשים עוברים בין הקבוצות וכל קבוצה בוחרת נציג שמציג.\nה. יש להעביר את רשות הדיבור בין חברי החולייה ואף לשאול אותם אישית האם יש להם משהו להוסיף - בעצם השיח אנו מתרשמים מהיכולת האישית של המתמודד.\nו. בסיום הצגת שולחן חול יש לשאול את החיילים על ציר הניווט.",
                    candidate_instructions_phase_a: "אתם צוות בסיירת גולני. בעוד יומיים הצוות שלכם עתיד להיכנס לרצועת עזה יחד עם היחידה. על כל חייל ללמוד את תא השטח המוגדר באמצעות המפות המצורפות.\nעליכם להתמקד על מיקומי היישובים (בארי, שוקדה, כפר מיימון, תושייה, שובה, עלומים, סעד, כפר עזה ונחל עוז) וללמוד היטב את הצירים שנמצאים בין הישוב בארי לגדר.\nבנוסף עליכם לבנות ציר ניווט המוליך מבארי לבולם 100.\nעליכם לשמור על המפות! ביכולתכם ללמוד בכל זמן חופשי שיש לכם (זמן שתיה, אוכל...).",
                    candidate_instructions_phase_b: "יש לחלק את הצוות לחוליות של 4 חיילים.\nכעת נחלק אתכם לחוליות של 4 חיילים. עליכם לבנות דגם של תא השטח שלמדתם. יש לשים דגש על מיקום היישובים על פי הסדר שלהם."
                }
            },
            6: {
                id: 6,
                name: "תרגיל \"רשת עכביש\"",
                header: {
                    unit: "מערך מדעי ההתנהגות - סיירת גולני",
                    classification: "-סודי אישי-",
                    date_hebrew: "י\"ד שבט תשפ\"ה",
                    date_gregorian: "12 פברואר 2025"
                },
                metadata: {
                    intensity: "1",
                    duration: "עד 250 מטרים, סה\"כ 30 דקות. 5 דקות - הסבר. | 5 דקות - תכנון. | 15 דקות - ביצוע. | 5 דקות - תחקיר.",
                    equipment: "רשת עם ריבועים. אופציונלי: שק חול.",
                    metrics: "השתלבות בקבוצה · התמודדות עם לחץ ושינויים. שימו לב לאמינות הדיווח."
                },
                sections: {
                    assessor_instructions: "לתרגיל שני שלבים - תכנון וביצוע. רשת עכביש הינו תרגיל ביצועי קבוצתי הכולל מאמץ פיזי מתון ומהווה סימולציה לתפקוד המועמדים.",
                    safety_dgeshim: "- לתדרך את החיילים על נפילות ונקיעת רגליים בעת הדילוגים.",
                    candidate_instructions: "לפניכם רשת עם ריבועים. על הקבוצה לעבור דרך הרשת כמה שיותר מהר מצד אחד של הרשת לצד השני.",
                    rules: [
                        "אסור לאף אחד לגעת ברשת.",
                        "בכל ריבוע מותר רק לאדם אחד לעבור.",
                        "אין להיעזר באמצעים כלשהם.",
                        "אין לבצע \"קפיצות ראש\".",
                        "אם אחד האיסורים מופר, על המפר להיות \"מוקפא\" למשך דקה."
                    ],
                    timing_flow: "לרשותכם 5 דקות לתכנון ותרגול. בתום 5 דקות יחל הצוות בביצוע המשימה לפי הוראות המעריכים.",
                    interventions: [
                        "לאחר 5 דקות, התערבות שניתן לבצע על מנת לקבל מידע הערכתי נוסף: - להוסיף למשימה שק חול שגם אותו הם צריכים להעביר לצד השני."
                    ]
                }
            }
        };

        function renderGuideContent(guide) {
            if (!guide) return null;

            var card = document.createElement('div');
            card.className = 'task-guide-card';

            var titleEl = document.createElement('h2');
            titleEl.textContent = guide.name;
            card.appendChild(titleEl);

            function addTextBlock(text) {
                if (text === undefined || text === null) return;
                var div = document.createElement('div');
                div.className = 'task-guide-text-block';
                div.textContent = text;
                card.appendChild(div);
            }

            function addSection(title, bodyText) {
                if (bodyText === undefined || bodyText === null) return;
                var h3 = document.createElement('h3');
                h3.className = 'task-guide-section-title';
                h3.textContent = title;
                card.appendChild(h3);

                addTextBlock(bodyText);
            }

            function addSectionList(title, arr) {
                if (!Array.isArray(arr)) return;
                var filtered = arr.filter(function (x) { return x !== undefined && x !== null && String(x).length > 0; });
                if (filtered.length === 0) return;

                var h3 = document.createElement('h3');
                h3.className = 'task-guide-section-title';
                h3.textContent = title;
                card.appendChild(h3);

                var ul = document.createElement('ul');
                ul.className = 'task-guide-bullets';
                filtered.forEach(function (item) {
                    var li = document.createElement('li');
                    li.textContent = item;
                    ul.appendChild(li);
                });
                card.appendChild(ul);
            }

            function addInfoLine(label, value) {
                if (value === undefined || value === null) return;
                var row = document.createElement('div');
                row.className = 'task-guide-info-row';
                var labelEl = document.createElement('span');
                labelEl.className = 'task-guide-info-label';
                labelEl.textContent = label;
                var valueEl = document.createElement('span');
                valueEl.className = 'task-guide-info-value';
                valueEl.textContent = value;
                row.appendChild(labelEl);
                row.appendChild(valueEl);
                card.appendChild(row);
            }

            // Info (like the PDF header area)
            addInfoLine('עצימות: ', guide.metadata.intensity);
            addInfoLine('משך התרגיל: ', guide.metadata.duration);
            addInfoLine('ציוד: ', guide.metadata.equipment);
            addInfoLine('מדדים נבדקים: ', guide.metadata.metrics);

            // Sections with nice headers from JSON keys
            // (We keep exact text in `textContent` to avoid changing letters.)
            if (guide.id === 1) {
                addSection('הסבר והנחיות למגבשים:', guide.sections.assessor_instructions);
                addSection('הנחיות למועמדים:', guide.sections.candidate_instructions);
                addSectionList('כללים:', guide.sections.rules);
                addSection('כלים זמינים לטובת המשימה:', guide.sections.available_tools);
                addSection('תהליך התרגיל:', guide.sections.timing_flow);
                addSectionList('התערבויות אפשריות:', guide.sections.interventions);
            } else if (guide.id === 2) {
                addSection('הסבר והנחיות למגבשים:', guide.sections.assessor_instructions);
                addSection('הנחיות למועמדים:', guide.sections.candidate_instructions);
                addSection('המטרה:', guide.sections.objective);
                addSection('המשימה:', guide.sections.mission);
                addSectionList('הכוחות לרשות:', guide.sections.available_forces);
                addSection('מטרת המשימה:', guide.sections.candidate_mission_goal);
            } else if (guide.id === 3) {
                addSection('הסבר והנחיות למגבשים:', guide.sections.assessor_instructions);
                addSection('דגשים ובטיחות:', guide.sections.safety_dgeshim);
                addSection('הנחיות למועמדים:', guide.sections.candidate_instructions);
            } else if (guide.id === 4) {
                addSection('הסבר והנחיות למגבשים:', guide.sections.assessor_instructions);
                addSection('הנחיות למועמדים:', guide.sections.candidate_instructions);
            } else if (guide.id === 5) {
                addSection('הסבר והנחיות למגבשים:', guide.sections.assessor_instructions);
                addSection('הסבר והנחיות לחיילים - שלב א׳ - שלב הלימוד:', guide.sections.candidate_instructions_phase_a);
                addSection('הסבר והנחיות לחיילים - שלב ב׳ - שלב הביצוע:', guide.sections.candidate_instructions_phase_b);
            } else if (guide.id === 6) {
                addSection('הסבר והנחיות למגבשים:', guide.sections.assessor_instructions);
                addSection('דגשים ובטיחות:', guide.sections.safety_dgeshim);
                addSection('הנחיות למועמדים:', guide.sections.candidate_instructions);
                addSectionList('כללים:', guide.sections.rules);
                addSection('תהליך התרגיל:', guide.sections.timing_flow);
                addSectionList('התערבות אפשרית:', guide.sections.interventions);
            } else if (guide.id === 7) { // gx-fix 2026-11-17 pit brief
                addSection('הסבר והנחיות למועמדים:', guide.sections.candidate_instructions);
                addSection('אילוצים:', guide.sections.constraints);
                addSectionList('הנחיות – מקריאים למתמודדים רק בזמנים המופיעים למטה:', guide.sections.hints);
                addSectionList('דגשי בטיחות:', guide.sections.safety);
            }

            return card;
        }
        return function (key) {
            var g = TASK_GUIDES_BY_ID[TASK_GUIDE_ID_BY_TASK_ID[key]];
            return g ? renderGuideContent(g) : null;
        };
    } catch (e) { return function () { return null; }; }
})();
function gxGuideBlock(container, key) {
    try {
        var card = GX_TASK_GUIDE(key);
        if (!card || !container) return;
        var d = document.createElement("details");
        d.className = "gx-guide";
        var s = document.createElement("summary");
        s.textContent = "תדריך המשימה";
        var body = document.createElement("div");
        body.className = "gx-guide-body";
        body.appendChild(card);
        d.appendChild(s);
        d.appendChild(body);
        container.insertBefore(d, container.firstChild);
    } catch (e) {}
}

// gx-fix 2026-11-12: tasks (pits, ODT, ...) live on the משימות page (/gibush/tasks).
// That page stores the chosen task in sessionStorage and opens this page; when the task screen closes we go back there.
var GX_TASK_GAMES = ["holes", "odt", "rescue", "gaza", "lectures"];
function gxTakeRequestedTask() {
    try {
        var k = sessionStorage.getItem("gx_open_task");
        if (k) sessionStorage.removeItem("gx_open_task");
        return GX_TASK_GAMES.indexOf(k) > -1 ? k : null;
    } catch (e) { return null; }
}
function gxTaskPdf(name) {
    try {
        var map = JSON.parse(sessionStorage.getItem("gx_task_pdfs") || "{}");
        var keys = Object.keys(map);
        for (var i = 0; i < keys.length; i++) {
            if (name && (keys[i] === name || keys[i].indexOf(name) > -1 || name.indexOf(keys[i]) > -1)) return map[keys[i]];
        }
    } catch (e) {}
    return null;
}

function displayMenu(){
    if (!initialElement) return;
    // gx-fix 2026-11-12: task mode -> back to the משימות page; a task requested from there -> open it
    if (window.__gxTaskMode) { window.location.href = "/gibush/tasks"; return; }
    var gxReq = gxTakeRequestedTask();
    if (gxReq) { window.__gxTaskMode = true; setTimeout(function () { void runGame(gxReq); }, 0); return; }
    
    // Create menu container
    const menuContainer = document.createElement("div");
    menuContainer.id = "game-menu";

    const sections = [
        {
            title: "תרגילים",
            games: [
                { title: "ספרינטים", translatedTitle: "sprints", icon: "🏃" },
                { title: "זחילות", translatedTitle: "crawls", icon: "🐛" },
                { title: "שקים", translatedTitle: "sacks", icon: "🎒" },
                { title: "אלונקה סוציומטרית", translatedTitle: "sociometric_stretcher", icon: "🚑️" },
                { title: "מסע אלונקה", translatedTitle: "stretcher", icon: "🛏️" },
            ],
        },
        {
            title: "משימות",
            games: [
                { title: "בורות", translatedTitle: "holes", icon: "🕳️" },
                { title: "ODT", translatedTitle: "odt", icon: "🧗" },
                { title: "הצלת יישוב", translatedTitle: "rescue", icon: "🚑" },
                { title: "כניסה לעזה", translatedTitle: "gaza", icon: "🧭" },
                { title: "הרצאות", translatedTitle: "lectures", icon: "🎓" },
            ],
        },
    ];

    sections.filter(s => s.title !== "משימות").forEach(section => { // gx-fix 2026-11-12: tasks are on the משימות page
        const heading = document.createElement("h2");
        heading.className = "game-menu-heading";
        heading.textContent = section.title;
        menuContainer.appendChild(heading);
        const grid = document.createElement("div");
        grid.className = "game-menu-grid";
        section.games.forEach(game => {
            const btn = document.createElement("button");
            btn.className = "game-button";
            btn.innerHTML = `<span class="game-icon">${game.icon}</span><span class="game-title">${game.title}</span>`;
            btn.addEventListener("click", function () {
                void runGame(game.translatedTitle);
            });
            grid.appendChild(btn);
        });
        menuContainer.appendChild(grid);
    });

    // Append menu after the initial element
    initialElement.parentNode.insertBefore(menuContainer, initialElement.nextSibling);
}

async function runGame(gameTitle) {
    // Remove existing game/menu content after initialElement
    const existing = initialElement.nextSibling;
    if (existing) existing.remove();

    currentGame = gameTitle;
    activityNumberMap = JSON.parse(localStorage.getItem("gameState") || "{}");
    const activityNumbers = activityNumberMap[currentGame] || [];
    const highestNumber = activityNumbers.length > 0 ? Math.max(...activityNumbers.map(Number)) : 0;
    const nextActivityNumber = highestNumber + 1;
    switch (currentGame){
        case "sprints":
            sprintsOrCrawls("sprints", nextActivityNumber);
            break;
        case "crawls":
            sprintsOrCrawls("crawls", nextActivityNumber);
            break;
        case "sacks":
            await sacks(nextActivityNumber);
            break;
        case "holes":
            await holes();
            break;
        case "odt":
        case "rescue":
        case "gaza":
        case "lectures":
            await openFieldTask(currentGame);
            break;
        case "sociometric_stretcher":
            sociometricStretcher(nextActivityNumber);
            break;
        case "stretcher":
            stretcher(nextActivityNumber);
            break;
    }
}

/** Top bar: שליחה, optional סדר קודם, איפוס (RTL); back button top-right with → arrow. */
function createGameTopToolbar(parent, options) {
    options = options || {};
    const includeLoadPrevious = options.includeLoadPrevious !== false;

    const topButtonContainer = document.createElement("div");
    topButtonContainer.className = "top-button-container game-top-toolbar";
    parent.appendChild(topButtonContainer);

    const actionsRow = document.createElement("div");
    actionsRow.className = "top-button-actions";
    topButtonContainer.appendChild(actionsRow);

    const submitButton = document.createElement("button");
    submitButton.className = "submit-button submit-button--toolbar";
    submitButton.type = "button";
    submitButton.innerHTML = '<i class="fas fa-paper-plane"></i> שליחה';
    actionsRow.appendChild(submitButton);

    let loadPreviousButton = null;
    if (includeLoadPrevious) {
        loadPreviousButton = document.createElement("button");
        loadPreviousButton.className = "load-previous-arrangement-button";
        loadPreviousButton.type = "button";
        loadPreviousButton.innerHTML = '<i class="fas fa-clone"></i> סדר קודם';
        actionsRow.appendChild(loadPreviousButton);
        loadPreviousButton.addEventListener("click", async () => {
            if (typeof options.onLoadPrevious === "function") {
                loadPreviousButton.disabled = true;
                try {
                    await options.onLoadPrevious();
                } catch (e) {
                    console.error(e);
                    alert("שגיאה בטעינת סידור קודם.");
                } finally {
                    loadPreviousButton.disabled = false;
                }
            } else {
                alert("פיצ'ר בבנייה");
            }
        });
    }

    const resetButton = document.createElement("button");
    resetButton.className = "reset-button";
    resetButton.type = "button";
    resetButton.innerHTML = '<i class="fas fa-undo"></i> איפוס';
    actionsRow.appendChild(resetButton);

    const backButton = document.createElement("button");
    backButton.className = "back-button game-toolbar-back";
    backButton.type = "button";
    backButton.innerHTML = '<i class="fas fa-arrow-right"></i>';
    let mainContent = parent.closest(".tb-main-content");
    if (!mainContent) {
        mainContent = parent.querySelector(".tb-main-content");
    }
    if (mainContent) {
        mainContent.appendChild(backButton);
    } else {
        topButtonContainer.appendChild(backButton);
    }

    return {
        topButtonContainer,
        actionsRow,
        backButton,
        resetButton,
        loadPreviousButton,
        submitButton,
    };
}

function setActivityTitleBannerContent(bannerEl, activityLabel, heatNumber) {
    bannerEl.replaceChildren();
    const namePart = document.createElement("span");
    namePart.className = "activity-title-name";
    namePart.textContent = activityLabel;
    const heatPart = document.createElement("span");
    heatPart.className = "activity-heat-suffix";
    heatPart.textContent = ` (מקצה ${heatNumber})`;
    bannerEl.appendChild(namePart);
    bannerEl.appendChild(heatPart);
}

/** "?" top-left of .tb-main-content (mirror of back); opens instructions modal. Call destroy() when leaving activity. */
function createActivityInstructionsModal(parent, instructionText) {
    let mainContent = parent.closest(".tb-main-content");
    if (!mainContent) {
        mainContent = parent.querySelector(".tb-main-content");
    }

    const helpButton = document.createElement("button");
    helpButton.type = "button";
    helpButton.className = "help-button game-toolbar-help";
    helpButton.setAttribute("aria-label", "הוראות");
    helpButton.textContent = "?";

    let parentPositionRestore = null;
    if (mainContent) {
        mainContent.appendChild(helpButton);
    } else {
        const prev = parent.style.position;
        if (!prev || prev === "static") {
            parent.style.position = "relative";
            parentPositionRestore = prev || "";
        }
        helpButton.classList.add("game-toolbar-help--in-parent");
        parent.appendChild(helpButton);
    }

    const modalRoot = document.createElement("div");
    modalRoot.className = "activity-instructions-modal";
    modalRoot.setAttribute("role", "dialog");
    modalRoot.setAttribute("aria-modal", "true");
    modalRoot.setAttribute("aria-hidden", "true");

    const backdrop = document.createElement("div");
    backdrop.className = "activity-instructions-modal__backdrop";

    const panel = document.createElement("div");
    panel.className = "activity-instructions-modal__panel";

    const titleEl = document.createElement("div");
    titleEl.className = "activity-instructions-modal__title";
    titleEl.textContent = "הוראות";

    const bodyEl = document.createElement("div");
    bodyEl.className = "activity-instructions-modal__body";
    bodyEl.textContent = instructionText;

    const dismissBtn = document.createElement("button");
    dismissBtn.type = "button";
    dismissBtn.className = "activity-instructions-modal__dismiss";
    dismissBtn.setAttribute("aria-label", "סגור");
    dismissBtn.textContent = "\u00D7";

    panel.appendChild(dismissBtn);
    panel.appendChild(titleEl);
    panel.appendChild(bodyEl);
    modalRoot.appendChild(backdrop);
    modalRoot.appendChild(panel);
    document.body.appendChild(modalRoot);

    function onKeyDown(e) {
        if (e.key === "Escape") {
            closeModal();
        }
    }

    function openModal() {
        modalRoot.classList.add("is-open");
        modalRoot.setAttribute("aria-hidden", "false");
        document.addEventListener("keydown", onKeyDown);
    }

    function closeModal() {
        modalRoot.classList.remove("is-open");
        modalRoot.setAttribute("aria-hidden", "true");
        document.removeEventListener("keydown", onKeyDown);
    }

    helpButton.addEventListener("click", openModal);
    backdrop.addEventListener("click", closeModal);
    dismissBtn.addEventListener("click", closeModal);

    function destroy() {
        closeModal();
        helpButton.remove();
        modalRoot.remove();
        document.removeEventListener("keydown", onKeyDown);
        if (parentPositionRestore !== null) {
            parent.style.position = parentPositionRestore;
        }
    }

    return { helpButton, modalRoot, destroy };
}

function getTeamDataFromActivityResponse(activityData) {
    if (!activityData || typeof activityData !== "object" || typeof activityData.error === "string") {
        return null;
    }
    const tn = String(currentTeamNumber);
    if (activityData[tn]) return activityData[tn];
    const n = Number(tn);
    if (activityData[n] != null) return activityData[n];
    for (const k of Object.keys(activityData)) {
        if (String(k) === tn) return activityData[k];
    }
    return null;
}

/** Local holes draft matches a full submitted heat (all assessees, scores 1–6). */
function isHolesLocalRestoreUsable(holesData) {
    if (!holesData || typeof holesData !== "object" || assesseeNumbers.length === 0) return false;
    for (const num of assesseeNumbers) {
        const row = holesData[num];
        if (!row) return false;
        const t = parseInt(row.teamwork, 10);
        const d = parseInt(row.determination, 10);
        if (!Number.isFinite(t) || !Number.isFinite(d) || t < 1 || t > 6 || d < 1 || d > 6) return false;
    }
    return true;
}

function isSacksLocalRestoreUsable(sacksData) {
    if (!sacksData || typeof sacksData !== "object") return false;
    for (const k of Object.keys(sacksData)) {
        const v = parseInt(sacksData[k], 10);
        if (Number.isFinite(v) && v > 0) return true;
    }
    return false;
}

function sacksDraftStorageKey(activityNumber) {
    return `sacksData_${activityNumber}`;
}

function readSacksDraft(activityNumber) {
    const heatKey = sacksDraftStorageKey(activityNumber);
    const keyedRaw = localStorage.getItem(heatKey);
    if (keyedRaw) {
        try {
            const keyed = JSON.parse(keyedRaw);
            if (keyed && typeof keyed === "object") return keyed;
        } catch (e) {
            console.error(e);
        }
    }
    const legacyRaw = localStorage.getItem("sacksData");
    localStorage.removeItem("sacksData");
    if (!legacyRaw) return {};
    const doneHeats = (JSON.parse(localStorage.getItem("gameState") || "{}").sacks || []).map(String);
    // Unkeyed leftover is the previous heat. Only reuse it for an unsubmitted heat 1.
    if (String(activityNumber) === "1" && !doneHeats.includes("1")) {
        try {
            return JSON.parse(legacyRaw) || {};
        } catch (e) {
            console.error(e);
        }
    }
    return {};
}

function clearSacksDraft(activityNumber) {
    localStorage.removeItem(sacksDraftStorageKey(activityNumber));
    localStorage.removeItem("sacksData");
}

async function fetchHolesSubmittedDataFromServer(heatNumber) {
    const response = await fetch("https://misc-ten.vercel.app/get_team_activity_data", {
        method: "POST",
        headers: { "Content-Type": "application/json", "Authorization": "Bearer " + GIBUSH_API_TOKEN },
        body: JSON.stringify({
            team_number: String(currentTeamNumber),
            activity_names: "holes",
        }),
    });
    if (!response.ok) throw new Error("get_team_activity_data failed");
    const data = await response.json();
    if (data && typeof data.error === "string") throw new Error(data.error);
    const teamData = getTeamDataFromActivityResponse(data);
    if (!teamData) return {};
    const heatKey = String(heatNumber);
    const out = {};
    for (const assesseeNum of Object.keys(teamData)) {
        const holes = teamData[assesseeNum]?.holes;
        if (!holes || typeof holes !== "object") continue;
        const heat = holes[heatKey] !== undefined && holes[heatKey] !== null ? holes[heatKey] : holes[heatNumber];
        if (!heat || typeof heat !== "object") continue;
        if (heat.teamwork == null || heat.determination == null) continue;
        out[assesseeNum] = {
            teamwork: String(heat.teamwork),
            determination: String(heat.determination),
        };
    }
    return out;
}

async function fetchSacksSubmittedDataFromServer(heatNumber) {
    const response = await fetch("https://misc-ten.vercel.app/get_team_activity_data", {
        method: "POST",
        headers: { "Content-Type": "application/json", "Authorization": "Bearer " + GIBUSH_API_TOKEN },
        body: JSON.stringify({
            team_number: String(currentTeamNumber),
            activity_names: "sacks",
        }),
    });
    if (!response.ok) throw new Error("get_team_activity_data failed");
    const data = await response.json();
    if (data && typeof data.error === "string") throw new Error(data.error);
    const teamData = getTeamDataFromActivityResponse(data);
    if (!teamData) return {};
    const heatKey = String(heatNumber);
    const out = {};
    for (const assesseeNum of Object.keys(teamData)) {
        const sacks = teamData[assesseeNum]?.sacks;
        if (!sacks || typeof sacks !== "object") continue;
        const heat =
            sacks[heatKey] !== undefined && sacks[heatKey] !== null ? sacks[heatKey] : sacks[heatNumber];
        if (heat === undefined || heat === null || typeof heat === "object") continue;
        const n = parseInt(heat, 10);
        if (Number.isFinite(n)) out[assesseeNum] = n;
    }
    return out;
}

async function resubmitActivity(currentTeamNumberArg, currentTeamIDArg, activityName, activityNumber, resultString, extra) {
    try {
        const response = await fetch("https://misc-ten.vercel.app/resubmit_activity", {
            method: "POST",
            headers: { "Content-Type": "application/json", "Authorization": "Bearer " + GIBUSH_API_TOKEN },
            body: JSON.stringify(Object.assign({
                team_number: currentTeamNumberArg,
                team_id: currentTeamIDArg,
                activity_name: activityName,
                activity_number: activityNumber,
                results: resultString,
            }, extra || {})),
        });
        if (!response.ok) {
            console.error("Server returned an error:", response.status);
            return false;
        }
        const respData = await response.json();
        console.log("resubmitActivity response:", respData);
        return respData.success === true;
    } catch (error) {
        console.error("resubmitActivity fetch error:", error);
        return false;
    }
}

async function holes(){
    showLoading();
    await syncActivityNumbers();
    hideLoading();
    const gameState = activityNumberMap || JSON.parse(localStorage.getItem("gameState") || "{}");
    const holesActivities = gameState["holes"] || [];
    let holesResubmitHeat = null;

    if (holesActivities.length > 0) {
        if (!confirm("מקצה זה כבר הוגש. האם ברצונך לתקנו?")) {
            currentGame = null;
            displayMenu();
            return;
        }
        holesResubmitHeat = Math.max(...holesActivities.map(Number));
        const fromLocal = JSON.parse(localStorage.getItem("holesData") || "{}");
        if (!isHolesLocalRestoreUsable(fromLocal)) {
            showLoading();
            let fetched = {};
            try {
                fetched = await fetchHolesSubmittedDataFromServer(holesResubmitHeat);
            } catch (e) {
                console.error(e);
            } finally {
                hideLoading();
            }
            if (Object.keys(fetched).length === 0) {
                alert("לא ניתן לטעון את נתוני המקצה מהשרת.");
                currentGame = null;
                displayMenu();
                return;
            }
            localStorage.setItem("holesData", JSON.stringify(fetched));
        }
    }

    const activityNameDisplay = document.createElement("div");
    activityNameDisplay.className = "activity-name-banner";
    activityNameDisplay.textContent = engToHeb["holes"] + " מכשול"; // gx-fix 2026-11-17 (Tal)
    initialElement.appendChild(activityNameDisplay);

    const { topButtonContainer, backButton, resetButton, submitButton } = createGameTopToolbar(initialElement, {
        includeLoadPrevious: false,
    });

    const instructionsUI = createActivityInstructionsModal(
        initialElement,
        "דרג כל מוערך בכל תחום מ־1 (נמוך) עד 6 (גבוה)."
    );
    
    // Create main container
    const holesContainer = document.createElement("div");
    holesContainer.className = "holes-container";
    initialElement.appendChild(holesContainer);
    gxGuideBlock(holesContainer, "holes"); // gx-fix 2026-11-17 pit brief (Tal)
    
    // Create assessees list
    const assesseesList = document.createElement("div");
    assesseesList.className = "assessees-list";
    holesContainer.appendChild(assesseesList);
    
    // Load existing data from localStorage
    const holesData = JSON.parse(localStorage.getItem("holesData") || "{}");
    console.log("holesData:", holesData);
    
    // Create assessee rows
    assesseeNumbers.forEach(assesseeNumber => {
        const assesseeRow = document.createElement("div");
        assesseeRow.className = "assessee-row";
        assesseeRow.dataset.number = assesseeNumber;
        
        // Create container for input groups
        const inputGroupsContainer = document.createElement("div");
        inputGroupsContainer.className = "input-groups-container";
        
        // Create first input group (ערבות הדדית)
        const firstInputGroup = createInputGroup(
            "עבודת צוות", 
            "teamwork", 
            assesseeNumber, 
            holesData
        );
        inputGroupsContainer.appendChild(firstInputGroup);
        
        // Create second input group (נחישות ואגרסיביות)
        const secondInputGroup = createInputGroup(
            "נחישות ואגרסיביות", 
            "determination", 
            assesseeNumber, 
            holesData
        );
        inputGroupsContainer.appendChild(secondInputGroup);
        
        assesseeRow.appendChild(inputGroupsContainer);
        
        const assesseeNumberDiv = document.createElement("div");
        assesseeNumberDiv.className = "assessee-number-holes";
        assesseeNumberDiv.textContent = assesseeNumber;
        assesseeRow.appendChild(assesseeNumberDiv);
        
        assesseesList.appendChild(assesseeRow);
    });
    
    // Helper function to create input group with plus/minus buttons
    function createInputGroup(label, fieldName, assesseeNumber, data) {
        const inputGroup = document.createElement("div");
        inputGroup.className = "input-group";
        
        const labelDiv = document.createElement("div");
        labelDiv.className = "input-label";
        labelDiv.textContent = label;
        inputGroup.appendChild(labelDiv);
        
        const inputContainer = document.createElement("div");
        inputContainer.className = "input-container";
        
        const minusButton = document.createElement("button");
        minusButton.className = "input-button minus-button";
        minusButton.textContent = "-";
        minusButton.addEventListener("click", () => {
            const input = inputContainer.querySelector(".score-input");
            const currentValue = parseInt(input.value) || 0;
            if (currentValue > 0) {
                input.value = currentValue - 1;
                
                // Remove red border when value becomes valid
                if (currentValue - 1 > 0) {
                    input.style.borderColor = "#ddd";
                }
                
                saveHolesData();
            }
        });
        
        const scoreInput = document.createElement("input");
        scoreInput.className = "score-input";
        scoreInput.type = "number";
        scoreInput.min = "0";
        scoreInput.max = "6";
        scoreInput.value = data[assesseeNumber]?.[fieldName] || "0";
        scoreInput.addEventListener("input", () => {
            const value = parseInt(scoreInput.value) || 0;
            if (value > 6) scoreInput.value = "6";
            if (value < 0) scoreInput.value = "0";
            
            // Remove red border when user enters a valid value
            if (value > 0) {
                scoreInput.style.borderColor = "#ddd";
            }
            
            saveHolesData();
        });
        
        const plusButton = document.createElement("button");
        plusButton.className = "input-button plus-button";
        plusButton.textContent = "+";
        plusButton.addEventListener("click", () => {
            const input = inputContainer.querySelector(".score-input");
            const currentValue = parseInt(input.value) || 0;
            if (currentValue < 6) {
                input.value = currentValue + 1;
                
                // Remove red border when value becomes valid
                if (currentValue + 1 > 0) {
                    input.style.borderColor = "#ddd";
                }
                
                saveHolesData();
            }
        });
        
        inputContainer.appendChild(minusButton);
        inputContainer.appendChild(scoreInput);
        inputContainer.appendChild(plusButton);
        inputGroup.appendChild(inputContainer);
        
        return inputGroup;
    }
    
    // Helper function to save data to localStorage
    function saveHolesData() {
        const data = {};
        document.querySelectorAll(".assessee-row").forEach(row => {
            const assesseeNumber = row.dataset.number;
            data[assesseeNumber] = {
                teamwork: row.querySelector(".input-group:nth-child(1) .score-input").value,
                determination: row.querySelector(".input-group:nth-child(2) .score-input").value
            };
        });
        localStorage.setItem("holesData", JSON.stringify(data));
    }
    
    // Helper function to build result string
    function buildHolesResultString() {
        const results = [];
        document.querySelectorAll(".assessee-row").forEach(row => {
            const assesseeNumber = row.dataset.number;
            const assesseeId = numberToIdMap[assesseeNumber];
            const teamwork = row.querySelector(".input-group:nth-child(1) .score-input").value;
            const determination = row.querySelector(".input-group:nth-child(2) .score-input").value;
            
            if (teamwork !== "0" || determination !== "0") {
                results.push(`${assesseeNumber}-${assesseeId}:${teamwork}-${determination}`);
            }
        });
        return results.join(",");
    }
    
    // Helper function to validate all inputs
    function validateInputs() {
        let isValid = true;
        document.querySelectorAll(".score-input").forEach(input => {
            if (input.value === "0") {
                isValid = false;
                input.style.borderColor = "#f44336";
            } else {
                input.style.borderColor = "#ddd";
            }
        });
        return isValid;
    }
    
    const gxTable = gxScoreTable(assesseesList, ["עבודת צוות", "נחישות ואגרסיביות"], resetButton); // gx-fix 2026-11-12
    backButton.addEventListener("click", () => {
        if (gxTable) gxTable.close(); // gx-fix 2026-11-12
        holesContainer.remove();
        backButton.remove();
        topButtonContainer.remove();
        activityNameDisplay.remove();
        instructionsUI.destroy();

        currentGame = null;
        displayMenu();
    });
    
    // Reset button event
    resetButton.addEventListener("click", () => {
        if (confirm("האם אתה בטוח שברצונך לאפס את כל הנתונים?")) {
            localStorage.removeItem("holesData");
            document.querySelectorAll(".score-input").forEach(input => {
                input.value = "0";
            });
        }
    });
    
    // Submit button event
    submitButton.addEventListener("click", async () => {
        if (!validateInputs()) {
            alert("יש לתת ציונים לכל המוערכים.");
            return;
        }
        
        const resultString = buildHolesResultString();
        console.log("resultString:", resultString);
        
        submitButton.disabled = true;
        submitButton.textContent = "שולח...";

        const succeeded =
            holesResubmitHeat != null
                ? await resubmitActivity(
                      currentTeamNumber,
                      currentTeamID,
                      "holes",
                      holesResubmitHeat,
                      resultString
                  )
                : await submitActivity(currentTeamNumber, currentTeamID, "holes", 1, resultString);

        if (succeeded) {
            showSuccessToast();

            localStorage.removeItem("holesData");

            if (holesResubmitHeat == null) {
                updateActivityNumber("holes", 1);
            }

            submitButton.disabled = false;
            submitButton.innerHTML = '<i class="fas fa-paper-plane"></i> שליחה';

            setTimeout(() => {
                holesContainer.remove();
                backButton.remove();
                topButtonContainer.remove();
                activityNameDisplay.remove();
                instructionsUI.destroy();

                currentGame = null;
                displayMenu();
            }, 2000);
        } else {
            submitButton.disabled = false;
            submitButton.innerHTML = '<i class="fas fa-paper-plane"></i> שליחה';
        }
    });
}

const FIELD_TASKS = {
    odt: {
        title: "ODT",
        help: "בוחרים תרגיל אחד לכל סבב: הולכת לוחם, צינור חול או רשת עכביש. לכל מוערך שני ציונים מ-1 עד 6: התמודדות עם לחץ ושינויים, והשתלבות בקבוצה.",
        params: [
            ["pressure", "התמודדות עם לחץ ושינויים"],
            ["integration", "השתלבות בקבוצה"],
        ],
    },
    rescue: {
        title: "הצלת יישוב",
        help: "לכל מוערך ציון אחד מ-1 עד 6: יכולות בין-אישיות.",
        params: [["interpersonal", "יכולות בין-אישיות"]],
    },
    gaza: {
        title: "כניסה לעזה",
        help: "לכל מוערך ציון אחד מ-1 עד 6: השתלבות בקבוצה.",
        params: [["integration", "השתלבות בקבוצה"]],
    },
    lectures: {
        title: "הרצאות",
        help: "לכל מוערך ציון אחד מ-1 עד 6: רוח לחימה ומוטיבציה.",
        params: [["spirit", "רוח לחימה ומוטיבציה"]],
    },
};

const ODT_TYPE_OPTIONS = [
    ["walker", "הולכת לוחם"],
    ["sandpipe", "צינור חול"],
    ["spiderweb", "רשת עכביש"],
];

function fieldTaskStorageKey(activityName) {
    return "fieldTaskData_" + activityName;
}

function chooseOdtType() {
    return new Promise((resolve) => {
        const overlay = document.createElement("div");
        overlay.className = "gx-picker"; // gx-fix 2026-11-12
        overlay.style.cssText = "position:fixed;inset:0;background:rgba(0,0,0,.45);display:flex;align-items:center;justify-content:center;z-index:10000;direction:rtl;";
        const box = document.createElement("div");
        box.className = "gx-picker__box"; // gx-fix 2026-11-12
        box.style.cssText = "background:#fff;padding:20px;border-radius:12px;min-width:260px;text-align:center;";
        const title = document.createElement("h3");
        title.textContent = "איזה תרגיל ODT מדרגים בסבב הזה?";
        box.appendChild(title);
        ODT_TYPE_OPTIONS.forEach(([id, label]) => {
            const button = document.createElement("button");
            button.className = "game-button gx-picker__opt"; // gx-fix 2026-11-12
            button.style.height = "64px";
            button.style.margin = "8px";
            button.textContent = label;
            button.addEventListener("click", () => {
                overlay.remove();
                resolve(id);
            });
            box.appendChild(button);
        });
        const cancel = document.createElement("button");
        cancel.textContent = "ביטול";
        cancel.className = "gx-picker__cancel"; // gx-fix 2026-11-12
        cancel.addEventListener("click", () => {
            overlay.remove();
            resolve(null);
        });
        box.appendChild(cancel);
        overlay.appendChild(box);
        document.body.appendChild(overlay);
    });
}

async function fetchFieldTaskFromServer(activityName, activityNumber, params) {
    const response = await fetch("https://misc-ten.vercel.app/get_team_activity_data", {
        method: "POST",
        headers: {
            "Content-Type": "application/json",
            Authorization: "Bearer " + GIBUSH_API_TOKEN,
        },
        body: JSON.stringify({
            team_number: String(currentTeamNumber),
            activity_names: activityName,
        }),
    });
    if (!response.ok) return {};
    const payload = await response.json();
    const teamData = getTeamDataFromActivityResponse(payload);
    const out = {};
    const heatKey = String(activityNumber);
    Object.keys(teamData || {}).forEach((assesseeNum) => {
        const heat = teamData[assesseeNum]?.[activityName]?.[heatKey];
        if (!heat || typeof heat !== "object") return;
        const row = {};
        params.forEach(([key]) => {
            const value = parseInt(heat[key], 10);
            if (value >= 1 && value <= 6) row[key] = String(value);
        });
        if (Object.keys(row).length === params.length) out[String(assesseeNum)] = row;
    });
    return out;
}

function fieldTaskLocalUsable(data, params) {
    if (!data || typeof data !== "object") return false;
    return assesseeNumbers.every((num) => {
        const row = data[String(num)];
        return params.every(([key]) => {
            const value = parseInt(row?.[key], 10);
            return value >= 1 && value <= 6;
        });
    });
}

async function openFieldTask(activityName) {
    const spec = FIELD_TASKS[activityName];
    if (!spec) return;
    let odtType = null;
    if (activityName === "odt") {
        odtType = await chooseOdtType();
        if (!odtType) {
            currentGame = null;
            displayMenu();
            return;
        }
    }

    showLoading();
    await syncActivityNumbers();
    hideLoading();
    const gameState = activityNumberMap || JSON.parse(localStorage.getItem("gameState") || "{}");
    const heats = gameState[activityName] || [];
    let resubmitHeat = null;
    const storageKey = fieldTaskStorageKey(activityName);

    const gxNewHeat = heats.length > 0 ? Math.max(...heats.map(Number)) + 1 : 1; // gx-fix 2026-11-12
    if (heats.length > 0 && activityName !== "odt") { // gx-fix 2026-11-12: ODT -> new heat per task
        if (!confirm("מקצה זה כבר הוגש. האם ברצונך לתקנו?")) {
            currentGame = null;
            displayMenu();
            return;
        }
        resubmitHeat = Math.max(...heats.map(Number));
        const fromLocal = JSON.parse(localStorage.getItem(storageKey) || "{}");
        if (!fieldTaskLocalUsable(fromLocal, spec.params)) {
            showLoading();
            let fetched = {};
            try {
                fetched = await fetchFieldTaskFromServer(activityName, resubmitHeat, spec.params);
            } catch (e) {
                console.error(e);
            } finally {
                hideLoading();
            }
            if (!fieldTaskLocalUsable(fetched, spec.params)) {
                alert("לא ניתן לטעון את נתוני המקצה מהשרת.");
                currentGame = null;
                displayMenu();
                return;
            }
            localStorage.setItem(storageKey, JSON.stringify(fetched));
        }
    }

    const activityNameDisplay = document.createElement("div");
    activityNameDisplay.className = "activity-name-banner";
    const typeLabel = odtType ? ODT_TYPE_OPTIONS.find((row) => row[0] === odtType)?.[1] : "";
    activityNameDisplay.textContent = typeLabel ? typeLabel + " – ODT" + (resubmitHeat == null ? " – מקצה " + gxNewHeat : "") : spec.title; // gx-fix 2026-11-12
    initialElement.appendChild(activityNameDisplay);

    const { topButtonContainer, backButton, resetButton, submitButton } = createGameTopToolbar(initialElement, {
        includeLoadPrevious: false,
    });
    const instructionsUI = createActivityInstructionsModal(initialElement, spec.help);
    const container = document.createElement("div");
    container.className = "holes-container";
    initialElement.appendChild(container);
    const list = document.createElement("div");
    list.className = "assessees-list";
    container.appendChild(list);
    const saved = JSON.parse(localStorage.getItem(storageKey) || "{}");

    function save() {
        const data = {};
        list.querySelectorAll(".assessee-row").forEach((row) => {
            const number = row.dataset.number;
            data[number] = {};
            spec.params.forEach(([key], index) => {
                data[number][key] = row.querySelectorAll(".score-input")[index].value;
            });
        });
        localStorage.setItem(storageKey, JSON.stringify(data));
    }

    assesseeNumbers.forEach((assesseeNumber) => {
        const row = document.createElement("div");
        row.className = "assessee-row";
        row.dataset.number = assesseeNumber;
        const groups = document.createElement("div");
        groups.className = "input-groups-container";
        spec.params.forEach(([key, label]) => {
            const group = document.createElement("div");
            group.className = "input-group";
            const name = document.createElement("div");
            name.className = "input-label"; // gx-fix 2026-11-12: card per assessee, like the pits screen
            name.textContent = label;
            const controls = document.createElement("div");
            controls.className = "input-container";
            const minus = document.createElement("button");
            minus.className = "input-button minus-button";
            minus.textContent = "−";
            const input = document.createElement("input");
            input.type = "number";
            input.className = "score-input";
            input.min = "0";
            input.max = "6";
            input.value = saved[assesseeNumber]?.[key] || "0";
            const plus = document.createElement("button");
            plus.className = "input-button plus-button";
            plus.textContent = "+";
            const clamp = () => {
                let value = parseInt(input.value, 10) || 0;
                if (value > 6) value = 6;
                if (value < 0) value = 0;
                input.value = String(value);
                input.style.borderColor = value > 0 ? "#ddd" : "#f44336";
                save();
            };
            input.addEventListener("input", clamp);
            minus.addEventListener("click", () => {
                input.value = String(Math.max(0, (parseInt(input.value, 10) || 0) - 1));
                clamp();
            });
            plus.addEventListener("click", () => {
                input.value = String(Math.min(6, (parseInt(input.value, 10) || 0) + 1));
                clamp();
            });
            controls.appendChild(minus);
            controls.appendChild(input);
            controls.appendChild(plus);
            group.appendChild(name);
            group.appendChild(controls);
            groups.appendChild(group);
        });
        row.appendChild(groups);
        const numberDiv = document.createElement("div"); // gx-fix 2026-11-12
        numberDiv.className = "assessee-number-holes";
        numberDiv.textContent = assesseeNumber;
        row.appendChild(numberDiv);
        list.appendChild(row);
    });

    function valid() {
        let ok = true;
        list.querySelectorAll(".score-input").forEach((input) => {
            const value = parseInt(input.value, 10) || 0;
            if (value < 1 || value > 6) {
                ok = false;
                input.style.borderColor = "#f44336";
            }
        });
        return ok;
    }

    function resultString() {
        const parts = [];
        list.querySelectorAll(".assessee-row").forEach((row) => {
            const number = row.dataset.number;
            const id = numberToIdMap[number];
            const scores = Array.from(row.querySelectorAll(".score-input")).map((input) => input.value);
            parts.push(number + "-" + id + ":" + scores.join("-"));
        });
        return parts.join(",");
    }

    function close() {
        container.remove();
        backButton.remove();
        topButtonContainer.remove();
        activityNameDisplay.remove();
        instructionsUI.destroy();
        currentGame = null;
        displayMenu();
    }

    const gxTable = gxScoreTable(list, spec.params.map((p) => p[1]), resetButton); // gx-fix 2026-11-12
    gxGuideBlock(container, activityName === "odt" ? odtType : activityName); // gx-fix 2026-11-12
    backButton.addEventListener("click", close);
    resetButton.addEventListener("click", () => {
        if (!confirm("האם אתה בטוח שברצונך לאפס את כל הנתונים?")) return;
        localStorage.removeItem(storageKey);
        list.querySelectorAll(".score-input").forEach((input) => {
            input.value = "0";
        });
    });
    submitButton.addEventListener("click", async () => {
        if (!valid()) {
            alert("יש לתת ציונים לכל המוערכים.");
            return;
        }
        submitButton.disabled = true;
        submitButton.textContent = "שולח...";
        const extra = odtType ? { odt_type: odtType } : undefined;
        const succeeded = resubmitHeat != null
            ? await resubmitActivity(currentTeamNumber, currentTeamID, activityName, resubmitHeat, resultString(), extra)
            : await submitActivity(currentTeamNumber, currentTeamID, activityName, activityName === "odt" ? gxNewHeat : 1, resultString(), extra); // gx-fix 2026-11-12
        submitButton.disabled = false;
        submitButton.innerHTML = '<i class="fas fa-paper-plane"></i> שליחה';
        if (!succeeded) {
            alert("השליחה נכשלה.");
            return;
        }
        showSuccessToast();
        localStorage.removeItem(storageKey);
        if (resubmitHeat == null) updateActivityNumber(activityName, activityName === "odt" ? gxNewHeat : 1); // gx-fix 2026-11-12
        close();
    });
}

function encodeWavPcm16(samples, sampleRate) {
    const buffer = new ArrayBuffer(44 + samples.length * 2);
    const view = new DataView(buffer);
    const write = (offset, text) => {
        for (let i = 0; i < text.length; i++) view.setUint8(offset + i, text.charCodeAt(i));
    };
    write(0, "RIFF");
    view.setUint32(4, 36 + samples.length * 2, true);
    write(8, "WAVE");
    write(12, "fmt ");
    view.setUint32(16, 16, true);
    view.setUint16(20, 1, true);
    view.setUint16(22, 1, true);
    view.setUint32(24, sampleRate, true);
    view.setUint32(28, sampleRate * 2, true);
    view.setUint16(32, 2, true);
    view.setUint16(34, 16, true);
    write(36, "data");
    view.setUint32(40, samples.length * 2, true);
    let offset = 44;
    for (let i = 0; i < samples.length; i++, offset += 2) {
        const sample = Math.max(-1, Math.min(1, samples[i]));
        view.setInt16(offset, sample < 0 ? sample * 0x8000 : sample * 0x7fff, true);
    }
    return new Blob([buffer], { type: "audio/wav" });
}

function resampleTo16k(input, fromRate) {
    if (fromRate === 16000) return input;
    const length = Math.max(1, Math.round(input.length * 16000 / fromRate));
    const out = new Float32Array(length);
    const ratio = fromRate / 16000;
    for (let i = 0; i < length; i++) {
        const pos = i * ratio;
        const idx = Math.floor(pos);
        const frac = pos - idx;
        const a = input[idx] || 0;
        const b = input[Math.min(idx + 1, input.length - 1)] || a;
        out[i] = a + (b - a) * frac;
    }
    return out;
}

/* gx-fix 2026-11-12 (copy-3 test page only): sacks continuous recording on the owner's Flow-HE server
   (ivrit.ai on RunPod via flow-he-api on Vercel), a chunk after every 1s of silence. No fallback to the old server. */
var FLOWHE_TRANSCRIBE_URL = "https://flow-he-api.vercel.app/api/transcribe";
var FLOWHE_WEB_TOKEN = "ekhHVDw3GPShflCeMCSgKcU22I_FbgHT";
async function transcribeSacksChunk(wavBlob) {
    const base64Audio = await raceAudioBlobToBase64(wavBlob);
    const t0 = Date.now();
    const response = await fetch(FLOWHE_TRANSCRIBE_URL, {
        method: "POST",
        headers: { "Content-Type": "application/json", Authorization: "Bearer " + FLOWHE_WEB_TOKEN },
        body: JSON.stringify({ audio_blob: base64Audio, method: "ivrit", language: "he", wait_s: 25 }),
    });
    const result = await response.json().catch(() => ({}));
    if (!response.ok || typeof result.transcription !== "string") throw new Error("flow-he " + response.status + " " + (result.error || result.status || ""));
    console.log("sacks flow-he (" + (Date.now() - t0) + "ms):", result.transcription);
    return { transcription: result.transcription, segments: result.segments || [], method: "flow-he" };
}
/* gx-fix 2026-11-12 v7 (copy-3): sacks voice recorder.
   v7: each number gets its own time inside a stretch of speech (spread over the server's segment times), so the
   playback moves from tile to tile instead of jumping per stretch; the length shown is the measured one (the
   browser misreads it for this audio); no explanation line, only the tiles with their times.
   v6: no audio bar: tapping a mark plays from it, ▶/⏸ on the recording; the current mark is filled dark and the row
   scrolls by itself (only sideways); a line under the row says what the current mark is and why it is marked
   (said again after N s, not transcribed, no number…); everything stays inside the phone width.
   v5: every finished recording is also uploaded to the owner's server (gibush-rec on the Bluehost VPS), and the list
   shows the phone's recordings together with the server's, so the heat's recordings open from any device (also when
   editing a heat). Delete removes it from both.
   Top: a live status bar (recording dot, timer, microphone level, state: listening / transcribing / server slow /
   no voice / microphone stopped). Every number that is said is counted, also when the same number comes twice in a
   row; a quick repeat (under 8s) is only marked in the "recent actions" strip so the assessor can check it.
   Bottom (under "recent actions"): the recordings of this heat, kept on this phone (IndexedDB) per team + heat.
   Reset does not touch them; each recording has its own delete. Opening a recording plays it next to the row of
   everything that was marked during it (voice, hand taps, minus, failures), and the row follows the playback.
   While recording, numbers heard while a recording is being played back are not counted (they come from the speaker). */
function gxSacksLiveCss() {
    if (document.getElementById("gx-sacks-live-css")) return;
    const st = document.createElement("style");
    st.id = "gx-sacks-live-css";
    st.textContent = `
.gx-sl{direction:rtl;margin:8px 0 10px;padding:10px 12px;border:1px solid var(--gx-line,#d9ddd6);border-radius:14px;background:var(--gx-surface,#fff);color:var(--gx-ink,#141a15);font-family:inherit}
.gx-sl[hidden]{display:none!important}
.gx-sl__row{display:flex;align-items:center;gap:10px;flex-wrap:wrap}
.gx-sl__dot{width:12px;height:12px;border-radius:50%;background:var(--gx-mut,#879187);flex:0 0 auto}
.gx-sl.is-rec .gx-sl__dot{background:#e53935;animation:gxslPulse 1.2s ease-in-out infinite}
@keyframes gxslPulse{0%,100%{box-shadow:0 0 0 0 rgba(229,57,53,.55)}50%{box-shadow:0 0 0 7px rgba(229,57,53,0)}}
@media (prefers-reduced-motion:reduce){.gx-sl.is-rec .gx-sl__dot{animation:none}}
.gx-sl__time{font-variant-numeric:tabular-nums;font-weight:700;font-size:18px;min-width:52px}
.gx-sl__meter{flex:1 1 90px;height:8px;border-radius:6px;background:var(--gx-surface-2,#eef0ec);overflow:hidden;min-width:70px}
.gx-sl__lvl{height:100%;width:0;background:var(--gx-accent,#116311);transition:width .12s linear}
.gx-sl__state{font-size:14px;font-weight:600;width:100%}
.gx-sl__state.is-ok{color:var(--gx-accent,#116311)}
.gx-sl__state.is-warn{color:#b26a00}
.gx-sl__state.is-bad{color:#c62828}
:root[data-gx-theme="dark"] .gx-sl__state.is-warn{color:#ffb74d}
:root[data-gx-theme="dark"] .gx-sl__state.is-bad{color:#ff6b6b}
.sacks-history-chip.gx-hchip-warn{outline:2px dashed #e0a100;outline-offset:1px}
.assessee-card.gx-voice-hit .assessee-ball{box-shadow:0 0 0 4px var(--gx-accent,#116311)!important;transition:box-shadow .2s}
.gx-recs{direction:rtl;margin:14px 0 8px;width:100%;max-width:100%;min-width:0;box-sizing:border-box;overflow:hidden}
.gx-recs__title{font-size:14px;font-weight:700;color:var(--gx-ink,#141a15);margin-bottom:6px}
.gx-recs__empty{font-size:13px;color:var(--gx-mut,#5d665e)}
.gx-rec{border:1px solid var(--gx-line,#d9ddd6);border-radius:12px;background:var(--gx-surface,#fff);margin-bottom:8px;overflow:hidden;min-width:0;max-width:100%}
.gx-rec__head{display:flex;align-items:center;gap:8px;padding:8px 10px}
.gx-rec__open{flex:1 1 auto;display:flex;align-items:center;gap:8px;background:none;border:0;padding:0;color:var(--gx-ink,#141a15);font:inherit;text-align:right;cursor:pointer;min-height:36px}
.gx-rec__open b{font-weight:700}
.gx-rec__open small{color:var(--gx-mut,#5d665e);font-size:12px}
.gx-rec__play{width:34px;height:34px;border-radius:50%;background:var(--gx-accent,#116311);color:#fff;display:inline-flex;align-items:center;justify-content:center;flex:0 0 auto;font-size:13px}
:root[data-gx-theme="dark"] .gx-rec__play{color:#0b1a0d}
.gx-rec__live{color:#e53935;font-weight:700;font-size:12px}
.gx-rec__del{background:none;border:1px solid var(--gx-line,#d9ddd6);color:var(--gx-mut,#5d665e);border-radius:10px;min-width:36px;height:36px;font-size:15px;cursor:pointer}
.gx-rec__body{padding:0 10px 10px}
.gx-rec__body{min-width:0}
.gx-rec__ctl{display:flex;align-items:center;gap:10px;margin-top:2px}
.gx-rec__pp{min-width:44px;height:36px;border-radius:10px;border:1px solid var(--gx-line,#d9ddd6);background:var(--gx-surface-2,#eef0ec);color:var(--gx-ink,#141a15);font:inherit;font-weight:700;font-size:15px;cursor:pointer}
.gx-rec__clock{font-variant-numeric:tabular-nums;color:var(--gx-mut,#5d665e);font-size:13px;direction:ltr}
.gx-rec__now{font-size:13px;line-height:1.35;min-height:2.7em;margin-top:6px;color:var(--gx-ink,#141a15)}
.gx-rec__now b{font-weight:700}
.gx-toast{position:fixed;left:50%;bottom:22px;transform:translateX(-50%);max-width:calc(100vw - 32px);box-sizing:border-box;background:var(--gx-ink,#141a15);color:var(--gx-surface,#fff);padding:10px 14px;border-radius:12px;font-size:14px;z-index:10050;direction:rtl;box-shadow:0 6px 20px rgba(0,0,0,.25)}
.gx-rec__marks{display:flex;gap:6px;overflow-x:auto;overscroll-behavior-x:contain;-webkit-overflow-scrolling:touch;padding:8px 2px 4px;scrollbar-width:thin;max-width:100%;min-width:0}
.gx-mk{flex:0 0 auto;display:flex;flex-direction:column;align-items:center;padding:4px 9px;border-radius:10px;border:0;font:inherit;line-height:1.15;cursor:pointer;background:var(--gx-accent-soft,#e3f1e3);color:var(--gx-accent-soft-ink,#0c4a0c);opacity:.55;transition:opacity .2s,transform .2s}
.gx-mk b{font-size:16px;font-weight:700}
.gx-mk small{font-size:11px;font-variant-numeric:tabular-nums}
.gx-mk.is-past{opacity:1}
.gx-mk.is-now{opacity:1;background:var(--gx-ink,#141a15)!important;color:var(--gx-surface,#fff)!important;outline:0!important}
.gx-mk.k-manual{outline:1px solid var(--gx-accent,#116311)}
.gx-mk.k-minus,.gx-mk.k-fail{background:rgba(198,40,40,.12);color:#c62828}
:root[data-gx-theme="dark"] .gx-mk.k-minus,:root[data-gx-theme="dark"] .gx-mk.k-fail{color:#ff8a80}
.gx-mk.k-none,.gx-mk.k-skip,.gx-mk.k-out,.gx-mk.k-reset{background:var(--gx-surface-2,#eef0ec);color:var(--gx-mut,#5d665e)}
.gx-mk.k-dup{outline:2px dashed #e0a100}
.gx-rec__legend{font-size:12px;color:var(--gx-mut,#5d665e);margin-top:4px}
`;
    document.head.appendChild(st);
}

function gxSacksWarmup() {
    try {
        const sr = 16000, s = new Float32Array(sr / 2);
        raceAudioBlobToBase64(encodeWavPcm16(s, sr)).then((b64) => fetch(FLOWHE_TRANSCRIBE_URL, {
            method: "POST",
            headers: { "Content-Type": "application/json", Authorization: "Bearer " + FLOWHE_WEB_TOKEN },
            body: JSON.stringify({ audio_blob: b64, method: "ivrit", language: "he", async: true }),
        })).catch(() => {});
    } catch (e) { /* ignore */ }
}

/* recordings on this phone: IndexedDB "gx-sacks-rec", one row per recording {id, key, startedAt, dur, mime, blob, events} */
var gxRecDb = (function () {
    let dbp = null;
    function open() {
        if (dbp) return dbp;
        dbp = new Promise((res, rej) => {
            const r = indexedDB.open("gx-sacks-rec", 1);
            r.onupgradeneeded = () => {
                const os = r.result.createObjectStore("recs", { keyPath: "id", autoIncrement: true });
                os.createIndex("key", "key");
            };
            r.onsuccess = () => res(r.result);
            r.onerror = () => rej(r.error);
        });
        try { if (navigator.storage && navigator.storage.persist) navigator.storage.persist(); } catch (e) { /* ignore */ }
        return dbp;
    }
    function tx(mode, fn) {
        return open().then((db) => new Promise((res, rej) => {
            const t = db.transaction("recs", mode);
            const out = fn(t.objectStore("recs"));
            t.oncomplete = () => res(out && out.result !== undefined ? out.result : out);
            t.onerror = () => rej(t.error);
        }));
    }
    return {
        put: (rec) => tx("readwrite", (s) => s.put(rec)),
        del: (id) => tx("readwrite", (s) => s.delete(id)),
        list: (key) => open().then((db) => new Promise((res, rej) => {
            const q = db.transaction("recs").objectStore("recs").index("key").getAll(key);
            q.onsuccess = () => res((q.result || []).sort((a, b) => a.startedAt - b.startedAt));
            q.onerror = () => rej(q.error);
        })),
    };
})();

var GX_REC_URL = "https://rec.129-121-137-125.sslip.io/rec/";
var GX_REC_TOKEN = "KSACNdWydugzIy_IyGLLh-y357G4Rp88W0z2TVMX";
var gxRecServer = {
    h: () => ({ Authorization: "Bearer " + GX_REC_TOKEN }),
    u: (key, rid, part) => GX_REC_URL + encodeURIComponent(key) + (rid ? "/" + encodeURIComponent(rid) + (part ? "/" + part : "") : ""),
    async list(key) {
        const r = await fetch(gxRecServer.u(key), { headers: gxRecServer.h() });
        if (!r.ok) throw new Error("list " + r.status);
        return r.json();
    },
    async upload(rec) {
        const meta = { startedAt: rec.startedAt, dur: rec.dur, mime: rec.mime, events: rec.events || [] };
        let r = await fetch(gxRecServer.u(rec.key, rec.rid, "audio"), { method: "PUT", headers: Object.assign({ "Content-Type": "application/octet-stream" }, gxRecServer.h()), body: rec.blob });
        if (!r.ok) throw new Error("audio " + r.status);
        r = await fetch(gxRecServer.u(rec.key, rec.rid, "meta"), { method: "PUT", headers: Object.assign({ "Content-Type": "application/json" }, gxRecServer.h()), body: JSON.stringify(meta) });
        if (!r.ok) throw new Error("meta " + r.status);
    },
    async audio(key, rid) {
        const r = await fetch(gxRecServer.u(key, rid, "audio"), { headers: gxRecServer.h() });
        if (!r.ok) throw new Error("audio " + r.status);
        return r.blob();
    },
    async del(key, rid) {
        const r = await fetch(gxRecServer.u(key, rid), { method: "DELETE", headers: gxRecServer.h() });
        if (!r.ok) throw new Error("delete " + r.status);
    },
};
function gxToast(text) {
    try {
        document.querySelectorAll(".gx-toast").forEach((x) => x.remove());
        const d = document.createElement("div");
        d.className = "gx-toast";
        d.textContent = text;
        document.body.appendChild(d);
        setTimeout(() => d.remove(), 4200);
    } catch (e) { /* ignore */ }
}
function gxRid() {
    try { if (crypto.randomUUID) return crypto.randomUUID().replace(/-/g, ""); } catch (e) { /* ignore */ }
    return Date.now().toString(36) + Math.random().toString(36).slice(2, 12);
}

function attachSacksRecorder(actionsRow, resetButton, onNumber, setSubmitBlocked, heatNumber) {
    gxSacksLiveCss();
    const recKey = "sacks|" + String(currentTeamNumber) + "|" + String(heatNumber == null ? "" : heatNumber);
    const button = document.createElement("button");
    button.type = "button";
    button.className = "undo-button undo-button--toolbar record-button--toolbar";
    button.textContent = "הקלטה";
    actionsRow.insertBefore(button, resetButton);

    /* status bar under the toolbar */
    const panel = document.createElement("div");
    panel.className = "gx-sl";
    panel.hidden = true;
    panel.setAttribute("aria-live", "polite");
    panel.innerHTML = '<div class="gx-sl__row"><span class="gx-sl__dot"></span><span class="gx-sl__time">0:00</span>' +
        '<div class="gx-sl__meter" title="עוצמת המיקרופון"><div class="gx-sl__lvl"></div></div></div>' +
        '<div class="gx-sl__row"><span class="gx-sl__state"></span></div>';
    const host = actionsRow.parentElement && actionsRow.parentElement !== document.body ? actionsRow.parentElement : actionsRow;
    host.parentNode.insertBefore(panel, host.nextSibling);
    const elTime = panel.querySelector(".gx-sl__time");
    const elLvl = panel.querySelector(".gx-sl__lvl");
    const elState = panel.querySelector(".gx-sl__state");

    /* recordings of this heat, under "recent actions" */
    const recs = document.createElement("div");
    recs.className = "gx-recs";
    recs.innerHTML = '<div class="gx-recs__title">הקלטות המקצה</div><div class="gx-recs__list"><span class="gx-recs__empty">טוען…</span></div>';
    const recList = recs.querySelector(".gx-recs__list");
    let placed = false;
    function placeRecs() {
        if (placed) return;
        const hs = document.querySelector(".sacks-history-section");
        if (hs && hs.parentNode) { hs.parentNode.insertBefore(recs, hs.nextSibling); placed = true; watchCounters(); renderRecs(); }
    }
    setTimeout(placeRecs, 0);
    setTimeout(placeRecs, 600);

    let recording = false;
    let pending = 0;
    let audioContext = null;
    let processor = null;
    let stream = null;
    let chunker = null;
    let wakeLock = null;
    let ticker = null;
    let mr = null, parts = [], mime = "";
    let cur = null;               /* the recording being made: {id, key, startedAt, dur, mime, blob, events} */
    let saveTimer = null;
    const inflight = [];
    const roster = new Set((assesseeNumbers || []).map(String));

    let t0 = 0, lastFrameAt = 0, lastVoiceAt = 0, level = 0, recognised = 0;
    let lastError = "", lastErrorAt = 0;
    let seqNext = 0, seqRelease = 0;
    let voiceApplyDepth = 0;
    let uploadTimer = null;
    let counterObserver = null;
    const done = new Map();
    const started = new Map();
    const lastSeenAt = new Map();
    const playSpans = [];          /* [from, to] in recording seconds while something was played back */
    let playingNow = null;
    function duringPlayback(t) {
        return playSpans.some(([a, b]) => a <= t && (b == null || t < b));
    }

    const fmt = (sec) => { sec = Math.max(0, Math.floor(sec)); return Math.floor(sec / 60) + ":" + String(sec % 60).padStart(2, "0"); };
    const range = (a, b) => "⁦" + fmt(a) + "–" + fmt(b) + "⁩";
    const recNow = () => (Date.now() - t0) / 1000;

    if (!window.__gxHchipToast) {
        window.__gxHchipToast = 1;
        document.addEventListener("click", (e) => {
            const c = e.target && e.target.closest ? e.target.closest(".gx-hchip-warn") : null;
            if (c && c.title) gxToast(c.title);
        });
    }

    function setState(text, kind) {
        elState.textContent = text;
        elState.className = "gx-sl__state is-" + kind;
    }

    function logEvent(ev) {
        if (!cur) return;
        cur.events.push(ev);
        cur.events.sort((a, b) => a.t - b.t);
        refreshOpenMarks();
    }

    /* every lap change on the cards while recording: voice (logged by us), hand tap (+), long-press minus (−), reset */
    let counterVals = new Map();
    function snapshotCounters() {
        counterVals = new Map();
        document.querySelectorAll(".assessee-card[data-number]").forEach((c) => {
            counterVals.set(c.dataset.number, parseInt((c.querySelector(".lap-counter") || {}).textContent) || 0);
        });
    }
    function watchCounters() {
        snapshotCounters();
        const box = document.querySelector(".sacks-container") || document.body;
        try {
            if (counterObserver) counterObserver.disconnect();
            counterObserver = new MutationObserver(() => {
                const changes = [];
                document.querySelectorAll(".assessee-card[data-number]").forEach((c) => {
                    const n = c.dataset.number, v = parseInt((c.querySelector(".lap-counter") || {}).textContent) || 0;
                    const was = counterVals.has(n) ? counterVals.get(n) : v;
                    if (v !== was) changes.push({ n, d: v - was });
                    counterVals.set(n, v);
                });
                if (!changes.length || voiceApplyDepth > 0 || !recording) return;
                const t = recNow();
                const drops = changes.filter((c) => c.d < 0);
                if (drops.length > 2 && drops.length === changes.length) { logEvent({ t, n: "איפוס", kind: "reset" }); return; }
                changes.forEach((c) => {
                    for (let i = 0; i < Math.abs(c.d); i++) logEvent({ t, n: c.n, kind: c.d > 0 ? "manual" : "minus" });
                });
            });
            counterObserver.observe(box, { subtree: true, childList: true, characterData: true });
        } catch (e) { /* ignore */ }
    }

    function markHistoryChip(num, gap) {
        try {
            const chips = document.querySelectorAll(`.sacks-history-chip--inc[data-number="${num}"]`);
            const c = chips[chips.length - 1];
            if (c) { c.classList.add("gx-hchip-warn"); c.title = num + " נאמר שוב אחרי " + gap + " שנ׳ ונספר פעמיים. אם זו טעות: לחיצה ארוכה על הכדור מורידה הקפה. אפשר לשמוע ב\"הקלטות המקצה\"."; }
        } catch (e) { /* ignore */ }
    }

    function countVoice(num, sec, heard) {
        const prev = lastSeenAt.get(num);
        const dup = prev != null && sec - prev < 8;
        const gap = dup ? Math.max(1, Math.round(sec - prev)) : null;
        lastSeenAt.set(num, sec);
        voiceApplyDepth += 1;
        try { onNumber(num); } finally { setTimeout(() => { voiceApplyDepth -= 1; }, 0); }
        const card = document.querySelector(`.assessee-card[data-number="${num}"]`);
        if (card) counterVals.set(num, parseInt((card.querySelector(".lap-counter") || {}).textContent) || 0);
        recognised += 1;
        logEvent(dup ? { t: sec, n: num, kind: "dup", gap, text: heard } : { t: sec, n: num, kind: "voice", text: heard });
        if (dup) markHistoryChip(num, gap);
        if (card) {
            card.classList.add("gx-voice-hit");
            setTimeout(() => card.classList.remove("gx-voice-hit"), 900);
        }
        try { if (navigator.vibrate) navigator.vibrate(35); } catch (e) { /* ignore */ }
    }

    function applyChunk(r) {
        const t = r.start + 0.2;
        if (r.failed) { logEvent({ t, n: "✕", kind: "fail" }); return; }
        if (!r.numbers.length) {
            if ((r.text || "").replace(/[\s.,!?…-]/g, "")) logEvent({ t, n: "…", kind: "none", text: r.text });
            return;
        }
        (r.items && r.items.length ? r.items : r.numbers.map((num) => ({ num, t }))).forEach((it) => {
            if (!roster.has(it.num)) { logEvent({ t: it.t, n: it.num, kind: "out" }); return; }
            if (duringPlayback(it.t)) { logEvent({ t: it.t, n: it.num, kind: "skip", text: "מההשמעה" }); return; }
            countVoice(it.num, it.t, r.text);
        });
    }

    function releaseInOrder() {
        while (done.has(seqRelease)) {
            const r = done.get(seqRelease);
            done.delete(seqRelease);
            if (r) applyChunk(r);
            seqRelease += 1;
        }
    }

    function refresh() {
        button.textContent = recording ? "עצירת הקלטה" : "הקלטה";
        button.classList.toggle("is-recording", recording);
        panel.classList.toggle("is-rec", recording);
        setSubmitBlocked(recording || pending > 0, recording ? "עוצרים את ההקלטה לפני שליחה." : "ממתינים שהתמלול יחזור.");
    }

    function tick() {
        const now = Date.now();
        if (recording) elTime.textContent = fmt((now - t0) / 1000);
        elLvl.style.width = recording ? Math.min(100, Math.round(Math.sqrt(level) * 200)) + "%" : "0%";
        let oldest = 0;
        started.forEach((t) => { oldest = Math.max(oldest, now - t); });
        if (recording) {
            const track = stream && stream.getAudioTracks()[0];
            if (audioContext && audioContext.state === "suspended") { try { audioContext.resume(); } catch (e) { /* ignore */ } }
            if ((track && track.readyState === "ended") || (audioContext && audioContext.state === "closed")) setState("המיקרופון נסגר. לעצור ולהתחיל הקלטה מחדש", "bad");
            else if (now - lastFrameAt > 2500) setState("ההקלטה לא מקבלת קול מהמכשיר (" + Math.round((now - lastFrameAt) / 1000) + " שנ׳). לעצור ולהתחיל מחדש", "bad");
            else if (lastError && now - lastErrorAt < 8000) setState(lastError, "bad");
            else if (playingNow) setState("מקליט · בזמן ההשמעה מספרים לא נספרים", "warn");
            else if (oldest > 12000) setState("השרת מתעכב (" + Math.round(oldest / 1000) + " שנ׳). ההקלטה ממשיכה, שום דבר לא הולך לאיבוד", "warn");
            else if (now - lastVoiceAt > 20000) setState("מקליט, אבל לא נשמע דיבור " + Math.round((now - lastVoiceAt) / 1000) + " שנ׳", "warn");
            else setState(pending ? "מקליט · " + (pending === 1 ? "קטע אחד" : pending + " קטעים") + " בתמלול" : "מקליט ומקשיב", "ok");
        } else if (pending) {
            setState("ההקלטה נעצרה · מסיים לתמלל " + (pending === 1 ? "קטע אחרון" : pending + " קטעים") + "…", oldest > 12000 ? "warn" : "ok");
        } else if (t0) {
            setState("ההקלטה הסתיימה ונשמרה למטה · " + (recognised === 1 ? "הקפה אחת נספרה" : recognised + " הקפות נספרו") + " מהקול", "ok");
            if (ticker) { clearInterval(ticker); ticker = null; }
        }
    }

    async function sendChunk(chunk, seq) {
        const start = chunk.start || 0;
        if (!chunk.audio || !chunk.audio.length || isSilent(chunk.audio)) { done.set(seq, null); releaseInOrder(); return; }
        const end = start + chunk.audio.length / 16000;
        pending += 1;
        started.set(seq, Date.now());
        refresh();
        const wav = encodeWavPcm16(chunk.audio, 16000);
        let numbers = null, text = "", items = [];
        const toNums = (s) => normalizeRaceTranscript(s || "", currentTeamNumber, assesseeNumbers).split(/\s+/).filter(Boolean).map(String);
        for (let attempt = 0; attempt < 3 && numbers == null; attempt++) {
            try {
                const result = await transcribeSacksChunk(wav);
                text = result.transcription || "";
                numbers = toNums(text);
                /* a time for every number: spread evenly over the segment it was said in (counting is said at a
                   steady pace); without segment times, over the whole piece */
                items = [];
                const segs = (result.segments || []).filter((s) => s && s.text && isFinite(+s.start) && isFinite(+s.end) && +s.end >= +s.start);
                const segNums = segs.map((s) => toNums(s.text));
                if (segs.length && segNums.reduce((a, b) => a + b.length, 0) === numbers.length) {
                    segs.forEach((s, k) => {
                        const n = segNums[k].length, a = +s.start, b = Math.max(+s.end, a + 0.3 * n);
                        segNums[k].forEach((num, i) => items.push({ num, t: start + a + (b - a) * (i + 0.5) / n }));
                    });
                } else {
                    const len = chunk.audio.length / 16000;
                    numbers.forEach((num, i) => items.push({ num, t: start + len * (i + 0.5) / numbers.length }));
                }
            } catch (error) {
                console.error("sacks transcription attempt failed", error);
            }
        }
        pending -= 1;
        started.delete(seq);
        if (numbers == null) {
            lastError = "קטע " + range(start, end) + " לא תומלל. אפשר לשמוע אותו בהקלטה למטה ולסמן ידנית";
            lastErrorAt = Date.now();
            try { if (navigator.vibrate) navigator.vibrate([80, 60, 80]); } catch (e) { /* ignore */ }
        }
        done.set(seq, { start, numbers: numbers || [], items, text, failed: numbers == null });
        releaseInOrder();
        refresh();
        tick();
    }

    function enqueue(chunk) {
        if (!chunk) return;
        const job = sendChunk(chunk, seqNext++);
        inflight.push(job);
        job.finally(() => {
            const index = inflight.indexOf(job);
            if (index >= 0) inflight.splice(index, 1);
        });
    }

    /* ---------- saving ---------- */
    function currentBlob() { return new Blob(parts, { type: mime || "audio/webm" }); }
    async function saveCurrent(final) {
        if (!cur) return;
        try {
            cur.blob = currentBlob();
            cur.mime = mime;
            if (recording) cur.dur = recNow();
            cur.live = !final;
            const id = await gxRecDb.put(cur);
            if (cur.id == null) cur.id = id;
            if (final) {
                const saved = cur;
                cur = null;
                parts = [];
                renderRecs();
                uploadOne(saved);
                return;
            }
            const el = recList.querySelector(`.gx-rec[data-id="${cur.id}"]`);
            if (el) el.querySelector(".gx-rec__open small").textContent = recMeta(cur);
            else renderRecs();
        } catch (e) { console.error("gx sacks: saving the recording failed", e); }
    }

    /* ---------- recordings list + synced marks ---------- */
    const kindLabel = { voice: "", dup: "חזר שוב", manual: "ידני", minus: "הורדה", fail: "לא תומלל", none: "בלי מספר", skip: "לא נספר", out: "לא בצוות", reset: "" };
    let openId = null, openAudio = null, openMarks = null, openUrl = null;

    function describe(ev) {
        const heard = ev.text && ev.text.trim() ? " · נשמע: \"" + ev.text.trim() + "\"" : "";
        switch (ev.kind) {
            case "voice": return "נספר מהקול" + heard;
            case "dup": return "נאמר שוב אחרי " + (ev.gap || "כמה") + " שנ׳ ונספר שוב. לבדוק שזו לא כפילות" + heard;
            case "manual": return "סומן ידנית (לחיצה על הכדור)";
            case "minus": return "הורדת הקפה ידנית";
            case "fail": return "הקטע הזה לא תומלל (אין קליטה?). להקשיב ולסמן ידנית אם נאמר מספר";
            case "none": return "נשמע דיבור בלי מספר" + heard;
            case "out": return "מספר שלא בצוות. לא נספר" + heard;
            case "skip": return "נשמע בזמן השמעה של הקלטה. לא נספר" + heard;
            case "reset": return "איפוס של כל הספירה";
            default: return "";
        }
    }
    let openEvents = [], openNow = null, openClock = null, openPP = null, openDur = 0;
    function showNow(ev) {
        if (!openNow) return;
        if (!ev) { openNow.textContent = "לחיצה על סימון משמיעה מהרגע הזה. ▶ משמיע מההתחלה."; return; }
        openNow.innerHTML = "<b></b> ";
        openNow.querySelector("b").textContent = fmt(ev.t) + " · " + (ev.kind === "minus" ? "−" : "") + ev.n;
        openNow.appendChild(document.createTextNode(describe(ev)));
    }

    function marksFor(rec, box) {
        openEvents = rec.events || [];
        box.innerHTML = "";
        (rec.events || []).forEach((ev) => {
            const m = document.createElement("button");
            m.type = "button";
            m.className = "gx-mk k-" + ev.kind;
            m.dataset.t = String(ev.t);
            m.innerHTML = "<b></b><small></small>";
            m.querySelector("b").textContent = (ev.kind === "minus" ? "−" : "") + ev.n;
            m.querySelector("small").textContent = fmt(ev.t) + (kindLabel[ev.kind] ? " · " + kindLabel[ev.kind] : "");
            if (ev.text) m.title = "נשמע: " + ev.text;
            m.addEventListener("click", () => {
                showNow(ev);
                if (openAudio) { openAudio.currentTime = Math.max(0, ev.t - 1); openAudio.play().catch(() => {}); }
            });
            box.appendChild(m);
        });
        if (!box.children.length) box.innerHTML = '<span class="gx-recs__empty">לא סומן כלום בזמן ההקלטה הזו</span>';
    }

    function followPlayback() {
        if (!openAudio || !openMarks || openAudio.__gxFixing) return;
        const now = openAudio.currentTime;
        let last = null, lastIdx = -1;
        openMarks.querySelectorAll(".gx-mk").forEach((m, i) => {
            const t = parseFloat(m.dataset.t);
            const past = t <= now + 0.1; /* gx-fix 2026-11-13: lights up as the number is said (was 1.2s early) */
            m.classList.toggle("is-past", past);
            if (past) { last = m; lastIdx = i; }
        });
        const prev = openMarks.querySelector(".gx-mk.is-now");
        if (prev !== last) {
            if (prev) prev.classList.remove("is-now");
            if (last) {
                last.classList.add("is-now");
                showNow(openEvents[lastIdx]);
                /* scroll only the row, sideways, so the current mark is in the middle */
                const br = openMarks.getBoundingClientRect(), mr = last.getBoundingClientRect();
                openMarks.scrollBy({ left: (mr.left + mr.width / 2) - (br.left + br.width / 2), behavior: "smooth" });
            }
        }
        if (openClock) openClock.textContent = fmt(Math.min(now, openDur || now)) + " / " + fmt(openDur || now);
    }

    function refreshOpenMarks() {
        if (openId != null && cur && openId === cur.id && openMarks) { marksFor(cur, openMarks); followPlayback(); }
    }

    function closeOpen() {
        if (openAudio) { try { openAudio.pause(); } catch (e) { /* ignore */ } }
        if (openUrl) URL.revokeObjectURL(openUrl);
        if (playingNow) { playingNow[1] = recording ? recNow() : playingNow[1]; playingNow = null; }
        openId = null; openAudio = null; openMarks = null; openUrl = null; openNow = null; openClock = null; openPP = null; openEvents = [];
    }

    async function openRec(rec, body) {
        closeOpen();
        openId = rec.id;
        body.innerHTML = "";
        const isLive = cur && rec.id === cur.id;
        if (!isLive && !rec.blob && rec.remote) {
            body.innerHTML = '<span class="gx-recs__empty">טוען את ההקלטה מהשרת…</span>';
            try { rec.blob = await gxRecServer.audio(rec.key, rec.rid); } catch (e) {
                body.innerHTML = '<span class="gx-recs__empty">לא הצלחתי לטעון את ההקלטה מהשרת. אין קליטה?</span>';
                return;
            }
            if (openId !== rec.id) return;
            body.innerHTML = "";
        }
        const blob = isLive ? currentBlob() : rec.blob;
        const a = document.createElement("audio");
        a.preload = "metadata";
        openUrl = URL.createObjectURL(blob);
        a.src = openUrl;
        /* recorded webm has no duration in its header: jump to the end once so the seek bar works */
        a.addEventListener("loadedmetadata", () => {
            if (a.duration === Infinity) {
                a.__gxFixing = true;
                const back = () => { a.removeEventListener("timeupdate", back); a.currentTime = 0; setTimeout(() => { a.__gxFixing = false; followPlayback(); }, 50); };
                a.addEventListener("timeupdate", back);
                a.currentTime = 1e7;
            }
        });
        a.addEventListener("timeupdate", followPlayback);
        a.addEventListener("seeked", followPlayback);
        a.addEventListener("play", () => { if (recording && !playingNow) { playingNow = [recNow(), null]; playSpans.push(playingNow); } });
        const endPlay = () => { if (playingNow) { playingNow[1] = recording ? recNow() + 1 : playingNow[1]; playingNow = null; } };
        a.addEventListener("pause", endPlay);
        a.addEventListener("ended", endPlay);
        const setPP = () => { if (openPP) openPP.textContent = a.paused ? "▶" : "⏸"; };
        a.addEventListener("play", setPP);
        a.addEventListener("pause", setPP);
        a.addEventListener("ended", setPP);
        const ctl = document.createElement("div");
        ctl.className = "gx-rec__ctl";
        const pp = document.createElement("button");
        pp.type = "button";
        pp.className = "gx-rec__pp";
        pp.textContent = "▶";
        pp.title = "השמעה / עצירה";
        pp.addEventListener("click", () => { if (a.paused) a.play().catch(() => {}); else a.pause(); });
        const clock = document.createElement("span");
        clock.className = "gx-rec__clock";
        clock.textContent = "0:00 / " + fmt(rec.dur || 0);
        ctl.appendChild(pp);
        ctl.appendChild(clock);
        const nowLine = null;
        const marks = document.createElement("div");
        marks.className = "gx-rec__marks";
        const legend = document.createElement("div");
        legend.className = "gx-rec__legend";
        legend.textContent = isLive ? "ההקלטה עדיין רצה: כאן מה שנקלט עד עכשיו. בזמן ההשמעה מספרים מהרמקול לא נספרים." : "";
        a.style.display = "none";
        body.appendChild(a);
        body.appendChild(ctl);
        body.appendChild(marks);
        if (isLive) body.appendChild(legend);
        openAudio = a; openMarks = marks; openNow = nowLine; openClock = clock; openPP = pp; openDur = isLive ? recNow() : (rec.dur || 0);
        marksFor(rec, marks);

        a.play().catch(() => {});
    }

    let uploading = false;
    async function uploadOne(rec) {
        if (!rec || rec.uploaded || rec.live || !rec.blob) return;
        try {
            if (!rec.rid) { rec.rid = gxRid(); await gxRecDb.put(rec); }
            await gxRecServer.upload(rec);
            rec.uploaded = true;
            await gxRecDb.put(rec);
        } catch (e) { console.warn("gx sacks: upload failed, will retry", e); }
        const el = recList.querySelector(`.gx-rec[data-id="${rec.id}"] .gx-rec__open small`);
        if (el) el.textContent = recMeta(rec);
    }
    async function uploadPending(list) {
        if (uploading) return;
        uploading = true;
        try { for (const r of list) if (!r.remote && !r.uploaded && !(cur && r.id === cur.id)) await uploadOne(r); } finally { uploading = false; }
    }
    uploadTimer = setInterval(() => { if (!recording && placed) gxRecDb.list(recKey).then(uploadPending).catch(() => {}); }, 45000);

    async function renderRecs(openThis) {
        if (!placed) return;
        let list = [];
        try { list = await gxRecDb.list(recKey); } catch (e) { list = []; }
        if (cur && cur.id != null && !list.some((r) => r.id === cur.id)) list.push(cur);
        /* recordings made on other phones (or before this phone's storage was cleared) */
        let remote = null;
        try { remote = await gxRecServer.list(recKey); } catch (e) { remote = null; }
        if (remote) {
            /* uploaded earlier but no longer on the server = deleted on another device: delete here too */
            const onServer = new Set(remote.map((s) => s.rid));
            for (const r of list.slice()) {
                if (r.uploaded && !r.remote && !r.live && r.rid && !onServer.has(r.rid) && !(cur && r.id === cur.id)) {
                    try { await gxRecDb.del(r.id); } catch (e) { /* ignore */ }
                    list.splice(list.indexOf(r), 1);
                }
            }
            remote.forEach((s) => {
                const mine = list.find((r) => r.rid === s.rid);
                if (mine) { if (!mine.uploaded && !mine.live) { mine.uploaded = true; gxRecDb.put(mine).catch(() => {}); } return; }
                list.push({ id: "r:" + s.rid, rid: s.rid, key: recKey, startedAt: s.startedAt, dur: s.dur, mime: s.mime, events: s.events || [], remote: true, uploaded: true });
            });
            list.sort((a, b) => a.startedAt - b.startedAt);
        }
        setTimeout(() => uploadPending(list), 0);
        const keepOpen = openThis != null ? openThis : openId;
        const wasPlaying = openAudio && !openAudio.paused;
        if (wasPlaying && openThis == null) {
            /* do not rebuild under a playing recording; just refresh its head */
            recList.querySelectorAll(".gx-rec").forEach((el) => {
                const r = list.find((x) => String(x.id) === el.dataset.id);
                if (r) el.querySelector(".gx-rec__open small").textContent = recMeta(r);
            });
            return;
        }
        closeOpen();
        recList.innerHTML = "";
        if (!list.length) { recList.innerHTML = '<span class="gx-recs__empty">אין עדיין הקלטות למקצה הזה' + (remote ? "" : " (השרת לא זמין כרגע: מוצגות רק ההקלטות שבטלפון)") + "</span>"; return; }
        list.forEach((rec, i) => {
            const el = document.createElement("div");
            el.className = "gx-rec";
            el.dataset.id = String(rec.id);
            el.innerHTML = '<div class="gx-rec__head"><button type="button" class="gx-rec__open"><span class="gx-rec__play">▶</span><span><b></b><br><small></small></span></button>' +
                '<button type="button" class="gx-rec__del" title="מחיקת ההקלטה">🗑</button></div><div class="gx-rec__body" hidden></div>';
            const isLive = cur && rec.id === cur.id;
            el.querySelector("b").innerHTML = "";
            el.querySelector("b").textContent = "הקלטה " + (i + 1);
            if (isLive) { const s = document.createElement("span"); s.className = "gx-rec__live"; s.textContent = "  ● מקליט עכשיו"; el.querySelector("b").appendChild(s); }
            el.querySelector("small").textContent = recMeta(rec);
            const body = el.querySelector(".gx-rec__body");
            el.querySelector(".gx-rec__open").addEventListener("click", () => {
                if (openId === rec.id) { closeOpen(); body.hidden = true; return; }
                recList.querySelectorAll(".gx-rec__body").forEach((b) => { b.hidden = true; b.innerHTML = ""; });
                body.hidden = false;
                openRec(isLive ? cur : rec, body);
            });
            const del = el.querySelector(".gx-rec__del");
            if (isLive) del.disabled = true;
            del.addEventListener("click", async () => {
                if (!confirm("למחוק את " + "הקלטה " + (i + 1) + "? היא תימחק מהטלפון ומהשרת, ואי אפשר לשחזר אותה.")) return;
                if (openId === rec.id) closeOpen();
                if (rec.uploaded || rec.remote) {
                    try { await gxRecServer.del(rec.key, rec.rid); } catch (e) {
                        alert("לא הצלחתי למחוק מהשרת (אין קליטה?). ההקלטה לא נמחקה. אפשר לנסות שוב.");
                        return;
                    }
                }
                if (!rec.remote) { try { await gxRecDb.del(rec.id); } catch (e) { /* ignore */ } }
                renderRecs();
            });
            recList.appendChild(el);
            if (keepOpen != null && keepOpen === rec.id && openThis != null) {
                body.hidden = false;
                openRec(rec, body);
                if (openAudio) openAudio.pause();
            }
        });
    }

    function recMeta(rec) {
        const d = new Date(rec.startedAt);
        const hh = String(d.getHours()).padStart(2, "0") + ":" + String(d.getMinutes()).padStart(2, "0");
        const counted = (rec.events || []).filter((e) => e.kind === "voice" || e.kind === "dup" || e.kind === "manual").length;
        const where = rec.live ? "" : rec.remote ? " · ☁ מהשרת" : rec.uploaded ? " · ☁ נשמר בשרת" : " · ממתין להעלאה";
        return hh + " · " + fmt(rec.dur || 0) + " · " + counted + " סימונים" + where;
    }

    async function stop() {
        if (!recording && !audioContext) {
            await Promise.all(inflight.slice());
            return;
        }
        recording = false;
        if (saveTimer) { clearInterval(saveTimer); saveTimer = null; }
        if (cur) cur.dur = recNow();
        if (processor) processor.disconnect();
        const mrDone = new Promise((res) => {
            if (mr && mr.state !== "inactive") { mr.onstop = () => res(); try { mr.stop(); } catch (e) { res(); } } else res();
        });
        await mrDone;
        if (stream) stream.getTracks().forEach((track) => track.stop());
        if (wakeLock) {
            try { await wakeLock.release(); } catch (e) { /* ignore */ }
            wakeLock = null;
        }
        if (chunker) {
            const tail = chunker.flush();
            if (tail) enqueue(tail);
            chunker = null;
        }
        if (audioContext) {
            try { await audioContext.close(); } catch (e) { /* ignore */ }
            audioContext = null;
        }
        processor = null;
        stream = null;
        mr = null;
        refresh();
        tick();
        await Promise.all(inflight.slice());
        await saveCurrent(true);
        refresh();
        tick();
    }

    async function dispose() {
        try { await stop(); } catch (e) { console.error(e); }
        if (uploadTimer) { clearInterval(uploadTimer); uploadTimer = null; }
        if (ticker) { clearInterval(ticker); ticker = null; }
        if (saveTimer) { clearInterval(saveTimer); saveTimer = null; }
        if (counterObserver) { counterObserver.disconnect(); counterObserver = null; }
        parts = [];
        try { panel.remove(); } catch (e) { /* ignore */ }
        try { recs.remove(); } catch (e) { /* ignore */ }
        try {
            if (placed) {
                const list = await gxRecDb.list(recKey);
                await uploadPending(list);
            }
        } catch (e) { /* ignore */ }
    }

    button.addEventListener("click", async () => {
        if (recording) {
            button.disabled = true;
            await stop();
            button.disabled = false;
            return;
        }
        try {
            stream = await navigator.mediaDevices.getUserMedia({ audio: true });
            gxSacksWarmup();
            audioContext = new (window.AudioContext || window.webkitAudioContext)();
            const source = audioContext.createMediaStreamSource(stream);
            processor = audioContext.createScriptProcessor(4096, 1, 1);
            chunker = new SilenceChunker({ sr: 16000, minS: 1, maxS: 15, silenceS: 1.0, padS: 0.4 }); // Flow-HE continuous recording: a chunk after every 1s of silence
            processor.onaudioprocess = (event) => {
                if (!chunker) return;
                const input = event.inputBuffer.getChannelData(0);
                let sum = 0;
                for (let i = 0; i < input.length; i += 4) sum += input[i] * input[i];
                const rms = Math.sqrt(sum / Math.ceil(input.length / 4));
                level = level * 0.6 + rms * 0.4;
                lastFrameAt = Date.now();
                if (rms > 0.015) lastVoiceAt = lastFrameAt;
                const pieces = chunker.feed(resampleTo16k(input, audioContext.sampleRate));
                (pieces || []).forEach(enqueue);
            };
            const mute = audioContext.createGain();
            mute.gain.value = 0;
            source.connect(processor);
            processor.connect(mute);
            mute.connect(audioContext.destination);
            /* the whole recording, compressed, for listening later */
            parts = []; mime = "";
            try {
                const pref = ["audio/webm;codecs=opus", "audio/mp4", "audio/webm"].find((m) => window.MediaRecorder && MediaRecorder.isTypeSupported && MediaRecorder.isTypeSupported(m));
                mr = new MediaRecorder(stream, pref ? { mimeType: pref, audioBitsPerSecond: 32000 } : { audioBitsPerSecond: 32000 });
                mime = mr.mimeType || pref || "audio/webm";
                mr.ondataavailable = (e) => { if (e.data && e.data.size) parts.push(e.data); };
                mr.start(1000);
            } catch (e) { console.error("gx sacks: MediaRecorder unavailable", e); mr = null; }
            recording = true;
            t0 = lastFrameAt = lastVoiceAt = Date.now();
            recognised = 0; lastError = ""; seqNext = 0; seqRelease = 0;
            done.clear(); started.clear(); lastSeenAt.clear(); playSpans.length = 0;
            snapshotCounters();
            cur = { key: recKey, rid: gxRid(), startedAt: t0, dur: 0, mime, blob: null, events: [], live: true, uploaded: false };
            await saveCurrent(false);
            saveTimer = setInterval(() => saveCurrent(false), 15000);
            panel.hidden = false;
            if (!ticker) ticker = setInterval(tick, 250);
            if (navigator.wakeLock) {
                try { wakeLock = await navigator.wakeLock.request("screen"); } catch (e) { /* ignore */ }
            }
            refresh();
            tick();
        } catch (error) {
            console.error(error);
            alert("לא ניתן להתחיל הקלטה. צריך לאשר גישה למיקרופון.");
            await stop();
        }
    });

    gxSacksWarmup(); /* the screen just opened: wake the server now */
    return { stop, dispose, isBusy: () => recording || pending > 0 };
}

async function sacks(activityNumber){
    // Create and display the activity name banner
    const activityNameDisplay = document.createElement("div");
    activityNameDisplay.className = "activity-name-banner";
    setActivityTitleBannerContent(activityNameDisplay, engToHeb["sacks"], activityNumber);
    initialElement.appendChild(activityNameDisplay);
    
    const { topButtonContainer, actionsRow, backButton, resetButton, submitButton } =
        createGameTopToolbar(initialElement, { includeLoadPrevious: false });
    topButtonContainer.classList.add("game-top-toolbar--with-undo");
    
    const instructionsUI = createActivityInstructionsModal(
        initialElement,
        "לחיצה על הכדור מוסיפה הקפה. לחיצה ארוכה להורדת הקפות. הקלטה רציפה מוסיפה הקפה לכל מספר שנאמר."
    );
    
    // Undo button (cancel last action)
    const actionStack = [];
    let sacksRecorder = null;
    const undoButton = document.createElement("button");
    undoButton.className = "undo-button undo-button--toolbar";
    undoButton.innerHTML = '<i class="fas fa-forward"></i> בטל';
    undoButton.disabled = true;
    const updateUndoButtonState = () => {
        undoButton.disabled = actionStack.length === 0;
    };
    undoButton.addEventListener("click", () => {
        const last = actionStack.pop();
        if (!last) return;
        const card = document.querySelector(`.assessee-card[data-number="${last.number}"]`);
        const lapCounter = card?.querySelector(".lap-counter");
        if (!lapCounter) return;
        const current = parseInt(lapCounter.textContent) || 0;
        // Inverse the last delta
        const next = Math.max(0, current - last.delta);
        lapCounter.textContent = next.toString();
        saveSacksData();
        updateUndoButtonState();
        if (last.delta > 0) {
            removeLastHistoryChipFor(last.number);
        } else if (last.delta < 0) {
            appendHistoryChip(last.number);
        }
    });
    actionsRow.insertBefore(undoButton, resetButton);
    function addSacksLap(assesseeNumber) {
        const card = document.querySelector(`.assessee-card[data-number="${assesseeNumber}"]`);
        const lapCounter = card?.querySelector(".lap-counter");
        if (!lapCounter) return;
        const current = parseInt(lapCounter.textContent) || 0;
        lapCounter.textContent = String(current + 1);
        actionStack.push({ number: String(assesseeNumber), delta: +1 });
        updateUndoButtonState();
        saveSacksData();
        appendHistoryChip(assesseeNumber);
    }
    sacksRecorder = attachSacksRecorder(actionsRow, resetButton, addSacksLap, (blocked, message) => {
        submitButton.dataset.blockReason = blocked ? message : "";
    }, activityNumber); // gx-fix 2026-11-12: heat number for the recordings
    
    // Create main container
    const sacksContainer = document.createElement("div");
    sacksContainer.className = "sacks-container";
    sacksContainer.classList.add("sacks-container--enhanced");
    initialElement.appendChild(sacksContainer);

    // Create grid for assessees
    const assesseesGrid = document.createElement("div");
    assesseesGrid.className = "assessees-grid";
    assesseesGrid.classList.add("sacks-assessees-grid");
    sacksContainer.appendChild(assesseesGrid);

    // Recent operations history (horizontal scroll)
    const historySection = document.createElement("div");
    historySection.className = "sacks-history-section";
    const historyTitle = document.createElement("div");
    historyTitle.className = "sacks-history-title";
    historyTitle.textContent = "פעולות אחרונות";
    const historyList = document.createElement("div");
    historyList.className = "sacks-history-list";
    historySection.appendChild(historyTitle);
    historySection.appendChild(historyList);
    sacksContainer.appendChild(historySection);
    
    // Load a draft for THIS heat only. Never reuse heat 1 laps on heat 2.
    const sacksData = readSacksDraft(activityNumber);
    let sacksSubmitLocked = false;

    let pressIndicatorEl = null;
    let pressIndicatorTimeout = null;

    function hidePressIndicator() {
        if (pressIndicatorTimeout) {
            clearTimeout(pressIndicatorTimeout);
            pressIndicatorTimeout = null;
        }
        if (pressIndicatorEl?.parentNode) {
            pressIndicatorEl.remove();
        }
        pressIndicatorEl = null;
    }

    function showPressIndicator(number, ballEl) {
        hidePressIndicator();
        const rect = ballEl.getBoundingClientRect();
        const indicator = document.createElement("div");
        indicator.className = "sacks-press-indicator";
        indicator.textContent = number;
        indicator.style.left = `${rect.left + rect.width / 2}px`;
        indicator.style.top = `${rect.top - 8}px`;
        document.body.appendChild(indicator);
        pressIndicatorEl = indicator;
    }

    function scheduleHidePressIndicator() {
        if (pressIndicatorTimeout) {
            clearTimeout(pressIndicatorTimeout);
        }
        pressIndicatorTimeout = setTimeout(hidePressIndicator, 180);
    }

    function appendHistoryChip(number) {
        const chip = document.createElement("div");
        chip.className = "sacks-history-chip";
        chip.textContent = `${number}`;
        chip.classList.add("sacks-history-chip--inc");
        chip.dataset.number = String(number);
        historyList.appendChild(chip);
        chip.scrollIntoView({ block: "nearest", inline: "end" });
    }

    function removeLastHistoryChipFor(number) {
        const target = String(number);
        const chips = historyList.querySelectorAll(".sacks-history-chip--inc");
        for (let i = chips.length - 1; i >= 0; i -= 1) {
            if (chips[i].dataset.number === target) {
                chips[i].remove();
                return true;
            }
        }
        return false;
    }

    function clearHistoryEntries() {
        historyList.replaceChildren();
    }
    
    // Create assessee balls
    assesseeNumbers.forEach(assesseeNumber => {
        const assesseeCard = document.createElement("div");
        assesseeCard.className = "assessee-card";
        assesseeCard.classList.add("sacks-assessee-card");
        assesseeCard.dataset.number = assesseeNumber;

        const ball = document.createElement("div");
        ball.className = "assessee-ball";
        ball.classList.add("sacks-assessee-ball");
        ball.textContent = assesseeNumber;

        const lapCounter = document.createElement("div");
        lapCounter.className = "lap-counter";
        lapCounter.classList.add("sacks-lap-counter");
        lapCounter.textContent = sacksData[assesseeNumber] || "0";

        // Interaction: tap to increment, long-press to show minus button
        let pressTimer = null;
        let longPressTriggered = false;
        let minusButton = null;

        const clearPressTimer = () => {
            if (pressTimer) {
                clearTimeout(pressTimer);
                pressTimer = null;
            }
        };

        const hideMinusButton = () => {
            if (minusButton) {
                minusButton.remove();
                minusButton = null;
            }
        };

        ball.addEventListener("pointerdown", (e) => {
            e.preventDefault();
            longPressTriggered = false;
            hideMinusButton(); // Hide any existing minus button
            showPressIndicator(assesseeNumber, ball);
            
            pressTimer = setTimeout(() => {
                longPressTriggered = true;
                
                // Create and show minus button above the ball
                minusButton = document.createElement("button");
                minusButton.className = "long-press-minus";
                minusButton.textContent = "-";
                minusButton.style.position = "absolute";
                
                // Position the minus button to the left of the ball
                const ballRect = ball.getBoundingClientRect();
                minusButton.style.left = (ballRect.left - 30) + "px";
                minusButton.style.top = (ballRect.top + ballRect.height/2 - 12) + "px";
                minusButton.style.zIndex = "1000";
                
                // Add click event to decrement
                minusButton.addEventListener("click", () => {
                    const currentCount = parseInt(lapCounter.textContent) || 0;
                    if (currentCount > 0) {
                        lapCounter.textContent = (currentCount - 1).toString();
                        actionStack.push({ number: assesseeNumber, delta: -1 });
                        updateUndoButtonState();
                        saveSacksData();
                        removeLastHistoryChipFor(assesseeNumber);
                    }
                    hideMinusButton();
                });
                
                document.body.appendChild(minusButton);
                
                // Auto-hide after 3 seconds
                setTimeout(hideMinusButton, 3000);
            }, 500);
        });

        ball.addEventListener("pointerup", (e) => {
            e.preventDefault();
            if (!longPressTriggered) addSacksLap(assesseeNumber);
            clearPressTimer();
            scheduleHidePressIndicator();
        });

        ball.addEventListener("pointercancel", () => {
            clearPressTimer();
            scheduleHidePressIndicator();
        });
        ball.addEventListener("pointerleave", () => {
            clearPressTimer();
            scheduleHidePressIndicator();
        });

        assesseeCard.appendChild(lapCounter);
        assesseeCard.appendChild(ball);
        assesseesGrid.appendChild(assesseeCard);
    });
    
    // Back button event
    backButton.addEventListener("click", async () => {
        if (sacksRecorder) await sacksRecorder.dispose();
        // Remove all created elements after initialElement
        hidePressIndicator();
        clearHistoryEntries();
        sacksContainer.remove();
        backButton.remove();
        topButtonContainer.remove();
        activityNameDisplay.remove();
        instructionsUI.destroy();
        undoButton.remove();
        document.querySelectorAll(".gx-sl").forEach((e) => e.remove()); // gx-fix 2026-11-13: the recording bar too

        // Reset current game
        currentGame = null;
        
        // Display main menu
        displayMenu();
    });
    
    // Reset button event
    resetButton.addEventListener("click", () => {
        if (confirm("האם אתה בטוח שברצונך לאפס את כל הנתונים?")) {
            clearSacksDraft(activityNumber);
            document.querySelectorAll(".lap-counter").forEach(counter => {
                counter.textContent = "0";
            });
            actionStack.length = 0;
            updateUndoButtonState();
            hidePressIndicator();
            clearHistoryEntries();
        }
    });
    
    // Submit button event
    submitButton.addEventListener("click", async () => {
        if (submitButton.dataset.blockReason) {
            alert(submitButton.dataset.blockReason);
            return;
        }
        // Show loading
        showLoading();
        
        // Build result string
        const resultString = buildSacksResultString();
        console.log("resultString:", resultString);
        if (resultString.length === 0) {
            hideLoading();
            alert("לא ניתן לשלוח מקצה ריק.");
            return;
        }

        // Show loading state
        submitButton.disabled = true;
        submitButton.textContent = "שולח...";
        
        const succeeded = await submitActivity(
            currentTeamNumber,
            currentTeamID,
            "sacks",
            activityNumber,
            resultString
        );
        
        // Hide loading
        hideLoading();
        
        if (succeeded) {
            // Show loading state
            submitButton.disabled = false;
            submitButton.textContent = "שליחה";

            // Show success toast
            showSuccessToast("הטופס נשלח בהצלחה! פותח מקצה חדש..."); // gx-fix 2026-11-13
            
            sacksSubmitLocked = true;
            clearSacksDraft(activityNumber);
            document.querySelectorAll(".lap-counter").forEach(counter => {
                counter.textContent = "0";
            });
            actionStack.length = 0;
            updateUndoButtonState();
            hidePressIndicator();
            clearHistoryEntries();
            
            updateActivityNumber("sacks", activityNumber);
            
            // Wait 2 seconds before going back to menu so user can see the success message
            setTimeout(() => {
                const openNext = async () => {
                    try { if (sacksRecorder) await sacksRecorder.dispose(); } catch (e) { console.error(e); }
                    currentGame = null;
                    sacksContainer.remove();
                    backButton.remove();
                    topButtonContainer.remove();
                    activityNameDisplay.remove();
                    instructionsUI.destroy();
                    undoButton.remove();
                    document.querySelectorAll(".gx-sl").forEach((e) => e.remove());
                    try {
                        const sent = (activityNumberMap["sacks"] || []).map(Number).filter((n) => isFinite(n));
                        const next = Math.max(Number(activityNumber) || 0, ...sent) + 1;
                        currentGame = "sacks";
                        sacks(next).catch(() => { currentGame = null; displayMenu(); });
                    } catch (e) {
                        currentGame = null;
                        displayMenu();
                    }
                };
                openNext();
            }, 2000);
        } else {
            alert("שגיאה בשליחת נתונים לשרת. נא לנסות שנית.");
            // Show loading state
            submitButton.disabled = false;
            submitButton.textContent = "שליחה";
        }
    });
    
    // Helper function to save data to localStorage
    function saveSacksData() {
        if (sacksSubmitLocked) return;
        const data = {};
        document.querySelectorAll(".assessee-card").forEach(card => {
            const number = card.dataset.number;
            const count = parseInt(card.querySelector(".lap-counter").textContent);
            data[number] = count;
        });
        localStorage.setItem(sacksDraftStorageKey(activityNumber), JSON.stringify(data));
        localStorage.removeItem("sacksData");
    }
    
    // Helper function to build result string
    function buildSacksResultString() {
        const results = [];
        document.querySelectorAll(".assessee-card").forEach(card => {
            const number = card.dataset.number;
            const count = parseInt(card.querySelector(".lap-counter").textContent);
            const id = numberToIdMap[number];
            if (count > 0) {
                results.push(`${number}:${id}-${count}`);
            }
        });
        return results.join(",");
    }
}

function stretcher(activityNumber){
    const activityLabel = engToHeb["stretcher"];
    const activityNameDisplay = document.createElement("div");
    activityNameDisplay.className = "activity-name-banner";
    setActivityTitleBannerContent(activityNameDisplay, activityLabel, activityNumber);
    initialElement.appendChild(activityNameDisplay);
    
    const { topButtonContainer, actionsRow, backButton, resetButton, submitButton } =
        createGameTopToolbar(initialElement, { includeLoadPrevious: false });
    topButtonContainer.classList.add("game-top-toolbar--with-undo");
    
    const instructionsUI = createActivityInstructionsModal(
        initialElement,
        "לחיצה על הכדור מוסיפה נקודה. לחיצה ארוכה להורדת נקודות."
    );
    
    // Undo button (cancel last action)
    const actionStack = [];
    const undoButton = document.createElement("button");
    undoButton.className = "undo-button undo-button--toolbar";
    undoButton.innerHTML = '<i class="fas fa-forward"></i> בטל';
    undoButton.disabled = true;
    const updateUndoButtonState = () => {
        undoButton.disabled = actionStack.length === 0;
    };
    undoButton.addEventListener("click", () => {
        const last = actionStack.pop();
        if (!last) return;
        const card = document.querySelector(`.assessee-card[data-number="${last.number}"]`);
        const lapCounter = card?.querySelector(".lap-counter");
        if (!lapCounter) return;
        const current = parseInt(lapCounter.textContent) || 0;
        // Inverse the last delta
        const next = Math.max(0, current - last.delta);
        lapCounter.textContent = next.toString();
        saveStretcherData();
        updateUndoButtonState();
        if (last.delta > 0) {
            removeLastHistoryChipFor(last.number);
        } else if (last.delta < 0) {
            appendHistoryChip(last.number);
        }
    });
    actionsRow.insertBefore(undoButton, resetButton);
    
    // Create main container
    const stretcherContainer = document.createElement("div");
    stretcherContainer.className = "sacks-container";
    stretcherContainer.classList.add("sacks-container--enhanced");
    initialElement.appendChild(stretcherContainer);

    // Stopwatch widget (for stretcher)
    const stopwatchWidget = document.createElement("div");
    stopwatchWidget.className = "stretcher-stopwatch";
    const stopwatchDisplay = document.createElement("div");
    stopwatchDisplay.className = "stretcher-stopwatch-display";
    const stopwatchActions = document.createElement("div");
    stopwatchActions.className = "stretcher-stopwatch-actions";
    const stopwatchToggleButton = document.createElement("button");
    stopwatchToggleButton.className = "stretcher-stopwatch-button";
    const stopwatchResetButton = document.createElement("button");
    stopwatchResetButton.className = "stretcher-stopwatch-button stretcher-stopwatch-button--reset";
    stopwatchResetButton.textContent = "איפוס";
    stopwatchActions.appendChild(stopwatchToggleButton);
    stopwatchActions.appendChild(stopwatchResetButton);
    stopwatchWidget.appendChild(stopwatchDisplay);
    stopwatchWidget.appendChild(stopwatchActions);
    initialElement.appendChild(stopwatchWidget);

    let stopwatchInterval = null;
    let stopwatchStartMs = 0;
    let stopwatchElapsedMs = 0;
    let stopwatchAlertFired = false;

    const formatStopwatch = (ms) => {
        const totalSec = Math.floor(ms / 1000);
        const min = Math.floor(totalSec / 60);
        const sec = totalSec % 60;
        return `${String(min).padStart(2, "0")}:${String(sec).padStart(2, "0")}`;
    };

    const playStopwatchAlertTone = () => {
        try {
            const Ctx = window.AudioContext || window.webkitAudioContext;
            if (!Ctx) return;
            const ctx = new Ctx();
            const osc = ctx.createOscillator();
            const gain = ctx.createGain();
            osc.type = "sine";
            osc.frequency.setValueAtTime(880, ctx.currentTime);
            gain.gain.setValueAtTime(0.0001, ctx.currentTime);
            gain.gain.exponentialRampToValueAtTime(0.08, ctx.currentTime + 0.02);
            gain.gain.exponentialRampToValueAtTime(0.0001, ctx.currentTime + 0.35);
            osc.connect(gain);
            gain.connect(ctx.destination);
            osc.start();
            osc.stop(ctx.currentTime + 0.36);
            setTimeout(() => ctx.close().catch(() => {}), 450);
        } catch (e) {
            console.log("stopwatch tone unavailable", e);
        }
    };

    const renderStopwatch = () => {
        stopwatchDisplay.textContent = formatStopwatch(stopwatchElapsedMs);
        const over60 = stopwatchElapsedMs >= 60000;
        stopwatchDisplay.classList.toggle("stretcher-stopwatch-display--alert", over60);
        stopwatchToggleButton.textContent = stopwatchInterval ? "עצור" : "התחל";
    };

    const maybeTriggerStopwatchAlert = () => {
        if (stopwatchAlertFired || stopwatchElapsedMs < 60000) return;
        stopwatchAlertFired = true;
        if (navigator.vibrate) {
            navigator.vibrate([120, 80, 120]);
        }
        playStopwatchAlertTone();
    };

    const tickStopwatch = () => {
        stopwatchElapsedMs = Math.max(0, performance.now() - stopwatchStartMs);
        maybeTriggerStopwatchAlert();
        renderStopwatch();
    };

    const startStopwatch = () => {
        if (stopwatchInterval) return;
        stopwatchStartMs = performance.now() - stopwatchElapsedMs;
        stopwatchInterval = setInterval(tickStopwatch, 100);
        renderStopwatch();
    };

    const stopStopwatch = () => {
        if (!stopwatchInterval) return;
        clearInterval(stopwatchInterval);
        stopwatchInterval = null;
        renderStopwatch();
    };

    const resetStopwatch = () => {
        stopStopwatch();
        stopwatchElapsedMs = 0;
        stopwatchAlertFired = false;
        renderStopwatch();
    };

    stopwatchToggleButton.addEventListener("click", () => {
        if (stopwatchInterval) stopStopwatch();
        else startStopwatch();
    });
    stopwatchResetButton.addEventListener("click", resetStopwatch);
    renderStopwatch();
    
    // Create grid for assessees
    const assesseesGrid = document.createElement("div");
    assesseesGrid.className = "assessees-grid";
    assesseesGrid.classList.add("sacks-assessees-grid");
    stretcherContainer.appendChild(assesseesGrid);

    const historySection = document.createElement("div");
    historySection.className = "sacks-history-section";
    const historyTitle = document.createElement("div");
    historyTitle.className = "sacks-history-title";
    historyTitle.textContent = "פעולות אחרונות";
    const historyList = document.createElement("div");
    historyList.className = "sacks-history-list";
    historySection.appendChild(historyTitle);
    historySection.appendChild(historyList);
    stretcherContainer.appendChild(historySection);
    
    // Load existing data from localStorage
    const stretcherData = JSON.parse(localStorage.getItem("stretcherData") || "{}");

    let pressIndicatorEl = null;
    let pressIndicatorTimeout = null;

    function hidePressIndicator() {
        if (pressIndicatorTimeout) {
            clearTimeout(pressIndicatorTimeout);
            pressIndicatorTimeout = null;
        }
        if (pressIndicatorEl?.parentNode) {
            pressIndicatorEl.remove();
        }
        pressIndicatorEl = null;
    }

    function showPressIndicator(number, ballEl) {
        hidePressIndicator();
        const rect = ballEl.getBoundingClientRect();
        const indicator = document.createElement("div");
        indicator.className = "sacks-press-indicator";
        indicator.textContent = number;
        indicator.style.left = `${rect.left + rect.width / 2}px`;
        indicator.style.top = `${rect.top - 8}px`;
        document.body.appendChild(indicator);
        pressIndicatorEl = indicator;
    }

    function scheduleHidePressIndicator() {
        if (pressIndicatorTimeout) {
            clearTimeout(pressIndicatorTimeout);
        }
        pressIndicatorTimeout = setTimeout(hidePressIndicator, 180);
    }

    function appendHistoryChip(number) {
        const chip = document.createElement("div");
        chip.className = "sacks-history-chip";
        chip.textContent = `${number}`;
        chip.classList.add("sacks-history-chip--inc");
        chip.dataset.number = String(number);
        historyList.appendChild(chip);
        chip.scrollIntoView({ block: "nearest", inline: "end" });
    }

    function removeLastHistoryChipFor(number) {
        const target = String(number);
        const chips = historyList.querySelectorAll(".sacks-history-chip--inc");
        for (let i = chips.length - 1; i >= 0; i -= 1) {
            if (chips[i].dataset.number === target) {
                chips[i].remove();
                return true;
            }
        }
        return false;
    }

    function clearHistoryEntries() {
        historyList.replaceChildren();
    }
    
    // Create assessee balls
    assesseeNumbers.forEach(assesseeNumber => {
        const assesseeCard = document.createElement("div");
        assesseeCard.className = "assessee-card";
        assesseeCard.classList.add("sacks-assessee-card");
        assesseeCard.dataset.number = assesseeNumber;

        const ball = document.createElement("div");
        ball.className = "assessee-ball";
        ball.classList.add("sacks-assessee-ball");
        ball.textContent = assesseeNumber;

        const lapCounter = document.createElement("div");
        lapCounter.className = "lap-counter";
        lapCounter.classList.add("sacks-lap-counter");
        lapCounter.textContent = stretcherData[assesseeNumber] || "0";

        // Interaction: tap to increment, long-press to show minus button
        let pressTimer = null;
        let longPressTriggered = false;
        let minusButton = null;

        const clearPressTimer = () => {
            if (pressTimer) {
                clearTimeout(pressTimer);
                pressTimer = null;
            }
        };

        const hideMinusButton = () => {
            if (minusButton) {
                minusButton.remove();
                minusButton = null;
            }
        };

        ball.addEventListener("pointerdown", (e) => {
            e.preventDefault();
            longPressTriggered = false;
            hideMinusButton(); // Hide any existing minus button
            showPressIndicator(assesseeNumber, ball);
            
            pressTimer = setTimeout(() => {
                longPressTriggered = true;
                
                // Create and show minus button above the ball
                minusButton = document.createElement("button");
                minusButton.className = "long-press-minus";
                minusButton.textContent = "-";
                minusButton.style.position = "absolute";
                
                // Position the minus button to the left of the ball
                const ballRect = ball.getBoundingClientRect();
                minusButton.style.left = (ballRect.left - 30) + "px";
                minusButton.style.top = (ballRect.top + ballRect.height/2 - 12) + "px";
                minusButton.style.zIndex = "1000";
                
                // Add click event to decrement
                minusButton.addEventListener("click", () => {
                    const currentCount = parseInt(lapCounter.textContent) || 0;
                    if (currentCount > 0) {
                        lapCounter.textContent = (currentCount - 1).toString();
                        actionStack.push({ number: assesseeNumber, delta: -1 });
                        updateUndoButtonState();
                        saveStretcherData();
                        removeLastHistoryChipFor(assesseeNumber);
                    }
                    hideMinusButton();
                });
                
                document.body.appendChild(minusButton);
                
                // Auto-hide after 3 seconds
                setTimeout(hideMinusButton, 3000);
            }, 500);
        });

        ball.addEventListener("pointerup", (e) => {
            e.preventDefault();
            if (!longPressTriggered) {
                const currentCount = parseInt(lapCounter.textContent) || 0;
                lapCounter.textContent = (currentCount + 1).toString();
                actionStack.push({ number: assesseeNumber, delta: +1 });
                updateUndoButtonState();
                saveStretcherData();
                appendHistoryChip(assesseeNumber);
            }
            clearPressTimer();
            scheduleHidePressIndicator();
        });

        ball.addEventListener("pointercancel", () => {
            clearPressTimer();
            scheduleHidePressIndicator();
        });
        ball.addEventListener("pointerleave", () => {
            clearPressTimer();
            scheduleHidePressIndicator();
        });

        assesseeCard.appendChild(lapCounter);
        assesseeCard.appendChild(ball);
        assesseesGrid.appendChild(assesseeCard);
    });
    
    // Back button event
    backButton.addEventListener("click", () => {
        // Remove all created elements after initialElement
        stopStopwatch();
        hidePressIndicator();
        clearHistoryEntries();
        stretcherContainer.remove();
        stopwatchWidget.remove();
        backButton.remove();
        topButtonContainer.remove();
        activityNameDisplay.remove();
        instructionsUI.destroy();
        undoButton.remove();

        // Reset current game
        currentGame = null;
        
        // Display main menu
        displayMenu();
    });
    
    // Reset button event
    resetButton.addEventListener("click", () => {
        if (confirm("האם אתה בטוח שברצונך לאפס את כל הנתונים?")) {
            localStorage.removeItem("stretcherData");
            document.querySelectorAll(".lap-counter").forEach(counter => {
                counter.textContent = "0";
            });
            actionStack.length = 0;
            updateUndoButtonState();
            hidePressIndicator();
            clearHistoryEntries();
            resetStopwatch();
        }
    });
    
    // Submit button event
    submitButton.addEventListener("click", async () => {
        // Show loading
        showLoading();
        
        // Build result string
        const resultString = buildStretcherResultString();
        console.log("resultString:", resultString);
        if (resultString.length === 0) {
            hideLoading();
            alert("לא ניתן לשלוח מקצה ריק.");
            return;
        }

        // Show loading state
        submitButton.disabled = true;
        submitButton.textContent = "שולח...";
        
        // Submit activity
        const succeeded = await submitActivity(currentTeamNumber, currentTeamID, "stretcher", activityNumber, resultString);
        
        // Hide loading
        hideLoading();
        
        if (succeeded) {
            // Show loading state
            submitButton.disabled = false;
            submitButton.textContent = "שליחה";

            // Show success toast
            showSuccessToast("הטופס נשלח בהצלחה!");
            
            // Clear localStorage after successful submission
            localStorage.removeItem("stretcherData");
            
            // Update activity number to track completion
            updateActivityNumber("stretcher", activityNumber);
            activityNumber += 1;
            console.log("incremented activity number locally to: ", activityNumber);
            
            // Reset game for next activity
            resetGame();
        } else {
            alert("שגיאה בשליחת נתונים לשרת. נא לנסות שנית.");
            // Show loading state
            submitButton.disabled = false;
            submitButton.textContent = "שליחה";
        }
    });
    
    // Helper function to save data to localStorage
    function saveStretcherData() {
        const data = {};
        document.querySelectorAll(".assessee-card").forEach(card => {
            const number = card.dataset.number;
            const count = parseInt(card.querySelector(".lap-counter").textContent);
            data[number] = count;
        });
        localStorage.setItem("stretcherData", JSON.stringify(data));
    }
    
    // Helper function to build result string
    function buildStretcherResultString() {
        const results = [];
        document.querySelectorAll(".assessee-card").forEach(card => {
            const number = card.dataset.number;
            const count = parseInt(card.querySelector(".lap-counter").textContent);
            const id = numberToIdMap[number];
            if (count > 0) {
                results.push(`${number}:${id}-${count}`);
            }
        });
        return results.join(",");
    }
    
    // Helper function to reset game for next activity
    function resetGame() {
        // Reset all counters
        document.querySelectorAll(".lap-counter").forEach(counter => {
            counter.textContent = "0";
        });
        actionStack.length = 0;
        updateUndoButtonState();
        hidePressIndicator();
        clearHistoryEntries();
        resetStopwatch();
        
        const banner = document.querySelector(".activity-name-banner");
        if (banner) {
            console.log("in resetGame, displaying banner with activity number: ", activityNumber);
            setActivityTitleBannerContent(banner, activityLabel, activityNumber);
        }
    }
}

function sociometricStretcher(activityNumber){
    const brackets = [];
    let autoScrollInterval = null;
    let lastBucketDragTargetBracket = null;

    const activityLabel = engToHeb["sociometric_stretcher"];
    const activityNameDisplay = document.createElement("div");
    activityNameDisplay.className = "activity-name-banner";
    setActivityTitleBannerContent(activityNameDisplay, activityLabel, activityNumber);
    initialElement.appendChild(activityNameDisplay);
    
    const instructionsUI = createActivityInstructionsModal(
        initialElement,
        "גררו כל מוערך לריבוע לפי המשימה שביצע."
    );

    const gameLayout = document.createElement("div");
    gameLayout.className = "stretcher-game-layout";
    initialElement.appendChild(gameLayout);

    const bucketSection = document.createElement("div");
    bucketSection.className = "stretcher-bucket-section";
    gameLayout.appendChild(bucketSection);
    
    const bucketTitle = document.createElement("div");
    bucketTitle.className = "bucket-title";
    bucketTitle.textContent = "בחר מוערכים";
    bucketSection.appendChild(bucketTitle);
    
    const bucketItems = document.createElement("div");
    bucketItems.className = "bucket-items";
    bucketSection.appendChild(bucketItems);
    
    for (let i = 0; i < assesseeNumbers.length; i++) {
        const block = document.createElement("div");
        block.className = "bucket-block";
        block.dataset.number = assesseeNumbers[i];
        block.textContent = assesseeNumbers[i];
        block.setAttribute("draggable", true);
        bucketItems.appendChild(block);
    }
    
    const orderSection = document.createElement("div");
    orderSection.className = "stretcher-order-section";
    gameLayout.appendChild(orderSection);

    function returnToBucket(blockWrapper) {
        const originalNumber = blockWrapper.querySelector(".block").dataset.originalNumber;
        const sourceBlock = document.querySelector(`.bucket-block[data-number="${originalNumber}"]`);
        if (sourceBlock) {
            sourceBlock.style.display = "flex";
        }
        blockWrapper.remove();
    }
    
    function createBlockInBracket(number, targetBracket, nextSibling = null) {
        const capacity = parseInt(targetBracket.dataset.maxCapacity);
        if (!nextSibling && targetBracket.querySelectorAll(".block-wrapper").length >= capacity) {
          return null;
        }
        const sourceBlock = document.querySelector(`.bucket-block[data-number="${number}"]`);
        if (!sourceBlock || sourceBlock.style.display === "none") return null;
        
        const blockWrapper = document.createElement("div");
        blockWrapper.className = "block-wrapper";
        
        const blockInner = document.createElement("div");
        blockInner.className = "block";
        blockInner.setAttribute("data-original-number", number);
        
        const numberSpan = document.createElement("span");
        numberSpan.className = "number";
        numberSpan.textContent = number;
        
        const removeBtn = document.createElement("button");
        removeBtn.className = "remove-button";
        removeBtn.textContent = "x";
        
        blockInner.appendChild(numberSpan);
        blockInner.appendChild(removeBtn);
        blockWrapper.appendChild(blockInner);
        targetBracket.insertBefore(blockWrapper, nextSibling);
        
        sourceBlock.style.display = "none";
        
        updateUI();
        
        removeBtn.addEventListener("click", (e) => {
            returnToBucket(blockWrapper);
            updateUI();
        });
        
        initDrag(blockWrapper);

        return blockWrapper;
    }

    function manageAutoScroll(clientY) {
        const margin = 80, speed = 8;
        if (clientY > margin && clientY < window.innerHeight - margin) {
            stopAutoScroll();
            return;
        }
        if (autoScrollInterval) return;
        if (clientY < margin) {
            autoScrollInterval = setInterval(() => {
                document.documentElement.scrollTop -= speed;
                document.body.scrollTop -= speed;
            }, 15);
        } 
        else if (clientY > window.innerHeight - margin) {
            autoScrollInterval = setInterval(() => {
                document.documentElement.scrollTop += speed;
                document.body.scrollTop += speed;
            }, 15);
        }
    }
    function stopAutoScroll() {
        if (autoScrollInterval) {
            clearInterval(autoScrollInterval);
            autoScrollInterval = null;
        }
    }
    
    let draggedBucketItem = null;
    let ghostBucketItem = null;
    let isDraggingBucket = false;
    let startXBucket, startYBucket;
    
    const handleBucketTouchMove = (e) => {
        if (!isDraggingBucket) {
            const touch = e.touches[0];
            const deltaX = Math.abs(touch.clientX - startXBucket);
            const deltaY = Math.abs(touch.clientY - startYBucket);
            if (Math.sqrt(deltaX ** 2 + deltaY ** 2) > 10) {
                isDraggingBucket = true;
                ghostBucketItem = draggedBucketItem.cloneNode(true);
                ghostBucketItem.classList.add("ghost");
                document.body.appendChild(ghostBucketItem);
            } 
            else {
                return;
            }
        }

        e.preventDefault();
        if (!ghostBucketItem) return;
        
        const touch = e.touches[0];
        
        ghostBucketItem.style.left = `${touch.pageX - ghostBucketItem.offsetWidth / 2}px`;
        ghostBucketItem.style.top = `${touch.pageY - ghostBucketItem.offsetHeight / 2}px`;

        manageAutoScroll(touch.clientY);
        ghostBucketItem.style.display = "none";
        const elementBelow = document.elementFromPoint(touch.clientX, touch.clientY);
        ghostBucketItem.style.display = "";
        const newTargetBracket = elementBelow?.closest(".stretcher-bracket");
        // Check if the new target bracket is different from the last target bracket
        if (newTargetBracket !== lastBucketDragTargetBracket) {
            // If so, remove the dragging target class from the last target bracket
            // and add it to the new target bracket
            if (lastBucketDragTargetBracket)
                lastBucketDragTargetBracket.classList.remove("dragging-target");
            if (newTargetBracket) newTargetBracket.classList.add("dragging-target");
                lastBucketDragTargetBracket = newTargetBracket;
        }

        const currentTarget = elementBelow?.closest(".block-wrapper");
        const previousTarget = document.querySelector(".replace-target");
        if (previousTarget && previousTarget !== currentTarget)
            previousTarget.classList.remove("replace-target");
        if (newTargetBracket && currentTarget) {
            const capacity = parseInt(newTargetBracket.dataset.maxCapacity);
            if (newTargetBracket.querySelectorAll(".block-wrapper").length >= capacity) {
                currentTarget.classList.add("replace-target");
            }
        }
    };
    
    const handleBucketTouchEnd = (e) => {
        stopAutoScroll();

        document.body.classList.remove("no-touch-actions");
        document.querySelectorAll(".replace-target, .dragging-target").forEach((el) => el.classList.remove("replace-target", "dragging-target"));
        lastBucketDragTargetBracket = null;

        if (isDraggingBucket) {
            const touch = e.changedTouches[0];
            const elementBelow = document.elementFromPoint(touch.clientX, touch.clientY);
            const targetBlock = elementBelow?.closest(".block-wrapper");
            const targetBracket = elementBelow?.closest(".stretcher-bracket");
        
            if (targetBracket) {
                const number = draggedBucketItem.dataset.number;
                const isFull = targetBracket.querySelectorAll(".block-wrapper").length >= parseInt(targetBracket.dataset.maxCapacity);
                if (targetBlock && isFull) {
                    const nextSibling = targetBlock.nextElementSibling;
                    returnToBucket(targetBlock);
                    createBlockInBracket(number, targetBracket, nextSibling);
                } 
                else {
                    createBlockInBracket(number, targetBracket);
                }
            }
        }
        
        if (ghostBucketItem?.parentNode)
            ghostBucketItem.remove();
        
        draggedBucketItem = null;
        ghostBucketItem = null;

        isDraggingBucket = false;
        document.removeEventListener("touchmove", handleBucketTouchMove);
    };
    
    function initDrag(el) {
        let offsetX, offsetY, currentClone, originalParent, originalNextSibling, isDraggingBracket = false, startXBracket, startYBracket, lastTargetBracket = null;
        const getClientCoords = (e) => e.touches?.[0] || e.changedTouches?.[0] || e;
        
        const move = (e) => {
            if (!isDraggingBracket) {
                const { clientX, clientY } = getClientCoords(e);
                const deltaX = Math.abs(clientX - startXBracket);
                const deltaY = Math.abs(clientY - startYBracket);
                if (Math.sqrt(deltaX ** 2 + deltaY ** 2) > 10) {
                    isDraggingBracket = true;
                    const rect = el.getBoundingClientRect();
                    offsetY = clientY - rect.top;
                    offsetX = clientX - rect.left;
                    currentClone = el.cloneNode(true);
                    currentClone.classList.add("block-clone-preview");
                    document.body.appendChild(currentClone);
                    Object.assign(currentClone.style, {
                        position: "fixed",
                        width: `${rect.width}px`,
                        height: `${rect.height}px`,
                        left: `${rect.left}px`,
                        top: `${rect.top}px`,
                        pointerEvents: "none",
                        zIndex: "9999",
                    });
                el.classList.add("dragging");
                } 
                else {
                    return;
                }
            }
            if (e.type === "touchmove") e.preventDefault();

            if (!currentClone) return;

            const { clientX, clientY } = getClientCoords(e);
            currentClone.style.top = `${clientY - offsetY}px`;
            currentClone.style.left = `${clientX - offsetX}px`;
            manageAutoScroll(clientY);

            currentClone.style.display = "none";
            const elementBelow = document.elementFromPoint(clientX, clientY);
            currentClone.style.display = "";
            const currentTarget = elementBelow?.closest(".block-wrapper");
            const previousTarget = document.querySelector(".replace-target");
            if (previousTarget && previousTarget !== currentTarget)
                previousTarget.classList.remove("replace-target");
            const newParentBracket = elementBelow?.closest(".stretcher-bracket");          
            // Check if the new parent bracket is different from the last target bracket
            if (newParentBracket !== lastTargetBracket) {
                // If so, remove the dragging target class from the last target bracket
                // and add it to the new parent bracket
                if (lastTargetBracket)
                    lastTargetBracket.classList.remove("dragging-target");
                if (newParentBracket) newParentBracket.classList.add("dragging-target");
                    lastTargetBracket = newParentBracket;
            }
            if (!newParentBracket) return;
            const capacity = parseInt(newParentBracket.dataset.maxCapacity);
            const currentSize = newParentBracket.querySelectorAll(".block-wrapper:not(.dragging)").length;
            if (currentSize < capacity) {
                const siblings = [...newParentBracket.querySelectorAll(".block-wrapper:not(.dragging)"),];
                const next = siblings.find((s) => 
                    clientY <= s.getBoundingClientRect().top + s.getBoundingClientRect().height / 2
                );
                newParentBracket.insertBefore(el, next);
            } 
            else if (currentTarget && currentTarget !== el) {
                currentTarget.classList.add("replace-target");
            }
        };
        
        const endDrag = () => {
            stopAutoScroll();
            // Remove the dragging target class from the last target bracket
            if (lastTargetBracket) {
                lastTargetBracket.classList.remove("dragging-target");
                lastTargetBracket = null;
            }
            if (isDraggingBracket) {
                const blockToSwap = document.querySelector(".replace-target");
                if (blockToSwap) {
                    const swapParent = blockToSwap.parentElement;
                    const swapNextSibling = blockToSwap.nextElementSibling;
                    originalParent.insertBefore(blockToSwap, originalNextSibling);
                    swapParent.insertBefore(el, swapNextSibling);
                    blockToSwap.classList.remove("replace-target");
                }
                if (currentClone) currentClone.remove();
                el.classList.remove("dragging");
            }
            currentClone = null;
            isDraggingBracket = false;
            document.body.classList.remove("no-touch-actions");
            document.removeEventListener("mousemove", move);
            document.removeEventListener("touchmove", move);
          
            updateUI();
        };
        
        const startDrag = (e) => {
            if (e.target.classList.contains("remove-button") || (e.button && e.button !== 0))
                return;
            e.preventDefault();
            originalParent = el.parentElement;
            originalNextSibling = el.nextElementSibling;
            isDraggingBracket = false;
            const { clientX, clientY } = getClientCoords(e);
            startXBracket = clientX;
            startYBracket = clientY;

            document.body.classList.add("no-touch-actions");
            document.addEventListener("mousemove", move);
            document.addEventListener("touchmove", move, { passive: false });
            document.addEventListener("mouseup", endDrag, { once: true });
            document.addEventListener("touchend", endDrag, { once: true });
        };
        
        el.addEventListener("mousedown", startDrag);
        el.addEventListener("touchstart", startDrag, { passive: false });
    }
        
    function getTotalBlocks() {
        return document.querySelectorAll(".block-wrapper").length;
    }
        
    function updateResultsStrings() {
        brackets.forEach((br, idx) => {
            const items = br.querySelectorAll(".block-wrapper .block");
            const numbers = Array.from(items).map((el) => el.dataset.originalNumber);
            
            if (idx === 0)
                stretcherBracketResults = numbers.join(",");
            else if (idx === 1)
                firstPlaceBracketResults = numbers.join(",");
            else if (idx === 2)
                jerrycanResultsBracketResults = numbers.join(",");
        });
        console.log("stretcherBracketResults: ", stretcherBracketResults);
        console.log("firstPlaceBracketResults: ", firstPlaceBracketResults);
        console.log("jerrycanResultsBracketResults: ", jerrycanResultsBracketResults);
    }
        
    function updateBucketVisibility() {
        if (document.querySelectorAll(".bucket-block").length - getTotalBlocks() <= 0) {
            document.querySelector(".stretcher-bucket-section").style.display = "none";
        } 
        else {
            document.querySelector(".stretcher-bucket-section").style.display = "flex";
        }
    }
        
    function updateUI() {
        updateResultsStrings();
        updateBucketVisibility();
        updateBracketFullness();
    }

    function updateBracketFullness() {
        document.querySelectorAll(".stretcher-bracket").forEach((bracket) => {
            const capacity = parseInt(bracket.dataset.maxCapacity);
            const currentSize = bracket.querySelectorAll(".block-wrapper").length;
            if (currentSize >= capacity) {
                bracket.classList.add("bracket-full");
            } 
            else {
                bracket.classList.remove("bracket-full");
            }
        });
    }

    const limits = (assesseeNumbers.length > 19) ? [8, 2, 4] : [4, 2, 4];
    const limitTitles = ["לקחו אלונקה", "לקחו ג'ריקן", "מקום ראשון"];
    for (let i = 0; i < limits.length; i++) {
        const bracket = document.createElement("div");
        bracket.className = "stretcher-bracket";
        
        const currentLimit = limits[i];
        bracket.setAttribute("data-max-capacity", currentLimit);
        
        const bracketTitle = document.createElement("div");
        bracketTitle.className = "stretcher-bracket-title";
        bracketTitle.textContent = `${limitTitles[i]} (${limits[i]} מוערכים)`;

        bracket.appendChild(bracketTitle);
        orderSection.appendChild(bracket);
        brackets.push(bracket);

        bracket.addEventListener("dragenter", (e) => {
            e.preventDefault();
            if (lastBucketDragTargetBracket !== bracket) {
                if (lastBucketDragTargetBracket)
                    lastBucketDragTargetBracket.classList.remove("dragging-target");
                bracket.classList.add("dragging-target");
                lastBucketDragTargetBracket = bracket;
            }
        });

        bracket.addEventListener("dragover", (e) => {
            e.preventDefault();
            manageAutoScroll(e.clientY);
            const elementBelow = e.target.closest(".block-wrapper");
            const isFull = bracket.querySelectorAll(".block-wrapper").length >= parseInt(bracket.dataset.maxCapacity);
            if (isFull && elementBelow) {
                elementBelow.classList.add("replace-target");
            }
        });
        
        bracket.addEventListener("dragleave", (e) => {
            if (e.relatedTarget && !bracket.contains(e.relatedTarget)) {
                bracket.classList.remove("dragging-target");
                if (lastBucketDragTargetBracket === bracket)
                    lastBucketDragTargetBracket = null;
            }
            stopAutoScroll();
        });

        bracket.addEventListener("drop", (e) => {
            e.preventDefault();
            stopAutoScroll();
            // Remove the dragging target class from all elements
            document.querySelectorAll(".replace-target, .dragging-target").forEach((el) =>
                el.classList.remove("replace-target", "dragging-target")
            );
            lastBucketDragTargetBracket = null;
            const number = e.dataTransfer.getData("text/plain");
            if (!number) return;
            const targetBlock = e.target.closest(".block-wrapper");
            const isFull = bracket.querySelectorAll(".block-wrapper").length >= parseInt(bracket.dataset.maxCapacity);
            if (targetBlock && isFull) {
                const nextSibling = targetBlock.nextElementSibling;
                returnToBucket(targetBlock);
                createBlockInBracket(number, bracket, nextSibling);
            } 
            else {
                createBlockInBracket(number, bracket);
            }
        });
    }

    async function applyPreviousSociometricArrangement() {
        if (activityNumber <= 1) {
            alert("אין מקצה קודם לטעינה.");
            return;
        }
        showLoading();
        let order;
        try {
            order = await fetchPreviousHeatRaceOrder(
                currentTeamNumber,
                "sociometric_stretcher",
                activityNumber - 1
            );
        } catch (e) {
            console.error(e);
            hideLoading();
            alert("שגיאה בטעינת נתונים מהשרת.");
            return;
        }
        hideLoading();
        const allowed = new Set(assesseeNumbers.map(String));
        const filtered = order.filter((n) => allowed.has(String(n)));
        if (filtered.length === 0) {
            alert("לא נמצאו נתוני מיקום במקצה הקודם.");
            return;
        }
        brackets.forEach((br) => {
            br.querySelectorAll(".block-wrapper").forEach((w) => returnToBucket(w));
        });
        const totalCap = limits.reduce((a, b) => a + b, 0);
        const pool = filtered.slice(0, totalCap);
        let offset = 0;
        for (let bi = 0; bi < brackets.length; bi++) {
            const cap = limits[bi];
            const slice = pool.slice(offset, offset + cap);
            offset += cap;
            for (const num of slice) {
                createBlockInBracket(num, brackets[bi]);
            }
        }
        updateUI();
    }

    const sociometricToolbar = createGameTopToolbar(initialElement, {
        onLoadPrevious: applyPreviousSociometricArrangement,
    });
    const { topButtonContainer, backButton, resetButton, submitButton } = sociometricToolbar;
    topButtonContainer.remove();
    activityNameDisplay.insertAdjacentElement("afterend", topButtonContainer);

    document.querySelectorAll(".bucket-block").forEach((block) => {
        block.addEventListener("dragstart", (e) =>
            e.dataTransfer.setData("text/plain", block.dataset.number)
        );
        block.addEventListener("dragend", () => {
            if (lastBucketDragTargetBracket)
                lastBucketDragTargetBracket.classList.remove("dragging-target");
            lastBucketDragTargetBracket = null;
            stopAutoScroll();
        });
        block.addEventListener("touchstart", (e) => {
            if (block.style.display === "none") return;
            e.preventDefault();
            draggedBucketItem = block;
            isDraggingBucket = false;
            const touch = e.touches[0];
            startXBucket = touch.clientX;
            startYBucket = touch.clientY;
            document.addEventListener("touchmove", handleBucketTouchMove, {passive: false,});
            document.addEventListener("touchend", handleBucketTouchEnd, {once: true,});
        },
        { passive: false }
        );
    });

    // Back to menu button event handler
    backButton.addEventListener("click", () => {
        // Remove all game content (button container and game layout)
        const buttonContainer = initialElement.querySelector('.top-button-container');
        const gameLayout = initialElement.querySelector('.stretcher-game-layout');
        const activityNameDisplay = initialElement.querySelector('.activity-name-banner');

        backButton.remove();
        if (buttonContainer) buttonContainer.remove();
        if (gameLayout) gameLayout.remove();
        if (activityNameDisplay) activityNameDisplay.remove();
        instructionsUI.destroy();
        
        // Reset current game
        currentGame = null;
        
        // Display main menu
        displayMenu();
    });

    // Reset button
    resetButton.addEventListener("click", () => {
        resetGame();
    });
    
    function hasUnderfilledBrackets() {
        for (let i = 0; i < brackets.length; i++) {
            const capacity = parseInt(brackets[i].dataset.maxCapacity, 10);
            const n = brackets[i].querySelectorAll(".block-wrapper").length;
            if (n < capacity) return true;
        }
        return false;
    }

    submitButton.addEventListener("click", async () => {
        updateUI();
        if (getTotalBlocks() === 0) {
            alert("יש להוסיף לפחות מוערך אחד למקצה.");
            return;
        }
        if (hasUnderfilledBrackets() && !confirm("לא כל התאים מלאים, האם ברצונך לשלוח בכל זאת?")) {
            return;
        }

        submitButton.disabled = true;
        submitButton.textContent = "שולח...";

        showLoading();

        const bucketSection = document.querySelector(".stretcher-bucket-section");
        const orderSection = document.querySelector(".stretcher-order-section");
        if (bucketSection) bucketSection.style.display = "none";
        if (orderSection) orderSection.style.display = "none";

        const finalResultString = buildFinalResultString();
        const succeeded = await submitActivity(
            currentTeamNumber,
            currentTeamID,
            "sociometric_stretcher",
            activityNumber,
            finalResultString
        );

        hideLoading();

        if (succeeded) {
            submitButton.disabled = false;
            submitButton.innerHTML = '<i class="fas fa-paper-plane"></i> שליחה';

            showSuccessToast();

            updateActivityNumber("sociometric_stretcher", activityNumber);
            activityNumber += 1;
            console.log("incremented activity number locally to: ", activityNumber);
            resetGame();
        } else {
            alert("שגיאה בשליחת נתונים לשרת. נא לנסות שנית.");
            if (bucketSection) bucketSection.style.display = "flex";
            if (orderSection) orderSection.style.display = "flex";
            submitButton.disabled = false;
            submitButton.innerHTML = '<i class="fas fa-paper-plane"></i> שליחה';
        }
    });

    function buildFinalResultString() {
        const segment = (prefix, csv) => {
            const nums = String(csv ?? "")
                .split(",")
                .map((s) => s.trim())
                .filter((n) => n !== "" && numberToIdMap[n] != null);
            return `${prefix}-${nums.map((n) => `${n}:${numberToIdMap[n]}`).join(",")}`;
        };
        return `${segment("stretcher", stretcherBracketResults)},${segment("first", firstPlaceBracketResults)},${segment("jerrycan", jerrycanResultsBracketResults)}`;
    }

    function resetGame(){
        brackets.forEach((br) => {
            br.querySelectorAll(".block-wrapper").forEach((wrapper) =>
                returnToBucket(wrapper)
            );
        });

        const bucketSection = document.querySelector(".stretcher-bucket-section");
        const orderSection = document.querySelector(".stretcher-order-section");
        if (bucketSection) bucketSection.style.display = "flex";
        if (orderSection) orderSection.style.display = "flex";

        const banner = document.querySelector(".activity-name-banner");
        if (banner) {
            console.log ("in resetGame, displaying banner with activity number: ", activityNumber);
            setActivityTitleBannerContent(banner, activityLabel, activityNumber);
        }

        updateUI();
    }
}

function updateActivityNumber(activityName, activityNumber){
    console.log ("updating activity number in map and local storage with new activity number: ", activityNumber);
    const heat = activityNumber.toString();
    const existing = activityNumberMap[activityName] || [];
    const alreadyRecorded = existing.some((item) => String(item) === heat);
    if (!alreadyRecorded) {
        activityNumberMap[activityName] = existing.concat(heat);
    }
    localStorage.setItem("gameState", JSON.stringify(activityNumberMap));
}

/**
 * Parse spoken race order from STT text against the live roster.
 * Exact roster id first; short serials (1–50 / ≤2 digits) may unique-suffix-match.
 * Longer tokens (e.g. 101 on team 11) must exact-match — never remap via suffix to 1101.
 * First occurrence wins on duplicates; token order from the text is preserved.
 */
function parseRaceOrder(transcription, rosterNumbers) {
    const roster = (rosterNumbers || []).map(String);
    const rosterSet = new Set(roster);
    const ordered = [];
    const seen = new Set();
    const unknowns = [];
    const ambiguous = [];
    const duplicates = [];

    const text = transcription == null ? "" : String(transcription);
    // Left-to-right digit runs as they appear in the string (preserves finish order).
    const tokens = text.match(/\d+/g) || [];

    for (const token of tokens) {
        let matched = null;

        if (rosterSet.has(token)) {
            matched = token;
        } else {
            const n = parseInt(token, 10);
            // Suffix matching is only for short spoken serials (1–50), not full assessee ids.
            // Otherwise 101 wrongly matches roster 1101 on team 11.
            const allowSuffix =
                token.length <= 2 && Number.isFinite(n) && n >= 1 && n <= 50;

            if (allowSuffix) {
                const suffixHits = roster.filter((id) => id.endsWith(token));
                if (suffixHits.length === 1) {
                    matched = suffixHits[0];
                } else if (suffixHits.length > 1) {
                    if (!ambiguous.includes(token)) ambiguous.push(token);
                    continue;
                } else {
                    if (!unknowns.includes(token)) unknowns.push(token);
                    continue;
                }
            } else {
                if (!unknowns.includes(token)) unknowns.push(token);
                continue;
            }
        }

        if (seen.has(matched)) {
            if (!duplicates.includes(matched)) duplicates.push(matched);
            continue;
        }
        seen.add(matched);
        ordered.push(matched);
    }

    return { ordered, unknowns, ambiguous, duplicates };
}

/** Strip nikud / maqaf; does not strip leading vav. */
function hebTokenClean(raw) {
    return String(raw || "")
        .replace(/[\u0591-\u05C7]/g, "")
        .replace(/[־–—-]/g, "")
        .trim();
}

/** True if token is a conjunction vav glued to a following word (ואחת). */
function hebTokenHasLeadingVav(raw) {
    const t = hebTokenClean(raw);
    return t.length > 1 && t.charAt(0) === "ו" && t !== "ו";
}

/**
 * Lexeme without leading phrase-vav (עשרים ואחת → אחת).
 * Bare "ו" stays "ו".
 */
function normalizeHebNumberToken(raw) {
    let t = hebTokenClean(raw);
    if (!t) return "";
    if (t.charAt(0) === "ו" && t.length > 1) t = t.slice(1);
    return t;
}

var HEB_SERIAL_UNITS = {
    אחד: 1,
    אחת: 1,
    שנים: 2,
    שניים: 2,
    שתים: 2,
    שתיים: 2,
    שלוש: 3,
    שלושה: 3,
    ארבע: 4,
    ארבעה: 4,
    חמש: 5,
    חמישה: 5,
    שש: 6,
    שישה: 6,
    שבע: 7,
    שבעה: 7,
    שמונה: 8,
    תשע: 9,
    תשעה: 9,
};

/** Tens used for serials 20–50 only. */
var HEB_SERIAL_TENS = {
    עשרים: 20,
    שלושים: 30,
    ארבעים: 40,
    חמישים: 50,
};

/**
 * Try to parse a Hebrew serial (1–50 only) starting at tokens[index].
 * Tens+unit combine ONLY with explicit ו (שלושים ואחד / עשרים ושתיים).
 * Bare "עשרים שמונה" is two serials (20 then 8). Teens need no ו (שתים עשרה).
 * Anything else (מאה, אלף, 51+) is not recognized here.
 * Returns { value, consumed } or null.
 */
function tryParseHebrewSerialAt(tokens, index) {
    if (index >= tokens.length) return null;
    if (hebTokenHasLeadingVav(tokens[index])) return null;

    const a = normalizeHebNumberToken(tokens[index]);
    if (!a || a === "ו") return null;

    // teens: <unit> עשר/עשרה  (שתים עשרה, שנים עשר, שלוש עשרה, …)
    if (index + 1 < tokens.length && HEB_SERIAL_UNITS[a] != null) {
        const b = normalizeHebNumberToken(tokens[index + 1]);
        // "<unit> מאות" is hundreds speech (unsupported) — skip both, do not treat as serial
        if (b === "מאות") {
            return { value: null, consumed: 2, skip: true };
        }
        if (b === "עשר" || b === "עשרה") {
            const teen = 10 + HEB_SERIAL_UNITS[a];
            if (teen >= 11 && teen <= 19) {
                return { value: teen, consumed: 2 };
            }
        }
    }

    // Unsupported magnitude words — consume and ignore
    if (a === "מאה" || a === "מאתיים" || a === "אלף" || a === "מאות") {
        return { value: null, consumed: 1, skip: true };
    }

    // tens + optional unit ONLY with ו (and only if result ≤ 50)
    if (HEB_SERIAL_TENS[a] != null) {
        const tens = HEB_SERIAL_TENS[a];
        let unitIndex = index + 1;
        let consumed = 1;
        let hasVav = false;

        if (unitIndex < tokens.length && hebTokenHasLeadingVav(tokens[unitIndex])) {
            hasVav = true;
        } else if (
            unitIndex < tokens.length &&
            normalizeHebNumberToken(tokens[unitIndex]) === "ו"
        ) {
            hasVav = true;
            unitIndex += 1;
            consumed += 1;
        }

        if (hasVav && unitIndex < tokens.length) {
            const b = normalizeHebNumberToken(tokens[unitIndex]);
            if (HEB_SERIAL_UNITS[b] != null) {
                const n = tens + HEB_SERIAL_UNITS[b];
                if (n >= 1 && n <= 50) {
                    return { value: n, consumed: consumed + 1 };
                }
            }
            // Unsupported compound (e.g. ארבעים ואחד) or stray ו — bare tens only if we
            // did not consume a separate ו token.
            if (consumed === 1) {
                return { value: tens, consumed: 1 };
            }
            return null;
        }

        return { value: tens, consumed: 1 };
    }

    if (a === "עשר" || a === "עשרה") {
        return { value: 10, consumed: 1 };
    }

    if (HEB_SERIAL_UNITS[a] != null) {
        return { value: HEB_SERIAL_UNITS[a], consumed: 1 };
    }

    return null;
}

/**
 * Convert race STT text to space-separated full assessee ids.
 * Only serials 1–50 (Hebrew or digits) are recognized → team*100+serial.
 * Everything else is ignored. Accidental full roster digit ids are kept if exact match.
 * Token order from the transcript is preserved.
 */
function normalizeRaceTranscript(text, teamNumber, rosterNumbers) {
    const team = Number(teamNumber);
    const rosterSet = new Set((rosterNumbers || []).map(String));
    const expandSerial = (serial) => {
        if (!Number.isFinite(team) || team <= 0) return String(serial);
        return String(Math.trunc(team) * 100 + serial);
    };

    const raw = text == null ? "" : String(text);
    const tokens = raw.match(/[0-9]+|[\u0590-\u05FF]+/g) || [];
    const out = [];
    let i = 0;

    while (i < tokens.length) {
        const tok = tokens[i];

        if (/^\d+$/.test(tok)) {
            const n = parseInt(tok, 10);
            if (Number.isFinite(n) && n >= 1 && n <= 50) {
                out.push(expandSerial(n));
            } else if (rosterSet.has(tok)) {
                out.push(tok);
            }
            i += 1;
            continue;
        }

        const parsed = tryParseHebrewSerialAt(tokens, i);
        if (parsed) {
            if (!parsed.skip && parsed.value != null) {
                out.push(expandSerial(parsed.value));
            }
            i += parsed.consumed;
            continue;
        }

        i += 1;
    }

    return out.join(" ");
}

function raceAudioBlobToBase64(audioBlob) {
    return new Promise((resolve, reject) => {
        const reader = new FileReader();
        reader.onload = () => {
            const result = reader.result || "";
            const base64 = String(result).includes(",")
                ? String(result).split(",")[1]
                : String(result);
            resolve(base64);
        };
        reader.onerror = () => reject(new Error("Failed to read audio file"));
        reader.readAsDataURL(audioBlob);
    });
}

/** Race voice STT backend: "openai" (Whisper + digit prompt) or "ivrit". */
var RACE_VOICE_TRANSCRIBE_METHOD = "ivrit";

async function transcribeRaceAudio(audioBlob) {
    const method = RACE_VOICE_TRANSCRIBE_METHOD;
    const base64Audio = await raceAudioBlobToBase64(audioBlob);
    const body = {
        audio_blob: base64Audio,
        method: method,
    };
    // Whisper prompt only applies to openai; ivrit ignores it.
    if (method === "openai") {
        const roster = (assesseeNumbers || []).map(String).join(", ");
        body.prompt =
            "סדר הגעה של מוערכים. כתוב רק ספרות מופרדות בפסיקים, בלי מילים. " +
            (roster ? `מספרים אפשריים: ${roster}. ` : "") +
            "דוגמה: 123, 126, 130, 128";
    }
    const response = await fetch("https://misc-ten.vercel.app/transcribe_audio_assessors", {
        method: "POST",
        headers: {
            "Content-Type": "application/json",
            Authorization: "Bearer " + GIBUSH_API_TOKEN,
        },
        body: JSON.stringify(body),
    });
    if (!response.ok) {
        let detail = response.statusText;
        try {
            const errBody = await response.json();
            if (errBody && errBody.error) detail = errBody.error;
        } catch (e) {
            /* ignore */
        }
        throw new Error(detail || "transcription failed");
    }
    const result = await response.json();
    return {
        transcription: result.transcription || "",
        method: method,
    };
}

function sprintsOrCrawls(activityName, activityNumber){
    const activityLabel = engToHeb[activityName] || activityName;
    const activityNameDisplay = document.createElement("div");
    activityNameDisplay.className = "activity-name-banner";
    setActivityTitleBannerContent(activityNameDisplay, activityLabel, activityNumber);
    initialElement.appendChild(activityNameDisplay);

    let bracket;
    let orderSection;
    let bucketSection;
    let currentIndex = 0;
    let currentClone = null;

    function updateResultString() {
        const items = bracket.querySelectorAll(".block-wrapper .block");
        const numbers = Array.from(items).map((el) => el.dataset.originalNumber);
        raceAssesseesOrder = numbers.join(",");
        console.log("raceAssesseesOrder: ", raceAssesseesOrder);
    }

    function scrollNewRaceBlockIntoView(el) {
        if (!el || !el.isConnected) return;
        requestAnimationFrame(() => {
            el.scrollIntoView({ block: "nearest", behavior: "smooth", inline: "nearest" });
        });
    }

    function getScrollableParent(el) {
        while (el) {
            const style = getComputedStyle(el);
            const overflowY = style.overflowY;
            if ((overflowY === "auto" || overflowY === "scroll") && el.scrollHeight > el.clientHeight) {
                return el;
            }
            el = el.parentElement;
        }
        return document.scrollingElement || document.documentElement;
    }

    function initDrag(el) {
        let offsetY;

        const move = (clientY) => {
            if (!currentClone) return;
            currentClone.style.top = `${clientY - offsetY}px`;

            const margin = 80;
            const speed = 6;

            const scrollable = getScrollableParent(initialElement);
            if (clientY < margin) {
                window.scrollBy(0, -speed);
                document.documentElement.scrollTop -= speed;
                document.body.scrollTop -= speed;
                scrollable.scrollTop -= speed;
            } else if (clientY > window.innerHeight - margin) {
                window.scrollBy(0, speed);
                document.documentElement.scrollTop += speed;
                document.body.scrollTop += speed;
                scrollable.scrollTop += speed;
            }

            const siblings = [...bracket.querySelectorAll(".block-wrapper:not(.dragging)")];
            const next = siblings.find((sibling) => {
                const rect = sibling.getBoundingClientRect();
                return clientY <= rect.top + rect.height / 2;
            });

            if (next) {
                bracket.insertBefore(el, next);
            } else {
                bracket.appendChild(el);
            }
        };

        const endDrag = () => {
            if (currentClone && currentClone.parentNode) currentClone.remove();
            el.classList.remove("dragging");
            currentClone = null;

            document.removeEventListener("mousemove", onMouseMove);
            document.removeEventListener("mouseup", onMouseUp);
            document.removeEventListener("touchmove", onTouchMove);
            document.removeEventListener("touchend", onTouchEnd);

            updateResultString();
        };

        const onMouseMove = (e) => move(e.clientY);
        const onMouseUp = () => endDrag();

        const onTouchMove = (e) => {
            if (e.touches.length > 0) {
                const touch = e.touches[0];
                move(touch.clientY);
                e.preventDefault();
            }
        };

        const onTouchEnd = () => endDrag();

        const start = (clientX, clientY) => {
            const rect = el.getBoundingClientRect();
            offsetY = clientY - rect.top;

            currentClone = el.cloneNode(true);
            currentClone.classList.add("block-clone-preview");
            currentClone.style.position = "fixed";
            currentClone.style.width = `${rect.width}px`;
            currentClone.style.height = `${rect.height}px`;
            currentClone.style.left = `${rect.left}px`;
            currentClone.style.top = `${rect.top}px`;
            currentClone.style.pointerEvents = "none";
            currentClone.style.zIndex = "9999";
            document.body.appendChild(currentClone);

            el.classList.add("dragging");
        };

        el.addEventListener("mousedown", (e) => {
            start(e.clientX, e.clientY);
            document.addEventListener("mousemove", onMouseMove);
            document.addEventListener("mouseup", onMouseUp);
        });

        el.addEventListener("touchstart", (e) => {
            if (e.touches.length > 0) {
                const touch = e.touches[0];
                start(touch.clientX, touch.clientY);
                document.addEventListener("touchmove", onTouchMove, { passive: false });
                document.addEventListener("touchend", onTouchEnd);
            }
        });
    }

    function addAssesseeToRaceBracket(number, options = {}) {
        const { suppressScroll = false } = options;
        const block = document.querySelector(`.bucket-block[data-number="${number}"]`);
        if (!block || block.style.display === "none") return;

        const blockWrapper = document.createElement("div");
        blockWrapper.className = "block-wrapper";
        blockWrapper.setAttribute("data-index", currentIndex);

        const blockInner = document.createElement("div");
        blockInner.className = "block";
        blockInner.setAttribute("data-original-number", number);

        const numberSpan = document.createElement("span");
        numberSpan.className = "number";
        numberSpan.textContent = number;

        const removeBtn = document.createElement("button");
        removeBtn.className = "remove-button";
        removeBtn.textContent = "x";

        blockInner.appendChild(numberSpan);
        blockInner.appendChild(removeBtn);
        blockWrapper.appendChild(blockInner);
        bracket.appendChild(blockWrapper);
        block.style.display = "none";

        if (document.querySelectorAll(".bucket-block").length - bracket.querySelectorAll(".block-wrapper").length <= 0) {
            document.querySelector(".bucket-section").style.display = "none";
            orderSection.style.width = "100%";
            orderSection.classList.add("order-section-centered");
        }

        currentIndex++;

        updateResultString();

        removeBtn.addEventListener("click", (e) => {
            e.stopPropagation();
            bracket.removeChild(blockWrapper);
            block.style.display = "flex";
            if (document.querySelectorAll(".bucket-block").length - bracket.querySelectorAll(".block-wrapper").length > 0) {
                document.querySelector(".bucket-section").style.display = "flex";
            }
            updateResultString();
        });
        removeBtn.addEventListener("touchstart", (e) => {
            e.stopPropagation();
        });

        initDrag(blockWrapper);
        if (!suppressScroll) scrollNewRaceBlockIntoView(blockWrapper);
    }

    const { topButtonContainer, actionsRow, backButton, resetButton, submitButton } = createGameTopToolbar(initialElement, {
        onLoadPrevious: async () => {
            if (activityNumber <= 1) {
                alert("אין מקצה קודם לטעינה.");
                return;
            }
            showLoading();
            let order;
            try {
                order = await fetchPreviousHeatRaceOrder(currentTeamNumber, activityName, activityNumber - 1);
            } catch (e) {
                console.error(e);
                hideLoading();
                alert("שגיאה בטעינת נתונים מהשרת.");
                return;
            }
            hideLoading();
            const allowed = new Set(assesseeNumbers.map(String));
            const filtered = order.filter((n) => allowed.has(String(n)));
            if (filtered.length === 0) {
                alert("לא נמצאו נתוני מיקום במקצה הקודם.");
                return;
            }
            applyRaceFinishOrder(filtered);
        },
    });

    const voiceRecordButton = document.createElement("button");
    voiceRecordButton.className = "race-voice-record-button";
    voiceRecordButton.type = "button";
    voiceRecordButton.innerHTML = '<i class="fas fa-microphone"></i> מצב הקלטה';
    // Place before reset (RTL visual: after סדר קודם, before איפוס)
    if (resetButton && resetButton.parentNode === actionsRow) {
        actionsRow.insertBefore(voiceRecordButton, resetButton);
    } else {
        actionsRow.appendChild(voiceRecordButton);
    }

    let raceVoiceMediaRecorder = null;
    let raceVoiceStream = null;
    let raceVoiceTimeoutId = null;
    let raceVoiceResolveBlob = null;
    let raceVoicePhase = "idle"; // idle | recording | processing
    let raceVoiceStartGeneration = 0;
    let raceVoiceStartedAt = 0;
    let raceRecTimer = null;
    let raceUploadTimer = null;
    let raceMeterCtx = null;
    let raceMeterAnalyser = null;
    let raceMeterData = null;
    let raceLastVoiceAt = 0;
    let raceRecRenderGen = 0;
    let raceRecOpenUrl = null;
    const raceRecKeys = new Set();
    const RACE_VOICE_MAX_MS = 120000;
    const fmtRace = (sec) => {
        sec = Math.max(0, Math.floor(sec || 0));
        return Math.floor(sec / 60) + ":" + String(sec % 60).padStart(2, "0");
    };
    const raceRecKey = () => activityName + "|" + String(currentTeamNumber) + "|" + String(activityNumber);

    gxSacksLiveCss();
    const raceLive = document.createElement("div");
    raceLive.className = "gx-sl";
    raceLive.hidden = true;
    raceLive.setAttribute("aria-live", "polite");
    raceLive.innerHTML = '<div class="gx-sl__row"><span class="gx-sl__dot"></span><span class="gx-sl__time">0:00</span>' +
        '<div class="gx-sl__meter" title="עוצמת המיקרופון"><div class="gx-sl__lvl"></div></div></div>' +
        '<div class="gx-sl__row"><span class="gx-sl__state is-ok">מקליט</span></div>';
    topButtonContainer.parentNode.insertBefore(raceLive, topButtonContainer.nextSibling);
    const raceLiveTime = raceLive.querySelector(".gx-sl__time");
    const raceLiveLevel = raceLive.querySelector(".gx-sl__lvl");
    const raceLiveState = raceLive.querySelector(".gx-sl__state");
    const raceRecs = document.createElement("div");
    raceRecs.className = "gx-recs";
    raceRecs.innerHTML = '<div class="gx-recs__title">הקלטות המקצה</div><div class="gx-recs__list"></div>';
    const raceRecList = raceRecs.querySelector(".gx-recs__list");

    function stopRaceMeter() {
        if (raceMeterCtx) {
            raceMeterCtx.close().catch(() => {});
            raceMeterCtx = null;
        }
        raceMeterAnalyser = null;
        raceMeterData = null;
    }

    function startRaceMeter(stream) {
        stopRaceMeter();
        try {
            const Ctx = window.AudioContext || window.webkitAudioContext;
            if (!Ctx) return;
            raceMeterCtx = new Ctx();
            const source = raceMeterCtx.createMediaStreamSource(stream);
            raceMeterAnalyser = raceMeterCtx.createAnalyser();
            raceMeterAnalyser.fftSize = 512;
            source.connect(raceMeterAnalyser);
            raceMeterData = new Uint8Array(raceMeterAnalyser.fftSize);
        } catch (e) {
            stopRaceMeter();
        }
    }

    function raceMeterLevel() {
        if (!raceMeterAnalyser || !raceMeterData) return 0;
        raceMeterAnalyser.getByteTimeDomainData(raceMeterData);
        let sum = 0;
        for (let i = 0; i < raceMeterData.length; i++) {
            const v = (raceMeterData[i] - 128) / 128;
            sum += v * v;
        }
        return Math.sqrt(sum / raceMeterData.length);
    }

    function setRaceLive(mode) {
        if (raceRecTimer) { clearInterval(raceRecTimer); raceRecTimer = null; }
        if (mode === "idle") {
            raceLive.hidden = true;
            raceLive.classList.remove("is-rec");
            stopRaceMeter();
            return;
        }
        raceLive.hidden = false;
        raceLive.classList.toggle("is-rec", mode === "recording");
        if (mode === "processing") {
            raceLiveState.textContent = "שומר את ההקלטה…";
            raceLiveState.className = "gx-sl__state is-ok";
            return;
        }
        raceLiveState.textContent = "מקליט";
        raceLiveState.className = "gx-sl__state is-ok";
        const tick = () => {
            raceLiveTime.textContent = fmtRace((Date.now() - raceVoiceStartedAt) / 1000);
            const level = raceMeterLevel();
            raceLiveLevel.style.width = Math.min(100, Math.round(Math.sqrt(level) * 220)) + "%";
            if (level > 0.02) raceLastVoiceAt = Date.now();
            const quietFor = Date.now() - raceLastVoiceAt;
            if (quietFor > 8000) {
                raceLiveState.textContent = "מקליט, אבל לא נשמע קול";
                raceLiveState.className = "gx-sl__state is-warn";
            } else {
                raceLiveState.textContent = "מקליט";
                raceLiveState.className = "gx-sl__state is-ok";
            }
        };
        tick();
        raceRecTimer = setInterval(tick, 250);
    }

    function raceRecMeta(rec) {
        const d = new Date(rec.startedAt || Date.now());
        const hh = String(d.getHours()).padStart(2, "0") + ":" + String(d.getMinutes()).padStart(2, "0");
        const where = rec.remote ? " · ☁ מהשרת" : rec.uploaded ? " · ☁ נשמר בשרת" : " · ממתין להעלאה";
        return hh + " · " + fmtRace(rec.dur) + where;
    }

    function closeRacePlayer() {
        if (raceRecOpenUrl) {
            URL.revokeObjectURL(raceRecOpenUrl);
            raceRecOpenUrl = null;
        }
    }

    async function uploadRaceOne(rec) {
        if (!rec || rec.uploaded || rec.remote || !rec.blob || !rec.rid) return;
        try {
            await gxRecServer.upload(rec);
            rec.uploaded = true;
            if (rec.id != null && String(rec.id).indexOf("r:") !== 0) await gxRecDb.put(rec);
        } catch (e) {
            console.warn("race recording upload failed", e);
        }
        const el = raceRecList.querySelector('.gx-rec[data-id="' + rec.id + '"] small');
        if (el) el.textContent = raceRecMeta(rec);
        else if (rec.uploaded) renderRaceRecs();
    }

    async function uploadRacePending() {
        for (const key of raceRecKeys) {
            let list = [];
            try { list = await gxRecDb.list(key); } catch (e) { continue; }
            for (const rec of list) {
                if (!rec.uploaded && rec.blob) await uploadRaceOne(rec);
            }
        }
    }

    async function renderRaceRecs() {
        const gen = ++raceRecRenderGen;
        const key = raceRecKey();
        raceRecKeys.add(key);
        closeRacePlayer();
        let list = [];
        try { list = await gxRecDb.list(key); } catch (e) { list = []; }
        let remote = null;
        try { remote = await gxRecServer.list(key); } catch (e) { remote = null; }
        if (gen !== raceRecRenderGen) return;
        if (remote) {
            const onServer = new Set(remote.map((s) => s.rid));
            for (const rec of list.slice()) {
                if (rec.uploaded && rec.rid && !onServer.has(rec.rid)) {
                    try { await gxRecDb.del(rec.id); } catch (e) { /* ignore */ }
                    list.splice(list.indexOf(rec), 1);
                }
            }
            remote.forEach((s) => {
                if (list.some((rec) => rec.rid === s.rid)) {
                    const mine = list.find((rec) => rec.rid === s.rid);
                    if (mine && !mine.uploaded) { mine.uploaded = true; gxRecDb.put(mine).catch(() => {}); }
                    return;
                }
                list.push({
                    id: "r:" + s.rid,
                    rid: s.rid,
                    key: key,
                    startedAt: s.startedAt,
                    dur: s.dur,
                    mime: s.mime,
                    remote: true,
                    uploaded: true,
                });
            });
            list.sort((a, b) => (a.startedAt || 0) - (b.startedAt || 0));
        }
        if (gen !== raceRecRenderGen) return;
        raceRecList.innerHTML = "";
        if (!list.length) {
            raceRecList.innerHTML = '<span class="gx-recs__empty">אין עדיין הקלטות למקצה הזה</span>';
            return;
        }
        list.forEach((rec, i) => {
            const el = document.createElement("div");
            el.className = "gx-rec";
            el.dataset.id = String(rec.id);
            el.innerHTML = '<div class="gx-rec__head"><button type="button" class="gx-rec__open"><span class="gx-rec__play">▶</span><span><b></b><br><small></small></span></button>' +
                '<button type="button" class="gx-rec__del" title="מחיקת ההקלטה">🗑</button></div><div class="gx-rec__body" hidden></div>';
            el.querySelector("b").textContent = "הקלטה " + (i + 1);
            el.querySelector("small").textContent = raceRecMeta(rec);
            const body = el.querySelector(".gx-rec__body");
            el.querySelector(".gx-rec__open").addEventListener("click", async () => {
                if (!body.hidden) {
                    closeRacePlayer();
                    body.hidden = true;
                    body.innerHTML = "";
                    return;
                }
                raceRecList.querySelectorAll(".gx-rec__body").forEach((node) => { node.hidden = true; node.innerHTML = ""; });
                closeRacePlayer();
                body.hidden = false;
                body.innerHTML = '<span class="gx-recs__empty">טוען…</span>';
                try {
                    let blob = rec.blob;
                    if (!blob && rec.remote) blob = await gxRecServer.audio(rec.key, rec.rid);
                    if (!blob) throw new Error("no audio");
                    raceRecOpenUrl = URL.createObjectURL(blob);
                    const audio = document.createElement("audio");
                    audio.controls = true;
                    audio.style.width = "100%";
                    audio.src = raceRecOpenUrl;
                    body.innerHTML = "";
                    body.appendChild(audio);
                    audio.play().catch(() => {});
                } catch (e) {
                    body.innerHTML = '<span class="gx-recs__empty">לא הצלחתי לטעון את ההקלטה.</span>';
                }
            });
            el.querySelector(".gx-rec__del").addEventListener("click", async () => {
                if (!confirm("למחוק את הקלטה " + (i + 1) + "? היא תימחק מהטלפון ומהשרת.")) return;
                if (rec.uploaded || rec.remote) {
                    try { await gxRecServer.del(rec.key, rec.rid); } catch (e) {
                        alert("לא הצלחתי למחוק מהשרת. ההקלטה נשארה.");
                        return;
                    }
                }
                if (!rec.remote && rec.id != null) {
                    try { await gxRecDb.del(rec.id); } catch (e) { /* ignore */ }
                }
                renderRaceRecs();
            });
            raceRecList.appendChild(el);
        });
    }

    async function saveRaceTake(audioBlob) {
        if (!audioBlob || !audioBlob.size) return;
        const key = raceRecKey();
        raceRecKeys.add(key);
        const rec = {
            key: key,
            rid: gxRid(),
            startedAt: raceVoiceStartedAt || Date.now(),
            dur: raceVoiceStartedAt ? (Date.now() - raceVoiceStartedAt) / 1000 : 0,
            mime: audioBlob.type || "audio/webm",
            blob: audioBlob,
            events: [],
            live: false,
            uploaded: false,
        };
        try {
            rec.id = await gxRecDb.put(rec);
        } catch (e) {
            console.error("race recording save failed", e);
            return;
        }
        renderRaceRecs();
        uploadRaceOne(rec);
    }

    function disposeRaceVoiceUi() {
        setRaceLive("idle");
        if (raceUploadTimer) { clearInterval(raceUploadTimer); raceUploadTimer = null; }
        closeRacePlayer();
        try { raceLive.remove(); } catch (e) { /* ignore */ }
        try { raceRecs.remove(); } catch (e) { /* ignore */ }
    }

    raceUploadTimer = setInterval(() => { uploadRacePending(); }, 45000);

    function setRaceVoiceButtonIdle() {
        raceVoicePhase = "idle";
        voiceRecordButton.disabled = false;
        voiceRecordButton.classList.remove("recording", "processing");
        voiceRecordButton.innerHTML = '<i class="fas fa-microphone"></i> מצב הקלטה';
        setRaceLive("idle");
    }

    function clearRaceBracketForReorder() {
        while (bracket && bracket.querySelector(".block-wrapper")) {
            bracket.removeChild(bracket.querySelector(".block-wrapper"));
        }
        document.querySelectorAll(".bucket-block").forEach((b) => {
            b.style.display = "flex";
        });
        if (orderSection) {
            orderSection.classList.remove("order-section-centered");
            orderSection.style.width = "";
            orderSection.style.display = "flex";
        }
        if (bucketSection) bucketSection.style.display = "flex";
        currentIndex = 0;
        raceAssesseesOrder = null;
    }

    function applyRaceFinishOrder(orderedNumbers) {
        clearRaceBracketForReorder();
        orderedNumbers.forEach((num) => addAssesseeToRaceBracket(num, { suppressScroll: true }));
        const lastRaceWrapper = bracket.querySelector(".block-wrapper:last-child");
        scrollNewRaceBlockIntoView(lastRaceWrapper);
        updateResultString();
    }

    function stopRaceVoiceTracks() {
        if (raceVoiceStream) {
            try {
                raceVoiceStream.getTracks().forEach((track) => track.stop());
            } catch (e) {
                console.error(e);
            }
            raceVoiceStream = null;
        }
        if (raceVoiceTimeoutId) {
            clearTimeout(raceVoiceTimeoutId);
            raceVoiceTimeoutId = null;
        }
        stopRaceMeter();
    }

    function finishRaceVoiceBlob(audioBlob) {
        const resolve = raceVoiceResolveBlob;
        raceVoiceResolveBlob = null;
        raceVoiceMediaRecorder = null;
        stopRaceVoiceTracks();
        if (typeof resolve === "function") resolve(audioBlob || new Blob());
    }

    function stopRaceVoiceRecording() {
        if (!raceVoiceMediaRecorder) return;
        try {
            if (raceVoiceMediaRecorder.state === "recording") {
                if (typeof raceVoiceMediaRecorder.requestData === "function") {
                    try {
                        raceVoiceMediaRecorder.requestData();
                    } catch (e) {
                        /* ignore */
                    }
                }
                raceVoiceMediaRecorder.stop();
            } else if (raceVoiceMediaRecorder.state === "inactive") {
                finishRaceVoiceBlob(new Blob());
            }
        } catch (e) {
            console.error(e);
            finishRaceVoiceBlob(new Blob());
        }
    }

    async function startRaceVoiceRecording() {
        if (!navigator.mediaDevices || typeof navigator.mediaDevices.getUserMedia !== "function") {
            throw new Error("getUserMedia unavailable");
        }
        if (typeof MediaRecorder === "undefined") {
            throw new Error("MediaRecorder unavailable");
        }

        const startGeneration = ++raceVoiceStartGeneration;

        // Call getUserMedia immediately (same pattern as recording.js) so Chrome
        // keeps the user-gesture and shows the real permission prompt.
        const stream = await navigator.mediaDevices.getUserMedia({ audio: true });
        if (startGeneration !== raceVoiceStartGeneration) {
            stream.getTracks().forEach((t) => t.stop());
            return new Blob();
        }

        const audioChunks = [];
        let mediaRecorder;
        try {
            mediaRecorder = new MediaRecorder(stream);
        } catch (e) {
            stream.getTracks().forEach((t) => t.stop());
            throw e;
        }

        if (startGeneration !== raceVoiceStartGeneration) {
            stream.getTracks().forEach((t) => t.stop());
            return new Blob();
        }

        raceVoiceMediaRecorder = mediaRecorder;
        raceVoiceStream = stream;
        raceVoicePhase = "recording";
        raceVoiceStartedAt = Date.now();
        raceLastVoiceAt = raceVoiceStartedAt;
        startRaceMeter(stream);
        setRaceLive("recording");
        // Each take is a full heat order — clear any previous blocks before recording.
        clearRaceBracketForReorder();
        voiceRecordButton.classList.remove("processing");
        voiceRecordButton.classList.add("recording");
        voiceRecordButton.innerHTML = '<i class="fas fa-stop"></i> עצור הקלטה';

        return new Promise((resolve) => {
            raceVoiceResolveBlob = resolve;

            mediaRecorder.ondataavailable = (event) => {
                if (event.data && event.data.size > 0) audioChunks.push(event.data);
            };

            mediaRecorder.onerror = (event) => {
                console.error("MediaRecorder error", event);
                finishRaceVoiceBlob(new Blob());
            };

            mediaRecorder.onstop = () => {
                const mime = mediaRecorder.mimeType || "audio/webm";
                const audioBlob = new Blob(audioChunks, { type: mime });
                finishRaceVoiceBlob(audioBlob);
            };

            try {
                mediaRecorder.start(250);
            } catch (e) {
                console.error(e);
                try {
                    mediaRecorder.start();
                } catch (e2) {
                    console.error(e2);
                    finishRaceVoiceBlob(new Blob());
                    return;
                }
            }

            raceVoiceTimeoutId = setTimeout(() => {
                if (mediaRecorder.state === "recording") {
                    stopRaceVoiceRecording();
                }
            }, RACE_VOICE_MAX_MS);
        });
    }

    async function processRaceVoiceRecording(audioBlob) {
        raceVoicePhase = "processing";
        voiceRecordButton.disabled = true;
        voiceRecordButton.classList.remove("recording");
        voiceRecordButton.classList.add("processing");
        voiceRecordButton.innerHTML = '<i class="fas fa-spinner"></i> מעבד…';
        setRaceLive("processing");

        try {
            if (!audioBlob || audioBlob.size === 0) {
                alert("לא נקלט אודיו. נסה שוב.");
                return;
            }

            try { await saveRaceTake(audioBlob); } catch (e) { console.error(e); }

            let transcription;
            try {
                const transcribed = await transcribeRaceAudio(audioBlob);
                transcription = transcribed.transcription;
            } catch (e) {
                console.error(e);
                alert("שגיאה בתמלול ההקלטה. נא לנסות שנית. ההקלטה נשמרה למטה.");
                return;
            }

            const trimmed = (transcription || "").trim();
            if (!trimmed) {
                alert("לא זוהה טקסט בהקלטה. ההקלטה נשמרה למטה.");
                return;
            }

            console.log("race voice transcription:", trimmed);
            const normalized = normalizeRaceTranscript(
                trimmed,
                currentTeamNumber,
                assesseeNumbers
            );
            console.log("race voice normalized:", normalized);

            const parsed = parseRaceOrder(normalized, assesseeNumbers);
            if (parsed.ordered.length === 0) {
                alert("לא זוהו מספרי מוערכים תקינים מההקלטה. ההקלטה נשמרה למטה.");
                return;
            }

            applyRaceFinishOrder(parsed.ordered);
        } finally {
            setRaceVoiceButtonIdle();
        }
    }

    voiceRecordButton.addEventListener("click", async () => {
        if (raceVoicePhase === "processing" || voiceRecordButton.disabled) {
            return;
        }

        // Toggle stop while recording (same as recording.js)
        if (raceVoicePhase === "recording") {
            stopRaceVoiceRecording();
            return;
        }

        try {
            const audioBlob = await startRaceVoiceRecording();
            if (!audioBlob || audioBlob.size === 0) {
                if (raceVoicePhase === "idle") return;
                setRaceVoiceButtonIdle();
                alert("לא נקלט אודיו או שההקלטה בוטלה.");
                return;
            }
            await processRaceVoiceRecording(audioBlob);
        } catch (e) {
            console.error("race voice start failed:", e);
            stopRaceVoiceTracks();
            raceVoiceMediaRecorder = null;
            raceVoiceResolveBlob = null;
            setRaceVoiceButtonIdle();
            const name = e && e.name ? e.name : "";
            const msg = e && e.message ? String(e.message) : "";
            let userMsg = "לא ניתן להתחיל הקלטה. בדוק הרשאות מיקרופון ונסה שוב.";
            if (name === "NotAllowedError" || /Permission|NotAllowed|denied/i.test(msg)) {
                userMsg =
                    "הגישה למיקרופון נחסמה או לא אושרה.\n" +
                    "ב-Chrome: לחץ על מנעול ליד הכתובת → מיקרופון → אפשר, ורענן את הדף.";
            } else if (/unavailable|MediaRecorder/i.test(msg)) {
                userMsg = "הדפדפן לא תומך בהקלטה כאן. נסה בדפדפן אחר.";
            }
            alert(userMsg);
        }
    });
    const instructionsUI = createActivityInstructionsModal(
        initialElement,
        "דרגו לפי סדר הגעה – הראשון שתבחרו הוא שהגיע ראשון. במצב הקלטה אמרו רק את המספרים האחרונים 1–50 בעברית (למשל אחת, שתיים, שתים עשרה, ארבעים ואחד, חמישים) — בלי קידומת הצוות. לצירופים כמו 28 אמרו עם ו: עשרים ושמונה. אפשר לתקן ידנית אחר כך."
    );

    const gameLayout = document.createElement("div");
    gameLayout.className = "game-layout";
    initialElement.appendChild(gameLayout);
    initialElement.appendChild(raceRecs);
    renderRaceRecs();

    bucketSection = document.createElement("div");
    bucketSection.className = "bucket-section";
    gameLayout.appendChild(bucketSection);

    const bucketTitle = document.createElement("div");
    bucketTitle.className = "bucket-title";
    bucketTitle.textContent = "בחר מוערכים";
    bucketSection.appendChild(bucketTitle);

    const bucketItems = document.createElement("div");
    bucketItems.className = "bucket-items";
    bucketSection.appendChild(bucketItems);

    for (let i = 0; i < assesseeNumbers.length; i++) {
        const block = document.createElement("div");
        block.className = "bucket-block";
        block.dataset.number = assesseeNumbers[i];
        block.textContent = assesseeNumbers[i];
        bucketItems.appendChild(block);
    }

    orderSection = document.createElement("div");
    orderSection.className = "order-section";
    gameLayout.appendChild(orderSection);

    bracket = document.createElement("div");
    bracket.className = "bracket";
    bracket.setAttribute("data-max-capacity", "7");
    orderSection.appendChild(bracket);

    const bracketTitle = document.createElement("div");
    bracketTitle.className = "bracket-title";
    bracketTitle.textContent = "Box Section 1";

    document.querySelectorAll(".bucket-block").forEach((block) => {
        block.addEventListener("click", () => {
            addAssesseeToRaceBracket(block.dataset.number);
        });
    });

    // Back to menu button event handler
    backButton.addEventListener("click", () => {
        if (raceVoicePhase === "recording") {
            raceVoiceStartGeneration += 1;
            stopRaceVoiceRecording();
            finishRaceVoiceBlob(new Blob());
        }
        stopRaceVoiceTracks();
        raceVoiceMediaRecorder = null;
        raceVoiceResolveBlob = null;
        raceVoicePhase = "idle";
        disposeRaceVoiceUi();

        // Remove all game content (button container and game layout)
        const buttonContainer = initialElement.querySelector('.top-button-container');
        const gameLayout = initialElement.querySelector('.game-layout');
        const activityNameDisplay = initialElement.querySelector('.activity-name-banner');
        
        backButton.remove();
        if (buttonContainer) buttonContainer.remove();
        if (gameLayout) gameLayout.remove();
        if (activityNameDisplay) activityNameDisplay.remove();
        instructionsUI.destroy();

        // Reset current game
        currentGame = null;
        
        // Display main menu
        displayMenu();
    });
    
    resetButton.addEventListener("click", () => {
        resetGame();
    });
    
    // Validation check
    submitButton.addEventListener("click", async () => {
        const allBucketBlocksNumber = document.querySelectorAll(".bucket-block").length;
        // const allHiddenBlocks = Array.from(allBucketBlocks).filter(block => block.style.display === "none");
        const orderBlocksNumber = bracket.querySelectorAll(".block-wrapper").length;
        const formValid = orderBlocksNumber > 0 && orderBlocksNumber <= allBucketBlocksNumber;

        if (!formValid) {
            alert("יש להוסיף מוערכים למקצה זה.");
            return;
        }

        // If there are blocks left in bucket section, ask for confirmation
        if (orderBlocksNumber < allBucketBlocksNumber) {
            const remainingBlocks = allBucketBlocksNumber - orderBlocksNumber;
            const confirmMessage = `יש ${remainingBlocks} מוערכים שלא סודרו במקצה זה. האם אתה בטוח שברצונך להמשיך?`;
            const userConfirmed = confirm(confirmMessage);
            
            if (!userConfirmed) {
                return; // User chose not to continue, let them fix the form
            }
        }

        // Show loading state
        submitButton.disabled = true;
        submitButton.textContent = "שולח...";

        // Show loading and hide sections
        showLoading();

        // Hide sections while submitting
        const bucketSection = document.querySelector(".bucket-section");
        const orderSection = document.querySelector(".order-section");
        if (bucketSection) bucketSection.style.display = "none";
        if (orderSection){
            orderSection.classList.remove("order-section-centered");
            orderSection.style.display = "none";
        }
        
        // Submit activity
        const assesseeNumbers = raceAssesseesOrder.split(",");
        const resultString = assesseeNumbers.map(number => {
            const id = numberToIdMap[number];
            return `${number}:${id}`;
        }).join(",");
        const succeeded = await submitActivity(currentTeamNumber, currentTeamID, activityName, activityNumber, resultString);
        
        // Hide loading
        hideLoading();
        
        if (succeeded){
            // Show loading state
            submitButton.disabled = false;
            submitButton.textContent = "שליחה";

            // Show success toast
            showSuccessToast();
            
            updateActivityNumber(activityName, activityNumber);
            activityNumber += 1;
            console.log("incremented activity number locally to: ", activityNumber);
            resetGame();
        } else {
            alert("שגיאה בשליחת נתונים לשרת. נא לנסות שנית.");
            // Show sections again if submission failed
            if (bucketSection) bucketSection.style.display = "flex";
            if (orderSection) {
                orderSection.style.display = "flex";
                orderSection.classList.add("order-section-centered");
            }
            // Show loading state
            submitButton.disabled = false;
            submitButton.textContent = "שליחה";
        }
    });

    function resetGame(){
        bracket.querySelectorAll(".block-wrapper").forEach((wrapper) => {
            bracket.removeChild(wrapper);
        });
        document.querySelectorAll(".bucket-block").forEach((block) => {
            block.style.display = "flex";
        });
        document.querySelector(".bucket-section").style.display = "flex";
        document.querySelector(".order-section").style.display = "flex";
        raceAssesseesOrder = null;
        currentIndex = 0;

        const banner = document.querySelector(".activity-name-banner");
        if (banner) {
            console.log ("in resetGame, displaying banner with activity number: ", activityNumber);
            setActivityTitleBannerContent(banner, activityLabel, activityNumber);
        }
        renderRaceRecs();
    }
}

/**
 * Fetches finish order from get_team_activity_data for one heat (by place ascending).
 * Prefers activity[heat] (e.g. sprints["11"] → place) over places[heat][0].
 * redisActivityName: e.g. "sprints", "crawls", "sociometric_stretcher"
 */
async function fetchPreviousHeatRaceOrder(teamNumber, redisActivityName, previousHeatNumber) {
    const heatKey = String(previousHeatNumber);
    const response = await fetch("https://misc-ten.vercel.app/get_team_activity_data", {
        method: "POST",
        headers: { "Content-Type": "application/json", "Authorization": "Bearer " + GIBUSH_API_TOKEN },
        body: JSON.stringify({
            team_number: String(teamNumber),
            activity_names: redisActivityName,
        }),
    });
    if (!response.ok) {
        throw new Error(`get_team_activity_data ${response.status}`);
    }
    const data = await response.json();
    if (data && typeof data.error === "string") {
        throw new Error(data.error);
    }
    const tn = String(teamNumber);
    let teamData = data[tn];
    if (!teamData && data) {
        const keys = Object.keys(data);
        const match = keys.find((k) => String(k) === tn);
        if (match != null) teamData = data[match];
    }
    if (!teamData || typeof teamData !== "object") {
        return [];
    }
    const entries = [];
    for (const assesseeNum of Object.keys(teamData)) {
        const act = teamData[assesseeNum]?.[redisActivityName];
        if (!act || typeof act !== "object") continue;

        let place = null;
        const direct =
            act[heatKey] !== undefined && act[heatKey] !== null
                ? act[heatKey]
                : act[previousHeatNumber];
        if (direct !== undefined && direct !== null && typeof direct !== "object") {
            const p = Number(direct);
            if (Number.isFinite(p)) place = p;
        }
        if (place == null) {
            const places = act.places;
            if (places && typeof places === "object") {
                const arr = places[heatKey] ?? places[previousHeatNumber];
                if (Array.isArray(arr) && arr.length >= 1) {
                    const p = Number(arr[0]);
                    if (Number.isFinite(p)) place = p;
                }
            }
        }
        if (place == null) continue;
        entries.push({ num: String(assesseeNum), place });
    }
    entries.sort((a, b) => a.place - b.place || a.num.localeCompare(b.num, undefined, { numeric: true }));
    return entries.map((e) => e.num);
}

async function submitActivity(currentTeamNumber, currentTeamID, activityName, activityNumber, resultString, extra){
    try {
        const response = await fetch("https://misc-ten.vercel.app/submit_activity", {
            method: "POST",
            headers: {
                "Content-Type": "application/json",
                "Authorization": "Bearer " + GIBUSH_API_TOKEN
            },
            body: JSON.stringify(Object.assign({
                team_number: currentTeamNumber,
                team_id: currentTeamID,
                activity_name: activityName,
                activity_number: activityNumber,
                results: resultString
            }, extra || {})),
        });

        if (!response.ok) {
            console.error("Server returned an error:", response.status);
            return false;
        }

        const data = await response.json();
        console.log("submitActivity response:", data);
        return data.success === true;
    } catch (error) {
        console.error("submitActivity fetch error:", error);
        return false;
    }
}

// Utility function to show/hide loader
function showLoading() {
  // Remove existing canvas and loader first
  $('#hichartsJS').remove();
  $('#loading-spinner').remove();

  $('<div id="loading-spinner" style="margin-top:10px; text-align:center;">' +
    '<img src="https://i.gifer.com/7YUL.gif" alt="Loading..." width="50">' +
    '</div>').insertAfter($(initialElement));
}

function hideLoading() {
    $('#loading-spinner').remove();
}

function showSuccessToast(toastMessage = "הטופס נשלח בהצלחה!") {
    // Remove any existing toast
    const existingToast = document.querySelector('.success-toast');
    if (existingToast) {
        existingToast.remove();
    }
    
    // Create toast element
    const toast = document.createElement('div');
    toast.className = 'success-toast';
    toast.innerHTML = `
        <div class="toast-content">
            <i class="fas fa-check-circle"></i>
            <span>${toastMessage}</span>
        </div>
    `;
    
    // Insert after submit button
    const submitButton = document.querySelector('.submit-button');
    if (submitButton && submitButton.parentNode) {
        submitButton.parentNode.insertBefore(toast, submitButton.nextSibling);
    }
    
    // Trigger fade in
    setTimeout(() => {
        toast.classList.add('show');
    }, 10);
    
    // Auto remove after 3 seconds
    setTimeout(() => {
        toast.classList.remove('show');
        setTimeout(() => {
            if (toast.parentNode) {
                toast.parentNode.removeChild(toast);
            }
        }, 300);
    }, 3000);
}
