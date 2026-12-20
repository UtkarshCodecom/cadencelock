"use strict";

const STORAGE_KEY = "cadencelock-v1";
const REPS = 3;

const $ = (id) => document.getElementById(id);
const setup = $("setup"), attempt = $("attempt"), phraseInput = $("phrase");
const typing = $("typing"), result = $("result"), bars = $("bars");
const tolerance = $("tolerance"), historyList = $("history");

// profile is { phrase, gaps } once enrolled. gaps[i] is the average time
// between character i and character i + 1.
let state = { profile: null, tolerance: 30, mode: "strict", history: [] };
let enrolling = null; // { phrase, samples } while enrolling
let text = "";        // what the input held after the last change
let times = [];       // times[i] is when text[i] was typed
let pressedAt = null; // time of the latest character keydown

/* ---------- storage ---------- */

function save() {
  try {
    localStorage.setItem(STORAGE_KEY, JSON.stringify(state));
  } catch (error) {
    show("Could not save: browser storage is full or blocked.", "denied");
  }
}

function load() {
  try {
    const data = JSON.parse(localStorage.getItem(STORAGE_KEY));
    if (!data) return;
    const p = data.profile;
    if (p && typeof p.phrase === "string" && Array.isArray(p.gaps) &&
        p.gaps.length === p.phrase.length - 1 && p.gaps.every((g) => g >= 0)) {
      state.profile = p;
    }
    if (data.tolerance >= 10 && data.tolerance <= 60) state.tolerance = data.tolerance;
    if (data.mode === "relative") state.mode = "relative";
    if (Array.isArray(data.history)) state.history = data.history.slice(0, 5);
  } catch (error) {
    show("Saved profile was unreadable, please enroll again.", "denied");
  }
}

/* ---------- capturing the rhythm ---------- */

function clearAttempt() {
  typing.value = "";
  text = "";
  times = [];
  pressedAt = null;
}

function onKeyDown(event) {
  if (event.repeat) {
    event.preventDefault(); // a held key adds no text and no timestamp
    return;
  }
  // Shift, Backspace and arrows have longer names, so they are not timed.
  if (event.key.length === 1 && !event.ctrlKey && !event.metaKey) {
    pressedAt = performance.now();
  }
}

// Runs after the text has changed, so times[] is matched to the real text.
function onInput() {
  const value = typing.value;
  if (value.length === text.length + 1 && value.startsWith(text)) {
    times.push(pressedAt ?? performance.now());
  } else if (text.startsWith(value)) {
    times.length = value.length; // Backspace, word delete or clear
  } else {
    clearAttempt();
    show("Type from left to right. Attempt cleared.", "denied");
    drawBars([]);
    return;
  }
  text = value;
  pressedAt = null;
  drawBars(getIntervals(times));
}

function getIntervals(stamps) {
  const gaps = [];
  for (let i = 1; i < stamps.length; i++) gaps.push(stamps[i] - stamps[i - 1]);
  return gaps;
}

/* ---------- scoring ---------- */

// In relative mode the attempt is stretched to the same total time as the
// profile, so only the shape of the rhythm matters, not the speed.
function scaleFor(expected, actual) {
  if (state.mode !== "relative") return actual;
  const sum = (list) => list.reduce((total, n) => total + n, 0);
  const factor = sum(expected.slice(0, actual.length)) / (sum(actual) || 1);
  return actual.map((gap) => gap * factor);
}

// How close one gap is: 1 is exact, 0 is off by the whole saved gap or more.
function closeness(expected, actual) {
  return Math.max(0, 1 - Math.abs(actual - expected) / Math.max(expected, 1));
}

function score(expected, actual) {
  const scaled = scaleFor(expected, actual);
  const total = expected.reduce((sum, gap, i) => sum + closeness(gap, scaled[i]), 0);
  return Math.round((total / expected.length) * 100);
}

const passMark = () => 100 - state.tolerance;

/* ---------- screen ---------- */

function show(message, kind = "") {
  result.textContent = message;
  result.className = kind;
}

function drawBars(actual) {
  const expected = enrolling ? [] : state.profile?.gaps ?? [];
  const phrase = enrolling?.phrase ?? state.profile?.phrase ?? "";
  const scaled = expected.length ? scaleFor(expected, actual) : actual;
  const max = Math.max(1, ...expected, ...scaled);

  bars.replaceChildren(...[...phrase].slice(1).map((letter, i) => {
    const beat = document.createElement("div");
    const pair = document.createElement("div");
    const label = document.createElement("b");
    beat.className = "beat";
    pair.className = "pair";
    label.textContent = letter === " " ? "␣" : letter;

    for (const [kind, gap] of [["expected", expected[i]], ["actual", scaled[i]]]) {
      if (gap === undefined) continue;
      const bar = document.createElement("span");
      bar.className = kind;
      bar.style.height = `${Math.max(2, (gap / max) * 100)}%`;
      bar.title = `${kind} ${Math.round(gap)} ms`;
      if (kind === "actual" && expected.length &&
          closeness(expected[i], gap) * 100 < passMark()) {
        bar.classList.add("off");
      }
      pair.append(bar);
    }
    beat.append(pair, label);
    return beat;
  }));
}

function render() {
  const active = enrolling ?? state.profile;
  setup.hidden = Boolean(active);
  attempt.hidden = !active;
  $("mode-title").textContent = enrolling || !state.profile ? "Enroll" : "Unlock";
  if (enrolling) {
    $("prompt").textContent =
      `Repetition ${enrolling.samples.length + 1} of ${REPS}: type "${enrolling.phrase}"`;
  } else if (state.profile) {
    $("prompt").textContent = `Passphrase: "${state.profile.phrase}"`;
  }
  tolerance.value = state.tolerance;
  $("tolerance-label").textContent =
    `${state.tolerance}% (you need a score of ${passMark()}% or more)`;
  for (const button of document.querySelectorAll("[data-mode]")) {
    button.setAttribute("aria-pressed", String(button.dataset.mode === state.mode));
  }
  historyList.replaceChildren(...state.history.map((entry) => {
    const item = document.createElement("li");
    item.textContent = `${entry.time}: ${entry.ok ? "Unlocked" : "Denied"}, ${entry.score}%`;
    return item;
  }));
}

/* ---------- enroll and verify ---------- */

function submitAttempt(event) {
  event.preventDefault();
  const expectedText = enrolling?.phrase ?? state.profile.phrase;
  const gaps = getIntervals(times);
  const correct = text === expectedText && times.length === expectedText.length;

  if (enrolling) {
    if (!correct) {
      show("That did not match the passphrase. Try this repetition again.", "denied");
    } else {
      enrolling.samples.push(gaps);
      if (enrolling.samples.length === REPS) {
        const average = enrolling.samples[0].map((_, i) =>
          enrolling.samples.reduce((sum, sample) => sum + sample[i], 0) / REPS);
        state.profile = { phrase: enrolling.phrase, gaps: average };
        enrolling = null;
        save();
        show("Enrolled. Now type it once more to unlock.", "granted");
      } else {
        show("Saved.", "granted");
      }
    }
  } else {
    const points = correct ? score(state.profile.gaps, gaps) : 0;
    const ok = correct && points >= passMark();
    state.history.unshift({ time: new Date().toLocaleTimeString(), score: points, ok });
    state.history.length = Math.min(state.history.length, 5);
    save();
    const reason = correct ? "" : " (wrong passphrase)";
    show(`${ok ? "🔓 Unlocked" : "🔒 Denied"}: ${points}% match${reason}`, ok ? "granted" : "denied");
  }
  drawBars(correct ? gaps : []);
  clearAttempt();
  render();
  typing.focus();
}

setup.addEventListener("submit", (event) => {
  event.preventDefault();
  const phrase = phraseInput.value;
  if (phrase.length < 4) return show("Use at least 4 characters.", "denied");
  enrolling = { phrase, samples: [] };
  clearAttempt();
  show("");
  render();
  drawBars([]);
  typing.focus();
});

$("reset").addEventListener("click", () => {
  state.profile = null;
  state.history = [];
  enrolling = null;
  clearAttempt();
  save();
  show("");
  render();
  drawBars([]);
  phraseInput.focus();
});

attempt.addEventListener("submit", submitAttempt);
typing.addEventListener("keydown", onKeyDown);
typing.addEventListener("input", onInput);

// No copy-paste or drag-and-drop into either field.
for (const field of [phraseInput, typing]) {
  for (const type of ["paste", "drop"]) {
    field.addEventListener(type, (event) => {
      event.preventDefault();
      show("Pasting is blocked. Please type it.", "denied");
    });
  }
}

tolerance.addEventListener("input", () => {
  state.tolerance = Number(tolerance.value);
  save();
  render();
  drawBars(getIntervals(times));
});

for (const button of document.querySelectorAll("[data-mode]")) {
  button.addEventListener("click", () => {
    state.mode = button.dataset.mode;
    save();
    render();
    drawBars(getIntervals(times));
  });
}

load();
render();
drawBars([]);
