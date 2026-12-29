import { InteractiveMusic } from "./audio/interactive-music.js?v=16";
import { setupInteractions } from "./interactions.js?v=16";

const PHASES = [
  { id: "evening", label: "вечер" },
  { id: "night", label: "ночь" },
  { id: "morning", label: "утро" },
  { id: "day", label: "день" },
];

const phaseDurations = { evening: 90_000, night: 120_000, morning: 90_000, day: 90_000 };
const phaseDuration = () => phaseDurations[PHASES[phaseIndex].id];
const MAX_STAYS = 3;
const MAX_AWAKE_PERIODS = 3;
const NORMAL_TRANSITION_MS = 1_500;
const DAY_ANGLE = Math.PI * 1.5;

const scene = document.querySelector("#scene");
const sun = document.querySelector("#sun");
const moon = document.querySelector("#moon");
const dayLabel = document.querySelector("#day-label");
const phaseName = document.querySelector("#phase-name");
const timer = document.querySelector("#timer");
const darkTransition = document.querySelector("#dark-transition");
const sleepButton = document.querySelector("#sleep-button");
const stayButton = document.querySelector("#stay-button");
const introScreen = document.querySelector("#intro-screen");
const introStart = document.querySelector("#intro-start");
const settingsButton = document.querySelector("#settings-button");
const settingsDialog = document.querySelector("#settings-dialog");
const settingsBack = document.querySelector("#settings-back");
const settingsBackdrop = document.querySelector("#settings-backdrop");
const mainUiElements = [document.querySelector(".meta"), document.querySelector(".actions"), settingsButton, document.querySelector("#star-field"), document.querySelector(".sky-tools"), sun, moon];
const audioStatus = document.querySelector("#audio-status");
const music = new InteractiveMusic();

mainUiElements.forEach((element) => { element.inert = true; });

function setAudioStatus(message) {
  audioStatus.textContent = message;
}

function reportAudioError(error) {
  const message = error instanceof Error ? error.message : String(error);
  setAudioStatus(`Звук не запустился: ${message}`);
  console.error("Не удалось включить звук:", error);
}

let phaseIndex = 0;
let dayNumber = 1;
let staysSinceSleep = 0;
let completedAwakePeriods = 0;
let toastTimeout;
let orbitAngle = 0;
let timerStartedAt = performance.now();
let transitioning = false;
let hasStarted = false;
let isStarting = false;
let settingsOpen = false;
let animationFrame = 0;
let interactions;
let reducedMotion = window.matchMedia("(prefers-reduced-motion: reduce)").matches;

const sleepToast = document.querySelector('#sleep-toast');
function notifySleep(message) {
  window.clearTimeout(toastTimeout);
  sleepToast.textContent = message;
  sleepToast.classList.add('is-visible');
  toastTimeout = window.setTimeout(() => sleepToast.classList.remove('is-visible'), 5500);
}
function hideSleepToast() {
  window.clearTimeout(toastTimeout);
  sleepToast.classList.remove('is-visible');
}

function clamp(value, min, max) {
  return Math.min(max, Math.max(min, value));
}

function easeInOutSine(value) {
  return -(Math.cos(Math.PI * value) - 1) / 2;
}

function updateCelestials(angle) {
  const { width, height } = scene.getBoundingClientRect();
  const centerX = width * 0.5;
  const horizon = height * (window.innerWidth <= 700 ? 0.78 : 0.823913);
  const radiusX = width * (window.innerWidth <= 700 ? 0.34 : 0.319);
  const radiusY = height * (window.innerWidth <= 700 ? 0.39 : 0.445);

  const sunX = centerX + radiusX * Math.cos(angle);
  const sunY = horizon + radiusY * Math.sin(angle);
  sun.style.left = `${(sunX / width) * 100}%`;
  sun.style.top = `${(sunY / height) * 100}%`;

  const moonAngle = angle + Math.PI;
  const moonX = centerX + radiusX * Math.cos(moonAngle);
  const moonRadiusY = radiusY + height * (window.innerWidth <= 700 ? 0.04 : 0.027);
  const moonY = horizon + moonRadiusY * Math.sin(moonAngle);
  moon.style.left = `${(moonX / width) * 100}%`;
  moon.style.top = `${(moonY / height) * 100}%`;

  const distanceFromNight = Math.atan2(
    Math.sin(moonAngle - DAY_ANGLE),
    Math.cos(moonAngle - DAY_ANGLE),
  );
  const moonOpacity = clamp(1 - Math.abs(distanceFromNight) / (Math.PI / 2), 0, 1);
  moon.style.opacity = String(moonOpacity);
}

function animateOrbitBy(steps, duration) {
  const startAngle = orbitAngle;
  const endAngle = startAngle + (Math.PI / 2) * steps;

  if (reducedMotion) {
    orbitAngle = endAngle;
    updateCelestials(orbitAngle);
    return Promise.resolve();
  }

  return new Promise((resolve) => {
    const started = performance.now();
    cancelAnimationFrame(animationFrame);

    const frame = (now) => {
      const progress = clamp((now - started) / duration, 0, 1);
      const eased = easeInOutSine(progress);
      orbitAngle = startAngle + (endAngle - startAngle) * eased;
      updateCelestials(orbitAngle);

      if (progress < 1) {
        animationFrame = requestAnimationFrame(frame);
      } else {
        orbitAngle = endAngle;
        resolve();
      }
    };

    animationFrame = requestAnimationFrame(frame);
  });
}

function renderPhase() {
  const phase = PHASES[phaseIndex];
  scene.dataset.phase = phase.id;
  phaseName.textContent = phase.label;
  dayLabel.textContent = `день — ${dayNumber}`;
  timer.setAttribute("aria-label", `До смены времени осталось ${Math.ceil(phaseDuration() / 1000)} секунд`);
  document.querySelector('meta[name="theme-color"]')?.setAttribute(
    "content",
    phase.id === "night" ? "#161324" : phase.id === "day" ? "#a6c6fd" : phase.id === "morning" ? "#4034d2" : "#496cee",
  );
}

function advancePhases(steps, { updateMusic = true } = {}) {
  for (let step = 0; step < steps; step += 1) {
    const previous = phaseIndex;
    phaseIndex = (phaseIndex + 1) % PHASES.length;
    if (previous === 1 && phaseIndex === 2) dayNumber += 1;
  }
  interactions?.clear();
  interactions?.resetSky();
  renderPhase();
  if (updateMusic) music.enterPhase(PHASES[phaseIndex].id, staysSinceSleep);
}

function resetTimer() {
  timerStartedAt = performance.now();
  timer.style.background = "var(--timer-color, #a6b8ff)";
  timer.setAttribute("aria-label", `До смены времени осталось ${Math.ceil(phaseDuration() / 1000)} секунд`);
}

function updateTimer(now) {
  if (transitioning) return;
  const remaining = clamp(1 - (now - timerStartedAt) / phaseDuration(), 0, 1);
  const emptyAngle = 360 * (1 - remaining);
  if (emptyAngle < 5) {
    timer.style.background = "var(--timer-color, #a6b8ff)";
  } else {
    timer.style.background = `conic-gradient(from 0deg, transparent 0deg, transparent ${emptyAngle}deg, var(--timer-color, #a6b8ff) ${emptyAngle}deg, var(--timer-color, #a6b8ff) 360deg)`;
  }
  const seconds = Math.ceil((phaseDuration() * remaining) / 1000);
  timer.setAttribute("aria-label", `До смены времени осталось ${seconds} секунд`);
}

async function moveToNextPhase() {
  if (!hasStarted || transitioning) return;
  if (settingsOpen) closeSettings({ restoreFocus: false });
  transitioning = true;
  scene.classList.add("is-transitioning");
  advancePhases(1);
  await animateOrbitBy(1, NORMAL_TRANSITION_MS);
  resetTimer();
  transitioning = false;
  scene.classList.remove("is-transitioning");
}

function wait(duration, honorReducedMotion = true) {
  const delay = honorReducedMotion && reducedMotion ? 20 : duration;
  return new Promise((resolve) => window.setTimeout(resolve, delay));
}

async function sleepAndSkip({ forced = false } = {}) {
  if (!hasStarted || transitioning) return;
  if (settingsOpen) closeSettings({ restoreFocus: false });
  transitioning = true;
  scene.classList.add("is-transitioning");
  hideSleepToast();
  interactions.clear();
  music.fadeOut();
  resetTimer();
  darkTransition.classList.toggle("has-message", forced);
  darkTransition.classList.remove("show-message");
  darkTransition.classList.add("is-visible");

  await wait(forced ? 1_700 : 650, !forced);
  if (forced) {
    darkTransition.classList.add("show-message");
    await wait(2_300, false);
  }

  // Both kinds of sleep skip exactly one complete period.
  const steps = 2;
  advancePhases(steps, { updateMusic: false });
  music.enterPhase(PHASES[phaseIndex].id, 0, { immediate: true });
  const orbitMotion = animateOrbitBy(steps, reducedMotion ? 20 : 1_350);
  await Promise.all([orbitMotion, wait(700)]);
  await wait(300);

  darkTransition.classList.remove("show-message");
  music.fadeIn();
  darkTransition.classList.remove("is-visible");
  await wait(650);
  darkTransition.classList.remove("has-message");
  staysSinceSleep = 0;
  completedAwakePeriods = 0;
  stayButton.removeAttribute("data-count");
  stayButton.setAttribute("aria-label", "Остаться");
  resetTimer();
  transitioning = false;
  scene.classList.remove("is-transitioning");
}

function handleTimerEnd() {
  if (transitioning) return;
  completedAwakePeriods += 1;
  if (staysSinceSleep >= MAX_STAYS || completedAwakePeriods >= MAX_AWAKE_PERIODS) {
    void sleepAndSkip({ forced: true });
    return;
  }
  void moveToNextPhase().then(() => {
    if (completedAwakePeriods === MAX_AWAKE_PERIODS - 1) {
      notifySleep('Ты долго бодрствуешь. Нужно немного отдохнуть, иначе сон придёт сам.');
    }
  });
}

introStart.addEventListener("click", async () => {
  if (isStarting || hasStarted) return;

  isStarting = true;
  introStart.disabled = true;
  introStart.setAttribute("aria-busy", "true");
  scene.classList.add("is-starting");

  try {
    await music.start(PHASES[phaseIndex].id, staysSinceSleep);
    hasStarted = true;
    mainUiElements.forEach((element) => { element.inert = false; });
    resetTimer();
    setAudioStatus("Звук включён");
    scene.classList.add("is-started");
    introScreen.classList.add("is-leaving");
    window.setTimeout(() => {
      introScreen.hidden = true;
    }, 1_250);
  } catch (error) {
    reportAudioError(error);
    introStart.disabled = false;
    introStart.removeAttribute("aria-busy");
    scene.classList.remove("is-starting");
    isStarting = false;
  }
});

function closeSettings({ restoreFocus = true } = {}) {
  if (!settingsOpen) return;
  settingsOpen = false;
  settingsDialog.classList.remove("is-open");
  settingsDialog.setAttribute("aria-hidden", "true");
  settingsButton.setAttribute("aria-expanded", "false");
  mainUiElements.forEach((element) => { element.inert = false; });
  if (restoreFocus) settingsButton.focus();
}

settingsButton.addEventListener("click", () => {
  if (!hasStarted || transitioning) return;
  settingsOpen = true;
  settingsDialog.classList.add("is-open");
  settingsDialog.setAttribute("aria-hidden", "false");
  settingsButton.setAttribute("aria-expanded", "true");
  mainUiElements.forEach((element) => { element.inert = true; });
  settingsDialog.querySelector(".settings-dialog__panel").scrollTop = 0;
  settingsDialog.querySelector("h1").focus({ preventScroll: true });
});

settingsBack.addEventListener("click", () => closeSettings());
settingsBackdrop.addEventListener("click", () => closeSettings());
window.addEventListener("keydown", (event) => {
  if (event.key === "Escape" && settingsOpen) closeSettings();
  if (event.key === "Tab" && settingsOpen) {
    const controls = [...settingsDialog.querySelectorAll("button, input, select")].filter(el => el.offsetParent && el.tabIndex !== -1);
    const first = controls[0], last = controls.at(-1);
    if (event.shiftKey && document.activeElement === first) { event.preventDefault(); last.focus(); }
    else if (!event.shiftKey && document.activeElement === last) { event.preventDefault(); first.focus(); }
  }
});

sleepButton.addEventListener("click", async () => {
  if (!hasStarted || transitioning || settingsOpen) return;
  try {
    await music.start(PHASES[phaseIndex].id, staysSinceSleep);
    setAudioStatus("Звук включён");
  } catch (error) {
    reportAudioError(error);
  }
  void sleepAndSkip();
});

stayButton.addEventListener("click", async () => {
  if (!hasStarted || transitioning || settingsOpen) return;

  if (staysSinceSleep >= MAX_STAYS) {
    try {
      await music.start(PHASES[phaseIndex].id, staysSinceSleep);
      setAudioStatus("Звук включён");
    } catch (error) {
      reportAudioError(error);
    }
    void sleepAndSkip({ forced: true });
    return;
  }

  staysSinceSleep += 1;
  music.playStay(staysSinceSleep);
  notifySleep(staysSinceSleep === MAX_STAYS
    ? 'Последняя отсрочка · 3 из 3'
    : `Ты отложил сон · ${staysSinceSleep} из 3`);
  stayButton.dataset.count = staysSinceSleep;
  stayButton.setAttribute("aria-label", `Остаться: ${staysSinceSleep} из 3 отсрочек`);
  resetTimer();
  try {
    await music.start(PHASES[phaseIndex].id, staysSinceSleep);
    setAudioStatus("Звук включён");
  } catch (error) {
    reportAudioError(error);
  }
});

function tick(now) {
  if (hasStarted) {
    updateTimer(now);
    interactions.updateFade(transitioning ? 1 : Math.min(1, (phaseDuration() - (now - timerStartedAt)) / 5000));
    if (!transitioning && now - timerStartedAt >= phaseDuration()) handleTimerEnd();
  }
  requestAnimationFrame(tick);
}

function updateResponsivePosition() {
  updateCelestials(orbitAngle);
  interactions?.restorePositions();
}

interactions = setupInteractions({
  scene, music, sun, moon, phaseDurations,
  canInteract: () => hasStarted && !transitioning && !settingsOpen,
  remaining: () => Math.max(0, 1 - (performance.now() - timerStartedAt) / phaseDuration()),
  durationChanged: (id, before, after) => {
    if (id === PHASES[phaseIndex].id) timerStartedAt = performance.now() - (performance.now() - timerStartedAt) / before * after;
  },
});
renderPhase();
updateCelestials(orbitAngle);
requestAnimationFrame(tick);
window.addEventListener("resize", updateResponsivePosition, { passive: true });
window.addEventListener("pagehide", () => cancelAnimationFrame(animationFrame), { once: true });
window.addEventListener("pagehide", () => { window.clearTimeout(toastTimeout); music.dispose(); }, { once: true });
