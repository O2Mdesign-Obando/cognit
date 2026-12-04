export const COGNIT_SCHEDULING_STORAGE_KEY = "cognit:scheduling-walkthrough:v1";
export const COGNIT_SCHEDULING_STATE_VERSION = 1;

const clone = (value) => JSON.parse(JSON.stringify(value));
const required = (value) => value !== undefined && value !== null && value !== "";
const minutes = (value) => {
  if (!/^\d{2}:\d{2}$/.test(String(value || ""))) return null;
  const [hours, remainder] = value.split(":").map(Number);
  return hours * 60 + remainder;
};
const overlaps = (startA, endA, startB, endB) => startA < endB && startB < endA;
const covers = (window, date, start, end) =>
  window?.date === date
  && minutes(window.startTime) <= minutes(start)
  && minutes(window.endTime) >= minutes(end);

function stableValue(value) {
  if (Array.isArray(value)) return value.map(stableValue);
  if (value && typeof value === "object") {
    return Object.fromEntries(Object.keys(value).sort().map((key) => [key, stableValue(value[key])]));
  }
  return value;
}

export function schedulingInputFingerprint(inputs) {
  const source = JSON.stringify(stableValue(inputs));
  let hash = 2166136261;
  for (let index = 0; index < source.length; index += 1) {
    hash ^= source.charCodeAt(index);
    hash = Math.imul(hash, 16777619);
  }
  return `schedule-${(hash >>> 0).toString(16).padStart(8, "0")}`;
}

const check = (code, status, messageKey, params = {}) => ({ code, status, messageKey, params });
const incomplete = (code, messageKey, params) => check(code, "incomplete", messageKey, params);
const failed = (code, messageKey, params) => check(code, "failed", messageKey, params);
const passed = (code, messageKey, params) => check(code, "passed", messageKey, params);

export function evaluateSchedulingProposal(inputs, proposal) {
  const checks = [];
  const requiredProposalFields = ["id", "version", "date", "startTime", "endTime", "roomId", "coachId"];
  const missingProposalField = requiredProposalFields.find((field) => !required(proposal?.[field]));
  if (missingProposalField) {
    checks.push(incomplete("proposal-required", "scheduling.result.missingProposalField", { field: missingProposalField }));
    return finishEvaluation(inputs, proposal, checks);
  }

  const course = inputs?.course;
  const coach = inputs?.coaches?.find((entry) => entry.id === proposal.coachId);
  const room = inputs?.rooms?.find((entry) => entry.id === proposal.roomId);
  const students = inputs?.students;
  const operatingWindow = inputs?.operatingHours?.find((entry) => entry.date === proposal.date);
  const start = minutes(proposal.startTime);
  const end = minutes(proposal.endTime);

  if (!course || !required(course.id) || !Number.isFinite(course.durationMinutes) || !Number.isFinite(course.capacity) || !Number.isFinite(course.requiredCoaches)) {
    checks.push(incomplete("course-required", "scheduling.result.missingCourse"));
  } else {
    checks.push(passed("course-required", "scheduling.result.courseReady"));
  }

  if (start === null || end === null || end <= start) {
    checks.push(incomplete("proposal-time", "scheduling.result.invalidTime"));
  } else if (course && end - start !== course.durationMinutes) {
    checks.push(failed("course-duration", "scheduling.result.durationMismatch", { duration: course.durationMinutes }));
  } else {
    checks.push(passed("course-duration", "scheduling.result.durationPass", { duration: course?.durationMinutes ?? 0 }));
  }

  if (!operatingWindow || !required(operatingWindow.startTime) || !required(operatingWindow.endTime)) {
    checks.push(incomplete("operating-hours", "scheduling.result.missingHours"));
  } else if (!covers(operatingWindow, proposal.date, proposal.startTime, proposal.endTime)) {
    checks.push(failed("operating-hours", "scheduling.result.outsideHours"));
  } else {
    checks.push(passed("operating-hours", "scheduling.result.hoursPass"));
  }

  if (!Array.isArray(students) || students.length === 0) {
    checks.push(incomplete("students-required", "scheduling.result.missingStudents"));
  } else {
    for (const student of students) {
      if (!required(student.id) || !required(student.name) || !required(student.enrollmentStatus)) {
        checks.push(incomplete(`student-required:${student?.id || "unknown"}`, "scheduling.result.missingStudent", { student: student?.name || "Student" }));
      } else if (student.enrollmentStatus !== "active") {
        checks.push(failed(`student-enrollment:${student.id}`, "scheduling.result.inactiveEnrollment", { student: student.name }));
      } else {
        checks.push(passed(`student-enrollment:${student.id}`, "scheduling.result.enrollmentPass", { student: student.name }));
      }
      if (student.availabilityConfirmed !== true || !Array.isArray(student.availability)) {
        checks.push(incomplete(`student-availability:${student?.id || "unknown"}`, "scheduling.result.unconfirmedStudentAvailability", { student: student?.name || "Student" }));
      } else if (!student.availability.some((window) => covers(window, proposal.date, proposal.startTime, proposal.endTime))) {
        checks.push(failed(`student-availability:${student.id}`, "scheduling.result.studentUnavailable", { student: student.name }));
      } else {
        checks.push(passed(`student-availability:${student.id}`, "scheduling.result.studentAvailabilityPass", { student: student.name }));
      }
    }
  }

  if (!coach) {
    checks.push(incomplete("coach-required", "scheduling.result.missingCoach"));
  } else {
    checks.push(coach.status === "active"
      ? passed("coach-status", "scheduling.result.coachActive", { coach: coach.name })
      : failed("coach-status", "scheduling.result.coachInactive", { coach: coach.name }));
    if (!Array.isArray(coach.eligibleCourseIds)) {
      checks.push(incomplete("coach-eligibility", "scheduling.result.missingCoachEligibility", { coach: coach.name }));
    } else {
      checks.push(coach.eligibleCourseIds.includes(course?.id)
        ? passed("coach-eligibility", "scheduling.result.coachEligible", { coach: coach.name })
        : failed("coach-eligibility", "scheduling.result.coachIneligible", { coach: coach.name }));
    }
    if (!Array.isArray(coach.leaveDates)) {
      checks.push(incomplete("coach-leave", "scheduling.result.missingCoachLeave", { coach: coach.name }));
    } else {
      checks.push(coach.leaveDates.includes(proposal.date)
        ? failed("coach-leave", "scheduling.result.coachOnLeave", { coach: coach.name })
        : passed("coach-leave", "scheduling.result.coachLeavePass", { coach: coach.name }));
    }
    if (!Array.isArray(coach.availability)) {
      checks.push(incomplete("coach-availability", "scheduling.result.missingCoachAvailability", { coach: coach.name }));
    } else if (!coach.availability.some((window) => covers(window, proposal.date, proposal.startTime, proposal.endTime))) {
      checks.push(failed("coach-availability", "scheduling.result.coachUnavailable", { coach: coach.name }));
    } else {
      checks.push(passed("coach-availability", "scheduling.result.coachAvailabilityPass", { coach: coach.name }));
    }
    if (!Array.isArray(coach.commitments)) {
      checks.push(incomplete("coach-commitments", "scheduling.result.missingCoachCommitments", { coach: coach.name }));
    } else {
      const conflict = coach.commitments.find((entry) =>
        entry.date === proposal.date
        && overlaps(minutes(entry.startTime), minutes(entry.endTime), start, end));
      checks.push(conflict
        ? failed("coach-commitments", "scheduling.result.coachConflict", {
          course: course?.name || "Class", coach: coach.name, date: proposal.date, start: proposal.startTime, end: proposal.endTime
        })
        : passed("coach-commitments", "scheduling.result.coachCommitmentsPass", { coach: coach.name }));
    }
  }

  if (!room) {
    checks.push(incomplete("room-required", "scheduling.result.missingRoom"));
  } else {
    checks.push(room.status === "active"
      ? passed("room-status", "scheduling.result.roomActive", { room: room.name })
      : failed("room-status", "scheduling.result.roomInactive", { room: room.name }));
    if (!Number.isFinite(room.capacity)) {
      checks.push(incomplete("room-capacity", "scheduling.result.missingRoomCapacity", { room: room.name }));
    } else {
      checks.push(room.capacity >= (students?.length || 0)
        ? passed("room-capacity", "scheduling.result.roomCapacityPass", { room: room.name })
        : failed("room-capacity", "scheduling.result.roomCapacityFail", { room: room.name }));
    }
    if (!Array.isArray(room.availability)) {
      checks.push(incomplete("room-availability", "scheduling.result.missingRoomAvailability", { room: room.name }));
    } else if (!room.availability.some((window) => covers(window, proposal.date, proposal.startTime, proposal.endTime))) {
      checks.push(failed("room-availability", "scheduling.result.roomUnavailable", { room: room.name }));
    } else {
      checks.push(passed("room-availability", "scheduling.result.roomAvailabilityPass", { room: room.name }));
    }
    if (!Array.isArray(room.commitments)) {
      checks.push(incomplete("room-commitments", "scheduling.result.missingRoomCommitments", { room: room.name }));
    } else {
      const conflict = room.commitments.find((entry) =>
        entry.date === proposal.date
        && overlaps(minutes(entry.startTime), minutes(entry.endTime), start, end));
      checks.push(conflict
        ? failed("room-commitments", "scheduling.result.roomConflict", { room: room.name })
        : passed("room-commitments", "scheduling.result.roomCommitmentsPass", { room: room.name }));
    }
  }

  if (course) {
    checks.push(course.capacity >= (students?.length || 0)
      ? passed("course-capacity", "scheduling.result.courseCapacityPass")
      : failed("course-capacity", "scheduling.result.courseCapacityFail"));
    checks.push(course.requiredCoaches === 1 && required(proposal.coachId)
      ? passed("staffing", "scheduling.result.staffingPass")
      : failed("staffing", "scheduling.result.staffingFail"));
  }

  return finishEvaluation(inputs, proposal, checks);
}

function finishEvaluation(inputs, proposal, checks) {
  const status = checks.some((entry) => entry.status === "incomplete")
    ? "incomplete"
    : checks.some((entry) => entry.status === "failed") ? "blocked" : "valid";
  return {
    proposalId: proposal?.id || null,
    proposalVersion: proposal?.version || null,
    inputFingerprint: schedulingInputFingerprint(inputs),
    status,
    checks
  };
}

export function createSchedulingWalkthroughState(scenario) {
  return {
    schemaVersion: COGNIT_SCHEDULING_STATE_VERSION,
    scenarioId: scenario.id,
    inputs: clone(scenario.inputs),
    evaluations: {},
    selectedProposalId: null,
    confirmed: null,
    meaningful: false
  };
}

export function normalizeSchedulingWalkthroughState(value, scenario) {
  const fresh = createSchedulingWalkthroughState(scenario);
  if (!value || value.schemaVersion !== COGNIT_SCHEDULING_STATE_VERSION || value.scenarioId !== scenario.id) return fresh;
  return {
    ...fresh,
    ...clone(value),
    inputs: { ...fresh.inputs, ...(clone(value.inputs) || {}) },
    evaluations: { ...(clone(value.evaluations) || {}) }
  };
}

export function prepareSchedulingProposals(state, scenario) {
  const fingerprint = schedulingInputFingerprint(state.inputs);
  const evaluations = Object.fromEntries(scenario.proposals.map((proposal) => [
    proposal.id,
    evaluateSchedulingProposal(state.inputs, proposal)
  ]));
  return { ...state, evaluations, selectedProposalId: null, meaningful: true, lastPreparedFingerprint: fingerprint };
}

export function updateSchedulingInputs(state, updater) {
  const inputs = clone(state.inputs);
  updater(inputs);
  return { ...state, inputs, selectedProposalId: null, meaningful: true };
}

export function selectSchedulingProposal(state, proposalId) {
  return { ...state, selectedProposalId: proposalId, meaningful: true };
}

export function canConfirmSchedulingProposal(state, scenario) {
  const proposal = scenario.proposals.find((entry) => entry.id === state.selectedProposalId);
  const evaluation = proposal ? state.evaluations[proposal.id] : null;
  return Boolean(
    proposal
    && evaluation?.status === "valid"
    && evaluation.proposalVersion === proposal.version
    && evaluation.inputFingerprint === schedulingInputFingerprint(state.inputs)
  );
}

export function confirmSchedulingProposal(state, scenario, confirmedAt = new Date().toISOString()) {
  if (!canConfirmSchedulingProposal(state, scenario)) throw new Error("A current valid proposal must be selected before confirmation.");
  const proposal = scenario.proposals.find((entry) => entry.id === state.selectedProposalId);
  const evaluation = state.evaluations[proposal.id];
  return {
    ...state,
    meaningful: true,
    confirmed: {
      scenarioId: scenario.id,
      sessionId: scenario.sessionId,
      proposalId: proposal.id,
      proposalVersion: proposal.version,
      inputFingerprint: evaluation.inputFingerprint,
      evaluationStatus: evaluation.status,
      confirmedAt,
      courseId: state.inputs.course.id,
      courseName: state.inputs.course.name,
      coachId: proposal.coachId,
      coachName: state.inputs.coaches.find((entry) => entry.id === proposal.coachId)?.name,
      roomId: proposal.roomId,
      roomName: state.inputs.rooms.find((entry) => entry.id === proposal.roomId)?.name,
      date: proposal.date,
      startTime: proposal.startTime,
      endTime: proposal.endTime,
      studentIds: state.inputs.students.map((entry) => entry.id),
      studentNames: state.inputs.students.map((entry) => entry.name)
    }
  };
}

export function projectConfirmedSchedule(baseSessions, state) {
  const confirmed = state?.confirmed;
  if (!confirmed) return clone(baseSessions);
  return baseSessions.map((session) => session.id !== confirmed.sessionId ? clone(session) : {
    ...clone(session),
    coachId: confirmed.coachId,
    date: confirmed.date,
    startTime: confirmed.startTime,
    endTime: confirmed.endTime,
    room: confirmed.roomName,
    status: "scheduled",
    exception: null,
    conflicts: [],
    studentIds: [...confirmed.studentIds]
  });
}

export function hasMeaningfulSchedulingWork(state) {
  return Boolean(state?.meaningful || state?.confirmed || Object.keys(state?.evaluations || {}).length);
}

export function readSchedulingWalkthroughState(scenario, storage = globalThis.localStorage) {
  try {
    return normalizeSchedulingWalkthroughState(JSON.parse(storage?.getItem(COGNIT_SCHEDULING_STORAGE_KEY) || "null"), scenario);
  } catch {
    return createSchedulingWalkthroughState(scenario);
  }
}

export function writeSchedulingWalkthroughState(state, storage = globalThis.localStorage) {
  storage?.setItem(COGNIT_SCHEDULING_STORAGE_KEY, JSON.stringify(state));
  return state;
}

export function resetSchedulingWalkthroughState(scenario, storage = globalThis.localStorage) {
  storage?.removeItem(COGNIT_SCHEDULING_STORAGE_KEY);
  return createSchedulingWalkthroughState(scenario);
}
