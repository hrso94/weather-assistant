/** The subset of console the app uses; tests pass a silent one. */
export type Logger = Pick<Console, "info" | "warn" | "error">;

export const silentLogger: Logger = { info: () => {}, warn: () => {}, error: () => {} };
