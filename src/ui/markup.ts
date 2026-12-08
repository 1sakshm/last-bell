import { publicPath } from '../paths';

const key = (label: string) => `<kbd>${label}</kbd>`;

export const UI_MARKUP = `
  <div class="lb-viewport" data-ref="viewport"></div>
  <div class="lb-letterbox" data-ref="letterbox" aria-hidden="true"><i></i><i></i></div>
  <div class="lb-flash" data-ref="flash" aria-hidden="true"></div>
  <div class="lb-danger" data-ref="danger" aria-hidden="true"></div>

  <!-- ============ HUD ============ -->
  <section class="lb-hud" data-ref="hud" aria-label="Fight status" hidden>
    <div class="lb-hud-side lb-hud-player">
      <div class="lb-hud-name"><span class="lb-corner-chip blue">BLUE</span><strong>YOU</strong><span class="lb-kd" data-ref="playerKd"></span></div>
      <div class="lb-bar lb-health"><i class="lb-bar-recover" data-ref="playerRecover"></i><i class="lb-bar-chip" data-ref="playerChip"></i><i class="lb-bar-fill" data-ref="playerHealth"></i></div>
      <div class="lb-bar lb-stamina"><i class="lb-bar-fill" data-ref="playerStamina"></i></div>
      <div class="lb-momentum" data-ref="playerMomentumWrap"><i data-ref="playerMomentum"></i><span>HAYMAKER <b>F</b></span></div>
    </div>
    <div class="lb-hud-center">
      <div class="lb-round-pips" data-ref="roundPips"></div>
      <strong class="lb-clock" data-ref="timer">1:30</strong>
      <small class="lb-phase" data-ref="phase">ROUND 1</small>
    </div>
    <div class="lb-hud-side lb-hud-opponent">
      <div class="lb-hud-name"><span class="lb-kd" data-ref="opponentKd"></span><strong data-ref="opponentName">THE KID</strong><span class="lb-corner-chip red">RED</span></div>
      <div class="lb-bar lb-health"><i class="lb-bar-recover" data-ref="opponentRecover"></i><i class="lb-bar-chip" data-ref="opponentChip"></i><i class="lb-bar-fill" data-ref="opponentHealth"></i></div>
      <div class="lb-bar lb-stamina"><i class="lb-bar-fill" data-ref="opponentStamina"></i></div>
      <div class="lb-momentum" data-ref="opponentMomentumWrap"><i data-ref="opponentMomentum"></i><span>HAYMAKER</span></div>
    </div>
  </section>

  <div class="lb-callouts" data-ref="callouts" aria-live="polite"></div>
  <div class="lb-combo" data-ref="combo" aria-hidden="true"><strong data-ref="comboCount">2</strong><span>HIT COMBO</span></div>
  <div class="lb-announce" data-ref="announce" aria-live="assertive"></div>
  <div class="lb-hints" data-ref="hints" hidden>
    <span>${key('WASD')} MOVE</span><span>${key('J')} JAB</span><span>${key('K')} CROSS</span><span>${key('L')} HOOK</span><span>${key('U')} UPPER</span>
    <span>${key('SHIFT')} BODY</span><span>${key('SPACE')} BLOCK</span><span>${key('Q')}${key('E')} SLIP</span><span>${key('F')} HAYMAKER</span><span>${key('ESC')} PAUSE</span>
  </div>
  <button class="lb-icon-btn lb-pause-btn" data-action="pause" aria-label="Pause fight" hidden><span></span><span></span></button>

  <!-- Knockdown count -->
  <div class="lb-count" data-ref="count" hidden>
    <strong data-ref="countNumber">1</strong>
    <div class="lb-getup" data-ref="getUp" hidden>
      <span>MASH ${key('SPACE')} OR PUNCH KEYS TO GET UP!</span>
      <div class="lb-getup-bar"><i data-ref="getUpFill"></i></div>
    </div>
  </div>

  <!-- VS card shown during the first walkout -->
  <div class="lb-vs" data-ref="vs" hidden>
    <div class="lb-vs-side blue"><small>BLUE CORNER</small><strong>YOU</strong><span data-ref="vsPlayerRecord">0-0-0</span></div>
    <div class="lb-vs-mark">VS</div>
    <div class="lb-vs-side red"><small>RED CORNER</small><strong data-ref="vsName">THE KID</strong><span data-ref="vsRecord">4-2-0</span></div>
    <p class="lb-vs-meta" data-ref="vsMeta"></p>
  </div>

  <!-- Training drills -->
  <aside class="lb-drills" data-ref="drills" hidden>
    <div class="lb-drills-head"><span class="lb-eyebrow">TRAINING CAMP</span><strong data-ref="drillProgress">1 / 12</strong></div>
    <div class="lb-drill-current"><h3 data-ref="drillTitle">Footwork</h3><p data-ref="drillHint"></p><div class="lb-drill-bar"><i data-ref="drillFill"></i></div></div>
    <ol data-ref="drillList"></ol>
    <button class="lb-btn lb-btn-ghost lb-small" data-action="quit">LEAVE CAMP</button>
  </aside>

  <!-- ============ TITLE ============ -->
  <main class="lb-screen lb-title" data-screen="title">
    <header class="lb-topline"><span>FIGHT NIGHT · LIVE</span><span data-ref="titleRecord">RECORD 0-0-0</span></header>
    <div class="lb-title-body">
      <div class="lb-logo">
        <span class="lb-logo-eyebrow">THE FINAL ROUND STARTS HERE</span>
        <h1><span>LAST</span><span>BELL</span></h1>
        <p>Six fighters stand between you and the belt. Read them. Outwork them. Be standing at the last bell.</p>
      </div>
      <nav class="lb-main-menu" aria-label="Main menu">
        <button data-nav data-action="career" class="lb-menu-item"><b>01</b><span>CAREER</span><small data-ref="careerSub">Climb the ladder to the title</small></button>
        <button data-nav data-action="quick" class="lb-menu-item"><b>02</b><span>QUICK FIGHT</span><small>Any unlocked opponent</small></button>
        <button data-nav data-action="training" class="lb-menu-item"><b>03</b><span>TRAINING CAMP</span><small data-ref="trainingSub">Learn every move in 3 minutes</small></button>
        <button data-nav data-action="howto" class="lb-menu-item"><b>04</b><span>HOW TO PLAY</span><small>Controls, defence, scoring</small></button>
        <button data-nav data-action="settings" class="lb-menu-item"><b>05</b><span>SETTINGS</span><small>Audio, video, controls</small></button>
        <button data-nav data-action="credits" class="lb-menu-item"><b>06</b><span>CREDITS</span><small>Open-licensed assets</small></button>
      </nav>
    </div>
    <footer class="lb-footer"><span>${key('↑')}${key('↓')} NAVIGATE</span><span>${key('ENTER')} SELECT</span><span>${key('ESC')} BACK</span><span class="lb-pad-note">GAMEPAD SUPPORTED</span><a class="lb-made" href="https://tryalan.ai" target="_blank" rel="noopener">made with <svg viewBox="0 0 11 12" aria-hidden="true"><rect x="0" y="3" width="3" height="9" rx="1.5"/><rect x="4" y="0" width="3" height="6" rx="1.5"/><rect x="8" y="3" width="3" height="9" rx="1.5"/></svg>alan</a></footer>
  </main>

  <!-- ============ OPPONENT SELECT ============ -->
  <main class="lb-screen lb-select" data-screen="select" hidden>
    <header class="lb-topline"><button class="lb-back" data-action="back">← BACK</button><span data-ref="selectMode">CAREER MODE</span></header>
    <div class="lb-select-body">
      <div class="lb-ladder" data-ref="ladder" role="listbox" aria-label="Opponents"></div>
      <article class="lb-dossier" data-ref="dossier">
        <span class="lb-eyebrow" data-ref="dossierRank">#6 CONTENDER</span>
        <h2 data-ref="dossierNick">THE KID</h2>
        <p class="lb-dossier-name" data-ref="dossierName">Danny Reyes · 4-2-0 · Eastside Gym</p>
        <p class="lb-dossier-style" data-ref="dossierStyle"></p>
        <p class="lb-dossier-bio" data-ref="dossierBio"></p>
        <div class="lb-tape" data-ref="tape"></div>
        <div class="lb-advice"><span>CORNER'S ADVICE</span><p data-ref="dossierTip"></p></div>
        <div class="lb-fight-options" data-ref="fightOptions">
          <span>ROUND LENGTH</span>
          <div class="lb-seg" role="radiogroup" aria-label="Round length">
            <button data-round-length="60">1:00</button><button data-round-length="90">1:30</button><button data-round-length="120">2:00</button>
          </div>
          <span data-ref="dossierRounds">3 ROUNDS</span>
        </div>
        <button class="lb-btn lb-btn-primary lb-fight-btn" data-nav data-action="fight"><span>FIGHT</span>${key('ENTER')}</button>
      </article>
    </div>
  </main>

  <!-- ============ HOW TO PLAY ============ -->
  <section class="lb-screen lb-modal lb-howto" data-screen="howto" hidden aria-label="How to play">
    <div class="lb-card lb-card-wide">
      <div class="lb-card-head"><div><span class="lb-eyebrow">FIGHT SCHOOL</span><h2>HOW TO PLAY</h2></div><button class="lb-icon-btn" data-nav data-action="close" aria-label="Close">×</button></div>
      <div class="lb-howto-grid">
        <section>
          <h3>Controls</h3>
          <table class="lb-keys">
            <tr><td>Move · circle</td><td>${key('W')}${key('A')}${key('S')}${key('D')} / arrows</td><td>Left stick</td></tr>
            <tr><td>Jab</td><td>${key('J')} / left click</td><td>A</td></tr>
            <tr><td>Cross</td><td>${key('K')} / right click</td><td>X</td></tr>
            <tr><td>Hook</td><td>${key('L')} / middle click</td><td>Y</td></tr>
            <tr><td>Uppercut</td><td>${key('U')}</td><td>B</td></tr>
            <tr><td>To the body</td><td>hold ${key('SHIFT')} + punch</td><td>hold LT</td></tr>
            <tr><td>Block · parry</td><td>hold / tap ${key('SPACE')}</td><td>RT</td></tr>
            <tr><td>Slip left · right</td><td>${key('Q')} ${key('E')}</td><td>LB · RB</td></tr>
            <tr><td>Haymaker</td><td>${key('F')} (meter full)</td><td>R3</td></tr>
            <tr><td>Pause</td><td>${key('ESC')} / ${key('P')}</td><td>Start</td></tr>
          </table>
        </section>
        <section>
          <h3>Punches</h3>
          <ul class="lb-moves">
            <li><b>Jab</b> Fastest, cheapest. Finds range and interrupts.</li>
            <li><b>Cross</b> Long, strong straight. Your bread and butter.</li>
            <li><b>Hook</b> Short range, heavy. <em>Catches slips</em> unless perfectly timed.</li>
            <li><b>Uppercut</b> Very close range. <em>Splits a high guard</em> and chips through blocks.</li>
            <li><b>Body shots</b> Less damage, but drain stamina and slow recovery all fight.</li>
            <li><b>Combos</b> Press the next punch during recovery: it is buffered and fires instantly.</li>
          </ul>
        </section>
        <section>
          <h3>Defence</h3>
          <ul class="lb-moves">
            <li><b>Block</b> Holding guard cuts damage to a sliver but costs stamina per hit. Park it with nothing coming and it leaks damage — a guard you <em>time</em> does not.</li>
            <li><b>Parry</b> Raise the guard <em>just</em> before impact: no damage, the attacker is stunned, and your next punch is a counter.</li>
            <li><b>Slip</b> Weave left or right. A <em>perfect slip</em> (late, as the punch lands) opens a counter window.</li>
            <li><b>Tells</b> Opponent gloves <span class="lb-glow-word">glow orange</span> as heavy shots load. Red glow = Haymaker incoming.</li>
          </ul>
        </section>
        <section>
          <h3>Momentum & damage</h3>
          <ul class="lb-moves">
            <li><b>Momentum</b> Landing clean shots, counters, parries and perfect slips fill your gold meter.</li>
            <li><b>Haymaker</b> Full meter + ${key('F')}: a slow, devastating blow that breaks guards and drops hurt fighters.</li>
            <li><b>Recovery</b> The dark part of the health bar heals back if you avoid getting hit, and between rounds.</li>
            <li><b>Rocked</b> Take a burst of damage and you are wobbly: slow, with a weak guard. Survive it!</li>
            <li><b>Stamina</b> Empty tanks make weak, slow punches. Missing costs more than landing.</li>
          </ul>
        </section>
        <section>
          <h3>Knockdowns & scoring</h3>
          <ul class="lb-moves">
            <li><b>Knockdown</b> Hurt fighters can be dropped by heavy shots. Mash to beat the ten count.</li>
            <li><b>Stoppage</b> Three knockdowns in one fight is a TKO. Failing to rise is a KO.</li>
            <li><b>Judges</b> Each round is 10-point-must: damage, clean punches, counters, power shots and defence. Knockdowns cost a point.</li>
          </ul>
        </section>
        <section>
          <h3>Ringcraft</h3>
          <ul class="lb-moves">
            <li>Jab to find range, then commit.</li>
            <li>Bait a big punch, slip it, and counter while they recover.</li>
            <li>Every opponent has a weakness. Read the corner's advice before the fight.</li>
          </ul>
        </section>
      </div>
    </div>
  </section>

  <!-- ============ PAUSE ============ -->
  <section class="lb-screen lb-pause" data-screen="pause" hidden aria-label="Paused">
    <div class="lb-card lb-card-narrow">
      <span class="lb-eyebrow">TIMEOUT</span><h2>PAUSED</h2>
      <p class="lb-muted" data-ref="pauseInfo"></p>
      <div class="lb-stack">
        <button class="lb-btn lb-btn-primary" data-nav data-action="resume">RESUME ${key('ESC')}</button>
        <button class="lb-btn" data-nav data-action="rematch">RESTART FIGHT</button>
        <button class="lb-btn" data-nav data-action="howto">HOW TO PLAY</button>
        <button class="lb-btn" data-nav data-action="settings">SETTINGS</button>
        <button class="lb-btn lb-btn-ghost" data-nav data-action="quit">QUIT TO MENU</button>
      </div>
    </div>
  </section>

  <!-- ============ BETWEEN ROUNDS ============ -->
  <section class="lb-corner" data-ref="corner" hidden aria-label="Between rounds">
    <div class="lb-card lb-corner-card">
      <div class="lb-corner-top"><span class="lb-eyebrow" data-ref="cornerTitle">END OF ROUND 1</span><strong data-ref="cornerTimer">0:14</strong></div>
      <div class="lb-corner-score"><div><small>YOU</small><b data-ref="cornerPlayer">10</b></div><span>JUDGES</span><div><small data-ref="cornerOppName">THE KID</small><b data-ref="cornerOpponent">9</b></div></div>
      <div class="lb-corner-stats" data-ref="cornerStats"></div>
      <div class="lb-advice"><span>YOUR CORNER SAYS</span><ul data-ref="cornerAdvice"></ul></div>
      <button class="lb-btn lb-btn-primary" data-nav data-action="ready">READY ${key('ENTER')}</button>
    </div>
  </section>

  <!-- ============ RESULTS ============ -->
  <section class="lb-screen lb-results" data-screen="results" hidden aria-label="Fight result">
    <div class="lb-results-wrap">
      <div class="lb-results-head">
        <div>
          <span class="lb-eyebrow" data-ref="resultEyebrow">OFFICIAL RESULT</span>
          <h2 data-ref="resultTitle">VICTORY</h2>
          <p class="lb-result-method" data-ref="resultMethod">KO · ROUND 2 · 1:12</p>
          <p class="lb-muted" data-ref="resultDetail"></p>
        </div>
        <div class="lb-grade" data-ref="resultGrade"><small>PERFORMANCE</small><b>A</b></div>
      </div>
      <div class="lb-unlock" data-ref="unlock" hidden></div>
      <div class="lb-results-body">
        <div class="lb-compare" data-ref="compare"></div>
        <div class="lb-cards" data-ref="scorecards"></div>
      </div>
      <div class="lb-results-actions">
        <button class="lb-btn lb-btn-primary" data-nav data-action="next" data-ref="nextBtn">NEXT FIGHT</button>
        <button class="lb-btn" data-nav data-action="rematch">REMATCH</button>
        <button class="lb-btn lb-btn-ghost" data-nav data-action="quit">MAIN MENU</button>
      </div>
    </div>
  </section>

  <!-- ============ TRAINING COMPLETE ============ -->
  <section class="lb-screen lb-modal" data-screen="trained" hidden aria-label="Training complete">
    <div class="lb-card lb-card-narrow">
      <span class="lb-eyebrow">CAMP COMPLETE</span><h2>YOU'RE READY</h2>
      <p class="lb-muted">You know every tool in the box. Time to earn a name.</p>
      <div class="lb-stack">
        <button class="lb-btn lb-btn-primary" data-nav data-action="career">START CAREER</button>
        <button class="lb-btn" data-nav data-action="close">KEEP SPARRING</button>
        <button class="lb-btn lb-btn-ghost" data-nav data-action="quit">MAIN MENU</button>
      </div>
    </div>
  </section>

  <!-- ============ SETTINGS ============ -->
  <section class="lb-screen lb-modal" data-screen="settings" hidden aria-label="Settings">
    <div class="lb-card lb-settings">
      <div class="lb-card-head"><div><span class="lb-eyebrow">MAKE IT YOURS</span><h2>SETTINGS</h2></div><button class="lb-icon-btn" data-nav data-action="close" aria-label="Close">×</button></div>
      <label class="lb-setting"><span>MASTER VOLUME</span><input type="range" min="0" max="1" step="0.05" data-setting="volume"></label>
      <label class="lb-setting"><span>SOUND<small>Punches, bells, crowd</small></span><input type="checkbox" data-setting="sound"></label>
      <label class="lb-setting"><span>MUSIC<small>Arena soundtrack</small></span><input type="checkbox" data-setting="music"></label>
      <label class="lb-setting"><span>HIGH QUALITY<small>Bloom, shadows, full resolution</small></span><input type="checkbox" data-setting="quality"></label>
      <label class="lb-setting"><span>CAMERA SHAKE<small>Impact feedback</small></span><input type="checkbox" data-setting="cameraShake"></label>
      <label class="lb-setting"><span>REDUCED MOTION<small>No shake, flashes or aberration</small></span><input type="checkbox" data-setting="reducedMotion"></label>
      <label class="lb-setting"><span>CONTROL HINTS<small>Key reminders during fights</small></span><input type="checkbox" data-setting="hints"></label>
      <label class="lb-setting"><span>TOUCH CONTROLS<small>On-screen buttons</small></span><input type="checkbox" data-setting="touchControls"></label>
      <div class="lb-stack lb-stack-row">
        <button class="lb-btn lb-btn-primary" data-nav data-action="close">DONE</button>
        <button class="lb-btn lb-btn-ghost" data-nav data-action="reset-career">RESET CAREER</button>
      </div>
    </div>
  </section>

  <!-- ============ CREDITS ============ -->
  <section class="lb-screen lb-modal" data-screen="credits" hidden aria-label="Asset credits">
    <div class="lb-card lb-card-wide">
      <div class="lb-card-head"><div><span class="lb-eyebrow">OPEN &amp; LICENSED</span><h2>CREDITS</h2></div><button class="lb-icon-btn" data-nav data-action="close" aria-label="Close">×</button></div>
      <p class="lb-muted">Every bundled asset is CC0 or CC-BY 3.0. Required attribution is reproduced below.</p>
      <pre class="lb-credits" data-ref="creditsText">Loading CREDITS.md…</pre>
      <div class="lb-links"><a href="https://poly.pizza" target="_blank" rel="noopener">POLY PIZZA</a><a href="https://creativecommons.org/licenses/by/3.0/" target="_blank" rel="noopener">CC-BY 3.0</a><a href="${publicPath('CREDITS.md')}" target="_blank" rel="noopener">CREDITS.md</a></div>
    </div>
  </section>

  <!-- ============ TOUCH ============ -->
  <div class="lb-touch" data-ref="touch" aria-label="Touch controls" hidden>
    <div class="lb-touch-move">
      <button data-control="forward" aria-label="Forward">▲</button>
      <button data-control="left" aria-label="Left">◀</button>
      <button data-control="back" aria-label="Back">▼</button>
      <button data-control="right" aria-label="Right">▶</button>
    </div>
    <div class="lb-touch-def"><button data-control="dodgeLeft">SLIP L</button><button data-control="block">BLOCK</button><button data-control="dodgeRight">SLIP R</button></div>
    <div class="lb-touch-atk">
      <button data-control="body" class="lb-touch-mod">BODY</button><button data-control="power" class="lb-touch-power">HAY</button>
      <button data-control="jab">JAB</button><button data-control="cross">CROSS</button><button data-control="hook">HOOK</button><button data-control="uppercut">UPPER</button>
    </div>
  </div>

  <div class="lb-toast" data-ref="toast" role="status"></div>
`;
