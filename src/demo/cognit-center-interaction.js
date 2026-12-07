import { translateKey } from "./cognit-localization.js";
import {
  canConfirmSchedulingProposal,
  confirmSchedulingProposal,
  hasMeaningfulSchedulingWork,
  prepareSchedulingProposals,
  projectConfirmedSchedule,
  readSchedulingWalkthroughState,
  resetSchedulingWalkthroughState,
  schedulingInputFingerprint,
  selectSchedulingProposal,
  updateSchedulingInputs,
  writeSchedulingWalkthroughState
} from "./cognit-scheduling-walkthrough.js";

const STATE_KEY = "cognit:center-demo-state:v2";
const initialState = { assignedCoach:false, lenaAttendance:"unresolved", reports:{eli:"ready",sofia:"needs_clarification"}, people:{coaches:{},families:{},students:{}}, courses:{}, curriculum:{}, schedule:{sessions:{},created:[]}, consequences:{attendance:{},entitlements:{},overrides:{},cancellations:{}}, financials:{accounts:{},attempts:[]}, configuration:{profiles:{},rooms:{},calendars:{},policies:{},branding:{},modules:{}}, eliPublished:false, moduleSavedAt:null, drafts:[] };
const readState=()=>{try{const stored=JSON.parse(localStorage.getItem(STATE_KEY)||"{}");return{...initialState,...stored,reports:{...initialState.reports,...(stored.reports||{})},people:{coaches:{...(stored.people?.coaches||{})},families:{...(stored.people?.families||{})},students:{...(stored.people?.students||{})}},courses:{...(stored.courses||{})},curriculum:{...(stored.curriculum||{})},schedule:{sessions:{...(stored.schedule?.sessions||{})},created:[...(stored.schedule?.created||[])]},consequences:{attendance:{...(stored.consequences?.attendance||{})},entitlements:{...(stored.consequences?.entitlements||{})},overrides:{...(stored.consequences?.overrides||{})},cancellations:{...(stored.consequences?.cancellations||{})}},financials:{accounts:{...(stored.financials?.accounts||{})},attempts:[...(stored.financials?.attempts||[])]},configuration:{profiles:{...(stored.configuration?.profiles||{})},rooms:{...(stored.configuration?.rooms||{})},calendars:{...(stored.configuration?.calendars||{})},policies:{...(stored.configuration?.policies||{})},branding:{...(stored.configuration?.branding||{})},modules:{...(stored.configuration?.modules||{})}}}}catch{return{...initialState,reports:{...initialState.reports},people:{coaches:{},families:{},students:{}},courses:{},curriculum:{},schedule:{sessions:{},created:[]},consequences:{attendance:{},entitlements:{},overrides:{},cancellations:{}},financials:{accounts:{},attempts:[]},configuration:{profiles:{},rooms:{},calendars:{},policies:{},branding:{},modules:{}}}}};
const writeState=(next)=>localStorage.setItem(STATE_KEY,JSON.stringify(next));
const feedback=(root,message)=>{const node=root.querySelector("[data-center-feedback]");if(node)node.textContent=message};
const stateLabel=(value)=>value==="published"?"Published":value==="ready"?"Ready for publication":"Needs clarification";
const statusClass=(value)=>value==="published"?"published":value==="ready"?"ready":"clarification";

const currentLocale=()=>document.documentElement.dataset.contentLocale||document.documentElement.lang||"en-US";
const scheduleText=(key,params={})=>translateKey(currentLocale(),key,params).value;
const formatScheduleDate=(value)=>new Intl.DateTimeFormat(currentLocale(),{weekday:"short",month:"short",day:"numeric",year:"numeric",timeZone:"UTC"}).format(new Date(`${value}T12:00:00Z`));
const formatScheduleTime=(value)=>new Intl.DateTimeFormat(currentLocale(),{hour:"numeric",minute:"2-digit",timeZone:"UTC"}).format(new Date(`2026-01-01T${value}:00Z`));

function initializeLegacySchedulingWalkthrough(root) {
  const scenario = JSON.parse(root.dataset.schedulingWalkthrough || "null");
  if (!scenario) return;
  const panel = root.querySelector("[data-scheduling-walkthrough-panel]");
  const baseSessions = JSON.parse(root.dataset.scheduleBase || "[]");
  let walkthrough = readSchedulingWalkthroughState(scenario);

  const persist = () => writeSchedulingWalkthroughState(walkthrough);
  const proposalById = (id) => scenario.proposals.find((entry) => entry.id === id);
  const evaluationIsCurrent = (evaluation) => evaluation?.inputFingerprint === schedulingInputFingerprint(walkthrough.inputs);
  const updateProjectedCards = () => {
    const projected = projectConfirmedSchedule(baseSessions, walkthrough);
    const storytelling = projected.find((entry) => entry.id === scenario.sessionId);
    if (!walkthrough.confirmed || !storytelling) return;
    root.querySelectorAll(`[data-schedule-session="${scenario.sessionId}"]`).forEach((card) => {
      card.dataset.sessionDate = storytelling.date;
      card.dataset.sessionStart = storytelling.startTime;
      card.dataset.sessionEnd = storytelling.endTime;
      card.dataset.sessionRoom = storytelling.room;
      card.dataset.sessionCoach = storytelling.coachId;
      card.dataset.sessionStatus = storytelling.status;
      card.classList.remove("has-conflict");
      const time = card.querySelector(".schedule-session-time");
      if (time) time.innerHTML = `<strong>${formatScheduleTime(storytelling.startTime)}</strong><small>${formatScheduleTime(storytelling.endTime)}</small>`;
      const coach = card.querySelector("[data-session-coach-name]");
      const room = card.querySelector("[data-session-room-name]");
      const status = card.querySelector("[data-session-status-label]");
      const conflicts = card.querySelector(".conflict-count");
      const exception = card.querySelector("em");
      if (coach) coach.textContent = walkthrough.confirmed.coachName;
      if (room) room.textContent = walkthrough.confirmed.roomName;
      if (status) { status.textContent = scheduleText("scheduling.status.confirmed"); status.className = "status scheduled"; }
      conflicts?.remove();
      exception?.remove();
    });
    root.querySelectorAll("[data-unassigned-card]").forEach((card) => {
      const heading = card.querySelector("h2");
      const detail = card.querySelector("p");
      if (heading) heading.textContent = scheduleText("scheduling.home.confirmed");
      if (detail) detail.textContent = `${formatScheduleDate(storytelling.date)} · ${formatScheduleTime(storytelling.startTime)}–${formatScheduleTime(storytelling.endTime)} · ${walkthrough.confirmed.roomName}`;
    });
  };

  const render = () => {
    updateProjectedCards();
    if (!panel) return;
    const fingerprint = schedulingInputFingerprint(walkthrough.inputs);
    panel.querySelectorAll("[data-scheduling-student-availability]").forEach((control) => {
      const student = walkthrough.inputs.students.find((entry) => entry.id === control.dataset.schedulingStudentAvailability);
      control.checked = student?.availabilityConfirmed === true;
    });
    panel.querySelectorAll("[data-scheduling-proposal]").forEach((card) => {
      const proposalId = card.dataset.schedulingProposal;
      const evaluation = walkthrough.evaluations[proposalId];
      const current = evaluationIsCurrent(evaluation);
      const status = !evaluation ? "notEvaluated" : !current ? "stale" : evaluation.status;
      card.classList.remove("is-valid","is-blocked","is-incomplete");
      if (status === "valid") card.classList.add("is-valid");
      if (status === "blocked") card.classList.add("is-blocked");
      if (status === "incomplete" || status === "stale") card.classList.add("is-incomplete");
      const evaluationRoot = card.querySelector("[data-scheduling-evaluation]");
      const heading = evaluationRoot?.querySelector("strong");
      const list = evaluationRoot?.querySelector("ul");
      if (heading) heading.textContent = scheduleText(`scheduling.status.${status}`);
      if (list) {
        const visibleChecks = status === "valid"
          ? [{ status:"passed", messageKey:"scheduling.result.validSummary", params:{} }]
          : (evaluation?.checks || []).filter((entry) => entry.status !== "passed");
        list.replaceChildren(...visibleChecks.map((entry) => {
          const item = document.createElement("li");
          item.className = entry.status;
          item.textContent = scheduleText(entry.messageKey, entry.params);
          return item;
        }));
      }
      const selector = card.querySelector("[data-select-scheduling-proposal]");
      if (selector) {
        selector.disabled = status !== "valid";
        selector.checked = walkthrough.selectedProposalId === proposalId;
      }
    });
    const overall = panel.querySelector("[data-scheduling-overall-status]");
    const stale = Object.values(walkthrough.evaluations).some((entry) => !evaluationIsCurrent(entry));
    const overallKey = walkthrough.confirmed ? "confirmed" : stale ? "stale" : Object.keys(walkthrough.evaluations).length ? "prepared" : "notPrepared";
    if (overall) {
      overall.textContent = scheduleText(`scheduling.status.${overallKey}`);
      overall.className = `status-chip ${overallKey === "confirmed" ? "ready" : overallKey === "stale" ? "clarification" : "neutral"}`;
    }
    const confirm = panel.querySelector("[data-confirm-scheduling]");
    const canConfirm = canConfirmSchedulingProposal(walkthrough, scenario);
    if (confirm) confirm.disabled = !canConfirm;
    const guidance = panel.querySelector("[data-scheduling-guidance]");
    if (guidance) guidance.textContent = scheduleText(canConfirm ? "scheduling.guidance.confirm" : stale ? "scheduling.guidance.stale" : "scheduling.guidance.prepare");
    const receipt = panel.querySelector("[data-scheduling-receipt]");
    if (receipt) {
      receipt.hidden = !walkthrough.confirmed;
      if (walkthrough.confirmed) {
        receipt.querySelector("[data-confirmed-course]").textContent = walkthrough.confirmed.courseName;
        receipt.querySelector("[data-confirmed-when]").textContent = `${formatScheduleDate(walkthrough.confirmed.date)} · ${formatScheduleTime(walkthrough.confirmed.startTime)}–${formatScheduleTime(walkthrough.confirmed.endTime)}`;
        receipt.querySelector("[data-confirmed-room]").textContent = walkthrough.confirmed.roomName;
        receipt.querySelector("[data-confirmed-coach]").textContent = walkthrough.confirmed.coachName;
      }
    }
  };

  panel?.querySelectorAll("[data-scheduling-student-availability]").forEach((control) => control.addEventListener("change", () => {
    walkthrough = updateSchedulingInputs(walkthrough, (inputs) => {
      const student = inputs.students.find((entry) => entry.id === control.dataset.schedulingStudentAvailability);
      if (student) student.availabilityConfirmed = control.checked;
    });
    persist();
    render();
  }));
  panel?.querySelector("[data-prepare-scheduling]")?.addEventListener("click", () => {
    walkthrough = prepareSchedulingProposals(walkthrough, scenario);
    persist();
    render();
  });
  panel?.querySelectorAll("[data-select-scheduling-proposal]").forEach((control) => control.addEventListener("change", () => {
    walkthrough = selectSchedulingProposal(walkthrough, control.value);
    persist();
    render();
  }));
  panel?.querySelector("[data-confirm-scheduling]")?.addEventListener("click", () => {
    walkthrough = confirmSchedulingProposal(walkthrough, scenario);
    persist();
    render();
    panel.querySelector("[data-scheduling-receipt]")?.focus();
  });
  panel?.querySelector("[data-reset-scheduling]")?.addEventListener("click", () => {
    if (hasMeaningfulSchedulingWork(walkthrough) && !window.confirm(scheduleText("scheduling.reset.confirm"))) return;
    walkthrough = resetSchedulingWalkthroughState(scenario);
    render();
  });
  document.addEventListener("cognit:language-changed", render);
  render();
}

function initializeSchedulingWalkthrough(root) {
  const scenario = JSON.parse(root.dataset.schedulingWalkthrough || "null");
  const panel = root.querySelector("[data-scheduling-walkthrough-panel]");
  if (!scenario || !panel) return;
  const dates = ["2026-09-08", "2026-09-09", "2026-09-12"];
  const dayStarts = { "2026-09-08":"15:00", "2026-09-09":"15:00", "2026-09-12":"09:00" };
  const minutes = (value) => value.split(":").map(Number).reduce((hours, part) => hours * 60 + part);
  const byId = (items, id) => items.find((item) => item.id === id);
  const message = (entry) => scheduleText(entry.messageKey, entry.params);
  const formatWeek = () => `${formatScheduleDate(scenario.week.startDate)}–${formatScheduleDate(scenario.week.endDate)}`;
  let state = readSchedulingWalkthroughState(scenario);
  let viewId = state.selectedProposalId || scenario.proposals[0].id;
  let selectedSessionId = null;
  const persist = () => writeSchedulingWalkthroughState(state);

  function sessionLabel(session) {
    const course = byId(state.inputs.courses, session.courseId);
    const suffix = session.id.endsWith("-a") ? "A" : session.id.endsWith("-b") ? "B" : "";
    return `${course.name}${suffix ? ` ${suffix}` : ""}`;
  }

  function renderDetails(session, evaluation) {
    const node = panel.querySelector("[data-scheduling-details]");
    if (!session) { node.innerHTML = `<p>${scheduleText("scheduling.details.prompt")}</p>`; return; }
    const course = byId(state.inputs.courses, session.courseId);
    const coach = byId(state.inputs.coaches, session.coachId);
    const room = byId(state.inputs.rooms, session.roomId);
    const names = session.enrollmentIds.map((id) => {
      const enrollment = byId(state.inputs.enrollments, id);
      return byId(state.inputs.students, enrollment?.studentId)?.name;
    }).filter(Boolean);
    const conflicts = (evaluation?.conflicts || []).filter((entry) => entry.sessionIds.includes(session.id));
    node.innerHTML = `<h4>${sessionLabel(session)}</h4><p><strong>${formatScheduleDate(session.date)} · ${formatScheduleTime(session.startTime)}–${formatScheduleTime(session.endTime)}</strong></p><p>${coach.name} · ${room.name} · ${names.length}/${course.capacity}</p><p>${scheduleText("scheduling.details.students")}: ${names.join(", ")}</p>${conflicts.length ? `<ul>${conflicts.map((entry) => `<li>${message(entry)}</li>`).join("")}</ul>` : `<p>${scheduleText("scheduling.details.clear")}</p>`}`;
  }

  function renderCalendar(proposal, evaluation) {
    const calendar = panel.querySelector("[data-scheduling-calendar]");
    if (!evaluation) {
      calendar.innerHTML = `<div class="scheduling-empty-calendar"><p>${scheduleText("scheduling.calendar.empty")}</p></div>`;
      return;
    }
    calendar.replaceChildren(...dates.map((date) => {
      const day = document.createElement("section");
      day.className = "scheduling-day";
      const start = dayStarts[date];
      day.innerHTML = `<div class="scheduling-day-heading"><h4>${formatScheduleDate(date)}</h4><span>${formatScheduleTime(start)}–${formatScheduleTime(String(Math.floor((minutes(start) + 240) / 60)).padStart(2,"0") + ":" + String((minutes(start) + 240) % 60).padStart(2,"0"))}</span></div><div class="scheduling-room-labels"><span>${state.inputs.rooms[0].name}</span><span>${state.inputs.rooms[1].name}</span></div><div class="scheduling-day-grid">${[0,60,120,180].map((offset) => `<span class="scheduling-time-tick" style="--tick:${offset / 240 * 100}%">${formatScheduleTime(String(Math.floor((minutes(start) + offset) / 60)).padStart(2,"0") + ":" + String((minutes(start) + offset) % 60).padStart(2,"0"))}</span>`).join("")}</div>`;
      const grid = day.querySelector(".scheduling-day-grid");
      proposal.sessions.filter((entry) => entry.date === date).sort((a,b) => a.startTime.localeCompare(b.startTime)).forEach((session) => {
        const course = byId(state.inputs.courses, session.courseId);
        const coach = byId(state.inputs.coaches, session.coachId);
        const room = byId(state.inputs.rooms, session.roomId);
        const conflicts = (evaluation.conflicts || []).filter((entry) => entry.sessionIds.includes(session.id));
        const button = document.createElement("button");
        const duration = minutes(session.endTime) - minutes(session.startTime);
        const offset = minutes(session.startTime) - minutes(start);
        const lane = Math.max(0, state.inputs.rooms.findIndex((entry) => entry.id === session.roomId));
        button.type = "button";
        button.className = `scheduling-session course-${course.color}${conflicts.length ? " has-conflict" : ""}`;
        button.style.setProperty("--start", String(offset));
        button.style.setProperty("--duration", String(duration));
        button.style.setProperty("--lane", String(lane));
        button.setAttribute("aria-label", `${sessionLabel(session)}, ${formatScheduleDate(date)}, ${formatScheduleTime(session.startTime)}–${formatScheduleTime(session.endTime)}, ${coach.name}, ${room.name}, ${session.enrollmentIds.length} of ${course.capacity}${conflicts.length ? `, ${conflicts.length} ${scheduleText("scheduling.calendar.conflicts")}` : ""}`);
        button.innerHTML = `<strong>${sessionLabel(session)}</strong><span>${formatScheduleTime(session.startTime)}–${formatScheduleTime(session.endTime)}</span><small>${coach.name} · ${room.name}</small><small>${session.enrollmentIds.length}/${course.capacity} ${scheduleText("scheduling.calendar.enrolled")}</small>${conflicts.length ? `<small class="scheduling-session-warning">⚠ ${conflicts.length} ${scheduleText("scheduling.calendar.conflicts")}</small>` : ""}`;
        button.addEventListener("click", () => { selectedSessionId = session.id; renderDetails(session, evaluation); panel.querySelector("[data-scheduling-details]")?.focus(); });
        grid.append(button);
      });
      return day;
    }));
  }

  function renderChanges(proposal) {
    const node = panel.querySelector("[data-scheduling-changes]");
    const list = node.querySelector("ul");
    const initial = scenario.proposals[0];
    const changes = [];
    for (const session of proposal.sessions) {
      const before = byId(initial.sessions, session.id);
      if (!before) continue;
      if (before.coachId !== session.coachId) changes.push(scheduleText("scheduling.changes.coach", { offering:sessionLabel(session), from:byId(state.inputs.coaches,before.coachId).name, to:byId(state.inputs.coaches,session.coachId).name }));
    }
    const moved = state.inputs.enrollments.map((enrollment) => {
      const from = initial.sessions.find((session) => session.enrollmentIds.includes(enrollment.id));
      const to = proposal.sessions.find((session) => session.enrollmentIds.includes(enrollment.id));
      return from && to && from.id !== to.id ? { enrollment, from, to } : null;
    }).filter(Boolean);
    if (moved.length) changes.push(scheduleText("scheduling.changes.enrollments", { count:moved.length, from:sessionLabel(moved[0].from), to:sessionLabel(moved[0].to) }));
    node.hidden = changes.length === 0;
    list.replaceChildren(...changes.map((change) => { const item = document.createElement("li"); item.textContent = change; return item; }));
  }

  function render() {
    const fingerprint = schedulingInputFingerprint(state.inputs);
    const evaluation = state.evaluations[viewId];
    const proposal = byId(scenario.proposals, viewId);
    const current = evaluation?.inputFingerprint === fingerprint;
    const prepared = Boolean(evaluation);
    panel.dataset.phase = prepared ? "prepared" : "demand";
    panel.querySelector(".scheduling-week-pill").textContent = formatWeek();
    panel.querySelectorAll("[data-scheduling-student-availability]").forEach((control) => {
      control.checked = byId(state.inputs.students, control.dataset.schedulingStudentAvailability)?.availabilityConfirmed === true;
    });
    const tabs = panel.querySelector("[data-scheduling-version-tabs]");
    tabs.hidden = !prepared;
    tabs.replaceChildren(...scenario.proposals.map((entry,index) => {
      const button = document.createElement("button");
      button.type = "button";
      button.setAttribute("aria-pressed", String(viewId === entry.id));
      button.textContent = scheduleText(index ? "scheduling.version.revised" : "scheduling.version.initial");
      button.addEventListener("click", () => { viewId = entry.id; selectedSessionId = null; if (state.evaluations[entry.id]?.status === "valid") state = selectSchedulingProposal(state, entry.id); persist(); render(); });
      return button;
    }));
    const summaryNode = panel.querySelector("[data-scheduling-summary]");
    summaryNode.hidden = !prepared;
    if (prepared) {
      const affectedSessions = new Set(evaluation.conflicts.flatMap((entry) => entry.sessionIds));
      const validEnrollments = new Set(proposal.sessions.filter((session) => !affectedSessions.has(session.id)).flatMap((session) => session.enrollmentIds));
      const completeStudents = state.inputs.students.filter((student) => {
        const studentEnrollments = state.inputs.enrollments.filter((entry) => entry.studentId === student.id);
        return studentEnrollments.length > 0 && studentEnrollments.every((entry) => validEnrollments.has(entry.id));
      }).length;
      summaryNode.innerHTML = [["scheduling.summary.students",`${completeStudents}/${evaluation.summary.totalStudents}`],["scheduling.summary.enrollments",`${validEnrollments.size}/${evaluation.summary.totalEnrollments}`],["scheduling.summary.offerings",evaluation.summary.offerings],["scheduling.summary.conflicts",evaluation.summary.unresolvedConflicts]].map(([key,value]) => `<article><span>${scheduleText(key)}</span><strong>${value}</strong></article>`).join("");
    }
    renderCalendar(proposal, evaluation);
    renderDetails(prepared ? byId(proposal.sessions, selectedSessionId) : null, evaluation);
    const review = panel.querySelector("[data-scheduling-review-panel]");
    review.hidden = !prepared;
    const visible = evaluation?.conflicts || [];
    panel.querySelector("[data-scheduling-conflicts]").innerHTML = !prepared ? "" : visible.length ? visible.map((entry) => `<article><strong>${scheduleText("scheduling.conflict.heading")}</strong><p>${message(entry)}</p></article>`).join("") : `<article class="valid"><strong>${scheduleText("scheduling.conflict.clearHeading")}</strong><p>${scheduleText("scheduling.conflict.clear")}</p></article>`;
    renderChanges(proposal);
    const revisedAction = panel.querySelector("[data-show-revised-scheduling]");
    revisedAction.hidden = !prepared || viewId !== scenario.proposals[0].id;
    const stale = evaluation && !current;
    const overall = panel.querySelector("[data-scheduling-overall-status]");
    const statusKey = state.confirmed ? "confirmed" : stale ? "stale" : evaluation ? evaluation.status : "notPrepared";
    overall.textContent = scheduleText(`scheduling.status.${statusKey}`);
    overall.className = `status-chip ${statusKey === "confirmed" ? "ready" : ["stale","blocked","incomplete"].includes(statusKey) ? "clarification" : "neutral"}`;
    const alreadyConfirmed = state.confirmed?.proposalId === viewId && state.confirmed?.proposalVersion === proposal.version && state.confirmed?.inputFingerprint === fingerprint;
    const canConfirm = !alreadyConfirmed && state.selectedProposalId === viewId && canConfirmSchedulingProposal(state, scenario);
    const confirmButton = panel.querySelector("[data-confirm-scheduling]");
    confirmButton.disabled = !canConfirm;
    confirmButton.textContent = scheduleText(alreadyConfirmed ? "scheduling.action.confirmed" : "scheduling.action.confirm");
    panel.querySelector("[data-scheduling-guidance]").textContent = scheduleText(alreadyConfirmed ? "scheduling.guidance.confirmed" : canConfirm ? "scheduling.guidance.confirm" : stale ? "scheduling.guidance.stale" : "scheduling.guidance.prepare");
    const receipt = panel.querySelector("[data-scheduling-receipt]");
    receipt.hidden = !state.confirmed;
    if (state.confirmed) {
      receipt.querySelector("[data-confirmed-week]").textContent = formatWeek();
      receipt.querySelector("[data-confirmed-offerings]").textContent = state.confirmed.summary.offerings;
      receipt.querySelector("[data-confirmed-enrollments]").textContent = `${state.confirmed.summary.scheduledEnrollments}/${state.confirmed.summary.totalEnrollments}`;
      receipt.querySelector("[data-confirmed-conflicts]").textContent = state.confirmed.summary.unresolvedConflicts;
    }
  }

  panel.querySelectorAll("[data-scheduling-student-availability]").forEach((control) => control.addEventListener("change", () => {
    state = updateSchedulingInputs(state, (inputs) => { const student = byId(inputs.students, control.dataset.schedulingStudentAvailability); if (student) student.availabilityConfirmed = control.checked; });
    persist(); render();
  }));
  panel.querySelector("[data-prepare-scheduling]")?.addEventListener("click", () => { state = prepareSchedulingProposals(state, scenario); viewId = scenario.proposals[0].id; selectedSessionId = null; persist(); render(); });
  panel.querySelector("[data-show-revised-scheduling]")?.addEventListener("click", () => { viewId = scenario.proposals[1].id; selectedSessionId = null; if (state.evaluations[viewId]?.status === "valid") state = selectSchedulingProposal(state, viewId); persist(); render(); });
  panel.querySelector("[data-confirm-scheduling]")?.addEventListener("click", () => { state = confirmSchedulingProposal(state, scenario); persist(); render(); panel.querySelector("[data-scheduling-receipt]")?.focus(); });
  panel.querySelector("[data-reset-scheduling]")?.addEventListener("click", () => { if (hasMeaningfulSchedulingWork(state) && !window.confirm(scheduleText("scheduling.reset.confirm"))) return; state = resetSchedulingWalkthroughState(scenario); viewId = scenario.proposals[0].id; selectedSessionId = null; render(); });
  document.addEventListener("cognit:language-changed", render);
  render();
}

document.querySelectorAll("[data-center-root]").forEach((root)=>{
  let state=readState();
  const setPaymentMethodText=(node,brand,last4)=>{if(!node)return;const brandNode=document.createElement("span"),endingNode=document.createElement("span"),lastFourNode=document.createElement("span");brandNode.dataset.i18nPreserve="";brandNode.textContent=brand;endingNode.textContent="ending";lastFourNode.dataset.i18nPreserve="";lastFourNode.textContent=last4;node.replaceChildren(brandNode," ",endingNode," ",lastFourNode)};
  const currentReportState=(id)=>{
    if(id==="eli"&&state.eliPublished)return"published";
    const value=state.reports[id]||initialState.reports[id];
    return value==="clarification_requested"?"needs_clarification":value;
  };
  const contextKey=root.dataset.context||"northfield",roomBase=JSON.parse(root.dataset.roomBase||"[]"),scenarioDate=root.dataset.scenarioDate||"";
  const syncScheduleDefaultNote=()=>{const input=root.querySelector('[data-schedule-form="create"] [name="learningFocus"]');if(!input||!["Additional local learning session.","Sesión de aprendizaje local adicional."].includes(input.value))return;input.value=document.documentElement.dataset.contentLocale==="es-US"?"Sesión de aprendizaje local adicional.":"Additional local learning session."};
  const syncScheduleException=()=>{const input=root.querySelector('[data-schedule-form="edit"] [name="exception"]');if(!input)return;const pairs=[["Launch-week Monday session","Sesión del lunes de la semana de lanzamiento"],["Room must be resolved before activation","Se debe resolver la sala antes de la activación"],["Coach assignment required before activation","Se requiere asignar un Instructor antes de la activación"],["Partner-program showcase","Presentación del programa asociado"]],pair=pairs.find(([en,es])=>input.value===en||input.value===es);if(pair)input.value=document.documentElement.dataset.contentLocale==="es-US"?pair[1]:pair[0]};
  const datePart=(value)=>String(value||"").slice(0,10),occursByScenario=(value)=>Boolean(datePart(value))&&datePart(value)<=scenarioDate;
  const entitlementStatusAtScenario=(record)=>!occursByScenario(record.issuedAt)?"not_yet_issued":record.redeemedAt&&occursByScenario(record.redeemedAt)?"redeemed":record.expiresAt&&occursByScenario(record.expiresAt)?"expired":"available";
  const closeoutKey=`${STATE_KEY}:closeout`,readCloseout=()=>{try{return JSON.parse(localStorage.getItem(closeoutKey)||"{}")}catch{return{}}},writeCloseout=(value)=>localStorage.setItem(closeoutKey,JSON.stringify(value));
  let closeout=readCloseout();
  const configFor=(group)=>state.configuration[group]?.[contextKey]||{};
  const renderConfiguration=()=>{
    const profile=configFor("profiles"),calendar=configFor("calendars"),policy=configFor("policies"),branding=configFor("branding"),roomChanges=configFor("rooms"),moduleChoices=configFor("modules");
    if(profile.displayName)root.querySelectorAll("[data-center-display-name]").forEach((node)=>{node.textContent=profile.displayName});
    root.querySelectorAll("[data-config-profile] [name], [data-config-calendar] [name], [data-config-branding] [name]").forEach((control)=>{const source=control.closest("[data-config-profile]")?profile:control.closest("[data-config-calendar]")?calendar:branding;if(source[control.name]!==undefined)control.value=source[control.name]});
    root.querySelectorAll("[data-config-room]").forEach((form)=>{const record=roomChanges[form.dataset.roomId];if(!record)return;form.querySelectorAll("[name]").forEach((control)=>{if(record[control.name]!==undefined)control.value=record[control.name]});const heading=form.querySelector("[data-room-heading]"),status=form.querySelector("[data-room-status-label]");if(heading)heading.textContent=record.name;if(status){status.textContent=record.status==="active"?"Active":"Inactive";status.className=`status-chip ${record.status==="active"?"ready":"neutral"}`}});
    root.querySelectorAll("[data-config-modules] input[type=checkbox]").forEach((control)=>{if(moduleChoices[control.name]!==undefined)control.checked=moduleChoices[control.name]});
    root.querySelectorAll("[data-session-room-name]").forEach((node)=>{const card=node.closest("[data-session-room]"),original=card?.dataset.sessionRoom,baseRoom=roomBase.find((room)=>room.name===original),change=baseRoom&&roomChanges[baseRoom.id];if(change?.name)node.textContent=change.name});
    root.querySelectorAll('select[name="room"] option').forEach((option)=>{const baseRoom=roomBase.find((room)=>room.name===option.value),change=baseRoom&&roomChanges[baseRoom.id];if(change?.name)option.textContent=change.name;if(change?.status==="inactive")option.disabled=true});
    const hours=root.querySelector("[data-config-hours-summary]");if(hours&&calendar.weekdays)hours.textContent=`${calendar.weekdays} weekdays · ${calendar.saturday} Saturday`;
    if(policy.expiryDays)root.querySelectorAll("[data-config-expiry-copy]").forEach((node)=>{node.textContent=`${node.dataset.configPolicyLabel}: Make-Up Tokens expire ${policy.expiryDays} days after issuance. ${node.dataset.configPolicyDisclosure}`});
  };
  const applyBillingFilters=()=>{const term=(root.querySelector("[data-billing-search]")?.value||"").trim().toLowerCase(),status=root.querySelector("[data-billing-filter]")?.value||"all";let shown=0;root.querySelectorAll("[data-billing-account]").forEach((card)=>{const visible=(!term||card.dataset.search.includes(term))&&(status==="all"||card.dataset.status===status);card.hidden=!visible;if(visible)shown++});const count=root.querySelector("[data-billing-count]"),empty=root.querySelector("[data-billing-empty]");if(count)count.textContent=`${shown} account${shown===1?"":"s"} shown`;if(empty)empty.hidden=shown!==0};
  const renderBillingState=()=>{const slug=root.dataset.item?.split("/")[1],record=state.financials.accounts[slug];if(!record)return;const method=`${record.brand} ending ${record.last4}`;root.querySelectorAll("[data-billing-detail-method]").forEach((node)=>setPaymentMethodText(node,record.brand,record.last4));const auto=root.querySelector("[data-billing-detail-autopay]");if(auto)auto.textContent=record.autoPay?"On":"Off";if(record.status==="current"){const status=root.querySelector("[data-billing-detail-status]"),balance=root.querySelector("[data-billing-detail-balance]");if(status){status.textContent="Current";status.className="status-chip ready"}if(balance)balance.textContent="$0"}const localHistory=root.querySelector("[data-billing-local-history]");if(localHistory&&record.attempt){const row=document.createElement("div");row.className="financial-row";row.innerHTML=`<span>${record.attempt.timestamp}</span><strong>$${record.attempt.amount}</strong><span data-local-payment-method></span><span>${record.attempt.outcome==="success"?"Payment successful":"Payment failed"}</span><code data-i18n-preserve>${record.attempt.reference}</code>`;setPaymentMethodText(row.querySelector("[data-local-payment-method]"),record.brand,record.last4);localHistory.replaceChildren(row)}};
  const renderAssignment=()=>{if(!state.assignedCoach)return;root.querySelectorAll("[data-unassigned-card], [data-unassigned-session]").forEach((card)=>{const heading=card.querySelector("h2"),status=card.querySelector(".status"),button=card.querySelector("[data-assign-coach]");if(heading&&card.matches("[data-unassigned-card]"))heading.textContent="Digital Storytelling coverage confirmed";if(status){status.textContent="Jordan assigned";status.classList.remove("attention")}if(button){button.textContent="Jordan assigned";button.disabled=true}})};
  const renderAttendance=()=>{const row=root.querySelector("[data-attendance-row]");if(!row||state.lenaAttendance==="unresolved")return;row.dataset.attendance=state.lenaAttendance;const label=row.querySelector("[data-attendance-label]");if(label)label.textContent=state.lenaAttendance[0].toUpperCase()+state.lenaAttendance.slice(1);row.querySelectorAll("button").forEach((button)=>{button.disabled=true;button.setAttribute("aria-pressed",String(button.dataset.attendanceAction===state.lenaAttendance))});const review=root.querySelector("[data-count-review]"),present=root.querySelector("[data-count-present]"),late=root.querySelector("[data-count-late]"),absent=root.querySelector("[data-count-absent]");if(review)review.textContent="0";if(present)present.textContent=state.lenaAttendance==="present"?"2":"1";if(late)late.textContent=state.lenaAttendance==="late"?"1":"0";if(absent)absent.textContent=state.lenaAttendance==="absent"?"1":"0"};
  const renderConsequences=()=>{
    root.querySelectorAll("[data-local-entitlements]").forEach((container)=>{container.replaceChildren();Object.entries(state.consequences.entitlements).filter(([id,record])=>id.startsWith("demo-makeup-override-")&&entitlementStatusAtScenario(record)===container.dataset.status).forEach(([id,record])=>{const status=entitlementStatusAtScenario(record),label=status==="redeemed"?"Used":status==="expired"?"Expired":"Available",chip=status==="available"?"ready":status==="redeemed"?"neutral":"clarification",article=document.createElement("article");article.className="panel entitlement-card";article.id=`entitlement-${id}`;article.innerHTML=`<div><span class="status-chip ${chip}">${label}</span><h3>Ava Thompson · Digital Storytelling Lab</h3><p>Center exception</p></div><dl><div><dt>Origin course</dt><dd>Digital Storytelling Lab</dd></div><div><dt>Added because of</dt><dd>Center exception</dd></div><div><dt>Status</dt><dd>${label}</dd></div><div><dt>Issued</dt><dd>${new Date(record.issuedAt).toLocaleDateString()}</dd></div><div><dt>Expires</dt><dd>${new Date(record.expiresAt).toLocaleDateString()}</dd></div></dl><a href="${root.dataset.attendanceHref}/override/ava-storytelling">Open exception history →</a>`;container.append(article)})});
    const familyToken=state.consequences.entitlements["demo-makeup-sofia-robotics"];
    if(familyToken?.status==="redeemed"&&occursByScenario(familyToken.redeemedAt)){
      const card=root.querySelector('[data-token-card="demo-makeup-sofia-robotics"]'),usedList=root.querySelector('[data-token-group="redeemed"] .entitlement-list');
      if(card&&usedList){card.querySelectorAll("[data-token-card-status], [data-token-card-status-text]").forEach((node)=>{node.textContent="Used"});const chip=card.querySelector("[data-token-card-status]");if(chip)chip.className="status-chip neutral";const replacement=card.querySelector("[data-token-card-replacement]");if(replacement){replacement.hidden=false;const text=replacement.querySelector("[data-token-card-replacement-text]");if(text)text.textContent=familyToken.replacementSession||"Family-selected replacement session"}usedList.prepend(card)}
      const detail=root.querySelector('[data-token-detail="demo-makeup-sofia-robotics"]');
      if(detail){const eyebrow=detail.querySelector("[data-token-detail-eyebrow]"),intro=detail.querySelector("[data-token-detail-intro]");if(eyebrow)eyebrow.textContent="Used Make-Up Token";if(intro)intro.textContent="The Family used this token for the replacement session shown below.";root.querySelectorAll("[data-token-detail-status]").forEach((node)=>{node.textContent="Used"});const replacement=root.querySelector("[data-token-detail-replacement]");if(replacement){replacement.hidden=false;const text=replacement.querySelector("[data-token-detail-replacement-text]");if(text)text.textContent=familyToken.replacementSession||"Family-selected replacement session"}const heading=root.querySelector("[data-token-detail-action-heading]"),copy=root.querySelector("[data-token-detail-action-copy]");if(heading)heading.textContent="Recorded history";if(copy)copy.textContent=`Used ${new Date(familyToken.redeemedAt).toLocaleDateString()} for the recorded replacement session.`;const history=root.querySelector("[data-token-detail-history] ol");if(history&&!history.querySelector("[data-family-token-history]")){const item=document.createElement("li");item.dataset.familyTokenHistory="";item.textContent=`${new Date(familyToken.redeemedAt).toLocaleDateString()} · Family used the Make-Up Token for ${familyToken.replacementSession||"a replacement session"}`;history.append(item)}}
    }
    root.querySelectorAll(".entitlement-group").forEach((group)=>{const count=group.querySelectorAll(".entitlement-card").length,label=group.querySelector("h2 span");if(label)label.textContent=String(count)});
    const overrideForm=root.querySelector("[data-eligibility-override]");if(overrideForm){const record=state.consequences.overrides[overrideForm.dataset.recordId];if(record){const spanish=document.documentElement.dataset.contentLocale==="es-US";const status=overrideForm.querySelector("[data-override-status]");if(status)status.textContent=record.result==="eligible"?(spanish?"Excepción guardada. Se añadió un crédito de recuperación a la cuenta familiar; el resultado original de la política permanece en el historial.":"Exception saved. A Make-Up Token was added to the Family account; the original policy result remains in history."):(spanish?"Se conservó el resultado original de la política del Centro. No se añadió ningún crédito de recuperación.":"Original Center policy result kept. No Make-Up Token was added.");const list=root.querySelector("[data-override-history] ol");if(list){let item=list.querySelector("[data-local-override]");if(!item){item=document.createElement("li");item.dataset.localOverride="";item.setAttribute("data-i18n-preserve","");list.append(item)}const date=new Date(record.recordedAt).toLocaleDateString(spanish?"es-US":"en-US");item.textContent=record.result==="eligible"?`${date} · ${spanish?"Excepción del Centro aprobada — crédito de recuperación añadido":"Center exception approved — Make-Up Token added"} · ${record.reason}`:`${date} · ${spanish?"Se conservó el resultado original de la política":"Original policy result kept"} · ${record.reason}`}}}
  };
  const updateReportCounts=()=>{const values=[currentReportState("eli"),currentReportState("sofia")];const counts={attention:values.filter((v)=>v==="needs_clarification").length,ready:values.filter((v)=>v==="ready").length,all:values.length,published:values.filter((v)=>v==="published").length};Object.entries(counts).forEach(([key,value])=>root.querySelectorAll(`[data-report-count="${key}"]`).forEach((node)=>{node.textContent=String(value)}))};
  const applyReportInventory=()=>{const inventory=root.querySelector("[data-report-inventory]");if(!inventory)return;const category=inventory.dataset.category||"all",search=(root.querySelector("[data-report-search]")?.value||"").trim().toLowerCase(),status=root.querySelector("[data-report-status-filter]")?.value||"all",context=root.querySelector("[data-report-context-filter]")?.value||"all",coach=root.querySelector("[data-report-coach-filter]")?.value||"all",course=root.querySelector("[data-report-course-filter]")?.value||"all",sort=root.querySelector("[data-report-sort]")?.value||"newest",cards=[...inventory.querySelectorAll("[data-report-card]")];cards.sort((a,b)=>sort==="oldest"?a.dataset.date.localeCompare(b.dataset.date):sort==="student"?a.dataset.student.localeCompare(b.dataset.student):sort==="status"?a.dataset.reportState.localeCompare(b.dataset.reportState):sort==="coach"?a.dataset.coach.localeCompare(b.dataset.coach):b.dataset.date.localeCompare(a.dataset.date)).forEach((card)=>inventory.append(card));let visible=0;cards.forEach((card)=>{const reportState=currentReportState(card.dataset.reportCard);card.dataset.reportState=reportState;const categoryMatches=category==="all"||(category==="attention"&&reportState==="needs_clarification")||(category==="ready"&&reportState==="ready")||(category==="published"&&reportState==="published");const matches=categoryMatches&&(!search||card.dataset.search.includes(search))&&(status==="all"||reportState===status)&&(context==="all"||card.dataset.context===context)&&(coach==="all"||card.dataset.coach===coach)&&(course==="all"||card.dataset.course===course);card.hidden=!matches;if(matches)visible++});const results=root.querySelector("[data-report-results]");if(results)results.textContent=`${visible} ${visible===1?"report":"reports"} shown`;const empty=root.querySelector("[data-report-empty]");if(empty){empty.hidden=visible!==0;const copy=empty.querySelector("[data-report-empty-copy]");if(copy)copy.textContent=category==="published"&&!state.eliPublished?"No report has been published yet.":"Adjust or clear the current filters."}};
  const renderReportState=()=>{root.querySelectorAll("[data-report-card]").forEach((card)=>{const value=currentReportState(card.dataset.reportCard),chip=card.querySelector("[data-report-chip]");if(chip){chip.textContent=stateLabel(value);chip.className=`status-chip ${statusClass(value)}`}const rules=card.querySelector("[data-rules-result]");if(rules)rules.textContent=value==="published"?"Passed":stateLabel(value);const publication=card.querySelector("[data-publication-state]");if(publication)publication.textContent=value==="published"?"Published":"Not published"});root.querySelectorAll("[data-report-detail]").forEach((detail)=>{const value=currentReportState(detail.dataset.reportDetail),chip=detail.querySelector("[data-report-detail-chip]");if(chip){chip.textContent=stateLabel(value);chip.className=`status-chip ${statusClass(value)}`}detail.querySelectorAll("[data-publication-state]").forEach((node)=>{node.textContent=value==="published"?"Published":"Not published"});const publishButton=detail.querySelector("[data-publish-open]");if(publishButton&&value==="published"){publishButton.textContent="Published to Student and Family";publishButton.disabled=true;publishButton.className="action action-disabled"}});updateReportCounts();applyReportInventory()};
  const peopleChip=(node,value)=>{if(!node)return;node.textContent=String(value||"").replaceAll("_"," ");node.className=`status-chip ${value==="active"?"ready":"clarification"}`};
  const renderPeople=()=>{
    root.querySelectorAll("[data-coach-card]").forEach((card)=>{const record=state.people.coaches[card.dataset.coachCard];if(!record)return;if(record.status){card.dataset.status=record.status;peopleChip(card.querySelector("[data-coach-roster-status]"),record.status)}});
    root.querySelectorAll("[data-family-card]").forEach((card)=>{const record=state.people.families[card.dataset.familyCard];if(!record)return;peopleChip(card.querySelector("[data-family-roster-status]"),record.accountStatus);if(record.primaryName)card.querySelector("[data-family-roster-primary]").textContent=record.primaryName;if(record.preference)card.querySelector("[data-family-roster-preference]").textContent=record.preference;if(record.billingContact)card.querySelector("[data-family-roster-billing]").textContent=record.billingContact});
    const coachForm=root.querySelector("[data-coach-edit]");if(coachForm){const record=state.people.coaches[coachForm.dataset.coachEdit];if(record){peopleChip(root.querySelector("[data-coach-detail-status]"),record.status);[["role","[data-coach-role]"],["email","[data-coach-email]"],["phone","[data-coach-phone]"],["availability","[data-coach-availability]"],["note","[data-coach-note]"]].forEach(([key,selector])=>{if(record[key]!=null)root.querySelector(selector).textContent=record[key]});if(record.expertise){const tags=root.querySelector("[data-coach-expertise]");tags.replaceChildren(...record.expertise.split(",").map((value)=>{const span=document.createElement("span");span.textContent=value.trim();return span}))}}}
    const familyForm=root.querySelector("[data-family-edit]");if(familyForm){const record=state.people.families[familyForm.dataset.familyEdit];if(record){peopleChip(root.querySelector("[data-family-account-status]"),record.accountStatus);[["primaryName","[data-family-primary-name]"],["email","[data-family-email]"],["phone","[data-family-phone]"],["preference","[data-family-preference]"],["billingContact","[data-family-billing]"]].forEach(([key,selector])=>{if(record[key]!=null)root.querySelector(selector).textContent=record[key]})}}
    const studentForm=root.querySelector("[data-student-edit]");if(studentForm){const record=state.people.students[studentForm.dataset.studentEdit];if(record){peopleChip(root.querySelector("[data-student-detail-status]"),record.status);if(record.note!=null)root.querySelector("[data-student-note]").textContent=record.note}}
    root.querySelectorAll("[data-student-card]").forEach((card)=>{const record=state.people.students[card.dataset.studentCard];if(record?.status){card.dataset.status=record.status;peopleChip(card.querySelector("[data-student-roster-status]"),record.status)}});
  };
  const applyStudentFilters=()=>{const query=(root.querySelector("[data-student-search]")?.value||"").trim().toLowerCase(),course=root.querySelector("[data-student-course]")?.value||"all",status=root.querySelector("[data-student-status]")?.value||"all",cards=[...root.querySelectorAll("[data-student-card]")];let visible=0;cards.forEach((card)=>{const matches=(!query||card.dataset.name.includes(query))&&(course==="all"||card.dataset.courses.includes(course))&&(status==="all"||card.dataset.status===status);card.hidden=!matches;if(matches)visible++});const result=root.querySelector("[data-student-results]");if(result)result.textContent=`${visible} ${visible===1?"learner":"learners"} shown`};
  const applyCoachFilters=()=>{const query=(root.querySelector("[data-coach-search]")?.value||"").trim().toLowerCase(),status=root.querySelector("[data-coach-status]")?.value||"all",cards=[...root.querySelectorAll("[data-coach-card]")];let visible=0;cards.forEach((card)=>{const matches=(!query||card.dataset.name.includes(query))&&(status==="all"||card.dataset.status===status);card.hidden=!matches;if(matches)visible++});const result=root.querySelector("[data-coach-results]");if(result)result.textContent=`${visible} ${visible===1?"Coach":"Coaches"} shown`};
  const courseKey=(courseId)=>`${root.dataset.context}:${courseId}`;
  const courseStatusChip=(node,value)=>{if(!node)return;node.textContent=value;node.className=`status-chip ${value==="active"?"ready":"neutral"}`};
  const renderCourses=()=>{
    root.querySelectorAll("[data-course-card]").forEach((card)=>{const record=state.courses[courseKey(card.dataset.courseCard)];if(!record)return;card.dataset.status=record.status;card.dataset.search=`${card.dataset.search} ${record.coachName}`.toLowerCase();courseStatusChip(card.querySelector("[data-course-status]"),record.status);[["coachName","[data-course-coach]"],["capacity","[data-course-capacity]"],["room","[data-course-room]"],["pattern","[data-course-pattern]"]].forEach(([key,selector])=>{const node=card.querySelector(selector);if(node&&record[key]!=null)node.textContent=record[key]});const enrollment=Number(card.querySelector("[data-course-enrollment]")?.textContent||0),seats=card.querySelector("[data-course-seats]");if(seats)seats.textContent=String(Math.max(0,Number(record.capacity)-enrollment))});
    const form=root.querySelector("[data-course-delivery-edit]");if(form){const record=state.courses[form.dataset.courseDeliveryEdit];if(record){courseStatusChip(root.querySelector("[data-course-detail-status]"),record.status);[["coachName","[data-course-detail-coach]"],["capacity","[data-course-detail-capacity]"],["room","[data-course-detail-room]"],["pattern","[data-course-detail-pattern]"]].forEach(([key,selector])=>{const node=root.querySelector(selector);if(node&&record[key]!=null)node.textContent=record[key]});const enrollment=Number(root.querySelector("[data-course-detail-enrollment]")?.textContent||0),seats=root.querySelector("[data-course-detail-seats]");if(seats)seats.textContent=String(Math.max(0,Number(record.capacity)-enrollment));Object.entries(record).forEach(([key,value])=>{const control=form.elements.namedItem(key);if(control&&key!=="coachName")control.value=value})}}
    const curriculumForm=root.querySelector("[data-course-curriculum-edit]");if(curriculumForm){const record=state.curriculum[curriculumForm.dataset.courseCurriculumEdit];if(record){const setText=(selector,value)=>{const node=root.querySelector(selector);if(node)node.textContent=value};setText("[data-current-module-title]",record.title);setText("[data-current-module-summary]",record.summary);[["activities","[data-current-module-activities]"],["objectives","[data-current-module-objectives]"],["outcomes","[data-current-module-outcomes]"]].forEach(([key,selector])=>{const list=root.querySelector(selector);if(list)list.replaceChildren(...record[key].map((value)=>{const li=document.createElement("li");li.textContent=value;return li}))});const resources=root.querySelector("[data-current-module-resources]");if(resources)resources.replaceChildren(...record.resources.map((resource)=>{const li=document.createElement("li"),a=document.createElement("a"),small=document.createElement("small");a.href="#";a.textContent=resource.label;small.textContent=resource.type;li.append(a,small);return li}));Object.entries(record).forEach(([key,value])=>{const control=curriculumForm.elements.namedItem(key);if(control)control.value=Array.isArray(value)?(key==="resources"?value.map((resource)=>`${resource.label} | ${resource.type}`).join("\n"):value.join("\n")):value})}}
  };
  const applyCourseFilters=()=>{const query=(root.querySelector("[data-course-search]")?.value||"").trim().toLowerCase(),status=root.querySelector("[data-course-status-filter]")?.value||"all",cards=[...root.querySelectorAll("[data-course-card]")];let visible=0;cards.forEach((card)=>{const matches=(!query||card.dataset.search.includes(query))&&(status==="all"||card.dataset.status===status);card.hidden=!matches;if(matches)visible++});const result=root.querySelector("[data-course-results]");if(result)result.textContent=`${visible} ${visible===1?"Course":"Courses"} shown`};

  const scheduleKey=(id)=>`${root.dataset.context}:${id}`;
  const parseData=(value,fallback=[])=>{try{return JSON.parse(value||"")}catch{return fallback}};
  const baseSessions=parseData(root.dataset.scheduleBase),courseBase=parseData(root.dataset.courseBase),coachBase=parseData(root.dataset.coachBase);
  const scheduleSession=(session)=>({...session,...(state.schedule.sessions[scheduleKey(session.id)]||{})});
  const allScheduleSessions=()=>[...baseSessions.map(scheduleSession),...state.schedule.created.filter((session)=>session.contextId===root.dataset.context).map(scheduleSession)];
  const overlaps=(a,b)=>a.date===b.date&&a.startTime<b.endTime&&b.startTime<a.endTime;
  const evaluateSchedule=(candidate,currentId="")=>{
    const conflicts=[];
    const course=courseBase.find((entry)=>entry.id===candidate.courseId);
    if(Number(candidate.capacity)>Number(course?.capacity||candidate.capacity))conflicts.push({severity:"hard",type:"capacity",label:`Capacity exceeds the ${course?.name||"course"} limit of ${course?.capacity}.`});
    if(!candidate.coachId&&candidate.status!=="paused")conflicts.push({severity:"hard",type:"staffing",label:"A Coach is required before activation."});
    allScheduleSessions().filter((session)=>session.id!==currentId&&!['draft','cancelled','paused'].includes(session.status)&&overlaps(candidate,session)).forEach((session)=>{
      const otherCourse=courseBase.find((entry)=>entry.id===session.courseId)?.name||"another course";
      if(candidate.room===session.room)conflicts.push({severity:"hard",type:"room",label:`${candidate.room} is already reserved for ${otherCourse}. Project Room is available as an alternative.`});
      if(candidate.coachId&&candidate.coachId===session.coachId)conflicts.push({severity:"hard",type:"coach",label:"The selected Coach is already assigned during this time."});
    });
    if(candidate.coachId&&candidate.status!=="draft"&&candidate.date>"2026-09-05")conflicts.push({severity:"soft",type:"workload",label:"Review the Coach workload for this later-season activation."});
    return conflicts;
  };
  const renderConflictPanel=(form,conflicts)=>{const panel=form.querySelector("[data-schedule-conflicts]");if(!panel)return;panel.classList.toggle("blocked",conflicts.some((item)=>item.severity==="hard"));panel.innerHTML="";const strong=document.createElement("strong");strong.textContent=conflicts.some((item)=>item.severity==="hard")?"Activation blocked":conflicts.length?"Review warning":"No conflicts found";panel.append(strong);if(conflicts.length){const list=document.createElement("ul");conflicts.forEach((item)=>{const li=document.createElement("li"),kind=document.createElement("strong"),label=document.createElement("span");kind.textContent=item.severity==="hard"?"Hard conflict":"Soft warning";label.textContent=item.label;li.append(kind,": ",label);list.append(li)});panel.append(list)}else{const p=document.createElement("p");p.textContent="Room, Coach, time, and capacity checks passed.";panel.append(p)}};
  const schedulePatch=(id,patch)=>{state.schedule.sessions={...state.schedule.sessions,[scheduleKey(id)]:{...(state.schedule.sessions[scheduleKey(id)]||{}),...patch}};writeState(state)};
  const renderSchedule=()=>{
    const board=root.querySelector(".schedule-board"),mode=board?.dataset.scheduleProjection;
    if(board){state.schedule.created.filter((session)=>session.contextId===root.dataset.context&&session.status!=="cancelled"&&((mode==="daily"&&session.date==="2026-08-31")||(mode==="weekly"&&session.date>="2026-08-31"&&session.date<="2026-09-06")||(mode==="monthly"&&session.date.startsWith("2026-09"))||mode==="season")).forEach((session)=>{if(board.querySelector(`[data-schedule-session="${session.id}"]`))return;const course=courseBase.find((entry)=>entry.id===session.courseId),coach=coachBase.find((entry)=>entry.id===session.coachId),article=document.createElement("article"),time=document.createElement("div"),copy=document.createElement("div"),actions=document.createElement("div"),start=document.createElement("strong"),end=document.createElement("small"),meta=document.createElement("span"),heading=document.createElement("h3"),description=document.createElement("p"),facts=document.createElement("small"),coachName=document.createElement("span"),roomName=document.createElement("span"),status=document.createElement("b"),local=document.createElement("span");article.className=`schedule-session ${session.conflicts?.some((item)=>item.severity==="hard")?"has-conflict":""}`;article.dataset.scheduleSession=session.id;article.dataset.sessionDate=session.date;article.dataset.sessionStart=session.startTime;article.dataset.sessionEnd=session.endTime;article.dataset.sessionRoom=session.room;article.dataset.sessionCoach=session.coachId||"";article.dataset.sessionStatus=session.status;time.className="schedule-session-time";start.textContent=session.startTime;end.textContent=session.endTime;time.append(start,end);meta.textContent=`${session.date} · ${session.recurrence}`;heading.textContent=course?.name||"Local session";description.textContent=session.learningFocus||"Local delivery session.";coachName.dataset.sessionCoachName="";coachName.textContent=coach?.name||"Coach unassigned";roomName.dataset.sessionRoomName="";roomName.textContent=session.room;facts.append(coachName," · ",roomName," · 0 learners");copy.append(meta,heading,description,facts);actions.className="session-actions";status.className=`status ${session.status}`;status.dataset.sessionStatusLabel="";status.textContent=session.status.replaceAll("_"," ");local.className="conflict-count";local.textContent="New session";actions.append(status,local);article.append(time,copy,actions);const milestone=board.querySelector(".schedule-milestone");milestone?milestone.before(article):board.append(article)})}
    if(board){const projected=allScheduleSessions().filter((session)=>session.status!=="cancelled"&&((mode==="daily"&&session.date==="2026-08-31")||(mode==="weekly"&&session.date>="2026-08-31"&&session.date<="2026-09-06")||(mode==="monthly"&&session.date.startsWith("2026-09"))||mode==="season")),counts=[projected.length,projected.filter((session)=>!session.coachId).length,projected.filter((session)=>(session.conflicts||[]).some((item)=>item.severity==="hard")).length,projected.filter((session)=>session.status==="draft").length];root.querySelectorAll(".schedule-summary strong").forEach((node,index)=>{node.textContent=String(counts[index]??0)})}
    allScheduleSessions().forEach((session)=>root.querySelectorAll(`[data-schedule-session="${session.id}"]`).forEach((card)=>{
      card.dataset.sessionDate=session.date;card.dataset.sessionStart=session.startTime;card.dataset.sessionEnd=session.endTime;card.dataset.sessionRoom=session.room;card.dataset.sessionCoach=session.coachId||"";card.dataset.sessionStatus=session.status;
      const coach=coachBase.find((entry)=>entry.id===session.coachId),coachNode=card.querySelector("[data-session-coach-name]"),roomNode=card.querySelector("[data-session-room-name]"),statusNode=card.querySelector("[data-session-status-label]");
      if(coachNode)coachNode.textContent=coach?.name||"Coach unassigned";if(roomNode)roomNode.textContent=session.room;if(statusNode){statusNode.textContent=session.status.replaceAll("_"," ");statusNode.className=`status ${session.status}`}
      const conflictNode=card.querySelector(".conflict-count"),exceptionNode=card.querySelector("em"),conflictCount=(session.conflicts||[]).length;card.classList.toggle("has-conflict",(session.conflicts||[]).some((item)=>item.severity==="hard"));if(conflictNode){conflictNode.textContent=`${conflictCount} unresolved`;conflictNode.hidden=conflictCount===0}if(exceptionNode){exceptionNode.textContent=session.exception||"";exceptionNode.hidden=!session.exception}
    }));
    const editForm=root.querySelector("[data-schedule-form=edit]"),detailId=editForm?.dataset.sessionId;if(detailId){const session=allScheduleSessions().find((entry)=>entry.id===detailId),coach=coachBase.find((entry)=>entry.id===session?.coachId);const coachNode=root.querySelector("[data-session-detail-coach]"),statusNode=root.querySelector("[data-session-detail-status]");if(coachNode)coachNode.textContent=coach?.name||"Unassigned";if(statusNode&&session){statusNode.textContent=session.status.replaceAll("_"," ");statusNode.className=`status-chip ${['scheduled','in_progress'].includes(session.status)?'ready':'clarification'}`}if(session){['date','recurrence','startTime','endTime','room','coachId','capacity','status','exception'].forEach((name)=>{const control=editForm.elements.namedItem(name);if(control&&[...control.options||[]].every?.((option)=>option.value!==String(session[name]??""))&&control.tagName==='SELECT')return;if(control)control.value=session[name]??""});renderConflictPanel(editForm,session.conflicts||[]);const exceptionPanel=root.querySelector(".schedule-detail-grid .panel:nth-child(2)"),assignmentLink=root.querySelector('a[href*="/staffing/"]');if(exceptionPanel){exceptionPanel.querySelectorAll(":scope > .conflict-list, :scope > .warning, :scope > p").forEach((node)=>node.remove());const message=document.createElement("p");message.textContent=session.conflicts?.length?session.conflicts.map((item)=>`${item.severity==='hard'?'Activation blocked':'Review warning'}: ${item.label}`).join(" · "):"No unresolved conflicts.";if(session.exception)message.textContent+=` ${session.exception}`;exceptionPanel.append(message)}if(assignmentLink)assignmentLink.hidden=Boolean(session.coachId)}}
    renderConfiguration();
  };
  const formCandidate=(form,statusOverride)=>{const data=Object.fromEntries(new FormData(form));return{...data,capacity:Number(data.capacity),status:statusOverride||data.status,conflicts:[],contextId:root.dataset.context,studentIds:[]}};
  root.querySelectorAll("[data-schedule-form]").forEach((form)=>{
    const persist=(statusOverride)=>{const currentId=form.dataset.sessionId||"",candidate=formCandidate(form,statusOverride),conflicts=evaluateSchedule(candidate,currentId);candidate.conflicts=conflicts;renderConflictPanel(form,conflicts);const hard=conflicts.some((item)=>item.severity==="hard"),soft=conflicts.some((item)=>item.severity==="soft"),ack=form.elements.namedItem("acknowledgeSoft")?.checked,status=form.querySelector("[data-schedule-form-status]");
      if(statusOverride==="draft"){candidate.status="draft";if(currentId)schedulePatch(currentId,candidate);else{candidate.id=`demo-session-local-${Date.now()}`;state.schedule.created=[...state.schedule.created,candidate];writeState(state)};if(status)status.textContent="Draft saved. Hard conflicts remain visible.";renderSchedule();return}
      if(hard){if(status)status.textContent="Not activated. Resolve every hard conflict or save this schedule as a draft.";return}if(soft&&!ack){if(status)status.textContent="Acknowledge the soft operational warning before activation.";return}
      candidate.status="scheduled";candidate.conflicts=[];if(currentId)schedulePatch(currentId,candidate);else{candidate.id=`demo-session-local-${Date.now()}`;state.schedule.created=[...state.schedule.created,candidate];writeState(state)};if(status)status.textContent="Schedule activated. Daily, weekly, monthly, season, and Today views now share this record.";renderSchedule();
    };
    form.addEventListener("submit",(event)=>{event.preventDefault();persist()});form.querySelector("[data-schedule-save-draft]")?.addEventListener("click",()=>persist("draft"));
  });
  root.querySelector("[data-staffing-form]")?.addEventListener("submit",(event)=>{event.preventDefault();const form=event.currentTarget,data=new FormData(form),id=form.dataset.sessionId,coachId=data.get("coachId"),coach=coachBase.find((entry)=>entry.id===coachId);if(!coachId)return;schedulePatch(id,{coachId,status:"scheduled",conflicts:[],exception:"Coach assignment confirmed locally."});const status=form.querySelector("[data-staffing-status]");if(status)status.textContent=`${coach?.name||"Coach"} assigned. The shared session record is now staffed.`;renderSchedule()});
  const cancelForm=root.querySelector("[data-schedule-cancel]");if(cancelForm){const select=cancelForm.querySelector("[data-cancel-session]"),impact=()=>{const session=allScheduleSessions().find((entry)=>entry.id===select.value),count=session?.studentIds?.length||0;const node=cancelForm.querySelector("[data-cancel-impact] p");if(node)node.textContent=count?`${count} enrolled ${count===1?"Student":"Students"} will receive a Make-Up Token automatically when the cancellation is recorded.`:"No enrolled Students are attached to this class."};select.addEventListener("change",impact);impact();cancelForm.addEventListener("submit",(event)=>{event.preventDefault();const data=Object.fromEntries(new FormData(cancelForm)),session=allScheduleSessions().find((entry)=>entry.id===data.sessionId);schedulePatch(data.sessionId,{status:"cancelled",cancellation:{reason:data.reason,recordedAt:new Date().toISOString(),affectedStudentIds:session?.studentIds||[]}});cancelForm.hidden=true;root.querySelector("[data-cancel-receipt]").hidden=false})}
  let periodOffset=0;root.querySelectorAll("[data-period-shift]").forEach((button)=>button.addEventListener("click",()=>{periodOffset+=Number(button.dataset.periodShift);const label=root.querySelector("[data-period-label]"),board=root.querySelector("[data-schedule-projection]");if(label)label.textContent=periodOffset===0?label.dataset.current||label.textContent:periodOffset<0?"Previous period":"Next period";if(board)board.classList.toggle("period-empty",periodOffset!==0)}));root.querySelector("[data-period-label]")?.setAttribute("data-current",root.querySelector("[data-period-label]")?.textContent||"");root.querySelector("[data-period-current]")?.addEventListener("click",()=>{periodOffset=0;const label=root.querySelector("[data-period-label]"),board=root.querySelector("[data-schedule-projection]");if(label)label.textContent=label.dataset.current;if(board)board.classList.remove("period-empty")});

  root.querySelectorAll("[data-billing-search], [data-billing-filter]").forEach((control)=>control.addEventListener(control.matches("input")?"input":"change",applyBillingFilters));
  const paymentForm=root.querySelector("[data-payment-method-form]"),paymentDialog=root.querySelector("[data-payment-dialog]");let pendingPayment=null;if(paymentForm){const readMethod=()=>{const values=Object.fromEntries(new FormData(paymentForm));return{brand:values.brand,last4:values.last4,expiration:values.expiration,cardholder:values.cardholder,zip:values.zip,isDefault:Boolean(values.isDefault),autoPay:Boolean(values.autoPay),outcome:values.outcome}};const saveMethod=()=>{const method=readMethod(),slug=paymentForm.dataset.account;state.financials.accounts[slug]={...(state.financials.accounts[slug]||{}),...method};writeState(state);const status=paymentForm.querySelector("[data-method-status]");if(status)status.textContent="Payment method saved."};paymentForm.querySelector("[data-save-payment-method]")?.addEventListener("click",saveMethod);paymentForm.addEventListener("submit",(event)=>{event.preventDefault();if(!paymentForm.reportValidity())return;pendingPayment=readMethod();setPaymentMethodText(root.querySelector("[data-confirm-method]"),pendingPayment.brand,pendingPayment.last4);paymentDialog?.showModal()});root.querySelector("[data-confirm-payment]")?.addEventListener("click",()=>{if(!pendingPayment)return;const slug=paymentForm.dataset.account,amount=Number(paymentForm.dataset.amount),outcome=pendingPayment.outcome,reference=`PAY-${slug.toUpperCase()}-${outcome==="success"?"PAID":"FAIL"}-0902`,timestamp="Sep 2, 2026 · 10:30 AM",attempt={amount,outcome,reference,timestamp};state.financials.accounts[slug]={...(state.financials.accounts[slug]||{}),...pendingPayment,status:outcome==="success"?"current":"past_due",attempt};state.financials.attempts=[attempt,...state.financials.attempts];writeState(state);paymentDialog?.close();const result=root.querySelector(`[data-payment-result="${outcome}"]`);root.querySelectorAll("[data-payment-result]").forEach((node)=>node.hidden=true);if(result){result.hidden=false;result.querySelectorAll("[data-result-amount]").forEach((node)=>node.textContent=`$${amount}`);result.querySelectorAll("[data-result-method]").forEach((node)=>setPaymentMethodText(node,pendingPayment.brand,pendingPayment.last4));result.querySelector("[data-result-time]")?.replaceChildren(timestamp);result.querySelector("[data-result-reference]")?.replaceChildren(reference);window.setTimeout(()=>result.focus(),0)}});root.querySelector("[data-retry-payment]")?.addEventListener("click",()=>{root.querySelector('[data-payment-result="failure"]')?.setAttribute("hidden","");paymentForm.querySelector("input")?.focus()});root.querySelector("[data-demo-receipt]")?.addEventListener("click",(event)=>{const note=event.currentTarget.parentElement?.nextElementSibling;if(note)note.hidden=false})}
  document.addEventListener("cognit:language-changed",renderConsequences);
  document.addEventListener("cognit:language-changed",syncScheduleDefaultNote);
  document.addEventListener("cognit:language-changed",syncScheduleException);
  renderConfiguration();renderAssignment();renderAttendance();renderConsequences();renderReportState();renderPeople();renderCourses();renderSchedule();renderBillingState();syncScheduleDefaultNote();syncScheduleException();applyStudentFilters();applyCoachFilters();applyCourseFilters();applyBillingFilters();
  root.querySelectorAll("[data-assign-coach]").forEach((button)=>button.addEventListener("click",()=>{state.assignedCoach=true;writeState(state);renderAssignment();feedback(root,"Jordan Ellis assigned to this Center context.")}));
  root.querySelectorAll("[data-attendance-action]").forEach((button)=>button.addEventListener("click",()=>{state.lenaAttendance=button.dataset.attendanceAction;writeState(state);renderAttendance();feedback(root,`Lena’s attendance is confirmed as ${state.lenaAttendance}.`)}));
  root.querySelectorAll("[data-manual-correction]").forEach((button)=>button.addEventListener("click",()=>{const recordId=button.dataset.recordId||"demo-attendance-eli-today",status=button.dataset.manualCorrection;state.consequences.attendance[recordId]={status,source:"manual_correction",recordedAt:new Date().toISOString()};writeState(state);button.parentElement?.querySelectorAll("button").forEach((control)=>control.setAttribute("aria-pressed",String(control===button)));feedback(root,`Attendance correction recorded as ${status}.`)}));
  root.querySelector("[data-eligibility-override]")?.addEventListener("submit",(event)=>{event.preventDefault();const form=event.currentTarget,data=Object.fromEntries(new FormData(form));state.consequences.overrides[form.dataset.recordId]={...data,originalResult:"ineligible",recordedAt:new Date().toISOString(),authorizedBy:"Center operator"};if(data.result==="eligible")state.consequences.entitlements[`demo-makeup-override-${form.dataset.recordId}`]={status:"available",origin:"authorized_override",issuedAt:new Date().toISOString(),expiresAt:new Date(Date.now()+45*86400000).toISOString(),overrideReason:data.reason};writeState(state);renderConsequences()});
  root.querySelectorAll("[data-center-local-action]").forEach((button)=>button.addEventListener("click",()=>feedback(root,button.dataset.centerLocalAction)));
  root.querySelectorAll("[data-local-form]").forEach((form)=>{form.addEventListener("submit",(event)=>{event.preventDefault();const status=form.querySelector("[data-form-status]");if(status)status.textContent="Message saved."});form.querySelector("[data-save-draft]")?.addEventListener("click",()=>{state.drafts=[...(state.drafts||[]),{savedAt:new Date().toISOString(),kind:"center-message"}];writeState(state);const status=form.querySelector("[data-form-status]");if(status)status.textContent="Draft saved."})});
  root.querySelectorAll("[data-report-action]").forEach((button)=>button.addEventListener("click",()=>{const student=button.dataset.reportStudent;state.reports={...state.reports,[student]:"needs_clarification"};if(student==="eli")state.eliPublished=false;writeState(state);renderReportState();const status=root.querySelector("[data-report-status]");if(status)status.textContent="Clarification requested. The record returned to the Coach."}));
  root.querySelectorAll("[data-publish-open]").forEach((button)=>button.addEventListener("click",()=>root.querySelector(`[data-publish-dialog="${button.dataset.publishOpen}"]`)?.showModal()));
  root.querySelectorAll("[data-publish-confirm]").forEach((button)=>button.addEventListener("click",()=>{const student=button.dataset.publishConfirm;state.reports={...state.reports,[student]:"published"};if(student==="eli")state.eliPublished=true;writeState(state);renderReportState();const status=root.querySelector("[data-report-status]");if(status)status.textContent="Published. Eli’s Student view and the authorized Morgan Family view can now receive the Center-reviewed story.";window.setTimeout(()=>root.querySelector("[data-report-detail-chip]")?.focus(),0)}));
  root.querySelectorAll("[data-report-search], [data-report-status-filter], [data-report-context-filter], [data-report-coach-filter], [data-report-course-filter], [data-report-sort]").forEach((control)=>control.addEventListener(control.matches("input")?"input":"change",applyReportInventory));
  root.querySelectorAll("[data-report-clear]").forEach((button)=>button.addEventListener("click",()=>{root.querySelectorAll("[data-report-controls] input").forEach((control)=>{control.value=""});root.querySelectorAll("[data-report-controls] select").forEach((control)=>{control.value=control.matches("[data-report-sort]")?"newest":"all"});applyReportInventory();root.querySelector("[data-report-search]")?.focus()}));
  const saveConfigGroup=(form,group,message)=>{const values=Object.fromEntries(new FormData(form));state.configuration[group][form.dataset.configKey]={...(state.configuration[group][form.dataset.configKey]||{}),...values};writeState(state);renderConfiguration();const status=form.querySelector("[data-config-status]");if(status)status.textContent=message};
  root.querySelector("[data-config-profile]")?.addEventListener("submit",(event)=>{event.preventDefault();saveConfigGroup(event.currentTarget,"profiles","Center profile saved locally. Shared Center labels now use this display name.")});
  root.querySelector("[data-config-calendar]")?.addEventListener("submit",(event)=>{event.preventDefault();saveConfigGroup(event.currentTarget,"calendars","Operating hours saved locally and available to Scheduling.")});
  root.querySelector("[data-config-policy]")?.addEventListener("submit",(event)=>{event.preventDefault();saveConfigGroup(event.currentTarget,"policies",`${event.currentTarget.elements.expiryDays.value}-day Make-Up Token expiration saved locally.`)});
  root.querySelector("[data-config-branding]")?.addEventListener("submit",(event)=>{event.preventDefault();saveConfigGroup(event.currentTarget,"branding","Local display text saved. Cognit product identity was not changed.")});
  root.querySelectorAll("[data-config-room]").forEach((form)=>form.addEventListener("submit",(event)=>{event.preventDefault();const values=Object.fromEntries(new FormData(form)),key=form.dataset.configKey,current=state.configuration.rooms[key]||{};state.configuration.rooms[key]={...current,[form.dataset.roomId]:{...values,capacity:Number(values.capacity),originalName:form.dataset.roomOriginal}};writeState(state);renderConfiguration();const status=form.querySelector("[data-config-status]");if(status)status.textContent="Room saved. Scheduling now uses the updated room details."}));
  root.querySelector("[data-config-modules]")?.addEventListener("submit",(event)=>{event.preventDefault();const form=event.currentTarget,values={};form.querySelectorAll('input[type="checkbox"]').forEach((control)=>{values[control.name]=control.checked});state.configuration.modules[form.dataset.configKey]=values;state.moduleSavedAt=new Date().toISOString();writeState(state);renderConfiguration();const status=form.querySelector("[data-config-status]");if(status)status.textContent="Center module choices saved. Required and unavailable HQ allocations were unchanged."});
  root.querySelector("[data-module-form]")?.addEventListener("submit",(event)=>{event.preventDefault();state.moduleSavedAt=new Date().toISOString();writeState(state);const status=root.querySelector("[data-module-status]");if(status)status.textContent="Configuration saved."});
  root.querySelector("[data-student-search]")?.addEventListener("input",applyStudentFilters);
  root.querySelectorAll("[data-student-course], [data-student-status]").forEach((control)=>control.addEventListener("change",applyStudentFilters));
  root.querySelector("[data-coach-search]")?.addEventListener("input",applyCoachFilters);
  root.querySelector("[data-coach-status]")?.addEventListener("change",applyCoachFilters);
  root.querySelector("[data-course-search]")?.addEventListener("input",applyCourseFilters);
  root.querySelector("[data-course-status-filter]")?.addEventListener("change",applyCourseFilters);
  root.querySelector("[data-coach-edit]")?.addEventListener("submit",(event)=>{event.preventDefault();const form=event.currentTarget,data=Object.fromEntries(new FormData(form));state.people.coaches[form.dataset.coachEdit]=data;writeState(state);renderPeople();const status=form.querySelector("[data-coach-edit-status]");if(status)status.textContent="Coach operating record saved."});
  root.querySelector("[data-family-edit]")?.addEventListener("submit",(event)=>{event.preventDefault();const form=event.currentTarget,data=Object.fromEntries(new FormData(form));state.people.families[form.dataset.familyEdit]=data;writeState(state);renderPeople();const status=form.querySelector("[data-family-edit-status]");if(status)status.textContent="Family relationship saved."});
  root.querySelector("[data-student-edit]")?.addEventListener("submit",(event)=>{event.preventDefault();const form=event.currentTarget,data=Object.fromEntries(new FormData(form));state.people.students[form.dataset.studentEdit]=data;writeState(state);renderPeople();const status=form.querySelector("[data-student-edit-status]");if(status)status.textContent="Student operating relationship saved."});
  root.querySelector("[data-course-delivery-edit]")?.addEventListener("submit",(event)=>{event.preventDefault();const form=event.currentTarget,data=Object.fromEntries(new FormData(form)),coach=form.elements.namedItem("coachId")?.selectedOptions?.[0];data.coachName=coach?.textContent?.trim()||"Unassigned";state.courses[form.dataset.courseDeliveryEdit]=data;writeState(state);renderCourses();applyCourseFilters();const status=form.querySelector("[data-course-delivery-status]");if(status)status.textContent="Center delivery saved. HQ curriculum was not changed."});
  root.querySelector("[data-course-curriculum-edit]")?.addEventListener("submit",(event)=>{event.preventDefault();const form=event.currentTarget,data=Object.fromEntries(new FormData(form)),lines=(value)=>String(value||"").split("\n").map((entry)=>entry.trim()).filter(Boolean);data.activities=lines(data.activities);data.objectives=lines(data.objectives);data.outcomes=lines(data.outcomes);data.resources=lines(data.resources).map((entry)=>{const [label,type="Resource"] = entry.split("|").map((value)=>value.trim());return{label,type}});state.curriculum[form.dataset.courseCurriculumEdit]=data;writeState(state);renderCourses();const status=form.querySelector("[data-course-curriculum-status]");if(status)status.textContent="Center-authored curriculum saved."});
  root.querySelectorAll("[data-migration-source]").forEach((button)=>button.addEventListener("click",()=>{root.querySelectorAll("[data-migration-source]").forEach((choice)=>choice.setAttribute("aria-pressed",String(choice===button)));closeout.migration={...(closeout.migration||{}),[contextKey]:{...(closeout.migration?.[contextKey]||{}),source:button.dataset.migrationSource}};writeCloseout(closeout);const status=root.querySelector("[data-migration-status]");if(status)status.textContent=`${button.dataset.migrationSource} selected.`}));
  root.querySelector("[data-migration-save]")?.addEventListener("click",()=>{const form=root.querySelector("[data-migration-categories]"),selected=[...form.querySelectorAll('input[type="checkbox"]:checked')].map((control)=>control.name);closeout.migration={...(closeout.migration||{}),[contextKey]:{...(closeout.migration?.[contextKey]||{}),categories:selected}};writeCloseout(closeout);const status=root.querySelector("[data-migration-status]");if(status)status.textContent=`${selected.length} categories saved.`});
  root.querySelector("[data-processing-complete]")?.addEventListener("click",(event)=>{const progress=root.querySelector("[data-processing-progress]"),percent=root.querySelector("[data-processing-percent]"),current=root.querySelector("[data-processing-current]"),schedules=root.querySelector("[data-processing-schedules]"),ready=root.querySelector("[data-processing-ready]"),status=root.querySelector("[data-migration-status]");if(progress)progress.value=100;if(percent)percent.textContent="100%";if(current)current.textContent="Complete";if(schedules)schedules.textContent="Complete";if(ready)ready.hidden=false;event.currentTarget.disabled=true;closeout.migration={...(closeout.migration||{}),[contextKey]:{...(closeout.migration?.[contextKey]||{}),processed:true}};writeCloseout(closeout);if(status)status.textContent="Processing complete. The Ready receipt is available."});
  const supportReceipt=root.querySelector("[data-support-receipt]"),renderSupportTicket=()=>{const ticket=closeout.support?.[contextKey];if(!ticket||!supportReceipt)return;supportReceipt.hidden=false;supportReceipt.querySelector("[data-ticket-reference]").textContent=ticket.reference;supportReceipt.querySelector("[data-ticket-summary]").textContent=`${ticket.category} · ${ticket.priority}`};
  root.querySelector("[data-support-draft]")?.addEventListener("click",()=>{const form=root.querySelector("[data-support-request]"),status=root.querySelector("[data-support-status]");closeout.supportDrafts={...(closeout.supportDrafts||{}),[contextKey]:Object.fromEntries(new FormData(form))};writeCloseout(closeout);if(status)status.textContent="Draft saved."});
  root.querySelector("[data-support-request]")?.addEventListener("submit",(event)=>{event.preventDefault();const form=event.currentTarget,values=Object.fromEntries(new FormData(form)),reference=`${contextKey==="harbor"?"HBR":"NFS"}-DEMO-0903`;closeout.support={...(closeout.support||{}),[contextKey]:{...values,reference,status:"Open"}};writeCloseout(closeout);renderSupportTicket();supportReceipt?.focus();const status=root.querySelector("[data-support-status]");if(status)status.textContent="Support request created."});
  root.querySelector("[data-support-search]")?.addEventListener("input",(event)=>{const term=event.currentTarget.value.trim().toLowerCase();let shown=0;root.querySelectorAll("[data-help-topic]").forEach((topic)=>{const visible=!term||topic.dataset.helpTopic.includes(term);topic.hidden=!visible;if(visible)shown++});const empty=root.querySelector("[data-support-empty]");if(empty)empty.hidden=shown!==0});
  root.querySelector("[data-release-filter]")?.addEventListener("change",(event)=>{const kind=event.currentTarget.value,empty=root.querySelector("[data-release-empty]");let shown=0;root.querySelectorAll("[data-release-kind]").forEach((card)=>{const visible=kind==="all"||card.dataset.releaseKind===kind;card.hidden=!visible;if(visible)shown++});if(empty)empty.hidden=shown!==0});
  const releaseDialog=root.querySelector("[data-release-dialog]");let releaseTrigger=null;root.querySelectorAll("[data-release-open]").forEach((button)=>button.addEventListener("click",()=>{releaseTrigger=button;releaseDialog.querySelector("[data-release-dialog-state]").textContent=button.dataset.releaseLabel;releaseDialog.querySelector("[data-release-dialog-scope]").textContent=`${button.dataset.releaseDate} · ${button.dataset.releaseScope}`;releaseDialog.querySelector("[data-release-dialog-title]").textContent=button.dataset.releaseTitle;releaseDialog.querySelector("[data-release-dialog-summary]").textContent=button.dataset.releaseDetail;releaseDialog.querySelector("[data-release-dialog-role]").textContent=button.dataset.releaseScope;releaseDialog.querySelector("[data-release-dialog-action]").textContent=button.dataset.releaseLabel==="Action required"?"Review the available choice":"No action needed";releaseDialog.querySelector("[data-release-dismiss]").textContent=button.dataset.releaseAction;releaseDialog.showModal()}));
  if(releaseDialog){releaseDialog.addEventListener("close",()=>{closeout.releaseSeen=true;writeCloseout(closeout);releaseTrigger?.focus()});if(root.dataset.view==="whats-new"&&!root.dataset.item&&!closeout.releaseSeen)window.setTimeout(()=>releaseDialog.showModal(),0)}
  renderSupportTicket();
  const contextualMessageLink=[...root.querySelectorAll("a")].find((link)=>["Message Coach","Message contact","Open scoped communication"].includes(link.textContent.trim()));if(contextualMessageLink){const contextBase=root.dataset.context==="harbor"?"/learninghub/demo/center/context/harbor":"/learninghub/demo/center/context/northfield",item=root.dataset.item||"";if(root.dataset.view==="coaches")contextualMessageLink.href=`${contextBase}/communication/compose?coach=${item}`;if(root.dataset.view==="families")contextualMessageLink.href=`${contextBase}/communication/compose?family=${item}`;if(root.dataset.view==="students"){const family=item==="sofia"?"reyes":item==="eli"?"morgan":item==="mina"?"park":"";contextualMessageLink.href=`${contextBase}/communication/compose${family?`?family=${family}`:""}`}}
  initializeSchedulingWalkthrough(root);
  root.querySelector("[data-center-reset]")?.addEventListener("click",()=>{localStorage.removeItem(STATE_KEY);localStorage.removeItem(closeoutKey);window.location.reload()});
});
