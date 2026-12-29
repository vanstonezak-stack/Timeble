const $ = (selector) => document.querySelector(selector);
const state = { challenge: null, roundIndex: 0, results: [], playerToken: null, busy: false };
const dayNames = ["SUN","MON","TUE","WED","THU","FRI","SAT"];
const monthNames = ["JAN","FEB","MAR","APR","MAY","JUN","JUL","AUG","SEP","OCT","NOV","DEC"];

function getPlayerToken() {
  let token = localStorage.getItem("timeble-player-token");
  if (!token) {
    token = crypto.randomUUID ? crypto.randomUUID() + crypto.randomUUID() : Array.from(crypto.getRandomValues(new Uint8Array(32)), b => b.toString(16).padStart(2,"0")).join("");
    localStorage.setItem("timeble-player-token", token);
  }
  return token;
}
function escapeHTML(value) {
  return String(value ?? "").replace(/[&<>"']/g, ch => ({"&":"&amp;","<":"&lt;",">":"&gt;",'"':"&quot;","'":"&#39;"}[ch]));
}
function formatDate(dateString) {
  const [year,month,day] = dateString.split("-").map(Number);
  const date = new Date(Date.UTC(year,month-1,day));
  return dayNames[date.getUTCDay()] + " " + String(day).padStart(2,"0") + " " + monthNames[month-1] + " " + year;
}
function updateProgress() {
  const n = state.roundIndex + 1;
  $("#round-indicator").innerHTML = "ROUND 0" + n + " <span>OF 03</span>";
  const photoIndex = $("#game-view .photo-index");
  if (photoIndex) photoIndex.textContent = "0" + n + " / 03";
  $("#progress-fill").style.width = (n / 3 * 100) + "%";
  document.querySelectorAll(".round-mini").forEach((el,i) => {
    el.classList.toggle("active", i === state.roundIndex);
    el.classList.toggle("done", i < state.roundIndex);
    el.querySelector("small").textContent = i < state.roundIndex ? "Guess submitted" : i === state.roundIndex ? "Ready for your guess" : "Waiting";
    el.querySelector("i").textContent = i < state.roundIndex ? "✓" : i === state.roundIndex ? "●" : "○";
  });
}
function renderUnavailable(message) {
  $("#game-view").innerHTML = '<section class="unavailable"><div class="note-icon">✳</div><div class="eyebrow">THE DAILY PHOTO BANK</div><h2>Good things take<br><em>a little time.</em></h2><p>' + escapeHTML(message || "We are preparing the verified photo collection. A challenge will appear here once three photographs have passed the capture-time, timezone, visual and image-rights checks.") + '</p><span class="daily-reset">NO DEMO ANSWERS · NO UNVERIFIED PHOTOS</span></section>';
  $("#round-indicator").innerHTML = 'PHOTO BANK <span>IN PREPARATION</span>';
  $("#progress-fill").style.width = "0%";
  document.querySelectorAll(".round-mini").forEach(el => {
    el.classList.remove("active","done");
    el.querySelector("small").textContent = "Awaiting verified photo";
    el.querySelector("i").textContent = "○";
  });
}
function renderRound() {
  const round = state.challenge.rounds[state.roundIndex];
  updateProgress();
  $("#game-view").innerHTML = '<div class="photo-card"><div class="photo-art"><img src="' + escapeHTML(round.imageUrl) + '" alt="' + escapeHTML(round.title) + '" loading="eager"><div class="photo-tag"><span class="pin-dot"></span> PHOTO 0' + (state.roundIndex+1) + ' <span class="tag-divider">/</span> LOCATION HIDDEN</div><div class="photo-caption">A MOMENT, SOMEWHERE.</div></div><div class="photo-foot"><span><i class="tiny-lock">◉</i> Location revealed after your guess</span><span class="photo-index">0' + (state.roundIndex+1) + ' / 03</span></div></div><aside class="guess-card"><div class="card-kicker">YOUR GUESS <span class="kicker-line"></span></div><h2>What time was this photo taken?</h2><p class="hint">Look at the shadows, the sky and the quality of the light.</p><label class="input-label" for="time-input">ENTER YOUR BEST GUESS</label><div class="time-input-wrap"><input id="time-input" type="text" inputmode="numeric" maxlength="5" placeholder="HH:MM" autocomplete="off"><span class="clock-icon">◷</span></div><div class="input-help">24-hour time <span>·</span> e.g. 17:42</div><p class="input-error" id="input-error" role="alert"></p><button class="primary-button" id="submit-guess">LOCK IN GUESS <span>↗</span></button><div class="scoring-note"><span class="sparkle">✳</span> Exact time = 1,000 points. Closer is better.</div></aside>';
  const input = $("#time-input");
  input.addEventListener("input", e => {
    let value = e.target.value.replace(/[^0-9]/g,"").slice(0,4);
    if (value.length > 2) value = value.slice(0,2) + ":" + value.slice(2);
    e.target.value = value;
    $("#input-error").textContent = "";
  });
  input.addEventListener("keydown", e => { if (e.key === "Enter") submitGuess(); });
  $("#submit-guess").addEventListener("click", submitGuess);
}
function parseTime(value) {
  if (!/^([01]\d|2[0-3]):[0-5]\d$/.test(value)) return null;
  const [h,m] = value.split(":").map(Number);
  return h * 60 + m;
}
async function submitGuess() {
  if (state.busy) return;
  const guess = $("#time-input").value;
  if (parseTime(guess) === null) {
    $("#input-error").textContent = "Enter a valid time between 00:00 and 23:59.";
    $("#time-input").focus();
    return;
  }
  state.busy = true;
  $("#submit-guess").disabled = true;
  $("#submit-guess").textContent = "CHECKING YOUR GUESS…";
  try {
    const round = state.challenge.rounds[state.roundIndex];
    const response = await fetch("/api/guess", {
      method: "POST",
      headers: {"content-type":"application/json"},
      body: JSON.stringify({challengeId:state.challenge.challengeId,roundId:round.roundId,guess,playerToken:state.playerToken})
    });
    const data = await response.json();
    if (!response.ok) throw new Error(data.error || "Your guess could not be checked.");
    state.results[state.roundIndex] = data;
    renderReveal(data, round);
  } catch (error) {
    $("#input-error").textContent = error.message;
    $("#submit-guess").disabled = false;
    $("#submit-guess").textContent = "LOCK IN GUESS ↗";
  } finally {
    state.busy = false;
  }
}
function renderReveal(result, round) {
  updateProgress();
  $("#game-view").innerHTML = '<div class="photo-card"><div class="photo-art"><img src="' + escapeHTML(round.imageUrl) + '" alt="' + escapeHTML(round.title) + '"><div class="photo-tag"><span class="pin-dot"></span> PHOTO 0' + (state.roundIndex+1) + ' <span class="tag-divider">/</span> REVEALED</div><div class="photo-caption">A MOMENT, SOMEWHERE.</div></div><div class="photo-foot"><span>Photograph by ' + escapeHTML(result.photographer) + '</span><span class="photo-index">0' + (state.roundIndex+1) + ' / 03</span></div></div><aside class="guess-card reveal-card"><div class="card-kicker">THE REVEAL <span class="kicker-line"></span></div><div class="reveal-score"><small>ROUND SCORE</small><strong>' + Number(result.score).toLocaleString("en-GB") + '</strong><span> / 1,000 POINTS</span></div><div class="reveal-times"><div><small>YOUR GUESS</small><b>' + escapeHTML(result.guess) + '</b></div><div><small>ACTUAL TIME</small><b class="actual-time">' + escapeHTML(result.answer) + '</b></div></div><div class="reveal-location"><small>WHERE IT WAS TAKEN</small><b>' + escapeHTML(result.location) + '</b><span>' + escapeHTML(result.timezone) + '</span></div><div class="reveal-credit">Photo: ' + escapeHTML(result.photographer) + ' · ' + escapeHTML(result.licence) + ' · <a href="' + escapeHTML(result.sourceUrl) + '" target="_blank" rel="noopener noreferrer">Original source ↗</a></div><button class="primary-button" id="next-round">' + (state.roundIndex === 2 ? "SEE DAILY RESULTS" : "NEXT PHOTO") + ' <span>↗</span></button></aside>';
  $("#next-round").addEventListener("click", () => {
    if (state.roundIndex === 2) renderResults();
    else { state.roundIndex++; renderRound(); }
  });
}
function renderResults() {
  const total = state.results.reduce((sum,result) => sum + Number(result.score),0);
  $("#game-view").innerHTML = '<div class="result-view" style="grid-column:1/-1"><div class="eyebrow">DAILY CHALLENGE / COMPLETE</div><h2 style="font-size:clamp(34px,5vw,54px);letter-spacing:-2px;margin:18px 0 8px">You read the light.</h2><p class="lede">Three moments. Three guesses. Your score is locked in.</p><div class="result-score"><div><small>YOUR DAILY SCORE</small><strong>' + total.toLocaleString("en-GB") + '</strong><small>OUT OF 3,000 POINTS</small></div><div style="color:var(--accent);font-size:12px;font-weight:800">3 / 3 COMPLETE</div></div><div class="result-rows">' + state.results.map((r,i) => '<div class="result-row"><div><small>ROUND 0' + (i+1) + ' · YOUR GUESS</small><b>' + escapeHTML(r.guess) + '</b></div><div><small>ACTUAL TIME</small><b>' + escapeHTML(r.answer) + '</b></div><strong>+ ' + Number(r.score).toLocaleString("en-GB") + ' PTS</strong></div>').join("") + '</div><p class="restart-note">Your result is saved anonymously. Your player ID stays on this device.</p><button class="primary-button" id="share-score" style="width:240px;margin-top:24px">SHARE YOUR SCORE ↗</button></div>';
  $("#round-indicator").innerHTML = "CHALLENGE <span>COMPLETE</span>";
  $("#progress-fill").style.width = "100%";
  document.querySelectorAll(".round-mini").forEach(el => {el.classList.remove("active");el.classList.add("done");});
  $("#share-score").addEventListener("click", async () => {
    const text = "I scored " + total.toLocaleString("en-GB") + "/3,000 on Timeble today. Can you read the light?";
    if (navigator.share) { try { await navigator.share({title:"My Timeble score",text,url:location.origin}); } catch {} }
    else if (navigator.clipboard) { await navigator.clipboard.writeText(text + " " + location.origin); $("#share-score").textContent = "SCORE COPIED ✓"; }
  });
}
async function init() {
  $("#year").textContent = new Date().getUTCFullYear();
  $("#today-label").textContent = "UTC DAILY EDITION";
  state.playerToken = getPlayerToken();
  try {
    const response = await fetch("/api/challenge",{cache:"no-store"});
    const data = await response.json();
    if (!response.ok) return renderUnavailable(data.error);
    if (!Array.isArray(data.rounds) || data.rounds.length !== 3) return renderUnavailable();
    state.challenge = data;
    $("#today-label").textContent = formatDate(data.challengeDate);
    const start = new Date(Date.UTC(2026,0,1));
    const today = new Date(data.challengeDate + "T00:00:00Z");
    $("#edition").textContent = String(Math.max(1,Math.floor((today-start)/86400000)+1)).padStart(3,"0");
    renderRound();
  } catch {
    renderUnavailable("We couldn't reach the challenge service. Please refresh in a moment.");
  }
}
async function loadLeaderboard() {
  const content = $("#leaderboard-content");
  content.innerHTML = '<p class="leaderboard-loading">Loading today\'s scores…</p>';
  try {
    const response = await fetch("/api/leaderboard?playerToken=" + encodeURIComponent(state.playerToken), {cache:"no-store"});
    const data = await response.json();
    if (!response.ok) throw new Error(data.error || "Leaderboard unavailable.");
    if (!data.entries.length) {
      content.innerHTML = '<p class="leaderboard-empty">No completed scores yet today. Finish all three rounds to claim the first place.</p>';
      return;
    }
    content.innerHTML = '<div class="leaderboard-summary">' + data.players + ' COMPLETED PLAYERS TODAY' + (data.yourRank ? '<span>YOUR POSITION · #' + data.yourRank + '</span>' : '') + '</div><div class="leaderboard-table"><div class="leaderboard-head"><span>RANK</span><span>PLAYER</span><span>SCORE</span></div>' + data.entries.map(entry => '<div class="leaderboard-entry' + (entry.is_you ? ' is-you' : '') + '"><b>#' + entry.rank + '</b><span>' + escapeHTML(entry.player) + (entry.is_you ? ' <small>YOU</small>' : '') + '</span><strong>' + Number(entry.score).toLocaleString("en-GB") + '</strong></div>').join("") + '</div>' + (data.players > data.entries.length ? '<p class="leaderboard-footnote">Showing the top 100 scores.</p>' : '');
  } catch (error) {
    content.innerHTML = '<p class="leaderboard-empty">' + escapeHTML(error.message) + '</p>';
  }
}
document.querySelectorAll("[data-open]").forEach(button => button.addEventListener("click",() => {
  $("#"+button.dataset.open).classList.add("open");
  if (button.dataset.open === "leaderboard-modal") loadLeaderboard();
}));
const mobileMenu = $(".mobile-menu");
const mainNav = $("#main-nav");
mobileMenu.addEventListener("click", () => {
  const isOpen = mainNav.classList.toggle("mobile-open");
  mobileMenu.setAttribute("aria-expanded", String(isOpen));
  mobileMenu.setAttribute("aria-label", isOpen ? "Close menu" : "Open menu");
  mobileMenu.textContent = isOpen ? "×" : "☰";
});
mainNav.querySelectorAll("button").forEach(button => button.addEventListener("click", () => {
  mainNav.classList.remove("mobile-open");
  mobileMenu.setAttribute("aria-expanded", "false");
  mobileMenu.setAttribute("aria-label", "Open menu");
  mobileMenu.textContent = "☰";
}));
document.querySelectorAll(".modal-close").forEach(button => button.addEventListener("click",() => button.closest(".modal-backdrop").classList.remove("open")));
document.querySelectorAll(".modal-backdrop").forEach(modal => modal.addEventListener("click",event => {if(event.target===modal)modal.classList.remove("open");}));
document.addEventListener("keydown",event => {if(event.key==="Escape")document.querySelectorAll(".modal-backdrop.open").forEach(modal=>modal.classList.remove("open"));});
init();