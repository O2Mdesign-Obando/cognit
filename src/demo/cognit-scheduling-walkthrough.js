export const COGNIT_SCHEDULING_STORAGE_KEY = "cognit:scheduling-walkthrough:v1";
export const COGNIT_SCHEDULING_STATE_VERSION = 2;

const clone = (value) => JSON.parse(JSON.stringify(value));
const required = (value) => value !== undefined && value !== null && value !== "";
const minutes = (value) => /^\d{2}:\d{2}$/.test(String(value || "")) ? value.split(":").map(Number).reduce((h, m) => h * 60 + m) : null;
const overlaps = (aStart, aEnd, bStart, bEnd) => aStart < bEnd && bStart < aEnd;
const covers = (window, date, start, end) => window?.date === date && minutes(window.startTime) <= minutes(start) && minutes(window.endTime) >= minutes(end);
const stableValue = (value) => Array.isArray(value) ? value.map(stableValue) : value && typeof value === "object" ? Object.fromEntries(Object.keys(value).sort().map((key) => [key, stableValue(value[key])])) : value;

export function schedulingInputFingerprint(inputs) {
  const source = JSON.stringify(stableValue(inputs));
  let hash = 2166136261;
  for (let index = 0; index < source.length; index += 1) { hash ^= source.charCodeAt(index); hash = Math.imul(hash, 16777619); }
  return `schedule-${(hash >>> 0).toString(16).padStart(8, "0")}`;
}
const issue = (code, status, messageKey, params = {}, sessionIds = []) => ({ code, status, messageKey, params, sessionIds });
const nameFor = (items, id, fallback = id) => items.find((item) => item.id === id)?.name || fallback;

export function evaluateSchedulingProposal(inputs, proposal) {
  const issues = [], sessions = proposal?.sessions || [], courses = inputs?.courses || [], students = inputs?.students || [], enrollments = inputs?.enrollments || [], coaches = inputs?.coaches || [], rooms = inputs?.rooms || [];
  for (const [key, value] of Object.entries({ courses, students, enrollments, coaches, rooms, operatingHours: inputs?.operatingHours, sessions })) if (!Array.isArray(value) || !value.length) issues.push(issue(`missing-${key}`, "incomplete", "scheduling.result.missingCollection", { field: key }));
  const placement = new Map(enrollments.map((enrollment) => [enrollment.id, []]));
  for (const session of sessions) {
    const ids = [session.id], course = courses.find((entry) => entry.id === session.courseId), coach = coaches.find((entry) => entry.id === session.coachId), room = rooms.find((entry) => entry.id === session.roomId), start = minutes(session.startTime), end = minutes(session.endTime);
    for (const field of ["id", "courseId", "date", "startTime", "endTime", "coachId", "roomId"]) if (!required(session[field])) issues.push(issue(`session-${session.id}-${field}`, "incomplete", "scheduling.result.missingSessionField", { field }, ids));
    if (!course) issues.push(issue(`course-${session.id}`, "incomplete", "scheduling.result.missingCourse", {}, ids));
    if (start === null || end === null || end <= start) issues.push(issue(`time-${session.id}`, "incomplete", "scheduling.result.invalidTime", {}, ids));
    else if (course && end - start !== course.durationMinutes) issues.push(issue(`duration-${session.id}`, "failed", "scheduling.result.durationMismatch", { duration: course.durationMinutes }, ids));
    const hours = (inputs.operatingHours || []).find((entry) => entry.date === session.date);
    if (!hours) issues.push(issue(`hours-${session.id}`, "incomplete", "scheduling.result.missingHours", {}, ids));
    else if (!covers(hours, session.date, session.startTime, session.endTime)) issues.push(issue(`hours-${session.id}`, "failed", "scheduling.result.outsideHours", {}, ids));
    if (!coach) issues.push(issue(`coach-${session.id}`, "incomplete", "scheduling.result.missingCoach", {}, ids));
    else {
      if (coach.status !== "active") issues.push(issue(`coach-status-${session.id}`, "failed", "scheduling.result.coachInactive", { coach: coach.name }, ids));
      if (!Array.isArray(coach.eligibleCourseIds)) issues.push(issue(`coach-eligibility-${session.id}`, "incomplete", "scheduling.result.missingCoachEligibility", { coach: coach.name }, ids));
      else if (!coach.eligibleCourseIds.includes(session.courseId)) issues.push(issue(`coach-eligibility-${session.id}`, "failed", "scheduling.result.coachIneligible", { coach: coach.name }, ids));
      if (!Array.isArray(coach.leaveDates)) issues.push(issue(`coach-leave-${session.id}`, "incomplete", "scheduling.result.missingCoachLeave", { coach: coach.name }, ids));
      else if (coach.leaveDates.includes(session.date)) issues.push(issue(`coach-leave-${session.id}`, "failed", "scheduling.result.coachOnLeave", { coach: coach.name }, ids));
      if (!Array.isArray(coach.availability)) issues.push(issue(`coach-availability-${session.id}`, "incomplete", "scheduling.result.missingCoachAvailability", { coach: coach.name }, ids));
      else if (!coach.availability.some((window) => covers(window, session.date, session.startTime, session.endTime))) issues.push(issue(`coach-availability-${session.id}`, "failed", "scheduling.result.coachUnavailable", { coach: coach.name }, ids));
      if (!Array.isArray(coach.commitments)) issues.push(issue(`coach-commitments-${session.id}`, "incomplete", "scheduling.result.missingCoachCommitments", { coach: coach.name }, ids));
      else if (coach.commitments.some((entry) => entry.date === session.date && overlaps(minutes(entry.startTime), minutes(entry.endTime), start, end))) issues.push(issue(`coach-commitments-${session.id}`, "failed", "scheduling.result.coachConflict", { course: course?.name || "Class", coach: coach.name, date: session.date, start: session.startTime, end: session.endTime }, ids));
    }
    if (!room) issues.push(issue(`room-${session.id}`, "incomplete", "scheduling.result.missingRoom", {}, ids));
    else {
      if (room.status !== "active") issues.push(issue(`room-status-${session.id}`, "failed", "scheduling.result.roomInactive", { room: room.name }, ids));
      if (!Array.isArray(room.suitableCourseIds)) issues.push(issue(`room-suitability-${session.id}`, "incomplete", "scheduling.result.missingRoomSuitability", { room: room.name }, ids));
      else if (!room.suitableCourseIds.includes(session.courseId)) issues.push(issue(`room-suitability-${session.id}`, "failed", "scheduling.result.roomUnsuitable", { room: room.name, course: course?.name }, ids));
      if (!Number.isFinite(room.capacity)) issues.push(issue(`room-capacity-${session.id}`, "incomplete", "scheduling.result.missingRoomCapacity", { room: room.name }, ids));
      if (!Array.isArray(room.availability)) issues.push(issue(`room-availability-${session.id}`, "incomplete", "scheduling.result.missingRoomAvailability", { room: room.name }, ids));
      else if (!room.availability.some((window) => covers(window, session.date, session.startTime, session.endTime))) issues.push(issue(`room-availability-${session.id}`, "failed", "scheduling.result.roomUnavailable", { room: room.name }, ids));
      if (!Array.isArray(room.commitments)) issues.push(issue(`room-commitments-${session.id}`, "incomplete", "scheduling.result.missingRoomCommitments", { room: room.name }, ids));
    }
    const assigned = session.enrollmentIds || [];
    if (!Array.isArray(session.enrollmentIds)) issues.push(issue(`enrollment-list-${session.id}`, "incomplete", "scheduling.result.missingEnrollmentAssignments", {}, ids));
    if (course && assigned.length > course.capacity) issues.push(issue(`capacity-${session.id}`, "failed", "scheduling.result.offeringCapacityFail", { course: course.name, count: assigned.length, capacity: course.capacity }, ids));
    if (room && assigned.length > room.capacity) issues.push(issue(`room-capacity-${session.id}`, "failed", "scheduling.result.roomCapacityFail", { room: room.name }, ids));
    if (course && course.requiredCoaches !== 1) issues.push(issue(`staffing-${session.id}`, "failed", "scheduling.result.staffingFail", {}, ids));
    for (const enrollmentId of assigned) {
      const enrollment = enrollments.find((entry) => entry.id === enrollmentId);
      if (!enrollment) { issues.push(issue(`unknown-enrollment-${session.id}-${enrollmentId}`, "incomplete", "scheduling.result.missingEnrollment", { enrollment: enrollmentId }, ids)); continue; }
      placement.get(enrollmentId)?.push(session.id);
      if (enrollment.courseId !== session.courseId || enrollment.status !== "active") issues.push(issue(`enrollment-course-${enrollmentId}`, "failed", "scheduling.result.enrollmentMismatch", { enrollment: enrollmentId }, ids));
      const student = students.find((entry) => entry.id === enrollment.studentId);
      if (!student || student.availabilityConfirmed !== true || !Array.isArray(student.availability)) issues.push(issue(`student-availability-${enrollmentId}`, "incomplete", "scheduling.result.unconfirmedStudentAvailability", { student: student?.name || enrollment.studentId }, ids));
      else if (!student.availability.some((window) => covers(window, session.date, session.startTime, session.endTime))) issues.push(issue(`student-availability-${enrollmentId}`, "failed", "scheduling.result.studentUnavailable", { student: student.name }, ids));
    }
  }
  for (const [enrollmentId, sessionIds] of placement) {
    if (sessionIds.length === 0) issues.push(issue(`unplaced-${enrollmentId}`, "failed", "scheduling.result.unplacedEnrollment", { enrollment: enrollmentId }));
    if (sessionIds.length > 1) issues.push(issue(`duplicate-${enrollmentId}`, "failed", "scheduling.result.duplicateEnrollment", { enrollment: enrollmentId }, sessionIds));
  }
  for (let a = 0; a < sessions.length; a += 1) for (let b = a + 1; b < sessions.length; b += 1) {
    const one = sessions[a], two = sessions[b];
    if (one.date !== two.date || !overlaps(minutes(one.startTime), minutes(one.endTime), minutes(two.startTime), minutes(two.endTime))) continue;
    if (one.coachId === two.coachId) issues.push(issue(`coach-overlap-${one.id}-${two.id}`, "failed", "scheduling.result.scheduleCoachOverlap", { coach: nameFor(coaches, one.coachId), first: nameFor(courses, one.courseId), second: nameFor(courses, two.courseId), date: one.date }, [one.id, two.id]));
    if (one.roomId === two.roomId) issues.push(issue(`room-overlap-${one.id}-${two.id}`, "failed", "scheduling.result.scheduleRoomOverlap", { room: nameFor(rooms, one.roomId), first: nameFor(courses, one.courseId), second: nameFor(courses, two.courseId), date: one.date }, [one.id, two.id]));
    const firstStudents = new Set((one.enrollmentIds || []).map((id) => enrollments.find((entry) => entry.id === id)?.studentId));
    const repeated = (two.enrollmentIds || []).map((id) => enrollments.find((entry) => entry.id === id)?.studentId).find((id) => firstStudents.has(id));
    if (repeated) issues.push(issue(`student-overlap-${one.id}-${two.id}-${repeated}`, "failed", "scheduling.result.studentOverlap", { student: nameFor(students, repeated), date: one.date }, [one.id, two.id]));
  }
  const status = issues.some((entry) => entry.status === "incomplete") ? "incomplete" : issues.some((entry) => entry.status === "failed") ? "blocked" : "valid";
  const placementCount = [...placement.values()].filter((value) => value.length === 1).length;
  const completeStudents = new Set(enrollments.filter((entry) => placement.get(entry.id)?.length === 1).map((entry) => entry.studentId));
  return { proposalId: proposal?.id || null, proposalVersion: proposal?.version || null, inputFingerprint: schedulingInputFingerprint(inputs), status, checks: issues, conflicts: issues.filter((entry) => entry.status !== "passed"), summary: { completeStudents: completeStudents.size, totalStudents: students.length, scheduledEnrollments: placementCount, totalEnrollments: enrollments.length, offerings: sessions.length, unresolvedConflicts: issues.filter((entry) => entry.status === "failed").length } };
}
export function createSchedulingWalkthroughState(scenario) { return { schemaVersion: COGNIT_SCHEDULING_STATE_VERSION, scenarioId: scenario.id, inputs: clone(scenario.inputs), evaluations: {}, selectedProposalId: null, confirmed: null, meaningful: false }; }
export function normalizeSchedulingWalkthroughState(value, scenario) { const fresh = createSchedulingWalkthroughState(scenario); return !value || value.schemaVersion !== COGNIT_SCHEDULING_STATE_VERSION || value.scenarioId !== scenario.id ? fresh : { ...fresh, ...clone(value), inputs: clone(value.inputs || fresh.inputs), evaluations: clone(value.evaluations || {}) }; }
export function prepareSchedulingProposals(state, scenario) { return { ...state, evaluations: Object.fromEntries(scenario.proposals.map((proposal) => [proposal.id, evaluateSchedulingProposal(state.inputs, proposal)])), selectedProposalId: null, meaningful: true, lastPreparedFingerprint: schedulingInputFingerprint(state.inputs) }; }
export function updateSchedulingInputs(state, updater) { const inputs = clone(state.inputs); updater(inputs); return { ...state, inputs, selectedProposalId: null, meaningful: true }; }
export function selectSchedulingProposal(state, proposalId) { return { ...state, selectedProposalId: proposalId, meaningful: true }; }
export function canConfirmSchedulingProposal(state, scenario) { const proposal = scenario.proposals.find((entry) => entry.id === state.selectedProposalId), evaluation = proposal && state.evaluations[proposal.id]; return Boolean(proposal && evaluation?.status === "valid" && evaluation.proposalVersion === proposal.version && evaluation.inputFingerprint === schedulingInputFingerprint(state.inputs)); }
export function confirmSchedulingProposal(state, scenario, confirmedAt = new Date().toISOString()) { if (!canConfirmSchedulingProposal(state, scenario)) throw new Error("A current valid proposal must be selected before confirmation."); const proposal = scenario.proposals.find((entry) => entry.id === state.selectedProposalId), evaluation = state.evaluations[proposal.id]; return { ...state, meaningful: true, confirmed: { scenarioId: scenario.id, proposalId: proposal.id, proposalVersion: proposal.version, inputFingerprint: evaluation.inputFingerprint, evaluationStatus: evaluation.status, confirmedAt, week: clone(scenario.week), sessions: clone(proposal.sessions), summary: clone(evaluation.summary) } }; }
export function projectConfirmedSchedule(baseSessions, state) { const confirmed = state?.confirmed; if (!confirmed) return clone(baseSessions); const ids = new Set(confirmed.sessions.map((entry) => entry.id)); return [...baseSessions.filter((entry) => !ids.has(entry.id)).map(clone), ...confirmed.sessions.map((session) => ({ ...clone(session), status: "scheduled", exception: null, conflicts: [] }))]; }
export function hasMeaningfulSchedulingWork(state) { return Boolean(state?.meaningful || state?.confirmed || Object.keys(state?.evaluations || {}).length); }
export function readSchedulingWalkthroughState(scenario, storage = globalThis.localStorage) { try { return normalizeSchedulingWalkthroughState(JSON.parse(storage?.getItem(COGNIT_SCHEDULING_STORAGE_KEY) || "null"), scenario); } catch { return createSchedulingWalkthroughState(scenario); } }
export function writeSchedulingWalkthroughState(state, storage = globalThis.localStorage) { storage?.setItem(COGNIT_SCHEDULING_STORAGE_KEY, JSON.stringify(state)); return state; }
export function resetSchedulingWalkthroughState(scenario, storage = globalThis.localStorage) { storage?.removeItem(COGNIT_SCHEDULING_STORAGE_KEY); return createSchedulingWalkthroughState(scenario); }
