import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { SYNTHETIC_COGNIT_DEMO } from "../src/demo/cognit-demo-data.js";
import { getCognitSchedulingProjection } from "../src/demo/cognit-demo-model.js";
import {
  COGNIT_SCHEDULING_STORAGE_KEY,
  canConfirmSchedulingProposal,
  confirmSchedulingProposal,
  createSchedulingWalkthroughState,
  evaluateSchedulingProposal,
  prepareSchedulingProposals,
  projectConfirmedSchedule,
  resetSchedulingWalkthroughState,
  schedulingInputFingerprint,
  selectSchedulingProposal,
  updateSchedulingInputs,
  writeSchedulingWalkthroughState
} from "../src/demo/cognit-scheduling-walkthrough.js";
import { enUS } from "../src/demo/locales/en-US.js";
import { esUS } from "../src/demo/locales/es-US.js";
import { esUSLiterals } from "../src/demo/locales/es-US-literals.js";

const scenario = SYNTHETIC_COGNIT_DEMO.scheduling.walkthrough;
assert.equal(scenario.id, "cognit-digital-storytelling-schedule-01");
assert.equal(scenario.inputs.students.length, 2);
assert.ok(scenario.inputs.students.every((student) => student.enrollmentStatus === "active"));
assert.ok(scenario.inputs.students.every((student) => student.availabilityConfirmed));

const [currentProposal, alternative] = scenario.proposals;
const currentEvaluation = evaluateSchedulingProposal(scenario.inputs, currentProposal);
assert.equal(currentEvaluation.status, "blocked");
assert.ok(currentEvaluation.checks.some((entry) => entry.code === "coach-commitments" && entry.status === "failed"));
assert.equal(currentEvaluation.checks.find((entry) => entry.code === "coach-commitments").messageKey, "scheduling.result.coachConflict");

const alternativeEvaluation = evaluateSchedulingProposal(scenario.inputs, alternative);
assert.equal(alternativeEvaluation.status, "valid");
assert.ok(alternativeEvaluation.checks.every((entry) => entry.status === "passed"));

const incompleteInputs = structuredClone(scenario.inputs);
delete incompleteInputs.students[1].availability;
const incompleteEvaluation = evaluateSchedulingProposal(incompleteInputs, alternative);
assert.equal(incompleteEvaluation.status, "incomplete");
assert.ok(incompleteEvaluation.checks.some((entry) => entry.code === "student-availability:demo-student-ava-thompson" && entry.status === "incomplete"));

let state = createSchedulingWalkthroughState(scenario);
const baseBeforeProposal = structuredClone(SYNTHETIC_COGNIT_DEMO.sessions);
state = prepareSchedulingProposals(state, scenario);
assert.deepEqual(projectConfirmedSchedule(SYNTHETIC_COGNIT_DEMO.sessions, state), baseBeforeProposal, "Preparing or inspecting proposals must not change the confirmed schedule");
state = selectSchedulingProposal(state, currentProposal.id);
assert.equal(canConfirmSchedulingProposal(state, scenario), false, "A blocked proposal cannot be confirmed");
assert.throws(() => confirmSchedulingProposal(state, scenario), /current valid proposal/);
state = selectSchedulingProposal(state, alternative.id);
assert.equal(canConfirmSchedulingProposal(state, scenario), true);
state = confirmSchedulingProposal(state, scenario, "2026-12-04T09:00:00-05:00");
assert.equal(state.confirmed.date, "2026-09-08");
assert.equal(state.confirmed.startTime, "16:00");
assert.equal(state.confirmed.endTime, "17:30");
assert.equal(state.confirmed.roomName, "Media Studio");
assert.equal(state.confirmed.coachName, "Jordan Ellis");

const projection = getCognitSchedulingProjection(state);
assert.equal(projection.centerSessions.length, SYNTHETIC_COGNIT_DEMO.sessions.length);
assert.ok(projection.coachSessions.some((entry) => entry.id === scenario.sessionId));
assert.deepEqual(
  {
    date: projection.confirmed.date,
    startTime: projection.confirmed.startTime,
    endTime: projection.confirmed.endTime,
    room: projection.confirmed.room,
    coachId: projection.confirmed.coachId
  },
  {
    date: state.confirmed.date,
    startTime: state.confirmed.startTime,
    endTime: state.confirmed.endTime,
    room: state.confirmed.roomName,
    coachId: state.confirmed.coachId
  }
);
for (const base of SYNTHETIC_COGNIT_DEMO.sessions.filter((entry) => entry.id !== scenario.sessionId)) {
  assert.deepEqual(projection.centerSessions.find((entry) => entry.id === base.id), base, `Unrelated assignment changed: ${base.id}`);
}

const confirmedBeforeChange = structuredClone(state.confirmed);
state = updateSchedulingInputs(state, (inputs) => {
  inputs.students.find((student) => student.id === "demo-student-ava-thompson").availabilityConfirmed = false;
});
assert.equal(canConfirmSchedulingProposal(state, scenario), false, "Changed inputs must make the prior evaluation stale");
assert.deepEqual(state.confirmed, confirmedBeforeChange, "A prior confirmed schedule remains until a replacement is confirmed");
assert.notEqual(state.evaluations[alternative.id].inputFingerprint, schedulingInputFingerprint(state.inputs));
state = prepareSchedulingProposals(state, scenario);
assert.equal(state.evaluations[alternative.id].status, "incomplete");
assert.deepEqual(state.confirmed, confirmedBeforeChange);

const values = new Map([
  ["cognit:center-demo-state:v2", JSON.stringify({ reports: { eli: "published" }, consequences: { attendance: { lena: "present" } } })],
  ["cognit:personalized-learning:v1", JSON.stringify({ moment: 5 })],
  ["cognit:coach-live-notes:v1", JSON.stringify({ eli: "Keep this note" })]
]);
const storage = {
  getItem: (key) => values.get(key) ?? null,
  setItem: (key, value) => values.set(key, value),
  removeItem: (key) => values.delete(key)
};
writeSchedulingWalkthroughState(state, storage);
assert.ok(values.has(COGNIT_SCHEDULING_STORAGE_KEY));
resetSchedulingWalkthroughState(scenario, storage);
assert.equal(values.has(COGNIT_SCHEDULING_STORAGE_KEY), false);
assert.ok(values.has("cognit:center-demo-state:v2"));
assert.ok(values.has("cognit:personalized-learning:v1"));
assert.ok(values.has("cognit:coach-live-notes:v1"));

const schedulingKeys = Object.keys(enUS).filter((key) => key.startsWith("scheduling."));
assert.ok(schedulingKeys.length > 50);
for (const key of schedulingKeys) assert.ok(esUS[key], `Missing Spanish scheduling key: ${key}`);
assert.equal(esUSLiterals["Current proposal"], "Propuesta actual");

const centerHtml = await readFile(new URL("../dist/learninghub/demo/center/context/northfield/scheduling/index.html", import.meta.url), "utf8");
assert.match(centerHtml, /data-scheduling-walkthrough-panel/);
assert.match(centerHtml, /data-prepare-scheduling/);
assert.match(centerHtml, /data-confirm-scheduling/);
assert.match(centerHtml, /data-scheduling-student-availability="demo-student-mina-park"/);
assert.match(centerHtml, /data-scheduling-student-availability="demo-student-ava-thompson"/);
const coachHtml = await readFile(new URL("../dist/learninghub/demo/coach/today/index.html", import.meta.url), "utf8");
assert.match(coachHtml, /data-coach-scheduling-card/);
assert.match(coachHtml, /data-coach-schedule-summary/);

console.log("Cognit scheduling walkthrough verification passed.");
