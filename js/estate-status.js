export const STATUS_ENDPOINT = "https://api.atlas-systems.uk/v1/stats";
export const STATUS_PAGE = "https://status.atlas-systems.uk/";
export const STATUS_STALE_AFTER_MS = 1_200_000;

export const STATUS_LABELS = Object.freeze({
  checking: "Checking",
  operational: "Operational",
  degraded: "Degraded",
  unavailable: "Unavailable",
  unknown: "Unknown",
});

/*
 * Components that exist only while SPECULAR-CORE is awake. They keep their
 * own rows and budgets on the Service Levels table, but a machine that is
 * off or asleep is a known state, not an estate incident, so they do not
 * move the header verdict. They are reported in the detail text instead.
 */
export const MACHINE_DEPENDENT_COMPONENTS = Object.freeze([
  "machine",
  "corpus",
  "specular",
]);

function splitMachineDependent(estate, operational, total) {
  const flags = estate && estate.components;
  if (!flags || typeof flags !== "object") {
    return { operational, total, machineDown: [] };
  }
  const present = MACHINE_DEPENDENT_COMPONENTS.filter(
    (name) => typeof flags[name] === "boolean",
  );
  if (present.length === 0) return { operational, total, machineDown: [] };
  const machineDown = present.filter((name) => flags[name] === false);
  return {
    operational: operational - (present.length - machineDown.length),
    total: total - present.length,
    machineDown,
  };
}

export function parseEstateStatus(data, now = Date.now()) {
  const estate = data && data.estate;
  const operational = Number(estate && estate.operational);
  const total = Number(estate && estate.total_components);
  const checkedAt = Date.parse(estate && estate.checked_at);

  if (!Number.isFinite(operational) || !Number.isFinite(total) || total <= 0 ||
      operational < 0 || operational > total || !Number.isFinite(checkedAt)) {
    return {
      state: "unknown",
      label: STATUS_LABELS.unknown,
      detail: "Status evidence is unavailable.",
    };
  }

  const split = splitMachineDependent(estate, operational, total);
  const machineNote = split.machineDown.length
    ? ` Local AI components offline: ${split.machineDown.join(", ")} (SPECULAR-CORE off or asleep; shown on the service level table).`
    : "";

  const noun = split.total === total ? "monitored components" : "edge components";

  const age = now - checkedAt;
  if (age < 0 || age > STATUS_STALE_AFTER_MS) {
    return {
      state: "unknown",
      label: STATUS_LABELS.unknown,
      detail: `Status evidence is stale. Last checked ${new Date(checkedAt).toISOString()}.`,
    };
  }
  if (split.operational === split.total) {
    return {
      state: "operational",
      label: STATUS_LABELS.operational,
      detail: `${split.operational} of ${split.total} ${noun} operational.${machineNote}`,
    };
  }
  if (split.operational > split.total / 2) {
    return {
      state: "degraded",
      label: STATUS_LABELS.degraded,
      detail: `${split.operational} of ${split.total} ${noun} operational.${machineNote}`,
    };
  }
  return {
    state: "unavailable",
    label: STATUS_LABELS.unavailable,
    detail: `${split.operational} of ${split.total} ${noun} operational.${machineNote}`,
  };
}
