import { publicPath } from '../paths';

export const UI_MARKUP = `
  <div class="cm-viewport" data-ref="viewport" aria-label="3D boxing ring"></div>
  <div class="cm-grain" aria-hidden="true"></div>
  <div class="cm-impact" data-ref="impact" aria-hidden="true"></div>
  <div class="cm-vignette" data-ref="vignette" aria-hidden="true"></div>

  <section class="cm-hud" data-ref="hud" aria-label="Fight status" hidden>
    <div class="cm-fighter cm-player">
      <div class="cm-fighter-heading"><span class="cm-corner">BLUE CORNER</span><strong>YOU</strong></div>
      <div class="cm-meter cm-health"><i data-ref="playerHealth"></i></div>
      <div class="cm-meter cm-stamina"><i data-ref="playerStamina"></i></div>
      <div class="cm-meter-label"><span>HEALTH</span><span>STAMINA</span></div>
    </div>
    <div class="cm-clock">
      <span data-ref="round">ROUND 1 / 3</span>
      <strong data-ref="timer">1:30</strong>
      <small data-ref="phase">FIGHT</small>
    </div>
    <div class="cm-fighter cm-opponent">
      <div class="cm-fighter-heading"><strong data-ref="opponentName">ROOKIE</strong><span class="cm-corner">RED CORNER</span></div>
      <div class="cm-meter cm-health"><i data-ref="opponentHealth"></i></div>
      <div class="cm-meter cm-stamina"><i data-ref="opponentStamina"></i></div>
      <div class="cm-meter-label"><span>HEALTH</span><span>STAMINA</span></div>
    </div>
  </section>

  <div class="cm-combo" data-ref="combo" aria-live="polite"></div>
  <div class="cm-announcement" data-ref="announcement" aria-live="assertive"></div>
  <div class="cm-floaters" data-ref="floaters" aria-hidden="true"></div>
  <button class="cm-icon-button cm-pause-button" data-action="pause" aria-label="Pause fight" hidden>Ⅱ</button>

  <main class="cm-screen cm-menu" data-screen="menu">
    <div class="cm-menu-top"><span>ALAN ARCADE / 001</span><span>THREE ROUNDS. ONE WINNER.</span></div>
    <div class="cm-title-lockup">
      <span class="cm-eyebrow">STEP INTO THE</span>
      <h1>CORNER<span>MAN</span></h1>
      <p>Own the centre. Pick your shots. Make every round count.</p>
    </div>
    <div class="cm-menu-panel">
      <div class="cm-section-label"><span>01</span><h2>CHOOSE YOUR OPPONENT</h2></div>
      <div class="cm-difficulties" role="group" aria-label="Difficulty">
        <button data-difficulty="rookie"><span>ROOKIE</span><small>Learn the ropes</small><i>FORGIVING AI</i></button>
        <button class="selected" data-difficulty="contender"><span>CONTENDER</span><small>A proper contest</small><i>TACTICAL AI</i></button>
        <button data-difficulty="champion"><span>CHAMPION</span><small>No easy rounds</small><i>RELENTLESS AI</i></button>
      </div>
      <button class="cm-primary" data-action="start"><span>FIGHT</span><kbd>ENTER</kbd></button>
      <div class="cm-secondary-row">
        <button data-action="settings">SETTINGS</button>
        <button data-action="credits">ASSET CREDITS</button>
      </div>
    </div>
    <div class="cm-controls-strip">
      <span><kbd>WASD</kbd> FOOTWORK</span><span><kbd>J K L</kbd> PUNCH</span>
      <span><kbd>SHIFT</kbd> BODY</span><span><kbd>SPACE</kbd> BLOCK</span><span><kbd>Q E</kbd> WEAVE</span>
    </div>
  </main>

  <section class="cm-screen cm-pause" data-screen="pause" hidden>
    <div class="cm-dialog-card">
      <span class="cm-eyebrow">CORNER TIME</span><h2>PAUSED</h2><p>Catch your breath. The clock is stopped.</p>
      <button class="cm-primary" data-action="resume">BACK TO THE FIGHT <kbd>ENTER</kbd></button>
      <button data-action="settings">SETTINGS</button><button data-action="credits">ASSET CREDITS</button>
      <button data-action="rematch">RESTART FIGHT</button>
    </div>
  </section>

  <section class="cm-screen cm-results" data-screen="results" hidden>
    <div class="cm-results-card">
      <span class="cm-eyebrow" data-ref="resultEyebrow">OFFICIAL DECISION</span>
      <h2 data-ref="resultTitle">VICTORY</h2><p data-ref="resultDetail"></p>
      <div class="cm-result-round" data-ref="resultRound"></div>
      <div class="cm-stats-head"><span>FIGHT STATISTICS</span><span>YOU</span><span>OPPONENT</span></div>
      <div data-ref="stats"></div>
      <div class="cm-scorecards"><span>SCORECARDS</span><div data-ref="scorecards"></div></div>
      <button class="cm-primary" data-action="rematch">REMATCH <kbd>ENTER</kbd></button>
      <button data-action="credits">ASSET CREDITS</button>
    </div>
  </section>

  <section class="cm-screen cm-modal" data-screen="settings" hidden aria-label="Settings">
    <div class="cm-dialog-card cm-settings-card">
      <span class="cm-eyebrow">MAKE IT YOUR FIGHT</span><h2>SETTINGS</h2>
      <label><span>SOUND EFFECTS<small>Punches, bells and crowd</small></span><input type="checkbox" data-setting="sound"></label>
      <label><span>MUSIC<small>Low ringside soundtrack</small></span><input type="checkbox" data-setting="music"></label>
      <label><span>VOLUME</span><input type="range" min="0" max="1" step="0.05" data-setting="volume"></label>
      <label><span>CAMERA SHAKE<small>Impact feedback</small></span><input type="checkbox" data-setting="cameraShake"></label>
      <label><span>REDUCED MOTION<small>Limits flashes and transitions</small></span><input type="checkbox" data-setting="reducedMotion"></label>
      <label><span>TOUCH CONTROLS<small>Also available on desktop</small></span><input type="checkbox" data-setting="touchControls"></label>
      <label><span>HIGH QUALITY<small>Shadows and full render scale</small></span><input type="checkbox" data-setting="quality"></label>
      <button class="cm-primary" data-action="close-modal">DONE</button>
    </div>
  </section>

  <section class="cm-screen cm-modal" data-screen="credits" hidden aria-label="Asset credits">
    <div class="cm-credits-card">
      <div class="cm-credits-heading"><div><span class="cm-eyebrow">OPEN &amp; LICENSED</span><h2>ASSET CREDITS</h2></div><button class="cm-icon-button" data-action="close-modal" aria-label="Close credits">×</button></div>
      <p class="cm-credits-note">Every bundled asset is CC0 or CC-BY 3.0. Required attribution is reproduced below.</p>
      <pre data-ref="creditsText">Loading CREDITS.md…</pre>
      <div class="cm-credit-links"><a href="https://poly.pizza" target="_blank" rel="noopener">POLY PIZZA</a><a href="https://creativecommons.org/licenses/by/3.0/" target="_blank" rel="noopener">CC-BY 3.0 LICENSE</a><a href="${publicPath('CREDITS.md')}" target="_blank" rel="noopener">OPEN SOURCE FILE</a></div>
    </div>
  </section>

  <div class="cm-touch" data-ref="touch" aria-label="Touch boxing controls" hidden>
    <div class="cm-touch-move">
      <button data-control="forward" aria-label="Move forward">▲</button>
      <button data-control="left" aria-label="Move left">◀</button>
      <button data-control="back" aria-label="Move back">▼</button>
      <button data-control="right" aria-label="Move right">▶</button>
    </div>
    <div class="cm-touch-defense"><button data-control="dodgeLeft">WEAVE L</button><button data-control="block">BLOCK</button><button data-control="dodgeRight">WEAVE R</button></div>
    <div class="cm-touch-attack"><button class="cm-body-toggle" data-control="body">BODY</button><button data-control="jab">JAB</button><button data-control="cross">CROSS</button><button data-control="hook">HOOK</button></div>
  </div>
`;
