import { sha256Hex } from "./crypto-identifiers.js";
import { parseQrPayloadUrl } from "./qr-payload.js";
import {
  calculateElapsed,
  calculateMaximumDurationExceeded,
  createHuntSession
} from "./race-state.js";

export class HuntEngineError extends Error {
  constructor(code, message) {
    super(message);
    this.name = "HuntEngineError";
    this.code = code;
  }
}

export async function verifyStationSecret(station, secret, cryptoApi = globalThis.crypto) {
  if (!station || typeof secret !== "string") {
    return false;
  }
  return await sha256Hex(secret, cryptoApi) === station.secretCommitment;
}

export async function processStartQr({
  payload,
  config,
  existingSession = null,
  timestamp = Date.now(),
  cryptoApi = globalThis.crypto
}) {
  const parsed = parseQrPayloadUrl(payload);
  if (!parsed) {
    throw new HuntEngineError("invalid-start", "Der QR-Code ist ungültig.");
  }
  if (parsed.raceId !== config.raceId) {
    throw new HuntEngineError("wrong-hunt", "Dieser QR-Code gehört zu einer anderen Schnitzeljagd.");
  }

  const station = config.stations.find((item) => item.id === parsed.stationIdentifier);
  if (!station || station.kind !== "start") {
    throw new HuntEngineError("invalid-start", "Dies ist kein gültiger START-QR-Code.");
  }
  if (!await verifyStationSecret(station, parsed.secret, cryptoApi)) {
    throw new HuntEngineError("invalid-start-secret", "Das START-Geheimnis ist ungültig.");
  }

  if (existingSession) {
    if (existingSession.raceId !== config.raceId) {
      throw new HuntEngineError("wrong-hunt", "Eine aktive Schnitzeljagd gehört zu einer anderen Race-ID.");
    }
    return { changed: false, session: existingSession };
  }

  return {
    changed: true,
    session: createHuntSession(config, timestamp)
  };
}

export async function processStationQr({
  payload,
  session,
  timestamp = Date.now(),
  cryptoApi = globalThis.crypto
}) {
  if (!session || session.status === "completed") {
    throw new HuntEngineError("completed", "Die Schnitzeljagd ist bereits abgeschlossen.");
  }
  if (!Number.isFinite(timestamp)) {
    throw new HuntEngineError("invalid-time", "Der Stationszeitpunkt ist ungültig.");
  }
  if (timestamp < session.startTimestamp) {
    throw new HuntEngineError(
      "invalid-time-before-start",
      "Der Stationszeitpunkt liegt vor dem Start."
    );
  }
  const previousAcceptedTimestamp = session.scans.at(-1)?.timestamp ?? session.startTimestamp;
  if (timestamp < previousAcceptedTimestamp) {
    throw new HuntEngineError(
      "invalid-time",
      "Der Stationszeitpunkt liegt vor dem vorherigen Scan."
    );
  }

  const parsed = parseQrPayloadUrl(payload);
  if (!parsed) {
    throw new HuntEngineError("invalid-qr", "Der QR-Code ist ungültig.");
  }
  if (parsed.raceId !== session.raceId) {
    throw new HuntEngineError("wrong-hunt", "Dieser QR-Code gehört zu einer anderen Schnitzeljagd.");
  }

  const station = session.configuration.stations.find(
    (item) => item.id === parsed.stationIdentifier
  );
  if (!station) {
    throw new HuntEngineError("unknown-station", "Diese Station ist unbekannt.");
  }
  if (!await verifyStationSecret(station, parsed.secret, cryptoApi)) {
    throw new HuntEngineError("invalid-secret", "Das Stationsgeheimnis ist ungültig.");
  }

  if (station.kind === "start") {
    return { changed: false, session };
  }

  if (session.completedStations.includes(station.id)) {
    return { changed: false, session };
  }

  if (station.kind === "finish") {
    const intermediateStations = session.configuration.stations.filter(
      (item) => item.kind === "station"
    );
    const missing = intermediateStations.filter(
      (item) => !session.completedStations.includes(item.id)
    );
    if (missing.length > 0) {
      throw new HuntEngineError(
        "finish-before-stations",
        "Das Ziel kann erst nach allen Zwischenstationen erreicht werden."
      );
    }

    const previousTimestamp = session.scans.at(-1)?.timestamp ?? session.startTimestamp;
    const sectionDurationMs = timestamp - previousTimestamp;
    const updated = {
      ...session,
      completedStations: [...session.completedStations, station.id],
      scans: [
        ...session.scans,
        { stationId: station.id, timestamp, kind: station.kind }
      ],
      sections: [
        ...session.sections,
        { stationId: station.id, durationMs: sectionDurationMs }
      ],
      status: "completed",
      finishTimestamp: timestamp,
      totalElapsedMs: calculateElapsed(session.startTimestamp, timestamp)
    };
    updated.maximumDurationExceeded = calculateMaximumDurationExceeded(updated, timestamp);
    return { changed: true, session: updated };
  }

  const previousTimestamp = session.scans.at(-1)?.timestamp ?? session.startTimestamp;
  const sectionDurationMs = timestamp - previousTimestamp;
  const updated = {
    ...session,
    completedStations: [...session.completedStations, station.id],
    scans: [
      ...session.scans,
      { stationId: station.id, timestamp, kind: station.kind }
    ],
    sections: [
      ...session.sections,
      { stationId: station.id, durationMs: sectionDurationMs }
    ]
  };
  updated.maximumDurationExceeded = calculateMaximumDurationExceeded(updated, timestamp);
  return { changed: true, session: updated };
}
